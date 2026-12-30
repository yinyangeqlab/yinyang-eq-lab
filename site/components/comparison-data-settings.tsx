"use client";
import "./comparison-data-settings.css";
import "./agreement-sheet.css";
import { useEffect, useRef, useState } from "react";
import { Sheet } from "@/components/kit";
import { listenerNicknameError, NICKNAME_BRAND_RULE } from "@/lib/listener-nickname";
import {ACCOUNT_SYNC_NOTICE} from '@/lib/account-sync-notice.mjs';
import {PERSONAL_SHARING_NOTICE} from '@/lib/personal-sharing-notice';
import {GUIDED_RESEARCH_NOTICE} from '@/lib/guided-research-notice';
import {SAVED_EQ_NOTICE} from '@/lib/saved-eq-notice';
import {DATA_CHOICES} from '@/lib/data-choices';
import type {ConsentStudy} from '@/lib/consent-studies';
import { scrollMotion } from "@/lib/reduced-motion";
export type FileConsent={
  files:string[];
  contribute:boolean;
  rights:boolean;
  onContribute:(value:boolean)=>void;
  onRights:(value:boolean)=>void
};
type Props = {
  publicUsername?:string;
  onPublicUsernameChange?:(value:string)=>void;
  savedPublicUsername?:string;
  onRetry?:()=>void;
  context?:string;
  consentTestOnly?:boolean;
  syncEnabled?:boolean;
  onSyncChange?:(value:boolean)=>void;
  studies?:ConsentStudy[];
  historical?:Record<string,boolean>;
  onHistoricalChange?:(id:string,enabled:boolean)=>void;
  fileConsent?:FileConsent;
  protectedAccount?:boolean;
  personalResearch:boolean;
  community:boolean;
  onPersonalResearchChange:(value:boolean)=>void;
  onCommunityChange:(value:boolean)=>void;
  savedActivityMonitoring:boolean;
  loadFailed:boolean;
  nickname:string;
  sharedAdmin:boolean;
  loading:boolean;
  onNicknameChange:(value:string)=>void;
  submit: boolean;
  shareMusic: boolean;
  activityMonitoring: boolean;
  busy: boolean;
  closeDisabled?: boolean;
  error: string;
  returning: boolean;
  changed: boolean;
  onClose:()=>void;
  onDecline?:()=>void;
  onSubmitChange: (value:boolean)=>void;
  onMusicChange:(value:boolean)=>void;
  onActivityMonitoringChange:(value:boolean)=>void;
  onSave:()=>void
};
/** The heading takes the focus when the form opens or loads again, so that it is read first and no button is chosen yet. */
function focusHeading(content: HTMLElement | null) {
  const heading = content?.closest("dialog")?.querySelector("h2");
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({preventScroll:true});
}
export default function ComparisonDataSettings(props: Props) {
 const personalBox=useRef<HTMLInputElement>(null);
 // Enable all is the highlighted button until a choice is made. Then it is Confirm, whichever way the choices went.
 const [chosen,setChosen]=useState(false);
   const partial=props.personalResearch!==props.community;
   useEffect(()=>{if(personalBox.current)personalBox.current.indeterminate=partial;},[partial]);
 const nicknameIssue=listenerNicknameError(props.nickname);
 // A refused name opens its section. The section stays open while the name is corrected.
 const [nicknameOpen,setNicknameOpen]=useState(false);
 const closeDisabled = props.closeDisabled ?? props.busy;
 const saveUnavailable = props.busy || props.loadFailed;
 const needsFileRights = props.submit && !!props.fileConsent?.contribute && !props.fileConsent.rights;
 const content = useRef<HTMLDivElement>(null), loadedOnce = useRef(false);
 const copy = useRef<HTMLDivElement>(null), choices = useRef<HTMLUListElement>(null);
 const restricted = !!props.consentTestOnly;
 const off = props.busy || !props.submit;
 const studyList = (props.studies || []).filter(study => study.opted_in || (!study.sealed && !props.protectedAccount));
 // Every choice that is on, named beside Confirm, so a switch scrolled out of view is never saved unseen.
 const switchedOn = [
   props.submit && DATA_CHOICES.participation.name,
   props.activityMonitoring && DATA_CHOICES.monitoring.name + " (the admin sees your account, pages, tests and times)",
   props.shareMusic && DATA_CHOICES.songDetails.name,
   (props.personalResearch || props.community) && DATA_CHOICES.personalResults.name,
   props.syncEnabled && DATA_CHOICES.privateSync.name,
   studyList.some(study => !study.sealed && (props.historical?.[study.id] ?? study.opted_in === 1)) && "Earlier Comparisons"
 ].filter(name => typeof name === "string");
 const withdrawing = props.returning && !props.submit;
 const saving = props.busy && !props.loading;
 // The public username is saved with the choices, also when every one of them is off.
 const typedName = (props.publicUsername ?? "").trim(), nameChanged = typedName !== (props.savedPublicUsername ?? "");
 const nameNote = !nameChanged ? "" : typedName ? "Confirm also saves your public username." : "Confirm also removes your public username.";
 // A name that is not allowed never holds up someone who stops sharing.
 const blocked = saveUnavailable || needsFileRights || (!!nicknameIssue && !withdrawing) || (props.returning && !props.changed);
 function participate(value: boolean) {
   props.onSubmitChange(value);
   if (value) return;
   props.onMusicChange(false);
   props.onActivityMonitoringChange(false);
   props.onPersonalResearchChange(false);
   props.onCommunityChange(false);
   for (const study of props.studies || []) props.onHistoricalChange?.(study.id, false);
   props.fileConsent?.onContribute(false);
 }
 /** Flips every switch this account can change. Nothing is saved until Confirm. */
 function setAll(value: boolean) {
   setChosen(true);
   participate(value);
   if (!restricted) props.onSyncChange?.(value);
   if (value) {
     props.onMusicChange(true);
     if (!restricted) {
       props.onActivityMonitoringChange(true);
       props.onPersonalResearchChange(true);
       props.onCommunityChange(true);
       for (const study of studyList) if (!study.sealed && !props.protectedAccount) props.onHistoricalChange?.(study.id, true);
     }
   }
   // Bring the switches into view, so the change is seen on a small screen too.
   if (!copy.current || !choices.current) return;
   copy.current.scrollTo({top: choices.current.offsetTop - copy.current.offsetTop, behavior: scrollMotion()});
 }
 function option({name:label,hint}:{name:string;hint:string},checked:boolean,change:(value:boolean)=>void,disabled=off,key=label) {
   return <li key={key}><label className="agreement-option">
     <span><strong>{label}</strong><small>{hint}</small></span>
     <input
       type="checkbox"
       role="switch"
       aria-label={label}
       checked={checked}
       disabled={disabled}
       onChange={event=>{setChosen(true);change(event.target.checked);}}
     />
   </label></li>;
 }
 useEffect(()=>{focusHeading(content.current);},[]);
 // Loading again replaces the form and its focused control: after a refused save, or after Try loading again.
 useEffect(()=>{
   if (!props.loading) loadedOnce.current = true;
   else if (loadedOnce.current) focusHeading(content.current);
 },[props.loading]);
 // A press beside the form does nothing, so choices that are not saved yet are not lost by accident.
 return <div className="agreement-sheet" onClickCapture={event=>{if(event.target instanceof HTMLDialogElement)event.stopPropagation();}}>
 <Sheet open title={props.returning ? "Data Agreement & Sharing" : "Please Take a Moment to Read Before We Begin"}
   onClose={()=>{if(!closeDisabled)props.onClose();}} closeDisabled={closeDisabled}
   closeLabel={props.returning ? "Close data agreement without saving" : "Leave without saving"}>
 <div className="vote-data-dialog comparison-data-settings" ref={content}>
 <div className="agreement-copy" ref={copy}>
  {props.loading ? <p role="status">Loading your choices…</p> : props.loadFailed ?
    <button type="button" onClick={props.onRetry}>Try loading again</button> : <>
  {!props.sharedAdmin && <div className="agreement-nickname">
    <label htmlFor="agreement-public-name"><strong>Username</strong> · optional</label>
    <input id="agreement-public-name" autoComplete="off" spellCheck={false} placeholder="Choose a name" disabled={props.busy}
      maxLength={restricted?80:24} aria-describedby="agreement-name-help" value={restricted?props.nickname:props.publicUsername??""}
      onChange={event=>restricted?props.onNicknameChange(event.target.value):props.onPublicUsernameChange?.(event.target.value)}/>
    <p id="agreement-name-help">
      {restricted
        ? "Private test only. No public posts or monitoring."
        : "Public on past and future targets and ranked challenges. Edit in My Data."}
    </p>
    {restricted && nicknameIssue && <p role="alert">{nicknameIssue}</p>}
  </div>}
  {!props.returning
    && <p>
      Sharing is optional. Every listening and EQ tool works either way. Every choice starts off, and nothing is saved
      until you press Confirm. With everything off, your results and ratings are kept only for you. You can change this
      later in You.
    </p>}
  {props.context && <p>{props.context}</p>}
  <h3>Shared When You Agree</h3>
  <ul className="agreement-summary">
    <li>We save answers, setup and browser ID for research.</li>
    <li>Eligible Blind votes help rank EQ targets.</li>
    <li>
      EQ exports, EQs you save to My Collection, and Guided tuning results, with the settings at each step, are saved for private research.
    </li>
  </ul>
  <ul className="agreement-list" ref={choices}>
    {option(DATA_CHOICES.participation, props.submit, participate, props.busy)}
  </ul>
  <h3>Optional</h3>
  {!props.submit && <p>These need Participation{props.onSyncChange && !restricted ? ", except Private Sync" : ""}.</p>}
  <ul className="agreement-list">
    {option(
      props.protectedAccount
        ? {...DATA_CHOICES.monitoring, hint: "Admin sees your account, pages, tests and times indefinitely."}
        : DATA_CHOICES.monitoring,
      props.activityMonitoring,
      props.onActivityMonitoringChange,
      off || restricted
    )}
    {option(DATA_CHOICES.songDetails, props.shareMusic, props.onMusicChange)}
    <li><label className="agreement-option">
      <span><strong>{DATA_CHOICES.personalResults.name}</strong><small>{DATA_CHOICES.personalResults.hint}</small></span>
      <input
        ref={personalBox}
        type="checkbox"
        aria-label={DATA_CHOICES.personalResults.name}
        aria-checked={partial?'mixed':props.personalResearch&&props.community}
        checked={props.personalResearch&&props.community} disabled={off||restricted}
        onChange={event=>{setChosen(true);props.onPersonalResearchChange(event.target.checked);props.onCommunityChange(event.target.checked);}}/>
    </label>{partial&&<p role="status">Partly enabled. Leave unchanged to keep your choices, or toggle both uses together.</p>}</li>
    {props.onSyncChange
      && option(
        DATA_CHOICES.privateSync,
        !!props.syncEnabled,
        props.onSyncChange,
        props.busy || restricted
      )}
  </ul>
  {!!studyList.length && !restricted && <>
    <h3>Earlier Comparisons</h3>
    <p>Only these studies can use earlier answers. Sealed group results remain after deletion.</p>
    <ul className="agreement-list">{studyList.map(study=>option({name:study.title,
      hint:study.mode+" · "+study.headphone_type+" · "
        +(study.sealed?"Already sealed":"Review until at least "+new Date(study.seal_after).toLocaleDateString())},
      props.historical?.[study.id]??study.opted_in===1,value=>props.onHistoricalChange?.(study.id,value),off,study.id))}</ul>
  </>}
 {props.fileConsent
   &&<section className="agreement-choice-card">
     <h3>Specific Measurement-File Contributions</h3>
     <p>
       Original files and measurement details are collected only when you deliberately contribute them. Private
       listening does not require contribution. File rights apply to the particular files you choose, so the general
       sharing shortcut cannot certify ownership.
     </p>
     <ul>{props.fileConsent.files.map((file,index)=><li key={index}>{file}</li>)}</ul>
     <label className="data-choice">
       <input
         type="checkbox"
         checked={props.fileConsent.contribute}
         disabled={props.busy||!props.submit||props.consentTestOnly}
         onChange={event=>props.fileConsent!.onContribute(event.target.checked)}
       />
       <span>
         Contribute these measurement files and their model, rig, fit, source, driver and nozzle details to long-term
         private research. Save the measurement after this review to upload them.
       </span>
     </label>
     {props.fileConsent.contribute
       &&<label className="data-choice">
         <input
           type="checkbox"
           checked={props.fileConsent.rights}
           disabled={props.busy}
           onChange={event=>props.fileConsent!.onRights(event.target.checked)}
         />
         <span>
           I made these measurements or have permission to contribute these particular original files for research. They
           will be linked to my sign-in and retained for ongoing research until I delete them.
         </span>
       </label>}
   </section>}
  {!props.sharedAdmin && !restricted && <details className="agreement-details" open={nicknameOpen || !!nicknameIssue} onToggle={event=>setNicknameOpen(event.currentTarget.open)}>
    <summary>Private nickname</summary>
     <div className="agreement-nickname">
   <label htmlFor="agreement-nickname"><strong>Listener nickname (optional)</strong></label>
   <input id="agreement-nickname" name="nickname" autoComplete="off" spellCheck={false}
     maxLength={80} value={props.nickname} disabled={props.busy}
     onChange={event=>props.onNicknameChange(event.target.value)}
     aria-describedby="agreement-nickname-help agreement-nickname-brand-rule"
     aria-invalid={!!nicknameIssue} placeholder="Nickname, not real name or email"/>
   <p id="agreement-nickname-help">Private · Sync-linked · Edit in <a href="/my-data">My Data</a>.</p>
   <p id="agreement-nickname-brand-rule">{NICKNAME_BRAND_RULE} <a href="mailto:yinyangeqlab@gmail.com">Contact the admin/owner</a>.</p>
   {nicknameIssue&&<p className="nickname-flag" role="alert">{nicknameIssue}</p>}
 </div>
  </details>}
 <details className="agreement-details"><summary>Full terms and privacy</summary>
<div className="agreement-policy">
 <p>
   Use 3–24 letters, numbers, underscores or hyphens. Entering a username links your approved targets and ranked
   challenge results, including earlier entries. It replaces any challenge alias. Clear it to remove linked credits and
   anonymize existing scores. This browser and linked browsers share your account name.
 </p>
 <p>{PERSONAL_SHARING_NOTICE}</p>
 <p>{ACCOUNT_SYNC_NOTICE}</p>
   <p>
     {DATA_CHOICES.personalResults.name} covers private project analysis and Community group summaries. This is optional. You can
     turn it off above. New kinds of collection or changed notices require a new review. Historical-study permissions
     are listed above; this choice does not approve unspecified studies or public profile publication.
   </p>
   <p>
     Your separate private nickname is saved with these choices to the same account as My Data. Leave it blank if you
     prefer. Use a nickname rather than your real name or email. You can edit or remove it in My Data. Browsers
     explicitly linked through Sync share it; public rankings never show it.
   </p>
 <p>
   {DATA_CHOICES.monitoring.name} is separate from {DATA_CHOICES.participation.name}. If you include monitoring, the admin can see your
   account label or optional nickname, pages and Tournament tabs visited, test mode, when a test is active, and event
   times. We record page visits and a 30-second active-page heartbeat. {props.protectedAccount
     ? "The protected YinYangEQ account history is retained indefinitely and excluded from routine cleanup."
     : "Entries are kept for 30 days, then removed the next time the monitoring service runs."} This does not record
   typed text, form contents, keystrokes, audio, your wider browser history, IP addresses, or device fingerprints. You
   can turn it off in My Data. That stops new collection {props.protectedAccount
     ? "and keeps the history."
     : "and deletes your activity logs."}
 </p>
 <p>
   {DATA_CHOICES.songDetails.name} includes song tags and a file fingerprint from music you choose. Turn it off and save to stop
   sharing these details with future comparisons. Audio files stay on your device.
 </p>
 <p>
   If you agree, your completed comparisons are collected and used to build target-preference rankings and analyze
   listening consistency. If you don’t, the listening tools still work and your results stay in this browser, or in your
   own private Sync if you turn it on.
 </p>
 <p>
   For submitted comparisons we store your choices, targets, headphone type, swapped sides or inverted polarity, playback segments and times, test version,
   measurement reference and rig, EQ-fit and normalization summaries, target-curve fingerprints, browser ID and sign-in
   ownership. The five-second requirement controls when you can vote, not collection: completed consented comparisons
   are collected with actual timing in either state. Eligible Rapid Blind choices and ties can affect the Free Listening
   ranking. Eligible matched-passage choices and ties can affect the Ranked Blind Shootout results. Each ranking uses
   its own comparisons.
 </p>
   <p>
     <strong>Saved on the site for admin-only research:</strong> Open Comparison results using site-approved targets,
     and checks where A and B use identical EQ. The admin can view these individual records. They are not shown publicly
     and do not affect public rankings.
   </p>
   <p>
     <strong>Kept in this browser:</strong> Comparison results involving a target that has not been approved for shared
     tests. These results are not sent to the site for research.
   </p>
   <p>{GUIDED_RESEARCH_NOTICE}</p>
   <p>{SAVED_EQ_NOTICE}</p>
   <p>
     When a comparison is submitted using music from the Listening Pool, its song details are included. Sharing tags and
     fingerprints from your own music is a separate option above.
   </p>
 <p>
   We keep all valid comparisons long term, including repeat answers, for rankings, validation and research. There is no
   automatic deletion based on age or a new calendar year. We review the need for retention annually. You can delete an
   individual submission or all linked data without giving a reason; deleting a submission does not withdraw your
   participation agreement.
 </p>

 <p>
   Deletion removes the linked records and admin notes. Private deletion statistics retain only daily UTC counts by data
   category, without your identifiers or deleted content. Current rankings recalculate after deletion. The full
   private research dataset is separate from any permanent statistical archive. For studies planned before collection,
   we can save protected preferences using all repeated answers within each authenticated account’s average. Results
   include noise-only uncertainty ranges and can be inconclusive. Saved results and their non-identifying privacy ledger
   remain after source deletion; records erased before sealing are excluded. There is no exact participant count or
   history in the saved result. Raw records remain private. Read the <a href="/privacy">privacy notice</a>
   .
 </p>
 <p>
   New historical studies require review. Separate target uploads, music votes, suggestions, tuning exports and
   contributed measurement files are also stored when you choose those actions. Original measurement files are uploaded
   only when you explicitly contribute them.
 </p>
   <p>
     You can later withdraw from participation or delete linked data in <a href="/my-data">My Data</a>
     . Those controls remain accessible without agreement. After withdrawal the listening tools keep working and new
     results stay in this browser. Past submissions are not deleted automatically.
   </p>
</div></details>

  </>}
 </div>
 <footer className="agreement-footer">
  {props.error && <p className="agreement-error" role="alert">{props.error}</p>}
  {needsFileRights && <p id="agreement-file-help">Confirm your file rights or turn off contribution.</p>}
  {withdrawing
    && <p id="agreement-withdraw-help">
      Every tool keeps working. {props.syncEnabled
        ? "New results are no longer shared for research. Private Sync still keeps a copy on the server; you can turn it off above."
        : "New results stay in this browser."} Existing records stay until deleted.
    </p>}
  {!props.loading && !props.loadFailed && <p id="agreement-confirm-help" role="status">
    {switchedOn.length
      ? "When you confirm, these are on: " + new Intl.ListFormat("en").format(switchedOn) + "."
      : withdrawing ? nameNote : nameNote ? "Everything is off. " + nameNote : "Everything is off. Confirm keeps your results and ratings only for you."}
    {restricted && " This test account can’t turn on the other choices."}
  </p>}
  {props.loadFailed
    ? props.onDecline && <div className="vote-data-actions">
      <button type="button" onClick={props.onDecline}>Continue without sharing</button>
    </div>
    : <div className="vote-data-actions">
      {props.fileConsent
        ? <button type="button" disabled={closeDisabled} onClick={props.onClose}>{props.returning ? "Cancel" : "Not now"}</button>
        : <>
          <button type="button" className={chosen ? undefined : "vote-data-continue"} disabled={props.busy} onClick={()=>setAll(true)}>Enable all</button>
          <button type="button" disabled={props.busy} onClick={()=>setAll(false)}>Disable all</button>
        </>}
      <button type="button" className={chosen || props.fileConsent ? "vote-data-continue" : undefined}
        aria-describedby={withdrawing ? 'agreement-withdraw-help' : needsFileRights ? 'agreement-file-help' : 'agreement-confirm-help'}
        disabled={blocked && !saving} aria-disabled={saving || undefined}
        onClick={()=>{if(!saving)props.onSave();}}>{saving ? "Saving…" : "Confirm"}</button>
    </div>}
 </footer>
 </div></Sheet></div>;
}
