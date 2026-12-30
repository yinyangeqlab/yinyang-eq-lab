"use client";

import { isLoudnessTarget, type LoudnessTarget } from "@/lib/personal-playback";
import { saveAdminTestRecord } from "@/lib/admin-test-store";
import { autoEqPickerTargets, autoEqCatalogId } from "@/lib/autoeq-target-sources";
import { useAutoEqSourceCurves } from "@/lib/use-autoeq-source-curves";

import { useAutoEqLocalTargets } from "@/lib/use-autoeq-local-targets";

import { focusComparisonPlayback } from "@/lib/comparison-focus";

import { useRouter } from "next/navigation";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { curveVersion } from "@/lib/curve-version";

import { type RankingDevice } from "@/lib/eq-rankings";
import { reportShownTab, TAB_ROUTE } from "@/lib/activity-contract";

import { type MusicPanelHandle } from "@/components/music-panel";

import { parseCurve, type Point } from "@/lib/curves";
import { compareTargets } from "@/lib/target-review";
import { screenTargetName } from "@/lib/target-name-policy";
import type { HeadphoneMeasurement } from "@/lib/measurement";

import { type CatalogMeasurement } from "@/components/headphone-picker";
import { moderationIndex } from "@/lib/moderation";

import type {ConsentStudy} from "@/lib/consent-studies";

import { deleteBrowserTrial, waitingBrowserTrials } from "@/lib/browser-data";
import { saveSentRow } from "@/lib/account-sync.mjs";
import { moveMissingRowsLocked } from "@/lib/account-sync-cache.mjs";
import { HEADPHONES_GONE, changeStoredRows, patchRow, putRow, removeRow, sameRows, storedRows, usableRows } from "@/lib/stored-rows";

import { type Trial } from "@/components/results-profile";
import { importCatalogEntry } from "@/lib/public-measurements";
import { sharingAnswer, sharingDeclined, SHARING_ANSWERED } from "@/lib/sharing-choice";
import { VOTE_DATA_NOTICE_VERSION } from "@/lib/vote-data-notice";
import { ACTIVITY_MONITORING_NOTICE_VERSION } from "@/lib/activity-monitoring";
import { LEVEL_MATCHED_LISTENING_PROTOCOL } from "@/lib/listening-protocol";
import { scrollMotion } from "@/lib/reduced-motion";

type Target = {
  headphoneType?:"ie"|"oe";
  referenceSystem?:string;
  submissionKind?:"target"|"device-eq";
  visibility?:"private"|"public";
  adminTestOnly?:boolean;
  id: string;
  name: string;
  creator: string;
  description: string;
  curveKind?: "original" | "preference";
  parentTargetId?: string | null;
  points: Point[];
  rating: number;
  wins: number;
  losses: number;
  status: "approved" | "local" | "pending";
  measurement?: HeadphoneMeasurement | null;
  submissionId?: string
};
type Tab = "shootout" | "rankings" | "music" | "upload" | "measurements" | "profile" | "eqs";
type RankingsView = "targets" | "presets" | "music";
type Suggestion = { id: string; title: string; artist: string; album: string; recordingId: string; note: string };
type Ranked = {
  id: string;
  name: string;
  creator: string;
  rating: number;
  sd: number;
  lower: number;
  upper: number;
  wins: number;
  losses: number;
  ties: number;
  comparisons: number;
  listeners: number;
  effectiveComparisons: number
};
type Research = {
  allFitters?: Research;
  freeListening?: Research;
  protocols?:Record<"current"|"legacy",Omit<Research,"protocols">>;
  random: { rows: Ranked[]; voteCount: number };
  bring: { rows: Ranked[]; voteCount: number };
  all: { rows: Ranked[]; voteCount: number };
  curated: { rows: Ranked[]; voteCount: number; trackCount: number };
  verified: { rows: Ranked[]; voteCount: number };
  categories: Record<"random" | "bring" | "all" | "curated" | "verified", Record<"ie" | "oe", Ranked[]>>
};

const NOT_SENT_AGAIN = "Nothing more is sent. Your choice is kept in this browser. The server may have received it before you turned sharing off.";
const STORAGE_PROBLEM = "Browser storage is full or unavailable, so progress and results cannot be kept in this browser after you leave this page.";
function browserVoterId() {
  try {
    let id = localStorage.getItem("target-lab-voter");
    if (!id) { id = crypto.randomUUID(); localStorage.setItem("target-lab-voter", id); }
    return id;
  } catch { throw new Error("Browser storage is full or unavailable."); }
}
const MEASUREMENTS_KEY = "target-lab-measurements", PRIVATE_TARGETS_KEY = "target-lab-private-targets";
/** Why a pair was stopped from elsewhere. The listener still needs to read it when the next pair is there. */
const PAIR_ANSWERED = "This pair was answered in another tab. Here is a new one.";
const HEADPHONES_CHANGED = "Your headphones changed in another tab or through Sync, so this comparison was stopped.";
/** What a listener hears of saved headphones. A name or a note can change during a comparison, this cannot. */
const headphoneSound = (row: HeadphoneMeasurement) => JSON.stringify([
  row.type, row.points, row.leftPoints, row.rightPoints, row.leftLevelDb, row.rightLevelDb, row.channelMatchMode, row.channelMatchPreset
]);
/** What the test and the rankings stored for the next visit. Empty if it is missing, damaged or blocked. */
function storedPageState() {
  try { return JSON.parse(localStorage.getItem("target-lab-page-state") || "{}") ?? {}; } catch { return {}; }
}
/** Blind and Open keep a test each. The stored state is the test shown last, and its `otherTest` is the one of the other page. */
function storedTest(state: ReturnType<typeof storedPageState>, open: boolean) {
  const { otherTest, ...shown } = state;
  return [shown, otherTest].find(test => ["blind","bring","open"].includes(test?.testMode) && (test.testMode === "open") === open);
}
const NO_VOTER_ID = "Blind needs to save an ID in this browser, and the browser refused. Allow site data for this site or free some storage, then try again. Open works without it.";
const NO_ANSWER = "The server did not answer. Check your connection, then try again.";
type Sent = { ok: boolean; status: number; repeated: boolean; lost: boolean; answer: { error?: string; countedInFreeListening?: boolean } };
/** Sends a finished comparison. Without an answer or after a server error the same request goes out once more, with the same
 * ids, so nothing counts twice. A refusal is final. `lost` says that an answer is missing, so the server may have saved it. */
async function sendComparison(path: string, body: object): Promise<Sent> {
  const request = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  let lost = false;
  for (let repeated = false; ; repeated = true) {
    try {
      const response = await fetch(path, { ...request, signal: AbortSignal.timeout(15_000) });
      const answer = await response.json().catch((error: unknown) => { if (response.ok) throw error; return {}; }) as Sent["answer"];
      if (response.ok || response.status < 500 || repeated) return { ok: response.ok, status: response.status, repeated, lost, answer };
    } catch {
      lost = true;
      if (repeated) return { ok: false, status: 0, repeated, lost, answer: {} };
    }
  }
}
/** The agreement box ends in a reload; remember which test the person asked for so it starts without a second click. */
const PENDING_START_KEY = "yinyang-pending-start";
function rememberPendingStart(mode: "blind" | "bring" | "open") {
  try { sessionStorage.setItem(PENDING_START_KEY, mode); } catch { /* Without session storage the person simply presses Start again. */ }
}
function takePendingStart(): "blind" | "bring" | "open" | null {
  try {
    const mode = sessionStorage.getItem(PENDING_START_KEY);
    sessionStorage.removeItem(PENDING_START_KEY);
    return mode === "blind" || mode === "bring" || mode === "open" ? mode : null;
  } catch { return null; }
}

