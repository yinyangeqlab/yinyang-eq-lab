"use client";

import { autoEqPickerTargets, sharedAutoEqTarget } from "@/lib/autoeq-target-sources";

import { useAutoEqSourceCurves } from "@/lib/use-autoeq-source-curves";

import { useAutoEqLocalTargets } from "@/lib/use-autoeq-local-targets";

import { fitterLabel, JOINT_FITTER } from "@/lib/fitter-settings";

import { personalFinalistReadiness, MAX_PERSONAL_CANDIDATES } from "@/lib/personal-shootout";
import {navigateFresh} from "@/lib/browser-navigation";
import { useConsentPrompt } from "@/components/use-consent-prompt";

import { MIN_CUSTOM_POOL, PRIVATE_TARGETS_KEY, TARGET_POOL_KEY, parseLocalTargets, parsePoolChoice, personalPool, poolHasLocalTargets, type PoolChoice } from "@/lib/personal-target-pool";
import { saveAdminTestRecord } from "@/lib/admin-test-store";

import { useListeningReminder } from "@/components/use-listening-reminder";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {COMMUNITY_NOTICE_VERSION} from "@/lib/community-notice";
import { type PersonalSharing } from "@/components/personal-research-sharing";
import type { PassageShuffleBook } from "@/lib/comparison-passage";

import { PERSONAL_RESEARCH_NOTICE_VERSION } from "@/lib/personal-research-notice";
import { personalSubmissionTargets, sendPersonalSubmissions, submissionOutcomeText, type SubmissionOutcome } from "@/lib/personal-contribution-status";
import { DEFAULT_PERSONAL_PLAYBACK, PERSONAL_PLAYBACK_KEY, firstPersonalPlayback, loudnessTargetText, parsePersonalPlayback, personalPlaybackMeasurement, personalPlaybackProtocol, type PersonalPlayback } from "@/lib/personal-playback";
import { personalMusicToken } from "@/lib/personal-music";
import { parseChannelMatchPreset } from "@/lib/peq-preset";

import { createPersonalExample } from "@/lib/personal-example";

import { type MusicPanelHandle } from "@/components/music-panel";
import { type CatalogMeasurement } from "@/components/headphone-picker";
import { importCatalogEntry } from "@/lib/public-measurements";
import { parseMeasurement, type HeadphoneMeasurement } from "@/lib/measurement";

import type { Point } from "@/lib/curves";

import { listeningPool } from "@/lib/music-catalog";
import { checkpointPersonalRun, exportPersonalRuns, confirmationComplete, confirmationEvidence, createPersonalRun, nextPersonalPair, parsePersonalRuns, personalAppearance, personalFavorite, personalRotation, personalStandings, MAX_PERSONAL_SETUPS, PERSONAL_KEY, PERSONAL_TOURNAMENT_SCHEDULER, recordPersonalChoice, targetFamily, usesJointFit, type PersonalChoice, type PersonalRun, type PersonalMusic } from "@/lib/personal-shootout";
import { focusComparisonPlayback } from "@/lib/comparison-focus";
import { personalStartBlock } from "@/lib/personal-start-status";

type Target = { id: string; name: string; points: Point[]; parentTargetId?: string | null; measurement?: HeadphoneMeasurement | null };
const emptyPair: [number, number] = [0, 0];
async function fingerprint(value: unknown) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
function download(name: string, value: unknown) { downloadText(name, JSON.stringify(value, null, 2)); }
/** Downloads text exactly as given. Export all and recovery files use this so nothing is serialized twice. */
function downloadText(name: string, text: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a"); link.href = url; link.download = name; link.click(); URL.revokeObjectURL(url);
}
function recordingFamily(id: string) { const track = listeningPool.find(track => track.url === id); return track?.songFamily || id; }

