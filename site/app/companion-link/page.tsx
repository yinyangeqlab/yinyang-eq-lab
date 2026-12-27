'use client';
import {useEffect,useRef,useState} from 'react';
import {bugReportUrl} from '@/lib/release-info';
import { navigateFresh } from '@/lib/browser-navigation';
import { saveError } from '@/lib/request-error';
import { useReturnFocus } from '@/lib/use-return-focus';
import SyncRecoveryForm, { groupSyncValue, syncRecoveryRequest } from '@/components/sync-recovery-form';
import LinkedPhones from '@/components/linked-phones';
import './link.css';

type Link = {challenge:string; issued:number; ranks?:boolean; phoneEq?:boolean};
type Decision = 'approve' | 'cancel';
type Outcome = Decision | 'expired' | 'used';
type Approval = {link?:Link; outcome?:Outcome; phoneEq?:boolean};
const ttl=600000;
const titles:Record<Outcome,string>={
  approve:'Companion connected',cancel:'Request cancelled',expired:'This code expired',used:'This request has ended'
};
const descriptions:Record<Outcome,string>={
  approve:'Return to Sync in the Companion app to see your saved library.',
  cancel:'To try again, choose Get new code in the phone’s Sync tab, then Open in browser.',
  expired:'Open Sync on your phone and get a new code.',
  used:'Return to Sync on your phone to check its status or start a new request.'
};
const phoneEqDescriptions:Record<Outcome,string>={
  approve:'Return to PhoneEQ. Your saved EQs appear in its Library.',cancel:'To try again, get a new code in PhoneEQ.',
  expired:'Get a new code in PhoneEQ.',used:'Return to PhoneEQ to check its status or get a new code.'
};
/** Why a request was refused. `choices` offers the data choices as the next step. */
type Problem={text:string; choices?:boolean};
const notLinked:Record<Decision,string>={
  approve:'This browser is not linked to your account, so nothing was approved. Open this link in a browser that syncs, or choose Use Sync ID.',
  cancel:'This browser is not linked to your account, so there is nothing to cancel here. Nothing was approved, and the code ends by itself at the time shown.'
};
function refusal(status:number,text:string,action:Decision):Problem|undefined{
  if(status===403 && text.startsWith('Enable account'))return {text:'Sync is off for this account. Turn it on in your data choices, then come back to this page.',choices:true};
  // Only a different account needs the site's own words. Every other refusal means that this browser is not linked.
  if(status===401 || status===403 && !text.includes('different Sync account'))return {text:notLinked[action]};
}
function valid(value:Link | undefined):value is Link {
  return !!value && /^[a-f0-9]{64}$/.test(value.challenge) && Number.isSafeInteger(value.issued) && value.issued>0 && value.issued<=Date.now()+60000;
}
function remember(value:Approval){
  history.replaceState({...history.state,companionApproval:value},'',location.pathname);
}
export default function CompanionLink(){
  const [link,setLink]=useState<Link>(),[outcome,setOutcome]=useState<Outcome>(),[ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState<Problem>(),[damaged,setDamaged]=useState(false),[name,setName]=useState('');
  const [recovering,setRecovering]=useState(false),[recoveredId,setRecoveredId]=useState<string>();
  const [browserId,setBrowserId]=useState<string>();
  const [phoneEq,setPhoneEq]=useState(false);
  const inFlight=useRef(false),heading=useRef<HTMLHeadingElement>(null),alert=useRef<HTMLDivElement>(null);
  const holdFocus=useReturnFocus(busy);
  useEffect(()=>{
    function restore(){
      const params=new URLSearchParams(location.hash.slice(1));
      const saved=history.state?.companionApproval;
      const request=params.has('key') ? {challenge:params.get('key')!,issued:Number(params.get('at')),ranks:params.get('ranks')==='1',phoneEq:params.get('app')==='phone-eq'} : saved?.link;
      const previous=!location.hash && (saved?.outcome==='wrong-code' ? 'cancel' : saved?.outcome);
      const terminal:Outcome|undefined=valid(request) && Date.now()>=request.issued+ttl ? 'expired'
        : previous && Object.hasOwn(titles,previous) ? previous : undefined;
      const active=valid(request) && !terminal ? request : undefined;
      const forPhoneEq=!!(valid(request) ? request.phoneEq : saved?.phoneEq);
      remember({link:active,outcome:terminal,phoneEq:forPhoneEq});setPhoneEq(forPhoneEq);setLink(active);setOutcome(terminal);setError(undefined);setReady(true);
      setDamaged(params.has('key') && !valid(request));
      setRecovering(false);setRecoveredId(undefined);setBrowserId(undefined);
    }
    restore();window.addEventListener('hashchange',restore);return ()=>window.removeEventListener('hashchange',restore);
  },[]);
  useEffect(()=>{
    if(!link || recovering)return;
    const timer=setTimeout(()=>{if(!inFlight.current){remember({outcome:'expired',phoneEq});setLink(undefined);setOutcome('expired');}},Math.max(0,link.issued+ttl-Date.now()));
    return ()=>clearTimeout(timer);
  },[link,busy,recovering,phoneEq]);
  useEffect(()=>{
    if(!link || recovering || recoveredId)return;
    let active=true;
    void syncRecoveryRequest<{syncId:string|null}>('/api/my-profile/sync-recovery').then(settings=>{
      if(active && settings.syncId)setBrowserId(settings.syncId);
    }).catch(()=>{ /* The existing browser approval still works without a Sync ID. */ });
    return ()=>{active=false;};
  },[link,recovering,recoveredId]);
  // On a phone the message can start below the screen or behind the tab bar.
  useEffect(()=>{if(error)alert.current?.scrollIntoView({block:'nearest'});},[error]);
  async function submit(action:Decision){
    if(inFlight.current || !link)return;
    if(Date.now()>=link.issued+ttl){remember({outcome:'expired',phoneEq});setLink(undefined);setOutcome('expired');return;}
    inFlight.current=true;holdFocus(()=>heading.current);setBusy(true);setError(undefined);
    try {
      const res=await fetch('/api/companion/grants',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({challenge:link.challenge,issued:link.issued,action,name:action==='approve'?name:undefined,syncId:recoveredId ?? browserId,access:link.phoneEq?'read-eqs-v1':link.ranks?'edit-library-ranks-v2':'edit-library-v1'})});
      if(res.status===409){remember({outcome:'used',phoneEq});setOutcome('used');setLink(undefined);return;}
      if(!res.ok){
        const body=await res.json().catch(()=>({})),text=body && typeof body==='object' && 'error' in body && typeof body.error==='string' ? body.error : '';
        const known=refusal(res.status,text,action);
        if(known){setError(known);return;}
        throw Error(text || 'Could not save your choice. Try again.');
      }
      remember({outcome:action,phoneEq});setOutcome(action);setLink(undefined);
    }catch(e){setError({text:saveError(e,'Connection failed. Try again.',phoneEq?'PhoneEQ on your phone':'the app on your phone')});}
    finally{inFlight.current=false;setBusy(false);}
  }
  const code=link?.challenge.slice(0,8).toUpperCase();
  return <main className="companion-approval">
    <a href="/account-sync">Sync &amp; Devices</a>
    <h1 ref={heading} tabIndex={-1}>{!ready?'Companion Sync':link?phoneEq?'Approve YYEQ PhoneEQ':'Approve Android Companion':outcome?phoneEq && outcome==='approve'?'PhoneEQ connected':titles[outcome]:'Companion access'}</h1>
    {link && code && <>
      <p>Compare this code with the one in {phoneEq?'PhoneEQ':'the app’s Sync tab'}. If the codes differ, cancel this request.</p>
      <div className="approval-code">{code.slice(0,4)} {code.slice(4)}</div>
      <p className="approval-expiry">Expires at {new Date(link.issued+ttl).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}</p>
      <details><summary>What the app can access</summary>
        {phoneEq ? <p>Read the names and settings of your saved EQs, with their channel matches, and keep a copy on the phone. It cannot change your library or read your measurements, votes or listening history.</p>
          : <p>Read your library and save EQs, measurements and channel matches you choose. Live filter edits stay on the phone.</p>}
        {link.ranks && <p>Read target ranks from synced Personal Tournaments.</p>}
      </details>
      {recovering ? <SyncRecoveryForm
        onCancel={()=>setRecovering(false)}
        onRecovered={syncId=>{if(Date.now()>=link.issued+ttl){navigateFresh('/account-sync?setup=1');return;}setRecoveredId(syncId.trim().replace(/[ -]/g,''));setRecovering(false);setError(undefined);}}
      /> : <>
        {(recoveredId ?? browserId) && <p>Sync ID <strong>{groupSyncValue((recoveredId ?? browserId)!)}</strong></p>}
        <label className="approval-name">Name this phone <span>(optional)</span>
          <input value={name} maxLength={40} autoComplete="off" disabled={busy} onChange={event=>setName(event.target.value)}/>
          <small>Helps you tell your phones apart if you need to disconnect one.</small>
        </label>
        {error && <div className="approval-problem" role="alert" ref={alert}><p>{error.text}</p>
          {error.choices && <a href="/participation?review=1&return_to=/account-sync">Data Choices</a>}</div>}
        <div className="approval-actions">
          <button className="approval-primary" disabled={busy} onClick={()=>submit('approve')}>Approve connection</button>
          <button disabled={busy} onClick={()=>setRecovering(true)}>Use Sync ID</button>
          <button disabled={busy} onClick={()=>submit('cancel')}>Cancel request</button>
        </div>
        {!recoveredId && <p>Approve in a linked browser, recover with a passkey, or use your Sync ID and recovery code.</p>}
      </>}
    </>}
    {outcome && <p role="status">{(phoneEq?phoneEqDescriptions:descriptions)[outcome]}</p>}
    {ready && !link && !outcome && damaged && <p className="approval-problem" role="alert">This link is not complete. Open Sync on your phone and get a new code.</p>}
    {ready && !link && !outcome && <p>To connect a phone, open <strong>Sync</strong> in the companion app and start connecting an account. Open the approval link from the app to see its code.</p>}
    {ready && !link && !outcome && <LinkedPhones/>}
    {ready && <footer><a href={bugReportUrl} target="_blank" rel="noopener noreferrer">Report issue</a><small>Leave comparison codes and approval links out of your report.</small></footer>}
  </main>;
}
