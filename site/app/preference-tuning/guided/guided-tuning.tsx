"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Download, Music, Shuffle, Volume2 } from "lucide-react";
import { Button, Sheet, Surface, Tile } from "@/components/kit";
import PlayButton from "@/components/play-button";
import TrackWaveform from "@/components/track-waveform";
import LoopToggle from "@/components/loop-toggle";
import { playbackClock } from "@/components/playback-transport";
import { useOwnMusic } from "@/lib/use-own-music";
import { Cover } from "@/components/music-cover";
import type { Point } from "@/lib/curves";
import type { PresetFilter } from "@/lib/peq-preset";
import { fitAutoEqAsync } from "@/lib/autoeq-client";
import { JOINT_FITTER, fitterLabel, isLouderFit, readDefaultFitter, type FitterSettings } from "@/lib/fitter-settings";
import { listeningPool } from "@/lib/music-catalog";
import { insideLoop, loopAt, type LoopRange } from "@/lib/playback-loop";
import { musicDisplayTitle } from "@/lib/music-display";
import { LIBRARY_EQ_KEY, libraryEqPreamp, loadLibraryEqs, saveLibraryEq } from "@/lib/music-library-eq";
import { BlindEqPlayer, preparePassageLevelMatch } from "@/lib/blind-eq-audio";
import { claimTuningPlayback, EQ_COMPARISON_PLAY_EVENT, TUNING_PLAYBACK_EVENT } from "@/lib/tuning-playback-owner";
import { measureFilePeaks } from "@/lib/file-song-peaks";
import { START_VOLUME, type SongPeaks } from "@/lib/song-peaks";
import type { EqPreset } from "@/lib/blind-eq";
import { BLIND_ROUNDS, DRAFT_KEY, GUIDED_PROTOCOL, GUIDED_HEADROOM_DB, LEGACY_DRAFT_KEY, REGIONS, bandGap, blindTally, curveAt, curveText, exactEqText, exactFilters, finishedPreamp, frequencyGrid, freshBands, guidedFilters, legacyGains, parseDraft, portableFilters, responseAt, resultCurves, type Baseline, type BlindOutcome, type BlindRound, type GuidedDraft, type Sound } from "@/lib/guided-tuning";
import ExportNameEditor from "@/components/export-name-editor";
import { eqLoudness, signedDb } from "@/lib/eq-loudness";
import { exportName, measuredBy, noteCurveText, noteEqText } from "@/lib/export-label";
import { GuidedTuner, PASSAGE_MIN_SECONDS, comparisonSource, guidedWaveform } from "@/lib/guided-tuning-audio";
import { GUIDED_TARGET_ID } from "@/lib/tuning-target-options";
import TuningBaselinePicker, { findSavedMeasurement, type TuningBaseline } from "../tuning-baseline-picker";
import GuidedGraph from "./guided-graph";
import type { MusicRow } from "@/components/music-cover";
import { randomSong, songsByTitle } from "@/lib/song-steps";
import { useSongSteps } from "@/lib/use-song-steps";
import { SongTransport, SongVote } from "@/components/song-controls";
import { MusicSheet } from "@/components/jukebox-button";
import { SoundPicture } from "./guided-pad";
import { useGuidedAgreement } from "./guided-agreement";
import { useRecordedRun } from "./use-recorded-run";
import GuidedTune from "./guided-tune";
import { prepareWell } from "./use-pad-choice";
import EarSetup from "@/components/ear-setup";

