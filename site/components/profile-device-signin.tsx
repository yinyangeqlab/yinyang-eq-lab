"use client";
import { useEffect,useState } from "react";
import { loadError,saveError } from "@/lib/request-error";
import { isReplaceableSiteKey,replaceSyncStorage,validateSyncPayload } from "@/lib/browser-sync.mjs";
type Preview={label:string;snapshot:ReturnType<typeof validateSyncPayload>|null;snapshotDigest:string|null;snapshotLabel:string|null};
const pendingKey="yinyang-profile-signin-pending";
async function call(body?:unknown){
  const response=await fetch("/api/profile-access",
    body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{cache:"no-store"}
  ),result=await response.json() as Preview&{redirect:string;error?:string};
  if(!response.ok)throw Object.assign(Error(result.error),{status:response.status});
  return result;
}
export default function ProfileDeviceSignIn(){
  const [code,setCode]=useState(""),[preview,setPreview]=useState<Preview|null>(null),[accepted,setAccepted]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{call().then(setPreview).catch(()=>{});},[]);
  async function claim(){
    setBusy(true);
    setError("");
    try{
      if(sessionStorage.getItem(pendingKey))throw Error("Finish or resolve the pending sign-in before claiming another code.");
      await call({action:"claim",code:code.trim()});
      setCode("");
      setPreview(await call());
    }catch(cause){setError(loadError(cause,"The code could not be checked."));}finally{setBusy(false);}
  }
 async function complete(){if(!preview)return;setBusy(true);setError("");let applied=false;try{
 if(preview.snapshot){
  const existing=sessionStorage.getItem(pendingKey);
  if(existing){
    const pending=JSON.parse(existing);
    if(pending.digest!==preview.snapshotDigest)throw Error("Recovery data changed. Resolve the pending replacement before continuing.");
  }
  else {
    if(!accepted)throw Error("Review and accept replacement first.");
    sessionStorage.setItem(
      pendingKey,
      JSON.stringify({
        digest:preview.snapshotDigest,
        backup:Object.fromEntries(Object.keys(localStorage).filter(key=>isReplaceableSiteKey(key)).map(key=>[key,localStorage.getItem(key)]))
      })
    );
    try{replaceSyncStorage(localStorage,preview.snapshot);}catch(cause){sessionStorage.removeItem(pendingKey);throw cause;}
  }
  applied=true;
 }
 const result=await call({action:"complete",replacementApplied:applied,snapshotDigest:preview.snapshotDigest});
   sessionStorage.removeItem(pendingKey);
   if(preview.snapshot){try{localStorage.setItem("yinyang-account-sync-paused","true");}catch{}}
   window.location.replace(result.redirect);
 }catch(cause){
   const failure=cause as Error&{status?:number};
   if(applied&&failure.status&&failure.status>=400){
     try{
       const pending=JSON.parse(sessionStorage.getItem(pendingKey)||"null");
       if(pending?.backup){
         for(const key of Object.keys(localStorage))if(isReplaceableSiteKey(key))localStorage.removeItem(key);
         for(const [key,value]of Object.entries(pending.backup))localStorage.setItem(key,String(value));
       }
       sessionStorage.removeItem(pendingKey);
     }catch{
       setError("Sign-in failed and the browser backup could not be restored. Keep this tab open for recovery.");
       setBusy(false);
       return;
     }
   }
   setError(
     applied&&!failure.status
       ?"Sign-in confirmation is pending. Keep this tab open and retry Finish sign-in. "+loadError(cause,"")
       :saveError(cause,"Sign-in did not finish.","whether this browser is signed in")
   );
 }finally{setBusy(false);}
 }
 return <div className="profile-device-signin">
   <p>
     Already signed in on another device? Open Sync there to approve this browser. Use the form below only if you have a
     private recovery code.
   </p>
   {error&&<p role="alert">{error}</p>}
   {preview
     ?<section>
       <h2>{preview.label}</h2>
       {preview.snapshot
         ?<>
           <p>
             Recovery snapshot: <strong>{preview.snapshotLabel}</strong>
             . This replaces this browser’s saved site results and settings. Music files and admin tests are excluded.
             Automatic sync pauses after recovery to preserve this reviewed copy. Review My profile before resuming.
           </p>
           <ul>
             {Object.keys(preview.snapshot.values).filter(key=>key!=="target-lab-voter").map(key=><li key={key}>{key.replace(/^target-lab-/,"").replaceAll("-"," ")}</li>)}
           </ul>
           <label>
             <input
               type="checkbox"
               checked={accepted}
               onChange={event=>setAccepted(event.target.checked)}
             /> Replace this browser’s saved site data with this snapshot.
           </label>
         </>
         :<p>
           Account sync starts after sign-in only when enabled in the shared data choices form. If the account has no
           synced data yet, this browser supplies the starting results and settings. Otherwise compatible existing local
           and account data merge; conflicting values wait for review, keeping both copies. Existing server history is
           moved only through the separate reviewed history-transfer process. Music files, active playback, credentials
           and admin tests are excluded.
         </p>}
       <p>
         Signing in here ends this browser’s admin session. Review participation and sync consent in the shared data
         form; signing in does not grant new research permissions. You can optionally name this device/browser in Sync
         settings, where the names appear in the device list.
       </p>
       <button disabled={busy||!!preview.snapshot&&!accepted&&!sessionStorage.getItem(pendingKey)} onClick={complete}>Finish sign-in</button>
     </section>
     :<section>
       <form onSubmit={event=>{event.preventDefault();if(!busy&&code.trim())void claim();}}>
         <label>
           Device approval code <input
             autoComplete="off"
             autoCapitalize="none"
             spellCheck={false}
             value={code}
             onChange={event=>setCode(event.target.value)}
             maxLength={43}
           />
         </label>
         <button type="submit" disabled={busy||!code.trim()}>Review device sign-in</button>
       </form>
     </section>}
 </div>;
}
