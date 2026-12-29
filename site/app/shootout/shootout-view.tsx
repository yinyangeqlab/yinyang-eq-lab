"use client";
/* eslint-disable react-hooks/immutability -- The view clears refs that the session hook owns, exactly as the page did when they were its own. */
import { LOUDNESS_TARGETS, loudnessTargetText } from "@/lib/personal-playback";
import { ShootoutBallot, ShootoutVote } from "@/components/shootout-ballot";
import { graphColor } from "@/lib/graph-theme";
import EqRunExports from "@/components/deferred-eq-run-exports";
import SoundGuide from "@/components/sound-guide";
import { ListenerName } from "@/components/listener-name";
import ResearchHeader from "@/components/research-header";
import "./target-visibility.css";
import "@/components/alpha-audio-workbench.css";

import { isCatalogAutoEqTarget, sharedAutoEqTarget } from "@/lib/autoeq-target-sources";

import AutoEqCurveStatus from "@/components/autoeq-curve-status";

import { searchRows } from "@/lib/search";

import Curve from "@/components/target-curve";
import { BlindListeningMode, MatchedPassageFooter, MatchedPassageStrip } from "@/components/matched-passage-control";
import SetupAutoHideNote from "@/components/setup-auto-hide-note";
import BeforeYouListen from "@/components/before-you-listen";
import TournamentModeTabs from "@/components/tournament-mode-tabs";
import ResearchMusicSource from "@/components/research-music-source";
import { Check, Shuffle } from "lucide-react";
import { isPersonalAreaSection, PERSONAL_AREA_TABS } from "@/lib/personal-area";
import { OwnerUtilityLink } from "@/components/aura-nav-link";
import SiteUtilityLinks from "@/components/site-utility-links";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import SongSuggestions from "@/components/song-suggestions";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { curveSideNote } from "@/lib/curves";
import { fileText } from "@/lib/file-text";
import { navigateFresh } from "@/lib/browser-navigation";
import { revealCurrent } from "@/lib/reveal-current";
import "@/components/kit/kit.css";

import RankingChangeExplanation from "@/components/ranking-change-explanation";
import EqPresetRankings from "@/components/eq-preset-rankings";
import { rankingDeviceFilters } from "@/lib/eq-rankings";
import MusicPanel from "@/components/music-panel";
import PlaybackEdgeToggle from "@/components/playback-edge-toggle";
import FeedbackPanel from "@/components/feedback-panel";

import { screenTargetName } from "@/lib/target-name-policy";

import SavedEqCollection from "@/components/saved-eq-collection";
import MeasurementManager from "@/components/measurement-manager";
import TargetLineagePicker from "@/components/target-lineage-picker";
import HeadphonePicker from "@/components/headphone-picker";

import DataChoicesEditor from "@/components/data-choices-editor";

import { TargetCurveDownloads } from "@/components/target-curve-downloads";
import ResultsProfile from "@/components/results-profile";

import "./rankings.css";

import { rankingGroups, type RankingGroupFields } from "@/lib/ranking-groups";
import { scrollMotion } from "@/lib/reduced-motion";
import MusicRankings from "@/components/music-rankings";
import { useBlindOpenSession, type Ranked, type RankingsView, type Tab, type Target } from "@/components/use-blind-open-session";

function TargetSharingPermission({ id }: { id: string }) {
  return <p className="target-share-permission" id={id}>
    Submit only a curve you have permission to share. By submitting, you let YinYang EQ review it and, if approved,
    make the curve and its credit available for shared comparisons and rankings.{" "}
    <Link href="/terms#sharing" target="_blank" rel="noopener" prefetch={false}>
      Terms of Use<span className="sr-only"> (opens in a new tab)</span>
    </Link>
  </p>;
}

/** Runs as the button leaves the page, while it still has the focus: the heading of its section takes over. */
const focusHeadingAfter = (button: HTMLButtonElement) => () => {
  if (document.activeElement === button) button.closest("section")?.querySelector("h2")?.focus();
};
/** What stands where the ranking belongs while it loads or after it failed. Try again keeps its place, and the focus, while it works. */
function ResearchProblem({ loading, error, onRetry }: { loading: boolean; error: string; onRetry: () => Promise<void> }) {
  const [retrying, setRetrying] = useState(false);
  async function retry() {
    setRetrying(true);
    await onRetry();
    setRetrying(false);
  }
  return <>
    {loading ? <span role="status">Loading research results…</span> : <span role="alert">{error}</span>}
    {(error || retrying) && <button ref={focusHeadingAfter} type="button" aria-disabled={loading || undefined} onClick={() => { if (!loading) void retry(); }}>Try again</button>}
  </>;
}
function TargetSearchField({ label, targets, selectedId, listId, onSelect }: {
  label: string;
  targets: Target[];
  selectedId: string;
  listId: string;
  onSelect: (id: string) => void
}) {
  const selected = targets.find(target => target.id === selectedId);
  const [query, setQuery] = useState(selected?.name ?? "");
  const [open, setOpen] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Reconcile browser restoration, selected setup and comparison validity; these guarded updates settle after the transition.
  useEffect(() => { if (selected) setQuery(selected.name); else if (!selectedId) setQuery(""); }, [selected, selectedId]);
  const filtered = searchRows(targets, query, target => [target.name, target.creator]);
  function choose(target: Target) { setQuery(target.name); onSelect(target.id); setOpen(false); }
  return <div className="target-search-field"><label htmlFor={`${listId}-input`}>{label}</label><div className="target-search">
    <input
      id={`${listId}-input`}
      className="target-search-input"
      type="search"
      aria-label={`Search ${label}`}
      aria-controls={listId}
      autoComplete="off"
      value={query}
      onFocus={event => { event.currentTarget.select(); setOpen(true); }}
      onBlur={event => { if (!event.currentTarget.parentElement?.contains(event.relatedTarget as Node)) setOpen(false); }}
      onChange={event => { setQuery(event.target.value); onSelect("__searching__"); setOpen(true); }}
      onKeyDown={event => {
      if (event.key === "Escape") { setQuery(selected?.name ?? ""); onSelect(selected?.id ?? ""); setOpen(false); }
      if (event.key === "Enter" && open && filtered.length) { event.preventDefault(); choose(filtered[0]); }
    }} />
    <div
      id={listId}
      className="target-search-results"
      role="region"
      aria-label={`${label} search results`}
      hidden={!open}
      onKeyDown={event => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.currentTarget.parentElement?.querySelector<HTMLInputElement>("input")?.focus();
          setQuery(selected?.name ?? "");
          onSelect(selected?.id ?? "");
          setOpen(false);
        }
      }}
    >
      {filtered.length
        ? filtered.map(target => <button type="button" aria-pressed={target.id === selectedId} className="target-search-result" key={target.id} onMouseDown={event => event.preventDefault()} onClick={() => choose(target)}><span>{target.name}{target.status === "approved" ? "" : " · private"}</span><small>{target.creator}</small></button>)
        : <p>No matching targets.</p>}
    </div>
  </div>{selected && <TargetCurveDownloads key={selected.id} target={selected}/>}</div>;
}

function QuerySection({onChange, onRankingsViewChange}: {
  onChange: (value: Tab) => void;
  onRankingsViewChange: (value: RankingsView) => void;
}) {
  const params = useSearchParams();
  const tab = params.get("tab");
  const view = params.get("view");
  useEffect(
    ()=>{if(tab && ["shootout","rankings","music","upload","measurements","profile","eqs"].includes(tab))onChange(tab as Tab);},
    [tab,onChange]
  );
  useEffect(() => {
    if (tab !== "rankings") return;
    function syncRankingsView() {
      // The Peak & Dip Finder's challenge is no longer a leaderboard view. Old links to it open Targets.
      onRankingsViewChange(view === "presets" || view === "music" ? view : "targets");
    }
    syncRankingsView();
    window.addEventListener("hashchange", syncRankingsView);
    return () => window.removeEventListener("hashchange", syncRankingsView);
  }, [tab, view, onRankingsViewChange]);
  return null;
}

