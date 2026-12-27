"use client";

import {Fragment, useDeferredValue, useEffect, useId, useMemo, useRef, useState} from "react";
import {Segmented} from "@/components/kit";
import {FIT_BANDS, fitterNames, isRetiredMethod, type FitBands, type FitterMethod} from "@/lib/fitter-settings";
import {prepareSearchGroups, searchText} from "@/lib/search";

type Case = {
  id: string;
  name: string;
  type: "ie" | "oe";
  source: string;
  rig: string | null;
  target: string;
  assignment: string;
  state: "pending" | "partial" | "complete" | "failed";
};
type Index = {count:number; tested:number; entries:Case[]};
type Score = {method:FitterMethod; bands:FitBands; shapeRms:number; peakBoost:number; fallbackReason?:string};
type Scores = {fits:Score[]; failures:{method:FitterMethod; bands:FitBands}[]};
type Request<T> = {status:"loading" | "error"} | {status:"ready"; data:T};
const base = "/eq-fitting/catalog-v1";
const pageSize = 12;
// The scores sit under the chosen result, across the whole list. "dense" fills the row before them.
const resultGrid = {display:"grid",gridTemplateColumns:"repeat(auto-fit, minmax(min(100%, 220px), 1fr))",gridAutoFlow:"dense",gap:6};
const scoresRow = {gridColumn:"1 / -1",scrollMarginBottom:"calc(var(--yy-tabbar, 0px) + 12px)"};