// Everything the Personal test does: the run, the pairing, the choice, the ranking, music and playback choices.
// It renders nothing. The page calls it once and draws from what it returns.
export function usePersonalSession() {
  const fitter = JOINT_FITTER;
  const [exportTargetId,setExportTargetId]=useState("");
  const listeningReminder=useListeningReminder();
  const [sampleRequested,setSampleRequested]=useState(false);
  const [playback,setPlayback]=useState<PersonalPlayback>(DEFAULT_PERSONAL_PLAYBACK);
  const consent = useConsentPrompt(
    "Browsing needs no agreement. Your choices are saved on this device. Sharing future choices for private research and Community summaries is optional.",
    { personal: true }
  );
  const [targetsLoading, setTargetsLoading] = useState(true);
  const [targets, setTargets] = useState<Target[]>([]), [measurements, setMeasurements] = useState<HeadphoneMeasurement[]>([]);
  const [localRaw, setLocalRaw] = useState<string | null>(null), [poolChoice, setPoolChoice] = useState<PoolChoice>({ mode: "all" });
  const [measurementId, setMeasurementId] = useState(""), [headphoneType, setHeadphoneType] = useState<"ie" | "oe">("oe");
  const [runs, setRuns] = useState<PersonalRun[]>([]), [ready, setReady] = useState(false), [context, setContext] = useState("");
  const [error, setError] = useState(""), [storageError, setStorageError] = useState(""), [notice, setNotice] = useState("");
  const [damagedRuns, setDamagedRuns] = useState<string | null>(null);
  const [liveSnapshot,setLiveSnapshot]=useState<ReturnType<MusicPanelHandle["snapshot"]>>(null);
  const [budget, setBudget] = useState(20), [results, setResults] = useState(false), [heard, setHeard] = useState<[number,number]>(emptyPair);
  const [draftMusic, setDraftMusic] = useState<PersonalMusic>({mode:"pool",ids:[]});
  const [communitySharing,setCommunitySharing]=useState<PersonalSharing>({enabled:false,token:null,state:"checking"});
  const communityChanged=useCallback((value:PersonalSharing)=>setCommunitySharing(value),[]);
  const [sharing,setSharing] = useState<PersonalSharing>({enabled:false,token:null,state:"checking"}), [researchStatus,setResearchStatus] = useState("");
  const [submission,setSubmission]=useState<SubmissionOutcome|null>(null), submissionChoice=useRef(0);
  // A withdrawal ends the current outcome: responses to requests sent before it no longer describe this listener's
  // choices. Only a confirmed On followed by a confirmed Off counts; the brief "checking" state of a reload does not.
  const confirmedResearch=sharing.state==="ready"?sharing.enabled:null, confirmedCommunity=communitySharing.state==="ready"?communitySharing.enabled:null;
  const lastConfirmed=useRef<[boolean|null,boolean|null]>([null,null]);
  useEffect(()=>{
    const [research,community]=lastConfirmed.current;
    const withdrawn=(research===true&&confirmedResearch===false)||(community===true&&confirmedCommunity===false);
    lastConfirmed.current=[confirmedResearch??research,confirmedCommunity??community];
    if(withdrawn){submissionChoice.current++;setSubmission(null);}
  },[confirmedResearch,confirmedCommunity]);
  const [listenSide,setListenSide]=useState<0|1>(0);
  const [adminTesting,setAdminTesting]=useState<boolean|null>(null);
  const [ownerProfile,setOwnerProfile]=useState(false);
  const sharingChanged=useCallback(
    (choice:PersonalSharing)=>{
      setSharing(choice);
      if(typeof choice.testOnly==="boolean")setAdminTesting(choice.testOnly);
      if(typeof choice.ownerProfile==="boolean")setOwnerProfile(choice.ownerProfile);
    },
    []
  );
  const [songSearch, setSongSearch] = useState("");
  const [setupCollapsed, setSetupCollapsed] = useState(false);
  const [editingHeadphones, setEditingHeadphones] = useState(false);
  const [browseRequest,setBrowseRequest] = useState(0);
  function browseMeasurements(){setEditingHeadphones(true);setSetupCollapsed(false);setBrowseRequest(value=>value+1);}

  const autoCollapseSetupRef=useRef(false);
  function onMusicPlayback(playing:boolean){
    if(playing&&!autoCollapseSetupRef.current){autoCollapseSetupRef.current=true;setSetupCollapsed(true);}
  }
  function toggleSetup(){autoCollapseSetupRef.current=true;setSetupCollapsed(value=>!value);}
  const [showResultCurves,setShowResultCurves]=useState(false);
  const [practice, setPractice] = useState(false), [startedAt, setStartedAt] = useState(Date.now), [now, setNow] = useState(Date.now);
  const [reviewedChoice, setReviewedChoice] = useState<PersonalChoice | null>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const [passageHistory]=useState<PassageShuffleBook>(()=>new Map());
  const [uploadedSong, setUploadedSong] = useState<File | null>(null);
  const player = useRef<MusicPanelHandle>(null), saving = useRef(false), storageSnapshot = useRef<string | null>(null);
  const measurement = measurements.find(row => row.id === measurementId);
  const autoEqTargets = useAutoEqLocalTargets();
  const publicIds = useMemo(() => new Set(targets.map(target => target.id)), [targets]);
  const localTargets = useMemo(
    () => [...parseLocalTargets(localRaw, { publicIds, adminTesting: adminTesting === true }), ...autoEqTargets],
    [localRaw, publicIds, adminTesting, autoEqTargets]
  );
  const builtInTargets = useMemo(() => targets.filter(row => !sharedAutoEqTarget(row.id)), [targets]);
  const pool = useMemo(
    () => personalPool(poolChoice.mode === "all" ? builtInTargets : targets, localTargets, poolChoice, measurement?.type),
    [builtInTargets, targets, localTargets, poolChoice, measurement?.type]
  );
  function changePool(choice: PoolChoice) {
    try {
      if (choice.mode === "all") localStorage.removeItem(TARGET_POOL_KEY); else localStorage.setItem(TARGET_POOL_KEY, JSON.stringify(choice));
    } catch { /* The choice still applies on this page. */ }
    setPoolChoice(choice);
  }
  const sampleRun=useMemo(
    ()=>sampleRequested && pool.length<=MAX_PERSONAL_CANDIDATES && pool.length>=3
      && pool.every(target=>target.name.startsWith("Preview synthetic"))
      ? createPersonalExample(pool.map(target=>({id:target.id,name:target.name,family:targetFamily(target)})),startedAt)
      : null,
    [sampleRequested,pool,startedAt]
  );
  const currentRuns = runs.filter(usesJointFit);
  const run = sampleRun ?? (context ? currentRuns.find(row => row.context === context) : undefined);
  const localOnly = run
    ? poolHasLocalTargets(run.candidates.map(candidate => candidate.id), publicIds)
      || run.candidates.some(candidate => sharedAutoEqTarget(candidate.id))
    : false;
  const passageRequired=run?.requireMatchedPassage===true;
  function changePassageRequirement(required:boolean){
    if(!run||sampleRun)return;
    safely(()=>{
      player.current?.stop();
      if(required){player.current?.reset();setHeard(emptyPair);}
      update({...run,requireMatchedPassage:required});
      setResearchStatus(
        required
          ?"Future matched choices can use your existing optional research setting. Past private choices stay private."
          :"Free listening: no minimum before voting. Your existing Personal research permission still applies, with actual timing recorded."
      );
    });
  }
  const music = run?.music ?? draftMusic;
  const includedRecordings = music.mode === "pool" || music.mode === "upload" ? undefined : music.ids;
  const playbackReady=playback.channelMode!=="uploaded"||!!measurement?.channelMatchPreset;
  const playbackMeasurement=useMemo(
    ()=>playbackReady?personalPlaybackMeasurement(measurement,playback.channelMode):undefined,
    [measurement,playback.channelMode,playbackReady]
  );
  const musicChosen = music.mode === "pool" || music.mode === "upload" || music.ids.length > 0;
  const musicReady = musicChosen&&playbackReady;
  const startBlock = personalStartBlock({
    storageError,
    hasHeadphones: !!measurement,
    playbackReady,
    musicChosen,
    setupReady: !!context,
    sharingState: sharing.state,
    poolSize: pool.length,
    maxPool: MAX_PERSONAL_CANDIDATES,
    minPool: MIN_CUSTOM_POOL
  });
  // A first-time visitor (no run for this setup yet) gets the guided starter instead of the full setup card.
  const starter = ready && !targetsLoading && !run && !sampleRun;
  const playlistSongs = listeningPool.filter(track => `${track.title} ${track.artist}`.toLowerCase().includes(songSearch.toLowerCase()))
    .sort((a,b)=>a.title.localeCompare(b.title));
  const standings = useMemo(() => run ? personalStandings(run) : [], [run]);
  const appearance = useMemo(() => run ? personalAppearance(run, standings) : new Map(), [run, standings]);
  const completed = run?.choices.filter(choice => choice.result !== "skip").length ?? 0;
  const eligible = standings.filter(row => !run?.excluded.includes(row.id));
  const tested = standings.filter(row => row.heard > 0);
  const favoriteId = useMemo(() => run ? personalFavorite(run) : null, [run]);
  const currentFavorite = eligible.find(row => row.id === favoriteId);
  const done = run ? confirmationComplete(run) : false;
  const pair = run?.pending ?? null;
  const reviewing = reviewedChoice && run?.choices.at(-1) === reviewedChoice ? reviewedChoice : null;
  const pairSources = useAutoEqSourceCurves(!results && !reviewing ? pair ?? [] : []);
  const playbackTargets = useMemo(() => pool.filter(row => pair?.includes(row.id)).map(pairSources.resolve), [pool, pair, pairSources]);
  const exportId = eligible.some(t => t.id === exportTargetId) ? exportTargetId : currentFavorite?.id ?? eligible[0]?.id;
  const pairToken = `${context}:${run?.updatedAt}:${run?.choices.length}:${pair?.join(":")}`;
  const [musicChooserOpen,setMusicChooserOpen]=useState(false);
  const nextComparisonFocusPending=useRef(false);
  const viewFocusPending=useRef<"comparison"|"results"|null>(null);
  const musicFocusKey=useRef<string|null>(null),previousMusicPlayer=useRef(pairToken),musicRemountPending=useRef(false);
  useEffect(()=>{
    const remounted=previousMusicPlayer.current!==pairToken;previousMusicPlayer.current=pairToken;
    if(!remounted)return;
    const restore=musicRemountPending.current;musicRemountPending.current=false;
    if(!restore||!musicChooserOpen||!musicFocusKey.current||document.activeElement!==document.body)return;
    const field=[
      ...document.querySelectorAll<HTMLElement>('.music-chooser:not([hidden]) [data-music-control]')
    ].find(node=>node.dataset.musicControl===musicFocusKey.current);
    field?.focus();
  },[pairToken,musicChooserOpen]);
  useEffect(()=>{
    if(!nextComparisonFocusPending.current)return;
    nextComparisonFocusPending.current=false;
    const duel=document.querySelector<HTMLElement>(".personal-duel");
    if (!results && duel && document.activeElement === document.body && !focusComparisonPlayback(duel)) {
      duel.querySelector<HTMLElement>(".listen-card")?.focus({ preventScroll: true });
    }
  },[pairToken,results,reviewing]);
  useEffect(() => {
    if (reviewing) {
      reviewButton.current?.focus({ preventScroll: true });
      reviewButton.current?.closest("section")?.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }, [reviewing]);
  useEffect(()=>{
    const destination=viewFocusPending.current;
    if(!destination||listeningReminder.open||(destination==="results")!==results)return;
    const target=document.querySelector<HTMLElement>(destination==="results"?".personal-results":".personal-duel");
    if(!target)return;
    viewFocusPending.current=null;
    if(document.activeElement!==document.body)return;
    if(destination==="results"){target.focus({preventScroll:true});target.scrollIntoView({block:"start",behavior:"instant"});}
    else if (!focusComparisonPlayback(target, { preventScroll: false })) target.querySelector<HTMLElement>(".listen-card")?.focus();
  },[pairToken,results,listeningReminder.open]);

  const excludedRecordings = useMemo(() => {
    if (!run || run.phase !== "confirm" || !pair) return [];
    const families = confirmationEvidence(run, pair);
    return listeningPool.filter(track => families.has(track.songFamily || track.url)).map(track => track.url);
  }, [run, pair]);

  useEffect(() => {
    function load() {
      player.current?.stop(); setHeard(emptyPair); setPractice(false);
      try {
        const stored = exportPersonalRuns(() => localStorage.getItem(PERSONAL_KEY)); setDamagedRuns(stored.kind === "damaged" ? stored.text : null);
        const playbackRaw=localStorage.getItem(PERSONAL_PLAYBACK_KEY);
          setPlayback(
            playbackRaw?parsePersonalPlayback(JSON.parse(playbackRaw)):firstPersonalPlayback(stored.kind === "runs" ? stored.runs : [])
          );
        if (stored.kind !== "runs") throw Error(
          stored.kind === "damaged"
            ? "Saved Personal runs are damaged and could not be read. Download them as recovery data before starting again."
            : stored.message
        );
        const raw = localStorage.getItem(PERSONAL_KEY); const saved = stored.runs;
        storageSnapshot.current = raw; setRuns(saved); setStorageError("");
        setLocalRaw(localStorage.getItem(PRIVATE_TARGETS_KEY)); setPoolChoice(parsePoolChoice(localStorage.getItem(TARGET_POOL_KEY)));
        const rows = JSON.parse(localStorage.getItem("target-lab-measurements") || "[]");
        if (!Array.isArray(rows)) throw Error("Saved measurements could not be read.");
        const valid = rows.map(parseMeasurement); setMeasurements(valid);
        const active = localStorage.getItem("target-lab-active-measurement") || "";
        setMeasurementId(valid.some(row => row.id === active) ? active : "");
      } catch (cause) { setRuns([]); setStorageError(cause instanceof Error ? cause.message : "Browser storage is unavailable."); }
      setReady(true);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Reconcile externally restored setup and reset listening evidence when the active comparison changes.
    setSampleRequested(["localhost","127.0.0.1","[::1]"].includes(window.location.hostname)
      && new URLSearchParams(window.location.search).get("example")==="results");
    load();
    const changed = (event: StorageEvent) => {
      if (!event.key
        || [
          PERSONAL_KEY,
          PERSONAL_PLAYBACK_KEY,
          "target-lab-measurements",
          "target-lab-active-measurement",
          PRIVATE_TARGETS_KEY,
          TARGET_POOL_KEY,
          "yinyang-erasure-event",
          "yinyang-sync-event"
        ].includes(
          event.key
        )) load();
    };
    window.addEventListener("storage", changed);
    const erased = () => load();
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("yinyang-privacy-erasure") : null;
    if (channel) channel.onmessage = erased;
    window.addEventListener("yinyang-data-changed", erased);
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => {
      window.removeEventListener("storage", changed);
      window.removeEventListener("yinyang-data-changed", erased);
      channel?.close();
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/targets", { cache: "no-store", signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error("Could not load targets. Check your listening access and reload.");
      setTargets([...await response.json() as Target[], ...autoEqPickerTargets]);
    }).catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load targets."); })
      .finally(() => { if (!controller.signal.aborted) setTargetsLoading(false); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    let cancelled = false;
      autoCollapseSetupRef.current=false;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Reconcile externally restored setup and reset listening evidence when the active comparison changes.
      setSetupCollapsed(false);
      setContext("");
      player.current?.stop();
      setHeard(emptyPair);
      setResults(false);
      setPractice(false);
    if (adminTesting!==null && measurement && pool.length >= 2) void fingerprint({
      ...(adminTesting?{adminTest:true}:{}),
      algorithm: "personal-v2",
      fitter,
      protocol: personalPlaybackProtocol(playback),
      measurement,
      targets: pool.map(t => [t.id,sharedAutoEqTarget(t.id)?.version ?? t.points,targetFamily(t)])
    })
      .then(value => { if (!cancelled) setContext(value); })
      .catch(() => setError(
        "This browser could not prepare the saved setup. Open the site using its secure https address, then try again."
      ));
    return () => { cancelled = true; };
  }, [measurement, pool, playback, fitter,adminTesting]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Reconcile externally restored setup and reset listening evidence when the active comparison changes.
  useEffect(() => { setHeard(emptyPair); setLiveSnapshot(null); setListenSide(0); }, [pairToken]);
  const hasPair=!!pair, isSample=!!sampleRun, requestReminder=listeningReminder.request;
  useEffect(
    ()=>{if(hasPair&&!reviewing&&!results&&!run?.paused&&!isSample)requestReminder();},
    [hasPair,reviewing,results,run?.paused,isSample,requestReminder]
  );
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Reconcile externally restored setup and reset listening evidence when the active comparison changes.
  useEffect(() => { setResults(run?.paused === true && !reviewing); }, [run?.context,run?.paused,reviewing]);

  function save(next: PersonalRun[]) {
    if (sampleRun) throw Error("Example results are read-only. Return to your saved tournament to continue.");
    if (storageError) throw Error(storageError);
    if (localStorage.getItem(PERSONAL_KEY) !== storageSnapshot.current) throw Error("Progress changed in another tab. Reload before continuing.");
    const raw = JSON.stringify(next); parsePersonalRuns(raw);
    localStorage.setItem(PERSONAL_KEY, raw); storageSnapshot.current = raw; setRuns(next); setError("");
  }
  function update(next: PersonalRun) { save(runs.map(row => row.context === next.context ? next : row)); }
  function safely(action: () => void) {
    try { action(); } catch (cause) {
      setNotice("");
      setError(cause instanceof Error ? cause.message : "Could not save progress. Export it before closing this page.");
    }
  }
  function start() { safely(() => {
    autoCollapseSetupRef.current=false;setSetupCollapsed(false);listeningReminder.newTest();
    if (!measurement || !context || pool.length < 2) return;
    if (pool.length > MAX_PERSONAL_CANDIDATES) throw Error(
      `Choose up to ${MAX_PERSONAL_CANDIDATES} targets under Choose my own pool. Your saved runs are unchanged.`
    );
    if (currentRuns.length >= MAX_PERSONAL_SETUPS || runs.length >= 2 * MAX_PERSONAL_SETUPS) {
      throw Error("Saved setups are full. Export and delete a run below before starting another.");
    }
    const next = createPersonalRun(
      context,
      `${measurement.device || measurement.name} · ${measurement.type === "ie" ? "In-Ear" : "Over-Ear"} · ${playback.loudnessTarget==="off"?"Normalization off":loudnessTargetText(playback.loudnessTarget)} · Channel ${playback.channelMode} · ${fitterLabel(fitter)}`,
      pool.map(t => ({ id:t.id, name:t.name, family:targetFamily(t) })),
      budget,
      PERSONAL_TOURNAMENT_SCHEDULER
    );
    next.measurement = { id: measurement.id, name: measurement.name, device: measurement.device, rig: measurement.rig };
    next.requireMatchedPassage = false;
    next.adminTestOnly=adminTesting===true;next.playback=playback;next.fitter=fitter;
    next.music = draftMusic;
      next.pending = nextPersonalPair(next);
      save([...runs,next]);
      viewFocusPending.current="comparison";
      setStartedAt(Date.now());
      setResults(false);
      setNotice("Your run is saved. Start with an optional practice comparison.");
  }); }
  function advance(result: "a" | "b" | "tie" | "skip") { safely(() => {
    if (!run || !pair || reviewing || saving.current) return;
    saving.current = true;
    try {
      const snapshot = player.current?.snapshot();
      if (passageRequired && result !== "skip"
        && (!snapshot || snapshot.heardA < 5 || snapshot.heardB < 5 || snapshot.overlapSeconds < 5)) throw Error(
          "Listen to at least five seconds of the same passage on both A and B first."
        );
      const bothPlayed = !!snapshot && snapshot.heardA > 0 && snapshot.heardB > 0;
      if (!passageRequired && result !== "skip" && !bothPlayed) throw Error("Play both A and B before choosing.");
      if (practice) {
        player.current?.finish();
        setPractice(false);
        setHeard(emptyPair);
        player.current?.reset();
        setNotice("Practice complete. No choice was saved. The next choice counts toward your run.");
        return;
      }
      const recording=music.mode==="upload"
        ?snapshot?.sha256
          ?(listeningPool.find(track=>track.sha256===snapshot.sha256)?.songFamily
            ||listeningPool.find(track=>track.sha256===snapshot.sha256)?.url
            ||`local:${snapshot.sha256}`)
          :""
        :recordingFamily(snapshot?.recordingId||"");
      let next = recordPersonalChoice(
        run,
        {
          pair,
          result,
          recording,
          heardSeconds: snapshot ? [snapshot.heardA, snapshot.heardB] : undefined,
          eqFits:snapshot?.eqFits,
          matchedPassageRequired:passageRequired,
          matchedPassage:!!snapshot&&snapshot.heardA>=5&&snapshot.heardB>=5&&snapshot.overlapSeconds>=5,
          start: Math.min(...(snapshot?.intervals.length ? snapshot.intervals.map(row => row.start) : [0])),
          end: Math.max(0,...(snapshot?.intervals.map(row => row.end) || [0])),
          at:Date.now(),
          phase:run.phase
        }
      );
      if (passageRequired && result !== "skip" && !recording) throw Error(
        "Wait for the recording and its local fingerprint to finish loading, then listen again."
      );
      if(sharing.testOnly||run.adminTestOnly){
        next.adminTestOnly=true;
        saveAdminTestRecord(
          "personal-comparison",
          {pair,result,heardA:snapshot?.heardA,heardB:snapshot?.heardB,headphone:measurement?.device}
        );
      }
      if (next.phase === "explore") next.schedulerVersion = PERSONAL_TOURNAMENT_SCHEDULER;
      next.pending = nextPersonalPair(next);
      const count = next.choices.filter(c => c.result !== "skip").length;
      const pauseNow = count >= next.checkpoint || confirmationComplete(next);
      if (pauseNow) next = checkpointPersonalRun({...next,paused:true});
      // Save before stopping playback: a quota failure leaves this choice retryable.
      update(next);
      const review = result !== "skip" && next.schedulerVersion === PERSONAL_TOURNAMENT_SCHEDULER;
      if (review) setReviewedChoice(next.choices.at(-1)!);
      nextComparisonFocusPending.current = !review && !pauseNow;
      player.current?.finish(); setHeard(emptyPair);
      if(sharing.ownerProfile&&!run.adminTestOnly&&!localOnly&&result!=="skip"){
        void fingerprint({context,choice:next.choices.at(-1)}).then(choiceKey=>fetch("/api/my-profile",
          {
            method:"POST",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify({
              action:"journal",
              choiceKey,
              targetAId:pair[0],
              targetBId:pair[1],
              result,
              device:measurement?.device,
              rig:measurement?.rig,
              phase:run.phase,
              heard_a:snapshot?.heardA||0,
              heard_b:snapshot?.heardB||0,
              overlap_seconds:snapshot?.overlapSeconds||0
            })
          }
        ))
          .then(async response=>{if(!response.ok)throw Error("Private journal save failed.");})
          .catch(()=>setResearchStatus("Saved in this browser; the private YinYangEQ journal could not be updated. No automatic retry."));
      }
      // Submit this new answer once, after durable local save, to each eligible destination. Never backfill or
      // automatically retry historical answers after withdrawal or deletion. Each destination reports its own
      // result for this choice only; a later choice or a withdrawal makes older responses stale.
      if (result!=="skip" && !run.adminTestOnly && !localOnly && measurement) {
        const targets=personalSubmissionTargets(sharing,communitySharing,
          {research:PERSONAL_RESEARCH_NOTICE_VERSION,community:COMMUNITY_NOTICE_VERSION}
        );
        const choiceNumber=++submissionChoice.current;
        const payload={
          targetAId:pair[0],
          targetBId:pair[1],
          result,
          headphoneType:measurement.type,
          setupFingerprint:context,
          recordingId:music.mode==="upload"?snapshot?.sha256?personalMusicToken(localStorage,snapshot.sha256):"":snapshot?.recordingId||"",
          intervals:snapshot?.intervals||[],
          matchedPassageRequired:passageRequired,
          phase:run.phase,
          roundNumber:next.choices.length,
          schedulerVersion:run.schedulerVersion??"personal-v1",
          candidateIds:run.candidates.map(t=>t.id),
          excludedIds:run.excluded,
          musicMode:music.mode,
          loudnessTarget:playback.loudnessTarget,
          channelMode:playback.channelMode,
          eqFits:snapshot?.eqFits
        };
        void sendPersonalSubmissions(choiceNumber,targets,payload,fetch.bind(window),setSubmission,()=>crypto.randomUUID());
      }
      if (pauseNow && !review) {
        viewFocusPending.current="results";
        setResults(true);
        setNotice("Progress saved. Take a break or review your personal ranking.");
      }
    } finally { saving.current = false; }
  }); }
  function confirmFinalists() { safely(() => {
    if (!run) return;
    const readiness=personalFinalistReadiness(run);
    if(!readiness.ready)throw Error(readiness.reason);
    const finalists=readiness.ids;
    if (finalists.length < 2) throw Error("Compare at least two available targets before checking finalists.");
    const next = { ...run, phase:"confirm" as const, finalists, paused:false, updatedAt:Date.now() };
    next.pending = nextPersonalPair(next);
      update(next);
      player.current?.stop();
      viewFocusPending.current="comparison";
      setResults(false);
      setStartedAt(Date.now());
  }); }
  function pauseAndReview() {
    safely(() => {
      if (!run) return;
      const next=checkpointPersonalRun({...run,paused:true,updatedAt:Date.now()});
      update(next);
      setReviewedChoice(null);
      player.current?.stop();
      viewFocusPending.current="results";
      setResults(true);
    });
  }
  function continueAfterChoice() {
    if (!run) return;
    if (run.paused || !run.pending) {
      viewFocusPending.current = "results";
      setResults(true);
    } else {
      nextComparisonFocusPending.current = true;
    }
    setReviewedChoice(null);
  }
  function resumeListening() {
    safely(() => {
      if (!run) return;
      const next = { ...run, paused: false, checkpoint: completed >= run.checkpoint ? completed + run.budget : run.checkpoint };
      if (next.phase === "explore" && next.schedulerVersion !== PERSONAL_TOURNAMENT_SCHEDULER) {
        next.schedulerVersion = PERSONAL_TOURNAMENT_SCHEDULER;
        next.pending = nextPersonalPair(next);
      }
      update(next);
      viewFocusPending.current = "comparison";
      setResults(false);
      setStartedAt(Date.now());
    });
  }
  function undoChoice() { safely(() => {
    if (!run || !run.choices.length) return;
    const previous = run.choices.at(-1)!;
    const next: PersonalRun = {
      ...run,
      choices:run.choices.slice(0,-1),
      phase:"explore",
      finalists:[],
      pending:previous.pair,
      history:run.history?.filter(h=>h.choices<run.choices.length),
      updatedAt:Date.now()
    };
    const rotation = personalRotation(next);
    if (previous.pair.some(id => !rotation.some(row => row.id === id))) next.pending = nextPersonalPair(next);
    update(next);
      setReviewedChoice(null);
      nextComparisonFocusPending.current=true;
      player.current?.stop();
      setHeard(emptyPair);
      setNotice(
        "Last local choice removed. Any research contribution remains in My Data until you delete it. Listen again before choosing."
      );
  }); }
  function exploreMore() { if(sampleRun){navigateFresh("/shootout/personal");return;} safely(() => {
    if (!run) return;
    const next: PersonalRun = {
      ...run,
      schedulerVersion: PERSONAL_TOURNAMENT_SCHEDULER,
      phase:"explore",
      finalists:[],
      paused:false,
      checkpoint:completed + run.budget,
      updatedAt:Date.now()
    };
    next.pending = nextPersonalPair(next); update(next); viewFocusPending.current="comparison"; setResults(false); setStartedAt(Date.now());
  }); }
  function toggleTarget(id: string, restore: boolean) { safely(() => {
    if (!run) return;
    const excluded = restore ? run.excluded.filter(value => value !== id) : [...new Set([...run.excluded,id])];
    if (run.candidates.length - excluded.length < 2) throw Error("Keep at least two targets available.");
    const next = {
      ...run,
      excluded,
      restored:restore ? [...new Set([...run.restored,id])] : run.restored,
      phase:"explore" as const,
      finalists:[],
      updatedAt:Date.now()
    };
    next.pending = nextPersonalPair(next); update(next); player.current?.stop();
  }); }
  function chooseMusic(next: PersonalMusic) {
    safely(() => {
      if (run) update({...run,music:next,updatedAt:Date.now()}); else setDraftMusic(next);
      musicRemountPending.current=!!run;
      player.current?.stop();
      if (next.mode !== "upload") setUploadedSong(null);
      setHeard(emptyPair);
      setNotice(run ? "Music choice saved. Previous comparisons remain in your run; listen again before choosing." : "");
    });
  }
  function choosePlayback(next:PersonalPlayback){
    safely(()=>{
      const valid=parsePersonalPlayback(next);
      localStorage.setItem(PERSONAL_PLAYBACK_KEY,JSON.stringify(valid));
      player.current?.stop();
      setHeard(emptyPair);
      setPlayback(valid);
      setNotice("Playback setup changed. Each setup keeps separate progress; switch back to resume its saved run.");
    });
  }
  async function uploadMatchingPreset(file:File){
    try{
      if(!measurement)throw Error("Select your headphone measurement first.");
      if(file.size>200000)throw Error("Preset file exceeds 200 KB.");
      const preset=parseChannelMatchPreset(await file.text());
      const next=measurements.map(row=>row.id===measurement.id?{...row,channelMatchPreset:preset,channelMatchFileName:file.name}:row);
      localStorage.setItem("target-lab-measurements",JSON.stringify(next));
      player.current?.stop();
      setHeard(emptyPair);
      setMeasurements(next);
      choosePlayback({...playback,channelMode:"uploaded"});
    }catch(cause){setError(cause instanceof Error?cause.message:"Could not load matching preset.");}
  }
  function selectMeasurement(id: string) {
    safely(() => {
      const row=measurements.find(item=>item.id===id);
      if(row)setHeadphoneType(row.type);
      player.current?.stop();
      localStorage.setItem("target-lab-active-measurement",id);
      setMeasurementId(id);
    });
  }
  async function importMeasurement(entry: CatalogMeasurement) {
    try {
      const row = parseMeasurement(await importCatalogEntry(entry));
      const next = [...measurements,row];
      localStorage.setItem("target-lab-measurements",JSON.stringify(next));
      localStorage.setItem("target-lab-active-measurement",row.id);
      setMeasurements(next);
      setMeasurementId(row.id);
      setHeadphoneType(row.type);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not import measurement."); }
  }
  const updateHeard=useCallback((next:[number,number])=>{setHeard(next);setLiveSnapshot(player.current?.snapshot()??null);},[]);
  const passageQualified=Boolean(
    heard[0]>=5&&heard[1]>=5&&liveSnapshot&&liveSnapshot.heardA>=5&&liveSnapshot.heardB>=5&&liveSnapshot.overlapSeconds>=5
  );
  const playedA = (liveSnapshot?.heardA ?? 0) > 0;
  const playedB = (liveSnapshot?.heardB ?? 0) > 0;
  const voteHold = !pairSources.ready
    ? pairSources.error ? "Retry loading the target curves to vote." : "Loading the target curves…"
    : !musicReady ? "Choose music for this comparison." : undefined;
  const canChoose = pairSources.ready && !!pair && musicReady && (passageRequired ? passageQualified : playedA && playedB);
  const finalistReadiness=run?personalFinalistReadiness(run):null;
  const shortlist = (run && run.phase !== "confirm" ? personalRotation(run, standings) : eligible)
    .filter(row => row.heard > 0 && (!run?.schedulerVersion || run.phase !== "confirm" || run.finalists.includes(row.id))).slice(0,3);
  const resultSources = useAutoEqSourceCurves(results ? [exportId, ...(showResultCurves ? shortlist.map(row => row.id) : [])] : []);
  const crossChecks = run?.choices.filter(c => c.phase === "confirm" && c.result !== "skip") ?? [];
  const contradictions = run
    ? crossChecks.some(c => c.result !== "tie"
      && crossChecks.some(other => [...other.pair].sort().join() === [...c.pair].sort().join() && other.result !== "tie"
        && other.pair[other.result === "a" ? 0 : 1] !== c.pair[c.result === "a" ? 0 : 1]))
    : false;

  useEffect(() => {
    if (run && measurement && playbackReady && !results && !sampleRun && !autoCollapseSetupRef.current) {
      autoCollapseSetupRef.current = true;
      setSetupCollapsed(true);
    }
  }, [run, measurement, playbackReady, results, sampleRun]);

  const submissionStatus=submissionOutcomeText(submission);
  return {
    damagedRuns,
    adminTesting,
    advance,
    communitySharing,
    submission,
    submissionStatus,
    appearance,
    browseMeasurements,
    browseRequest,
    budget,
    builtInTargets,
    canChoose,
    changePassageRequirement,
    changePool,
    chooseMusic,
    choosePlayback,
    communityChanged,
    completed,
    confirmFinalists,
    consent,
    continueAfterChoice,
    contradictions,
    currentFavorite,
    done,
    editingHeadphones,
    eligible,
    error,
    excludedRecordings,
    exploreMore,
    exportId,
    exportTargetId,
    favoriteId,
    finalistReadiness,
    headphoneType,
    heard,
    importMeasurement,
    includedRecordings,
    listenSide,
    listeningReminder,
    localOnly,
    localTargets,
    measurement,
    measurementId,
    measurements,
    music,
    musicChooserOpen,
    musicFocusKey,
    musicReady,
    musicRemountPending,
    notice,
    now,
    onMusicPlayback,
    ownerProfile,
    pair,
    pairSources,
    pairToken,
    passageHistory,
    passageQualified,
    passageRequired,
    pauseAndReview,
    playback,
    playbackMeasurement,
    playbackReady,
    playbackTargets,
    playedA,
    playedB,
    player,
    playlistSongs,
    pool,
    poolChoice,
    practice,
    ready,
    researchStatus,
    resultSources,
    results,
    resumeListening,
    reviewButton,
    reviewing,
    run,
    runs,
    safely,
    sampleRun,
    save,
    selectMeasurement,
    setBudget,
    setEditingHeadphones,
    setExportTargetId,
    setHeadphoneType,
    setListenSide,
    setMeasurements,
    setMusicChooserOpen,
    setNotice,
    setPractice,
    setShowResultCurves,
    setSongSearch,
    setUploadedSong,
    setupCollapsed,
    sharing,
    sharingChanged,
    shortlist,
    showResultCurves,
    songSearch,
    standings,
    start,
    startBlock,
    startedAt,
    starter,
    storageError,
    targets,
    targetsLoading,
    tested,
    toggleSetup,
    toggleTarget,
    undoChoice,
    updateHeard,
    uploadMatchingPreset,
    uploadedSong,
    voteHold
  };
}

export { download, downloadText };