function RemovalControls({ row, requests, busy, onRequest, onCancel }: {
  row: Target;
  requests: { id: string; targetId: string; status: "pending" | "done" | "declined" }[];
  busy: boolean;
  onRequest: (row: Target) => void;
  onCancel: (id: string) => void
}) {
  const open = requests.find(request => request.targetId === row.submissionId && request.status === "pending");
  const declined = !open && requests.some(request => request.targetId === row.submissionId && request.status === "declined");
  return open
    ? <>
      <small className="footnote">Approved and public · removal requested, waiting for the owner.</small>
      <button type="button" disabled={busy} onClick={() => onCancel(open.id)}>Cancel request</button>
    </>
    : <>
      <small className="footnote">Approved and public.{declined ? " Your last removal request was declined." : ""}</small>
      <button type="button" disabled={busy} onClick={() => onRequest(row)}>Request removal</button>
    </>;
}

/** The tab and leaderboard view the address asks for, so the first render (and the server's HTML) shows the right page. */
export type InitialSection = { tab: Tab; rankingsView: RankingsView };

type GroupedRanked = Ranked & RankingGroupFields;

export default function Home({ initial }: { initial?: InitialSection }) {
  const {
    canTest,
    acknowledgeSoundCheck,
    addMeasurement,
    allTargets,
    applyNotice,
    applyOpenPair,
    browseMeasurements,
    browseRequest,
    busy,
    cancelRemoval,
    changePassageRequirement,
    changeSection,
    changeTestMode,
    checkRate,
    checkSd,
    chooseHeadphoneType,
    chooseMeasurement,
    clearMeasurement,
    closeTargetEditor,
    closeVoteData,
    companionOnly,
    continueButton,
    creator,
    csv,
    curveKind,
    deleteMeasurement,
    describeOpen,
    description,
    dontShowSoundPrompt,
    draftPending,
    edgeExpanded,
    exportTargetId,
    feedbackNonce,
    fileName,
    finishBlindTest,
    flashApplyNotice,
    handleHeard,
    headphoneType,
    heard,
    importCatalogMeasurement,
    lastActivity,
    lastResearchSource,
    levelMatchPassage,
    listenSide,
    listenToPassage,
    listenToSide,
    localTargets,
    loudnessTarget,
    measurementEditId,
    measurementEditorOpened,
    measurementId,
    measurements,
    message,
    modePreview,
    musicPanelRef,
    musicPlaying,
    musicSourceReady,
    musicWasPlayed,
    name,
    nextPair,
    onComparisonShortcut,
    onMusicPlayback,
    openFeedbackId,
    openTargetEditor,
    openTargets,
    pair,
    parentTargetId,
    passageQualified,
    passageRequired,
    pendingSoundAction,
    pickA,
    pickB,
    playbackTargets,
    poolCountDetail,
    previewMode,
    randomizeAndCompare,
    randomizeDraftBoth,
    rankMode,
    rankProtocol,
    rankQuery,
    rankType,
    rankingsView,
    referenceSystem,
    refresh,
    removalRequests,
    removeBrowserTrial,
    removePrivateTarget,
    removedLocalTarget,
    requestRemoval,
    requireMeasurement,
    research,
    researchComparisonId,
    researchError,
    researchLoading,
    researchSharing,
    revealed,
    reviewVoteData,
    selectedChoice,
    selectedMeasurement,
    sessionExpired,
    sessionFinished,
    sessionNow,
    sessionSummary,
    sessionTrials,
    setAutomaticMatchVisibility,
    setCompanionOnly,
    setCreator,
    setCsv,
    setCurveKind,
    setDescribeOpen,
    setDescription,
    setDontShowSoundPrompt,
    setEdgeExpanded,
    setExportTargetId,
    setFileName,
    setListenSide,
    setLoudnessTarget,
    setMeasurementEditId,
    setMessage,
    setUploadProblem,
    uploadProblem,
    setMusicSourceReady,
    setName,
    setParentTargetId,
    setPickA,
    setPickB,
    setPreviewMode,
    setRankMode,
    setRankProtocol,
    setRankQuery,
    setRankType,
    setRankingsView,
    setReferenceSystem,
    setReviewVoteData,
    setSoundPrompt,
    setSubmissionKind,
    setTab,
    setTargetVisibility,
    setupCollapsed,
    sharedAdmin,
    showCurves,
    showSavedMeasurements,
    soundPrompt,
    sourceCurves,
    startNewBlindTest,
    startTestMode,
    submissionKind,
    submissionsEnabled,
    submitTarget,
    suggestions,
    switchSide,
    tab,
    targetAddButtonRef,
    targetEditorOpen,
    targetNameInputRef,
    targetVisibility,
    targets,
    testMode,
    testPool,
    toggleCurves,
    toggleSetup,
    trialId,
    trials,
    undoPrivateTargetRemoval,
    updateMeasurement,
    upload,
    visibleMode,
    vote,
    voteDataAccepted,
    voteHold,
    voteLocked,
    withdrawTarget
  } = useBlindOpenSession(initial);
  const targetFileNote = useMemo(() => csv ? curveSideNote(csv) : undefined, [csv]);
  const rankingsViews = useRef<HTMLElement>(null);
  useEffect(() => revealCurrent(rankingsViews.current), [rankingsView]);
  // Listening moved to /listen. This page keeps the saved-items and ranking tabs; going back to listening leaves it.
  const leftListening = useRef(false);
  useEffect(
    () => {
      if (tab !== "shootout") leftListening.current = true; else if (leftListening.current) navigateFresh(`/listen?mode=${testMode}`);
    },
    [tab, testMode]
  );
  const [curveSearch, setCurveSearch] = useState("");
  const visibleTargets = localTargets.filter(t=>t.name.toLowerCase().includes(curveSearch.trim().toLowerCase()));
  const collectionSourceFilter = <div className="collection-source-filter" role="group" aria-label="Filter collection by source">
    <button type="button" aria-pressed={!companionOnly} onClick={()=>setCompanionOnly(false)}>All sources</button>
    <button type="button" aria-pressed={companionOnly} onClick={()=>setCompanionOnly(true)}>From companion</button>
  </div>;
  return <main className="shell alpha-listening" data-listening-section={tab}>
    <Suspense fallback={null}><QuerySection onChange={setTab} onRankingsViewChange={setRankingsView}/></Suspense>
    <div className="site-contents" inert={reviewVoteData || soundPrompt}>
      <header className="topbar compact-header">
        <a className="brand" href="/home" aria-label="YinYang EQ home">
          <span className="brand-icon" aria-hidden="true"/> <span className="brand-name">
            YinYang <span className="brand-light">EQ</span>
          </span>
        </a>
        <SiteUtilityLinks onReviewData={() => setReviewVoteData(true)}/>
        <OwnerUtilityLink />
      </header>
  <ListenerName/>
  <div className={`content ${tab === "shootout" ? "shootout-content" : tab === "rankings" ? "rankings-content" : ""}`}>
  <div className="shootout-view" data-mode={testMode} hidden={tab !== "shootout"}>
    {sharedAdmin
      &&<p className="admin-test-notice" role="status">
        Private Test Mode · choices, descriptions and uploads are private tests. Public rankings never include them. <a href="/test-history">Review
        or clear local tests</a>
      </p>}
    {tab === "shootout" && message && <div className="comparison-outcome" role="status">{message}</div>}
    {tab === "shootout" && <AutoEqCurveStatus {...sourceCurves}/>}
    <section className={`shootout-setup ${setupCollapsed ? "is-collapsed" : ""}`}>
      <div className="shootout-setup-control">
        <button type="button" className="shootout-setup-toggle" aria-expanded={!setupCollapsed} aria-controls="shootout-setup-panel" title={setupCollapsed ? "Show comparison choices, headphones and loudness controls." : "Hide comparison choices, headphones and loudness controls. Click again to show them."} aria-describedby="setup-auto-hide-note" onClick={toggleSetup}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 14 6-6 6 6" /></svg><span>{setupCollapsed ? "Show test options" : "Hide test options"}</span></button>
        <button type="button" className="listening-reminder-link" onClick={()=>{musicPanelRef.current?.stop();pendingSoundAction.current=null;setDontShowSoundPrompt(false);setSoundPrompt(true);}}>Before You Listen</button>
        <SetupAutoHideNote/>
      </div>
      {setupCollapsed
        && <div className="alpha-setup-summary" aria-label="Current comparison setup">
          <strong>{selectedMeasurement?.name || "Choose your headphones"}</strong>
          {selectedMeasurement && <span>{selectedMeasurement.type === "ie" ? "In-Ear" : "Over-Ear"}</span>}
          <span>
            {testMode === "open"
              ? loudnessTarget === "off" ? "Normalization off" : loudnessTargetText(loudnessTarget)
              : levelMatchPassage ? "Per-side level match" : `${loudnessTargetText("max")} · locked`}
          </span>
        </div>}
      <div id="shootout-setup-panel" className="shootout-setup-panel" aria-hidden={setupCollapsed} inert={setupCollapsed}>
        <div className="shootout-setup-content">
          <div className="heading-row shootout-heading-row">
            <div>
              <h1>Which Do You Prefer?</h1>
              {!sharedAdmin && !submissionsEnabled
                && <p role="status">
                  Agreement to comparison-data collection is required. <button type="button" onClick={()=>setReviewVoteData(true)}>Change data settings</button>
                </p>}
              <p className="alpha-setup-intro">
                {sharedAdmin
                  ? "Private Test Mode: comparisons stay private in this browser and never affect research or public rankings."
                  : testMode === "open"
                    ? "Compare named targets. Eligible choices enter private owner research."
                    : !passageRequired
                      ? "Rapid Shootout has no playback minimum. Eligible choices using approved targets count toward the Free Listening ranking."
                      : testMode === "bring"
                        ? "Ranked Blind Shootout with your own stereo song. Listen to the same level-matched passage on both sides before choosing."
                        : "Ranked Blind Shootout uses a track from the Listening Pool. Listen to the same level-matched passage on both sides before choosing."}
              </p>
            </div>
            <div className="shootout-status-slot"></div>
            <div className="shootout-heading-aside">
              <span className="count-pill pool-count">
                <span className="pool-count-main">{testPool.length} TARGETS IN THE POOL</span>
                <span className="pool-count-detail">{poolCountDetail}</span>
              </span>
              <section
                className={`loudness-control ${testMode === "open" ? "adjustable" : "locked"}`}
                aria-label="Track loudness"
                title={levelMatchPassage
                  ? "Each side is level-matched after EQ, then both play as loud as the passage allows."
                  : testMode === "open"
                    ? "Choose the track loudness target. Matching source loudness helps comparisons; turning it off can produce large level differences."
                    : "Blind tests play every track as loud as it can after EQ, with A and B at the same setting."}
              >
                <strong>Loudness</strong>
                {levelMatchPassage
                  ? <><b>Per-side match</b><span>Measured on the selected passage after EQ.</span></>
                  : testMode === "open"
                    ? <>
                      <div className="loudness-select-wrap">
                        <span className="loudness-selected-label">{loudnessTargetText(loudnessTarget)}</span>
                        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                          <path d="m3 6 5 5 5-5"/>
                        </svg>
                        <select
                          value={loudnessTarget}
                          onChange={e=>setLoudnessTarget(e.target.value as typeof loudnessTarget)}
                          aria-label="Track loudness target"
                        >
                          {LOUDNESS_TARGETS.map(target => <option key={target} value={target}>{loudnessTargetText(target)}</option>)}
                        </select>
                      </div>
                      <span>
                        {loudnessTarget === "off"
                          ? "Normalization is off."
                          : loudnessTarget === "max"
                            ? "Every track plays as loud as it can after EQ."
                            : `Tracks matched to ${loudnessTarget} LUFS.`}
                      </span>
                      {loudnessTarget === "off"
                        && <span className="loudness-warning" role="alert">Warning: track levels may be very different or loud.</span>}
                    </>
                    : <>
                      <div className="loudness-locked-value">
                        <b>{loudnessTargetText("max")}</b>
                        <span className="loudness-lock-status">
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <rect x="5" y="10" width="14" height="11" rx="2"/>
                            <path d="M8 10V7a4 4 0 0 1 8 0v3"/>
                          </svg>
                          <small>Locked</small>
                        </span>
                      </div>
                      <span>Blind tests play every track as loud as it can after EQ.</span>
                    </>}
              </section>
            </div>
          </div>
          <SoundGuide/>
          <TournamentModeTabs
            active={visibleMode==="open"?"open":"research"}
            onResearch={()=>changeTestMode(testMode==="open"?lastResearchSource:testMode)}
            onOpen={()=>changeTestMode("open")}
          />
          <HeadphonePicker
            browseRequest={browseRequest}
            rows={measurements}
            selectedId={measurementId}
            headphoneType={headphoneType}
            onType={chooseHeadphoneType}
            onSelect={chooseMeasurement}
            onClear={clearMeasurement}
            onImport={importCatalogMeasurement}
            onUpload={()=>{setMeasurementEditId(null);changeSection("measurements");}}
            onEdit={id=>{setMeasurementEditId(id);changeSection("measurements");window.scrollTo({top:0,behavior:scrollMotion()});}}
            onDelete={deleteMeasurement}
          />
          {testMode === "open" && !previewMode && selectedMeasurement
            && <div className="channel-match-choice">
              <label>
                Channel balance <select
                  aria-label="Open comparison channel balance"
                  value={selectedMeasurement.channelMatchMode === "custom" ? "custom" : "auto"}
                  onChange={e=>updateMeasurement({...selectedMeasurement,channelMatchMode:e.target.value as "auto"|"custom"})}
                >
                  <option value="auto">Auto Match</option>
                  <option value="custom" disabled={!selectedMeasurement.channelMatchPreset}>My PEQdB preset</option>
                </select>
              </label>
              {!selectedMeasurement.channelMatchPreset
                && <button type="button" onClick={()=>changeSection("measurements")}>Add your channel-match preset</button>}
            </div>}
        </div>
      </div>
    </section>
    {modePreview && previewMode
      ? <div className="empty compact mode-preview">
        <h2>{previewMode === "open" ? "Open Comparison" : `Blind tests · ${previewMode==="bring"?"Bring Your Own":"Listening Pool"}`}</h2>
        <p>
          Your current test stays in place while you look at this mode. Starting fresh resets its listening progress;
          completed results stay saved.
        </p>
        <div className="mode-preview-actions">
          <button type="button" className="primary" onClick={() => startTestMode(previewMode)}>Start {previewMode === "open" ? "open comparison" : "new blind test"}</button>
          <button type="button" onClick={() => setPreviewMode(null)}>Return to current test</button>
        </div>
      </div>
      : <>
        {testMode !== "open" && !sessionFinished
          && <BlindListeningMode required={passageRequired} onChange={changePassageRequirement} disabled={busy}/>}
        {testMode !== "open"
          && <div className="session-strip">
            <span>{sessionTrials.length} completed {sessionTrials.length===1?"trial":"trials"} · minimum 2 to see results</span>
            {sessionTrials.length>=2 && !sessionFinished
              && <button type="button" onClick={finishBlindTest} disabled={busy}>Finish &amp; see results</button>}
            {!sessionExpired && !sessionFinished && pair && sessionNow-lastActivity>=480000
              && <strong role="status">Idle test expires in {Math.max(1,Math.ceil((600000-(sessionNow-lastActivity))/60000))} min</strong>}
          </div>}
        {testMode === "open" && !sessionExpired && !sessionFinished && testPool.length >= 2
          && <div className={`pair-picker ${draftPending ? "has-pending" : ""}`}>
            <div className="alpha-target-fields" role="group" aria-label="Choose comparison targets">
              <TargetSearchField
                label="Target A"
                targets={openTargets}
                selectedId={pickA || pair?.[0] || ""}
                listId="target-a-options"
                onSelect={setPickA}
              />
              <TargetSearchField
                label="Target B"
                targets={openTargets}
                selectedId={pickB || pair?.[1] || ""}
                listId="target-b-options"
                onSelect={setPickB}
              />
            </div>
            <div className="alpha-target-actions" role="group" aria-label="Apply or randomize targets">
              <button type="button" className="compare-button alpha-primary-action" onClick={()=>{if(!requireMeasurement())return;const a=pickA||pair?.[0],b=pickB||pair?.[1];if(!a||!b||a===b||!openTargets.some(t=>t.id===a)||!openTargets.some(t=>t.id===b)){setMessage("Choose two different targets for this headphone type.");return;}applyOpenPair([a,b]);flashApplyNotice("selected");}}><span className="action-icon" aria-hidden="true"><Check size={17} strokeWidth={2.4}/></span><span>Apply targets</span>{applyNotice?.kind === "selected" && <span key={applyNotice.id} className="apply-toast" role="status">Applied selected targets</span>}</button>
              <button type="button" className="randomize-button" onClick={randomizeDraftBoth} title="Shuffle the target selections without changing playback. Choose Apply targets when ready."><span className="action-icon" aria-hidden="true"><Shuffle size={17} strokeWidth={2.2}/></span><span>Shuffle targets</span>{draftPending && <span className="pending-indicator">Not applied yet</span>}</button>
              <button type="button" className="compare-random-button" onClick={randomizeAndCompare} title="Choose and apply two random targets then press Play after the new EQ is ready.">Shuffle &amp; apply{applyNotice?.kind === "random" && <span key={applyNotice.id} className="apply-toast" role="status">Applied random targets</span>}</button>
            </div>
          </div>}
        {!sessionExpired && !sessionFinished && pair
          && <FeedbackPanel
            freeListening={!passageRequired}
            researchComparisonId={researchComparisonId}
            adminTestOnly={sharedAdmin}
            submissionsEnabled={sharedAdmin||submissionsEnabled}
            key={`${testMode}:${trialId ?? pair.join(":")}:${feedbackNonce}`}
            open={describeOpen}
            pair={pair}
            trialId={trialId}
            testMode={testMode}
            headphoneType={headphoneType}
            approved={pair.every(id=>targets.some(target=>target.id===id))}
            music={musicPanelRef}
            getComparisonId={openFeedbackId}
          />}
        {testMode!=="open" && sessionExpired
          ? <div className="empty compact">
            <h2>Blind Test Paused</h2>
            <p>10 minutes passed without activity. Start a new test to continue.</p>
            <button className="primary" onClick={startNewBlindTest}>Start new blind test</button>
          </div>
          : testMode!=="open" && sessionFinished
            ? <div className="session-results">
              <h2>Your Blind Test Results</h2>
              <p>
                {sessionTrials.length} completed trials · {sessionSummary.length} targets tested · same-filter accuracy {checkRate===null?"—":`${Math.round(checkRate*100)}%`} {checkSd===null?"":`(SD ${checkSd.toFixed(3)})`}
              </p>
              <div className="session-result-list">
                {sessionSummary.map(row=><div key={row.id}>
                  <strong>{row.name}</strong>
                  <span>{row.wins} preferred / {row.n} heard · {row.ties} ties · SD {row.sd===null?"—":row.sd.toFixed(3)}</span>
                </div>)}
              </div>
              <p className="footnote">
                SD is the sample standard deviation of preference scores: 1 preferred, 0 not preferred, 0.5 tie. It
                describes the spread of these answers, not ranking certainty or listener skill. Consistent ties can have
                zero spread.
              </p>
              <button className="primary" onClick={startNewBlindTest}>Start new blind test</button>
            </div>
            : !selectedMeasurement
              ? <div className="empty compact">
                <h2>Select Your Headphones First</h2>
                <p>
                  Search for your headphone brand and model above. If a matching measurement is available, you do not
                  need to measure them yourself.
                </p>
                <div className="empty-measurement-actions">
                  <button className="primary" onClick={browseMeasurements}>Find my headphone model</button>
                  <button type="button" className="saved-measurements-link" onClick={showSavedMeasurements}>View saved measurements</button>
                </div>
              </div>
              : testPool.length < 2
                ? <div className="empty">
                  <span>◌</span>
                  <h2>The Tournament Needs Two Targets</h2>
                  <p>Upload a frequency response CSV to help start the community pool.</p>
                  <button className="primary" onClick={() => setTab("upload")}>Upload a target</button>
                </div>
                : <>
                  <div className="cards">
                    {pair?.map((id, i) => {
                      const target = playbackTargets.find(t => t.id === id);
                      return target && sourceCurves.ready
                        && <div
                          className="card listen-card"
                          key={`${id}-${i}`}
                          role="button"
                          tabIndex={0}
                          aria-label={`Play Sample ${i ? "B" : "A"}`}
                          onClick={()=>void listenToSide(i as 0 | 1)}
                          onKeyDown={e=>{
                            if(e.target===e.currentTarget&&(e.key==="Enter"||e.key===" ")){e.preventDefault();void listenToSide(i as 0 | 1);}
                          }}
                        >
                          <div className="chart">
                            <div
                              className={`curve-frame listen-surface ${testMode !== "open" && !revealed ? "blind-masked" : showCurves ? "" : "spoiled"}`}
                            >
                              {(testMode === "open" || revealed)
                                && <>
                                  <Curve
                                    points={target.points}
                                    color={`var(--yy-mono-ink, ${i ? graphColor("#48b8ff", "#145f9d") : graphColor("#ff526f", "#a42f4c")})`}
                                  />
                                </>}
                              <canvas
                                className="waveform"
                                data-waveform={i}
                                width={560}
                                height={210}
                                role="img"
                                aria-label={`Live layered spectrum for Sample ${i ? "B" : "A"}`}
                              />
                              <span className="curve-hover-choice" aria-hidden="true">Play {i ? "B" : "A"}</span>
                              {(testMode === "open" || revealed)
                                && <button type="button" className="spoiler-toggle" onClick={e=>{e.stopPropagation();toggleCurves();}}>{showCurves ? "Hide curves" : "Show curves"}</button>}
                            </div>
                            <div
                              className="level-meter"
                              data-meter={i}
                              role="meter"
                              aria-label={`Clipping safety meter for Sample ${i ? "B" : "A"}`}
                              aria-valuemin={-60}
                              aria-valuemax={0}
                              aria-valuenow={-60}
                              aria-valuetext="Idle"
                            >
                              <span className="meter-clip" data-clip>CLIP!</span>
                              <div className="level-track"><i data-level-fill /></div>
                            </div>
                            <div className="chart-labels"><span>20 Hz</span><span>200 Hz</span><span>2 kHz</span><span>20 kHz</span></div>
                          </div>
                          <div className="card-bottom">
                            <div>
                              <strong>{testMode === "open" || revealed ? target.name : `Target ${i ? "B" : "A"}`}</strong>
                              <small>
                                {testMode === "open" || revealed
                                  ? `by ${target.creator}${target.measurement?.type === "ie" ? " · In-Ear" : target.measurement?.type === "oe" ? " · Over-Ear" : ""}`
                                  : "Identity hidden until you vote"}
                              </small>
                            </div>
                          </div>
                        </div>;
                    })}
                  </div>
                </>}
      </>}
  </div>
    <div
      className={`music-panel-host ${tab === "shootout" && !modePreview ? "" : `persistent ${edgeExpanded ? "edge-expanded" : "edge-collapsed"}`}`}
      data-playing={musicPlaying}
      hidden={(tab !== "shootout" || modePreview) && !(musicSourceReady && musicWasPlayed)}
    >
      <PlaybackEdgeToggle expanded={edgeExpanded} playing={musicPlaying} onToggle={() => setEdgeExpanded(value => !value)}/>
      <MusicPanel
        levelMatchPassage={levelMatchPassage}
        compareControls={tab === "shootout" && !(modePreview && previewMode)
          && !(testMode !== "open" && (sessionExpired || sessionFinished))
          && !!selectedMeasurement
          && testPool.length >= 2
          && pair
          && <div className="shootout-view shootout-compare" data-mode={testMode}>
            {pair
              &&(revealed
                ?<MatchedPassageFooter heard={heard} required={passageRequired} qualified={passageQualified} showMeters={false}>
                  <button type="button" className="strip-switch" data-next={listenSide === 0 ? "b" : "a"} onClick={()=>void switchSide()} disabled={busy}>Switch {listenSide === 0 ? "B" : "A"}</button>
                </MatchedPassageFooter>
                :<MatchedPassageStrip
                  voteHold={voteHold}
                  heard={heard}
                  required={passageRequired}
                  qualified={passageQualified}
                  onRequiredChange={changePassageRequirement}
                  disabled={busy}
                  showRequirement={testMode==="open"}
                  hostId="ranked-passage-actions"
                  switchControl={<button type="button" className="strip-switch" data-next={listenSide === 0 ? "b" : "a"} onClick={()=>void switchSide()} disabled={busy}>Switch {listenSide === 0 ? "B" : "A"}</button>}
                />)}
          </div>}
        choiceControls={tab === "shootout" && !(modePreview && previewMode) && !(testMode !== "open" && (sessionExpired || sessionFinished))
          && !!selectedMeasurement
          && testPool.length >= 2
          && pair
          && <div className="shootout-view shootout-vote-actions" data-mode={testMode}>
            <ShootoutBallot aria-describedby={voteLocked && !revealed ? "ranked-passage-actions-status" : undefined}>
          <ShootoutVote
            choice="a"
            locked={voteLocked && !revealed}
            disabled={busy || revealed}
            selected={revealed && selectedChoice === 0}
            onClick={() => void vote(0)}
          />
          <ShootoutVote
            choice="tie"
            locked={voteLocked && !revealed}
            disabled={busy || revealed}
            selected={revealed && selectedChoice === 2}
            title={testMode === "open"
              ? "Choose this when you cannot decide. Open comparisons never affect public rankings."
              : "Choose this when you cannot decide. Ties count as half-preferences in exploratory rankings; comparisons with identical EQ help check listening consistency and do not affect target rankings."}
            onClick={() => void vote(2)}
          />
          <ShootoutVote
            choice="b"
            locked={voteLocked && !revealed}
            disabled={busy || revealed}
            selected={revealed && selectedChoice === 1}
            onClick={() => void vote(1)}
          />
        </ShootoutBallot>
        {revealed
          && <div className="shootout-controls">
            <button type="button" className="continue-button" ref={continueButton} disabled={busy} aria-busy={busy} onClick={nextPair}><span>{busy ? "Saving…" : "Continue test"}</span><span className="continue-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M4 12h15m-6-6 6 6-6 6" /></svg></span></button>
          </div>}
        </div>}
          comparisonNotes={tab === "shootout" && !(modePreview && previewMode)
            && !(testMode !== "open" && (sessionExpired || sessionFinished))
            && !!selectedMeasurement
            && testPool.length >= 2
            && pair
            && <>
              <p className="comparison-destination">
                {sharedAdmin
                  ? "Private test: choices stay in this browser."
                  : testMode === "open"
                    ? pair.some(id=>allTargets.find(target=>target.id===id)?.status!=="approved")
                      ? "Private-target choices stay in this browser; they are not sent for research or public rankings."
                      : "Open choices are saved for private owner research and never affect public rankings."
                    : !passageRequired
                      ? "Eligible choices count toward Free Listening. Research collection follows your data choices."
                      : "Eligible blind test choices contribute to exploratory rankings. Research collection follows your data choices."}
              </p>
              <details className="comparison-notes">
                <summary>Choice notes &amp; description</summary>
                {!revealed
                  && <p className="tie-help">
                    {sharedAdmin
                      ? "Choose freely for testing. All test-account answers stay local, including matched passages and ties."
                      : !passageRequired
                        ? "Can’t decide? Choose Unsure / Tie. Consented free-listening choices and descriptions enter research with their actual timing."
                        : testMode === "open"
                          ? "Can’t decide? Choose Unsure / Tie. Results using site-approved targets are saved for admin-only research and do not affect public rankings. If either target is not approved for shared tests, the result stays in this browser and is not sent to the site for research."
                          : "Can’t decide? Choose Unsure / Tie. A tie counts as half a preference for each target in exploratory rankings. When A and B use identical EQ, your answer helps check listening consistency. These checks do not affect target rankings."}
                  </p>}
                <div className="vote-secondary-actions">
                  <button type="button" className="describe-toggle-inline" aria-expanded={describeOpen} onClick={()=>setDescribeOpen(value=>!value)}>Describe (optional) <span aria-hidden="true">{describeOpen ? "−" : "+"}</span></button>
                </div>
              </details>
            </>}
          sourceControls={visibleMode==="open"
            ?null
            :<ResearchMusicSource
              source={visibleMode==="bring"?"bring":"blind"}
              activeSource={testMode==="open"?null:testMode}
              disabled={busy || !sharedAdmin && !submissionsEnabled}
              onChange={changeTestMode}
              onStart={()=>startTestMode(visibleMode==="bring"?"bring":"blind")}
              onCancel={()=>setPreviewMode(null)}
            />}
          ref={musicPanelRef}
          passageControlsHostId={tab === "shootout" && !modePreview && pair && !revealed && !sessionExpired && !sessionFinished
            ? "ranked-passage-actions"
            : undefined}
          pair={sourceCurves.ready ? pair : null}
          testMode={testMode}
          loudnessTarget={testMode === "open" ? loudnessTarget : "max"}
          targets={playbackTargets}
          suggestions={suggestions}
          measurement={selectedMeasurement}
          consent={researchSharing}
          onDataSettings={()=>setReviewVoteData(true)}
          onPassagePlay={()=>void listenToPassage()}
          comparisonComplete={revealed}
          onSideChange={setListenSide}
          onHeard={handleHeard}
          onPlaybackChange={onMusicPlayback}
          onSourceReadyChange={setMusicSourceReady}
          onListenShortcut={onComparisonShortcut}
        />
        </div>
  {tab === "shootout" && testMode !== "open" && revealed && sourceCurves.ready && playbackTargets.length > 0 &&
    <div className="revealed-target-downloads" role="group" aria-label="Revealed target downloads">
      {playbackTargets.map(target => <div key={target.id}><strong>{target.name}</strong><TargetCurveDownloads target={target}/></div>)}
    </div>}
  {tab === "shootout" && revealed && pair && selectedMeasurement
    && <section className="post-shootout-eq">
      <label>
        Make EQ settings for
        <select value={pair.includes(exportTargetId)?exportTargetId:pair[0]} onChange={event=>setExportTargetId(event.target.value)}>
          {pair.map((id,index)=><option key={`${id}-${index}`} value={id}>{allTargets.find(t=>t.id===id)?.name || "Target"}</option>)}
        </select>
      </label>
      {(()=>{
        const chosen=playbackTargets.find(t=>t.id===(pair.includes(exportTargetId)?exportTargetId:pair[0]));
        return chosen?.points.length
          ?<EqRunExports onCompare={()=>musicPanelRef.current?.stop()} measurement={selectedMeasurement} target={chosen}/>
          :null;
      })()}
    </section>}
  {tab === "rankings" && <>
    <ResearchHeader section="rankings"/>
    <nav className="yy-segmented rankings-views" aria-label="Leaderboard views" ref={rankingsViews}>
      <Link href="/shootout?tab=rankings&view=targets" scroll={false} aria-current={rankingsView === "targets" ? "page" : undefined}>Targets</Link>
      <Link href="/shootout?tab=rankings&view=presets" scroll={false} aria-current={rankingsView === "presets" ? "page" : undefined}>EQ presets</Link>
      <Link href="/shootout?tab=rankings&view=music" scroll={false} aria-current={rankingsView === "music" ? "page" : undefined}>Music</Link>
    </nav>
    {rankingsView !== "music" && <div className="ranking-device-filter">
      <span id="ranking-device-label">Device type</span>
      <div className="rank-tabs" role="group" aria-labelledby="ranking-device-label">
        {rankingDeviceFilters.map(({value, label}) => <button key={value} type="button" className={rankType === value ? "active" : ""} aria-pressed={rankType === value} onClick={() => setRankType(value)}>{label}</button>)}
      </div>
    </div>}
    {rankingsView === "presets" && <div className="rankings-deck"><div className="rankings-columns rankings-single"><EqPresetRankings device={rankType}/></div></div>}
    {rankingsView === "music"
      && <div className="rankings-deck"><div className="rankings-columns rankings-single"><MusicRankings/></div></div>}
  </>}
  {tab === "rankings" && rankingsView === "targets" && (() => {
    const view = rankProtocol === "free" ? research?.freeListening
      : rankProtocol === "all" ? research?.allFitters ?? research
      : rankProtocol === "legacy" ? research?.allFitters?.protocols?.legacy ?? research?.protocols?.legacy
      : research?.protocols?.current;
    const rowsFor = (mode: typeof rankMode) => rankType === "all" ? view?.[mode].rows : view?.categories[mode][rankType];
    const rows = rowsFor(rankMode) ?? [];
    const ranked = new Set(rows.map(row => row.id));
    const matches = (row: { name: string; creator: string }) => [row.name, row.creator];
    const targetById = new Map(targets.map(target => [target.id, target]));
    // Places count only within a comparison group (targets linked by observed comparisons). A result without
    // group fields (an older or cached payload) shows no places rather than implying one overall order.
    const groups = rankingGroups(rows as GroupedRanked[]);
    const matched = rankQuery.trim() ? new Set(searchRows(rows, rankQuery, matches).map(row => row.id)) : null;
    const shown = rows.filter(row => !matched || matched.has(row.id));
    const shownGroups = groups?.map((group, index) => ({
      ...group,
      number: index + 1,
      visible: group.rows.filter(row => !matched || matched.has(row.id))
    }))
      .filter(group => group.visible.length)
      ?? [];
    const scopeNotes = {
      all: "Pooled: matched A/B passage and earlier tests together",
      current: "Matched A/B passage only, played with the site’s main EQ fits",
      legacy: "Earlier tests only",
      free: "Free Listening only"
    };
    const awaiting = searchRows(targets.filter(row => isCatalogAutoEqTarget(row.id) && !ranked.has(row.id)), rankQuery, matches);
    const rankingRow = (t: GroupedRanked, group: GroupedRanked[] | null) => {
      const place = group ? t.componentPlace! : null, shared = place !== null && group!.filter(row => row.componentPlace === place).length > 1;
      return <div className="ranking-row" key={t.id}>
        <div className="rank-name">
          {place === null
            ? <span className="rank-number rank-number-none" aria-label="No place">–</span>
            : <span className="rank-number" aria-label={shared ? `Shared place ${place}` : `Place ${place}`}>
              {shared ? "=" : ""}
              {String(place).padStart(2, "0")}
            </span>}
          <div>
            <strong>{t.name}</strong>
            <small>by {t.creator} {("submittedBy" in t && typeof t.submittedBy==="string") && " · via @"+t.submittedBy}</small>
            {targetById.get(t.id) && <TargetCurveDownloads target={targetById.get(t.id)!}/>}
          </div>
        </div>
        <span className="record">
          {t.wins} W / {t.losses} L / {t.ties} T
          <small className="ranking-provisional">
            {t.listeners} participant group
            {t.listeners === 1 ? "" : "s"} · {t.comparisons} comparison
            {t.comparisons===1?"":"s"}
          </small>
        </span>
        <strong className="rating">
          {Math.round(t.rating)}
          <small className="ranking-deviation" title="Model uncertainty (one standard deviation)">± {Math.round(t.sd)}</small>
          {t.listeners < 20 && <small className="ranking-provisional">Early result</small>}
        </strong>
      </div>;
    };
    const countComparisons = (entries: Ranked[] = []) => entries.reduce((n, row) => n + row.comparisons, 0) / 2;
    const comparisons = (count: number) => `${count} ${count === 1 ? "comparison" : "comparisons"}`;
      const voteCount = countComparisons(rows);
      const verifiedCount = countComparisons(rowsFor("verified"));
    const protocolNames = {
      all: "All blind tests",
      current: "Matched A/B passage",
      legacy: "Earlier tests",
      free: "Free Listening · Rapid Shootout"
    };
    const musicNames = {
      all: "all music",
      random: "Listening Pool",
      bring: "listeners’ own music",
      verified: "same file across listeners"
    };
    const customView = rankProtocol !== "all" || rankMode !== "all";
    const descriptions = {
      random: "Blind comparisons using recordings from the Listening Pool.",
      bring: "Blind comparisons using listeners’ own stereo music. Audio stays on their device; sharing song details is optional.",
      all: "Combined blind votes from both music sources. Accepted comparisons include repeats and ties. Each participant group has bounded total influence; checks are diagnostics.",
      verified: "Blind comparisons using the same file across at least two participant groups, identified by valid SHA-256 fingerprints. Song tags and chosen passages may differ."
    };
      return <>
    <div className="rankings-deck"><div className="rankings-columns rankings-single">
    <section className="target-rankings-panel" aria-labelledby="target-rankings-title">
    <div className="ranking-heading">
      <h2 id="target-rankings-title" className="research-section-title" tabIndex={-1}>Target Leaderboard</h2>
      <p className="ranking-lead">
        Listeners hear two targets without knowing which is which and pick the one they prefer. Targets picked more often score higher.
      </p>
    </div>
    <div className="ranking-cohort-context">
      {(research || researchLoading) && <span className="count-pill" aria-live="polite">{research ? comparisons(voteCount) : "Loading…"}</span>}
      <span className="ranking-current-view">{protocolNames[rankProtocol]} · {musicNames[rankMode]}</span>
      <span className="ranking-scope">{scopeNotes[rankProtocol]}</span>
    </div>
    <details className="ranking-target-options" open={customView || undefined}>
      <summary>More views</summary>
      <p>The default view uses every eligible blind test. The other views rank the targets from part of those tests, and Free Listening from its own.</p>
      <div className="ranking-filters" role="group" aria-label="Filter target results">
        <div className="ranking-filter-group ranking-protocol">
          <label htmlFor="ranking-protocol">Test version</label>
          <select id="ranking-protocol" value={rankProtocol} onChange={event => setRankProtocol(event.target.value as typeof rankProtocol)}>
            <option value="all">All blind tests</option>
            <option value="current">Matched A/B passage</option>
            <option value="legacy">Earlier tests</option>
            <option value="free">Free Listening · Rapid Shootout</option>
          </select>
        </div>
        <div className="ranking-filter-group ranking-music-filter">
          <span id="ranking-music-source">Music source</span>
          <div className="rank-tabs" role="group" aria-labelledby="ranking-music-source">
            <button type="button" className={rankMode === "all" ? "active" : ""} aria-pressed={rankMode === "all"} onClick={() => setRankMode("all")}>All music</button>
            <button type="button" className={rankMode === "random" ? "active" : ""} aria-pressed={rankMode === "random"} onClick={() => setRankMode("random")}>Listening Pool</button>
            <button type="button" className={rankMode === "bring" ? "active" : ""} aria-pressed={rankMode === "bring"} onClick={() => setRankMode("bring")}>Bring Your Own</button>
            <button type="button" className={rankMode === "verified" ? "active" : ""} aria-pressed={rankMode === "verified"} onClick={() => setRankMode("verified")}>
              Same file across listeners{research ? ` · ${comparisons(verifiedCount)}` : ""}
            </button>
          </div>
        </div>
      </div>
      {customView
        && <button type="button" className="ranking-reset" onClick={event => { event.currentTarget.closest("details")?.querySelector("summary")?.focus(); setRankProtocol("all"); setRankMode("all"); }}>Back to the default view</button>}
    </details>
    <label className="ranking-search">
      Search target rankings
      <input
        type="search"
        className="target-search-input"
        value={rankQuery}
        onChange={event => setRankQuery(event.currentTarget.value)}
        placeholder="Name or creator"
      />
    </label>
      <div className="ranking-head" aria-hidden="true"><span>Target</span><span>Wins / losses / ties</span><span>Score</span></div>
      <div className="ranking-list">
        {groups === null && rows.length > 0
          && <p className="ranking-groups-note" role="note">
            Places aren’t shown for this result because it doesn’t say which targets were compared with each other.
            Reload the page to update it.
          </p>}
        {groups && groups.length > 1
          && <p className="ranking-groups-note" role="note">
            These results form {groups.length} separate groups. No comparisons connect these groups, so places count
            only within each group and scores from different groups can’t be compared.
          </p>}
        {shown.length
          ? (groups
            ? shownGroups.map(group => <section
              className="ranking-group"
              key={group.id}
              aria-label={groups.length > 1 ? `Group ${group.number}` : "Ranked targets"}
            >
              {groups.length > 1 && <h3 className="ranking-group-title">Group {group.number}</h3>}
              <p className="ranking-group-meta">
                {group.rows.length} targets · {group.pairs} of {group.possiblePairs} target pairs compared · {group.participants} participant {group.participants === 1 ? "group" : "groups"} (an account, or a browser for older records)
              </p>
              {group.visible.map(t => rankingRow(t, group.rows))}
            </section>)
            : shown.map(t => rankingRow(t, null)))
          : <div className="empty compact">
            {researchLoading || researchError
              ? <ResearchProblem loading={researchLoading} error={researchError} onRetry={refresh}/>
                : rankQuery.trim()
                  ? "No ranked targets match this search."
                  : "No comparisons match these filters yet. Try another music source or headphone category."}
          </div>}
      </div>
      {!researchLoading && !researchError && awaiting.length > 0
        && <details className="ranking-awaiting" open={rankQuery.trim() ? true : undefined}>
          <summary>AutoEq targets awaiting ranked comparisons in this view ({awaiting.length})</summary>
          <ul>
            {awaiting.map(row => <li key={row.id}>
              <Link href={`/preference-tuning?target=${row.id}`}>{row.name}</Link>
              <small>{row.creator}</small>
              <TargetCurveDownloads target={row}/>
            </li>)}
          </ul>
        </details>}
      {rankMode === "verified"
        && <p className="footnote">
          Same file means matching valid SHA-256 file fingerprints across at least two participant groups, including
          eligible ties. Song tags and recording IDs do not have to match. It matches file bytes, not audio across
          different encodings: re-encoding or changing embedded tags can change the hash. It does not require the same
          passage across groups or prove that distinct people listened.
        </p>}
    <details className="ranking-about">
      <summary>About these results</summary>
      <p>
        Results are early and can change as more people take part. With few comparisons, the order may not be clear yet.
        Each listener group counts the same in total, and a tie counts as half a pick for each side. The ± number is the
        model’s uncertainty: a smaller number means the score is more settled, not that everyone agrees. “Early result”
        marks a target that fewer than 20 listener groups have compared.
      </p>
      <h3>Places and Groups</h3>
      <p>
        A place only compares targets that are linked by comparisons people actually made, directly or through other
        targets. When no comparison links two sets of targets, they are shown as separate groups, each with its own
        places, and their scores can’t be compared. Targets share a place when their scores round to the same number.
        Places and uncertainty are separate: targets in different places can still have overlapping ± ranges, which
        means the order between them isn’t settled.
      </p>
      <h3>This View</h3>
      <p>{descriptions[rankMode]}</p>
      {rankProtocol === "current"
        && <aside className="ranking-protocol-note" aria-label="Why we recommend matched A/B passages">
          <h3>Matched A/B Passage — Recommended Research View</h3>
          <p>
            We prioritize these comparisons because A and B include the same musical passage, providing better control
            over differences caused by the music. This uses eligible comparisons where both targets were heard over the
            same passage and played with one of the site’s main EQ fits: All-Band Fit with 20 bands, or the earlier
            Preset Frequencies fit with 10 bands. Matched comparisons made with other fits count only in All blind tests.
          </p>
          <p>
            Our five-second minimum is a practical site rule, not a research-validated guarantee of accuracy. Results remain exploratory.
          </p>
          <h4>Research basis and limits</h4>
          <p>
            <a href="https://www.itu.int/dms_pubrec/itu-r/rec/bs/R-REC-BS.1116-3-201502-I%21%21PDF-E.pdf" target="_blank" rel="noreferrer">
              ITU-R BS.1116-3, §4.2 and §6
            </a> recommends closely time-aligned stimuli and rapid switching, and describes typical excerpts of 10–25
            seconds. We apply the principle of matching the material; this community preference test does not implement
            the complete ITU procedure or claim ITU compliance. <a href="https://www.itu.int/rec/R-REC-BS.1284"
              target="_blank"
              rel="noreferrer"
            >
              ITU-R BS.1284-2, §5.2.1
            </a> also describes paired comparisons using repeated presentations of the same programme sequence. These
            recommendations support our design rationale, rather than validating this website’s particular threshold or
            scoring model. Playback records cannot verify attention, headphone use, or listening conditions.
            Earlier tests remain available through the other filter options.
          </p>
        </aside>}
      <h3>Research Subsets</h3>
      <p>
        These filters include eligible comparisons from both Listening Pool and Bring Your Own, including ties. “Same
        file across listeners” requires matching valid SHA-256 file fingerprints across at least two participant groups.
        Song tags and recording IDs are descriptive; missing or different tags do not prevent a file match.
        “Matched A/B passage” checks common source audio within each comparison. All counts follow the selected test
        version and headphone type; different listeners may choose different passages.
      </p>
      <h3>How the Scores Work</h3>
      <p>
        Within each comparison group, targets are ordered by estimated score; one fit covers all groups. The fractional
        Bradley–Terry scoring model starts at 1500 with a 350 SD prior. Within each participant group and target pair,
        all repeats enter an average and ties count one half. Each participant group has total weight one, shared across
        its distinct pairs. Check outcomes are diagnostic and do not weight preferences.
      </p>
        <p>
          Authenticated account ownership groups sessions where available; older records fall back to browser IDs. Admin
          and hidden test activity is excluded. None of these groups establishes a unique person. The displayed SD and
          model range are conditional on this scoring method and prior. They are not listener-cluster confidence
          intervals, do not establish a population preference, and do not resolve headphone, recording or
          listening-condition differences.
        </p>
        <p>
          Earlier tests remain available as exploratory data. The matched A/B passage view requires a matching completed
          listening record, at least five seconds per side and five seconds of common source audio. Recorded playback
          still cannot prove attention or headphone use.
        </p>
      <p>
        Model uncertainty is approximate; more independent participant groups usually narrow model SD. A smaller SD does
        not prove universal preference.
      </p>
    </details>
    <RankingChangeExplanation/>
    </section>
    </div></div>
    </>; })()}
  {tab === "music"
    && <>
      <a className="alpha-legacy-library-link" href="/music-library?view=suggestions">Open song suggestions in Music Library</a>
      <SongSuggestions heading="h1" testOnly={sharedAdmin} ready={voteDataAccepted !== null} />
    </>}
  {isPersonalAreaSection(tab) && <h1 className="collection-page-title">{PERSONAL_AREA_TABS.find(item=>item.section===tab)?.label}</h1>}
  {tab === "upload"
    && <section className="alpha-collection-panel targets-library">
      <div className="targets-collection-bar">
        <div>
          <p>
            <a href="/curve-credits#autoeq-library">AutoEq sources and credits</a>
            {" "}<span className="targets-saved-count">{localTargets.length} {localTargets.length===1?"target":"targets"}</span>
          </p>
        </div>
        <button ref={targetAddButtonRef} type="button" className="primary target-add-button" disabled={busy} aria-expanded={targetEditorOpen} aria-controls="target-editor" onClick={targetEditorOpen?closeTargetEditor:openTargetEditor}>{targetEditorOpen?"Close form":"Add target"}</button>
      </div>
      {message&&<div className="message target-collection-message" role="status">{message}</div>}
      {localTargets.length > 0
        && <input
          className="collection-search"
          type="search"
          aria-label="Find a target"
          placeholder="Find a target"
          value={curveSearch}
          onChange={e=>setCurveSearch(e.target.value)}
        />}
      {!!localTargets.length && !visibleTargets.length && <p role="status">No matching targets.</p>}
      <div className="private-list targets-saved-list" aria-label="Saved targets">
        {removedLocalTarget
          &&<p role="status">
            Removed the local copy of {removedLocalTarget.name}
            . Server submissions and saved comparisons are unchanged. <button type="button" onClick={undoPrivateTargetRemoval}>Undo local removal</button>
            <small>Undo is available until this page reloads; only the most recent removal can be undone.</small>
          </p>}
        {localTargets.length
          ? visibleTargets.map(t=><div className="private-row" key={t.id}>
            <span>
              <strong>{t.name}</strong>
              <small>
                {t.curveKind === "preference"
                  ? `Preference based on ${targets.find(parent => parent.id === t.parentTargetId)?.name ?? "selected target"} · `
                  : "Original curve · "}
                {t.status === "pending" ? "Shared for public review · pending owner approval" : "Private · browser only"}
              </small>
            </span>
            <TargetCurveDownloads target={t}/>
            {t.status !== "pending" && <div className="saved-target-share">
    {!sharedAdmin && <TargetSharingPermission id={`target-sharing-${t.id}`} />}
    <button type="button" disabled={busy} aria-describedby={!sharedAdmin ? `target-sharing-${t.id}` : undefined}
      onClick={() => void submitTarget(t)}>Submit for review</button>
  </div>}
    {t.status === "pending"
      && (targets.some(x => x.id === t.submissionId)
        ? <RemovalControls
          row={t}
          requests={removalRequests}
          busy={busy}
          onRequest={row => void requestRemoval(row)}
          onCancel={id => void cancelRemoval(id)}
        />
        : <button type="button" disabled={busy} onClick={()=>void withdrawTarget(t)}>Withdraw submission</button>)}
    <button type="button" disabled={busy} onClick={()=>removePrivateTarget(t)}>Remove local copy</button>
  </div>)
    : <div className="targets-empty">
      <h2>No Saved Targets Yet</h2>
      <p>Use Add target to upload a CSV or TXT curve and keep it here.</p>
    </div>}
  </div>
    <section id="target-editor" className="target-editor" aria-labelledby="target-editor-title" hidden={!targetEditorOpen}>
      <div className="heading-row target-editor-heading">
        <div>
          <h2 id="target-editor-title">Add Target</h2>
          <p>
            Use a target-curve CSV or TXT you already have. This describes the desired sound balance; it is different
            from a headphone measurement or an EQ preset. To adjust sound by ear, <a href="/preference-tuning">open Advanced Tuning</a>
            .
          </p>
          <p>Try a curve privately, or share it for public review. Only owner-approved targets enter shared rankings.</p>
        </div>
        <button type="button" className="target-editor-back" disabled={busy} onClick={closeTargetEditor}>Back to targets</button>
      </div>
      <div className="upload-layout">
        <form className="upload-form" onSubmit={e => void upload(e)}>
          <label>
            Target name
            <input
              ref={targetNameInputRef}
              required
              maxLength={80}
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Warm reference v2"
            />
            {screenTargetName(name).blocked
              && <small role="alert" className="name-screen-warning">Choose a name without profanity or abusive language.</small>}
          </label>
          <label>
            Creator or Source <small className="field-description">Your name/handle or source/reviewer name</small>
            <input
              required
              maxLength={60}
              value={creator}
              onChange={e => setCreator(e.target.value)}
              placeholder="Name, handle, or reviewer"
            />
          </label>
          <TargetLineagePicker
            targets={targets.filter(row => !sharedAutoEqTarget(row.id))}
            kind={curveKind}
            parentId={parentTargetId}
            onKind={setCurveKind}
            onParent={setParentTargetId}
          />
          <div className="target-context-grid">
            <label>
              Submission type
              <select value={submissionKind} onChange={e=>setSubmissionKind(e.target.value as "target"|"device-eq")}>
                <option value="target">Target curve</option>
                <option value="device-eq">Target derived from EQ</option>
              </select>
            </label>
            <label>
              Curve reference (optional)
              <input
                maxLength={120}
                value={referenceSystem}
                onChange={e=>setReferenceSystem(e.target.value)}
                placeholder="e.g. IEC 60318-4, B&K 5128, or Unknown"
              />
              <small>
                Add the curve’s reference if you know it, or leave Unknown. Upload a resulting frequency-response
                target, not a parametric filter list.
              </small>
            </label>
          </div>
          <label>
            Description <span>optional</span>
            <textarea
              maxLength={240}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="What makes this target different?"
            />
          </label>
          <label className="file-label">
            Target curve file · CSV or TXT
            <input
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              onChange={async e => {
                const f=e.target.files?.[0];
                if(f){
                  if(f.size>200_000){setUploadProblem("Target file exceeds 200 KB.");setCsv("");setFileName("");e.target.value="";return;}
                  setUploadProblem("");
                  setFileName(f.name);
                  try { setCsv(await fileText(f)); }
                  catch(cause) { setCsv(""); setFileName(""); e.target.value=""; setUploadProblem(cause instanceof Error ? cause.message : "This file could not be read."); }
                }
              }}
            />
            <span className="drop-zone">
              ↥
              <strong>{fileName || "Choose a CSV or TXT file"}</strong>
              <small aria-live="polite" data-note={targetFileNote && ""}>{targetFileNote ?? "Frequency (Hz), gain (dB) · up to 200 KB"}</small>
            </span>
          </label>
          <fieldset className="target-visibility">
            <legend>Who can use this target?</legend>
            <label>
              <input
                type="radio"
                name="target-visibility"
                value="private"
                checked={targetVisibility==="private"||sharedAdmin}
                onChange={()=>setTargetVisibility("private")}
              />
              <span>
                <strong>Private</strong>
                <small>Only you. The curve stays in this browser (and your synced devices if you use Sync). The owner never sees it.</small>
              </span>
            </label>
            <label>
              <input
                type="radio"
                name="target-visibility"
                value="public"
                disabled={sharedAdmin}
                checked={targetVisibility==="public"&&!sharedAdmin}
                onChange={()=>setTargetVisibility("public")}
              />
              <span>
                <strong>Share for public review</strong>
                <small>
                  Send it to the owner for review. Only you and the site owner can see it while it is under review;
                  approved targets show the creator credit and your public username, if set.
                </small>
              </span>
            </label>
            <p
              className="target-visibility-summary"
              role="status"
              data-choice={targetVisibility==="public"&&!sharedAdmin?"public":"private"}
            >
              {targetVisibility==="public"&&!sharedAdmin
                ?"You are sharing this target for public review. The owner will see its name, creator and curve."
                :"You are keeping this target private. Only you can use it; the owner never sees it."}
            </p>
          </fieldset>
    {targetVisibility === "public" && !sharedAdmin && <TargetSharingPermission id="new-target-sharing" />}
    {uploadProblem && <p className="message target-upload-problem" role="alert">{uploadProblem}</p>}
    <button className="primary" disabled={busy || !csv}
      aria-describedby={targetVisibility === "public" && !sharedAdmin ? "new-target-sharing" : undefined}>
      {busy ? "Working…" : targetVisibility === "public" && !sharedAdmin ? "Try and submit for review" : "Try privately"}
    </button></form>
      <aside className="format-card">
        <span className="mini-label">FILE FORMAT</span>
        <h2>Two Columns. One Curve.</h2>
        <p>
          Choose a clear, respectful target name. Targets can be used with either headphone type. A target upload does
          not need a headphone measurement attached. Listening uses the headphone measurement and channel-matching
          settings selected in the player. Export your target as frequency and gain values. Headers are fine. Comma,
          tab, space, and semicolon separators work.
        </p>
        <pre>{"frequency,gain\n20,3.2\n50,3.7\n100,4.1\n1000,0.0\n10000,-2.1"}</pre>
        <p>
          Include at least 10 distinct points from 20 Hz to 20 kHz. Private curves and choices stay in this browser
          unless you copy saved data using browser sync. Submit a curve for owner review after testing it.
        </p>
      </aside>
    </div>
    </section>
    </section>}
  <section className="alpha-collection-panel" hidden={tab !== "measurements"}>
    {measurementEditorOpened
      && <MeasurementManager
        key={measurementEditId ?? "new"}
        embedded
        sourceFilter={collectionSourceFilter}
        adminTestOnly={sharedAdmin}
        rows={companionOnly?measurements.filter(m=>m.companionOrigin):measurements}
        selectedId={measurementId}
        editId={measurementEditId}
        onAdd={addMeasurement}
        onUpdate={updateMeasurement}
        onDelete={deleteMeasurement}
        onSelect={id=>{chooseMeasurement(id);changeSection("shootout");}}
      />}
  </section>
    {tab === "eqs"
      && <>
        {collectionSourceFilter}
        <SavedEqCollection
          companionOnly={companionOnly}
          measurements={companionOnly?measurements.filter(m=>m.companionOrigin):measurements}
          onUpdate={updateMeasurement}
          onSetAutomaticMatchVisibility={setAutomaticMatchVisibility}
        />
      </>}
  {tab === "profile" && <ResultsProfile trials={trials} measurements={measurements} onDeleteBrowser={removeBrowserTrial}/>}
  {message && tab !== "shootout" && tab !== "upload" && <div className="message" role="status">{message}</div>}</div>
    <footer><span>YinYang EQ</span><span>Built for curious ears. Eligible blind test votes shape the research rankings.</span></footer>
  </div>
    {reviewVoteData
      ? <DataChoicesEditor
        forceReview
        context="Sharing a target for review sends it to the owner, so it needs your agreement."
        onClose={closeVoteData}
        onSaved={()=>window.location.reload()}
      />
      : null}
    {soundPrompt && canTest && !reviewVoteData && tab === "shootout"
      && <BeforeYouListen
        onMeasurementChoice={kind=>{
          setSoundPrompt(false);
          pendingSoundAction.current=null;
          if(kind==="database")browseMeasurements();else if(kind==="saved")showSavedMeasurements();else{setMeasurementEditId(null);changeSection("measurements");}
        }}
        skip={dontShowSoundPrompt}
        onSkipChange={setDontShowSoundPrompt}
        onReady={acknowledgeSoundCheck}
      />}
  </main>;
}
