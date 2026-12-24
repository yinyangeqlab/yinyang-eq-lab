"use client";
import {navigateFresh} from "@/lib/browser-navigation";
import {useCallback,useEffect,useRef,useState} from 'react';
import {DEVICE_STATUS_LABELS} from '@/lib/device-sync.mjs';
import type {AccountDevice} from '@/lib/account-devices';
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
export default function AccountDeviceStatus({admin=false,promptCurrent=false,settingsPage=false}:{admin?:boolean;promptCurrent?:boolean;settingsPage?:boolean}){
 const activity=useAccountSyncActivity();
 const [checkingDevices,setCheckingDevices]=useState(false);
 const [data,setData]=useState<DeviceList|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[edit,setEdit]=useState<Edit|null>(null);
 const version=useRef(0),prompted=useRef(false),lastCheck=useRef(0),checking=useRef(false);
 const load=useCallback(async(force=false)=>{
  if(!force&&(checking.current||Date.now()-lastCheck.current<5000))return;
  checking.current=true;lastCheck.current=Date.now();const request=++version.current;setCheckingDevices(true);try{
  const response=await fetch(admin?'/api/owner-research/yinyangeq/devices':'/api/my-profile/devices',
    {cache:'no-store'}
  ),result=await response.json() as DeviceList&{error?:string};
  if(request!==version.current)return;
    if(!response.ok)throw Error(
      result.error?.startsWith('Private test only:') || /test[- ](?:only|account)/i.test(result.error || '')
        ? 'Private Test Mode cannot link or Sync devices. Your local listening data stays in this browser.'
        : result.error||'Could not check devices.'
    );
    setData(result);
    setError('');
  const current=result.devices.find(device=>device.current);
    if(promptCurrent&&!admin&&!prompted.current&&current
      &&(current.label==='Unnamed device'||new URLSearchParams(window.location.search).has('setup'))){
        prompted.current=true;
        setEdit({
          id:current.id,
          label:current.label==='Unnamed device'?'':current.label,
          browserName:current.browserName,
          notes:current.notes
        });
      }
 }catch(cause){if(request===version.current){setError((cause as Error).message);}}finally{
   if(request===version.current){checking.current=false;setCheckingDevices(false);}
 }
 },
   [admin,promptCurrent]
 );
 useEffect(
   ()=>{
     const requests=version;
     // eslint-disable-next-line react-hooks/set-state-in-effect -- Bootstrap external browser/server state and expose loading or reset feedback before asynchronous completion.
     void load(true);
     const reload=()=>{if(document.visibilityState==='visible')void load();},timer=window.setInterval(reload,60000);
     window.addEventListener('focus',reload);
     window.addEventListener('yinyang-device-status',reload);
     return()=>{
       requests.current++;
       checking.current=false;
       window.clearInterval(timer);
       window.removeEventListener('focus',reload);
       window.removeEventListener('yinyang-device-status',reload);
     };
   },
   [load]
 );
 async function action(body:Record<string,unknown>){
   setBusy(true);
   setError('');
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
   }catch(cause){setError((cause as Error).message);}finally{setBusy(false);}
 }
 return <section className="account-devices" aria-label="Approved devices and sync status">
  <div className="device-section-heading">
   <h2>{settingsPage?'Approved browsers':'Devices & sync'}</h2>
   {!admin
     &&<button type="button" disabled={busy||checkingDevices} onClick={()=>void load(true)}>{checkingDevices?'Checking…':'Refresh list'}</button>}
  </div>
  <p role="status" className={data?.allConfirmed?'device-match':'device-waiting'}>
    {error
      ?'Device status unavailable'
      :!data
        ?'Checking approved devices…'
        :!data.syncEnabled
          ?'Account sync is off'
          :data.allConfirmed?'All active browsers confirmed a match':'Some browsers haven’t confirmed the latest copy'}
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
  {error&&<p role="alert">{error}</p>}
  {admin&&<button type="button" disabled={busy||checkingDevices} onClick={()=>void load(true)}>Refresh list</button>}
  {data?.devices.map(device=><article key={device.id} className="account-device">
   <div>
     <h3>{device.label}{device.current&&<small> · This browser</small>}</h3>
     {device.browserName&&<p>{device.browserName}</p>}
     <p className={device.status==='synced'?'device-match':'device-waiting'}>{DEVICE_STATUS_LABELS[device.status]}</p>
     <p>{device.checkedAt?`Last checked: ${new Date(device.checkedAt).toLocaleString()}`:'No confirmation yet'}</p>
     {device.notes&&<p className="device-note">{device.notes}</p>}
   </div>
   {!admin
     &&<details className="device-row-settings">
       <summary>Manage<span className="sr-only"> {device.label}</span></summary>
       <div className="device-controls">
         <button type="button" disabled={busy} onClick={()=>setEdit({id:device.id,label:device.label,browserName:device.browserName,notes:device.notes})}>Edit name and note</button>
         <button type="button" disabled={busy} onClick={()=>void action({action:device.syncEnabled?'pause':'resume',deviceId:device.id})}>{device.syncEnabled?'Pause sync':'Resume sync'}</button>
         <button type="button" disabled={busy} onClick={()=>{if(window.confirm(`Disconnect ${device.label}? This stops future account access and syncing. Existing local copies and the server copy are retained. Reconnecting requires fresh approval.`))void action({action:'disconnect',deviceId:device.id});}}>Disconnect</button>
       </div>
     </details>}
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
       <h4>Edit browser details</h4>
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
       <div>
         <button disabled={busy}>{busy?'Saving…':'Save device details'}</button>
         <button type="button" disabled={busy} onClick={()=>setEdit(null)}>Cancel</button>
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
