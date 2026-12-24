"use client";
import "./legacy-review.css";
import {useState} from "react";
import type {Trial} from "@/components/results-profile";
import {comparisonLookup,deleteBrowserTrial,notifySharingChoicesChanged} from "@/lib/browser-data";
type RecordRow={kind:string;id:string;localId?:string;trialId?:string};
export default function ComparisonDataActions({row,onDeleted}:{row:Trial;onDeleted?:(id:string)=>void}){
 const [busy,setBusy]=useState(false),[selected,setSelected]=useState<RecordRow|null>(null),[confirmation,setConfirmation]=useState(""),[error,setError]=useState("");
 const lookup=comparisonLookup(row);
 const link=`/my-data?trial=${encodeURIComponent(lookup.id)}&local=${encodeURIComponent(row.id)}&kind=${lookup.kind}`;
 async function prepare(){
   setBusy(true);
   setError("");
   try{
     const response=await fetch('/api/my-data',{cache:'no-store'});
     const result=await response.json() as {error?:string;records?:RecordRow[]};
     if(!response.ok)throw Error(result.error||'Sign in to verify server ownership.');
     const ids=new Set([row.id,row.serverTrialId].filter(Boolean));
     const match=(result.records||[]).find(r=>['vote','run','open'].includes(r.kind)&&[r.id,r.localId,r.trialId].some(id=>id&&ids.has(id)));
     if(!match)throw Error(
       'No verified server ownership was found. Older submissions need admin-assisted legacy review; nothing has been deleted.'
     );
     setSelected(match);
     setConfirmation('');
   }catch(e){setError(e instanceof Error?e.message:'Could not verify server ownership.');}finally{setBusy(false);}
 }
 async function erase(){
   if(!selected||confirmation!=='DELETE')return;
   setBusy(true);
   setError('');
   try{
     const response=await fetch('/api/my-data',
       {
         method:'DELETE',
         headers:{'Content-Type':'application/json'},
         body:JSON.stringify({scope:'one',kind:selected.kind,id:selected.id,confirmation})
       }
     );
     const result=await response.json() as {error?:string;records?:RecordRow[]};
     if(!response.ok)throw Error(result.error||'Server deletion failed.');
     try{deleteBrowserTrial(row.id);onDeleted?.(row.id);}catch{
       setError('Server deletion succeeded, but the browser copy could not be cleared. Clear it manually.');
     }
     setSelected(null);
     notifySharingChoicesChanged();
     window.dispatchEvent(new Event('yinyang-server-erased'));
   }catch(e){setError(e instanceof Error?e.message:'Deletion failed; browser copy kept.');}finally{setBusy(false);}
 }
 return <div className="trial-data-actions">
   <button type="button" disabled={busy} onClick={()=>void prepare()}>Delete from server and browser…</button>
   <a href={link}>Manage submission / request legacy review</a>
   {selected
     &&<div role="region" aria-label="Confirm server deletion">
       <p>
         Permanently erase this server comparison, its linked owned records and admin notes, then clear its browser
         copy. Current shared rankings and your browser tally will update. Saved protected archive results remain.
       </p>
       <label>Type DELETE<input value={confirmation} onChange={e=>setConfirmation(e.target.value)} autoComplete="off" /></label>
       <button type="button" disabled={busy||confirmation!=='DELETE'} onClick={()=>void erase()}>Permanently delete submission</button>
       <button type="button" disabled={busy} onClick={()=>setSelected(null)}>Cancel</button>
     </div>}
   {error&&<p role="alert">{error}</p>}
 </div>;
}
