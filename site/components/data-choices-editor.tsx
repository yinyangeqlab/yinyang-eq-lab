"use client";
import {useEffect,useRef,useState} from 'react';
import ComparisonDataSettings, {type ConsentPreset, type FileConsent} from '@/components/comparison-data-settings';
import type {ConsentStudy} from '@/lib/consent-studies';
import {VOTE_DATA_NOTICE_VERSION} from '@/lib/vote-data-notice';
import {ACTIVITY_MONITORING_NOTICE_VERSION} from '@/lib/activity-monitoring';
import {notifySharingChoicesChanged} from '@/lib/browser-data';
import {rememberSharingAnswer} from '@/lib/sharing-choice';
import {participationChoiceBody,PERSONAL_SHARE_ASKED} from '@/lib/participation-choices';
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
  onSaved?:(participating:boolean,preset?:ConsentPreset)=>void;
  fileConsent?:FileConsent;
  context?:string
}){
 const reviewingFiles=!!fileConsent;
 const leaving=useRef(false);const saving=useRef(false);const [retry,setRetry]=useState(0);
 const [publicUsername,setPublicUsername]=useState("");
 const [syncEnabled,setSyncEnabled]=useState(false);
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
   // Only the first prompt proposes the full set. Review, conflicts and withdrawn
   // permissions always start from the saved values. No choice is sent on load.
   const first = !accepted && !data.agreedAt && !data.agreementVersion && !retry && !reviewingFiles;
   const propose = first && !data.testOnly && !data.consentTestOnly;
   setSaved(data);setPublicUsername(data.publicUsername??"");
   setSyncEnabled(propose || data.syncEnabled === true);
   setHistorical(Object.fromEntries((data.historicalStudies||[]).map(study=>[
    study.id, study.opted_in===1 || (propose && !study.sealed && !data.protectedAccount)
   ])));
   setSubmit(first || accepted);
   setMusic(first || (accepted && data.shareMusic));
   setMonitor(
     propose || (accepted && data.activityMonitoringEnabled && data.activityMonitoringVersion===ACTIVITY_MONITORING_NOTICE_VERSION)
   );
   setPersonal(propose || (accepted && data.personalResearchEnabled));
   setCommunity(propose || (accepted && data.communityEnabled));
   setNickname(data.nickname||'');
   setLoading(false);})
     .catch(cause=>{
       if(!stopped&&!leaving.current){
         setError(cause instanceof Error?cause.message:'Could not load your saved choices.');
         setFailed(true);
         setLoading(false);
       }
     });
     return()=>{stopped=true;};
   },
     [forceReview,retry,reviewingFiles]
   );
 async function save(preset?:ConsentPreset){
  if(loading||failed||saving.current||leaving.current||!saved||saved.testOnly&&!saved.consentTestOnly
    ||preset==='all'&&saved.consentTestOnly)return;
  if(preset!=='required'&&fileConsent?.contribute&&!fileConsent.rights)return;
  const all=preset==='all';
  const participating=!!preset||submit;
  const monitoring=preset?all:monitor;
  const studyChoices={...historical};
  if(preset){
   for(const study of saved.historicalStudies||[]){
    if(!all||(!study.sealed&&!saved.protectedAccount))studyChoices[study.id]=all;
   }
  }
  const body={...participationChoiceBody({
   syncEnabled:preset?all:syncEnabled,submit:participating,shareMusic:preset?all:music,
   activityMonitoring:monitoring,
     personalResearch:!saved.consentTestOnly&&(preset?all:personal),
     community:!saved.consentTestOnly&&(preset?all:community),
   historical:studyChoices,...(!saved.sharedAdmin?{nickname}:{}),
   // An editor that loaded while participating saves only if the account is still in that state.
   ...(returning?{expectedAgreedAt:saved.agreedAt??null}:{})
  }),...(!saved.testOnly&&!saved.sharedAdmin&&publicUsername.trim()!==(saved.publicUsername??"")
    ? {publicUsername:publicUsername.trim(),publicNameAcknowledged:true} : {})};
  saving.current=true;setBusy(true);setError('');setStale('');
  try{
   const response=await fetch('/api/my-data',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   const result=await response.json() as {error?:string};
   if(response.status===409){
    // Nothing was saved. Load the current choices so the form shows them, and say why.
    setStale(
      result.error||'Your choices changed in another tab or window, so nothing was saved. Check your current choices, then save again.'
    );
    saving.current=false;setBusy(false);setRetry(value=>value+1);return;
   }
   if(!response.ok)throw Error(result.error||'Your choices were not saved.');
   if(!saved.consentTestOnly)rememberSharingAnswer(participating);
   // This form showed the Personal sharing choices and the listener just saved them, so the one-time Personal
   // question on Listen would only ask again what they answered here.
   if(participating){try{localStorage.setItem(PERSONAL_SHARE_ASKED,'1');}catch{/* Asked once more on Listen. */}}
   try{
    localStorage.setItem('yinyang-activity-monitoring',String(participating&&monitoring));
    window.dispatchEvent(new Event('yinyang-monitoring-choice'));
    notifySharingChoicesChanged();
   }catch{}
   if(!participating){
    if(onClose&&!returning){onClose();}
    else window.location.assign(returning?'/my-data?participation=off':'/');
   }else if(onSaved){onSaved(true,preset);}
   else window.location.assign(next);
  }catch(cause){
   setError(cause instanceof Error?cause.message:'Your choices were not saved.');
   saving.current=false;setBusy(false);
  }
 }
 const returning=!!saved?.submissionsEnabled&&saved.agreementVersion===VOTE_DATA_NOTICE_VERSION;
 function close(){if(saving.current)return;leaving.current=true;if(onClose){onClose();return;}window.location.assign(returning?next:'/');}
 // "Don't share" needs no server: nothing is sent, and it works while the saved choices cannot be loaded.
 function decline(){
   if(saving.current)return;
   leaving.current=true;
   rememberSharingAnswer(false);
   if(onDecline)onDecline();else if(onClose)onClose();else window.location.assign(next);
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
 if(saved?.testOnly&&!saved.consentTestOnly&&onClose)return <div role="dialog">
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
     showParticipation={!!saved?.agreedAt||!!saved?.agreementVersion||retry>0}
     onRetry={()=>setRetry(value=>value+1)}
     context={context}
     consentTestOnly={saved?.consentTestOnly}
     syncEnabled={syncEnabled}
     onSyncChange={setSyncEnabled}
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
     onSave={save}
   />
 </Region>;
}
