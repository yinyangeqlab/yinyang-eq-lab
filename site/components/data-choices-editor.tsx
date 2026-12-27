"use client";
import {useEffect,useRef,useState} from 'react';
import ComparisonDataSettings, {type FileConsent} from '@/components/comparison-data-settings';
import type {ConsentStudy} from '@/lib/consent-studies';
import {VOTE_DATA_NOTICE_VERSION} from '@/lib/vote-data-notice';
import {ACTIVITY_MONITORING_NOTICE_VERSION} from '@/lib/activity-monitoring';
import {notifySharingChoicesChanged} from '@/lib/browser-data';
import {rememberSharingAnswer} from '@/lib/sharing-choice';
import {participationChoiceBody,PERSONAL_SHARE_ASKED} from '@/lib/participation-choices';
import {loadError,saveError} from '@/lib/request-error';
type Saved={
  publicUsername?:string;
  syncEnabled?:boolean;
  historicalStudies?:ConsentStudy[];
  submissionsEnabled:boolean;
  agreementVersion?:string;
  agreedAt?:number|null;
  shareMusic:boolean;
  activityMonitoringEnabled:boolean;
  activityMonitoringVersion?:string;
  personalResearchEnabled:boolean;
  communityEnabled:boolean;
  nickname?:string;
  sharedAdmin?:boolean;
  testOnly?:boolean;
  consentTestOnly?:boolean;
  protectedAccount?:boolean;
  error?:string
};
export default function DataChoicesEditor({forceReview=false,onClose,onDecline,onSaved,fileConsent,context}:{
  forceReview?:boolean;
  onClose?:()=>void;
  onDecline?:()=>void;
  onSaved?:(participating:boolean)=>void;
  fileConsent?:FileConsent;
  context?:string
}){
 const reviewingFiles=!!fileConsent;
 const leaving=useRef(false);const saving=useRef(false);const [retry,setRetry]=useState(0);
 const [publicUsername,setPublicUsername]=useState("");
 // Unset until the switch is used here: Sync may have been turned off on another device since this form loaded.
 const [syncChoice,setSyncChoice]=useState<boolean|undefined>(undefined);
 const [historical,setHistorical]=useState<Record<string,boolean>>({});
 const [loading,setLoading]=useState(true),[failed,setFailed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState<Saved|null>(null);
 // Set when a save was refused because the choices changed in another tab or window. It stays shown after the current choices reload.
 const [stale,setStale]=useState('');
 const [nickname,setNickname]=useState(''),[submit,setSubmit]=useState(false),[music,setMusic]=useState(false),[monitor,setMonitor]=useState(false),[personal,setPersonal]=useState(false),[community,setCommunity]=useState(false),[next,setNext]=useState('/music-library');
 useEffect(
   ()=>{
     let stopped=false;
     // eslint-disable-next-line react-hooks/set-state-in-effect -- Hydrate browser-only return routing and start the saved consent check after SSR.
     setLoading(true);
     setFailed(false);
     setError("");
     const params=new URLSearchParams(window.location.search),requested=params.get('return_to'),destination=[
       '/music-library',
       '/preference-tuning',
       '/personal-tuning',
       '/shootout',
       '/shootout/personal',
       '/community-preferences',
       '/my-data',
       '/my-profile',
       '/account-sync'
     ].includes(
       requested||''
     )
       ?requested!
       :'/music-library';
     setNext(destination);
 void fetch('/api/my-data?view=choices',{cache:'no-store'}).then(async response=>{
   const data=await response.json() as Saved;
   if(!response.ok)throw Error(data.error||'Could not load your saved choices.');
   if(stopped||leaving.current)return;
   const accepted=data.submissionsEnabled&&data.agreementVersion===VOTE_DATA_NOTICE_VERSION;
   if((accepted||data.testOnly&&!data.consentTestOnly)&&!forceReview
     &&params.get('review')!=='1'){window.location.replace(destination);return;}
   // The form always starts from the saved values, so for a new listener every choice starts off. No choice is sent
   // on load, and none is proposed.
   setSaved(data);setPublicUsername(data.publicUsername??"");
   setSyncChoice(undefined);
   setHistorical(Object.fromEntries((data.historicalStudies||[]).map(study=>[
    study.id, study.opted_in===1
   ])));
   setSubmit(accepted);
   setMusic(accepted && data.shareMusic);
   setMonitor(
     accepted && data.activityMonitoringEnabled && data.activityMonitoringVersion===ACTIVITY_MONITORING_NOTICE_VERSION
   );
   setPersonal(accepted && data.personalResearchEnabled);
   setCommunity(accepted && data.communityEnabled);
   setNickname(data.nickname||'');
   setLoading(false);})
     .catch(cause=>{
       if(!stopped&&!leaving.current){
         setError(loadError(cause,'Could not load your saved choices.'));
         setFailed(true);
         setLoading(false);
       }
     });
     return()=>{stopped=true;};
   },
     [forceReview,retry]
   );
 async function save(){
  if(loading||failed||saving.current||leaving.current||!saved||saved.testOnly&&!saved.consentTestOnly)return;
  if(submit&&fileConsent?.contribute&&!fileConsent.rights)return;
  const body={...participationChoiceBody({
   syncEnabled:syncChoice,submit,shareMusic:music,activityMonitoring:monitor,
   personalResearch:!saved.consentTestOnly&&personal,community:!saved.consentTestOnly&&community,
   historical,...(!saved.sharedAdmin&&nickname!==(saved.nickname||'')?{nickname}:{}),
   // An editor that loaded while participating saves only if the account is still in that state.
   ...(returning?{expectedAgreedAt:saved.agreedAt??null}:{})
  }),...(!saved.testOnly&&!saved.sharedAdmin&&publicUsername.trim()!==(saved.publicUsername??"")
    ? {publicUsername:publicUsername.trim(),publicNameAcknowledged:true} : {})};
  saving.current=true;setBusy(true);setError('');setStale('');
  try{
   const response=await fetch('/api/my-data',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const result=await response.json() as {error?:string;notSaved?:string[]};
   if(response.status===409){
    // Nothing was saved. Load the current choices so the form shows them, and say why.
    setStale(
      result.error||'Your choices changed in another tab or window, so nothing was saved. Check your current choices, then save again.'
    );
    saving.current=false;setBusy(false);setRetry(value=>value+1);return;
   }
   if(!response.ok)throw Error(result.error||'Your choices were not saved.');
   if(!submit||!saved.consentTestOnly)rememberSharingAnswer(submit);
   // This form showed the Personal sharing choices and the listener just saved them, so the one-time Personal
   // question on Listen would only ask again what they answered here.
   if(submit){try{localStorage.setItem(PERSONAL_SHARE_ASKED,'1');}catch{/* Asked once more on Listen. */}}
   // Full storage can refuse the new value. Without one, this browser sends no activity until Listen reads the saved choice.
   try{localStorage.setItem('yinyang-activity-monitoring',String(submit&&monitor));}
   catch{try{localStorage.removeItem('yinyang-activity-monitoring');}catch{/* Blocked storage holds no choice. */}}
   // Ordinary pages check the account only in a browser that is known to use Sync.
   const syncs=syncChoice??saved.syncEnabled===true;
   if(syncs)try{localStorage.setItem('yinyang-account-sync-known','true');}catch{/* Sync & Devices still checks. */}
   if(syncs!==(saved.syncEnabled===true))window.dispatchEvent(new Event('yinyang-sync-permission-changed'));
   window.dispatchEvent(new Event('yinyang-monitoring-choice'));
   notifySharingChoicesChanged();
   if(!submit){
    if(returning)window.location.assign('/my-data?participation=off'+(result.notSaved?.length?'&names=kept':''));
    else leaveDeclined();
   }else if(onSaved){onSaved(true);}
   else window.location.assign(next);
  }catch(cause){
   setError(saveError(cause,'Your choices were not saved.'));
   saving.current=false;setBusy(false);
  }
 }
 const syncEnabled=syncChoice??saved?.syncEnabled===true;
 const returning=!!saved?.submissionsEnabled&&saved.agreementVersion===VOTE_DATA_NOTICE_VERSION;
 function close(){if(saving.current)return;leaving.current=true;if(onClose){onClose();return;}window.location.assign(returning?next:'/');}
 function leaveDeclined(){if(onDecline)onDecline();else if(onClose)onClose();else window.location.assign(next);}
 // Saying no needs no server: nothing is sent, and it works while the saved choices cannot be loaded.
 function decline(){
   if(saving.current)return;
   leaving.current=true;
   rememberSharingAnswer(false);
   leaveDeclined();
 }
 // Confirming with everything off, and nothing saved to turn off, is a no.
 function confirm(){
   if(saved&&!submit&&!changed&&!Object.values(historical).some(Boolean)&&!syncEnabled)return decline();
   return save();
 }
 const changed=!saved||publicUsername.trim()!==(saved.publicUsername??"")||syncEnabled!==!!saved.syncEnabled||submit!==returning
   ||music!==saved.shareMusic
   ||monitor!==(saved.activityMonitoringEnabled&&saved.activityMonitoringVersion===ACTIVITY_MONITORING_NOTICE_VERSION)
   ||personal!==saved.personalResearchEnabled
   ||community!==saved.communityEnabled
   ||nickname!==(saved.nickname||'')
   ||!!fileConsent
   ||Object.entries(historical).some(([id,value])=>value!==!!saved?.historicalStudies?.find(study=>study.id===id)?.opted_in);
 // Embedded editors open inside another page's main landmark; their dialog supplies its own heading.
 const Region=onClose?"div":"main";
 if(saved?.testOnly&&!saved.consentTestOnly&&onClose)return <div>
   <p>Sharing is off for this test account.</p>
   <button type="button" onClick={close}>Close</button>
 </div>;
 if(saved?.testOnly&&!saved.consentTestOnly)return <Region className={onClose ? undefined : "participation-page"}>
   <h1>Test Account</h1>
   <p>Research and Community contributions are disabled for this account.</p>
   <a href={next}>Return without changing participation</a>
 </Region>;
 return <Region className={onClose ? undefined : "participation-page"}>
   {!onClose&&<h1>Your Participation Choices</h1>}
   <ComparisonDataSettings
     publicUsername={publicUsername}
     onPublicUsernameChange={setPublicUsername}
     savedPublicUsername={saved?.publicUsername}
     onRetry={()=>setRetry(value=>value+1)}
     context={context}
     consentTestOnly={saved?.consentTestOnly}
     syncEnabled={syncEnabled}
     onSyncChange={setSyncChoice}
     studies={saved?.historicalStudies}
     historical={historical}
     onHistoricalChange={(id,enabled)=>setHistorical(current=>({...current,[id]:enabled}))}
     fileConsent={fileConsent}
     protectedAccount={saved?.protectedAccount}
     personalResearch={personal}
     community={community}
     onPersonalResearchChange={setPersonal}
     onCommunityChange={setCommunity}
     savedActivityMonitoring={saved?.activityMonitoringEnabled??false}
     loadFailed={failed}
     nickname={nickname}
     sharedAdmin={saved?.sharedAdmin??false}
     loading={loading}
     onNicknameChange={setNickname}
     submit={submit}
     shareMusic={music}
     activityMonitoring={monitor}
     busy={busy||loading}
     closeDisabled={busy}
     error={error||stale}
     returning={returning}
     changed={changed}
     onClose={close}
     onDecline={returning||reviewingFiles?undefined:decline}
     onSubmitChange={setSubmit}
     onMusicChange={setMusic}
     onActivityMonitoringChange={setMonitor}
     onSave={confirm}
   />
 </Region>;
}