// Everything the Blind and Open tests do: the session, the pairing, the vote, targets, measurements and data choices.
// It renders nothing. The page calls it once and draws from what it returns.
export function useBlindOpenSession(initial?: { tab: Tab; rankingsView: RankingsView }) {
  // The route passes the tab and view from the address, so the first render already shows the requested page.
  const [tab, setTab] = useState<Tab>(initial?.tab ?? "shootout");
  const [rankingsView, setRankingsView] = useState<RankingsView>(initial?.rankingsView ?? "targets");
  const [companionOnly,setCompanionOnly]=useState(false);
  const [measurementEditorOpened,setMeasurementEditorOpened] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Reconcile browser restoration, selected setup and comparison validity; these guarded updates settle after the transition.
  useEffect(()=>{if(tab === "measurements")setMeasurementEditorOpened(true);},[tab]);
  useEffect(() => {
    if (tab === "eqs" && window.location.hash === "#channel-matches") {
      document.getElementById("channel-matches")?.scrollIntoView({ block: "start" });
    }
  }, [tab]);
  const router = useRouter();
  function changeSection(next: Tab) {
    setTargetEditorOpen(false);
    setTab(next);
    const route = new URL(window.location.href);
    route.searchParams.set("tab", next);
    if (next !== "shootout") route.searchParams.delete("mode");
    router.replace(route.pathname + route.search + route.hash, { scroll: false });
  }
  const [setupCollapsed, setSetupCollapsed] = useState(false);
  const [browseRequest,setBrowseRequest] = useState(0);
  const pendingSoundAction=useRef<(() => void) | null>(null);
  function browseMeasurements(){
    setSoundPrompt(false);
    pendingSoundAction.current=null;
    changeSection("shootout");
    setSetupCollapsed(false);
    setBrowseRequest(value=>value+1);
  }

  const autoCollapseSetupRef = useRef(false);
  const [restored, setRestored] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [sessionId, setSessionId] = useState("");
  const [sessionFinished, setSessionFinished] = useState(false);
  const [lastActivity, setLastActivity] = useState(0);
  const lastActivityRef = useRef(0);
  const lastPersistedRef = useRef(0);
  const lastHeardRef = useRef(0);
  const [sessionNow, setSessionNow] = useState(0);
  const [storageProblem, setStorageProblem] = useState("");
  /** Saves a value, or removes it with null. A browser that cannot save says so, and the page goes on. */
  const keep = useCallback((key: string, value: string | null) => {
    try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); return true; }
    catch { setStorageProblem(STORAGE_PROBLEM); return false; }
  }, []);
  const [targets, setTargets] = useState<Target[]>([]);
  const [targetsState, setTargetsState] = useState<"loading" | "ready" | "failed" | "retrying">("loading");
  const [localTargets, setLocalTargets] = useState<Target[]>([]);
  const savePrivate=useCallback((change:(rows:Target[])=>Target[])=>{
    const rows=usableRows(changeStoredRows(PRIVATE_TARGETS_KEY,change));
    setLocalTargets(current=>sameRows(current,rows));
  },[]);
  const [targetEditorOpen, setTargetEditorOpen] = useState(false);
  const targetAddButtonRef = useRef<HTMLButtonElement>(null);
  const targetNameInputRef = useRef<HTMLInputElement>(null);
  function openTargetEditor() {setUploadProblem("");setTargetEditorOpen(true);window.requestAnimationFrame(()=>targetNameInputRef.current?.focus());}
  function closeTargetEditor() {setTargetEditorOpen(false);window.requestAnimationFrame(()=>targetAddButtonRef.current?.focus());}

  const [targetVisibility,setTargetVisibility]=useState<"private"|"public">("private");
  const [removalRequests,setRemovalRequests]=useState<{id:string;targetId:string;status:"pending"|"done"|"declined"}[]>([]);
  const [removedLocalTarget,setRemovedLocalTarget] = useState<Target|null>(null);
  const [measurements, setMeasurements] = useState<HeadphoneMeasurement[]>([]);
  /** Headphones this browser had no room for. They stay on the page, and the next change that can be saved includes them. */
  const unsavedMeasurements = useRef<HeadphoneMeasurement[]>([]);
  const [referenceSystem,setReferenceSystem]=useState("Unknown"),[submissionKind,setSubmissionKind]=useState<"target"|"device-eq">("target");
  const [measurementId, setMeasurementId] = useState("");
  const [measurementEditId, setMeasurementEditId] = useState<string | null>(null);
  const [savedScrollRequest, setSavedScrollRequest] = useState(0);
  const [trials, setTrials] = useState<Trial[]>([]);
  const [researchSharing, setResearchSharing] = useState(false);

  const [researchComparisonId,setResearchComparisonId]=useState<string|null>(null);

  const [sharedAdmin, setSharedAdmin] = useState(false);

  const [,setProtectedAccount]=useState(false);

  const choicesLoaded=useRef(false);
  const [voteDataAccepted, setVoteDataAccepted] = useState<boolean | null>(null);

  const [reviewVoteData, setReviewVoteData] = useState(false);
  const [submissionsEnabled, setSubmissionsEnabled] = useState(false);
  // The listener chose not to share: every test runs, and pairs, votes and results stay in this browser.
  const [keepLocal, setKeepLocal] = useState(false);
  const canTest = sharedAdmin || keepLocal || submissionsEnabled && voteDataAccepted === true;
  const [choicesVersion, setChoicesVersion] = useState(0);
  /** Whether the saved answer is known. A failed read is never taken for a yes or for a listener who was not asked yet. */
  const [choicesState, setChoicesState] = useState<"ready" | "failed" | "retrying">("ready");
  function retryChoices() {
    if (choicesState !== "failed") return;
    setChoicesState("retrying");
    nextComparisonFocusPending.current=true;
    setChoicesVersion(value => value + 1);
  }
  useEffect(() => {
    const reload = () => {
      // A no holds at once, also while the choices are read again or cannot be read.
      if (sharingDeclined()) setKeepLocal(true);
      setChoicesVersion(value => value + 1);
    };
    window.addEventListener(SHARING_ANSWERED, reload);
    return () => window.removeEventListener(SHARING_ANSWERED, reload);
  }, []);
  const savingDataChoices = false;
  const [, setDataChoicesError] = useState("");
  function closeVoteData() {
    if (savingDataChoices) return;

    setDataChoicesError("");
    setReviewVoteData(false);
    // The choices are read again. If they open the test, the button that led here goes away.
    nextComparisonFocusPending.current=true;
  }

  function removeBrowserTrial(id: string) {
    try { deleteBrowserTrial(id); setTrials(current=>current.filter(row=>row.id!==id)); }
    catch {setMessage("Could not delete the saved browser copy.");}
  }
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const musicPanelRef = useRef<MusicPanelHandle>(null);
  const [listenSide, setListenSide] = useState<0 | 1>(0);
  const [edgeExpanded, setEdgeExpanded] = useState(false);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [musicSourceReady, setMusicSourceReady] = useState(false);
  const [musicWasPlayed, setMusicWasPlayed] = useState(false);
  const [feedbackNonce,setFeedbackNonce]=useState(0);
  const openFeedbackIdRef=useRef("");
  function openFeedbackId() {
    if (!openFeedbackIdRef.current) openFeedbackIdRef.current=crypto.randomUUID();
    return openFeedbackIdRef.current;
  }
  const [soundPrompt,setSoundPrompt]=useState(false);
  const [dontShowSoundPrompt,setDontShowSoundPrompt]=useState(false);
  const skipSoundPromptRef=useRef(false);
  const neverSoundPromptRef=useRef(false);
  function requestSoundCheck(action: () => void, newTest=false) {
    if (newTest && !neverSoundPromptRef.current) {
      skipSoundPromptRef.current=false;
      try { sessionStorage.removeItem("target-lab-sound-check-acknowledged"); } catch { /* The reminder is shown either way. */ }
    }
    if (skipSoundPromptRef.current) { action(); return; }
    pendingSoundAction.current=action;
    setDontShowSoundPrompt(false);
    setSoundPrompt(true);
  }
  function acknowledgeSoundCheck() {
    skipSoundPromptRef.current=true;
    try { sessionStorage.setItem("target-lab-sound-check-acknowledged", "true"); } catch { /* The reminder comes back after a reload. */ }
    neverSoundPromptRef.current=dontShowSoundPrompt;
    keep("target-lab-sound-check-skip", dontShowSoundPrompt ? "true" : null);
    setSoundPrompt(false);
    const action=pendingSoundAction.current;
    pendingSoundAction.current=null;
    action?.();
  }
  const [researchPassageRequired,setResearchPassageRequired]=useState(true);
  const [openPassageRequired,setOpenPassageRequired]=useState(false);
  const [testMode, setTestMode] = useState<"blind" | "bring" | "open">("blind");
  const passageRequired=testMode==="open"?openPassageRequired:researchPassageRequired;
  const levelMatchPassage = testMode !== "open" && passageRequired;
  function changePassageRequirement(required:boolean){
    if(busy)return;
    musicPanelRef.current?.stop();resetFeedback();setResearchComparisonId(null);setRevealed(false);
    musicPanelRef.current?.reset();setHeard([0,0]);setCommonHeard(0);
    if(testMode==="open")setOpenPassageRequired(required);
    else{
      setResearchPassageRequired(required);
      setTrialId(null);
      setPair(null);
      setSessionId(crypto.randomUUID());
      setSessionFinished(false);
      setSessionExpired(false);
    }
    setMessage(
      testMode==="open"
        ? (required ? "Matched-passage listening is required for future choices." : "Free listening: no minimum before voting.")
        : ""
    );
  }
  const [lastResearchSource,setLastResearchSource]=useState<"blind"|"bring">("blind");
  const [previewMode, setPreviewMode] = useState<"blind" | "bring" | "open" | null>(null);
  const visibleMode=previewMode ?? testMode;
  const switchingResearchSource=testMode!=="open" && previewMode!==null && previewMode!=="open" && previewMode!==testMode;
  const modePreview=previewMode!==null && previewMode!==testMode && !switchingResearchSource;
  const [loudnessTarget, setLoudnessTarget] = useState<LoudnessTarget>("max");
  const [exportTargetId,setExportTargetId]=useState("");
  const [rankProtocol,setRankProtocol]=useState<"all"|"current"|"legacy"|"free">("all");
  const [commonHeard,setCommonHeard] = useState(0);
  const [heard, setHeard] = useState<[number, number]>([0, 0]);
  const [showCurves, setShowCurves] = useState(false);
  function toggleCurves() {
    setShowCurves(!showCurves);
    keep("target-lab-show-curves", String(!showCurves));
  }
  const [rankQuery, setRankQuery] = useState("");
  const [rankMode, setRankMode] = useState<"random" | "bring" | "all" | "verified">("all");
  const [rankType, setRankType] = useState<RankingDevice>("all");
  const [headphoneType, setHeadphoneType] = useState<"ie" | "oe" | null>(null);
  const [research, setResearch] = useState<Research | null>(null);
  const [researchLoading,setResearchLoading]=useState(true),[researchError,setResearchError]=useState("");
  const [pair, setPair] = useState<[string, string] | null>(null);
  const [trialId, setTrialId] = useState<string | null>(null);
  const [pickA,setPickA]=useState("");
  const [applyNotice,setApplyNotice]=useState<{kind:"selected"|"random";id:number}|null>(null);
  const [pickB,setPickB]=useState("");
  const [revealed, setRevealed] = useState(false);
  const [selectedChoice,setSelectedChoice]=useState<number|null>(null);
  const continueButton=useRef<HTMLButtonElement>(null);
  const nextComparisonFocusPending=useRef(false);
  /** Why no pair could be issued, and from when the server takes another request. `storage`: this browser kept no ID to ask with. */
  const [pairProblem,setPairProblem]=useState<{text:string;retryAt:number;storage?:boolean}|null>(null);
  const [pairRequest,setPairRequest]=useState(0);
  const retryPairButton=useRef<HTMLButtonElement>(null);
  const retryCurvesButton=useRef<HTMLButtonElement>(null);
  const [message, setMessage] = useState("");
  /** Why the Add Target form refused a file. It is shown at its button; `message` is about the saved targets above it. */
  const [uploadProblem, setUploadProblem] = useState("");
  const [busy, setBusy] = useState(false);
  // Sends the choice of this round again, unchanged, after the server did not answer. It is gone with the next pair.
  const [sendAgain, setSendAgain] = useState<(() => Promise<void>) | null>(null);
  useEffect(
    ()=>{
      if(revealed&&!busy
        &&(document.activeElement===document.body
          ||document.activeElement?.closest(".shootout-ballot, [data-ballot]")))continueButton.current?.focus();
    },
    [revealed,busy]
  );
  useEffect(()=>{
    if(pairProblem&&nextComparisonFocusPending.current&&document.activeElement===document.body)retryPairButton.current?.focus();
  },[pairProblem]);
  const [name, setName] = useState("");
  const [creator, setCreator] = useState("");
  const [curveKind, setCurveKind] = useState<"original" | "preference">("original");
  const [parentTargetId, setParentTargetId] = useState("");
  const [description, setDescription] = useState("");
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [describeOpen,setDescribeOpen]=useState(false);
  const resetFeedback=useCallback(
    ()=>{
      setResearchComparisonId(null);
      setSendAgain(null);
      openFeedbackIdRef.current=crypto.randomUUID();
      setFeedbackNonce(value=>value+1);
      setDescribeOpen(false);
    },
    [setDescribeOpen]
  );
  const beginTestMode=useCallback(
    (mode: "blind" | "bring" | "open") => {
      nextComparisonFocusPending.current=false;
      const route=new URL(window.location.href);
      route.searchParams.set("mode",mode);
      route.searchParams.delete("tab");
      window.history.replaceState(null,"",route.pathname+route.search+route.hash);
      if(mode!=="open")setLastResearchSource(mode);
      autoCollapseSetupRef.current=false;
      setSetupCollapsed(false);
      musicPanelRef.current?.stop();
      musicPanelRef.current?.reset();
      setCommonHeard(0);
      setPreviewMode(null);
      setTestMode(mode);
      setPickA("");
      setPickB("");
      const now=Date.now();
      if(mode!=="open"){setSessionId(crypto.randomUUID());lastActivityRef.current=now;lastPersistedRef.current=now;setLastActivity(now);}
      setSessionFinished(false);
      setSessionExpired(false);
      setPair(null);
      setTrialId(null);
      setRevealed(false);
      setHeard([0,0]);
      resetFeedback();
      setMessage("");
    },
    [resetFeedback]
  );
  // Only the page with the rankings passes a first tab. The Listen screen never shows them.
  const showsRankings=!!initial;
  /** `quiet` leaves the message on the page alone, for example that a choice was counted. */
  const refresh=useCallback(async(quiet=false)=>{
    setResearchLoading(true);setResearchError("");
    const load = async <T,>(path: string, problem = ""): Promise<T> => {
      const response = await fetch(path, { cache: "no-store" });
      if (!response.ok) throw new Error(problem);
      return response.json();
    };
    const loadTargets = async () => {
      // Not ?view=list: that list is sorted by name, and Open starts with the first two targets it gets.
      const approved = await load<Target[]>("/api/targets", "Could not load targets.");
      setTargets([...approved, ...autoEqPickerTargets]);
      setTargetsState("ready");
      try { savePrivate(rows=>rows.filter(t=>!approved.some(a=>a.id===t?.submissionId))); } catch { /* Blocked storage holds no targets. */ }
    };
    void load<Suggestion[]>("/api/suggestions").then(setSuggestions).catch(() => { /* The page works without suggestions. */ });
    try {
      await Promise.all([
        loadTargets().catch(error => { setTargetsState(current=>current==="ready"?current:"failed"); throw error; }),
        showsRankings && load<Research>("/api/research", "Research results could not be loaded. Your saved comparisons are unchanged.").then(setResearch)
      ]);
    }
    catch (e) {
      if (!quiet) setMessage(e instanceof Error ? e.message : "Could not load targets.");
      setResearchError("We couldn’t load current research results. Try again; your saved comparisons are unchanged.");
    } finally {setResearchLoading(false);}
  }, [savePrivate, showsRankings]);
  function retryTargets() {
    if (targetsState !== "failed") return;
    setTargetsState("retrying");
    setMessage("");
    nextComparisonFocusPending.current=true;
    void refresh();
  }
  useEffect(
    ()=>{
      const refreshErased=()=>{void refresh();};
      window.addEventListener("yinyang-server-erased",refreshErased);
      return()=>window.removeEventListener("yinyang-server-erased",refreshErased);
    },
    [refresh]
  );
  useEffect(() => {
    try {
      neverSoundPromptRef.current=localStorage.getItem("target-lab-sound-check-skip") === "true";
      skipSoundPromptRef.current=neverSoundPromptRef.current || sessionStorage.getItem("target-lab-sound-check-acknowledged") === "true";
    } catch { /* Without storage the reminder is shown. */ }
    let live = true; const controller = new AbortController(); const timeout = window.setTimeout(()=>controller.abort(),10000);
    const initial = !choicesLoaded.current;

    void fetch("/api/my-data?view=choices", { cache:"no-store", signal:controller.signal }).then(async response => {
      if (!response.ok) throw new Error("Open My Data to verify your sharing settings.");
      const privacy = await response.json() as {
        historicalStudies?:ConsentStudy[];
        personalResearchEnabled?:boolean;
        communityEnabled?:boolean;
        protectedAccount?:boolean;
        submissionsEnabled:boolean;
        shareMusic:boolean;
        agreementVersion:string|null;
        activityMonitoringEnabled?:boolean;
        activityMonitoringVersion?:string|null;
        nickname?:string;
        sharedAdmin?:boolean;
        testOnly?:boolean
      };
      if (!live) return;

      setSharedAdmin(privacy.sharedAdmin === true||privacy.testOnly===true);
      const accepted = privacy.submissionsEnabled && privacy.agreementVersion === VOTE_DATA_NOTICE_VERSION;
      const declined = !accepted && !privacy.sharedAdmin && !privacy.testOnly && sharingAnswer(privacy) === "declined";
      setKeepLocal(declined);
      setProtectedAccount(privacy.protectedAccount===true);
      setSubmissionsEnabled(accepted);
      setResearchSharing(privacy.shareMusic && accepted);
      const monitorAccepted = privacy.activityMonitoringEnabled === true
        && privacy.activityMonitoringVersion === ACTIVITY_MONITORING_NOTICE_VERSION;

      try { localStorage.setItem("yinyang-activity-monitoring", monitorAccepted ? "true" : "false"); } catch {}
      try { window.dispatchEvent(new Event("yinyang-monitoring-choice")); } catch {}
      choicesLoaded.current=true;setVoteDataAccepted(accepted);setChoicesState("ready");
      if (!accepted && !declined && !privacy.sharedAdmin && !privacy.testOnly) {
        musicPanelRef.current?.stop();
        setPair(null);
        setTrialId(null);
        setPreviewMode(null);
      }
    })
      .catch(()=>{
        if(!live)return;
        if(initial||sharingAnswer(null)==="declined"){
          setSubmissionsEnabled(false);
          setVoteDataAccepted(false);
          setResearchSharing(false);
          setKeepLocal(sharingAnswer(null)==="declined");
          setChoicesState("failed");
        }
        setDataChoicesError("Your saved choices could not be refreshed. Close and reopen this window to retry, or open My Data.");
      })
      .finally(()=>{window.clearTimeout(timeout);});
    return ()=>{live=false;controller.abort();window.clearTimeout(timeout);};
  }, [reviewVoteData, choicesVersion]);
  useEffect(
    () => {
      let activity=Date.now();
      const routeParams=new URLSearchParams(window.location.search);
      const routeMode=(["blind","bring","open"] as const).find(mode=>mode===routeParams.get("mode"));
      const kept=routeMode && storedTest(storedPageState(),routeMode==="open");
      // The link to Blind always says "blind". It also leads back to a test with the listener's own music.
      const resumed=routeMode==="blind" || kept?.testMode===routeMode ? kept : undefined;
      try {
        // Only the test comes from the resumed one. These four belong to the page and are the same for both.
        const page=storedPageState(), {setupCollapsed,rankMode,rankType,headphoneType}=page, saved={...(resumed ?? page),setupCollapsed,rankMode,rankType,headphoneType};
        // eslint-disable-next-line react-hooks/set-state-in-effect -- Reconcile browser restoration, selected setup and comparison validity; these guarded updates settle after the transition.
        if(typeof saved.researchPassageRequired==="boolean")setResearchPassageRequired(saved.researchPassageRequired);
        if(typeof saved.openPassageRequired==="boolean")setOpenPassageRequired(saved.openPassageRequired);
        if (typeof saved.setupCollapsed === "boolean") setSetupCollapsed(saved.setupCollapsed);
        if (["blind","bring","open"].includes(saved.testMode)) setTestMode(saved.testMode);
        if (["blind","bring"].includes(saved.researchSource))setLastResearchSource(saved.researchSource);else if(["blind","bring"].includes(saved.testMode))setLastResearchSource(saved.testMode);
        if (isLoudnessTarget(saved.loudnessTarget)
          && (saved.loudnessTarget !== "-16" || saved.loudnessDefault === "max")) setLoudnessTarget(saved.loudnessTarget);
        if (localStorage.getItem("target-lab-ranking-layout-v2") && ["random","bring","all","verified"].includes(saved.rankMode)) setRankMode(saved.rankMode); else setRankMode("all");
        keep("target-lab-ranking-layout-v2", "true");
        if (["ie","oe"].includes(saved.rankType)) setRankType(saved.rankType);
        if (["ie","oe"].includes(saved.headphoneType)) setHeadphoneType(saved.headphoneType);
        const expired=saved.testMode!=="open" && saved.sessionFinished!==true && saved.revealed!==true && Array.isArray(saved.pair)
          && (typeof saved.lastActiveAt!=="number" || Date.now()-saved.lastActiveAt>=600000 || saved.sessionExpired===true);
        setSessionId(typeof saved.sessionId==="string" && saved.sessionId ? saved.sessionId : crypto.randomUUID());
        setSessionFinished(saved.sessionFinished===true);
        if (expired) {setPair(null);setSessionExpired(true);} else if (Array.isArray(saved.pair) && saved.pair.length===2
          && saved.pair.every((id: unknown)=>typeof id==="string")
          && (saved.testMode==="open"
            // A pair belongs to the headphones it was started with, as when they are changed on this page.
            || (saved.measurementId===localStorage.getItem("target-lab-active-measurement")
              && (typeof saved.trialId==="string" ? saved.trialProtocol===LEVEL_MATCHED_LISTENING_PROTOCOL || saved.revealed===true : saved.localPair===true)))) {
            setPair(saved.pair);
            setTrialId(typeof saved.trialId==="string"?saved.trialId:null);
            setRevealed(saved.revealed===true);
            if(saved.revealed===true && [0,1,2].includes(saved.selectedChoice))setSelectedChoice(saved.selectedChoice);
            if(saved.revealed===true && typeof saved.researchComparisonId==="string")setResearchComparisonId(saved.researchComparisonId);
          }
        if(typeof saved.lastActiveAt==="number")activity=saved.lastActiveAt;
      } catch { setSessionId(crypto.randomUUID()); }
      lastActivityRef.current=activity;
      lastPersistedRef.current=activity;
      setLastActivity(activity);
      setSessionNow(Date.now());
      try { setLocalTargets(usableRows(storedRows<Target>(PRIVATE_TARGETS_KEY))); } catch { setLocalTargets([]); }
      try { setMeasurements(usableRows(storedRows<HeadphoneMeasurement>(MEASUREMENTS_KEY))); } catch { setMeasurements([]); }
      try {
        const browserReviews = moderationIndex(JSON.parse(localStorage.getItem("target-lab-browser-reviews") || "[]"));
        setTrials([...JSON.parse(localStorage.getItem("target-lab-trials") || "[]") as Trial[], ...waitingBrowserTrials()].filter(row => browserReviews.get(`browser:${row.id}`)?.action !== "remove"));
      } catch { setTrials([]); }
      try {
        setMeasurementId(localStorage.getItem("target-lab-active-measurement") || "");
        setShowCurves(localStorage.getItem("target-lab-show-curves") === "true");
      } catch { setStorageProblem(STORAGE_PROBLEM); }
      const routeTab=routeParams.get("tab");
      if(routeTab && ["shootout","rankings","music","upload","measurements","profile","eqs"].includes(routeTab))setTab(routeTab as Tab);
      if(routeTab==="measurements"&&window.location.hash==="#saved-measurements")setSavedScrollRequest(value=>value+1);
      if(routeMode){
        if(!resumed)beginTestMode(routeMode);
        setTab("shootout");
      }
      setRestored(true);
      void refresh();
    },
    [beginTestMode,keep,refresh]
  );
  const lastTestRef=useRef("");
  useEffect(
    () => {
      if (!restored) return;
      const test = {
        testMode,
        researchPassageRequired,
        openPassageRequired,
        researchSource:lastResearchSource,
        loudnessTarget,
        loudnessDefault:"max",
        pair,
        trialId,
        trialProtocol:trialId ? LEVEL_MATCHED_LISTENING_PROTOCOL : undefined,
        localPair:testMode!=="open" && !!pair && !trialId,
        measurementId,
        revealed,
        selectedChoice:revealed ? selectedChoice : undefined,
        researchComparisonId:revealed ? researchComparisonId : undefined,
        sessionExpired,
        sessionId,
        sessionFinished
      };
      const current = JSON.stringify(test), changed = !!lastTestRef.current && lastTestRef.current !== current;
      lastTestRef.current = current;
      // The rankings and saved items only hold a copy of the test. It can be older than the test in another tab,
      // so they save it only after a change made there, such as other headphones.
      const own = changed || window.location.pathname !== TAB_ROUTE, page = storedPageState(), stored = own ? null : page;
      const kept = keep(
        "target-lab-page-state",
        JSON.stringify({
          ...(stored ?? { ...test, otherTest: storedTest(page, testMode !== "open") }),
          tab,
          setupCollapsed,
          rankMode,
          rankType:rankType==="all"?undefined:rankType,
          headphoneType,
          lastActiveAt:Math.max(lastActivity, stored?.lastActiveAt || 0)
        })
      );
      // The older state would offer this pair again as unheard, after its names were shown.
      if (!kept && own && revealed) keep("target-lab-page-state", null);
    },
    [
      keep,
      restored,
      tab,
      testMode,
      researchPassageRequired,
      openPassageRequired,
      lastResearchSource,
      setupCollapsed,
      loudnessTarget,
      rankMode,
      rankType,
      headphoneType,
      pair,
      trialId,
      measurementId,
      revealed,
      selectedChoice,
      researchComparisonId,
      lastActivity,
      sessionExpired,
      sessionId,
      sessionFinished
    ]
  );
  // Opted-in activity monitoring (site/lib/activity-contract.ts): this session only reports which tab is shown.
  // Whether a test is running comes from the Listen screen (BlindOpenListen), which knows what is on screen.
  useEffect(
    () => {
      if (!restored || window.location.pathname !== TAB_ROUTE) return; reportShownTab(tab);
      window.dispatchEvent(new CustomEvent("yinyang-activity", { detail: { eventType: "shootout_tab" } }));
    },
    [restored, tab]
  );
  useEffect(() => () => reportShownTab(null), []);
  const touchBlind=useCallback((saveEvery=1000)=>{
    // Only where the test is shown: a click on Leaderboards does not keep an unheard pair alive.
    if (tab !== "shootout" || testMode === "open" || sessionExpired || sessionFinished || !pair) return;
    const now=Date.now();lastActivityRef.current=now;
    if (now-lastPersistedRef.current>=saveEvery) {lastPersistedRef.current=now;setLastActivity(now);}
  },[tab,testMode,sessionExpired,sessionFinished,pair]);
  function handleHeard(next: [number,number]) {
    const listened=musicPanelRef.current?.snapshot(), seconds=(listened?.heardA||0)+(listened?.heardB||0);
    setHeard(next);
    setCommonHeard(listened?.overlapSeconds||0);
    // The player counts these seconds only while music plays, not muted and in a visible tab. Listening on is activity too.
    if (seconds>lastHeardRef.current+.05) touchBlind(15_000);
    lastHeardRef.current=seconds;
  }
  useEffect(() => {
    if (!restored) return;
    const activity=()=>touchBlind();
    window.addEventListener("pointerdown",activity);window.addEventListener("keydown",activity);
    const timer=window.setInterval(() => {
      const now=Date.now();setSessionNow(now);
      if (tab==="shootout" && testMode!=="open" && pair && !revealed && !sessionExpired && !sessionFinished && now-lastActivityRef.current>=600000) {
        musicPanelRef.current?.stop();setSessionExpired(true);setPair(null);setHeard([0,0]);
        setMessage("Your unfinished blind pairing expired after 10 minutes without activity. Start a new test when ready.");
      }
    },1000);
    return () => {window.removeEventListener("pointerdown",activity);window.removeEventListener("keydown",activity);clearInterval(timer);};
  },[restored,tab,testMode,pair,revealed,sessionExpired,sessionFinished,touchBlind]);

  function requireMeasurement() {
    if (selectedMeasurement) return true;
    setMessage("Select a headphone measurement before starting a test.");
    return false;
  }
  function startNewBlindTest() { if (requireMeasurement()) requestSoundCheck(beginNewBlindTest,true); }
  function beginNewBlindTest() {
    // The pressed button goes away, so the player takes the focus.
    nextComparisonFocusPending.current=true;
    autoCollapseSetupRef.current=false;
    setSetupCollapsed(false);
    resetFeedback();
    const now=Date.now();
    setSessionId(crypto.randomUUID());
    setSessionFinished(false);
    lastActivityRef.current=now;
    lastPersistedRef.current=now;
    setLastActivity(now);
    setSessionExpired(false);
    setPair(null);
    setTrialId(null);
    setRevealed(false);
    setHeard([0,0]);
    setMessage("");
  }
  function changeTestMode(mode: "blind" | "bring" | "open") {
    if(busy)return;
    if (!canTest) {setMessage("");rememberPendingStart(mode);setReviewVoteData(true);return;}
    if(mode===testMode){setPreviewMode(null);return;}
    setPreviewMode(mode);
    setMessage("");
  }
  function startTestMode(mode: "blind" | "bring" | "open", focusPlayer=false) {
    if(busy)return;
    if (!canTest) {setMessage("");rememberPendingStart(mode);setReviewVoteData(true);return;}
    if (!selectedMeasurement) {
      setPreviewMode(null);
      setMessage("Select a headphone measurement before starting a test.");
      window.requestAnimationFrame(()=>document.querySelector<HTMLInputElement>(".headphone-search input")?.focus());
      return;
    }
    requestSoundCheck(() => { beginTestMode(mode); nextComparisonFocusPending.current=focusPlayer; },true);
  }
  function keepCurrentTest() {
    setPreviewMode(null);
    nextComparisonFocusPending.current=true;
    // The pair is still the same, so only a player that is not ready yet has to wait for a change.
    window.requestAnimationFrame(()=>{if(document.activeElement!==document.body||focusComparisonPlayback(document))nextComparisonFocusPending.current=false;});
  }
  /** Open in place of a Blind pair that cannot be issued. The pressed button goes away, so the player takes the focus. */
  function openInstead() { startTestMode("open",true); }

  const sessionTrials=trials.filter(row=>row.mode===testMode && row.sessionId===sessionId);
  function finishBlindTest() {
    if(sessionTrials.length<2 || busy)return;
    musicPanelRef.current?.stop();
    setSessionFinished(true);
    setPair(null);
    setRevealed(false);
    setTab("shootout");
    setMessage("");
  }
  const checks=sessionTrials.filter(row=>row.catchTrial), checkCorrect=checks.filter(row=>row.result==="tie").length;
  const checkRate=checks.length?checkCorrect/checks.length:null;
  const checkSd=checks.length>1?Math.sqrt(checkRate!*(1-checkRate!)*checks.length/(checks.length-1)):null;
  const sessionSummary=Object.entries(
    sessionTrials.reduce<Record<string,{name:string,wins:number,n:number,sum:number,sumSq:number,ties:number}>>(
      (out,row)=>{
        if(row.catchTrial)return out;
        row.pair.forEach((id,index)=>{
          const name=row.pairNames[index];
          out[id]??={name,wins:0,n:0,sum:0,sumSq:0,ties:0};
          const score=row.result==="tie"?.5:id===row.winnerId?1:0;
          out[id].n++;
          out[id].sum+=score;
          out[id].sumSq+=score*score;
          if(score===1)out[id].wins++;
          if(score===.5)out[id].ties++;
        });
        return out;
      },
      {}
    )
  )
    .map(([id,row])=>({id,...row,sd:row.n>1?Math.sqrt(Math.max(0,(row.sumSq-row.sum*row.sum/row.n)/(row.n-1))):null}))
    .sort((a,b)=>b.sum/b.n-a.sum/a.n);
  const autoEqTargets = useAutoEqLocalTargets();
  const allTargets = useMemo<Target[]>(() => [...targets, ...localTargets, ...autoEqTargets], [targets, localTargets, autoEqTargets]);
  const openTargets = useMemo(() => allTargets, [allTargets]);
  const rankedTargets = useMemo(() => targets.filter(target => target.status === "approved"), [targets]);
  const sourceCurves = useAutoEqSourceCurves(tab === "shootout" ? pair ?? [] : []);
  useEffect(()=>{
    if(!nextComparisonFocusPending.current||revealed||!pair||targetsState!=="ready"||!sourceCurves.ready)return;
    // While the player is hidden it cannot take the focus. Then this waits for the next change.
    if(tab!=="shootout"||document.activeElement!==document.body||focusComparisonPlayback(document))nextComparisonFocusPending.current=false;
  },[pair,revealed,tab,targetsState,sourceCurves.ready]);
  // The pair's curves failed after Next pair, so the player that should take the focus is hidden. Its retry button takes it.
  useEffect(()=>{
    if(sourceCurves.error&&tab==="shootout"&&nextComparisonFocusPending.current&&document.activeElement===document.body)retryCurvesButton.current?.focus();
  },[sourceCurves.error,tab]);
  /** Loads the pair's curves again. The button goes away when they arrive, so the focus moves on to the player. */
  const retrySourceCurves = () => { nextComparisonFocusPending.current = true; sourceCurves.retry(); };
  const playbackTargets = useMemo(
    () => allTargets.filter(row => pair?.includes(row.id)).map(sourceCurves.resolve),
    [allTargets, pair, sourceCurves]
  );
  const testPool = testMode !== "open" ? rankedTargets : openTargets;
  const draftPending = testMode === "open" && !!pair && ((pickA || pair[0]) !== pair[0] || (pickB || pair[1]) !== pair[1]);
  const poolCountDetail = "Available with either headphone type";
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (!["target-lab-trials", "target-lab-browser-reviews", "yinyang-sync-waiting-v1"].includes(event.key ?? "")) return;
      try {
        const reviews = moderationIndex(JSON.parse(localStorage.getItem("target-lab-browser-reviews") || "[]"));
        setTrials([...JSON.parse(localStorage.getItem("target-lab-trials") || "[]") as Trial[], ...waitingBrowserTrials()].filter(row=>reviews.get(`browser:${row.id}`)?.action!=="remove"));
      } catch { setTrials([]); }
    };
    window.addEventListener("storage",sync); return ()=>window.removeEventListener("storage",sync);
  }, []);
  function removePrivateTarget(row:Target){
    try{savePrivate(rows=>removeRow(rows,row.id));setRemovedLocalTarget(row);}catch{setMessage("Could not remove the local copy. Your target was kept.");}
  }
  function undoPrivateTargetRemoval(){
    if(!removedLocalTarget)return;
    try{
      savePrivate(rows=>rows.some(t=>t?.id===removedLocalTarget.id)?rows:[...rows,removedLocalTarget]);
      setRemovedLocalTarget(null);
    }catch{setMessage("Could not restore the local target. Try Undo again.");}
  }
  /**
   * False when this browser cannot keep the result. It then stays on the page only.
   * `late`: news about a result that is stored already, see `saveSentRow`. Sending it again does not answer the question that
   * Sync may be asking about it.
   */
  function saveTrial(row: Trial, late = false) {
    setTrials(current => late && !current.some(item => item.id === row.id) ? current : [...current.filter(item => item.id !== row.id), row]);
    try {
      if (late) {
        saveSentRow(localStorage, row);
        // If it cannot return to the list now, the next Sync check does it.
        void moveMissingRowsLocked(localStorage).catch(() => {});
        return true;
      }
      const stored = JSON.parse(localStorage.getItem("target-lab-trials") || "[]") as Trial[];
      localStorage.setItem("target-lab-trials", JSON.stringify([...stored.filter(item => item.id !== row.id), row]));
      return true;
    } catch { setStorageProblem(STORAGE_PROBLEM); return false; }
  }
  /** An unheard blind pair belongs to the headphones it was issued for, also while it waits behind Open. */
  const dropWaitingPair=useCallback(()=>{
    const page=storedPageState(), waiting=page.otherTest;
    if(page.testMode==="open" && waiting?.pair && !waiting.revealed)keep("target-lab-page-state",JSON.stringify({...page,otherTest:{...waiting,pair:null,trialId:null}}));
  },[keep]);
  /** Ends the round. With `headphones`, because those changed, Open keeps the two targets the listener chose. */
  const clearCurrentPair=useCallback(
    (headphones=false)=>{
      musicPanelRef.current?.stop();
      musicPanelRef.current?.reset();
      if(!headphones||testMode!=="open"){
        setPair(null);
        setTrialId(null);
      }
      if(headphones)dropWaitingPair();
      setPickA("");
      setPickB("");
      setHeard([0,0]);
      setRevealed(false);
      resetFeedback();
    },
    [testMode,resetFeedback,dropWaitingPair]
  );
  function showSavedMeasurements() { setMeasurementEditId(null); setSavedScrollRequest(value => value + 1); changeSection("measurements"); }
  useEffect(
    () => {
      if (tab === "measurements" && savedScrollRequest) {
        document.getElementById("saved-measurements")?.scrollIntoView({ behavior: scrollMotion(), block: "start" });
        // eslint-disable-next-line react-hooks/set-state-in-effect -- Reconcile browser restoration, selected setup and comparison validity; these guarded updates settle after the transition.
        setSavedScrollRequest(0);
      }
    },
    [tab, savedScrollRequest]
  );
  function chooseMeasurement(id: string) {
    const chosen=measurements.find(m=>m.id===id);
    if(!chosen)return;
    setHeadphoneType(chosen.type);
    setRankType(chosen.type);
    setMeasurementId(id);
    keep("target-lab-active-measurement",id);
    clearCurrentPair(true);
    setMessage("");
  }
  function clearMeasurement() {
    setMeasurementId("");
    keep("target-lab-active-measurement",null);
    clearCurrentPair(true);
    setMessage("");
  }
  function chooseHeadphoneType(type: "ie" | "oe") {
    setHeadphoneType(type);
    setRankType(type);
    setMeasurementId("");
    keep("target-lab-active-measurement",null);
    clearCurrentPair(true);
  }
  /** A test goes on with headphones this browser cannot save. The forms of the other tabs get the error and keep what was typed. */
  function saveMeasurements(change: (rows: HeadphoneMeasurement[]) => HeadphoneMeasurement[]) {
    let rows: HeadphoneMeasurement[];
    try {
      rows = changeStoredRows(MEASUREMENTS_KEY, stored => change(unsavedMeasurements.current.reduce(putRow, stored)));
      unsavedMeasurements.current = [];
    } catch {
      setStorageProblem(STORAGE_PROBLEM);
      if (tab !== "shootout") throw new Error("Browser storage is full or unavailable, so this was not saved.");
      rows = change(measurements);
      unsavedMeasurements.current = rows.filter(row => unsavedMeasurements.current.includes(row) || !measurements.includes(row));
    }
    setMeasurements(current => sameRows(current, usableRows(rows)));
  }
  function addMeasurement(row: HeadphoneMeasurement) {
    saveMeasurements(rows=>putRow(rows,row));
    setHeadphoneType(row.type);
    setRankType(row.type);
    setMeasurementId(row.id);
    keep("target-lab-active-measurement",row.id);
    clearCurrentPair(true);
  }
  function updateMeasurement(row: HeadphoneMeasurement) {
    let gone=false;
    saveMeasurements(rows=>{gone=!rows.some(item=>item?.id===row.id);return patchRow(rows,row.id,row);});
    if(gone){
      // The forms of the other tabs show the error and keep what was typed.
      if(tab!=="shootout")throw new Error(HEADPHONES_GONE);
      setMessage(HEADPHONES_GONE);
      return;
    }
    if(measurementId===row.id){setHeadphoneType(row.type);setRankType(row.type);clearCurrentPair(true);}
  }
  function setAutomaticMatchVisibility(ids: string[], visible: boolean) {
    const selected = new Set(ids);
    saveMeasurements(rows => rows.map(row => selected.has(row?.id) ? { ...row, hideAutomaticChannelMatch: visible ? undefined : true as const } : row));
  }
  function deleteMeasurement(id: string) {
    saveMeasurements(rows=>removeRow(rows,id));
    if(measurementId===id){
      setMeasurementId("");
      keep("target-lab-active-measurement",null);
      clearCurrentPair(true);
      setMessage("Select another headphone measurement before starting a test.");
    }
  }
  async function importCatalogMeasurement(entry: CatalogMeasurement) {addMeasurement(await importCatalogEntry(entry));}
  const selectedMeasurement=measurements.find(m=>m.id===measurementId);
  // The player starts a round over for other headphones. A new name or note, for example from Sync, does not make them others.
  // An answered pair keeps the headphones it was heard with until the next one, so its result and a description stay.
  const [playedMeasurement,setPlayedMeasurement]=useState(selectedMeasurement);
  if(playedMeasurement!==selectedMeasurement&&!(revealed&&playedMeasurement)&&!(playedMeasurement&&selectedMeasurement&&playedMeasurement.id===selectedMeasurement.id
    &&headphoneSound(playedMeasurement)===headphoneSound(selectedMeasurement)))setPlayedMeasurement(selectedMeasurement);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Reconcile browser restoration, selected setup and comparison validity; these guarded updates settle after the transition.
  useEffect(() => { if (selectedMeasurement) setHeadphoneType(selectedMeasurement.type); }, [selectedMeasurement]);
  useEffect(
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Reconcile browser restoration, selected setup and comparison validity; these guarded updates settle after the transition.
    () => { if (restored && !playedMeasurement && pair && testMode !== "open") clearCurrentPair(); },
    [restored, playedMeasurement, pair, testMode, clearCurrentPair]
  );
  useEffect(
    () => {
      if (!restored || !pair) return;
      const missing = targetsState === "ready" && pair.some(id => !testPool.some(target => target.id === id));
      // A pair this browser drew itself cannot be ranked. It is stale when sharing was turned on since it was stored.
      const unranked = voteDataAccepted !== null && testMode !== "open" && passageRequired && !sharedAdmin && !keepLocal && !trialId && !revealed;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Reconcile browser restoration, selected setup and comparison validity; these guarded updates settle after the transition.
      if (missing || unranked) clearCurrentPair();
    },
    [restored, pair, targetsState, testPool, voteDataAccepted, testMode, passageRequired, sharedAdmin, keepLocal, trialId, revealed, clearCurrentPair]
  );
  // Two tabs can hold the same stored pair. Once one of them has shown its names, the other must not vote on it blind.
  useEffect(() => {
    if (tab !== "shootout" || testMode === "open" || !pair || revealed) return;
    const answered = (event: StorageEvent) => {
      if (event.key !== "target-lab-page-state") return;
      try {
        const other = JSON.parse(event.newValue || "{}");
        if (other.revealed !== true || other.sessionId !== sessionId || !Array.isArray(other.pair) || other.pair.join() !== pair.join()) return;
      } catch { return; }
      clearCurrentPair();
      setMessage(PAIR_ANSWERED);
    };
    window.addEventListener("storage", answered); return () => window.removeEventListener("storage", answered);
  }, [tab, testMode, pair, revealed, sessionId, clearCurrentPair]);
  // Other tabs report a changed list with a storage event, Sync in this tab with an event of its own.
  useEffect(() => {
    const follow = (event: Event) => {
      const key = event instanceof StorageEvent ? event.key : null;
      if (key !== null && key !== MEASUREMENTS_KEY && key !== PRIVATE_TARGETS_KEY) return;
      let saved: HeadphoneMeasurement[], own: Target[];
      try {
        saved = usableRows(unsavedMeasurements.current.reduce(putRow, storedRows<HeadphoneMeasurement>(MEASUREMENTS_KEY)));
        own = usableRows(storedRows<Target>(PRIVATE_TARGETS_KEY));
      } catch { return; }
      setLocalTargets(current => sameRows(current, own));
      setMeasurements(current => sameRows(current, saved));
      const before = measurements.find(row => row.id === measurementId), after = saved.find(row => row.id === measurementId);
      if (!before || after && headphoneSound(after) === headphoneSound(before)) return;
      dropWaitingPair();
      if (tab !== "shootout" || !pair || revealed) return;
      clearCurrentPair(true);
      setMessage(HEADPHONES_CHANGED);
    };
    window.addEventListener("storage", follow); window.addEventListener("yinyang-data-changed", follow);
    return () => { window.removeEventListener("storage", follow); window.removeEventListener("yinyang-data-changed", follow); };
  }, [measurements, measurementId, tab, pair, revealed, clearCurrentPair, dropWaitingPair]);
  // A stored pair is shown once its targets are here.
  const shownPair = pair?.every(id => testPool.some(target => target.id === id)) ? pair : null;
  const enoughTargets = testPool.length >= 2, hasMeasurement = !!selectedMeasurement;
  // A start clears the pair. When it lands together with a pair chosen here, only the new session shows that another is needed.
  const localPairSession = sharedAdmin || keepLocal || !passageRequired || testMode === "open" ? sessionId : null;
  useEffect(() => {
    if (tab !== "shootout" || !restored || !selectedMeasurement || sessionExpired || sessionFinished || pair || testPool.length < 2) return;
    if (!canTest) return;
    if (testMode === "open") { setPair([openTargets[0].id, openTargets[1].id]); return; }
    if(sharedAdmin||keepLocal||!passageRequired){
      const first=Math.floor(Math.random()*testPool.length);
      const others=testPool.filter((_,index)=>index!==first);
      setTrialId(null);
      setPair([testPool[first].id,others[Math.floor(Math.random()*others.length)].id]);
      return;
    }
    let cancelled = false;
    async function issue() {
      let retryAt = 0, voterId: string;
      try { voterId = browserVoterId(); } catch { setPairProblem({ text: NO_VOTER_ID, retryAt, storage: true }); return; }
      try {
        const response = await fetch("/api/trials",
          {
            method:"POST",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify({
              voterId,
              testMode,
              headphoneType,
              voteDataNoticeVersion:VOTE_DATA_NOTICE_VERSION,
              autoEqCatalog:autoEqCatalogId
            }),
            signal:AbortSignal.timeout(15_000)
          }
        ).catch(() => { throw new Error(NO_ANSWER); });
        const result = await response.json().catch(() => ({})) as { trialId?: string; pair?: [string,string]; protocolVersion?: string; error?: string };
        if (cancelled) return;
        const wait = response.ok ? 0 : Number(response.headers.get("Retry-After"));
        if (wait > 0) retryAt = Date.now() + 1000 * wait;
        if (!response.ok || !result.trialId || !Array.isArray(result.pair)
          || result.pair.length !== 2) throw new Error(result.error ?? "Could not start a ranked pairing.");
        if (result.protocolVersion !== LEVEL_MATCHED_LISTENING_PROTOCOL) throw new Error("Could not start a pairing with the selected listening protocol.");
        setTrialId(result.trialId); setPair(result.pair);
        setMessage(current => current === PAIR_ANSWERED || current === HEADPHONES_CHANGED ? current : "");
      } catch (error) { if (!cancelled) setPairProblem({ text: error instanceof Error ? error.message : "Could not start a ranked pairing.", retryAt }); }
    }
    void issue();
    return () => { cancelled = true; setPairProblem(null); };
  },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- A refreshed target list or an edited measurement must not ask the server for a second pair.
    [
      tab,
      restored,
      hasMeasurement,
      enoughTargets,
      pair,
      pairRequest,
      testMode,
      headphoneType,
      sessionExpired,
      sessionFinished,
      canTest,
      keepLocal,
      passageRequired,
      sharedAdmin,
      localPairSession
    ]
  );
  function retryPair() {
    nextComparisonFocusPending.current=true;
    setMessage("");
    setPairRequest(value=>value+1);
  }
  function nextPair() {
    if(sessionExpired||sessionFinished||!requireMeasurement())return;
    if(testMode==="open"){advancePair();return;}
    requestSoundCheck(advancePair);
  }
  function advancePair() {
    touchBlind();
    const choices: [string,string][]=[];
    const pool=testPool;
    for(let i=0;i<pool.length;i++)for(let j=i+1;j<pool.length;j++){
      const ids: [string,string]=[pool[i].id,pool[j].id];
      if(!pair||!ids.every(id=>pair.includes(id)))choices.push(ids);
    }
    if(!choices.length && pair)choices.push(testMode === "open" ? [pair[1],pair[0]] : pair);
    const chosen: [string,string]=testMode!=="open" && sessionTrials.length>=1 && Math.random()<.15
      ? (()=>{const id=pool[Math.floor(Math.random()*pool.length)].id;return [id,id] as [string,string];})()
      : choices[Math.floor(Math.random()*choices.length)];
    if (!chosen) return;
    nextComparisonFocusPending.current=true;
    if (testMode === "open") { applyOpenPair(chosen);return; }
    setPair(null);
    setTrialId(null);
    setHeard([0,0]);
    resetFeedback();
    setRevealed(false);
    setMessage("");
    musicPanelRef.current?.stop();
  }
  function applyOpenPair(next: [string, string]) {
    setPair(next);
    setPickA(next[0]);
    setPickB(next[1]);
    resetFeedback();
    setHeard([0,0]);
    setRevealed(false);
    setMessage("");
  }
  function randomOpenPair(): [string,string] | null {
    const currentA=pickA||pair?.[0],currentB=pickB||pair?.[1];
    const options: [string,string][]=[];
    for(const a of openTargets)for(const b of openTargets)if(a.id!==b.id&&a.id!==currentA&&b.id!==currentB)options.push([a.id,b.id]);
    return options.length ? options[Math.floor(Math.random()*options.length)] : null;
  }
  function flashApplyNotice(kind: "selected" | "random") {
    const id=Date.now()+Math.random();
    setApplyNotice({kind,id});
    window.setTimeout(()=>setApplyNotice(current=>current?.id===id?null:current),4200);
  }
  function randomizeDraftBoth() {const next=randomOpenPair();if(!next)return;setPickA(next[0]);setPickB(next[1]);setMessage("");}
  function randomizeAndCompare() {const next=randomOpenPair();if(!next)return;applyOpenPair(next);flashApplyNotice("random");}
  function onMusicPlayback(playing:boolean){
    setMusicPlaying(playing);
    if(playing)setMusicWasPlayed(true);
    if(playing&&!autoCollapseSetupRef.current){autoCollapseSetupRef.current=true;setSetupCollapsed(true);}
  }
  function toggleSetup(){autoCollapseSetupRef.current=true;setSetupCollapsed(value=>!value);}
  async function listenToSide(side: 0 | 1) {
    if (!sourceCurves.ready) return;
    if (!requireMeasurement()) return;
    if (!skipSoundPromptRef.current) {
      requestSoundCheck(() => { void listenToSide(side); });
      return;
    }
    touchBlind();
    setMessage("");
    // The player owns source and playback errors. A cancelled/superseded
    // request also returns false, so it must not trigger missing-file guidance.
    await musicPanelRef.current?.listen(side);
  }
  function onComparisonShortcut(side: 0 | 1) {
    if (tab !== "shootout" || modePreview || sessionExpired || sessionFinished || !pair || testPool.length < 2) return;
    return listenToSide(side);
  }
  async function switchSide() {await listenToSide(listenSide===0?1:0);}
  async function listenToPassage() {
    if (!sourceCurves.ready || !requireMeasurement() || !pair || busy || revealed) return;
    if (!skipSoundPromptRef.current) { requestSoundCheck(() => { void listenToPassage(); }); return; }
    touchBlind();
    setMessage("");
    await musicPanelRef.current?.playPassage();
  }

  const passageQualified=heard[0]>=5&&heard[1]>=5&&commonHeard>=5;
  const voteHold = !sourceCurves.ready
    ? sourceCurves.error ? "Load the sounds again to vote." : "Loading the sounds…"
    : passageRequired && testMode !== "open" && !sharedAdmin && !keepLocal && !trialId ? "Preparing the next blind comparison…" : undefined;
  const voteLocked = !!voteHold || (passageRequired && !passageQualified);
  async function vote(i: number) {
    if (!canTest) {setReviewVoteData(true);return;}
    if (!requireMeasurement()) return;
    touchBlind();
    if (!sourceCurves.ready || !pair || busy || revealed || sessionExpired || sessionFinished
      || (passageRequired && testMode !== "open" && !sharedAdmin && !keepLocal && !trialId)) return;
    const elapsed=musicPanelRef.current?.heard() ?? [0,0];
    if (!headphoneType) { setMessage("Choose In-Ear or Over-Ear before saving your comparison."); return; }
    if (passageRequired && (elapsed[0] < 5 || elapsed[1] < 5)) {
      setMessage("Listen to at least 5 seconds of A and B before choosing.");
      return;
    }
    if (passageRequired && testMode !== "open" && musicPanelRef.current?.isHashing()) { setMessage("Checking your music file on this device. Please wait…"); return; }
    if(passageRequired && (musicPanelRef.current?.snapshot()?.overlapSeconds||0)<5){
      setMessage("Replay the same passage under A and B until at least 5 seconds overlap.");
      return;
    }
    const selected = pair.map(id => playbackTargets.find(t => t.id === id));
    const played=musicPanelRef.current?.finish();
    // Without permission for song details, nothing that names the song or its file is sent. The result in this browser keeps the title.
    const context=played&&!played.consent
      ? {...played,songTitle:undefined,songArtist:undefined,songAlbum:undefined,recordingId:undefined,sha256:undefined,audioFormat:undefined,sampleRate:undefined,bitrate:undefined,duration:undefined}
      : played;
    if (levelMatchPassage && !context?.passageLevelMatch) {
      setMessage("Play both sides of the level-matched passage before voting.");
      return;
    }
    const feedbackId = openFeedbackId(), completedRunId = testMode === "open" ? feedbackId : crypto.randomUUID();
    // Open's targets and the headphones can change while an answer is on its way. It is only shown under the pair it is about.
    const round = openFeedbackIdRef.current, sameRound = () => openFeedbackIdRef.current === round;
    const report = (text: string) => { if (sameRound()) setMessage(text); };
    const catchTrial=pair[0]===pair[1];const eqFits=context?.eqFits ?? [];
    const trial = (recorded: boolean, researchRecorded = false): Trial => ({
      id:completedRunId,
      adminTestOnly:sharedAdmin,
      serverTrialId:trialId || undefined,
      result:i===2?"tie":i===0?"a":"b",
      catchTrial,
      sessionId:testMode!=="open"?sessionId:undefined,
      createdAt:Date.now(),
      pair,
      pairNames:[selected[0]?.name||"A",selected[1]?.name||"B"],
      winnerId:i===2?"":pair[i],
      winnerName:i===2?"Tie":selected[i]?.name||"",
      loserName:i===2?"":selected[1-i]?.name||"",
      recorded,
      researchRecorded,
      matchedPassageRequired:passageRequired,
      matchedPassage:(context?.heardA||0)>=5&&(context?.heardB||0)>=5&&(context?.overlapSeconds||0)>=5,
      mode:testMode,
      reasonSide:"a",
      reasonTags:[],
      otherReason:"",
      type:headphoneType||"unknown",
      measurementId:selectedMeasurement?.id,
      measurementName:selectedMeasurement?.name||null,
      device:selectedMeasurement?.device||null,
      rig:selectedMeasurement?.rig||null,
      heardA:context?.heardA||0,
      heardB:context?.heardB||0,
      overlapSeconds:context?.overlapSeconds||0,
      songTitle:played?.songTitle||"",
      eqFits
    });
    // Completing a comparison and publishing a ranked vote are separate outcomes.
    // Keep the answer and reveal the targets even when either write is unavailable.
    const kept = saveTrial(trial(false)), place = kept ? "My results" : "this page only";
    setSelectedChoice(i);setRevealed(true);
    if(sharedAdmin){
      try { saveAdminTestRecord("comparison",trial(false)); } catch { setStorageProblem(STORAGE_PROBLEM); }
      setMessage(`Private test only · saved ${kept ? "in this browser" : "to this page only"}. No research or public-ranking submission was made.`);
      return;
    }
    if (keepLocal) { setMessage(`Saved ${kept ? "in this browser only" : "to this page only"}. Nothing was shared.`); return; }
    if (testMode === "open" && selected.some(target => target?.status !== "approved")) {
      setMessage(
        `Private-target comparison saved ${kept ? "only to My results in this browser" : "to this page only"}. It was not submitted to owner research or public rankings.`
      );
      return;
    }

    const ranked = passageRequired && testMode !== "open" && i !== 2 && !catchTrial && selected.every(target => target?.status === "approved");
    const participantId = () => voter ??= browserVoterId();
    let voter: string | undefined, runBody: object | undefined, run: Sent | undefined, voteUnanswered = false;
    /** Nothing answered, or the server failed. A refusal is an answer, so the same request would only be refused again. */
    const unanswered = (sent: Sent) => !sent.ok && (sent.status === 0 || sent.status >= 500);
    /** 503 comes from the site itself, for example during maintenance, and says why. */
    const unconfirmed = (sent: Sent) => sent.status === 503 && sent.answer.error
      ? `${sent.answer.error} Your choice may not have been counted yet. Send it again later.`
      : "The server could not confirm it, so your choice may not have been counted yet. Check your connection, then send it again.";
    const deliver = async (again: boolean) => {
      const lost = await submit(again);
      // While it is sent the button stays, so the keyboard keeps its place.
      if (sameRound()) setSendAgain(lost ? () => () => deliver(true) : null);
    };
    /** Sends what the server has not confirmed. True if there was no answer, so that the listener can send it again. */
    const submit = async (again: boolean): Promise<boolean | void> => {
      if (again) setMessage("");
      setBusy(true);
      // If the answer is lost, Sync has to know that the server may hold this result.
      if (!run?.ok) saveTrial({ ...trial(false), sent: true }, kept);
      try {
        if (!run?.ok) run = await sendComparison("/api/listening-runs", runBody ??= {
          id: completedRunId,
            voterId: participantId(),
            trialId: testMode === "open" || !passageRequired ? null : trialId,
            testMode,
            headphoneType,
          targetAId: pair[0], targetBId: pair[1], targetAName: selected[0]?.name ?? "", targetBName: selected[1]?.name ?? "",
          measurementId: selectedMeasurement?.id ?? null, result: i === 2 ? "tie" : i === 0 ? "a" : "b",
          intervals: context?.intervals ?? [],
            matchedPassageRequired:passageRequired,
            rankFreeListening:!passageRequired && testMode!=="open",
          researchContext:{targetVersions:await Promise.all(selected.map(t=>t?curveVersion(t.points):null)),rig:selectedMeasurement?.rig,measurementType:selectedMeasurement?.type,measurementName:selectedMeasurement?.name,measurementDevice:selectedMeasurement?.device,eqFits,passageLevelMatch:context?.passageLevelMatch,normalizationStatus:context?.normalizationStatus,loudnessTarget:context?.loudnessTarget,recordingId:context?.recordingId,ownDownvoteSkips:context?.ownDownvoteSkips,songChoice:context?.songChoice,earSetup:context?.earSetup,
            sha256:context?.sha256,
            audioFormat:context?.audioFormat,
            sampleRate:context?.sampleRate,
            bitrate:context?.bitrate,
            duration:context?.duration
          },
          shareSong: context?.consent === true,
            songTitle: context?.songTitle,
            songArtist: context?.songArtist,
            songAlbum: context?.songAlbum,
            recordingId: context?.recordingId,
          voteDataNoticeVersion: VOTE_DATA_NOTICE_VERSION,
        });
      } catch (error) { run = { ok: false, status: 400, repeated: false, lost: false, answer: { error: error instanceof Error ? error.message : undefined } }; }
      const runProblem = `Comparison saved to ${kept ? "My results in this browser" : place}. ${unanswered(run)
        ? unconfirmed(run)
        : `Research submission failed: ${run.answer.error ?? "Listening record could not be saved."}`}`;
      if (run.ok) {
        if (sameRound()) setResearchComparisonId(completedRunId);
        saveTrial(trial(false, true), kept);
      // Refused at the first try: it never arrived.
      } else if (!again && !run.repeated && !unanswered(run)) saveTrial(trial(false), kept);
      setBusy(false);
      // A server error does not say whether the record was saved. The vote settles it: it is refused without the record.
      if (!run.ok && !(ranked && run.status >= 500)) { report(runProblem); return unanswered(run); }
      if (!passageRequired && testMode === "open") {
        report(`Open comparison saved to ${place} and private owner research.`);
        return;
      }
      if (!passageRequired) {
        report(run.answer.countedInFreeListening
          ? `Comparison saved to ${place} and counted toward the Free Listening ranking.`
          : `Free-listening comparison saved to ${place} and research.`);
        if (run.answer.countedInFreeListening) void refresh(true);
        return;
      }
      if (testMode === "open") {
        if (selected.every(target => target?.status === "approved")) {
          setBusy(true); report("");
          try {
            const sent=await sendComparison("/api/comparison-choices",{
              comparisonId:completedRunId,
              participantId:participantId(),
              testMode:"open",
              headphoneType,
              targetAId:pair[0],
              targetBId:pair[1],
              result:i===2?"tie":i===0?"a":"b",
              shareSong:context?.consent===true,
              songTitle:context?.songTitle,
              songArtist:context?.songArtist,
              songAlbum:context?.songAlbum,
              voteDataNoticeVersion:VOTE_DATA_NOTICE_VERSION
            });
            report(
              sent.ok || (again || sent.repeated) && sent.status === 409 && sent.answer.error?.includes("already saved")
                ? `Open comparison saved to ${place} and private owner research. Public rankings are unchanged.`
                : `Open comparison saved to ${place}; private research submission could not be saved.${unanswered(sent) ? " Check your connection, then send it again." : ""}`
            );
            return unanswered(sent);
          } catch { report(`Open comparison saved to ${place}; private research submission could not be saved.`); }
          finally { setBusy(false); }
        } else report(`Private-target comparison saved ${kept ? "only to My results in this browser" : "to this page only"}.`);
        return;
      }
      if (selected.some(t => t?.status !== "approved") || i === 2 || catchTrial) {
        report(
          catchTrial
            ? `Same-filter check saved. ${i === 2 ? "Tie was the expected answer." : "Your answer is kept as a diagnostic; it does not weight your other preferences."}`
            : i === 2
              ? `Tie saved to ${place} and counted on the leaderboard as half a preference for each target.`
              : `Private-target comparison saved to ${place}.`
        );
        void refresh(true);
        return;
      }
      setBusy(true); report("");
      try {
      const voterId = participantId();
      const sent = await sendComparison("/api/votes",
        {
            winnerId: pair[i],
            loserId: pair[1-i],
            voterId,
            trialId,
            testMode,
            headphoneType,
            reasonSide:"a",
            reasonTags:[],
            otherReason:"",
            ...(testMode === "blind"
              ? {
                songTitle: context?.songTitle,
                songArtist: context?.songArtist,
                songAlbum: context?.songAlbum,
                recordingId: context?.recordingId
              }
              : context?.consent ? context : {}),
            intervals: context?.intervals ?? [],
            heardA: context?.heardA,
            heardB: context?.heardB,
            voteDataNoticeVersion:VOTE_DATA_NOTICE_VERSION
        }
      );
      // "Already submitted" after an earlier vote of this round had no answer means that it was saved and only its answer was missing.
      if (!sent.ok && !((voteUnanswered || sent.repeated) && sent.status === 409 && sent.answer.error?.includes("already been submitted"))) {
        voteUnanswered ||= unanswered(sent);
        // Without its listening record a vote is refused. Sending both again helps then. Any other refusal is final.
        const recordMissing = !run.ok && sent.status === 409 && !!sent.answer.error?.includes("listening record is required");
        report(recordMissing ? runProblem : unanswered(sent)
          ? `Comparison saved to ${place}. ${unconfirmed(sent)}`
          : `Comparison saved to ${place}. Public ranking unchanged: ${sent.answer.error ?? "Vote failed."}`);
        return unanswered(sent) || recordMissing;
      }
      if (sameRound()) setResearchComparisonId(completedRunId);
      saveTrial(trial(true, true), kept);
      report(`Comparison counted toward the leaderboard and saved to ${place}.`);
      void refresh(true);
      } finally {
        setBusy(false);
      }
    };
    await deliver(false);
  }
  async function upload(e: React.FormEvent) {
    e.preventDefault(); setMessage(""); setUploadProblem("");
    try {
      if (screenTargetName(name).blocked) throw Error("Choose a target name without profanity or abusive language.");
      const points = parseCurve(csv, true, true);
      const matches = compareTargets(name, points, allTargets);
      if (curveKind === "preference"
        && !targets.some(target => target.id === parentTargetId)) throw Error("Select the available target your preference curve is based on.");
      const row: Target = {
        adminTestOnly:sharedAdmin,
        id: crypto.randomUUID(),
        name:name.trim(),
        creator:creator.trim(),
        description:description.trim(),
        curveKind,
        parentTargetId:curveKind === "preference" ? parentTargetId : null,
        points,
        measurement:null,
        referenceSystem:referenceSystem.trim()||"Unknown",
        submissionKind,
        visibility:sharedAdmin?"private":targetVisibility,
        rating:1500,
        wins:0,
        losses:0,
        status:"local"
      };
      if (!row.name || !row.creator) throw Error("Name and creator are required.");
      const reference = allTargets[0];
      if(sharedAdmin)saveAdminTestRecord("target",row);
      savePrivate(rows=>[...rows,row]);
      if(row.visibility==="public")void submitTarget(row);
      beginTestMode("open");
      if (reference) applyOpenPair([row.id, reference.id]);
      setName("");
        setDescription("");
        setCurveKind("original");
        setParentTargetId("");
        setCsv("");
        setFileName("");
        setTargetVisibility("private");
        changeSection("shootout");
      setMessage(
        row.visibility==="public"
          ?"Target ready for Open comparison. Sending it to the owner for public review; only you and the site owner can see it until approved."
          :matches.length
            ? `Private target ready. Possible ${matches.map(x => `${x.kind} with ${x.name}`).join("; ")}. Owner review is required for rankings.`
            : "Private target ready for Open comparison. Owner review is required for rankings."
      );
    } catch(error) {setUploadProblem(error instanceof Error ? error.message : "Upload failed.");}
  }
  async function submitTarget(row: Target) {
    if(sharedAdmin){
      saveAdminTestRecord("target",row);
      setMessage("Admin test target saved privately. It was not submitted for public approval.");
      return;
    }
    if(!submissionsEnabled){
      setMessage("Sharing a target for review needs your data agreement. Review it, then submit again.");
      setReviewVoteData(true);
      return;
    }
    if (screenTargetName(row.name).blocked) { setMessage("Choose a target name without profanity or abusive language."); return; }
    const matches=compareTargets(row.name,row.points,allTargets.filter(t=>t.id!==row.id && t.points.length>1));
    if(matches.length
      && !window.confirm(`Possible duplicate or similar target: ${matches.map(x=>`${x.kind} with ${x.name}`).join("; ")}. Submit for manual owner review?`)) return;
    setBusy(true);
    try {
      const r=await fetch("/api/targets",
        {
          method:"POST",
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify({
            name:row.name,
            creator:row.creator,
            description:row.description,
            curveKind:row.curveKind ?? "original",
            parentTargetId:row.parentTargetId ?? null,
            measurement:row.measurement,
            referenceSystem:row.referenceSystem??"Unknown",
            submissionKind:row.submissionKind??"target",
            visibility:"public",
            csv:row.points.map(p=>p.join(",")).join("\n")
          })
        }
      );
      const result=await r.json() as { error?: string; id?: string };if(!r.ok || !result.id)throw Error(result.error||"Submission failed.");
      savePrivate(rows=>patchRow(rows,row.id,{status:"pending",visibility:"public",submissionId:result.id}));
      setMessage("Submitted for owner review. No votes on this curve are collected until approval.");
    } catch(error) {setMessage(error instanceof Error?error.message:"Submission failed.");} finally {setBusy(false);}
  }
  /** Read the participant's removal requests; a request the owner carried out returns that target to a private, local-only copy. */
  async function loadRemovals() {
    try {
      const r = await fetch("/api/targets/removal-request", { cache: "no-store" });
      if (!r.ok) return;
      const result = await r.json() as { requests?: { id: string; targetId: string; status: "pending" | "done" | "declined" }[] };
      const rows = result.requests ?? [];
      setRemovalRequests(rows);
      const removed = new Set(rows.filter(row => row.status === "done").map(row => row.targetId));
      savePrivate(saved => saved.map(t => t?.status === "pending" && t.submissionId && removed.has(t.submissionId)
        ? { ...t, status: "local", visibility: "private", submissionId: undefined }
        : t));
    } catch { /* The list is a convenience; the buttons still work without it. */ }
  }
  async function requestRemoval(row: Target) {
    if (!row.submissionId) return;
    if (!window.confirm(
      `Ask the owner to remove "${row.name}" from public rankings? The owner decides. Your private copy stays on this device either way.`
    )) return;
    setBusy(true);
    try {
      const r = await fetch("/api/targets/removal-request",
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: row.submissionId }) }
      );
      const result = await r.json().catch(() => ({})) as { error?: string };
      if (!r.ok) throw Error(result.error || "The request could not be sent.");
      await loadRemovals();
      setMessage("Removal requested. The owner will review it; the target stays public until then.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "The request could not be sent."); } finally { setBusy(false); }
  }
  async function cancelRemoval(requestId: string) {
    setBusy(true);
    try {
      const r = await fetch("/api/targets/removal-request",
        { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: requestId }) }
      );
      const result = await r.json().catch(() => ({})) as { error?: string };
      if (!r.ok) throw Error(result.error || "The request could not be cancelled.");
      await loadRemovals();
      setMessage("Removal request cancelled.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The request could not be cancelled.");
    } finally { setBusy(false); }
  }
  async function withdrawTarget(row: Target) {
    if (!row.submissionId) return;
    if (!window.confirm(
      `Withdraw "${row.name}" from public review? It goes back to a private target on this device; nothing is deleted from your browser.`
    )) return;
    setBusy(true);
    try {
      const r = await fetch("/api/targets",
        { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: row.submissionId }) }
      );
      const result = await r.json().catch(() => ({})) as { error?: string };
      if (!r.ok) throw Error(result.error || "Withdrawal failed.");
      savePrivate(rows => patchRow(rows, row.id, { status: "local", visibility: "private", submissionId: undefined }));
      setMessage("Submission withdrawn. The target is private again and was removed from the owner's review queue.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Withdrawal failed."); } finally { setBusy(false); }
  }
  /* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
  useEffect(() => {
    if (!restored || !canTest) return;
    const pending = takePendingStart();
    if (pending) startTestMode(pending);
  }, [restored, canTest]);
  /* eslint-enable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
  // The fetch resolves asynchronously; setState happens after the response, not synchronously in the effect.
  /* eslint-disable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
  useEffect(() => { if (tab === "upload" && voteDataAccepted === true) void loadRemovals(); }, [tab, voteDataAccepted]);
  /* eslint-enable react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
  return {
    canTest,
    keepLocal,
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
    choicesState,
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
    keepCurrentTest,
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
    // A no holds for a choice that was not confirmed yet, too: it is not offered for sending any more.
    message: keepLocal && sendAgain ? NOT_SENT_AGAIN : message,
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
    openInstead,
    openTargets,
    pair: shownPair,
    pairProblem,
    pairRequest,
    parentTargetId,
    passageQualified,
    passageRequired,
    pendingSoundAction,
    pickA,
    pickB,
    playbackTargets,
    playedMeasurement,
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
    retryChoices,
    retryPair,
    retryPairButton,
    retryTargets,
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
    retrySourceCurves,
    retryCurvesButton,
    sendAgain: !keepLocal && sendAgain && (() => { touchBlind(); void sendAgain(); }),
    startNewBlindTest,
    startTestMode,
    storageProblem,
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
    targetsState,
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
  };
}

export { type Ranked, type RankingsView, type Tab, type Target };