const stages = ["Setup", "Tune", "Review", "Save"] as const;
function GuidedSteps({ current }: { current: typeof stages[number] }) {
  return <ol className="gt-steps" aria-label="Tuning progress">{stages.map((stage, index) =>
    <li key={stage} aria-current={current === stage ? "step" : undefined} data-complete={index < stages.indexOf(current) || undefined}>
      <span>{index + 1}</span>{stage}
    </li>)}</ol>;
}
function focusStage(heading: HTMLHeadingElement | null) {
  if (!heading) return;
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: "start", behavior: "instant" });
}
function usePlaybackOwner(owner: "guided" | "blind", pause: () => void) {
  useEffect(() => {
    const claimed = (e: Event) => { if ((e as CustomEvent).detail !== owner) pause(); };
    const hidden = () => { if (document.hidden) pause(); };
    window.addEventListener(TUNING_PLAYBACK_EVENT, claimed);
    window.addEventListener(EQ_COMPARISON_PLAY_EVENT, pause);
    window.addEventListener("play", pause, true);
    window.addEventListener("pagehide", pause);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener(TUNING_PLAYBACK_EVENT, claimed);
      window.removeEventListener(EQ_COMPARISON_PLAY_EVENT, pause);
      window.removeEventListener("play", pause, true);
      window.removeEventListener("pagehide", pause);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [owner, pause]);
}
async function freezeBaseline(input: TuningBaseline, sampleRate: number, signal: AbortSignal, savedFitter?: FitterSettings): Promise<Baseline> {
  if (input.mode === "stock") return { mode: "stock", name: "Headphones as they are", sampleRate, filters: [], preamp: 0 };
  const { measurement, target } = input;
  if (!measurement || !target) throw Error("Choose a headphone measurement and a target.");
  const sorted = (points: Point[]) => [...points].sort((a,b) => a[0] - b[0]);
  const raw = measurement.points, points = sorted(target.points);
  const chosen: FitterSettings = savedFitter ? { method: savedFitter.method, bands: savedFitter.bands } : readDefaultFitter("tuning");
  // Guided starts at the target itself, so it uses the close fit even when Louder is the default elsewhere.
  const fitter: FitterSettings = isLouderFit(chosen) ? { ...JOINT_FITTER, bands: chosen.bands } : chosen;
  const [fit] = await fitAutoEqAsync({ raw, targets: [points], kind: "shootout", ...fitter, headphoneType: measurement.type, sampleRate }, signal);
  if (!fit?.filters.length) throw Error("The headphone match could not be prepared. Try another measurement or target.");
  const filters = fit.filters.map(f => ({ ...f, type: f.type ?? "PK" as const }));
  const appliedPreamp = libraryEqPreamp(filters, fit.preamp);
  if (appliedPreamp - GUIDED_HEADROOM_DB < -60) throw Error("This fit exceeds the available playback headroom. Try another target or tune your headphones as they are.");
  const credit = measuredBy(measurement);
  const base: Baseline = { mode: "target", name: target.name, headphone: measurement.name || measurement.device, ...(credit ? { credit } : {}),
    measurementId: measurement.id, targetId: target.id, sampleRate, filters, preamp: appliedPreamp, localOnly: !!target.localOnly,
    fit: { ...fitter, engine: fit.engine, engineVersion: fit.engineVersion, fallback: !!fit.fallbackReason } };
  if (!base.localOnly) {
    const grid = frequencyGrid();
    base.target = grid.map(hz => [hz, curveAt(points, hz) - curveAt(points, 1000)]);
    base.predicted = grid.map(hz => [hz, curveAt(raw, hz) + responseAt(hz, filters, sampleRate)]);
  }
  return base;
}
type Source = string;
/** A blind comparison needs five seconds to match loudness, so a loop here is never shorter. */
const GUIDED_LOOP_BOUNDS = { minimum: PASSAGE_MIN_SECONDS, endPadding: 0 };
const soundName = (s: Sound) => s.kind === "noise" ? "Pink noise" : s.kind === "track" ? musicDisplayTitle(s.name, listeningPool.find(t => t.filename === s.trackKey)?.url) : s.name;
// Keep the first title in sync with the picker without loading its player, voting code and artwork.
/** A new tuning matches the default target once headphones are chosen. The picker selects that target. */
const FIRST_BASELINE: TuningBaseline = { mode: "target", measurement: null, target: null };
const FIRST_SOURCE: Source = songsByTitle[0]?.filename ?? "";
/** The song a saved run played, or "" when its library track is no longer offered. Pink noise is not offered either, so a run that used it asks for a song again. */
const sourceFor = (s: Sound): Source => s.kind === "noise" ? "" : s.kind === "file" ? "file" :
  listeningPool.some(row => row.filename === s.trackKey) ? s.trackKey ?? "" : "";
/** Any library song except the one already chosen and the listener’s own downvotes. */
function randomSource(current: Source): Source {
  const url = randomSong(listeningPool.find(track => track.filename === current)?.url);
  return listeningPool.find(track => track.url === url)?.filename ?? current;
}
const sameSound = (a: Sound, b: Sound) => a.kind === "noise" ? b.kind === "noise" : b.kind === a.kind && a.digest === b.digest;
/** Two fits give the same starting sound when every filter and the preamp agree to well under what anyone can hear. */
function sameStart(a: Baseline, b: Baseline) {
  return a.filters.length === b.filters.length && Math.abs(a.preamp - b.preamp) < .05 && a.filters.every((f, i) => {
    const g = b.filters[i];
    return f.type === g.type && Math.abs(f.hz - g.hz) < .5 && Math.abs(f.gain - g.gain) < .05 && Math.abs(f.q - g.q) < .005;
  });
}
/** Whether a saved EQ is still in My Collection. Only ids are read, and a collection that cannot be read counts as holding it. */
function isCollected(id: string | undefined) {
  if (!id) return false;
  try { const rows = JSON.parse(localStorage.getItem(LIBRARY_EQ_KEY) ?? "[]"); return !Array.isArray(rows) || rows.some(row => row?.id === id); } catch { return true; }
}
/** Account sync changes the collection in this tab and announces it only as "yinyang-data-changed". */
const COLLECTION_EVENTS = ["library-eqs-changed", "storage", "yinyang-data-changed"];
function watchCollection(listener: () => void) {
  for (const event of COLLECTION_EVENTS) window.addEventListener(event, listener);
  return () => { for (const event of COLLECTION_EVENTS) window.removeEventListener(event, listener); };
}
const SAVED_NOTE = "Saved to My Collection.";
/** Whether starting over would cost the listener something: a result that is not saved, or a session with answers in it. */
const worthKeeping = (run: GuidedDraft) => run.stage === "result" ? !isCollected(run.savedId) : run.stage !== "tune" || run.step > 0 || guidedFilters(run.bands).length > 0;
/** The run in storage, which another tab may have put there. */
function storedRun() { try { return parseDraft(localStorage.getItem(DRAFT_KEY)); } catch { return null; } }
const volumeText = (volume: number) => `${Math.round(volume * 100)}%`;
const newRunId = () => crypto.randomUUID();
/** What a run takes on when it goes on past a finished result, so the next result is recorded beside it. */
const newRecord = () => ({ runId: newRunId(), shared: undefined });
/** Marks a run whose song changed between its first and last step, so its two tries were not all heard on one song. */
const songNote = (run: GuidedDraft, sound: Sound) => run.stage === "tune" && run.step > 0 && !sameSound(run.sound, sound) ? { songChanged: true as const } : {};
/** Not an error, so it is shown as a quiet note. */
const SONG_NOTE = "You chose a different song, so the blind comparison will run again on it. Your band settings are kept.";
async function loadSound(audio: GuidedTuner, source: Source, file: File | null, signal: AbortSignal): Promise<Sound> {
  let bytes: ArrayBuffer, desc: Exclude<Sound, {kind:"noise"}>, peaks: SongPeaks | undefined;
  if (source === "file") {
    if (!file) throw Error("Choose an audio file first.");
    bytes = await file.arrayBuffer();
    desc = { kind: "file", name: file.name.slice(0,255), digest: "" };
  } else {
    const track = listeningPool.find(row => row.filename === source);
    if (!track) throw Error("This song is no longer in the library. Choose another one.");
    const [r, measured] = await Promise.all([
      fetch(track.fileUrl, {signal}),
      import("@/lib/curated-song-peaks").catch(() => null),
    ]);
    if (!r.ok) throw Error("This song could not be loaded. Try again, or choose another one.");
    bytes = await r.arrayBuffer();
    peaks = measured?.curatedSongPeaks(track.fileUrl);
    desc = {kind:"track", name: musicDisplayTitle(track.title), trackKey: track.filename, digest:""};
  }
  desc.digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b=>b.toString(16).padStart(2,"0")).join("");
  const buffer = await audio.context.decodeAudioData(bytes);
  if (buffer.duration < PASSAGE_MIN_SECONDS) throw Error("Choose a sound at least five seconds long.");
  audio.load(buffer, peaks);
  const loaded = audio.track;
  // A listener's own song is measured while it can already play.
  if (!peaks) void measureFilePeaks(buffer).then(result => { if (result && audio.track === loaded) audio.setPeaks(result); });
  if (audio.track) guidedWaveform(audio.track);
  return desc;
}
function download(filename: string, contents: string) {
  const url = URL.createObjectURL(new Blob([contents], {type:"text/plain"}));
  const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const aboutRun = (b: Baseline) => ({ headphones: b.headphone, measuredBy: b.credit, target: b.mode === "target" ? { id: b.targetId, name: b.name } : undefined, tool: "Guided Personal EQ" });
const describe = (b: Baseline) => b.mode === "stock" ? b.name :
  [b.headphone, b.name, b.fit && fitterLabel(b.fit), b.fit?.fallback && "fallback fit"].filter(Boolean).join(" · ");
const startNameFor = (b: Baseline) => b.mode === "stock" ? "your headphones as they are" : b.name;

/** A result's EQ as it is saved and downloaded. `picked` is what the setup still holds, for a run whose curves are not stored. */
function finishedEq(draft: GuidedDraft, picked: TuningBaseline) {
  const {baseline} = draft;
  const chosen = draft.chosen ?? "tuned", bands = chosen === "start" ? freshBands() : draft.bands;
  const filters = portableFilters(baseline, draft.bands, chosen);
  const curves = resultCurves(baseline, bands, picked.mode !== "target" || baseline.mode !== "target" ? {} : {
    raw: picked.measurement?.id === baseline.measurementId ? picked.measurement?.points : undefined,
    target: picked.target?.id === baseline.targetId ? picked.target?.points : undefined,
  });
  const name = (chosen === "start" ? "Starting sound · " : "Guided Personal EQ · ") + baseline.name;
  return { chosen, bands, filters, curves, name, appliedPreamp: finishedPreamp(filters) };
}
/** Saves a result's EQ to My Collection and returns the run with the saved EQ's id. */
function saveResult(draft: GuidedDraft, picked: TuningBaseline): GuidedDraft {
  const {baseline} = draft, {filters, curves, name, appliedPreamp} = finishedEq(draft, picked), id = crypto.randomUUID();
  // Saved EQs can sync, so they carry a target only when it may be kept.
  const target = baseline.localOnly ? undefined : curves.preference;
  saveLibraryEq({id,name,source:"Guided Personal EQ",filters,preamp:appliedPreamp,measurementId:baseline.measurementId,headphone:baseline.headphone,
    target:target ? {id:baseline.targetId,name:baseline.name,points:target} : undefined},{refuseIfFull:true});
  return {...draft,savedId:id};
}

/** The same waveform and loop as the other players, over the whole song. In the blind comparison the loop stays as it was matched, so only the playhead moves. */
function GuidedSongPlayer({ engine, playing, getTime, seek, fixedLoop = false }: { engine: GuidedTuner | null; playing: boolean; getTime: () => number; seek: (seconds: number) => void; fixedLoop?: boolean }) {
  const track = engine?.track, loop = engine?.segment ?? null;
  const analysis = useMemo(() => track ? guidedWaveform(track) : null, [track]);
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!playing) return;
    // The canvas has its own audio-clock animation; only update the accessible time readout here.
    const timer = window.setInterval(() => redraw(value => value + 1), 250);
    return () => window.clearInterval(timer);
  }, [playing]);
  if (!engine || !track || !analysis) return null;
  const { duration } = track, position = () => Math.max(0, Math.min(duration, getTime()));
  const changeLoop = (next: LoopRange | null) => { engine.setLoop(next); redraw(value => value + 1); };
  return <div className="gt-song-player" role="group" aria-label="Song player">
    <TrackWaveform compact hideZoom={fixedLoop} hideHeading={fixedLoop} analysis={analysis} position={position()} duration={duration} playing={playing} getPlaybackPosition={position}
      passage={loop} passageActive passageBounds={GUIDED_LOOP_BOUNDS} onLoopChange={fixedLoop ? undefined : changeLoop}
      onSeek={seconds => { seek(seconds); redraw(value => value + 1); }} dynamicRange={0} onDynamicRangeChange={() => {}}/>
    <div><small>{playbackClock(position())} / {playbackClock(duration)}{loop ? ` · Loop ${playbackClock(loop.start)}–${playbackClock(loop.end)}` : fixedLoop ? "" : " · Hold and drag to loop a part"}</small>
      {!fixedLoop && <LoopToggle loop={loop} onToggle={() => changeLoop(loop ? null : loopAt(position(), duration))}/>}</div>
  </div>;
}

