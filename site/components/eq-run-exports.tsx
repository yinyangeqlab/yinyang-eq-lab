"use client";
import { PERSONAL_AREA_TITLE } from "@/lib/personal-area";
import {isSourceAutoEqTarget} from "@/lib/autoeq-target-sources";
import {useEffect,useMemo,useRef,useState} from "react";
import type {Point} from "@/lib/curves";
import type {HeadphoneMeasurement} from "@/lib/measurement";
import {earSetupCode,readEarSetup} from "@/lib/ear-setup";
import {WEB_FIT_CANDIDATE_COUNT,fitSampleRate,sampleRateLabel} from "@/lib/fitter-settings";
import {generateEqCandidates} from "@/lib/eq-candidates";
import type {FinalizedVariant} from "@/lib/preference-finalize";
import type {EqExportFile} from "@/lib/platform-eq-export";
import {loadLibraryEqs,measurementChannelMatch,saveLibraryEq} from "@/lib/music-library-eq";
import {measuredBy} from "@/lib/export-label";
import {downloadLocalFile} from "@/lib/channel-match-export";
import {recordAdminTestIfNeeded} from "@/lib/admin-test-store";
import {sharingAgreed} from "./use-consent-prompt";
import EqCandidateResults, { EqDeviceLimitFields } from "./eq-candidate-results";
import EqSampleRateField from "./eq-sample-rate-field";
import { sampleRateResultKeys, useEqDeviceLimits, useEqSampleRate, useGeneratedEqResults } from "@/lib/use-generated-eq-results";
/** Private, imported and unreviewed targets are never sent for research. Without the public list nothing is. */
async function isPublicTarget(id:string){
 if(isSourceAutoEqTarget(id))return false;
 if(id==="flat")return true;
 try{
   const response=await fetch("/api/targets?view=list");
   return response.ok&&(await response.json() as {id:string}[]).some(row=>row.id===id);
 }catch{return false;}
}
export default function EqRunExports({measurement,target,onCompare,scope="shootout"}:{
  onCompare?:()=>void;
  scope?:"shootout"|"personal";
  measurement:HeadphoneMeasurement;
  target:{id:string;name:string;creator?:string;points:Point[]}
}){
 const { limits, changeLimits } = useEqDeviceLimits();
 const { sampleRate, changeSampleRate } = useEqSampleRate();
 const [busy,setBusy]=useState(false),[progress,setProgress]=useState(0),[message,setMessage]=useState("");
 const localAutoEq=isSourceAutoEqTarget(target.id);
 // The same object while the measurement is the same, so a message or a save does not start the Qudelix choice again.
 const match=useMemo(()=>measurementChannelMatch(measurement),[measurement]);
 const abort=useRef<AbortController|null>(null);
 const priorKey=useMemo(()=>JSON.stringify([measurement.id,measurement.points,target.id,target.points]),[measurement,target]);
 const [key,olderKey]=sampleRateResultKeys(JSON.stringify([priorKey,measurement.type]),priorKey,sampleRate);
 const { result: previous, current: result, heading: resultsHeading, save: saveResults } = useGeneratedEqResults(scope, key, olderKey);
 useEffect(()=>()=>abort.current?.abort(),[key]);
 // Prepare collection headroom in batches while the listener reviews the fits.
 const canSave = !!result;
 useEffect(() => {
   if (canSave) return loadLibraryEqs(() => {});
 }, [canSave]);
 async function generate(){
   abort.current?.abort();
   const request=new AbortController();
   abort.current=request;
   setBusy(true);
   setProgress(0);
   setMessage("");
   try{
     const variants=await generateEqCandidates(measurement.points,target.points,request.signal,setProgress,measurement.type,sampleRate);
     if(!request.signal.aborted)saveResults(variants);
   }catch(error){
     if(!request.signal.aborted)setMessage(error instanceof Error?error.message:"Could not calculate these EQs.");
   }finally{if(abort.current===request)setBusy(false);}
 }
 async function download(file: EqExportFile, variant: FinalizedVariant) {
 // EQ downloads never wait for the data agreement.
 try{
   const own=file.saveAs??file;
   downloadLocalFile(own.filename,own.text,own.mime);
 }catch(error){setMessage(error instanceof Error?error.message:"Could not download this EQ.");return;}
 // The listener has the file. It is recorded for research only when they have already agreed, and only that copy can still fail.
 try{
 const record=await sharingAgreed()&&await isPublicTarget(target.id);
 const {filename,text:contents}=file;
 const format=filename.endsWith("-equalizerapo.txt")?"equalizerapo":filename.endsWith("-easyeffects.txt")?"easyeffects":"txt";
 const test=record&&await recordAdminTestIfNeeded("export",{targetName:target.name,exportKind:"eq",format,filename,contents,variant});
 if(!test&&record){const response=await fetch("/api/preference-exports",
   {
     method:"POST",
     headers:{"Content-Type":"application/json"},
     body:JSON.stringify({
       targetId:target.id,
       targetName:target.name,
       targetCreator:target.creator||"Target creator",
       measurementName:measurement.name,
       exportKind:"eq",
       format,
       filename,
       contents,
       settings:{source:"shootout-results",sampleRate:fitSampleRate(variant),earSetup:earSetupCode(readEarSetup())},
       curve:target.points,
       variant
     })
   }
 );
   if(!response.ok)throw Error(`Status ${response.status}`);
 }
   setMessage(record?"EQ downloaded.":"EQ downloaded on this device.");
 }catch{setMessage("Downloaded. The research copy was not saved.");}
 }
 function save(variant:FinalizedVariant){
   try{
     saveLibraryEq({
       id:crypto.randomUUID(),
       name:`${measurement.device||measurement.name} · ${target.name}`,
       fitter:{method:variant.method,bands:variant.bands},
       source:`Shootout result · ${variant.method} · ${variant.bands} bands`,
       engine:variant.engine,
       engineVersion:variant.engineVersion,
       sampleRate:variant.sampleRate,
       filters:variant.filters,
       preamp:variant.preamp,
       measurementId:measurement.id,
       headphone:measurement.device||measurement.name,
       channelMatch:match,
       target:localAutoEq?undefined:{...target}
     });
     setMessage(`EQ saved to ${PERSONAL_AREA_TITLE}, Tuning and Music Library.`);
   }catch(error){setMessage(error instanceof Error?error.message:"Could not save this EQ.");}
 }
 return <section className="eq-run-exports">
   <h3>EQs for {target.name}</h3>
   <p>
     Compare downloadable EQs for this target and your selected headphones. This does not change your shootout answers
     or the fitter used in that test. Show any generated fit and see where it differs from the target.
   </p>
   <EqDeviceLimitFields limits={limits} onChange={changeLimits}/>
   <EqSampleRateField value={sampleRate} onChange={changeSampleRate}/>
   <button type="button" disabled={busy} onClick={()=>void generate()}>{busy?`Comparing ${progress} / ${WEB_FIT_CANDIDATE_COUNT} EQs…`:"Generate EQ comparisons"}</button>
   {previous && !result && !busy
     && <p className="eq-results-caveat">Your headphones, target or sample rate changed. Generate the EQs again before downloading.</p>}
 {result && <section className="eq-results-section">
   <header className="eq-results-heading">
     <h3 ref={resultsHeading} tabIndex={-1}>Generated EQ Results</h3>
     <p>
       {result.saved
         ? "The last generated set is saved in this browser for this setup."
         : "These results are available in this tab. Browser storage is unavailable."} Fitted for {sampleRateLabel(sampleRate)}
       .
     </p>
   </header>
   <EqCandidateResults
     limits={limits}
     comparisonContext={{headphones:measurement.device||measurement.name,target:target.name}}
     channelMatch={match}
     onCompare={onCompare}
     key={`${key}:${limits.mainBands}`}
     variants={result.variants}
     raw={measurement.points}
     target={target.points}
     about={{headphones:measurement.device||measurement.name,measuredBy:measuredBy(measurement),target,tool:"Shootout results"}}
     exportBase={fit=>`shootout-${fit.method}-${fit.bands}band`}
     onDownload={(file,fit)=>void download(file,fit)}
     savesLocally={localAutoEq}
     onSave={save}
   />
 </section>}<p role="status">{message}</p></section>;
}
