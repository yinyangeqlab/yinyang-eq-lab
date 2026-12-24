"use client";
import {useEffect,useState} from "react";
import {ARCHIVE_TARGETS} from "@/lib/archive-targets";
import { targetDisplayName } from "@/lib/target-labels";
import type {ArchiveStudy,ArchiveV2Release} from "@/lib/archive-v2";
type Data={
  studies:ArchiveStudy[];
  releases:ArchiveV2Release[];
  accounting:{completed:number;spentNumerator:string;spentDenominator:string;programBound:number;nextScale:string;legacyEpsilon:number}
};
import {LEGACY_CUTOFF} from "@/lib/legacy-notice";
const names=new Map<string,string>(ARCHIVE_TARGETS.map(t=>[t.id,targetDisplayName(t.id,t.name)]));
export default function ProtectedArchive(){
 const [clock,setClock]=useState(Date.now);
 useEffect(()=>{const tick=()=>setClock(Date.now());const timer=window.setInterval(tick,1000);return()=>window.clearInterval(timer);},[]);

 const [sourceMode,setSourceMode]=useState("prospective"),[independent,setIndependent]=useState(false);
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[a,setA]=useState<string>(ARCHIVE_TARGETS[0].id),[b,setB]=useState<string>(ARCHIVE_TARGETS[1].id),[mode,setMode]=useState("blind"),[type,setType]=useState("ie"),[start,setStart]=useState(""),[end,setEnd]=useState(""),[confirmation,setConfirmation]=useState("");
 async function load(){
   try{
     const response=await fetch("/api/owner-research/archive",{cache:"no-store"});
     const result=await response.json() as Data&{error?:string};
     if(!response.ok)throw new Error(result.error||"Archive unavailable");
     setData(result);
   }catch(cause){setError(cause instanceof Error?cause.message:"Archive unavailable");}
 }
 useEffect(
   ()=>{
     const day=86400000,next=Math.floor(Date.now()/day)*day+day;
     // eslint-disable-next-line react-hooks/set-state-in-effect -- Bootstrap external browser/server state and expose loading or reset feedback before asynchronous completion.
     setStart(new Date(next).toISOString().slice(0,10));
     setEnd(new Date(next+7*day).toISOString().slice(0,10));
     void load();
   },
   []
 );
 async function act(body:Record<string,unknown>){
   setBusy(true);
   setError("");
   try{
     const response=await fetch("/api/owner-research/archive",
       {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}
     );
     const result=await response.json() as {error?:string};
     if(!response.ok)throw new Error(result.error||"Archive action failed");
     setConfirmation("");
     await load();
   }catch(cause){setError(cause instanceof Error?cause.message:"Archive action failed");}finally{setBusy(false);}
 }
 function download(release:ArchiveV2Release){
   const study=data?.studies.find(s=>s.id===release.studyId);
   const url=URL.createObjectURL(new Blob([JSON.stringify({study,release},null,2)],{type:"application/json"}));
   const link=document.createElement("a");
   link.href=url;
   link.download=`protected-study-${release.studyId}.json`;
   link.click();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section aria-label="Protected statistics archive">
   <h2>Protected Statistics Archive</h2>
   <p>
     Plan a target-pair question, then save one protected statistical result. Choose future comparisons, or use older
     comparisons from participants who choose to participate.
   </p>
   <details className="archive-method">
     <summary>How results, uncertainty and privacy accounting work</summary>
     <p>
       All eligible repeated answers contribute to each authenticated account’s average for a planned public target
       pair. The saved result contains a rounded preference and a conservative noise-only uncertainty range, or an
       inconclusive result. It contains no account IDs, exact counts, music details or participant histories.
     </p>
     <p>
       <strong>
         The range covers privacy noise and rounding, not population sampling uncertainty.
       </strong> An A/B leaning describes retained observations, not statistical significance or a representative
       population finding. Empty or tiny samples may be inconclusive. No minimum number of people is revealed.
     </p>
     <p>
       Future studies are planned before collection, with whole UTC days and an exclusive end. Historical studies use
       the fixed cutoff, independently verified ownership and separate optional participant permission, with at least
       seven days for review. Eligible public browser accounts and invitation accounts can qualify; shared admin
       accounts are excluded. Account ownership does not verify a unique person. Deletion or withdrawal before sealing
       excludes their data. Studies are sealed in collection-end order, so weak results cannot be skipped. Saved results
       survive later deletion; inconclusive results also consume their release allocation. Sealing again returns the
       same result.
     </p>
   </details>
 {data
   &&<p>
     {data.accounting.completed} protected releases saved. Spent ε: {(Number(data.accounting.spentNumerator)/Number(data.accounting.spentDenominator)).toFixed(
       4
     )}
     ; this program’s total bound over future releases is ε ≤ {data.accounting.programBound.toFixed(4)}
     . Legacy release cost: {data.accounting.legacyEpsilon.toFixed(4)}
     . Later releases receive less privacy allocation and require more data for useful precision. Account deletion,
     growth and a new year do not reset accounting.
   </p>}
 {sourceMode==="retrospective"
   &&<aside className="archive-explainer" aria-label="How historical studies work">
     <h3>Retrospective Means Using Older Comparisons</h3>
     <p>
       You do not need every past participant to return. This study includes only eligible older comparisons with
       verified ownership and separate permission for this study. Unverified or non-opted-in records stay outside the
       protected archive; creating a plan does not delete them.
     </p>
     <ol>
       <li>You save a question: target pair, music mode and headphone category.</li>
       <li>
         Interested testers request ownership review in My Data. You verify their specific records; they then opt into
         this study themselves.
       </li>
       <li>
         After at least seven days, you may seal the protected result. Genuine eligible repeats contribute; tiny samples
         can be inconclusive.
       </li>
     </ol>
     <p>
       Participation is voluntary. The result describes participating accounts’ retained comparisons, and may differ
       from the full historical dataset. You can also leave older data in private analysis and plan a future study
       instead. Future studies use the current participation agreement without this legacy-recovery process.
     </p>
   </aside>}
 <div className="owner-filters archive-plan-form">
   <label>
     Study source
     <select value={sourceMode} disabled={busy} onChange={e=>setSourceMode(e.target.value)}>
       <option value="prospective">Future comparisons</option>
       <option value="retrospective">Verified historical comparisons (optional participant permission)</option>
     </select>
   </label>
   {sourceMode==="retrospective"
     &&<>
       <p>
         Fixed historical cutoff: {new Date(LEGACY_CUTOFF).toISOString()}
         . At least seven days for participant review before sealing. Ownership approval does not opt anybody in.
       </p>
       <label className="admin-checkbox">
         <input
           type="checkbox"
           checked={independent}
           onChange={e=>setIndependent(e.target.checked)}
         /> This question was chosen independently of private preferences, participation counts and identities.
       </label>
     </>}
   <label>
     Target A
     <select value={a} disabled={busy} onChange={e=>setA(e.target.value)}>
       {ARCHIVE_TARGETS.map(t=><option key={t.id} value={t.id}>{names.get(t.id)}</option>)}
     </select>
   </label>
   <label>
     Target B
     <select value={b} disabled={busy} onChange={e=>setB(e.target.value)}>
       {ARCHIVE_TARGETS.map(t=><option key={t.id} value={t.id}>{names.get(t.id)}</option>)}
     </select>
   </label>
   <label>
     Music mode
     <select value={mode} onChange={e=>setMode(e.target.value)}>
       <option value="blind">Site-selected music</option>
       <option value="bring">Own music</option>
     </select>
   </label>
   <label>
     Headphone category
     <select value={type} onChange={e=>setType(e.target.value)}>
       <option value="ie">In-ear</option>
       <option value="oe">Over-ear</option>
     </select>
   </label>
   <label hidden={sourceMode==="retrospective"}>
     First UTC day
     <input type="date" value={start} onChange={e=>setStart(e.target.value)} />
   </label>
   <label hidden={sourceMode==="retrospective"}>
     End UTC day (exclusive)
     <input type="date" value={end} onChange={e=>setEnd(e.target.value)} />
   </label>
   <label>Type PLAN ARCHIVE STUDY<input value={confirmation} onChange={e=>setConfirmation(e.target.value)} autoComplete="off" /></label>
   <button type="button" disabled={busy||a===b||!start||!end||sourceMode==="retrospective"&&!independent||confirmation!=="PLAN ARCHIVE STUDY"} onClick={()=>void act({action:"plan",sourceMode,independentQuestion:independent,targetA:[a,b].sort()[0],targetB:[a,b].sort()[1],mode,headphoneType:type,startAt:Date.parse(start+"T00:00:00Z"),endAt:Date.parse(end+"T00:00:00Z"),confirmation})}>Save immutable study plan</button>
   <button type="button" disabled={busy} onClick={()=>void load()}>Refresh archive</button>
 </div>
   <p>
     Archive A/B order follows the saved public target IDs, shown below. Plan metadata is public research information;
     raw participant data remains private. Download only the saved protected bundle for sharing. Protect ledger backups:
     restoring an older database must not allow another release of a saved result.
   </p>
   {error&&<p role="alert">{error}</p>}
 {data?.studies.map(study=>{
   const release=data.releases.find(r=>r.studyId===study.id);
   const next=data.studies.filter(s=>!data.releases.some(r=>r.studyId===s.id)).sort((a,b)=>a.end_at-b.end_at||a.id.localeCompare(b.id))[0]?.id;
   return <article key={study.id}>
     <h3>{names.get(study.target_a)} / {names.get(study.target_b)}</h3>
     <p>
       {study.source_mode==="retrospective"
         ?"Retrospective · independently verified ownership and separate optional permission required"
         :"Prospective"}
       {study.seal_after&&<> · Review/sealing opens {new Date(study.seal_after).toLocaleString()}</>}
       <br/>
       A: {names.get(study.target_a)} · B: {names.get(study.target_b)}
       <br/>
       {study.source_mode==="retrospective"
         ?`Historical submissions before ${new Date(study.end_at).toISOString()}`
         :`${new Date(study.start_at).toISOString().slice(0,10)} to ${new Date(study.end_at).toISOString().slice(0,10)} UTC (end exclusive)`} · {study.mode} · {study.headphone_type}
     </p>
     {release
       ?<>
         <p>
           <strong>
             {release.result.outcome==="inconclusive"
               ?"Inconclusive"
               :release.result.outcome==="a-leaning"?"Observed preference leans A":"Observed preference leans B"}
           </strong>
           <br/>
           {release.result.preferencePercent===null
             ?"No informative point estimate"
             :`${release.result.preferencePercent}% estimated A preference`} · range {release.result.lowerPercent}
           –
           {release.result.upperPercent}
           %
           <br/>
           At least 95% noise-only coverage; this is not a population confidence interval.
         </p>
         <button type="button" onClick={()=>download(release)}>Download saved protected result</button>
       </>
       :<button type="button" disabled={busy||clock<Math.max(study.end_at,study.seal_after||0)||next!==study.id} onClick={()=>{if(window.confirm("Seal this result once? Inconclusive results also spend privacy allocation. It will survive later source deletion and cannot be rerolled."))void act({action:"seal",studyId:study.id,confirmation:"SEAL PROTECTED RESULT"});}}>{clock<Math.max(study.end_at,study.seal_after||0)?"Waiting for collection / participant review to close":next!==study.id?"Seal earlier planned study first":"Seal protected result once"}</button>}
   </article>;
 })}
 </section>;
}
