"use client";
import {navigateFresh} from "@/lib/browser-navigation";
import {useCallback,useEffect,useRef,useState} from 'react';
import {DEVICE_STATUS_LABELS} from '@/lib/device-sync.mjs';
import type {AccountDevice} from '@/lib/account-devices';
import {loadError,saveError} from '@/lib/request-error';
import {useReturnFocus} from '@/lib/use-return-focus';
import {SyncActivityIndicator,useAccountSyncActivity} from '@/components/account-sync-activity';
import './account-device-status.css';
type DeviceList={
  devices:AccountDevice[];
  allConfirmed:boolean;
  syncEnabled:boolean;
  protectedAccount:boolean;
  revision:number;
  checkedAt:number
};
type Edit={id:string;label:string;browserName:string;notes:string};
/** `inside` is for a page that already has a heading of the second level above this list. */
export default function AccountDeviceStatus({admin=false,promptCurrent=false,settingsPage=false,inside=false}:{admin?:boolean;promptCurrent?:boolean;settingsPage?:boolean;inside?:boolean}){
 const [Title,Name,Form]=inside?['h3','h4','h5'] as const:['h2','h3','h4'] as const;
 const activity=useAccountSyncActivity();
 const [checkingDevices,setCheckingDevices]=useState(false);
 const [data,setData]=useState<DeviceList|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[edit,setEdit]=useState<Edit|null>(null);
 const [signedOut,setSignedOut]=useState(false),[failed,setFailed]=useState<{id:string;text:string}|null>(null);
 const version=useRef(0),prompted=useRef(false),lastCheck=useRef(0),checking=useRef(false),later=useRef<number|undefined>(undefined);
 const holdFocus=useReturnFocus(busy);
 const load=useCallback(async(force=false)=>{
  // The site's own status messages come close together. One check at the end of five seconds shows the last of them.
  const early=5000-(Date.now()-lastCheck.current);
  if(!force&&(checking.current||early>0)){later.current??=window.setTimeout(()=>{later.current=undefined;void loadLater.current();},Math.max(early,250));return;}
  window.clearTimeout(later.current);later.current=undefined;
  checking.current=true;lastCheck.current=Date.now();const request=++version.current;setCheckingDevices(true);try{
  const response=await fetch(admin?'/api/owner-research/yinyangeq/devices':'/api/my-profile/devices',
    {cache:'no-store'}
  ),result=await response.json() as DeviceList&{error?:string};
  if(request!==version.current)return;
    setSignedOut(response.status===401);
    if(!response.ok)throw Error(
      result.error?.startsWith('Private test only:') || /test[- ](?:only|account)/i.test(result.error || '')
        ? 'Private Test Mode cannot link or Sync devices. Your local listening data stays in this browser.'
        : result.error||'Could not check devices.'
    );
    setData(result);
    setError('');
  const current=result.devices.find(device=>device.current);
    if(promptCurrent&&!admin&&!prompted.current&&current
      &&new URLSearchParams(window.location.search).has('setup')){
        prompted.current=true;
        setEdit({
          id:current.id,
          label:current.label==='Unnamed device'?'':current.label,
          browserName:current.browserName,
          notes:current.notes
        });
      }
 }catch(cause){if(request===version.current){setError(loadError(cause,'Could not check devices.'));}}finally{
   if(request===version.current){checking.current=false;setCheckingDevices(false);}
 }
 },
   [admin,promptCurrent]
 );
 const loadLater=useRef(load);
 useEffect(()=>{loadLater.current=load;},[load]);
 useEffect(
   ()=>{
     const requests=version,planned=later;
     // eslint-disable-next-line react-hooks/set-state-in-effect -- Bootstrap external browser/server state and expose loading or reset feedback before asynchronous completion.
     void load(true);
     const reload=()=>{if(document.visibilityState==='visible')void load();},timer=window.setInterval(reload,60000);
     window.addEventListener('focus',reload);
     window.addEventListener('yinyang-device-status',reload);
     return()=>{
       requests.current++;
       checking.current=false;
       window.clearTimeout(planned.current);planned.current=undefined;
       window.clearInterval(timer);
       window.removeEventListener('focus',reload);
       window.removeEventListener('yinyang-device-status',reload);
     };
   },
   [load]
 );
 function refresh(){if(!busy&&!checkingDevices)void load(true);}
 async function action(body:Record<string,unknown>){
   const id=String(body.deviceId);
   holdFocus(()=>document.getElementById('manage-'+id));
   setBusy(true);
   setFailed(null);
   try{
     const response=await fetch('/api/my-profile/devices',
       {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}
     ),result=await response.json() as {error?:string};
     if(!response.ok)throw Error(result.error||'Device action did not finish.');
     setEdit(null);
     if(body.action==='pause'||body.action==='resume')window.dispatchEvent(new Event('yinyang-sync-permission-changed'));
     if(body.action==='disconnect'
       &&data?.devices.some(device=>device.current&&device.id===body.deviceId)){navigateFresh('/sync?receive=1');return;}
     await load(true);
   }catch(cause){setFailed({id,text:saveError(cause,'Device action did not finish.','this list')});}finally{setBusy(false);}
 }
 // A closed browser cannot confirm again, so its last match is named without the sign for a current one.
 const matchedEarlier=!!data?.syncEnabled&&!data.allConfirmed&&data.devices.some(device=>device.active)&&data.devices.every(device=>!device.active||device.status==='synced'||device.status==='stale');
 return <section className="account-devices" aria-label="Approved devices and sync status">
  <div className="device-section-heading">
   <Title>{settingsPage?'Approved browsers':'Devices & sync'}</Title>
   {!admin
     &&<button type="button" aria-disabled={busy||checkingDevices||undefined} onClick={refresh}>{checkingDevices?'Checking…':'Refresh list'}</button>}
  </div>
  <p role="status" className={data?.allConfirmed?'device-match':matchedEarlier?undefined:'device-waiting'}>
    {error
      ?'Device status unavailable'
      :!data
        ?'Checking approved devices…'
        :!data.syncEnabled
          ?'Account sync is off'
          :data.allConfirmed
            ?'All active browsers confirmed a match'
            :matchedEarlier?'All browsers matched when they last checked':'Some browsers haven’t confirmed the latest copy'}
  </p>
  {!settingsPage
    &&<p className="device-activity" role="status">
      <SyncActivityIndicator active={(!admin&&activity.phase!=='idle')||checkingDevices||busy}>
        {busy
          ?'Saving device changes…'
          :!admin&&activity.phase!=='idle'
            ?activity.message
            :checkingDevices?'Checking device confirmations…':'Showing the last reported confirmations.'}
      </SyncActivityIndicator>
    </p>}
  {!settingsPage&&!admin&&<p><a href="/account-sync">Manage sync and recovery</a></p>}
  {error&&(signedOut&&!admin
    ?<p>Your browsers are listed once this browser is signed in. <a className="account-quiet-link" href="/my-data">Open My Data</a></p>
    :<p role="alert">{error}</p>)}
  {admin&&<button type="button" aria-disabled={busy||checkingDevices||undefined} onClick={refresh}>Refresh list</button>}
  {data?.devices.map(device=><article key={device.id} className="account-device">
   <div>
     <Name>{device.label}{device.current&&<small> · This browser</small>}</Name>
     {device.browserName&&<p>{device.browserName}</p>}
     <p className={device.status==='synced'?'device-match':device.status==='stale'?undefined:'device-waiting'}>{DEVICE_STATUS_LABELS[device.status]}</p>
     <p>{device.checkedAt?`Last checked: ${new Date(device.checkedAt).toLocaleString()}`:'No confirmation yet'}</p>
     {device.notes&&<p className="device-note">{device.notes}</p>}
   </div>
   {!admin
     &&<details className="device-row-settings">
       <summary id={'manage-'+device.id}>Manage<span className="sr-only"> {device.label}</span></summary>
       <div className="device-controls">
         <button type="button" disabled={busy} onClick={()=>setEdit({id:device.id,label:device.label,browserName:device.browserName,notes:device.notes})}>Edit name and note</button>
         <button type="button" disabled={busy} onClick={()=>void action({action:device.syncEnabled?'pause':'resume',deviceId:device.id})}>{device.syncEnabled?'Pause sync':'Resume sync'}</button>
         <button type="button" disabled={busy} onClick={()=>{if(window.confirm(`Disconnect ${device.label}? This stops future account access and syncing. Existing local copies and the server copy are retained. Reconnecting requires fresh approval.`))void action({action:'disconnect',deviceId:device.id});}}>Disconnect</button>
       </div>
     </details>}
   {failed?.id===device.id&&edit?.id!==device.id&&<p className="device-failed" role="alert">{failed.text}</p>}
   {edit?.id===device.id
     &&<form
       onSubmit={event=>{
         event.preventDefault();
         void action({
           action:'describe',
           deviceId:edit.id,
           label:edit.label.trim()||'Unnamed device',
           browserName:edit.browserName,
           notes:edit.notes
         });
       }}
     >
       <Form>Edit browser details</Form>
       <label>
         Device name (optional)
         <input
           maxLength={60}
           value={edit.label}
           disabled={busy}
           placeholder="My phone"
           onChange={event=>setEdit({...edit,label:event.target.value})}
         />
       </label>
       <label>
         Browser name (optional)
         <input
           maxLength={60}
           value={edit.browserName}
           disabled={busy}
           placeholder="Brave"
           onChange={event=>setEdit({...edit,browserName:event.target.value})}
         />
       </label>
       <label>
         Private note (optional)
         <input
           maxLength={300}
           value={edit.notes}
           disabled={busy}
           placeholder="For example: personal phone · daily browser"
           onChange={event=>setEdit({...edit,notes:event.target.value})}
         />
       </label>
       <p>Visible only to this account and the admin. Names and notes do not grant access.</p>
       {failed?.id===device.id&&<p role="alert">{failed.text}</p>}
       <div>
         <button disabled={busy}>{busy?'Saving…':'Save device details'}</button>
         <button type="button" disabled={busy} onClick={()=>{document.getElementById('manage-'+edit.id)?.focus();setEdit(null);}}>Cancel</button>
       </div>
     </form>}
  </article>)}
  {data&&!data.devices.length&&<p>No approved devices are listed.</p>}
  {data&&<details className="device-sync-explanation"><summary>How browser status works</summary>
   <p>
     Browsers check in while the site is open. A match confirms saved account data and consent as of that check. Pausing
     keeps account access and stops transfers. Disconnecting removes access and keeps saved copies.
   </p>
  </details>}
 </section>;
}
