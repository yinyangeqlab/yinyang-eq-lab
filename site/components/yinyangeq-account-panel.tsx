"use client";
import AccountSyncManager from "@/components/account-sync-manager";
import { useEffect,useState } from "react";
type Device={id:string;label:string;revoked_at:number|null};
type Grant=Device&{completed_at:number|null;cancelled_at:number|null;expires_at:number};
type Snapshot={id:string;label:string};
type Capture={id:string;captured:number};
type HistoryRow={kind:string;id:string;title:string;verified:boolean;needsIndependentReview:boolean};
type History={claimId:string;digest:string;rows:HistoryRow[]};
type State={created:boolean;devices:Device[];grants:Grant[];snapshots:Snapshot[];captures:Capture[]};
async function api(body?:unknown){
  const response=await fetch("/api/owner-research/yinyangeq",
    body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{cache:"no-store"}
  ),result=await response.json() as State&History&{code?:string;error?:string;moved?:number};
  if(!response.ok)throw Error(result.error);
  return result;
}
export default function YinYangAccountPanel(){
 const [clock,setClock]=useState(Date.now);
 useEffect(()=>{const tick=()=>setClock(Date.now());const timer=window.setInterval(tick,1000);return()=>window.clearInterval(timer);},[]);
const [data,setData]=useState<State|null>(null),[error,setError]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[label,setLabel]=useState("Brave"),[snapshot,setSnapshot]=useState(""),[secret,setSecret]=useState<{code:string;type:string}|null>(null),[history,setHistory]=useState<History|null>(null),[selected,setSelected]=useState<string[]>([]),[verified,setVerified]=useState(false),[reason,setReason]=useState(""),[confirmation,setConfirmation]=useState("");
  async function load(){setData(await api());}
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Bootstrap external browser/server state and expose loading or reset feedback before asynchronous completion.
  useEffect(()=>{load().catch(cause=>setError(cause.message));},[]);
  async function action(work:()=>Promise<unknown>){
    setError("");
    setMessage("");
    setBusy(true);
    try{await work();await load();}catch(cause){setError((cause as Error).message);}finally{setBusy(false);}
  }
 return <section className="profile-manager">
   <h2>Listening Account Recovery</h2>
   <p>
     A separate participant identity with no admin access. Activity stays private until published from that account.
     Everyday listening and device linking use the normal account pages. These optional admin controls are for recovery;
     they cannot publish as the participant.
   </p>
   {error&&<p role="alert">{error}</p>}
   {message&&<p role="status">{message}</p>}
   {!data
     ?<p>Loading account controls…</p>
     :!data.created
       ?<button disabled={busy} onClick={()=>action(()=>api({action:"create"}))}>Create separate participant identity</button>
       :<>
 <section aria-label="Sign in on this browser" className="profile-review">
   <h3>Use Your Listening Account</h3>
   <p>
     Create a single-use sign-in below, then enter its device approval code here. Finishing signs this browser into your
     participant account and ends its admin session. You can return through Admin login to manage devices.
   </p>
   <a className="primary" href="/profile-access">Open listening-account sign-in</a>
 </section>
 <details open>
   <summary>Approve or recover a device</summary>
   <label>Device name <input value={label} onChange={event=>setLabel(event.target.value)} maxLength={60}/></label>
   <label>
     Optional recovery snapshot <select value={snapshot} onChange={event=>setSnapshot(event.target.value)}>
       <option value="">Automatic account sync (recommended)</option>
       {data.snapshots.map(row=><option key={row.id} value={row.id}>{row.label}</option>)}
     </select>
   </label>
   <button disabled={busy} onClick={()=>action(async()=>{const result=await api({action:"grant",label,snapshotId:snapshot});setSecret({code:result.code!,type:"Device sign-in · expires in 10 minutes"});})}>Create single-use sign-in</button>
   <p>
     Enter the device approval code above for this browser, or open <a href="/profile-access" target="_blank" rel="noreferrer">Device
     sign-in
     </a> on another device. This works with public invitations disabled. Signing in clears that browser’s admin cookie.
     To replace access, revoke the old device and approve a fresh one.
   </p>
   <ul>
     {data.devices.map(row=><li key={row.id}>
       {row.label} · {row.revoked_at?"Revoked":"Approved"} {!row.revoked_at
         &&<button disabled={busy} onClick={()=>action(()=>api({action:"revoke",id:row.id}))}>Revoke access</button>}
     </li>)}
   </ul>
   {data.grants.filter(row=>!row.completed_at&&!row.cancelled_at&&row.expires_at>clock)
     .map(row=><p key={row.id}>
       {row.label} · pending <button disabled={busy} onClick={()=>action(()=>api({action:"cancel",id:row.id}))}>Cancel sign-in</button>
     </p>)}
 </details>
 <p>
   Automatic sync links the first approved browser’s saved results and settings, then keeps approved devices updated.
   Data is private and retained indefinitely; routine monitoring cleanup and archives exclude this account.
 </p>
   <AccountSyncManager admin />
   <details>
     <summary>Optional private recovery snapshots</summary>
     <p>
       Normal device sign-in automatically uses the account’s synced data. Selecting an optional recovery snapshot
       instead requires explicit replacement review and pauses automatic sync on that browser, so recovery is not
       overwritten. Review the recovered copy in My profile before resuming sync. Approved participant devices now sync
       saved results and settings automatically. These optional snapshots are for deliberate recovery only. Recovery
       always requires a fresh device approval. Deleted server submissions are filtered out at recovery time.
     </p>
     {data.snapshots.map(row=><p key={row.id}>
       {row.label} <button disabled={busy} onClick={()=>action(()=>api({action:"delete-snapshot",id:row.id}))}>Delete snapshot</button>
     </p>)}
   </details>
 <details>
   <summary>Review historical Brave contributions</summary>
   <p>
     First capture the original Brave session in My Data using a one-use history code. Then sign Brave into YinYangEQ
     and review its participation agreement. A reviewed move preserves the original test data and moves complete linked
     comparisons. It does not publish them.
   </p>
   <button disabled={busy} onClick={()=>action(async()=>{const result=await api({action:"capture"});setSecret({code:result.code!,type:"Brave history capture · expires in 15 minutes"});})}>Create history-capture code</button>
   {data.captures.filter(row=>row.captured).map(row=><p key={row.id}>
     <button disabled={busy} onClick={()=>action(async()=>{setHistory(await api({action:"preview-history",id:row.id}));setSelected([]);setConfirmation("");})}>Review captured history</button>
   </p>)}
 </details>
 {history
   &&<section className="profile-review">
     <h3>Historical Move Preview</h3>
     <p>
       Select up to ten entries. Linked records move together. Entries requiring independent review need evidence beyond
       a browser ID. If any ownership or song-rating conflict occurs, the entire batch stops.
     </p>
     {history.rows.map(row=><label key={`${row.kind}:${row.id}`}>
       <input
         type="checkbox"
         checked={selected.includes(`${row.kind}:${row.id}`)}
         onChange={event=>setSelected(
           event.target.checked?[...selected,`${row.kind}:${row.id}`]:selected.filter(key=>key!==`${row.kind}:${row.id}`)
         )}
       /> {row.title} · {row.verified?"Captured source matches":"Independent verification required"}
     </label>)}
     <label>
       <input
         type="checkbox"
         checked={verified}
         onChange={event=>setVerified(event.target.checked)}
       /> I independently verified the selected historical records.
     </label>
     <label>Verification notes <input value={reason} onChange={event=>setReason(event.target.value)} maxLength={500}/></label>
     <label>
       Type MOVE VERIFIED HISTORICAL RECORDS <input value={confirmation} onChange={event=>setConfirmation(event.target.value)}/>
     </label>
     <button disabled={busy||!selected.length||selected.length>10||confirmation!=="MOVE VERIFIED HISTORICAL RECORDS"} onClick={()=>action(async()=>{const roots=history.rows.filter(row=>selected.includes(`${row.kind}:${row.id}`)).map(({kind,id})=>({kind,id}));const result=await api({action:"move-history",id:history.claimId,selected:roots,digest:history.digest,independentlyVerified:verified,reason,confirmation});setMessage(`${result.moved} linked records moved privately.`);setHistory(await api({action:"preview-history",id:history.claimId}));setSelected([]);setConfirmation("");})}>Move reviewed batch</button>
   </section>}
 </>}
   {secret
     &&<aside className="profile-code">
       <strong>{secret.type}</strong>
       <p><code>{secret.code}</code></p>
       <p>
         {secret.type.startsWith("Device")
           ?"Enter this code in Sign in on this browser above, or at /profile-access on your other device. "
           :"Use this history-capture code in My Data in the original browser; it is not a sign-in code. "}
         Keep this code private. It will not be shown again after closing this panel.
       </p>
       <button onClick={()=>setSecret(null)}>Hide code</button>
     </aside>}
 </section>;
}
