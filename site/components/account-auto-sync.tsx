"use client";
import {useEffect,useState} from 'react';
import {setAccountSyncActivity} from '@/lib/account-sync-activity';
import {SyncActivityIndicator,useAccountSyncActivity} from '@/components/account-sync-activity';
import SyncStatusIcon from '@/components/sync-status-icon';
import MissingResults,{missingTitle,waitingResults} from '@/components/missing-results';
import {usePathname} from 'next/navigation';
import './account-auto-sync.css';
import {readAccountState,withoutErasedRows,writeAccountState} from '@/lib/account-sync-transfer.mjs';
import {moveMissingRows,olderTabsHeld,readSyncBase,releaseOlderTabs,returnSyncBase,writeSyncBase} from '@/lib/account-sync-cache.mjs';
import {accountDataDigest} from '@/lib/device-sync.mjs';
import {captureAccountValues,applyAccountValues,markOtherAccountRows,syncBaseline,mergeAccountValues,otherAccountRowCount,settledBase,validateAccountValues} from '@/lib/account-sync.mjs';
import {savedSectionName} from '@/lib/saved-section-summary';
import {saveError} from '@/lib/request-error';
type State={segmented?:boolean;enabled?:boolean;devicePaused?:boolean;protectedAccount?:boolean;accountKey?:string;consent?:{stamp:string;monitoring:boolean};epoch:string;revision:number;initialized:boolean;values:Record<string,string>};
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
/** Runs while the page renders, so blocked storage must not throw here. */
function otherAccountEntries(){try{return otherAccountRowCount(localStorage);}catch{return 0;}}
/** Resume a pause that was set for this browser in the list of approved browsers. */
async function resumeThisBrowser(){
 const send=async(init?:RequestInit)=>{
  const response=await fetch('/api/my-profile/devices',{cache:'no-store',...init}),result=await response.json() as {devices?:{id:string;current?:boolean}[];error?:string};
  if(!response.ok)throw Error(result.error||'Sync could not be resumed. Try again.');
  return result;
 };
 const current=(await send()).devices?.find(device=>device.current);
 if(!current)throw Error('Sync could not be resumed. Try again.');
 await send({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'resume',deviceId:current.id})});
 window.dispatchEvent(new Event('yinyang-sync-permission-changed'));
}
export default function AccountAutoSync({inline=false,slot=null}:{inline?:boolean;slot?:HTMLElement|null}){
 const activity=useAccountSyncActivity();
 const pathname=usePathname(),[status,setStatus]=useState(''),[conflicts,setConflicts]=useState<string[]>([]),[refresh,setRefresh]=useState(false),[resuming,setResuming]=useState(false),[,setAnswers]=useState(0);
 useEffect(()=>{
 // Check, heartbeat and backoff times live in localStorage so page changes, refreshes and other tabs share them (not account-synced).
 const LAST_POLL_KEY='yinyang-account-sync-last-poll',LAST_REPORT_KEY='yinyang-account-sync-last-report',RETRY_KEY='yinyang-account-sync-retry-at';
 const POLL_MS=30000,HEARTBEAT_MS=60000,RATE_LIMIT_WAIT_MS=65000;
 const readStamp=(key:string)=>{try{return Number(localStorage.getItem(key))||0;}catch{return 0;}};
 const writeStamp=(key:string,value:number)=>{try{if(value)localStorage.setItem(key,String(value));else localStorage.removeItem(key);}catch{/* Timing hints are optional; sync still works from in-memory state. */}};
 let stopped=false,busy=false,disabled=false,disabledAt=0,lastPoll=0,retryAt=0,failures=0,lastReport=0;let observedConsent='';let lastState:State|undefined;let manualCheck=false;
 // Saved data that waits for the listener's choice or for a safe page. It is not urgent, so the ordinary check interval applies.
 let waitingLocal:State['values']|undefined;
 // The account refused the last upload. Until it takes one, every check asks about all records.
 let refused=false;
 const safe=['/','/home','/my-profile','/account-sync','/my-data','/privacy','/curve-credits'].includes(pathname);
 // Ordinary pages check only in a browser that has reached a Sync account before (or has saved sync state). Sign-in and Sync
 // pages always check, so a browser that has just signed in starts syncing. Otherwise every signed-out visitor sent one refused
 // request per page, which browsers log as an error. The hint is device-local and never part of the account copy.
 const KNOWN_KEY='yinyang-account-sync-known';
 const accountPage=['/account-sync','/sync','/sync-recovery','/profile-access','/my-profile','/my-data'].includes(pathname);
 const writeKnown=(value:boolean)=>{try{localStorage.setItem(KNOWN_KEY,String(value));}catch{/* Optional: account pages still check. */}};
 // Set when a browser that was in Sync is refused, for example because another browser disconnected it. It stays until the
 // browser signs in again or the listener dismisses the message.
 const ENDED_KEY='yinyang-account-sync-ended',ENDED='Sync has stopped on this browser. New results are saved here only.';
 async function report(state:State|undefined,phase:string){if(Date.now()-lastReport<25000&&phase==='paused')return;lastReport=Date.now();try{if(!stopped)setAccountSyncActivity('confirming',phase==='synced'?'Confirming this browser’s data and consent…':'Reporting this browser’s sync status…');const digest=await accountDataDigest(captureAccountValues(localStorage));const signature=[phase,state?.epoch||'',state?.revision||0,digest,observedConsent].join('|');try{const last=JSON.parse(localStorage.getItem(LAST_REPORT_KEY)||'null') as {at:number;signature:string}|null;if(last&&last.signature===signature&&Date.now()-last.at<HEARTBEAT_MS)return;}catch{/* A damaged hint only causes one extra report. */}const response=await fetch('/api/my-profile/devices',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'report',epoch:state?.epoch||'',revision:state?.revision||0,dataDigest:digest,consentStamp:observedConsent||null,state:phase})});if(phase==='paused'&&(response.status===401||response.status===403)){disabled=true;disabledAt=Date.now();writeKnown(false);setStatus(PAUSED);}if(!response.ok)return;try{localStorage.setItem(LAST_REPORT_KEY,JSON.stringify({at:lastReport,signature}));}catch{/* Optional heartbeat hint. */}window.dispatchEvent(new Event('yinyang-device-status'));}catch{/* Status reporting never interrupts or overwrites saved listening data. */}finally{if(phase==='paused'&&!stopped)setAccountSyncActivity('idle');}}
 // No room to move results that are missing from the server. Tabs from before update287 can take the pause back, so they are also
 // stopped another way: see `moveMissingRows`.
 const PAUSED_KEY='yinyang-account-sync-paused',NO_SPACE_KEY='yinyang-account-sync-no-space';
 const pauseWithoutSpace=()=>{try{for(const key of [LAST_REPORT_KEY,LAST_POLL_KEY])localStorage.removeItem(key);localStorage.setItem(PAUSED_KEY,'true');localStorage.setItem(NO_SPACE_KEY,'true');}catch{/* The pause alone is enough. Without it, the check is repeated later. */}return localStorage.getItem(PAUSED_KEY)==='true';};
 const PAUSED='Automatic sync is paused on this browser.',NO_SPACE=PAUSED+' It has no space left to move results that are missing from the server. Nothing was removed. Free some browser storage, then resume.',DEVICE_PAUSED='Sync is paused for this browser.';
 const OFF='Account sync is off. Review your data choices to enable it.';
 async function tick(){if(stopped||busy||disabled||document.visibilityState!=='visible'||Date.now()<retryAt)return;busy=true;
 // A tab from before update287 that is stopped fails at every check and renews the shared waiting time. That is not for this one.
 if(Date.now()<readStamp(RETRY_KEY)&&!await olderTabsHeld().catch(()=>false)){busy=false;return;}
 let wasSynced=false;
 try{let known:string|null=null;try{known=localStorage.getItem(KNOWN_KEY);}catch{/* Treated as unknown. */}
 // An ordinary page in a browser that is known to be signed out has nothing to check, so it reads no saved data.
 const signedOut=!manualCheck&&!accountPage&&known==='false';
 if(localStorage.getItem('yinyang-account-sync-paused')==='true'){setStatus(localStorage.getItem(NO_SPACE_KEY)==='true'?NO_SPACE:known==='false'?PAUSED:PAUSED+' Your account copy is retained.');if(!signedOut)await report(lastState,'paused');return;}
 localStorage.removeItem(NO_SPACE_KEY);
 if(signedOut){if(localStorage.getItem(ENDED_KEY)==='true')setStatus(ENDED);return;}
 wasSynced=known==='true'||localStorage.getItem(ENDED_KEY)==='true';
 await navigator.locks.request('yinyang-account-auto-sync',async()=>{
  if(stopped)return;
  let previous:State|null=null;try{previous=await readSyncBase(localStorage) as State|null;if(previous)validateAccountValues(previous.values);await returnSyncBase(localStorage,previous);}catch{throw Error('Saved sync state could not be read. Local data is unchanged.');}
  if(!manualCheck&&!accountPage&&known===null&&!previous&&!readStamp(LAST_POLL_KEY))return;
  wasSynced||=!!previous;
  await moveMissingRows(localStorage);
  let local=captureAccountValues(localStorage);const dirty=previous&&!same(local,previous.values);
  if(!manualCheck&&(!dirty||same(local,waitingLocal))&&Date.now()-(previous?Math.max(lastPoll,readStamp(LAST_POLL_KEY)):lastPoll)<POLL_MS)return;
  manualCheck=false;
  setAccountSyncActivity('checking','Checking the account for updates…');
  const remote=await readAccountState(undefined,fetch,message=>{if(!stopped)setAccountSyncActivity(message.startsWith('Downloading')?'downloading':'verifying',message);},!dirty&&previous?{epoch:previous.epoch,revision:previous.revision,accountKey:previous.accountKey,values:previous.values}:null) as State;lastState=remote;lastPoll=Date.now();writeStamp(LAST_POLL_KEY,lastPoll);
  const linked=!!previous;
  // A disconnected browser gets an account of its own, often before Sync is refused once.
  const replaced=!!previous?.accountKey&&!!remote.accountKey&&previous.accountKey!==remote.accountKey;
  const {base,reset,deletion}=syncBaseline(previous,remote);
  if(remote.consent&&observedConsent!==remote.consent.stamp){observedConsent=remote.consent.stamp;try{localStorage.setItem('yinyang-activity-monitoring',String(remote.consent.monitoring));window.dispatchEvent(new Event('yinyang-monitoring-choice'));window.dispatchEvent(new Event('yinyang-data-changed'));}catch{}}
  if(remote.enabled===false&&!remote.devicePaused){
   // An account that never used Sync needs no checks from ordinary pages. A browser that was in Sync keeps looking, so it
   // notices when Sync is turned on again.
   const ended=replaced||localStorage.getItem(ENDED_KEY)==='true';
   // A message that was dismissed does not come back on ordinary pages.
   if(replaced&&known!=='false')try{localStorage.setItem(ENDED_KEY,'true');}catch{/* The message then shows on this page only. */}
   writeKnown(linked&&!ended);setConflicts([]);
   // Turning on Sync for the new account would not bring the old one back.
   setStatus(ended?ENDED:OFF);return;
  }
  writeKnown(true);try{localStorage.removeItem(ENDED_KEY);}catch{/* The message then goes with the next check. */}
  if(remote.enabled===false){setConflicts([]);setStatus(DEVICE_PAUSED);return;}
  if(remote.accountKey&&markOtherAccountRows(localStorage,remote.accountKey))local=captureAccountValues(localStorage);
  const compare=()=>withoutErasedRows({base:base?.values??{},local,remote:remote.values,reset,deletion,everything:refused},fetch);
  let copies=await compare();
  // Submissions of an earlier account stay in this browser, and so do results that the server no longer has until the
  // listener decides. Everything else syncs.
  if((copies.elsewhere||copies.missing)&&same(local,captureAccountValues(localStorage))){
   const other=!!copies.elsewhere&&!!remote.accountKey&&markOtherAccountRows(localStorage,remote.accountKey,copies.elsewhere,remote.values);
   const waiting=!!copies.missing&&await moveMissingRows(localStorage,copies.missing);
   if(other||waiting){local=captureAccountValues(localStorage);copies=await compare();}
  }
  const {base:synced,local:mine,remote:account}=copies;
  if(stopped||localStorage.getItem('yinyang-account-sync-paused')==='true')return;
  // Never apply a response over edits made while it was in flight.
  if(!same(local,captureAccountValues(localStorage)))return;
  // `desired` is for this browser and `sent` for the account. They differ only where the listener has to choose.
  let desired=mine,sent=mine,held:string[]=[];
  if(base||remote.initialized){
   const merged=mergeAccountValues(synced,mine,account);
   held=merged.conflicts;desired=merged.values;sent=held.length?merged.account:merged.values;
  }
  waitingLocal=undefined;setConflicts(held);
  const incoming=!same(desired,local);
  if(incoming&&!safe){waitingLocal=local;setStatus('Changes from another device are ready. Open Sync settings to apply them safely.');await report(remote,'pending');return;}
  let saved=remote;
  if(!remote.segmented||!remote.initialized||!same(sent,remote.values)){setAccountSyncActivity('uploading','Preparing saved data for upload…');saved=await writeAccountState(remote,sent,fetch,message=>{if(stopped||localStorage.getItem('yinyang-account-sync-paused')==='true')throw Error('Transfer paused; saved copies are retained.');setAccountSyncActivity(message.startsWith('Verifying')?'verifying':'uploading',message);setStatus(message);}) as State;refused=false;}
  if(stopped||localStorage.getItem('yinyang-account-sync-paused')==='true')return;
  const settled=held.length?settledBase(saved,synced,held):saved;
  const current=captureAccountValues(localStorage);
  if(!same(local,current)){
   // Rebase edits made during an upload before acknowledging remote values here.
   // Recording unapplied values as the base would turn those missing values into deletions.
   if(!incoming){await writeSyncBase(localStorage,settled);await releaseOlderTabs(localStorage);return;}
   const rebased=mergeAccountValues(local,current,desired);
   if(rebased.conflicts.length)return;
   desired=rebased.values;
  }
  const applied=!same(desired,current);
  if(applied){setAccountSyncActivity('applying','Applying verified account updates to this browser…');applyAccountValues(localStorage,desired);setRefresh(true);window.dispatchEvent(new Event('yinyang-data-changed'));}
  await writeSyncBase(localStorage,settled);await releaseOlderTabs(localStorage);
  if(held.length){
   failures=0;retryAt=0;writeStamp(RETRY_KEY,0);waitingLocal=captureAccountValues(localStorage);
   setStatus((base?'The same data changed on two devices. Both copies are kept until you choose.':'This browser and the account have different saved values. Both copies are kept until you choose.')+' Everything else is synced.');
   await report(saved,'conflict');return;
  }
  if(!same(desired,saved.values))return;
  failures=0;retryAt=0;writeStamp(RETRY_KEY,0);setStatus(incoming?'Account data updated on this browser. Refresh to show it in any open tools.':'✓ This browser matches the account');setAccountSyncActivity('confirming','Confirming this browser’s data and consent…');await report(saved,'synced');
 });}catch(cause){const error=cause as Error&{status?:number;noSpace?:boolean};if(error.noSpace&&pauseWithoutSpace()){setStatus(NO_SPACE);return;}if(error.status===409||error.status===422)refused=true;if(error.status===401||error.status===403){disabled=true;disabledAt=Date.now();writeKnown(false);if(wasSynced)try{localStorage.setItem(ENDED_KEY,'true');}catch{/* The message then shows on this page only. */}setStatus(wasSynced?ENDED:'Sign in with an approved listening account to sync this browser.');setConflicts([]);}else if(error.status===429){retryAt=Date.now()+RATE_LIMIT_WAIT_MS;writeStamp(RETRY_KEY,retryAt);setStatus('Sync is waiting a minute to stay within the request limit. Your browser data is saved locally.');}else if(error.status===409){lastPoll=0;writeStamp(LAST_POLL_KEY,0);setStatus('Another device saved changes. Retrying safely…');}else{await report(lastState,'pending');failures++;retryAt=Date.now()+Math.min(60000,3000*2**Math.min(failures,4));writeStamp(RETRY_KEY,retryAt);setStatus(error.name==='SecurityError'?'Sync paused because browser storage is unavailable. Allow site storage, then retry.':error.status===422?error.message:error.name==='TypeError'||error.name==='SyntaxError'?'The account could not be reached. Your browser data is saved locally and syncs later by itself.':'Sync paused. Your browser data is saved locally. '+error.message);}}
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
 // The status comes from a check in this browser, so its storage can be read once there is one.
 const kept=inline&&status?otherAccountEntries():0;
 const missing=status?waitingResults():[];
 const ended=status.startsWith('Sync has stopped on this browser');
 if(inline)return <div className="sync-current">
  <div><h2>This Browser</h2>
   <p role="status"><SyncActivityIndicator active={active}>{active?activity.message:matched?'Up to date':status||'Automatic sync checks while this page is open.'}</SyncActivityIndicator></p>
   {kept>0&&<p>{kept===1?'1 saved entry belongs':`${kept} saved entries belong`} to another account this browser used. {kept===1?'It stays':'They stay'} only in this browser.</p>}
   {conflicts.length>0&&<a href="#saved-sync-data" onClick={()=>{
    const review=document.querySelector<HTMLDetailsElement>('#saved-sync-data details');
    if(review)review.open=true;
   }}>Review saved copies</a>}
  </div>
  <div className="sync-current-actions">
   {refresh&&<button type="button" onClick={()=>window.location.reload()}>Refresh page</button>}
   {status.startsWith('Automatic sync is paused on this browser')&&<button type="button" onClick={()=>{localStorage.removeItem('yinyang-account-sync-paused');window.dispatchEvent(new Event('yinyang-sync-permission-changed'));}}>Resume this browser</button>}
   {status==='Sync is paused for this browser.'&&<button type="button" disabled={resuming} onClick={()=>{
    setResuming(true);
    void resumeThisBrowser().catch(cause=>setStatus(saveError(cause,'Sync could not be resumed. Try again.','the list of approved browsers'))).finally(()=>setResuming(false));
   }}>Resume sync</button>}
   {ended?<a className="account-quiet-link" href="/sync?receive=1">Link this browser again</a>
    :!status.startsWith('Sign in with')&&<button type="button" data-weight="primary" aria-disabled={active||undefined} onClick={()=>{if(!active)window.dispatchEvent(new Event('yinyang-sync-check-now'));}}>Sync now</button>}
  </div>
  <MissingResults rows={missing} onSettled={()=>setAnswers(count=>count+1)}/>
 </div>;
 // The Sync & Devices row in Settings carries the everyday state. The strip is only for something to read or do:
 // a conflict, a question, a pause, an error, or a page that needs a refresh. Progress messages stay in that row. Sync that is off is
 // the listener's own choice, so only Sync & Devices says it.
 const quiet=!status||status.startsWith('Sign in with')||status.startsWith('Account sync is off');
 const waiting=!quiet&&missing.length>0?`${missingTitle(missing.length)}. Open Sync settings to keep or remove ${missing.length===1?'it':'them'}.`:'';
 const attention=conflicts.length>0||refresh||!!waiting||(!quiet&&!matched&&!status.startsWith('✓')&&status!==activity.message);
 if(!active&&!matched&&!attention)return null;
 return <><SyncStatusIcon slot={slot} state={active?'working':attention?'attention':'matched'} message={active?activity.message:attention?waiting||status:'This browser matches your account'}/>
 {attention&&<aside className="account-sync-status" aria-label="Account automatic sync"><p role="status" aria-live="polite">{waiting&&status.startsWith('✓')?waiting:[status,waiting].filter(Boolean).join(' ')}</p>{conflicts.length>0&&<p>Conflicting data: {conflicts.map(savedSectionName).join(', ')}. <a href="/account-sync">Review account copies</a></p>}{status.startsWith("Automatic sync is paused on this browser")&&<button onClick={()=>{localStorage.removeItem("yinyang-account-sync-paused");window.dispatchEvent(new Event('yinyang-sync-permission-changed'));}}>Resume account sync</button>}{ended&&<button onClick={()=>{localStorage.removeItem('yinyang-account-sync-ended');setStatus('');}}>Dismiss</button>}{refresh&&<button onClick={()=>window.location.reload()}>Refresh saved data</button>}{ended?<a className="account-sync-settings" href="/sync?receive=1">Link this browser again</a>:<a className="account-sync-settings" href="/account-sync" title="Sync settings and devices">Sync settings & devices</a>}</aside>}</>;
}
