"use client";
import { useState } from "react";
import { captureSyncPayload } from "@/lib/browser-sync.mjs";
import { saveError } from "@/lib/request-error";
export default function HistoryCapture(){
  const [code,setCode]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
  return <details className="profile-manager">
    <summary>Owner’s historical Brave transfer</summary>
    <p>
      For the site owner’s original Brave session only. A history-capture code issued in the admin console sends this
      browser’s saved site results and settings to a private review. It does not move, publish or change votes.
      Credentials, admin test data and music files are excluded.
    </p>
    <label>
      History-capture code <input value={code} autoComplete="off" maxLength={43} onChange={event=>setCode(event.target.value)}/>
    </label>
    <button disabled={busy||!code.trim()} onClick={async()=>{setBusy(true);setMessage("");try{const response=await fetch("/api/my-data/yinyangeq-link",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code:code.trim(),payload:captureSyncPayload(localStorage)})}),result=await response.json() as {error?:string};if(!response.ok)throw Error(result.error);setCode("");setMessage("Captured privately. Review the exact historical records in the admin console before moving anything.");}catch(cause){setMessage(saveError(cause,"The history was not captured.","the admin console"));}finally{setBusy(false);}}}>Capture for private review</button>
    <p role="status">{message}</p>
    <a href="/my-profile">YinYangEQ private publication controls</a>
  </details>;
}