export default function EqCatalogBenchmark() {
  const root = useRef<HTMLDivElement>(null);
  const scoresRef = useRef<HTMLElement>(null);
  const searchId = useId();
  const [open,setOpen] = useState(false);
  const [index,setIndex] = useState<Request<Index>>({status:"loading"});
  const [query,setQuery] = useState("");
  const [type,setType] = useState<"all" | Case["type"]>("all");
  const [shown,setShown] = useState(pageSize);
  const [active,setActive] = useState<Case>();
  const deferred = useDeferredValue(searchText(query));
  const [scores,setScores] = useState<Request<Scores>>({status:"loading"});
  const [bands,setBands] = useState<FitBands>(20);
  const [version,setVersion] = useState(0);

  // The index is large, so load it only once the search is on screen.
  useEffect(()=>{
    if (!root.current) return;
    const seen = new IntersectionObserver(entries=>{if (entries.some(entry=>entry.isIntersecting)) {setOpen(true);seen.disconnect();}});
    seen.observe(root.current);
    return ()=>seen.disconnect();
  },[]);

  useEffect(()=>{
    if (!open) return;
    const request = new AbortController();
    fetch(base+"/index.json",{signal:request.signal})
      .then(r=>{if(!r.ok) throw Error(); return r.json() as Promise<Index>;})
      .then(data=>{if(!request.signal.aborted) setIndex({status:"ready",data});})
      .catch(()=>{if(!request.signal.aborted) setIndex({status:"error"});});
    return ()=>request.abort();
  },[open,version]);

  const entries = index.status==="ready" ? index.data.entries : undefined;
  const search = useMemo(()=>{
    // Preparing the whole index takes a moment, so it waits for the first search.
    let prepared:ReturnType<typeof prepareSearchGroups<Case>> | undefined;
    return (text:string,include:(entry:Case)=>boolean)=>{
      prepared ??= prepareSearchGroups(entries ?? [],entry=>[entry.name,entry.source,entry.rig??""]);
      return prepared(text,include).flat();
    };
  },[entries]);
  const matches = useMemo(()=>{
    const include = (entry:Case)=>type==="all" || entry.type===type;
    return deferred ? search(deferred,include) : entries?.filter(include) ?? [];
  },[entries,search,deferred,type]);

  useEffect(()=>{
    if (!active || active.state==="pending" || active.state==="failed") return;
    const request=new AbortController();
    fetch(base+"/cases/"+active.id.slice(0,2)+".json",{signal:request.signal})
      .then(r=>{if(!r.ok) throw Error(); return r.json() as Promise<Record<string,Scores>>;})
      .then(shard=>{
        const data=shard[active.id];
        if (!data) throw Error();
        if (!request.signal.aborted) setScores({status:"ready",data});
      })
      .catch(()=>{if(!request.signal.aborted) setScores({status:"error"});});
    return ()=>request.abort();
  },[active]);

  useEffect(()=>{
    if (scores.status!=="ready") return;
    // The result first: closing the scores above it can move it off the screen.
    for (const part of [scoresRef.current?.previousElementSibling,scoresRef.current]) part?.scrollIntoView({block:"nearest"});
  },[scores]);

  function choose(entry:Case) {
    if (active?.id===entry.id) return;
    setScores({status:"loading"});
    setActive(entry);
  }
  // The case files also hold the fitters the site no longer offers.
  const shownAtLimit = (f:{method:FitterMethod; bands:FitBands}) => f.bands===bands && !isRetiredMethod(f.method);
  const results = scores.status==="ready" ? scores.data.fits.filter(shownAtLimit)
    .sort((a,b)=>Number(!!a.fallbackReason)-Number(!!b.fallbackReason) || a.shapeRms-b.shapeRms) : [];
  const failures = scores.status==="ready" ? scores.data.failures.filter(shownAtLimit) : [];

  return (
    <div className="catalog-benchmark" ref={root} tabIndex={-1}>
      {open && index.status==="loading" && <p role="status">Loading measurement index…</p>}
      {open && index.status==="error" && <p role="status">The measurement index could not load. <button type="button" onClick={()=>{setIndex({status:"loading"});setVersion(value=>value+1);root.current?.focus();}}>Retry</button></p>}
      {open && index.status==="ready" && <>
        {index.data.tested<index.data.count && <p>{index.data.tested.toLocaleString("en-US")} of {index.data.count.toLocaleString("en-US")} measurements tested.</p>}
        <label className="catalog-search" htmlFor={searchId}>Headphone name, source or rig
          <input id={searchId} type="search" value={query} placeholder="Search headphones or IEMs" onChange={event=>{setQuery(event.currentTarget.value);setShown(pageSize);setActive(undefined);}} />
        </label>
        <Segmented label="Headphone type" value={type} options={[{value:"all",label:"All"},{value:"ie",label:"In-ear"},{value:"oe",label:"Over-ear"}]} onChange={value=>{setType(value);setShown(pageSize);setActive(undefined);}} />
        <p role="status">{matches.length.toLocaleString("en-US")} {matches.length===1?"measurement":"measurements"}.</p>
        <p role="status" className="sr-only">{active && scores.status==="ready" && `Scores for ${active.name} loaded.`}</p>
        <div style={resultGrid}>
          {matches.slice(0,shown).map(entry=><Fragment key={entry.id}>
            <div className="catalog-result-list">
              <button type="button" aria-pressed={active?.id===entry.id} onClick={()=>choose(entry)}>
                <strong>{entry.name}</strong>
                <small>{entry.source} · {entry.rig??"Rig unlisted"}</small>
                <small>{entry.target}</small>
              </button>
            </div>
            {active?.id===entry.id && <section className="catalog-case" style={scoresRow} ref={scoresRef} tabIndex={-1} aria-label={active.name+" benchmark results"}>
              <h3>{active.name}</h3>
              <p>{active.source} · {active.rig??"Rig unlisted"}</p>
              <p>Target · {active.target}</p>
              {active.assignment==="AKG K52 tuning regression" && <p>Replay with a +0.3 dB mids adjustment.</p>}
              {active.state==="pending" && <p role="status">This case is still waiting to be tested.</p>}
              {active.state==="failed" && <p role="status">This case produced no valid fits.</p>}
              {active.state!=="pending" && active.state!=="failed" && scores.status==="loading" && <p role="status">Loading scores…</p>}
              {scores.status==="error" && <p role="status">The scores for this case could not load. <button type="button" onClick={()=>{setScores({status:"loading"});setActive({...active});scoresRef.current?.focus();}}>Retry</button></p>}
              {scores.status==="ready" && <>
                {active.state==="partial" && <p>Some fits were unavailable or used a fallback.</p>}
                <div className="fitter-controls"><div><span aria-hidden="true">Bands</span>
                  <Segmented label="Bands" value={String(bands)} options={FIT_BANDS.map(count=>({value:String(count),label:count}))} onChange={value=>setBands(Number(value) as FitBands)} />
                </div></div>
                <table className="fitter-score-table">
                  <caption>Level-matched RMS compares the curves from 20 Hz to 20 kHz, counting less below 40 Hz and above 10 kHz.</caption>
                  <thead><tr><th scope="col">Fitter</th><th scope="col">Level-matched RMS</th><th scope="col">Peak boost</th></tr></thead>
                  <tbody>{results.map(row=><tr key={row.method}>
                    <th scope="row">{fitterNames[row.method]}{row.fallbackReason && <span className="fitter-reference-note">Fallback</span>}</th>
                    <td>{row.shapeRms.toFixed(3)} dB</td>
                    <td>{row.peakBoost.toFixed(1)} dB</td>
                  </tr>)}</tbody>
                </table>
                {failures.map(row=><p key={row.method}>{fitterNames[row.method]} did not return a fit.</p>)}
              </>}
            </section>}
          </Fragment>)}
        </div>
        {matches.length>shown && <button className="yy-button" type="button" onClick={()=>setShown(count=>count+pageSize)}>Show more</button>}
      </>}
    </div>
  );
}
