"use client";
import {useEffect,useState} from 'react';
import {setAccountSyncActivity} from '@/lib/account-sync-activity';
import {SyncActivityIndicator,useAccountSyncActivity} from '@/components/account-sync-activity';
import {usePathname} from 'next/navigation';
import './account-auto-sync.css';
import {readAccountState,writeAccountState} from '@/lib/account-sync-transfer.mjs';
import {readSyncBase,writeSyncBase} from '@/lib/account-sync-cache.mjs';
import {accountDataDigest} from '@/lib/device-sync.mjs';
import {captureAccountValues,applyAccountValues,mergeAccountValues,validateAccountValues} from '@/lib/account-sync.mjs';
type State={segmented?:boolean;enabled?:boolean;devicePaused?:boolean;protectedAccount?:boolean;accountKey?:string;consent?:{stamp:string;monitoring:boolean};epoch:string;revision:number;initialized:boolean;values:Record<string,string>};
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export default function AccountAutoSync({inline=false}:{inline?:boolean}){
 const activity=useAccountSyncActivity();
 const pathname=usePathname(),[status,setStatus]=useState(''),[conflicts,setConflicts]=useState<string[]>([]),[refresh,setRefresh]=useState(false),[dismissed,setDismissed]=useState(false);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- Bootstrap external browser/server state and expose loading or reset feedback before asynchronous completion.
 useEffect(()=>{try{setDismissed(sessionStorage.getItem('yinyang-hide-synced-notice')==='true');}catch{/* Hiding this notice remains available without session storage. */}},[]);
 useEffect(()=>{
 // Check, heartbeat and backoff times live in localStorage so page changes, refreshes and other tabs share them (not account-synced).
 const LAST_POLL_KEY='yinyang-account-sync-last-poll',LAST_REPORT_KEY='yinyang-account-sync-last-report',RETRY_KEY='yinyang-account-sync-retry-at';
 const POLL_MS=30000,HEARTBEAT_MS=60000,RATE_LIMIT_WAIT_MS=65000;
 const readStamp=(key:string)=>{try{return Number(localStorage.getItem(key))||0;}catch{return 0;}};
 const writeStamp=(key:string,value:number)=>{try{if(value)localStorage.setItem(key,String(value));else localStorage.removeItem(key);}catch{/* Timing hints are optional; sync still works from in-memory state. */}};
 let stopped=false,busy=false,disabled=false,disabledAt=0,lastPoll=0,retryAt=0,failures=0,lastReport=0;let observedConsent='';let lastState:State|undefined;let conflictedLocal:State['values']|undefined;let manualCheck=false;
 const safe=['/','/home','/my-profile','/account-sync','/my-data','/privacy','/curve-credits'].includes(pathname);
 // Ordinary pages check only in a browser that has reached a Sync account before (or has saved sync state). Sign-in and Sync
 // pages always check, so a browser that has just signed in starts syncing. Otherwise every signed-out visitor sent one refused
 // request per page, which browsers log as an error. The hint is device-local and never part of the account copy.
 const KNOWN_KEY='yinyang-account-sync-known';
 const accountPage=['/account-sync','/sync','/sync-recovery','/profile-access','/my-profile','/my-data'].includes(pathname);
 const writeKnown=(value:boolean)=>{try{localStorage.setItem(KNOWN_KEY,String(value));}catch{/* Optional: account pages still check. */}};
 async function report(state:State|undefined,phase:string){if(Date.now()-lastReport<25000&&phase==='paused')return;try{if(!stopped)setAccountSyncActivity('confirming',phase==='synced'?'Confirming this browser’s data and consent…':'Reporting this browser’s sync status…');const digest=await accountDataDigest(captureAccountValues(localStorage));const signature=[phase,state?.epoch||'',state?.revision||0,digest,observedConsent].join('|');try{const last=JSON.parse(localStorage.getItem(LAST_REPORT_KEY)||'null') as {at:number;signature:string}|null;if(last&&last.signature===signature&&Date.now()-last.at<HEARTBEAT_MS)return;}catch{/* A damaged hint only causes one extra report. */}const response=await fetch('/api/my-profile/devices',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'report',epoch:state?.epoch||'',revision:state?.revision||0,dataDigest:digest,consentStamp:observedConsent||null,state:phase})});if(!response.ok)return;lastReport=Date.now();try{localStorage.setItem(LAST_REPORT_KEY,JSON.stringify({at:lastReport,signature}));}catch{/* Optional heartbeat hint. */}window.dispatchEvent(new Event('yinyang-device-status'));}catch{/* Status reporting never interrupts or overwrites saved listening data. */}finally{if(phase==='paused'&&!stopped)setAccountSyncActivity('idle');}}
 async function tick(){if(stopped||busy||disabled||document.visibilityState!=='visible'||Date.now()<Math.max(retryAt,readStamp(RETRY_KEY)))return;busy=true;
 try{if(localStorage.getItem('yinyang-account-sync-paused')==='true'){setStatus('Automatic sync is paused on this browser. Your account copy is retained.');await report(lastState,'paused');return;}await navigator.locks.request('yinyang-account-auto-sync',async()=>{
  if(stopped)return;
  let base:State|null=null;try{base=await readSyncBase(localStorage) as State|null;if(base)validateAccountValues(base.values);}catch{throw Error('Saved sync state could not be read. Local data is unchanged.');}
  const local=captureAccountValues(localStorage),dirty=base&&!same(local,base.values);
  let known:string|null=null;try{known=localStorage.getItem(KNOWN_KEY);}catch{/* Treated as unknown. */}
  if(!manualCheck&&!accountPage&&(known==='false'||known===null&&!base&&!readStamp(LAST_POLL_KEY)))return;
  if(!manualCheck&&(!dirty||same(local,conflictedLocal))&&Date.now()-(base?Math.max(lastPoll,readStamp(LAST_POLL_KEY)):lastPoll)<POLL_MS)return;
  manualCheck=false;
  setAccountSyncActivity('checking','Checking the account for updates…');
  const remote=await readAccountState(undefined,fetch,message=>{if(!stopped)setAccountSyncActivity(message.startsWith('Downloading')?'downloading':'verifying',message);},!dirty&&base?{epoch:base.epoch,revision:base.revision,accountKey:base.accountKey,values:base.values}:null) as State;lastState=remote;lastPoll=Date.now();writeStamp(LAST_POLL_KEY,lastPoll);writeKnown(true);
  if(base&&(base.accountKey&&base.accountKey!==remote.accountKey||!base.accountKey&&!remote.protectedAccount))base=null;
  if(remote.consent&&observedConsent!==remote.consent.stamp){observedConsent=remote.consent.stamp;try{localStorage.setItem('yinyang-activity-monitoring',String(remote.consent.monitoring));window.dispatchEvent(new Event('yinyang-monitoring-choice'));window.dispatchEvent(new Event('yinyang-data-changed'));}catch{}}
  if(remote.enabled===false){setConflicts([]);setStatus(remote.devicePaused?'Automatic sync is paused for this device. Resume it in Sync settings.':'Account sync is off. Review your data choices to enable it.');return;}
if(stopped||localStorage.getItem('yinyang-account-sync-paused')==='true')return;
  // Never apply a response over edits made while it was in flight.
  if(!same(local,captureAccountValues(localStorage)))return;
  let desired:Record<string,string>;
  if(!base){if(remote.initialized){const merged=mergeAccountValues({},local,remote.values);if(merged.conflicts.length){conflictedLocal=local;setConflicts(merged.conflicts);setStatus('Sync paused: this browser and the account have different saved values. Both copies are retained.');await report(remote,'conflict');return;}desired=merged.values;}else desired=local;}
  else if(base.epoch!==remote.epoch){desired=remote.values;}
  else {const merged=mergeAccountValues(base.values,local,remote.values);if(merged.conflicts.length){conflictedLocal=local;setConflicts(merged.conflicts);setStatus('Sync paused: the same data changed on two devices. Both copies are retained.');await report(remote,'conflict');return;}desired=merged.values;}
  conflictedLocal=undefined;setConflicts([]);
  const incoming=!same(desired,local);
  if(incoming&&!safe){setStatus('Changes from another device are ready. Open Sync settings to apply them safely.');await report(remote,'pending');return;}
  let saved=remote;
  if(!remote.segmented||!remote.initialized||!same(desired,remote.values)){setAccountSyncActivity('uploading','Preparing saved data for upload…');saved=await writeAccountState(remote,desired,fetch,message=>{if(stopped||localStorage.getItem('yinyang-account-sync-paused')==='true')throw Error('Transfer paused; saved copies are retained.');setAccountSyncActivity(message.startsWith('Verifying')?'verifying':'uploading',message);setStatus(message);}) as State;}
  if(stopped||localStorage.getItem('yinyang-account-sync-paused')==='true')return;
  const current=captureAccountValues(localStorage);
  if(!same(local,current)){
   // Rebase edits made during an upload before acknowledging remote values here.
   // Recording unapplied values as the base would turn those missing values into deletions.
   if(!incoming){await writeSyncBase(localStorage,saved);return;}
   if(base&&base.epoch!==remote.epoch)return;
   const rebased=mergeAccountValues(local,current,desired);
   if(rebased.conflicts.length)return;
   desired=rebased.values;
  }
  const applied=!same(desired,current);
  if(applied){setAccountSyncActivity('applying','Applying verified account updates to this browser…');applyAccountValues(localStorage,desired);setRefresh(true);window.dispatchEvent(new Event('yinyang-data-changed'));}
  await writeSyncBase(localStorage,saved);
  if(!same(desired,saved.values))return;
  failures=0;retryAt=0;writeStamp(RETRY_KEY,0);setStatus(incoming?'Account data updated on this browser. Refresh to show it in any open tools.':'✓ This browser matches the account');setAccountSyncActivity('confirming','Confirming this browser’s data and consent…');await report(saved,'synced');
 });}catch(cause){const error=cause as Error&{status?:number};if(error.status===401||error.status===403){disabled=true;disabledAt=Date.now();writeKnown(false);setStatus('Sign in with an approved listening account to sync this browser.');setConflicts([]);}else if(error.status===429){retryAt=Date.now()+RATE_LIMIT_WAIT_MS;writeStamp(RETRY_KEY,retryAt);setStatus('Sync is waiting a minute to stay within the request limit. Your browser data is saved locally.');}else if(error.status===409){lastPoll=0;writeStamp(LAST_POLL_KEY,0);setStatus('Another device saved changes. Retrying safely…');}else{await report(lastState,'pending');failures++;retryAt=Date.now()+Math.min(60000,3000*2**Math.min(failures,4));writeStamp(RETRY_KEY,retryAt);setStatus(error.name==='SecurityError'?'Sync paused because browser storage is unavailable. Allow site storage, then retry.':error.status===422?error.message:'Sync paused. Your browser data is saved locally. '+error.message);}}
 finally{busy=false;if(!stopped)setAccountSyncActivity('idle');}}
 void tick();const timer=window.setInterval(()=>void tick(),3000);// Only an explicit permission change bypasses the check interval and error backoff; focus, tab visibility and data events do not.
 const explicit=()=>{lastPoll=0;writeStamp(LAST_POLL_KEY,0);retryAt=0;writeStamp(RETRY_KEY,0);disabled=false;manualCheck=true;void tick();};const focus=()=>{if(disabled&&Date.now()-disabledAt>60000)disabled=false;void tick();};
 const checkNow=()=>{
  if(Date.now()<Math.max(retryAt,readStamp(RETRY_KEY))){
   setStatus('Sync will retry soon. Your edits are saved on this browser.');return;
  }
  if(busy)return;
  manualCheck=true;disabled=false;void tick();
 };
 window.addEventListener('yinyang-sync-check-now',checkNow);window.addEventListener('focus',focus);window.addEventListener('yinyang-sync-permission-changed',explicit);window.addEventListener('yinyang-data-changed',focus);document.addEventListener('visibilitychange',focus);
 return()=>{stopped=true;setAccountSyncActivity('idle');window.clearInterval(timer);window.removeEventListener('yinyang-sync-check-now',checkNow);window.removeEventListener('focus',focus);window.removeEventListener('yinyang-sync-permission-changed',explicit);window.removeEventListener('yinyang-data-changed',focus);document.removeEventListener('visibilitychange',focus);};
 },[pathname]);
 const active=activity.phase!=='idle';
 const matched=!active&&status==='✓ This browser matches the account'&&conflicts.length===0&&!refresh;
 if(inline)return <div className="sync-current">
  <div><h2>This browser</h2>
   <p role="status"><SyncActivityIndicator active={active}>{active?activity.message:matched?'Up to date':status||'Automatic sync checks while this page is open.'}</SyncActivityIndicator></p>
   {conflicts.length>0&&<a href="#saved-sync-data" onClick={()=>{
    const review=document.querySelector<HTMLDetailsElement>('#saved-sync-data details');
    if(review)review.open=true;
   }}>Review saved copies</a>}
  </div>
  <div className="sync-current-actions">
   {refresh&&<button type="button" onClick={()=>window.location.reload()}>Refresh page</button>}
   {status.startsWith('Automatic sync is paused on this browser')&&<button type="button" onClick={()=>{localStorage.removeItem('yinyang-account-sync-paused');window.dispatchEvent(new Event('yinyang-sync-permission-changed'));}}>Resume this browser</button>}
   <button type="button" disabled={active} onClick={()=>window.dispatchEvent(new Event('yinyang-sync-check-now'))}>Sync now</button>
  </div>
 </div>;
 if((!status&&!active)||(matched&&dismissed)||(!active&&status.startsWith('Sign in with')))return null;
 return <aside className={`account-sync-status${matched?" is-matched":""}`} aria-label="Account automatic sync">{matched&&<span className="account-sync-check" aria-hidden="true">✓</span>}<p role="status" aria-live="polite"><SyncActivityIndicator active={active}>{active?activity.message:matched?"Browser matches account":status}</SyncActivityIndicator></p>{conflicts.length>0&&<p>Conflicting data: {conflicts.map(key=>key.replace(/^target-lab-/, '').replaceAll('-',' ')).join(', ')}. <a href="/account-sync">Review account copies</a></p>}{status.startsWith("Automatic sync is paused")&&<button onClick={()=>{localStorage.removeItem("yinyang-account-sync-paused");window.location.reload();}}>Resume account sync</button>}{refresh&&<button onClick={()=>window.location.reload()}>Refresh saved data</button>}<a className="account-sync-settings" href="/account-sync" title="Sync settings and devices">{matched?"Sync settings":"Sync settings & devices"}</a>{matched&&<button className="account-sync-dismiss" type="button" aria-label="Hide up-to-date sync notice" title="Hide for this browser session; sync continues and warnings still appear" onClick={()=>{setDismissed(true);try{sessionStorage.setItem("yinyang-hide-synced-notice","true");}catch{}}}><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg></button>}</aside>;
}