export default function GuidedTuning() {
  const agreement = useGuidedAgreement();
  const [ready, setReady] = useState(false), [saved, setSaved] = useState<GuidedDraft | null>(null);
  const [old, setOld] = useState<Record<string, number> | null>(null), [draft, setDraft] = useState<GuidedDraft | null>(null);
  const [baseline, setBaseline] = useState<TuningBaseline>(FIRST_BASELINE);
  const [source, setSource] = useState<Source>(FIRST_SOURCE), [file,setFile] = useState<File | null>(null);
  /** The listener's own files for this visit, with the title, artist and cover picture read from each file. */
  const { own, add } = useOwnMusic();
  /** The saved run being reopened. While set, the setup shows its original choices and asks for anything missing. */
  const [resuming, setResuming] = useState<GuidedDraft | null>(null), [pickerKey, setPickerKey] = useState(0);
  const [volume,setVolume] = useState(START_VOLUME), [playing,setPlaying] = useState(false);
  const [busy,setBusy] = useState(false), [message,setMessage] = useState("");
  /** Whether the Jukebox is open. It stays closed until the listener asks for it. */
  const [storageError,setStorageError] = useState(false), [picking,setPicking] = useState(false);
  const [quick, setQuick] = useState(false);
  /** The start that waits for an answer, because it would replace a run worth keeping. `again` tunes the result on screen again. */
  const [waitingStart, setWaitingStart] = useState<{ go: () => void; again?: boolean } | null>(null), [saveError, setSaveError] = useState("");
  /** Another tab has put a different run in this one's place, so this one is no longer kept. */
  const [replaced, setReplaced] = useState(false);
  const [engine, setEngine] = useState<GuidedTuner | null>(null);
  const tuner = useRef<GuidedTuner | null>(null), loading = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null), setupTitle = useRef<HTMLHeadingElement>(null), playRequest = useRef(0);
  const hadStoredDraft = useRef(false);
  /** The stored run this tab may write over: the one it last read or wrote, or the one a new start replaces. */
  const knownRun = useRef<string | undefined>(undefined);
  /** Whether this page holds a run that a change in another tab must not take off the screen. */
  const holdsRun = useRef(false);
  /** Whether the page was left, so a start that was still waiting for an answer does nothing. */
  const left = useRef(false);
  // Guided has no preset picker. Prime the bounded headroom cache in short
  // batches once a session begins. Save still reads the latest stored rows.
  const inSession = !!draft;
  useEffect(() => {
    if (inSession) return loadLibraryEqs(() => {});
  }, [inSession]);
  const stop = useCallback(() => { ++playRequest.current; tuner.current?.pause(); setPlaying(false); }, []);
  const dropRemovedDraft = useCallback(() => {
    hadStoredDraft.current = false;
    loading.current?.abort(); loading.current = null;
    stop(); void tuner.current?.close(); tuner.current = null;
    setEngine(null); setDraft(null); setSaved(null); setFile(null); setResuming(null); setBusy(false); setPicking(false); setWaitingStart(null); setReplaced(false);
    setBaseline(FIRST_BASELINE); setSource(FIRST_SOURCE); setOld(null);
    setMessage("The saved tuning was cleared in another tab.");
  }, [stop]);
  const keep = useCallback((run: GuidedDraft) => {
    try {
      const stored = localStorage.getItem(DRAFT_KEY), other = parseDraft(stored)?.runId;
      // A foreign tab can remove or replace the run before its storage event reaches this tab.
      if (hadStoredDraft.current && stored === null) return;
      if (other && other !== knownRun.current && other !== run.runId) { setReplaced(true); return; }
      localStorage.setItem(DRAFT_KEY, JSON.stringify(run)); hadStoredDraft.current = true; knownRun.current = run.runId; setReplaced(false);
    } catch { setStorageError(true); }
  }, []);
  usePlaybackOwner("guided", stop);
  useEffect(() => {
    left.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Read browser-only storage after hydration.
    try { const stored = localStorage.getItem(DRAFT_KEY); const run = parseDraft(stored); hadStoredDraft.current = stored !== null; knownRun.current = run?.runId; setSaved(run); setOld(legacyGains(localStorage.getItem(LEGACY_DRAFT_KEY))); } catch { setStorageError(true); }
    setReady(true);
    function storageChanged(event: StorageEvent) {
      if (event.storageArea !== localStorage) return;
      if (event.key === DRAFT_KEY || event.key === null) {
        const current = localStorage.getItem(DRAFT_KEY);
        if (current === null && hadStoredDraft.current) dropRemovedDraft();
        else if (current !== null) {
          const run = parseDraft(current);
          hadStoredDraft.current = true;
          if (holdsRun.current && run?.runId && run.runId !== knownRun.current) setReplaced(true);
          else { setSaved(run); setReplaced(false); }
        }
      }
      if (event.key === LEGACY_DRAFT_KEY || event.key === null) setOld(legacyGains(localStorage.getItem(LEGACY_DRAFT_KEY)));
    }
    window.addEventListener("storage", storageChanged);
    return () => { left.current = true; window.removeEventListener("storage", storageChanged); loading.current?.abort(); stop(); void tuner.current?.close(); tuner.current = null; };
  }, [stop, dropRemovedDraft]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Surface what went wrong with this particular write.
    if (draft) keep(draft);
  }, [draft, keep]);
  useEffect(() => { holdsRun.current = !!draft || replaced; }, [draft, replaced]);
  useEffect(() => { focusStage(heading.current); }, [draft?.stage]);
  // While tuning, the steps play their own settings.
  const playedBands = draft && draft.stage !== "tune" ? draft.bands : null;
  useEffect(() => { if (playedBands) tuner.current?.setBands(playedBands); }, [playedBands]);
  // The well is fetched and this device's graphics are checked while the listener is still choosing.
  useEffect(() => { if (ready) prepareWell(); }, [ready]);
  /** Opens the setup with the run's original target, measurement and song selected, ready to continue. A song that is missing is listed there to choose again. */
  function openResume(run: GuidedDraft) {
    setMessage(""); setFile(null); setResuming(run); setPickerKey(key => key + 1);
    const b = run.baseline;
    setBaseline(b.mode === "stock" ? {mode:"stock"} : {mode:"target", measurement:findSavedMeasurement(b.measurementId), target:null});
    setSource(sourceFor(run.sound)); setPicking(false);
    requestAnimationFrame(() => focusStage(setupTitle.current));
  }
  /** Changes the song in the middle of a run. The tuning is kept. If the new song cannot be loaded, the old one stays. */
  async function changeMusic(nextSource: Source, nextFile: File | null) {
    const audio = tuner.current;
    if (!draft || loading.current) return;
    if (!audio) {
      // A reopened result has no player yet, so the review continues from the setup. The result stays stored until then.
      setSaved(draft); openResume({ ...draft, ...newRecord(), blind:undefined, chosen:undefined, savedId:undefined, stage:"review" });
      setSource(nextSource); setFile(nextFile); setDraft(null);
      return;
    }
    const job = new AbortController(), resume = playing || draft.stage === "compare"; loading.current = job; setBusy(true); setMessage("");
    try {
      const sound = await loadSound(audio, nextSource, nextFile, job.signal);
      if (job.signal.aborted) return;
      stop(); setSource(nextSource); setFile(nextFile); setPicking(false);
      // Blind rounds belong to the song they were heard on, so they are cleared.
      // A comparison or a result belongs to the song it was heard on, so those screens go back to the review.
      setDraft(now => now ? { ...now, ...(now.stage === "result" ? newRecord() : {}), sound, ...songNote(now, sound), blind:undefined, chosen:undefined, savedId:undefined, stage: now.stage === "compare" || now.stage === "result" ? "review" : now.stage } : now);
      if (resume) {
        claimTuningPlayback("guided");
        const id = ++playRequest.current;
        try { const started = await audio.play(); if (id === playRequest.current) setPlaying(started); } catch { if (id === playRequest.current) stop(); }
      }
    } catch (e) { if (!job.signal.aborted) setMessage(e instanceof Error ? e.message : "Could not load the song. The current one is still playing."); }
    finally { if (loading.current === job) { loading.current = null; if (!job.signal.aborted) setBusy(false); } }
  }
  function cancelResume() {
    setResuming(null); setMessage(""); setFile(null); setPicking(false); setPickerKey(key => key + 1);
    setBaseline(FIRST_BASELINE); setSource(FIRST_SOURCE);
  }
  /** Starts a new run at once, or asks first when it would replace one worth keeping. */
  function startOver(go: () => void) {
    const stored = storedRun(), run = replaced ? saved : stored ?? saved;
    const start = () => { knownRun.current = storedRun()?.runId; go(); };
    if (![run, stored].some(item => item && worthKeeping(item))) { start(); return; }
    setSaved(run); setSaveError(""); setWaitingStart({ go: start });
  }
  function saveAndStart() {
    const result = draft ?? saved;
    if (!result || !waitingStart) return;
    try { const run = saveResult(result, baseline); if (!draft) setSaved(run); keep(run); }
    catch (e) { setSaveError(e instanceof Error ? e.message : "Could not save this EQ."); return; }
    setWaitingStart(null); waitingStart.go();
  }
  /** Starts from the choices on the page, or at once on the headphones as they are with a random song. Without a measurement
   * there is nothing to match a target with, so a new run then starts on the headphones as they are too. */
  async function begin(resume?: GuidedDraft, random = false) {
    if (loading.current || left.current) return;
    setMessage(""); setQuick(random);
    const from: { baseline: TuningBaseline; source: Source; file: File | null } = random ? { baseline: { mode: "stock" }, source: randomSource(source), file: null }
      : { baseline: !resume && baseline.mode === "target" && !baseline.measurement ? { mode: "stock" } : baseline, source, file };
    if (resume?.stage === "result") { setDraft(resume); return; }
    const job = new AbortController(); loading.current = job; setBusy(true);
    let audio: GuidedTuner | undefined;
    try {
      audio = new GuidedTuner(volume, resume?.baseline.sampleRate);
      const rate = audio.context.sampleRate;
      if (resume && rate !== resume.baseline.sampleRate) throw Error("This output cannot play the saved sample rate. Select a compatible output or start a new run.");
      if (rate < 32000) throw Error("The sound quality of this output is too low for tuning. This often happens while a headset is in a call. End the call or choose another output, then try again.");
      if (rate > 384000) throw Error("The sample rate of this output is too high for tuning. Lower it or choose another output, then try again.");
      let frozen: Baseline;
      if (!resume) frozen = await freezeBaseline(from.baseline, rate, job.signal);
      else {
        // Continue only over the sound the run started from: the same choices, or ones that fit to the same filters.
        const saved = resume.baseline;
        if (baseline.mode !== saved.mode) throw Error(saved.mode === "stock" ? "This run started from your headphones as they are. Select that again to continue." : "This run started from a target. Select its headphone measurement and target to continue.");
        if (baseline.mode === "stock" || baseline.measurement?.id === saved.measurementId && baseline.target?.id === saved.targetId) frozen = saved;
        else {
          const refit = await freezeBaseline(baseline, rate, job.signal, saved.fit);
          if (!sameStart(refit, saved)) throw Error("This measurement and target make a different starting sound from the one you tuned over. Choose the ones you started with, or start a new tuning.");
          frozen = { ...saved, measurementId: refit.measurementId, targetId: refit.targetId, headphone: refit.headphone, credit: refit.credit };
        }
      }
      const sound = await loadSound(audio, from.source, from.file, job.signal);
      if (job.signal.aborted) return;
      audio.setBase(frozen.filters, frozen.preamp);
      let next: GuidedDraft;
      if (!resume) next = {protocol:GUIDED_PROTOCOL, runId:newRunId(), headphoneType:from.baseline.mode === "target" ? from.baseline.measurement?.type : undefined, baseline:frozen, sound, bands:freshBands(), step:0, stage:"tune"};
      else if (sameSound(sound, resume.sound)) next = { ...resume, baseline:frozen, sound:resume.sound };
      else {
        // A different song keeps the bands, but blind rounds belong to the song they were heard on.
        next = { ...resume, baseline:frozen, sound, ...songNote(resume, sound), blind:undefined, chosen:undefined, stage: resume.stage === "compare" ? "review" : resume.stage };
        if (resume.blind || resume.stage === "compare") setMessage(SONG_NOTE);
      }
      // An earlier method's run that is tuned again here goes through the steps, so it takes their protocol name.
      if (next.stage === "tune") next = { ...next, protocol:GUIDED_PROTOCOL };
      audio.setBands(next.bands); await tuner.current?.close();
      if (job.signal.aborted) return;
      tuner.current = audio; setEngine(audio); audio = undefined;
      setSource(from.source); setFile(from.file); setPicking(false);
      setDraft(next); setSaved(null); setResuming(null);
    } catch (e) { if (!job.signal.aborted) setMessage(e instanceof Error ? e.message : "Could not load the sound. Try again."); }
    finally { await audio?.close(); if (loading.current === job) { loading.current = null; if (!job.signal.aborted) setBusy(false); } }
  }
  async function togglePlay() {
    if (playing) { stop(); return; }
    const audio = tuner.current; if (!audio) return;
    claimTuningPlayback("guided");
    const id = ++playRequest.current;
    try { const started = await audio.play(); if (id === playRequest.current) setPlaying(started); }
    catch { if (id === playRequest.current) { stop(); setMessage("Playback could not start. Try Play again."); } }
  }
  function changeVolume(v: number) { setVolume(v); tuner.current?.setVolume(v); }
  /** Starts the steps again from the present sound. The earlier tries and comparison belong to the sound before. A finished result keeps its own record. */
  function tuneAgain() {
    if (!draft) return;
    const go = () => reopen({ ...draft, ...(draft.stage === "result" ? { ...newRecord(), walk:undefined } : {}), stage:"tune", step:0, first:undefined, tries:undefined, songChanged:undefined, blind:undefined, chosen:undefined, savedId:undefined });
    if (draft.stage !== "result" || !worthKeeping(draft)) { go(); return; }
    setSaveError(""); setWaitingStart({ go, again: true });
  }
  function reopen(next: GuidedDraft) {
    stop(); setMessage("");
    if (next.stage === "tune") next = { ...next, protocol:GUIDED_PROTOCOL };
    if (!tuner.current && next.stage !== "result") { setSaved(next); setDraft(null); }
    else setDraft(next);
  }
  function showSetup() {
    if (draft) setSaved(draft);
    stop(); void tuner.current?.close(); tuner.current = null; setEngine(null); setDraft(null); setMessage(""); setPicking(false);
    requestAnimationFrame(() => focusStage(setupTitle.current));
  }
  const onNow = draft?.sound, songUrl = onNow?.kind === "track" ? listeningPool.find(row => row.filename === onNow.trackKey)?.url : undefined;
  const stepSong = useSongSteps(onNow?.kind === "file" ? file : songUrl ?? null, own.map(row => row.file), song => {
    if (typeof song !== "string") { void changeMusic("file", song); return; }
    const track = listeningPool.find(row => row.url === song);
    if (track) void changeMusic(track.filename, null);
  });
  const selection = {
    files: own, addFiles: add, selectedFile: file ?? undefined,
    selectedUrl: listeningPool.find(track => track.filename === source)?.url,
  };
  const intro = <header className="gt-head"><GuidedSteps current="Setup"/><h1 ref={setupTitle} tabIndex={-1}>{resuming ? "Continue Your Last Session" : "Guided Personal EQ"}</h1><p>{resuming ? "Your starting sound and song are selected below. Check them, then continue where you left off." : "Set bass, treble, ear gain and mids by ear, then compare your EQ with the sound you started from."}</p></header>;
  if (!ready) return <main className="gt gt-loading">{intro}<p role="status">Loading…</p></main>;
  const storageStatus = storageError ? <p role="status">Browser storage is unavailable. Download your finished EQ before leaving.</p>
    : replaced ? <p role="status">Another tab has started a different tuning, and only that one is kept on this device. Finish here and save your EQ before you leave this page.</p> : null;
  const messageLine = message && (message === SONG_NOTE ? <p className="gt-quiet" role="status">{message}</p> : <p className="gt-error" role="alert">{message}</p>);
  const startQuestion = (run: GuidedDraft) => {
    if (!waitingStart) return null;
    const { go, again } = waitingStart, unsaved = run.stage === "result" && worthKeeping(run);
    return <Sheet open onClose={() => setWaitingStart(null)} title={again ? "Tune it again?" : "Start a new tuning?"} actions={<>
      <Button weight="quiet" onClick={() => setWaitingStart(null)}>Go back</Button>
      <Button onClick={() => { setWaitingStart(null); go(); }}>{again ? "Tune again" : "Start anyway"}</Button>
      {unsaved && <Button weight="primary" onClick={saveAndStart}>{again ? "Save and tune again" : "Save and start"}</Button>}
    </>}>
      {worthKeeping(run) && <p>{again ? "This result is not saved, and tuning it again replaces it. You can save it to My Collection first." : unsaved ? "Your last result is not saved, and a new tuning replaces it. You can save it to My Collection first." : "Your last session is not finished, and a new tuning replaces it."}</p>}
      {replaced && !again && <p>Another tab has started a different tuning. A new one here replaces it.</p>}
      {saveError && <p className="gt-error" role="alert">{saveError}</p>}
    </Sheet>;
  };
  if (!draft) {
    const r = resuming?.baseline;
    // What a resumed run still needs before it can continue. Each item asks the listener to choose it again.
    const missing = !resuming ? [] : [
      r?.mode === "target" && baseline.mode === "target" && !baseline.measurement && "Your headphone measurement" + (r.headphone ? " (" + r.headphone + ")" : ""),
      r?.mode === "target" && baseline.mode === "target" && !baseline.target && "Your target (" + r.name + ")",
      source === "" && (resuming.sound.kind === "noise" ? "A song to listen to, because pink noise is no longer offered" : "A song, because " + soundName(resuming.sound) + " is no longer in the library"),
      source === "file" && !file && (resuming.sound.kind === "file" ? "Your audio file (" + resuming.sound.name + ")" : "An audio file"),
    ].filter((item): item is string => !!item);
    const chosen: MusicRow | null = source === "file" ? own.find(row => row.file === file) ?? (file ? { title: file.name.replace(/\.[^.]+$/, ""), artist: "Your music", own: true } : null)
      : listeningPool.find(row => row.filename === source) ?? null;
    const waiting = busy || agreement.checking, unmeasured = !resuming && baseline.mode === "target" && !baseline.measurement, customized = baseline.mode === "target" && !unmeasured || source !== FIRST_SOURCE;
    return <main className="gt gt-setup">
    {intro}
    {saved && !resuming && <Surface className="gt-card"><h2>{saved.stage === "result" ? "Your Last Result" : "Continue Your Last Session"}</h2>
      <p>{describe(saved.baseline)} · {soundName(saved.sound)}</p>
      <Button disabled={waiting} onClick={()=>saved.stage === "result" ? void begin(saved) : openResume(saved)}>{saved.stage === "result" ? "Open saved result" : "Continue this session"}</Button></Surface>}
    {old && !resuming && <details className="gt-section"><summary>Earlier five-band tuning</summary><p>Your previous guide used fixed-frequency controls. These were your last settings.</p><p>{Object.entries(old).map(([k,v])=>k+" "+v+" dB").join(" · ")}</p><p>The earlier draft did not store its headphone fit. EQs you saved are available in <Link href="/you">My Collection</Link>.</p></details>}
    {!resuming && <section className="gt-quick" aria-labelledby="gt-quick-title"><div><h2 id="gt-quick-title">Quick Start</h2><p className="gt-quiet">Your headphones as they are, with a random song. You can change the song while you tune.</p></div>
      <Button weight={customized ? undefined : "primary"} disabled={waiting} onClick={()=>startOver(()=>{ setQuick(true); setMessage(""); void agreement.ask(()=>void begin(undefined, true)); })}><Shuffle size={18} aria-hidden="true"/>{waiting && quick ? "Preparing sound…" : "Start now"}</Button>
      {message && quick && <p className="gt-error" role="alert">{message}</p>}</section>}
    <div className="gt-own">
    <h2>{resuming ? "Your Setup" : "Or Set It Up Yourself"}</h2>
    <TuningBaselinePicker key={pickerKey} value={baseline} onChange={setBaseline} disabled={waiting} restoreTargetId={!r ? GUIDED_TARGET_ID : r.mode === "target" ? r.targetId : undefined} tool={r ? undefined : "guided"}/>
    <section className="gt-section" aria-labelledby="gt-music-title"><h3 id="gt-music-title">Music</h3>
      <div className="gt-song">{chosen ? <p className="gt-now"><Cover row={chosen} size={48} eager/><span><strong>{musicDisplayTitle(chosen.title, chosen.url)}</strong><small>{chosen.artist}</small></span></p> : <p className="gt-now">No song chosen yet</p>}
        <button type="button" className="gt-change-button" disabled={waiting} onClick={() => { setSource(randomSource(source)); setFile(null); setPicking(false); setMessage(""); }}><Shuffle size={18} aria-hidden="true"/>Random song</button>
        <button type="button" className="gt-change-button" aria-haspopup="dialog" disabled={waiting} onClick={() => setPicking(true)}><Music size={18} aria-hidden="true"/>Choose music</button></div>
      <MusicSheet key={pickerKey} open={picking && !busy} onClose={() => setPicking(false)} {...selection} note="Previews play without EQ." onPick={song => {
        setFile(song.file ?? null);
        setSource(song.file ? "file" : song.filename ?? "");
        setMessage("");
      }}/>
      <p className="gt-quiet">The whole song plays while you tune, and you can loop any part of it. Start at a comfortable volume.</p>
    </section>
    </div>
    {missing.length > 0 && <div className="gt-section" role="status"><p>Before you continue, choose again:</p><ul>{missing.map(item => <li key={item}>{item}</li>)}</ul></div>}
    {message && !(quick && !resuming) && <p className="gt-error" role="alert">{message}</p>}
    {storageStatus}
    {unmeasured && <p className="gt-quiet">No headphones chosen yet. You can still start, with your headphones as they are.</p>}
    <div className="gt-actions">{resuming
      ? <><Button weight="primary" disabled={waiting || missing.length > 0} onClick={()=>void agreement.ask(()=>void begin(resuming))}>{waiting?"Preparing sound…":"Continue tuning"}</Button><Button disabled={waiting} onClick={cancelResume}>Start a new tuning instead</Button></>
      : <Button weight={customized ? "primary" : undefined} disabled={waiting || baseline.mode==="target" && !unmeasured && !baseline.target || source==="file" && !file || source===""} onClick={()=>startOver(()=>{ setQuick(false); setMessage(""); void agreement.ask(()=>void begin()); })}>{waiting && !quick?"Preparing sound…":saved?"Start a new tuning":"Start tuning"}</Button>}</div>
    <LocalNote/>
    <p className="gt-quiet"><Link href="/glossary/methodology#personal-tuning">Tuning method and credits</Link></p>
    {saved && startQuestion(saved)}
    {agreement.dialog}
  </main>;
  }
  const startName = startNameFor(draft.baseline), plays = draft.stage === "tune" || draft.stage === "review";
  const changeButton = <button type="button" className="gt-change-button" aria-haspopup="dialog" disabled={busy} onClick={()=>setPicking(true)}><Music size={18} aria-hidden="true"/>Change music</button>;
  const changePanel = (note: string) => <MusicSheet open={picking && !busy} onClose={() => setPicking(false)} {...selection} note={`Previews play without EQ. ${note}`} onPick={song => {
    if (song.file) void changeMusic("file", song.file);
    else if (song.filename) void changeMusic(song.filename, null);
  }}/>;
  const sound = draft.sound;
  const ownRow = sound.kind === "file" ? own.find(row => row.file === file) : undefined;
  const libraryRow = sound.kind === "track" ? listeningPool.find(row => row.filename === sound.trackKey) : undefined;
  const nowPlaying: MusicRow | null = sound.kind === "noise" ? null
    : ownRow ? { ...ownRow, own: true } : libraryRow ?? { title: sound.name.replace(/\.[^.]+$/, ""), artist: sound.kind === "file" ? "Your music" : "", own: sound.kind === "file" };
  /** The song and its Change music control. While tuning and in the review, the player and volume are here too. */
  const music = (note: string) => <section className="gt-song" aria-label="Music">{draft.stage === "review" && <SongTransport onStep={stepSong} disabled={busy}><PlayButton playing={playing} onClick={() => void togglePlay()}/></SongTransport>}
    {nowPlaying ? <p className="gt-now"><Cover row={nowPlaying} size={48} eager/><span><strong>{musicDisplayTitle(nowPlaying.title, nowPlaying.url)}</strong><small>{nowPlaying.artist}</small></span></p> : <p className="gt-now">{soundName(draft.sound)}</p>}{songUrl && <SongVote url={songUrl}/>}{changeButton}
    {plays && listeningPool.length > 1 && <button type="button" className="gt-change-button" disabled={busy}
      onClick={() => void changeMusic(randomSource(source), null)}><Shuffle size={18} aria-hidden="true"/>Random song</button>}
    {plays && <label className="gt-volume"><span className="gt-label"><Volume2 size={18} aria-hidden="true"/>Volume</span><input type="range" min={0} max={1} step={.01} value={volume} aria-valuetext={volumeText(volume)} onChange={e=>changeVolume(Number(e.target.value))}/></label>}
    {plays && <EarSetup/>}
    {plays && <GuidedSongPlayer engine={engine} playing={playing} getTime={() => engine?.time ?? 0} seek={seconds => engine?.seek(seconds)}/>}
    {busy && <p className="gt-quiet" role="status">Loading the song…</p>}{messageLine}{changePanel(note)}</section>;
  if (draft.stage==="tune") return <GuidedTune draft={draft} engine={engine} playing={playing} busy={busy} volume={volume} heading={heading} status={storageStatus}
    music={music("Your tuning is kept when you change the song.")} onPlay={() => void togglePlay()} onSong={stepSong} onSetup={showSetup} onStep={next => setDraft({...draft, ...next})}
    onFinish={(tries, walk) => { stop(); setDraft({...draft, walk, bands:tries[tries.kept], tries, first:undefined, step:0, stage:"review"}); }}/>;
  if (draft.stage==="review") return <main className="gt"><header className="gt-head"><GuidedSteps current="Review"/><h1 ref={heading} tabIndex={-1}>{draft.tries ? "This Is Your Sound" : "Review Your Tuning"}</h1>
      {draft.tries && <p>{draft.tries.how === "blind" ? "You chose this run by ear, without knowing which one it was. These are its exact values." : "Your first run and blind run matched on every band. These are the exact values of the blind run."}</p>}
      <p className="gt-quiet">{describe(draft.baseline)} · {nowPlaying ? musicDisplayTitle(nowPlaying.title, nowPlaying.url) : soundName(draft.sound)}</p></header>
    <div className="gt-overview"><SoundPicture bands={draft.bands}/><BandSummary draft={draft}/></div>
    <GuidedGraph baseline={draft.baseline} bands={draft.bands} compare={draft.headphoneType}/>{storageStatus}
    {music("Your tuning is kept when you change the song.")}
    <p className="gt-quiet">The blind comparison plays the whole song, or only the part you loop. Loop the part you know best for the closest loudness match.</p>
    <div className="gt-actions"><Button onClick={tuneAgain}>Tune it again</Button>
      <Button weight="primary" onClick={()=>reopen({...draft,stage:"compare"})}>Blind comparison</Button>
      <Button onClick={()=>reopen({...draft,stage:"result",blind:{state:"skipped",rounds:[]}})}>Finish without comparing</Button></div></main>;
  if (draft.stage==="compare") return <Compare music={music("Changing the song takes you back to the review, and the comparison starts again on the new song. Your tuning is kept.")} engine={engine} draft={draft} volume={volume} onVolume={changeVolume} startName={startName} heading={heading}
    onBack={()=>reopen({...draft,stage:"review"})} onDone={blind=>{
      const counts = blind.state==="unavailable"?null:blindTally(blind.rounds);
      setDraft({...draft, stage:"result", blind, chosen:counts && counts.start>counts.tuned && blind.state==="chosen"?"start":"tuned"});
    }}/>;
  return <><Result music={music("Changing the song takes you back to the review, so you can compare again on the new song. Your tuning is kept.")} draft={draft} picked={baseline} onChange={setDraft} storageStatus={storageStatus} onReview={tuneAgain} onRestart={showSetup}/>{startQuestion(draft)}</>;
}
/** Where a Guided session is kept, shown before a run starts and on its result. Device Sync never copies the session itself. */
function LocalNote() {
  return <p className="gt-quiet">Your session stays on this device. If you have agreed to take part in research, we also save a private record of each finished run and its settings, without your audio or measurement. <Link href="/privacy#privacy-guided-tuning">What we save</Link>. EQs you save to <Link href="/you">My Collection</Link> can sync to your approved devices.</p>;
}
/** Blind results as plain counts for the song that was tested. Five rounds is a guide, not a test, so only counts are shown. */
function BlindCounts({ draft }: { draft: GuidedDraft }) {
  const { blind } = draft;
  if (!blind || blind.state === "unavailable") return <p className="gt-quiet">{blind?.reason ?? "You finished without a blind comparison."}</p>;
  const counts = blindTally(blind.rounds), total = counts.tuned + counts.start + counts.none;
  if (!total) return <p className="gt-quiet">You finished without a blind comparison.</p>;
  const times = (n: number) => n === 1 ? "1 time" : n + " times";
  return <section className="gt-section"><h2>Blind Comparison</h2>
    <p>On {soundName(draft.sound)}, over {total} {total === 1 ? "round" : "rounds"}{blind.state === "skipped" ? " (stopped early)" : ""}:</p>
    <table className="gt-table"><caption className="sr-only">Blind comparison choices</caption><tbody>
      <tr><th scope="row">Your tuning</th><td>{times(counts.tuned)}</td></tr>
      <tr><th scope="row">Starting sound</th><td>{times(counts.start)}</td></tr>
      <tr><th scope="row">No preference</th><td>{times(counts.none)}</td></tr>
    </tbody></table></section>;
}
const signed = (gain: number) => `${gain > 0 ? "+" : gain < 0 ? "−" : ""}${Math.abs(gain).toFixed(1)} dB`;
/** The exact settings, and how closely the two tries of each band agree. */
function BandSummary({ draft }: { draft: GuidedDraft }) {
  const { bands, tries } = draft;
  return <table className="gt-table"><caption className="sr-only">Your settings</caption><thead><tr><th scope="col">Band</th><th scope="col">Change</th><th scope="col">At</th>{tries && <th scope="col">First and blind run</th>}</tr></thead>
    <tbody>{REGIONS.map((region, i) => <tr key={region.key}><th scope="row">{region.name}</th><td>{signed(bands[i].gain)}</td><td>{bands[i].hz.toLocaleString("en-US")} Hz</td>
      {tries && <td>{bandGap(i, tries.first[i], tries.again[i]).toFixed(1)} dB apart</td>}</tr>)}</tbody></table>;
}
function Compare({ music, engine, draft, volume, onVolume, startName, heading, onBack, onDone }: {
  music: React.ReactNode; engine: GuidedTuner | null; draft: GuidedDraft; volume: number; onVolume: (value: number) => void; startName: string;
  heading: React.RefObject<HTMLHeadingElement | null>; onBack: () => void; onDone: (outcome: BlindOutcome) => void;
}) {
  const same = guidedFilters(draft.bands).length === 0;
  // The letter the tuning hides behind is drawn afresh for every round, once per visit, and never rendered.
  const [hiding] = useState<(0 | 1)[]>(() => Array.from(crypto.getRandomValues(new Uint8Array(BLIND_ROUNDS)), value => (value & 1) as 0 | 1));
  const [state, setState] = useState<"preparing" | "ready" | "failed">(same || !engine?.track ? "failed" : "preparing");
  const [reason, setReason] = useState(same ? "Your tuning is the same as the starting sound, so there is nothing to compare." : !engine?.track ? "The song could not be loaded. Reopen the run to restore it." : "");
  const [rounds, setRounds] = useState<BlindRound[]>([]);
  const [side, setSide] = useState<0 | 1>(0);
  const [playing, setPlaying] = useState(false);
  const [heardSides, setHeardSides] = useState<[boolean, boolean]>([false, false]);
  const [differenceLu, setDifferenceLu] = useState(0);
  const player = useRef<BlindEqPlayer | null>(null);
  /** Starting sound first, tuning second, with the gain that matches their loudness. Reordered per round. */
  const matched = useRef<{ presets: [EqPreset, EqPreset]; gains: [number, number] } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const round = rounds.length;
  const startRequest = useRef(0);
  const [playError, setPlayError] = useState("");
  const stop = useCallback(() => {
    startRequest.current++;
    player.current?.pause();
    if (timer.current) clearTimeout(timer.current);
    setPlaying(false);
  }, []);
  usePlaybackOwner("blind", stop);

  useEffect(() => {
    if (same || !engine?.track) return;
    const abort = new AbortController(), part = comparisonSource(engine.context, engine.track, engine.loop);
    const channel = (filters: PresetFilter[]) => ({ preampDb: engine.preampDb, filters: filters.map(filter => ({ ...filter, type: filter.type ?? "PK" as const })) });
    const preset = (name: string, filters: PresetFilter[]): EqPreset => ({ name, channels: [channel(filters), channel(filters)] });
    const presets: [EqPreset, EqPreset] = [preset("Start", draft.baseline.filters), preset("Tuned", exactFilters(draft.baseline, draft.bands))];
    preparePassageLevelMatch(part.buffer, presets, part.start, part.end, null, abort.signal, true).then(match => {
      if (abort.signal.aborted) return;
      matched.current = { presets, gains: [match.gains[0] * part.trim, match.gains[1] * part.trim] };
      player.current = new BlindEqPlayer(engine.context);
      player.current.seek(engine.time);
      player.current.setVolume(volume);
      setDifferenceLu(match.differenceLu); setState("ready");
    }).catch(error => { if (!abort.signal.aborted) { setReason(error instanceof Error ? error.message : "The two sounds could not be matched in loudness."); setState("failed"); } });
    return () => { stop(); abort.abort(); if (timer.current) clearTimeout(timer.current); void player.current?.close(); player.current = null; };
    // Prepared once for the tuning this screen opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { focusStage(heading.current); }, [heading]);

  // A side counts as heard after two seconds of it playing without a switch.
  function listenTo(next: 0 | 1, nowPlaying: boolean) {
    if (timer.current) clearTimeout(timer.current);
    if (nowPlaying) timer.current = setTimeout(() => { if (player.current?.playing) setHeardSides(current => next === 0 ? [true, current[1]] : [current[0], true]); }, 2000);
  }
  /** Starts the pair for one round with the tuning behind that round's letter. */
  function start(forRound: number, onSide: 0 | 1) {
    const current = player.current, pair = matched.current, track = engine?.track;
    if (!current || !pair || !track || !engine) return false;
    const tunedFirst = hiding[forRound] === 0;
    current.playTrack(track, tunedFirst ? [pair.presets[1], pair.presets[0]] : pair.presets, tunedFirst ? [pair.gains[1], pair.gains[0]] : pair.gains, onSide, engine.loop);
    return true;
  }
  async function toggle() {
    const current = player.current;
    if (!current) return;
    if (playing) { stop(); return; }
    claimTuningPlayback("blind");
    const request = ++startRequest.current;
    try {
      await current.resume();
      if (request === startRequest.current && current.context.state === "running" && start(round, side)) { setPlaying(true); listenTo(side, volume>0); setPlayError(""); }
    } catch { if (request === startRequest.current) { stop(); setPlayError("Playback could not start. Try Play again."); } }
  }
  /** Moves both sides to another place in the song. A looped part stays the part that was matched. */
  function jump(seconds: number) {
    const current = player.current;
    if (!current || !engine) return;
    current.seek(insideLoop(engine.segment, seconds));
    if (playing) start(round, side);
  }
  function choose(next: 0 | 1) { setSide(next); player.current?.switch(next); listenTo(next, playing && volume>0); }
  function pick(letter: 0 | 1 | null) {
    const tunedSide = hiding[round];
    const done = [...rounds, { tunedSide: tunedSide === 0 ? "A" as const : "B" as const, preferred: letter === null ? "none" as const : letter === tunedSide ? "tuned" as const : "start" as const }];
    if (done.length >= BLIND_ROUNDS) { player.current?.pause(); onDone({ state: "chosen", rounds: done, differenceLu }); return; }
    // Next round: the letters are dealt again, nothing counts as heard yet, and the music carries on from A.
    setRounds(done); setHeardSides([false, false]); setSide(0);
    if (playing) { player.current?.pause(); if (start(done.length, 0)) listenTo(0, volume>0); else setPlaying(false); }
    focusStage(heading.current);
  }
  const both = heardSides[0] && heardSides[1];

  return <main className="gt">
    <header className="gt-head"><GuidedSteps current="Review"/><p className="gt-kicker">Blind comparison{state === "ready" ? ` · round ${round + 1} of ${BLIND_ROUNDS}` : ""}</p><h1 ref={heading} tabIndex={-1}>Which Do You Prefer?</h1>
      <p>One of these is your tuning and the other is {startName}. They are matched in loudness over {engine?.segment ? "the part you loop" : "the whole song"} and you are not told which is which. The letters are shuffled again every round.</p></header>
    {playError && <p className="gt-error" role="alert">{playError}</p>}
    {state === "preparing" && <p className="gt-quiet" role="status">Matching the loudness of the two sounds…</p>}
    {state === "failed" && <div className="gt-section"><p role="alert">{reason}</p><p className="gt-quiet">You can go on without the comparison. It is recorded as not available, not as “no preference”.</p></div>}
    {state === "ready" && <>
      <>
        <div className="gt-tiles" role="group" aria-label="Sound to hear">
          <Tile tone="a" active={side === 0} title="A" caption={heardSides[0] ? "Heard" : "Not heard yet"} onClick={() => choose(0)}/>
          <Tile tone="b" active={side === 1} title="B" caption={heardSides[1] ? "Heard" : "Not heard yet"} onClick={() => choose(1)}/>
        </div>
        <div className="gt-transport">
          <PlayButton playing={playing} onClick={() => void toggle()}/>
          <GuidedSongPlayer engine={engine} playing={playing} getTime={() => player.current?.time ?? 0} seek={jump} fixedLoop/>
          <label className="gt-volume"><span>Volume</span><input type="range" min={0} max={1} step={.01} value={volume} aria-valuetext={volumeText(volume)} onChange={event => { const value = Number(event.target.value); onVolume(value); player.current?.setVolume(value); if (!value || !volume) listenTo(side,playing && value>0); }}/></label>
          <EarSetup/>
        </div>
      </>
      <p className="gt-quiet" id="gt-both" role="status">{both ? `Round ${round + 1} of ${BLIND_ROUNDS}: choose when you are ready.` : `Round ${round + 1} of ${BLIND_ROUNDS}: listen to A and to B for a couple of seconds each to unlock the choice.`}</p>
      <div className="gt-actions" role="group" aria-label="Your preference" aria-describedby="gt-both">
        <Button tone="a" disabled={!both} onClick={() => pick(0)}>I prefer A</Button>
        <Button tone="b" disabled={!both} onClick={() => pick(1)}>I prefer B</Button>
        <Button disabled={!both} onClick={() => pick(null)}>No preference</Button>
      </div>
    </>}
    <div className="gt-actions">
      <Button onClick={() => { player.current?.pause(); onBack(); }}>Back</Button>
      {state === "failed"
        ? <Button weight="primary" onClick={() => onDone({ state: "unavailable", reason })}>Continue</Button>
        : <Button weight="quiet" onClick={() => { player.current?.pause(); onDone({ state: "skipped", rounds }); }}>{round ? "Stop the comparison here" : "Skip the comparison"}</Button>}
    </div>
    {music}
  </main>;
}

function Result({ music, draft, picked, onChange, storageStatus, onReview, onRestart }: {
  music: React.ReactNode; draft: GuidedDraft; picked: TuningBaseline; onChange: (next: GuidedDraft) => void; storageStatus: React.ReactNode; onReview: () => void; onRestart: () => void;
}) {
  const [note,setNote] = useState(""), title = useRef<HTMLHeadingElement>(null);
  useEffect(()=>{ focusStage(title.current); },[]);
  useRecordedRun(draft, onChange);
  const {baseline} = draft;
  const {chosen,bands,filters,curves,name,appliedPreamp} = finishedEq(draft, picked);
  const neutral = baseline.mode === "stock" && guidedFilters(bands).length === 0;
  const collectedId = useSyncExternalStore(watchCollection, () => isCollected(draft.savedId) ? draft.savedId : undefined, () => undefined);
  function save() {
    try { onChange(saveResult(draft, picked)); setNote(SAVED_NOTE); }
    catch(e) {setNote(e instanceof Error?e.message:"Could not save this EQ.");}
  }
  const label={...aboutRun(baseline),part:"main" as const,fit:{filters,sampleRate:baseline.sampleRate},format:"Guided-EQ",notes:chosen==="start"?["This is the starting sound, without my tuning."]:[]};
  function choose(which: "start"|"tuned") { if (which!==chosen) {onChange({...draft,chosen:which,savedId:undefined});setNote("");} }
  return <main className="gt"><header className="gt-head"><GuidedSteps current="Save"/><h1 ref={title} tabIndex={-1}>Your EQ</h1><p>{describe(baseline)}</p></header>
    <BlindCounts draft={draft}/>
    <section className="gt-section"><h2>Sound to Keep</h2>
    <div className="gt-pair"><Button aria-pressed={chosen==="tuned"} onClick={()=>choose("tuned")}>Your tuning</Button>
      <Button aria-pressed={chosen==="start"} onClick={()=>choose("start")}>Starting sound</Button></div></section>
    {chosen==="tuned" && <div className="gt-overview"><SoundPicture bands={bands}/><BandSummary draft={draft}/></div>}
    <GuidedGraph baseline={baseline} bands={bands} compare={draft.headphoneType}/>
    <p className="gt-quiet">{(neutral ? "This flat preset keeps your headphones’ tone. " : "The EQ keeps the filters you heard. ") + "Its preamp, " + appliedPreamp.toFixed(1).replace("-", "−") + " dB, leaves just enough room to avoid clipping with any song, so it can play louder or quieter than it did here. Loudness change: " + signedDb(eqLoudness([{ preampDb: appliedPreamp, filters }], baseline.sampleRate)) + " for typical music, compared with no EQ."}</p>
    <div className="gt-actions"><Button weight="primary" onClick={()=>{try{download(exportName(label,"txt"),noteEqText(exactEqText(filters,appliedPreamp,name,draft.protocol),label));}catch(e){setNote(e instanceof Error?e.message:"Could not export this EQ.");}}}><Download size={18} aria-hidden="true"/>Download EQ</Button>
      <Button disabled={!!collectedId} onClick={save}>{collectedId?"Saved":"Save to my collection"}</Button>
      {collectedId && <Link href={"/preference-tuning#saved-eq="+encodeURIComponent(collectedId)}>Fine-tune this saved EQ</Link>}</div>
    <ExportNameEditor names={settings=>[exportName(label,"txt",settings)]}/>
    {note && (note !== SAVED_NOTE || collectedId) && <p role="status">{note}</p>}{storageStatus}
    {baseline.mode === "target" && <CurveDownloads baseline={baseline} curves={curves} tuned={chosen === "tuned"}/>}
    <LocalNote/>
    <div className="gt-actions gt-ruled"><Button onClick={onReview}>Tune it again</Button><Button onClick={onRestart}>Back to setup</Button></div>{music}</main>;
}

/** The curves behind the result: the headphones as measured, the target the run started from, and that target with the tuning added. */
function CurveDownloads({ baseline, curves, tuned }: { baseline: Baseline; curves: ReturnType<typeof resultCurves>; tuned: boolean }) {
  const level = "Level in dB, 0 dB at 1 kHz";
  const files = [
    { label: "Raw response", what: "your headphones as measured", file: "raw-response", points: curves.raw,
      notes: ["Raw response: " + baseline.headphone, ...(baseline.credit ? ["Measured by: " + baseline.credit] : []), level] },
    { label: "Original target", what: "the target you started from", file: "original-target", points: curves.target, notes: ["Original target: " + baseline.name, level] },
    // The starting sound adds nothing to the target, so its preference curve would be the original target again.
    { label: "Preference curve", what: "your preference curve, which is that target with your tuning added", file: "preference-curve", points: tuned ? curves.preference : undefined,
      notes: ["Preference curve: " + baseline.name + " with my tuning from Guided Personal EQ", "Level in dB, 0 dB at 1 kHz before the tuning"] },
  ].flatMap(({ points, ...row }) => points ? [{ ...row, points }] : []);
  function downloadCurve(row: typeof files[number]) {
    const { headphones, target, ...about } = aboutRun(baseline), raw = row.file === "raw-response";
    const label = { ...about, headphones, target: raw ? undefined : target, part: "curve" as const, kind: raw ? "Headphone-Measurement" : row.file === "preference-curve" ? "Preference-Target-Curve" : "Target-Curve", measured: raw };
    download(exportName(label, "txt"), noteCurveText(curveText(row.points, row.notes.filter(note => !/^(Raw response|Measured by|Original target): /.test(note))), label));
  }
  return <section className="gt-section gt-ruled" aria-labelledby="gt-curves"><h2 id="gt-curves">Download the Curves</h2>
    {files.length > 0 && <><p className="gt-quiet">Text files of {new Intl.ListFormat("en").format(files.map(row => row.what))}.</p>
      <div className="gt-actions">{files.map(row => <Button key={row.file} onClick={() => downloadCurve(row)}><Download size={18} aria-hidden="true"/>{row.label}</Button>)}</div></>}
    {files.length > 0 && <p className="gt-quiet">In another EQ app, load Raw response as the headphones and the other curves as targets. Adding this EQ to a target curve would count your tuning twice.</p>}
    {baseline.localOnly && <p className="gt-quiet">{files.length ? "This target is not stored with your tuning. Download what you need before you close or reload this page."
      : "This target was not stored with your tuning, so its curves are no longer here. Your EQ is complete without them."}</p>}
  </section>;
}
