"use client";
import "./service-status-panel.css";
import {MAINTENANCE_FEATURES,maintenanceLocks,maintenanceNoticeRoom,shortenNoticeText,effectiveMaintenanceLocks,type MaintenanceFeature} from "@/lib/maintenance-options";
import {useCallback,useEffect,useState} from 'react';
import {Clock3,Headphones,Music2,SlidersHorizontal,Upload,ShieldCheck,Radio} from 'lucide-react';
import type {ServiceStatus} from '@/lib/service-status';
import {emptyNoticeDuration,noticeDurationMinutes,type NoticeDuration} from '@/lib/notice-duration';
const defaultMessage='Major updates are underway. Some features may be temporarily unavailable. Please check this notice for availability. Thanks for your patience!';
const featureIcons={shootouts:Headphones,listeningPool:Music2,preferenceTuning:SlidersHorizontal,contributions:Upload};
const durations=[
  {value:'60',label:'1 hour'},
  {value:'120',label:'2 hours'},
  {value:'480',label:'8 hours'},
  {value:'1440',label:'24 hours'},
  {value:'custom',label:'Custom duration'},
  {value:'indefinite',label:'Until I turn it off'}
];
function durationText(minutes:number){
  const days=Math.floor(minutes/1440),hours=Math.floor(minutes%1440/60),mins=minutes%60;
  return[
    days?`${days} ${days===1?'day':'days'}`:'',
    hours?`${hours} ${hours===1?'hour':'hours'}`:'',
    mins?`${mins} ${mins===1?'minute':'minutes'}`:''
  ].filter(
    Boolean
  )
    .join(
    ', '
  );
}
export default function ServiceStatusPanel(){
 const [message,setMessage]=useState(defaultMessage),[locks,setLocks]=useState<MaintenanceFeature[]>(["shootouts"]),[duration,setDuration]=useState('120'),[custom,setCustom]=useState<NoticeDuration>({...emptyNoticeDuration,hours:2}),[status,setStatus]=useState<ServiceStatus|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState('');
 const indefinite=duration==='indefinite';
 const durationMinutes=indefinite?null:duration==='custom'?noticeDurationMinutes(custom):Number(duration);
 const durationValid=indefinite||durationMinutes!==null;
 const messageRoom=maintenanceNoticeRoom(message.trim(),locks);
 const contributionsInherited=locks.includes('shootouts');
 const displayedLocks:MaintenanceFeature[]=effectiveMaintenanceLocks(locks);
 const [failed,setFailed]=useState(false);
 /** `fill` copies the live notice into the form. Without it the form keeps what is being written. */
 const load=useCallback(async(fill:boolean)=>{
   try{
     const r=await fetch('/api/owner-research/service-status',{cache:'no-store'});
     const s=await r.json().catch(()=>({})) as ServiceStatus & {error?:string};
     if(!r.ok)throw Error(s.error||'Could not load the notice.');
     setStatus(s);
     setFailed(false);
     setError('');
     if(fill&&s.active){
       setMessage(s.message);
       if(s.expiresAt===null)setDuration('indefinite');
       setLocks(maintenanceLocks(s.pauseSubmissions,s.lockedFeatures));
     }
   }catch(e){
     setFailed(true);
     setError(e instanceof Error?e.message:'Could not load the notice.');
   }
 },[]);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- the state is set after the response arrives
 useEffect(()=>{void load(true);},[load]);
 // Read the state again when the notice ends. A browser timer holds about 24 days, so a longer wait goes in steps.
 useEffect(()=>{
   if(!status?.active||!status.expiresAt)return;
   const timer=window.setTimeout(()=>void load(false),Math.min(Math.max(1000,status.expiresAt-Date.now()+1000),2_000_000_000));
   return()=>window.clearTimeout(timer);
 },[load,status]);
 async function save(active:boolean){
   if(active&&(!durationValid||messageRoom<0))return;
   setBusy(true);
   setError('');
   setSaved('');
   try{
     const r=await fetch('/api/owner-research/service-status',
       {
         method:'POST',
         headers:{'Content-Type':'application/json'},
         body:JSON.stringify({
           active,
           message,
           pauseSubmissions:locks.length>0,
           lockedFeatures:locks,
           ...(indefinite?{indefinite:true}:{durationMinutes:durationMinutes??120})
         })
       }
     );
     const s=await r.json() as ServiceStatus & {error?:string};
     if(!r.ok)throw Error(s.error||'The notice was not saved.');
     setStatus(s);
     setFailed(false);
     setSaved(
       active
         ?'Notice published. Active pages receive it within about a minute; background tabs receive it when reopened.'
         :s.enabled
           ?'Notice cleared. Deployment maintenance remains enabled; disable that deployment setting to unlock features.'
           :'Notice cleared. Pages will update automatically.'
     );
   }catch(e){setError(e instanceof Error?e.message:'The notice was not saved.');}finally{setBusy(false)}
 }
 const savedLiveLocks=status?.active?maintenanceLocks(status.pauseSubmissions,status.lockedFeatures):[];
 const liveLocks=effectiveMaintenanceLocks(savedLiveLocks);
 return <section id="site-notice" aria-label="Site notice and maintenance" className="service-status-panel">
  <header className="maintenance-header">
    <div>
      <span className="maintenance-eyebrow">SITE CONTROLS</span>
      <h2>Notice &amp; Maintenance</h2>
      <p>Keep listeners informed. Choose what stays available.</p>
    </div>
    <span className={`maintenance-live-badge ${!failed&&status?.active?'is-live':''}`}><span/>{failed?'Unknown':!status?'Loading…':status.active?'Live':'Off'}</span>
  </header>
  {status?.active
    &&<div className="maintenance-live-summary" role="status">
      <Radio size={18} aria-hidden="true"/>
      <div>
        <strong>
          Live now · {status.ownerOnly
            ?'Whole-site maintenance'
            :liveLocks.length
              ?MAINTENANCE_FEATURES.filter(f=>liveLocks.includes(f.id)).map(f=>f.label).join(', ')+' paused'
              :'all tools available'}
        </strong>
        {status.expiresAt
          ?<span>Clears {new Date(status.expiresAt).toLocaleString()} · your time zone</span>
          :<span>Until turned off · no automatic end</span>}
      </div>
    </div>}
  {status?.enabled
    &&<p className="maintenance-alert">
      {status.ownerOnly
        ?"Whole-site maintenance is live: admin access only. Turn off the deployment lock to reopen. These notice controls cannot remove it."
        :"Deployment maintenance is enabled separately. These controls cannot turn that setting off."}
    </p>}
  <label className="maintenance-message">
    Notice message
    <textarea
      value={message}
      maxLength={500}
      rows={3}
      disabled={busy}
      aria-invalid={messageRoom<0}
      aria-describedby={messageRoom<0?"maintenance-message-length":undefined}
      onChange={e=>setMessage(e.target.value)}
    />
    <span className="maintenance-field-help">Shown to listeners across the site.<span>{Math.max(0,messageRoom)} left</span></span>
  </label>
  {messageRoom<0&&<p id="maintenance-message-length" className="maintenance-alert" role="alert">{shortenNoticeText(messageRoom)}</p>}
  <div className="maintenance-settings-grid">
   <fieldset className="maintenance-locks">
     <legend>Feature availability</legend>
     <p className="maintenance-section-help">Select the features to pause when you publish.</p>
     <div className="maintenance-lock-grid">
       {MAINTENANCE_FEATURES.map(feature=>{
         const inherited=feature.id==='contributions'&&contributionsInherited,locked=displayedLocks.includes(feature.id),Icon=featureIcons[feature.id];
         return <label className={`service-status-check ${locked?'is-locked':''} ${inherited?'is-inherited':''}`} key={feature.id}>
           <input
             type="checkbox"
             aria-label={`Pause ${feature.label} during maintenance`}
             checked={locked}
             disabled={busy||inherited}
             aria-describedby={inherited?"maintenance-contributions-dependency":undefined}
             onChange={e=>setLocks(current=>e.target.checked?[...current,feature.id]:current.filter(id=>id!==feature.id))}
           />
           <span className="maintenance-feature-icon"><Icon size={19} aria-hidden="true"/></span>
           <span className="maintenance-feature-copy">
             <strong>{feature.label}</strong>
             <small id={inherited?"maintenance-contributions-dependency":undefined}>
               {inherited
                 ?"Automatically paused with Shootouts. Turn the Shootouts pause off to change this setting; your separate selection is remembered."
                 :feature.description}
             </small>
             <span aria-hidden="true" className="maintenance-feature-state">
               {inherited?'Paused with Shootouts':locked?'Paused':'Available'}
             </span>
           </span>
           <span aria-hidden="true" className="maintenance-toggle"><span/></span>
         </label>
       })}
     </div>
     <p className="maintenance-protected">
       <ShieldCheck size={17} aria-hidden="true"/>
       <span>
         {status?.ownerOnly
           ?"The whole-site deployment lock allows admin access only."
           :"My Data, privacy choices and admin always stay available during feature pauses."}
       </span>
     </p>
   </fieldset>
   <fieldset className="maintenance-timing">
     <legend><Clock3 size={18} aria-hidden="true"/>Auto-clear timer</legend>
     <p className="maintenance-section-help">Duration for your next publication.</p>
     <div className="maintenance-duration-options">
       {durations.map(option=><label
         key={option.value}
         className={`maintenance-duration-option ${duration===option.value?'is-selected':''}`}
       >
         <input
           type="radio"
           name="maintenance-duration"
           value={option.value}
           checked={duration===option.value}
           disabled={busy}
           onChange={()=>setDuration(option.value)}
         />
         <span>{option.label}</span>
       </label>)}
     </div>
   {duration==='custom'
     &&<div className="notice-duration">
       <h3>Set an Exact Duration</h3>
       <div className="notice-duration-fields">
         {(['months','weeks','days','hours','minutes'] as const).map(unit=><label key={unit}>
           {unit[0].toUpperCase()+unit.slice(1)}
           <input
             type="number"
             min="0"
             max={unit==='months'?12:unit==='weeks'?52:unit==='days'?365:unit==='hours'?8760:525600}
             step="1"
             inputMode="numeric"
             value={Number.isNaN(custom[unit])?'':custom[unit]}
             disabled={busy}
             onChange={e=>setCustom({...custom,[unit]:e.target.value===''?NaN:Number(e.target.value)})}
           />
         </label>)}
       </div>
       <p>Combine units · 1 month = 30 days · 1 week = 7 days.</p>
     </div>}
   {indefinite
     ?<div className="maintenance-timer-summary" role="status">
       <span>NO AUTOMATIC END</span>
       <strong>Until you turn it off</strong>
       <p>The notice and selected pauses stay live until you clear them.</p>
     </div>
     :durationValid
       ?<div className="maintenance-timer-summary" role="status">
         <span>AUTOMATICALLY CLEARS AFTER</span>
         <strong>{durationText(durationMinutes!)}</strong>
         <p>The notice clears and selected features unlock.</p>
       </div>
       :<p className="maintenance-alert" role="alert">Use whole, non-negative numbers, from 1 minute to 365 days in total.</p>}
   <p className="maintenance-timer-note">
     Timed notices start when you publish; updating them restarts the timer. Indefinite notices stay live until cleared.
   </p>
   </fieldset>
  </div>
  <footer className="maintenance-actions">
    <div>
      <strong>
        {displayedLocks.length
          ?`${displayedLocks.length} ${displayedLocks.length===1?'feature':'features'} will pause`
          :'All features will stay available'}
      </strong>
      <span>Changes take effect only when published.</span>
    </div>
    <div className="maintenance-action-buttons">
      <button className="maintenance-clear" type="button" disabled={busy||!status?.active} onClick={()=>void save(false)}>{status?.enabled?"Clear notice":"Clear & unlock"}</button>
      <button className="maintenance-publish" type="button" disabled={busy||!status||!durationValid||messageRoom<0} onClick={()=>void save(true)}>{busy?'Saving…':status?.active?'Publish update':'Publish notice'}</button>
    </div>
  </footer>
  <p className="maintenance-delivery-note">Publishing notifies open pages again, including listeners who dismissed the previous notice.</p>
    {saved&&<p className="maintenance-success" role="status">{saved}</p>}
    {error&&<p className="maintenance-alert" role="alert">{error}{failed&&<> <button type="button" onClick={()=>void load(!status)}>Try again</button></>}</p>}
 </section>;
}
