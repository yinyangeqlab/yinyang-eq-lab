"use client";
import {useEffect,useState} from "react";
import {decodePeakLevel,waveformRecordingId,type WaveformPeaks} from "@/lib/waveform-peaks";

type Detail={id:string;bins:number;value:WaveformPeaks;bytes:number};
const cache=new Map<string,Detail>();
let cachedBytes=0;
let retryAfter=0,detailRetryAfter=0;

function remember(detail:Detail){
  const memory=(navigator as Navigator & {deviceMemory?:number}).deviceMemory;
  const small=(memory!==undefined && memory<=4)||window.matchMedia("(pointer: coarse)").matches;
  const budget=(small?4:12)*1024*1024;
  const old=cache.get(detail.id);
  if(detail.bytes>budget || (old && old.bins>=detail.bins))return;
  if(old){cache.delete(detail.id);cachedBytes-=old.bytes;}
  while(cachedBytes+detail.bytes>budget){
    const first=cache.values().next().value!;
    cache.delete(first.id);
    cachedBytes-=first.bytes;
  }
  cache.set(detail.id,detail);
  cachedBytes+=detail.bytes;
}

async function download(id:string,bins:number,signal:AbortSignal){
  const response=await fetch(`/api/listening-waveform/${id}?bins=${bins}`,{signal,priority:"low"});
  if(response.status===429){
    const header=response.headers.get("Retry-After")?.trim()||"";
    const now=Date.now();
    const until=/^\d+$/.test(header)?now+Number(header)*1000:Date.parse(header);
    retryAfter=Math.max(retryAfter,Number.isFinite(until)?Math.max(now+1000,until):now+60000);
    return null;
  }
  if(!response.ok)throw Error("Waveform unavailable");
  const bytes=await response.arrayBuffer();
  signal.throwIfAborted();
  const value=decodePeakLevel(bytes,response.headers.get("X-Waveform-Bin-Bytes")==="28"?28:16);
  const count=value.waveform.minL.length;
  // A short recording may have fewer bins than requested even at full detail.
  const reduced=response.headers.get("X-Waveform-Overview")==="1";
  if(reduced)detailRetryAfter=Date.now()+60000;
  const detail={id,bins:count<bins && !reduced?Infinity:count,value,bytes:count*(value.waveform.rmsL?25:16)};
  remember(detail);
  return detail;
}

type Pending={id:string;bins:number;users:number;controller:AbortController;result:ReturnType<typeof download>};
const pending=new Set<Pending>();
function acquire(id:string,bins:number){
  for(const job of pending){
    if(job.id===id && job.bins>=bins){job.users++;return job;}
  }
  const controller=new AbortController();
  const job:Pending={id,bins,controller,users:1,result:download(id,bins,controller.signal).finally(()=>pending.delete(job))};
  pending.add(job);
  return job;
}

// Detailed peaks are optional. The player keeps using its basic waveform during
// quick skips, layout changes and server cooldowns. Never wait here for audio.
export function useWaveformPeaks(url:string|undefined,requestedBins:number){
  const [failed,setFailed]=useState("");
  const [loaded,setLoaded]=useState<Detail|null>(null);
  const id=url?waveformRecordingId(url):null;
  const bins=Math.min(524288,Math.max(512,2**Math.ceil(Math.log2(Math.max(512,requestedBins)))));
  const key=id?`${id}:${bins}`:"";
  useEffect(()=>{
    if(!id || (loaded?.id===id && loaded.bins>=bins))return;
    let current=true,retried=false;
    let timer:number|undefined,job:Pending|undefined;
    const request=()=>{
      const saved=cache.get(id);
      if(saved && saved.bins>=bins){
        cache.delete(id);
        cache.set(id,saved);
        setLoaded(saved);
        return;
      }
      const wait=Math.max(retryAfter,bins>2048?detailRetryAfter:0)-Date.now();
      if(wait>0){timer=window.setTimeout(request,Math.min(wait,2147483647));return;}
      job=acquire(id,bins);
      void job.result.then(detail=>{
        if(!current)return;
        if(detail)setLoaded(previous=>previous?.id===id && previous.bins>=detail.bins?previous:detail);
        if(detail && detail.bins>=bins)return;
        if(!retried){
          retried=true;
          if(detail)timer=window.setTimeout(request,60000);
          else request();
        }
        else setFailed(key);
      }).catch(()=>{if(current)setFailed(key);});
    };
    void Promise.resolve().then(()=>{
      if(!current)return;
      setFailed("");
      const saved=cache.get(id);
      if(saved && saved.bins>=bins)request();
      else {
        setLoaded(previous=>previous?.id===id?previous:saved??null);
        timer=window.setTimeout(request,150);
      }
    });
    return()=>{
      current=false;
      window.clearTimeout(timer);
      if(job && --job.users===0 && pending.delete(job))job.controller.abort();
    };
    // A completed download updates loaded. Only selection or zoom starts new work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[id,key,bins]);
  const detail=loaded?.id===id?loaded:null;
  return {waveform:detail?.value??null,status:!key?"none":detail && detail.bins>=bins?"ready":failed===key?"unavailable":"loading"};
}
