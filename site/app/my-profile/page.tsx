"use client";
import AccountDeviceStatus from "@/components/account-device-status";
import AccountPageHeading, {AccountSectionLinks} from "@/components/account-page-heading";
import ProfileCategorySharing from "@/components/profile-category-sharing";
import AccountSyncManager from "@/components/account-sync-manager";
import { useCallback,useEffect,useRef,useState } from "react";
import ProfileEntry from "@/components/profile-entry";
import { loadError,saveError } from "@/lib/request-error";
import { captureSyncPayload } from "@/lib/browser-sync.mjs";
import type { ProfilePayload } from "@/lib/yinyangeq-records";
type Entry={kind:string;sourceId:string;state:string;payload:ProfilePayload;previewHash:string;removed:boolean};
async function post(body:unknown){
  const response=await fetch("/api/my-profile",
    {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}
  ),result=await response.json() as {entries:Entry[];hasMore:boolean;error?:string;payload:ProfilePayload;hash:string};
  if(!response.ok)throw Error(result.error);
  return result;
}
export default function Page(){
  const [page,setPage]=useState(1),[data,setData]=useState<{entries:Entry[];hasMore:boolean}|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[review,setReview]=useState<{entry:Entry;payload:ProfilePayload;hash:string;files:boolean}|null>(
    null
  ),[snapshotName,setSnapshotName]=useState("Before browser changes");
  const requestVersion=useRef(0);
 const [loading,setLoading]=useState(true);
 const load=useCallback(async()=>{
  const version=++requestVersion.current;setLoading(true);setError("");
  try{
    const response=await fetch(`/api/my-profile?page=${page}`,{cache:"no-store"}),result=await response.json() as {
      entries:Entry[];
      hasMore:boolean;
      error?:string;
      payload:ProfilePayload;
      hash:string
    };
    if(version!==requestVersion.current)return;
    if(!response.ok)throw Error(result.error||"Profile activity could not be loaded.");
    setData(result);
  }
  catch(cause){if(version===requestVersion.current)setError(loadError(cause,"Profile activity could not be loaded."));}
  finally{if(version===requestVersion.current)setLoading(false);}
 },[page]);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- Bootstrap external browser/server state and expose loading or reset feedback before asynchronous completion.
 useEffect(()=>{const requests=requestVersion;void load();return()=>{requests.current++;};},[load]);
   async function action(work:()=>Promise<unknown>){
     setBusy(true);
     setError("");
     try{await work();await load();}catch(cause){setError(saveError(cause,"The change was not saved.","your saved activity"));}finally{setBusy(false);}
   }
 return <main className="profile-page alpha-account">
   <AccountPageHeading
     eyebrow="Your listening account"
     title="Your YinYangEQ Profile"
     actions={<a href="/listeners/yinyangeq">View public profile</a>}
   >
     <p>
       Everything starts private. Review the exact public view before publishing. Hiding changes visibility; permanently
       removing a contribution and its ranking effect is managed in <a href="/my-data">My Data</a>
       .
     </p>
   </AccountPageHeading>
   <AccountSectionLinks
     links={[
       ...(data ? [{href:"#profile-sharing",label:"Publication choices"},{href:"#profile-sync",label:"Sync & recovery"}] : []),
       {href:"#profile-entries",label:"Saved activity"}
     ]}
   />
   {error&&<p role="alert">{error}</p>}
 {data&&<AccountDeviceStatus/>}
 {data&&<div id="profile-sharing"><ProfileCategorySharing onChanged={load}/></div>}
 {data&&<div id="profile-sync"><AccountSyncManager /></div>}
   {data
     &&<details>
       <summary>Optional browser recovery snapshot</summary>
       <p>
         Your saved results and settings sync automatically across approved devices and persist indefinitely. Optional
         recovery snapshots are additional private copies. Music files, credentials and admin tests are excluded.
         Recovery snapshots require a fresh private recovery approval. For everyday use, connect another device from
         Sync settings.
       </p>
       <label>Snapshot name <input value={snapshotName} maxLength={60} onChange={event=>setSnapshotName(event.target.value)}/></label>
       <button disabled={busy} onClick={()=>action(()=>post({action:"snapshot",label:snapshotName,payload:captureSyncPayload(localStorage)}))}>Save private snapshot</button>
     </details>}
 {review
   &&<section className="profile-review" aria-label="Public preview">
     <h2>Review Before Publishing</h2>
     <ProfileEntry entry={review.payload}/>
     <p>Only the fields shown here will appear publicly.</p>
     <div className="profile-actions">
       <button disabled={busy} onClick={()=>action(async()=>{await post({state:"published",kind:review.entry.kind,sourceId:review.entry.sourceId,includeFiles:review.files,previewHash:review.hash});setReview(null);})}>Publish this entry</button>
       <button onClick={()=>setReview(null)}>Cancel</button>
     </div>
   </section>}
 <div id="profile-entries" aria-busy={loading}>
   {loading&&<p role="status">Loading saved activity…</p>}
   {data?.entries.map(entry=><section key={`${entry.kind}:${entry.sourceId}`} className="profile-entry">
     <span>{entry.state}{entry.removed?" · removed from publication":""}</span>
     <ProfileEntry entry={entry.payload}/>
     <div className="profile-actions">
       <button disabled={busy||entry.removed} onClick={()=>action(async()=>{const result=await post({action:"preview",kind:entry.kind,sourceId:entry.sourceId});setReview({entry,...result,files:false});})}>Review public preview</button>
       {["measurement","target","export"].includes(entry.kind)
         &&<button disabled={busy||entry.removed} onClick={()=>action(async()=>{const result=await post({action:"preview",kind:entry.kind,sourceId:entry.sourceId,includeFiles:true});setReview({entry,...result,files:true});})}>Review with cleaned files</button>}
       <button disabled={busy} onClick={()=>action(()=>post({kind:entry.kind,sourceId:entry.sourceId,state:"hidden"}))}>Hide</button>
       {entry.kind==="history"
         &&<button disabled={busy} onClick={()=>{if(window.confirm("Permanently delete this journal entry? Any shared copy and saved recovery snapshots are removed. This does not undo a current song rating or change browser results."))void action(async()=>{const response=await fetch("/api/my-profile",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({sourceId:entry.sourceId,confirmation:"DELETE PRIVATE JOURNAL ENTRY"})});if(!response.ok)throw Error("Journal entry could not be deleted.");});}}>Delete journal entry</button>}
     </div>
   </section>)}
   {data&&!data.entries.length&&<p>No saved account activity on this page yet.</p>}
   {data
     &&<div className="profile-actions">
       <button disabled={page===1||busy||loading} onClick={()=>setPage(page-1)}>Previous</button>
       {data?.hasMore&&<button disabled={busy||loading} onClick={()=>setPage(page+1)}>Next</button>}
     </div>}
 </div>
 </main>;
}
