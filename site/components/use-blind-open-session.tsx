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

import { deleteBrowserTrial } from "@/lib/browser-data";

import { type Trial } from "@/components/results-profile";
import { importCatalogEntry } from "@/lib/public-measurements";
import { sharingAnswer, SHARING_ANSWERED } from "@/lib/sharing-choice";
import { VOTE_DATA_NOTICE_VERSION } from "@/lib/vote-data-notice";
import { ACTIVITY_MONITORING_NOTICE_VERSION } from "@/lib/activity-monitoring";
import { LEVEL_MATCHED_LISTENING_PROTOCOL } from "@/lib/listening-protocol";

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

function browserVoterId() {
  let id = localStorage.getItem("target-lab-voter");
  if (!id) { id = crypto.randomUUID(); localStorage.setItem("target-lab-voter", id); }
  return id;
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
  const lastHeardRef = useRef<[number,number]>([0,0]);
  const [sessionNow, setSessionNow] = useState(0);
  const [targets, setTargets] = useState<Target[]>([]);
  const [localTargets, setLocalTargets] = useState<Target[]>([]);
  const [targetEditorOpen, setTargetEditorOpen] = useState(false);
  const targetAddButtonRef = useRef<HTMLButtonElement>(null);
  const targetNameInputRef = useRef<HTMLInputElement>(null);
  function openTargetEditor() {setTargetEditorOpen(true);window.requestAnimationFrame(()=>targetNameInputRef.current?.focus());}
  function closeTargetEditor() {setTargetEditorOpen(false);window.requestAnimationFrame(()=>targetAddButtonRef.current?.focus());}

  const [targetVisibility,setTargetVisibility]=useState<"private"|"public">("private");
  const [removalRequests,setRemovalRequests]=useState<{id:string;targetId:string;status:"pending"|"done"|"declined"}[]>([]);
  const [removedLocalTarget,setRemovedLocalTarget] = useState<Target|null>(null);
  const [measurements, setMeasurements] = useState<HeadphoneMeasurement[]>([]);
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
  useEffect(() => {
    const reload = () => setChoicesVersion(value => value + 1);
    window.addEventListener(SHARING_ANSWERED, reload);
    return () => window.removeEventListener(SHARING_ANSWERED, reload);
  }, []);
  const savingDataChoices = false;
  const [, setDataChoicesError] = useState("");
  function closeVoteData() {
    if (savingDataChoices) return;

    setDataChoicesError("");
    setReviewVoteData(false);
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
      sessionStorage.removeItem("target-lab-sound-check-acknowledged");
    }
    if (skipSoundPromptRef.current) { action(); return; }
    pendingSoundAction.current=action;
    setDontShowSoundPrompt(false);
    setSoundPrompt(true);
  }
  function acknowledgeSoundCheck() {
    skipSoundPromptRef.current=true;
    sessionStorage.setItem("target-lab-sound-check-acknowledged", "true");
    if (dontShowSoundPrompt) {
      neverSoundPromptRef.current=true;
      localStorage.setItem("target-lab-sound-check-skip", "true");
    } else {neverSoundPromptRef.current=false;localStorage.removeItem("target-lab-sound-check-skip");}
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
    setShowCurves(current => { localStorage.setItem("target-lab-show-curves", String(!current)); return !current; });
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
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(
    ()=>{
      if(revealed&&!busy
        &&(document.activeElement===document.body
          ||document.activeElement?.closest(".shootout-ballot, [data-ballot]")))continueButton.current?.focus();
    },
    [revealed,busy]
  );
  useEffect(()=>{
    if(!nextComparisonFocusPending.current||revealed||!pair)return;
    nextComparisonFocusPending.current=false;
    if(tab==="shootout"&&document.activeElement===document.body)focusComparisonPlayback(document);
  },[pair,revealed,tab]);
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
  const refresh=useCallback(async()=>{
    setResearchLoading(true);setResearchError("");
    try {
      const r = await fetch("/api/targets", { cache: "no-store" });
      if (!r.ok) throw new Error("Could not load targets.");
      const approved: Target[] = await r.json();
      setTargets([...approved, ...autoEqPickerTargets]);
      setLocalTargets(current => {
        const next=current.filter(t=>!approved.some(a=>a.id===t.submissionId));
        if(next.length!==current.length)localStorage.setItem("target-lab-private-targets",JSON.stringify(next));
        return next;
      });
      const suggestionsResponse = await fetch("/api/suggestions", { cache: "no-store" });
      if (suggestionsResponse.ok) setSuggestions(await suggestionsResponse.json());
      const researchResponse = await fetch("/api/research", { cache: "no-store" });
      if (!researchResponse.ok) throw new Error("Research results could not be loaded. Your saved comparisons are unchanged.");
      setResearch(await researchResponse.json());
    }
    catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not load targets.");
      setResearchError("We couldn’t load current research results. Try again; your saved comparisons are unchanged.");
    } finally {setResearchLoading(false);}
  }, []);
  useEffect(
    ()=>{
      const refreshErased=()=>{void refresh();};
      window.addEventListener("yinyang-server-erased",refreshErased);
      return()=>window.removeEventListener("yinyang-server-erased",refreshErased);
    },
    [refresh]
  );
  useEffect(() => {
    neverSoundPromptRef.current=localStorage.getItem("target-lab-sound-check-skip") === "true";
    skipSoundPromptRef.current=neverSoundPromptRef.current || sessionStorage.getItem("target-lab-sound-check-acknowledged") === "true";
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
      choicesLoaded.current=true;setVoteDataAccepted(accepted);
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
          setKeepLocal(sharingAnswer(null)==="declined");
        }
        setDataChoicesError("Your saved choices could not be refreshed. Close and reopen this window to retry, or open My Data.");
      })
      .finally(()=>{window.clearTimeout(timeout);});
    return ()=>{live=false;controller.abort();window.clearTimeout(timeout);};
  }, [reviewVoteData, choicesVersion]);
  useEffect(
    () => {
      try {
        const saved=JSON.parse(localStorage.getItem("target-lab-page-state") || "{}");
        // eslint-disable-next-line react-hooks/set-state-in-effect -- Reconcile browser restoration, selected setup and comparison validity; these guarded updates settle after the transition.
        if(typeof saved.researchPassageRequired==="boolean")setResearchPassageRequired(saved.researchPassageRequired);
        if(typeof saved.openPassageRequired==="boolean")setOpenPassageRequired(saved.openPassageRequired);
        if (typeof saved.setupCollapsed === "boolean") setSetupCollapsed(saved.setupCollapsed);
        if (["blind","bring","open"].includes(saved.testMode)) setTestMode(saved.testMode);
        if (["blind","bring"].includes(saved.researchSource))setLastResearchSource(saved.researchSource);else if(["blind","bring"].includes(saved.testMode))setLastResearchSource(saved.testMode);
        if (isLoudnessTarget(saved.loudnessTarget)
          && (saved.loudnessTarget !== "-16" || saved.loudnessDefault === "max")) setLoudnessTarget(saved.loudnessTarget);
        if (localStorage.getItem("target-lab-ranking-layout-v2") && ["random","bring","all","verified"].includes(saved.rankMode)) setRankMode(saved.rankMode); else setRankMode("all");
        localStorage.setItem("target-lab-ranking-layout-v2", "true");
        if (["ie","oe"].includes(saved.rankType)) setRankType(saved.rankType);
        if (["ie","oe"].includes(saved.headphoneType)) setHeadphoneType(saved.headphoneType);
        const expired=saved.testMode!=="open" && saved.sessionFinished!==true && Array.isArray(saved.pair)
          && (typeof saved.lastActiveAt!=="number" || Date.now()-saved.lastActiveAt>=600000 || saved.sessionExpired===true);
        setSessionId(typeof saved.sessionId==="string" && saved.sessionId ? saved.sessionId : crypto.randomUUID());
        setSessionFinished(saved.sessionFinished===true);
        if (expired) {setPair(null);setSessionExpired(true);} else if (Array.isArray(saved.pair) && saved.pair.length===2
          && saved.pair.every((id: unknown)=>typeof id==="string")
          && (saved.testMode==="open"
            || (typeof saved.trialId==="string" && (saved.trialProtocol===LEVEL_MATCHED_LISTENING_PROTOCOL || saved.revealed===true)))) {
            setPair(saved.pair);
            setTrialId(typeof saved.trialId==="string"?saved.trialId:null);
          }
        setRevealed(!expired && saved.revealed===true);
        const activity=typeof saved.lastActiveAt==="number"?saved.lastActiveAt:Date.now();
        lastActivityRef.current=activity;
        lastPersistedRef.current=activity;
        setLastActivity(activity);
        setSessionNow(Date.now());
      } catch {}
      try { setLocalTargets(JSON.parse(localStorage.getItem("target-lab-private-targets") || "[]")); } catch { setLocalTargets([]); }
      try { setMeasurements(JSON.parse(localStorage.getItem("target-lab-measurements") || "[]")); } catch { setMeasurements([]); }
      try {
        const browserReviews = moderationIndex(JSON.parse(localStorage.getItem("target-lab-browser-reviews") || "[]"));
        setTrials((JSON.parse(localStorage.getItem("target-lab-trials") || "[]") as Trial[]).filter(row => browserReviews.get(`browser:${row.id}`)?.action !== "remove"));
      } catch { setTrials([]); }
      setMeasurementId(localStorage.getItem("target-lab-active-measurement") || "");
      setShowCurves(localStorage.getItem("target-lab-show-curves") === "true");
      const routeParams=new URLSearchParams(window.location.search);
      const routeTab=routeParams.get("tab");
      if(routeTab && ["shootout","rankings","music","upload","measurements","profile","eqs"].includes(routeTab))setTab(routeTab as Tab);
      if(routeTab==="measurements"&&window.location.hash==="#saved-measurements")setSavedScrollRequest(value=>value+1);
      const routeMode=routeParams.get("mode");
      if(routeMode && ["blind","bring","open"].includes(routeMode)){
        let storedMode="";
        try{storedMode=JSON.parse(localStorage.getItem("target-lab-page-state")||"{}").testMode;}catch{}
        if(routeMode!==storedMode)beginTestMode(routeMode as "blind"|"bring"|"open");
        setTab("shootout");
      }
      setRestored(true);
      void refresh();
    },
    [beginTestMode,refresh]
  );
  useEffect(
    () => {
      if (restored) localStorage.setItem(
        "target-lab-page-state",
        JSON.stringify({
          tab,
          testMode,
          researchPassageRequired,
          openPassageRequired,
          researchSource:lastResearchSource,
          setupCollapsed,
          loudnessTarget,
          loudnessDefault:"max",
          rankMode,
          rankType:rankType==="all"?undefined:rankType,
          headphoneType,
          pair,
          trialId,
          trialProtocol:trialId ? LEVEL_MATCHED_LISTENING_PROTOCOL : undefined,
          revealed,
          lastActiveAt:lastActivity,
          sessionExpired,
          sessionId,
          sessionFinished
        })
      );
    },
    [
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
      revealed,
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
  const touchBlind=useCallback(()=>{
    if (testMode === "open" || sessionExpired || sessionFinished || !pair) return;
    const now=Date.now();lastActivityRef.current=now;
    if (now-lastPersistedRef.current>=1000) {lastPersistedRef.current=now;setLastActivity(now);}
  },[testMode,sessionExpired,sessionFinished,pair]);
  function handleHeard(next: [number,number]) {
    const previous=lastHeardRef.current;lastHeardRef.current=next;setHeard(next);
    if (next[0]+next[1]>previous[0]+previous[1]+.05) touchBlind();
  }
  useEffect(() => {
    if (!restored) return;
    const activity=()=>touchBlind();
    window.addEventListener("pointerdown",activity);window.addEventListener("keydown",activity);
    const timer=window.setInterval(() => {
      const now=Date.now();setSessionNow(now);
      if (testMode!=="open" && pair && !sessionExpired && !sessionFinished && now-lastActivityRef.current>=600000) {
        musicPanelRef.current?.stop();setSessionExpired(true);setPair(null);setHeard([0,0]);
        setMessage("Your unfinished blind pairing expired after 10 minutes without activity. Start a new test when ready.");
      }
    },1000);
    return () => {window.removeEventListener("pointerdown",activity);window.removeEventListener("keydown",activity);clearInterval(timer);};
  },[restored,testMode,pair,revealed,sessionExpired,sessionFinished,touchBlind]);

  function requireMeasurement() {
    if (selectedMeasurement) return true;
    setMessage("Select a headphone measurement before starting a test.");
    return false;
  }
  function startNewBlindTest() { if (requireMeasurement()) requestSoundCheck(beginNewBlindTest,true); }
  function beginNewBlindTest() {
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
  function startTestMode(mode: "blind" | "bring" | "open") {
    if(busy)return;
    if (!canTest) {setMessage("");rememberPendingStart(mode);setReviewVoteData(true);return;}
    if (!selectedMeasurement) {
      setPreviewMode(null);
      setMessage("Select a headphone measurement before starting a test.");
      window.requestAnimationFrame(()=>document.querySelector<HTMLInputElement>(".headphone-search input")?.focus());
      return;
    }
    requestSoundCheck(() => beginTestMode(mode),true);
  }

  const sessionTrials=trials.filter(row=>row.mode===testMode && row.sessionId===sessionId);
  function finishBlindTest() {
    if(sessionTrials.length<2 || busy)return;
    musicPanelRef.current?.stop();
    setSessionFinished(true);
    setPair(null);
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
  const playbackTargets = useMemo(
    () => allTargets.filter(row => pair?.includes(row.id)).map(sourceCurves.resolve),
    [allTargets, pair, sourceCurves]
  );
  const testPool = testMode !== "open" ? rankedTargets : openTargets;
  const draftPending = testMode === "open" && !!pair && ((pickA || pair[0]) !== pair[0] || (pickB || pair[1]) !== pair[1]);
  const poolCountDetail = "Available with either headphone type";
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== "target-lab-trials" && event.key !== "target-lab-browser-reviews") return;
      try {
        const reviews = moderationIndex(JSON.parse(localStorage.getItem("target-lab-browser-reviews") || "[]"));
        setTrials((JSON.parse(localStorage.getItem("target-lab-trials") || "[]") as Trial[]).filter(row=>reviews.get(`browser:${row.id}`)?.action!=="remove"));
      } catch { setTrials([]); }
    };
    window.addEventListener("storage",sync); return ()=>window.removeEventListener("storage",sync);
  }, []);
  function removePrivateTarget(row:Target){
    try{savePrivate(localTargets.filter(t=>t.id!==row.id));setRemovedLocalTarget(row);}catch{setMessage("Could not remove the local copy. Your target was kept.");}
  }
  function undoPrivateTargetRemoval(){
    if(!removedLocalTarget)return;
    try{
      if(!localTargets.some(t=>t.id===removedLocalTarget.id))savePrivate([...localTargets,removedLocalTarget]);
      setRemovedLocalTarget(null);
    }catch{setMessage("Could not restore the local target. Try Undo again.");}
  }
  function savePrivate(rows: Target[]) { localStorage.setItem("target-lab-private-targets", JSON.stringify(rows)); setLocalTargets(rows); }
  function saveTrial(row: Trial) {
    setTrials(current => {
      const next = [...current.filter(item => item.id !== row.id), row];
      const stored = JSON.parse(localStorage.getItem("target-lab-trials") || "[]") as Trial[];
      localStorage.setItem("target-lab-trials", JSON.stringify([...stored.filter(item => item.id !== row.id), row]));
      return next;
    });
  }
  const clearCurrentPair=useCallback(
    ()=>{
      musicPanelRef.current?.stop();
      musicPanelRef.current?.reset();
      setPair(null);
      setTrialId(null);
      setPickA("");
      setPickB("");
      setHeard([0,0]);
      setRevealed(false);
      resetFeedback();
    },
    [resetFeedback]
  );
  function showSavedMeasurements() { setMeasurementEditId(null); setSavedScrollRequest(value => value + 1); changeSection("measurements"); }
  useEffect(
    () => {
      if (tab === "measurements" && savedScrollRequest) {
        document.getElementById("saved-measurements")?.scrollIntoView({ behavior: "smooth", block: "start" });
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
    localStorage.setItem("target-lab-active-measurement",id);
    clearCurrentPair();
    setMessage("");
  }
  function clearMeasurement() {
    setMeasurementId("");
    localStorage.removeItem("target-lab-active-measurement");
    clearCurrentPair();
    setMessage("");
  }
  function chooseHeadphoneType(type: "ie" | "oe") {
    setHeadphoneType(type);
    setRankType(type);
    setMeasurementId("");
    localStorage.removeItem("target-lab-active-measurement");
    clearCurrentPair();
  }
  function addMeasurement(row: HeadphoneMeasurement) {
    const next=[...measurements,row];
    localStorage.setItem("target-lab-measurements",JSON.stringify(next));
    setMeasurements(next);
    setHeadphoneType(row.type);
    setRankType(row.type);
    setMeasurementId(row.id);
    localStorage.setItem("target-lab-active-measurement",row.id);
    clearCurrentPair();
  }
  function updateMeasurement(row: HeadphoneMeasurement) {
    const next=measurements.map(item=>item.id===row.id?row:item);
    localStorage.setItem("target-lab-measurements",JSON.stringify(next));
    setMeasurements(next);
    if(measurementId===row.id){setHeadphoneType(row.type);setRankType(row.type);clearCurrentPair();}
  }
  function setAutomaticMatchVisibility(ids: string[], visible: boolean) {
    const selected = new Set(ids);
    const stored = JSON.parse(localStorage.getItem("target-lab-measurements") || "[]") as HeadphoneMeasurement[];
    const next = stored.map(row => selected.has(row.id) ? { ...row, hideAutomaticChannelMatch: visible ? undefined : true as const } : row);
    localStorage.setItem("target-lab-measurements", JSON.stringify(next));
    setMeasurements(next);
  }
  function deleteMeasurement(id: string) {
    const next=measurements.filter(item=>item.id!==id);
    localStorage.setItem("target-lab-measurements",JSON.stringify(next));
    setMeasurements(next);
    if(measurementId===id){
      setMeasurementId("");
      localStorage.removeItem("target-lab-active-measurement");
      clearCurrentPair();
      setMessage("Select another headphone measurement before starting a test.");
    }
  }
  async function importCatalogMeasurement(entry: CatalogMeasurement) {addMeasurement(await importCatalogEntry(entry));}
  const selectedMeasurement=measurements.find(m=>m.id===measurementId);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Reconcile browser restoration, selected setup and comparison validity; these guarded updates settle after the transition.
  useEffect(() => { if (selectedMeasurement) setHeadphoneType(selectedMeasurement.type); }, [selectedMeasurement]);
  useEffect(
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Reconcile browser restoration, selected setup and comparison validity; these guarded updates settle after the transition.
    () => { if (restored && !selectedMeasurement && pair) clearCurrentPair(); },
    [restored, selectedMeasurement, pair, clearCurrentPair]
  );
  useEffect(
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Reconcile browser restoration, selected setup and comparison validity; these guarded updates settle after the transition.
    () => { if (restored && pair && pair.some(id => !testPool.some(target => target.id === id))) clearCurrentPair(); },
    [restored, pair, testPool, clearCurrentPair]
  );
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
      try {
        const response = await fetch("/api/trials",
          {
            method:"POST",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify({
              voterId:browserVoterId(),
              testMode,
              headphoneType,
              voteDataNoticeVersion:VOTE_DATA_NOTICE_VERSION,
              autoEqCatalog:autoEqCatalogId
            })
          }
        );
        const result = await response.json() as { trialId?: string; pair?: [string,string]; protocolVersion?: string; error?: string };
        if (cancelled) return;
        if (response.status === 429) {
          setMessage("Thanks for listening! You’ve reached a temporary submission limit. Please come back again later.");
          return;
        }
        if (!response.ok || !result.trialId || !Array.isArray(result.pair)
          || result.pair.length !== 2) throw new Error(result.error ?? "Could not start a ranked pairing.");
        if (result.protocolVersion !== LEVEL_MATCHED_LISTENING_PROTOCOL) throw new Error("Could not start a pairing with the selected listening protocol.");
        setTrialId(result.trialId); setPair(result.pair); setMessage("");
      } catch (error) { if (!cancelled) setMessage(error instanceof Error ? error.message : "Could not start a ranked pairing."); }
    }
    void issue();
    return () => { cancelled = true; };
  },
    [
      tab,
      restored,
      selectedMeasurement,
      testPool,
      pair,
      testMode,
      headphoneType,
      sessionExpired,
      sessionFinished,
      canTest,
      keepLocal,
      passageRequired,
      sharedAdmin,
      openTargets,
      localPairSession
    ]
  );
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

  useEffect(
    ()=>{
      const timer=window.setInterval(()=>setCommonHeard(musicPanelRef.current?.snapshot()?.overlapSeconds||0),250);
      return ()=>clearInterval(timer);
    },
    []
  );
  const passageQualified=heard[0]>=5&&heard[1]>=5&&commonHeard>=5;
  const voteHold = !sourceCurves.ready
    ? sourceCurves.error ? "Retry loading the target curves to vote." : "Loading the target curves…"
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
    const context=musicPanelRef.current?.finish();
    if (levelMatchPassage && !context?.passageLevelMatch) {
      setMessage("Play both sides of the level-matched passage before voting.");
      return;
    }
    const completedRunId = testMode === "open" ? openFeedbackId() : crypto.randomUUID();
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
      songTitle:context?.songTitle||"",
      eqFits
    });
    // Completing a comparison and publishing a ranked vote are separate outcomes.
    // Keep the answer and reveal the targets even when either write is unavailable.
    saveTrial(trial(false));
    setSelectedChoice(i);setRevealed(true);
    if(sharedAdmin){
      saveAdminTestRecord("comparison",trial(false));
      setMessage("Private test only · saved in this browser. No research or public-ranking submission was made.");
      return;
    }
    if (keepLocal) { setMessage("Saved in this browser only. Nothing was shared."); return; }
    if (testMode === "open" && selected.some(target => target?.status !== "approved")) {
      setMessage(
        "Private-target comparison saved only to My results in this browser. It was not submitted to owner research or public rankings."
      );
      return;
    }

    let countedInFreeListening = false;
    setBusy(true);
    try {
      const runResponse = await fetch("/api/listening-runs",
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        id: completedRunId,
          voterId: browserVoterId(),
          trialId: testMode === "open" || !passageRequired ? null : trialId,
          testMode,
          headphoneType,
        targetAId: pair[0], targetBId: pair[1], targetAName: selected[0]?.name ?? "", targetBName: selected[1]?.name ?? "",
        measurementId: selectedMeasurement?.id ?? null, result: i === 2 ? "tie" : i === 0 ? "a" : "b",
        intervals: context?.intervals ?? [],
          matchedPassageRequired:passageRequired,
          rankFreeListening:!passageRequired && testMode!=="open",
        researchContext:{targetVersions:await Promise.all(selected.map(t=>t?curveVersion(t.points):null)),rig:selectedMeasurement?.rig,measurementType:selectedMeasurement?.type,measurementName:selectedMeasurement?.name,measurementDevice:selectedMeasurement?.device,eqFits,passageLevelMatch:context?.passageLevelMatch,normalizationStatus:context?.normalizationStatus,loudnessTarget:context?.loudnessTarget,recordingId:context?.recordingId,ownDownvoteSkips:context?.ownDownvoteSkips,songChoice:context?.songChoice,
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
      }) });
      const saved = await runResponse.json() as { error?: string; countedInFreeListening?: boolean };
      if (!runResponse.ok) throw new Error(saved.error ?? "Listening record could not be saved.");
      countedInFreeListening = saved.countedInFreeListening === true;
      setResearchComparisonId(completedRunId);
      saveTrial(trial(false, true));
    } catch (error) {
      setBusy(false);
        setMessage(
          `Comparison saved to My results in this browser. Research submission failed: ${error instanceof Error ? error.message : "Listening record could not be saved."}`
        );
        return;
    }
    setBusy(false);
    if (!passageRequired && testMode === "open") {
      setMessage("Open comparison saved to My results and private owner research.");
      return;
    }
    if (!passageRequired) {
      setMessage(countedInFreeListening
        ? "Comparison saved to My results and counted toward the Free Listening ranking."
        : "Free-listening comparison saved to My results and research.");
      if (countedInFreeListening) await refresh();
      return;
    }
    if (testMode === "open") {
      if (selected.every(target => target?.status === "approved")) {
        try {
          const response=await fetch("/api/comparison-choices",
            {
              method:"POST",
              headers:{"Content-Type":"application/json"},
              body:JSON.stringify({
                comparisonId:completedRunId,
                participantId:browserVoterId(),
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
              })
            }
          );
          setMessage(
            response.ok
              ? "Open comparison saved to My results and private owner research. Public rankings are unchanged."
              : "Open comparison saved to My results; private research submission could not be saved."
          );
        } catch { setMessage("Open comparison saved to My results; private research submission could not be saved."); }
      } else setMessage("Private-target comparison saved only to My results in this browser.");
      return;
    }
    if (selected.some(t => t?.status !== "approved") || i === 2 || catchTrial) {
      setMessage(
        catchTrial
          ? `Same-filter check saved. ${i === 2 ? "Tie was the expected answer." : "Your answer is kept as a diagnostic; it does not weight your other preferences."}`
          : i === 2
            ? "Tie saved to My results and counted on the leaderboard as half a preference for each target."
            : "Private-target comparison saved to My results."
      );
      await refresh();
      return;
    }
    setBusy(true); setMessage("");
    const voterId = browserVoterId();
    try {
    const r = await fetch("/api/votes",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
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
        })
      }
    );
    const result = await r.json() as { error?: string };
    if (!r.ok) {
      setMessage(`Comparison saved to My results. Public ranking unchanged: ${result.error ?? "Vote failed."}`);
      return;
    }
    saveTrial(trial(true, true));
    setMessage("Comparison counted toward the leaderboard and saved to My results.");
    await refresh();
    } catch {
      setMessage(
        "Comparison saved to My results. Could not confirm the public ranking submission; check your connection before continuing."
      );
    } finally {
      setBusy(false);
    }
  }
  async function upload(e: React.FormEvent) {
    e.preventDefault(); setMessage("");
    try {
      if (screenTargetName(name).blocked) throw Error("Choose a target name without profanity or abusive language.");
      const points = parseCurve(csv);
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
      const saved=[...localTargets, row];
      savePrivate(saved);
      if(row.visibility==="public")void submitTarget(row,saved);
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
    } catch(error) {setMessage(error instanceof Error ? error.message : "Upload failed.");}
  }
  async function submitTarget(row: Target, base: Target[] = localTargets) {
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
      savePrivate(base.map(t=>t.id===row.id?{...t,status:"pending",visibility:"public",submissionId:result.id}:t));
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
      let current: Target[] = [];
      try {
        const saved = JSON.parse(localStorage.getItem("target-lab-private-targets") || "[]");
        if (Array.isArray(saved)) current = saved as Target[];
      } catch { current = []; }
      if (current.some(t => t.status === "pending" && t.submissionId && removed.has(t.submissionId)))
        savePrivate(current.map(t => t.status === "pending" && t.submissionId && removed.has(t.submissionId)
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
      savePrivate(localTargets.map(t => t.id === row.id ? { ...t, status: "local", visibility: "private", submissionId: undefined } : t));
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
  };
}

export { type Ranked, type RankingsView, type Tab, type Target };
