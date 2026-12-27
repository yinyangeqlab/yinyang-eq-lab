"use client";
import {useEffect,useState} from "react";
import { listenerNicknameError, NICKNAME_BRAND_RULE } from "@/lib/listener-nickname";
import { saveError } from "@/lib/request-error";
export default function ListenerNicknamePanel({initialNickname,sharedAdmin=false}:{initialNickname:string;sharedAdmin?:boolean}) {
 const [saved,setSaved]=useState(initialNickname),[value,setValue]=useState(initialNickname),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
 const nicknameIssue=listenerNicknameError(value);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- Reconcile a newly loaded account nickname without relying on the previous account edit state.
 useEffect(()=>{setSaved(initialNickname);setValue(initialNickname);},[initialNickname]);
 useEffect(
   ()=>{
     let alive=true;
     const refresh=async()=>{
       try{
         const r=await fetch("/api/my-data?view=name",{cache:"no-store"});
         if(!r.ok)return;
         const d=await r.json() as {nickname?:string};
         if(alive){setSaved(d.nickname||"");setValue(current=>current===saved ? d.nickname||"" : current);}
       }catch{}
     };
     window.addEventListener("focus",refresh);
     return()=>{alive=false;window.removeEventListener("focus",refresh);};
   },
   [saved]
 );
 async function save(nickname:string){
   if(busy)return;
   setBusy(true);
   setError("");
   setMessage("");
   try{
     const r=await fetch("/api/my-data",
       {method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"nickname",nickname})}
     );
     const d=await r.json() as {nickname?:string;error?:string};
     if(!r.ok)throw new Error(d.error||"Nickname could not be saved.");
     setSaved(d.nickname||"");
     setValue(d.nickname||"");
     setMessage(
       d.nickname?"Nickname saved for this account and its linked browsers.":"Nickname removed from this account and its linked browsers."
     );
   }catch(e){setError(saveError(e,"Nickname could not be saved.","your nickname"));}finally{setBusy(false);}
 }
 return <section aria-labelledby="nickname-heading">
   <h3 id="nickname-heading">Listener Nickname (Optional)</h3>
   <p>
     Choose a nickname so the site administrator can recognise your submissions across browsers you link through Sync.
     Avoid your real name or email address. Your nickname will not appear in public rankings.
   </p>
   {sharedAdmin
     ?<p>The shared admin account does not use a listener nickname.</p>
     :<form onSubmit={e=>{e.preventDefault();void save(value);}}>
       <label htmlFor="listener-nickname">
         Nickname
         <input
           id="listener-nickname"
           name="nickname"
           value={value}
           maxLength={80}
           autoComplete="off"
           spellCheck={false}
           disabled={busy}
           aria-describedby="nickname-help nickname-brand-rule"
           aria-invalid={!!nicknameIssue}
           onChange={e=>setValue(e.target.value)}
         />
       </label>
       <p id="nickname-help">
         Up to 40 characters. No email address is needed. Leave blank to participate without a nickname. This does not
         verify your identity or enable activity monitoring.
       </p>
       <p id="nickname-brand-rule">{NICKNAME_BRAND_RULE} <a href="mailto:yinyangeqlab@gmail.com">Contact the admin/owner</a>.</p>
       {nicknameIssue&&<p className="nickname-flag" role="alert">{nicknameIssue}</p>}
       <div className="nickname-actions">
         <button type="submit" disabled={busy||value===saved}>{busy?"Saving…":"Save nickname"}</button>
         <button type="button" disabled={busy||!saved} onClick={()=>void save("")}>Remove nickname</button>
       </div>
       <p>
         Linked browsers share this account setting; reload My Data to see updates. Removing it does not delete your
         submissions. <a href="/privacy">Privacy Notice</a>
       </p>
     </form>}
   {error&&<p role="alert">{error}</p>}
   {message&&<p role="status">{message}</p>}
 </section>;
}
