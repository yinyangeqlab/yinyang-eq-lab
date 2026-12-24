"use client";
import {clearSyncBase} from '@/lib/account-sync-cache.mjs';
import AccountDeviceStatus from "@/components/account-device-status";
import {personalSharingLabel} from "@/lib/personal-sharing-notice";
import HistoryCapture from "@/components/yinyangeq-history-capture";
import { PublicNameEditor } from "@/components/listener-name";
import ListenerNicknamePanel from "@/components/listener-nickname-panel";
import { useInvitesEnabled } from "@/components/invite-mode";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Trial } from "@/components/results-profile";
import { clearSiteBrowserData, comparisonLookup, deleteBrowserTrial, notifySharingChoicesChanged } from "@/lib/browser-data";
import "@/components/kit/theme.css";
import "./style.css";
import AccountPageHeading from "@/components/account-page-heading";
import {LegacyReviewPanel} from "@/components/legacy-review";
import { BrowserOwnershipProof } from "@/components/browser-ownership-proof";
import { ACTIVITY_MONITORING_NOTICE_VERSION } from "@/lib/activity-monitoring";

type RecordRow = { kind: string; id: string; title: string; createdAt: number; localId?: string; trialId?: string };
type ActivityRow = {
  id:string;
  event_type:string;
  route:string;
  shootout_tab:string|null;
  test_mode:string|null;
  test_active:number;
  created_at:number
};
type MyData = {
  publicUsername?:string;
  syncEnabled:boolean;
  protectedAccount?:boolean;
  personalResearchEnabled:boolean;
  communityEnabled:boolean;
  nickname: string;
  records: RecordRow[];
  submissionsEnabled: boolean;
  shareMusic: boolean;
  agreementVersion?:string|null;
  agreedAt?:number|null;
  activityMonitoringEnabled:boolean;
  activityMonitoringVersion?:string|null;
  activityLogs:ActivityRow[];
  activityLogLimit:number;
  sharedAdmin: boolean;
  testOnly?:boolean
};
export default function MyDataPage() {
  const requestVersion = useRef(0), erasing = useRef(false), alive = useRef(true);
  const [ownerConfirmation,setOwnerConfirmation]=useState("");
  const invites = useInvitesEnabled();
  const [data,setData] = useState<MyData | null>(null), [error,setError] = useState(""), [message,setMessage] = useState(""), [busy,setBusy] = useState(false), [loading,setLoading] = useState(true);
  const [local,setLocal] = useState<Trial[]>([]), [query,setQuery] = useState(""), [pending,setPending] = useState<RecordRow | "all" | "browser" | null>(null), [confirmation,setConfirmation] = useState("");
  const deletionTrigger = useRef<HTMLElement | null>(null);
  const deletionResult = useRef<HTMLParagraphElement>(null);
  const focusDeletionResult = useRef(false);
  const [browserId, setBrowserId] = useState<string | null>(null);
  const loadLocal = useCallback(() => {
    try {
      setBrowserId(localStorage.getItem("target-lab-voter"));
      setLocal(JSON.parse(localStorage.getItem("target-lab-trials") || "[]"));
    } catch { setError("Some browser history could not be read. You can still clear this browser’s site data."); }
  }, []);
  const load = useCallback(async () => {
    if (!alive.current || erasing.current) return;
    const version = ++requestVersion.current;
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/my-data", { cache:"no-store" });
      const result = await response.json() as MyData & {error?:string};
      if (response.status === 401) {
      if (alive.current && version === requestVersion.current) setData(null);
      throw new Error("Sign in with your listening account to manage submitted data. Your browser history is available below.");
    }
    if (!response.ok) throw new Error(result.error || "Sign in to manage your submitted data.");
      if (alive.current && version === requestVersion.current) setData(result);
    }
    catch (cause) {
      if (alive.current && version === requestVersion.current) setError(cause instanceof Error ? cause.message : "Data could not be loaded.");
    }
    finally { if (alive.current && version === requestVersion.current) setLoading(false); }
  }, []);
  useEffect(
    () => { const requests = requestVersion; alive.current = true; return () => { alive.current = false; requests.current++; }; },
    []
  );
  useEffect(
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Bootstrap external browser/server state and expose loading or reset feedback before asynchronous completion.
    () => { const trial = new URLSearchParams(window.location.search).get("trial"); if (trial) setQuery(trial); void load(); loadLocal(); },
    [load,loadLocal]
  );
  useEffect(
    ()=>{
      const refresh=()=>{void load();loadLocal();};
      window.addEventListener('yinyang-data-changed',refresh);
      window.addEventListener('focus',refresh);
      window.addEventListener('storage',refresh);
      return()=>{
        window.removeEventListener('yinyang-data-changed',refresh);
        window.removeEventListener('focus',refresh);
        window.removeEventListener('storage',refresh);
      };
    },
    [load,loadLocal]
  );
  useEffect(() => {
    if (message && focusDeletionResult.current) {
      focusDeletionResult.current = false;
      deletionResult.current?.focus();
    }
  }, [message]);
  function choose(row: typeof pending, trigger?: HTMLButtonElement) {
    if (trigger) deletionTrigger.current = trigger;
    setOwnerConfirmation("");setPending(row);setConfirmation("");setError("");setMessage("");}
  async function erase() {
    if (!pending || erasing.current) return;
      erasing.current = true;
      requestVersion.current++;
      setLoading(false);
      setBusy(true);
      setError("");
    try {
      if (pending === "browser") {
        if(data?.syncEnabled)localStorage.setItem("yinyang-account-sync-paused","true");
        await clearSyncBase(localStorage);
        clearSiteBrowserData();
        if(data?.syncEnabled)localStorage.setItem("yinyang-account-sync-paused","true");
        loadLocal();
        setMessage(
          data?.syncEnabled
            ?"This browser’s saved site data was cleared. Automatic sync is paused here; the account copy and server submissions are retained."
            :"This browser’s saved site data was cleared. Server submissions were not changed."
        );
      }
      else {
        const all = pending === "all";
        const response = await fetch("/api/my-data",
          {
            method:"DELETE",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify({
              ... (all?{scope:"all",confirmation}:{scope:"one",kind:pending.kind,id:pending.id,confirmation}),
              includeOwnerAccount:data?.protectedAccount===true,
              ownerAccountConfirmation:ownerConfirmation
            })
          }
        );
        const result = await response.json() as {error?:string;browserIds?:string[]};
          if(!response.ok) throw new Error(result.error || "Deletion failed.");
        // Clear local copies only after the server confirms successful erasure.
        if (all) {
          setData(null);
          let cleared = false;
          try { clearSiteBrowserData(); loadLocal(); cleared = true; } catch {
            setError("Server erasure succeeded, but browser storage could not be cleared. Clear this site’s browser data manually.");
          }
          setMessage(
            `Data linked to this sign-in was deleted from the active site database, including associated admin notes. ${cleared ? "This browser’s site data was cleared." : "Browser storage still needs manual clearing."} Access was signed out. Older unlinked records still require admin assistance.`
          );
        }
        else {
          const ids = new Set([pending.id,pending.localId,pending.trialId,...(result.browserIds||[])].filter(Boolean));
          for(const row of local) if(ids.has(row.id)||row.serverTrialId && ids.has(row.serverTrialId)) deleteBrowserTrial(row.id);
          loadLocal();
          erasing.current = false;
          await load();
          notifySharingChoicesChanged();
          setMessage(
            "Submission and its linked owned comparison records were permanently deleted. Associated admin notes were erased and shared results will update."
          );
        }
      }
      focusDeletionResult.current = true;
      setPending(null);
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Deletion failed. Please try again.");
    } finally {erasing.current = false;setBusy(false);}
  }
  const required = pending === "all" ? "DELETE ALL MY DATA" : pending === "browser" ? "CLEAR THIS BROWSER" : "DELETE";
  const records = (data?.records || []).filter(row => !query || JSON.stringify(row).toLowerCase().includes(query.toLowerCase()))
    .sort((a,b)=>b.createdAt-a.createdAt);
  // Grouped by where each copy lives, because every removal below affects exactly one of them.
  return <main className="my-data alpha-account">
    <AccountPageHeading
      title="My Data"
      backHref="/you"
      backLabel="You"
      actions={<a href="/participation?review=1&return_to=/my-data">Review data choices</a>}
    >
      <p>Manage each copy separately. You can delete linked data at any time.</p>
    </AccountPageHeading>
    <nav className="data-section-links" aria-label="Data page sections">
      {data && <><a href="#data-choices">Your Choices</a><a href="#data-server">Sent to the Project</a></>}
      <a href="#data-this-browser">This Browser</a>
      <a href="#data-account">Account</a>
      <a href="#data-about">Deletion &amp; Retention</a>
    </nav>
    {loading && <p role="status">Loading your data…</p>}
    {error
      && <div role="alert">
        <p>{error}</p>
        <button type="button" disabled={busy||loading} onClick={()=>void load()}>Try loading again</button>
      </div>}
      {message && <p ref={deletionResult} className="data-result" tabIndex={-1} role="status">{message}</p>}
    {data
      && (data.testOnly
        ? <p className="data-notice" role="status">
          Private Test Mode · listening and saved local tests remain available. This account cannot contribute research,
          public rankings, song votes or participant Sync.
        </p>
        : !data.submissionsEnabled
          && <p className="data-notice" role="status">
            Sharing is off. Every listening tool still works, and new results stay in this browser. Your past
            submissions are still available below; you can delete them or review the agreement to opt back in.
          </p>)}

    {data
      && <div className="account-group" id="data-choices">
        <h2>Sharing</h2>
        {!data.testOnly&&!data.sharedAdmin&&<PublicNameEditor initial={data.publicUsername??""}/>}
      <section id="data-sharing">
        <p>
          {data.testOnly
            ?"Private Test Mode · no research or Community contributions."
            :"All current permissions are reviewed and saved together on one data choices page."}
        </p>
        <dl className="data-saved-choices">
          <dt>Comparison-Data Participation</dt>
          <dd data-choice-state={data.submissionsEnabled?"on":"off"}>{data.submissionsEnabled?"On":"Off"}</dd>
          <dt>Music Tags and File Fingerprint</dt>
          <dd data-choice-state={data.submissionsEnabled&&data.shareMusic?"on":"off"}>
            {data.submissionsEnabled&&data.shareMusic?"On":"Off"}
          </dd>
          <dt>Identifiable Activity Monitoring</dt>
          <dd
            data-choice-state={data.submissionsEnabled&&data.activityMonitoringEnabled
              &&data.activityMonitoringVersion===ACTIVITY_MONITORING_NOTICE_VERSION
              ?"on"
              :"off"}
          >
            {data.submissionsEnabled&&data.activityMonitoringEnabled&&data.activityMonitoringVersion===ACTIVITY_MONITORING_NOTICE_VERSION
              ?"On"
              :"Off"}
          </dd>
          <dt>Private Account Sync</dt>
          <dd data-choice-state={data.syncEnabled?"on":"off"}>{data.syncEnabled?"On":"Off"}</dd>
          <dt>Personal Research Sharing</dt>
          <dd
            data-choice-state={data.personalResearchEnabled&&data.communityEnabled
              ?"on"
              :data.personalResearchEnabled||data.communityEnabled?"partial":"off"}
          >
            {personalSharingLabel(data.personalResearchEnabled,data.communityEnabled)}
          </dd>
        </dl>
        {!data.testOnly
          &&<a className="account-primary-link data-manage-choices" href="/participation?review=1&return_to=/my-data">
            Review or change all data choices
          </a>}
        <p>
          Changing choices does not delete past submissions. Withdrawal closes listening-tool access. You can still view
          and delete linked data here. Ordinary activity logs expire after 30 days; protected YinYangEQ history is
          retained indefinitely, including after monitoring opt-out. Historical-study choices and file-specific
          contribution approvals are managed in that same data form. New studies appear there for review before
          permission can be granted.
        </p>
      </section>
    </div>}

    {data
      && <div className="account-group" id="data-server">
        <h2>Sent to the Project</h2>
        <p className="account-group-note">
          Research submissions: records sent to the project. Removing a browser or synced copy does not erase these submissions.
        </p>
      <section id="data-submissions">
        <h3>Your Submitted Data</h3>
        {data.sharedAdmin
          && <p className="data-notice">
            You are using the shared admin sign-in. This list includes submissions made through that shared identity.
          </p>}
        <p>
          Deleting a vote, listening run or Open choice also erases its linked owned comparison records. Deleting a
          description, export or other contribution removes that individual record. Measurement deletion includes
          uploaded file bytes. Admin removal history and notes associated with erased records are deleted.
        </p>
        <label>Find a submission<input type="search" value={query} onChange={e=>setQuery(e.target.value)} /></label>
        {query && <button type="button" onClick={()=>setQuery("")}>Show all submissions</button>}
        <p>{records.length} matching submissions.</p>
        <div className="data-records">
          {records.map(row=><article key={`${row.kind}:${row.id}`}>
            <div><strong>{row.title}</strong><span>{row.kind} · {new Date(row.createdAt).toLocaleString()}</span><code>{row.id}</code></div>
            <button type="button" disabled={busy} onClick={event=>choose(row, event.currentTarget)}>Delete submission…</button>
          </article>)}
          {!records.length && <p>No matching submissions linked to this sign-in.</p>}
        </div>
        <button className="data-danger" type="button" disabled={busy} onClick={event=>choose("all", event.currentTarget)}>Delete linked data and sign out…</button>
      </section>
      <section id="data-activity">
        <h3>Your Recorded Activity</h3>
        <p>
          Recent activity tied to this sign-in. The list is limited to the latest {data.activityLogLimit} events.
          Ordinary participants have a 30-day window; YinYangEQ history has no expiry. Open My profile to page through
          all protected activity.
        </p>
        <details>
          <summary>Show activity records ({data.activityLogs.length})</summary>
          <div className="owner-table-wrap">
            <table>
              <thead><tr><th>Time</th><th>Page</th><th>Tournament tab</th><th>Test mode</th><th>Event</th></tr></thead>
              <tbody>
                {data.activityLogs.map(row=><tr key={row.id}>
                  <td>{new Date(row.created_at).toLocaleString()}</td>
                  <td>{row.route}{row.test_active===1?" · active test":""}</td>
                  <td>{row.shootout_tab==="shootout"?"Tournament":row.shootout_tab||"—"}</td>
                  <td>{row.test_mode||"—"}</td>
                  <td>{row.event_type.replaceAll("_"," ")}</td>
                </tr>)}
                {!data.activityLogs.length&&<tr><td colSpan={5}>No activity records are currently available.</td></tr>}
              </tbody>
            </table>
          </div>
        </details>
      </section>
      <LegacyReviewPanel />
    </div>}

    <div className="account-group" id="data-this-browser">
      <h2>Saved in This Browser</h2>
      <p className="account-group-note">
        This browser: saved measurements, sound settings and results here. Another browser may have a different copy.
      </p>
      <section id="data-browser">
        <h3>This Browser’s My Results</h3>
        <p>
          Personal tournaments are saved separately. <a href="/shootout/personal">Review, export or delete personal runs</a>
          . Clearing this browser’s saved data below also removes personal progress.
        </p>
        <p>
          When account sync is enabled, saved trials sync across approved devices: deleting an individual saved result
          removes its synced copy too. Clearing this browser instead pauses its automatic sync and keeps the account
          copy. Saved trials are separate from server submissions. Deleting a browser copy does not erase the server
          record. Clearing saved browser data keeps your sign-in and data-management cookie so you can still manage
          server records.
        </p>
        {local.map(row=><article className="data-browser-trial" key={row.id}>
          <span>{row.device || "Unknown headphone"} · {row.pairNames.join(" / ")} · {new Date(row.createdAt).toLocaleString()}</span>
          <button type="button" disabled={busy} onClick={()=>{if(window.confirm(data?.syncEnabled?"Delete this saved result from the synced account history and approved devices? Server submissions will remain.":"Permanently delete this trial and its local admin notes from this browser? Server submissions will remain.")){try{deleteBrowserTrial(row.id);loadLocal();}catch{setError("Browser deletion failed.");}}}}>{data?.syncEnabled?"Remove from private synced history (keeps research submission)":"Remove this browser copy (keeps research data)"}</button>
          <a href={`/my-data?trial=${encodeURIComponent(comparisonLookup(row).id)}&kind=${comparisonLookup(row).kind}`}>
            Find the research submission / ask about an older result
          </a>
        </article>)}
        {!local.length && <p>No saved trials in this browser.</p>}
        <p className="data-links"><a href="/shootout?tab=profile">My results</a></p>
        <button className="data-danger" type="button" disabled={busy} onClick={event=>choose("browser", event.currentTarget)}>Clear saved data in this browser…</button>
      </section>
      <BrowserOwnershipProof key={browserId} browserId={browserId} canVerify={!!data && !data.testOnly} />
    </div>

    <div className="account-group" id="data-account">
      <h2>Account and Synced Copy</h2>
      <p className="account-group-note">
        Private synced account: supported saved work shared with your approved browsers, accessible to the site
        administrator. Music files are not copied.
      </p>
      {data && !data.testOnly && <AccountDeviceStatus/>}
      <details id="data-account-tools" className="data-retention">
        <summary>Nickname &amp; account tools</summary>
        {data && <ListenerNicknamePanel initialNickname={data.nickname} sharedAdmin={data.sharedAdmin}/>}
        {data?.protectedAccount&&<HistoryCapture/>}
      </details>
      <p className="data-links"><a href="/account-sync">Sync settings &amp; devices</a><a href="/sync">Connect a browser</a></p>
    </div>

    <div className="account-group" id="data-about"><h2>Deletion and Retention</h2>
      <section className="sound-guide" aria-label="Where your data is saved">
        <h3>Which Copy Do You Want to Manage?</h3>
        <ul>
          <li>
            <strong>This browser:</strong> saved measurements, sound settings and results here. Another browser may have a different copy.
          </li>
          <li>
            <strong>Private synced account:</strong> supported saved work shared with your approved browsers, accessible
            to the site administrator. Music files are not copied.
          </li>
          <li>
            <strong>Research submissions:</strong> records sent to the project. Removing a browser or synced copy does
            not erase these submissions.
          </li>
        </ul>
        <p>
          Each removal button says which copy it affects. See the confirmation for linked records, access changes and any retained results.
        </p>
      </section>
      <details id="data-retention" className="data-retention">
        <summary>Retention &amp; deletion records</summary>
        <section>
          <h3>Retention and Deletion Records</h3>
          <p>
            All valid comparisons, including repeated answers, are kept long term for rankings, validation and research.
            Age, inactivity or a new calendar year does not automatically erase them. We review the need for retention
            annually. You can delete individual submissions or all linked data without giving a reason. Deleting a
            submission does not withdraw your participation agreement or create an access penalty.
          </p>
          <p>
            After deletion, admins retain only daily UTC totals of deleted records by category. These totals contain no
            account, browser or submission identifiers, vote choices, file contents, reasons or exact timestamps. They
            count records, not people. Current rankings recalculate after deletion; any existing saved statistical
            releases remain separate. Protected results from preplanned studies, including inconclusive results, can
            remain after source deletion. Their ledger stores public study/release information rather than participant
            identifiers and does not reset on deletion. Records erased before sealing are excluded. Uncertainty ranges
            cover privacy noise and rounding, not population sampling error. Private research summaries are recomputed
            from retained records and are not exempt from deletion merely because they are aggregates.
          </p>
        </section>
      </details>
      <section>
        <h3>Older Records and Deletion Requests</h3>
        <p>
          Records submitted before verified ownership was introduced may use browser IDs only. We cannot safely assign
          those records to whoever supplies an ID. Ask the admin for help, giving approximate dates and record IDs if
          available. Do not send passwords or access credentials.
        </p>
        <p>
          The data-management cookie lets this browser manage linked data for up to a year after ordinary listening
          access expires. If you lose that cookie or used another sign-in, contact the admin. Deleting all linked data
          also removes your {invites ? "tester invitation" : "browser access"} and signs this browser out.
        </p>
        <p>
          Deletion affects the active site database and this browser. Previously downloaded files, screenshots and
          copies on other devices are not remotely erased. Infrastructure backups must follow the site’s retention and
          recovery policy; this screen does not promise immediate backup deletion.
        </p>
        {invites && <a href="/access">Sign in with an invitation</a>}
      </section>
      <p className="data-links"><a href="/privacy">Privacy Notice</a></p>
    </div>
    {pending
      && <section
        className="data-confirm"
        role="region"
        aria-label="Confirm permanent deletion"
        onKeyDown={event=>{if(event.key==="Escape"&&!busy){event.preventDefault();choose(null);deletionTrigger.current?.focus();}}}
      >
        <h3>{pending==="all"?"Delete All Linked Data?":pending==="browser"?"Clear This Browser?":"Delete This Submission?"}</h3>
        <p>
          This cannot be undone. {pending === "all" && data?.sharedAdmin
            && <strong>This affects all submissions made using the shared admin sign-in. </strong>}
          {typeof pending === "object"
            ? pending.title
            : pending === "all"
              ? "All linked server submissions, contributed measurement files, music votes, admin notes, privacy settings and data sessions will be erased. This browser’s saved measurements, targets, EQ presets and results will also be cleared."
              : "Saved measurements, targets, EQ presets, results and site settings in this browser will be cleared."}
        </p>
        {data?.protectedAccount&&pending!=="browser"
          &&<label>
            This account is protected. To explicitly include YinYangEQ, type INCLUDE YINYANGEQ ACCOUNT
            <input value={ownerConfirmation} onChange={event=>setOwnerConfirmation(event.target.value)} autoComplete="off"/>
          </label>}
        <label>
          Type {required}
          <input autoFocus value={confirmation} disabled={busy} onChange={e=>setConfirmation(e.target.value)} autoComplete="off" />
        </label>
        <button className="data-danger" type="button" disabled={busy||confirmation!==required||!!data?.protectedAccount&&pending!=="browser"&&ownerConfirmation!=="INCLUDE YINYANGEQ ACCOUNT"} onClick={()=>void erase()}>{busy?"Deleting…":"Permanently delete"}</button>
        <button type="button" disabled={busy} onClick={()=>{choose(null); deletionTrigger.current?.focus();}}>Cancel</button>
      </section>}
  </main>;
}
