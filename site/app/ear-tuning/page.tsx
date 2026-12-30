"use client";
import JukeboxButton from "@/components/jukebox-button";

import { PERSONAL_AREA_TITLE } from "@/lib/personal-area";
import Link from "next/link";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { AudioLines, Save, SlidersHorizontal, Trash2 } from "lucide-react";
import BeforeYouListen from "@/components/before-you-listen";
import MusicPreview from "@/components/music-preview";
import PlayButton from "@/components/play-button";
import { SongTransport, SongVote } from "@/components/song-controls";
import { useSongSteps } from "@/lib/use-song-steps";
import type { PeqFilter } from "@/lib/autoeq";
import { fitAutoEqAsync } from "@/lib/autoeq-client";
import type { AutoEqFit } from "@/lib/autoeq-fit";
import AutoEqCurveStatus from "@/components/autoeq-curve-status";
import ExportNameEditor from "@/components/export-name-editor";
import { exportName, measuredBy, noteEqText, type Label } from "@/lib/export-label";
import { TargetCurveDownloads } from "@/components/target-curve-downloads";
import { useAutoEqSourceCurves } from "@/lib/use-autoeq-source-curves";
import { autoEqPickerTargets, autoEqTargetStorageKey, isSourceAutoEqTarget, readLocalAutoEqTargets } from "@/lib/autoeq-target-sources";
import { downloadLocalFile } from "@/lib/channel-match-export";
import type { Point } from "@/lib/curves";
import { EarTuningAudio, EAR_ADJUSTMENT_LIMIT, EAR_LOW_HZ, EAR_HIGH_HZ, EAR_SWEEP_SECONDS, type EarSignal } from "@/lib/ear-tuning-audio";
import { JOINT_FITTER, fitSampleRate, sampleRateNote } from "@/lib/fitter-settings";
import type { HeadphoneMeasurement } from "@/lib/measurement";
import { curatedSongPeaks } from "@/lib/curated-song-peaks";
import { listeningPool } from "@/lib/music-catalog";
import type { SongPeaks } from "@/lib/song-peaks";
import { LIBRARY_EQ_FILTER_LIMIT, libraryEqPreamp, loadLibraryEqs, saveLibraryEq, type LibraryEq } from "@/lib/music-library-eq";
import FrequencyNavigator from "./frequency-navigator";
import SetupOffer from "@/components/setup-offer";
import { currentSetup, newSetup, sameHeadphone, setupChanges, setupNames, setupSeen, shareSetup, type SharedSetup } from "@/lib/shared-setup";
import { FINDER_SESSION_KEY, keepInTab, keptInTab } from "@/lib/tab-memory";
import EarTuningGuide from "./guide";
import PeakDipIcon from "./peak-dip-icon";
import { useEarPlaybackKeys } from "./playback-keys";
import RankedPractice from "./ranked-practice";
import { gainLimit, type Adjustment, type AdjustmentEditor } from "./adjustment-handles";
import AdjustmentWidth, { AdjustmentNumber } from "./adjustment-width";
import EarSetup from "@/components/ear-setup";
import "./style.css";

type MarkKind = "peak" | "dip";
type ReferenceMode = "manual" | "target" | "saved";
type Comparison = "raw" | "reference" | "adjusted";
type Target = { id: string; name: string; points: Point[]; creator?: string; privateCopy?: boolean };
type Base = { key: string; fit: AutoEqFit };
/** The sound, adjustments and reference stay while other pages are open. The volume starts low again, and local music files aren't kept. */
type KeptFinder = { signal: EarSignal; hz: number; rangeIndex: number; pinkFocus: boolean; musicFocus: boolean; adjustments: Adjustment[]; selectedAdjustment?: string; song?: string; mode: ReferenceMode;
  selectedPreset?: LibraryEq; measurementId: string; targetId: string; base: Base | null; name: string; carried: Carried };
/** Headphones and a target from another tool that aren't in this page's own lists. */
type Carried = { headphone?: HeadphoneMeasurement; target?: Target };
function keptFinder(): KeptFinder | null {
  try {
    const kept = JSON.parse(keptInTab(FINDER_SESSION_KEY) ?? "null") as KeptFinder | null;
    const whole = kept && stimuli.some(row => row.id === kept.signal) && Number.isFinite(kept.hz) && !!sweepRanges[kept.rangeIndex] && ["manual", "target", "saved"].includes(kept.mode) && kept.carried
      && kept.adjustments.length <= EAR_ADJUSTMENT_LIMIT && kept.adjustments.every(row => [row.hz, row.gain, row.q].every(Number.isFinite))
      && [kept.selectedPreset, kept.base?.fit].every(row => !row || Array.isArray(row.filters)) && [kept.carried.headphone, kept.carried.target].every(row => !row || Array.isArray(row.points));
    return whole ? kept : null;
  } catch { return null; }
}
const flat: Target = { id: "flat", name: "Flat reference", points: [[20, 0], [20000, 0]] };
const emptyFilters: PeqFilter[] = [];
const NO_FILES: File[] = [];
const INITIAL_LISTENING_LEVEL = .10;
const stimuli = [
  { id: "sine", name: "Sine tone", help: "Hear one pitch at a time to locate a peak or dip." },
  { id: "pink", name: "Pink noise", help: "Move the playhead to listen to different bands of noise." },
  { id: "harmonics", name: "Harmonic tone", help: "Hear the selected pitch with overtones, closer to a musical note." },
  { id: "music", name: "Music", help: "Play a familiar passage to decide if the change helps." },
] as const;
const pitchOffsets = [
  { label: "Lower", octaves: -1 / 6 },
  { label: "Center", octaves: 0 },
  { label: "Higher", octaves: 1 / 6 },
];
const sweepRanges = [
  { name: "Bass · 40–250 Hz", from: 40, to: 250 },
  { name: "Mids · 250 Hz–2 kHz", from: 250, to: 2000 },
  { name: "Treble · 2–14 kHz", from: 2000, to: 14000 },
];
const boundHz = (value: number) => Math.min(EAR_HIGH_HZ, Math.max(EAR_LOW_HZ, Math.round(value)));
const prettyHz = (hz: number) => `${Math.round(hz).toLocaleString("en-US")} Hz`;
const errorMessage = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

export default function EarTuningPage() {
  const audio = useRef<HTMLAudioElement>(null);
  const engine = useRef<EarTuningAudio | null>(null);
  const stopPracticeRef = useRef<(() => void) | null>(null);
  const stopRankedRef = useRef<(() => void) | null>(null);
  const rankedDetails = useRef<HTMLDetailsElement>(null);
  const warningAcknowledged = useRef(false);
  const pendingListening = useRef<(() => void) | null>(null);
  const [warningOpen, setWarningOpen] = useState(false);
  const fileUrl = useRef("");
  const fitRequest = useRef<AbortController | null>(null);
  const pendingSave = useRef<(() => void) | null>(null);
  /** Where the sweep was on the last frame. The page itself renders less often. */
  const swept = useRef<number | null>(null);
  const [signal, setSignal] = useState<EarSignal>("sine");
  const [hz, setHz] = useState(2400);
  const [pitchAnchor, setPitchAnchor] = useState<number | null>(null);
  const [rangeIndex, setRangeIndex] = useState(2);
  const [volume, setVolume] = useState(INITIAL_LISTENING_LEVEL);
  const volumeRef = useRef(INITIAL_LISTENING_LEVEL);
  const [pinkFocus, setPinkFocus] = useState(true);
  const [musicFocus, setMusicFocus] = useState(true);
  const [comparison, setComparison] = useState<Comparison>("adjusted");
  const [playing, setPlaying] = useState(false);
  const [outputPeak, setOutputPeak] = useState(0);
  const [starting, setStarting] = useState(false);
  const [sweeping, setSweeping] = useState(false);
  const [adjustments, setAdjustments] = useState<Adjustment[]>([]);
  const [selectedAdjustment, setSelectedAdjustment] = useState<string>();
  const [songIndex, setSongIndex] = useState(-1);
  const goingOn = useRef(false);
  const [localSong, setLocalSong] = useState<{ url: string; title: string; file: File } | null>(null);
  const [ownPeaks, setOwnPeaks] = useState<SongPeaks | undefined>();
  const [mode, setMode] = useState<ReferenceMode>("manual");
  const [presets, setPresets] = useState<LibraryEq[]>([]);
  const [selectedPreset, setSelectedPreset] = useState<LibraryEq>();
  const [savedMeasurements, setMeasurements] = useState<HeadphoneMeasurement[]>([]);
  const [carried, setCarried] = useState<Carried>({});
  const measurements = carried.headphone && !savedMeasurements.some(row => row.id === carried.headphone!.id) ? [carried.headphone, ...savedMeasurements] : savedMeasurements;
  /** Chosen in another tool while adjustments or a reference EQ were made here. */
  const [offer, setOffer] = useState<SharedSetup | null>(null);
  const [ready, setReady] = useState(false);
  const [measurementId, setMeasurementId] = useState("");
  const [listedTargets, setTargets] = useState<Target[]>([flat]);
  const targets = carried.target && !listedTargets.some(row => row.id === carried.target!.id) ? [...listedTargets, carried.target] : listedTargets;
  const [targetId, setTargetId] = useState(flat.id);
  const [targetStatus, setTargetStatus] = useState("");
  const [base, setBase] = useState<Base | null>(null);
  const [fitting, setFitting] = useState(false);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const playIntent = useRef(0);
  const chosenSong = localSong ?? (songIndex >= 0 ? { url: listeningPool[songIndex]?.fileUrl, catalogUrl: listeningPool[songIndex]?.url, title: listeningPool[songIndex]?.title } : null);
  const measurement = measurements.find(row => row.id === measurementId);
  const selectedTarget = targets.find(row => row.id === targetId) ?? flat;
  const sourceCurves = useAutoEqSourceCurves(mode === "target" ? [targetId] : []);
  const target = useMemo(() => sourceCurves.resolve(selectedTarget), [selectedTarget, sourceCurves]);
  const setupKey = useMemo(() => JSON.stringify([measurementId, measurement?.points, target.id, target.points]), [measurementId, measurement?.points, target]);
  const currentBase = mode === "target" && base?.key === setupKey ? base.fit : null;
  const savedReference = mode === "saved" ? selectedPreset : undefined;
  const referenceName = savedReference?.name ?? (currentBase ? target.name : undefined);
  const baseFilters = (savedReference ?? currentBase)?.filters ?? emptyFilters;
  const basePreamp = (savedReference ?? currentBase)?.preamp ?? 0;
  const match = savedReference?.channelMatch, matchOn = comparison !== "raw";
  const auditionFilters = comparison === "raw" ? emptyFilters : baseFilters;
  const bypass = comparison !== "adjusted";
  const referenceFilters = savedReference || currentBase ? baseFilters : undefined;
  const editor: AdjustmentEditor = { bands: adjustments, selectedId: selectedAdjustment, onSelect: setSelectedAdjustment, onChange: changeAdjustment };
  const canAudition = mode === "manual" || !!currentBase || !!savedReference;
  const canPlay = canAudition && (signal !== "music" || !!chosenSong?.url);
  const activeAdjustments = adjustments.filter(row => row.gain !== 0);
  const canExport = canAudition && activeAdjustments.length > 0;
  const fitsCollection = baseFilters.length + activeAdjustments.length <= LIBRARY_EQ_FILTER_LIMIT;
  const sweepAvailable = signal === "sine" || signal === "harmonics";
  const bandFocus = signal === "pink" ? pinkFocus : signal === "music" && musicFocus;
  const pitchReference = pitchAnchor ?? hz;

  const restore = useEffectEvent((saved: HeadphoneMeasurement[], active: string) => {
    setMeasurements(saved); setMeasurementId(active);
    const kept = keptFinder(), song = kept?.song ? listeningPool.findIndex(row => row.url === kept.song) : -1;
    if (kept) {
      setSignal(kept.signal); setHz(boundHz(kept.hz)); setRangeIndex(kept.rangeIndex); setPinkFocus(kept.pinkFocus); setMusicFocus(kept.musicFocus);
      setAdjustments(kept.adjustments); setSelectedAdjustment(kept.selectedAdjustment); setSongIndex(song); setMode(kept.mode); setSelectedPreset(kept.selectedPreset);
      setMeasurementId(kept.measurementId); setTargetId(kept.targetId); setBase(kept.base); setName(kept.name); setCarried(kept.carried);
    }
    const now = kept?.carried.headphone?.id === kept?.measurementId && kept?.carried.headphone || saved.find(row => row.id === (kept?.measurementId ?? active));
    const next = setupChanges(kept ? newSetup("finder") : currentSetup(), now, kept?.targetId ?? targetId);
    if (!next) setupSeen("finder");
    else if (kept && (kept.adjustments.length || kept.base || kept.selectedPreset)) setOffer(next);
    else { takeSetup(next, saved); setMessage(`Using ${setupNames(next)}, chosen in ${next.from}.`); }
    setReady(true);
  });
  useEffect(() => {
    // A sweep moves the frequency all the time. Where it ends is kept.
    if (!ready || sweeping) return;
    const save = () => {
      pendingSave.current = null;
      keepInTab(FINDER_SESSION_KEY, JSON.stringify({ signal, hz, rangeIndex, pinkFocus, musicFocus, adjustments, selectedAdjustment, song: listeningPool[songIndex]?.url, mode,
        selectedPreset, measurementId, targetId, base, name, carried } satisfies KeptFinder));
    };
    pendingSave.current = save;
    const timer = setTimeout(save, 300);
    return () => clearTimeout(timer);
  }, [ready, sweeping, signal, hz, rangeIndex, pinkFocus, musicFocus, adjustments, selectedAdjustment, songIndex, mode, selectedPreset, measurementId, targetId, base, name, carried]);
  // A change made just before the page closes, or before another page opens, is kept too.
  useEffect(() => {
    const flush = () => pendingSave.current?.();
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); flush(); };
  }, []);

  /** The sound ended or was stopped. A sweep leaves the playhead where it was heard last, or at its end. */
  const halted = useCallback(() => {
    setPlaying(false); setStarting(false); setSweeping(false);
    if (swept.current !== null) setHz(boundHz(swept.current));
    swept.current = null;
  }, []);

  useEffect(() => {
    let saved: HeadphoneMeasurement[] = [], active = "";
    try {
      const rows: unknown = JSON.parse(localStorage.getItem("target-lab-measurements") || "[]");
      if (Array.isArray(rows)) saved = rows.filter(row => row && typeof row.id === "string" && Array.isArray(row.points) && row.points.length > 1);
      active = localStorage.getItem("target-lab-active-measurement") || "";
    } catch { /* Manual adjustments work with no saved measurements. */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Read saved headphones and what was kept after hydration.
    restore(saved, active);
    const cancelIntent = () => { playIntent.current++; };
    const visibility = () => {
      if (document.visibilityState !== "hidden") return;
      cancelIntent();
      engine.current?.stop();
      halted();
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      cancelIntent();
      engine.current?.close();
      engine.current = null;
      if (fileUrl.current) URL.revokeObjectURL(fileUrl.current);
    };
  }, [halted]);

  useEffect(() => {
    let cancel: (() => void) | undefined;
    const refresh = () => { cancel?.(); cancel = loadLibraryEqs(setPresets); };
    refresh();
    window.addEventListener("library-eqs-changed", refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("yinyang-data-changed", refresh);
    return () => {
      cancel?.();
      window.removeEventListener("library-eqs-changed", refresh);
      window.removeEventListener("storage", refresh);
      window.removeEventListener("yinyang-data-changed", refresh);
    };
  }, []);

  useEffect(() => {
    if (mode !== "target") return;
    const controller = new AbortController();
    const available = new Map<string, Target>([[flat.id, flat]]);
    function add(rows: unknown) {
      if (!Array.isArray(rows)) return;
      for (const row of rows) {
        if (row && typeof row.id === "string" && typeof row.name === "string" && Array.isArray(row.points) && row.points.length > 1) available.set(row.id, row);
      }
    }
    try { add(JSON.parse(localStorage.getItem("target-lab-private-targets") || "[]")); add(readLocalAutoEqTargets(localStorage.getItem(autoEqTargetStorageKey))); } catch {}
    add(autoEqPickerTargets);
    void fetch("/api/targets?view=list", { signal: controller.signal }).then(async result => {
      if (!result.ok) throw Error();
      add(await result.json());
      if (!controller.signal.aborted) {
        setTargets([...available.values()]);
        setTargetStatus("");
      }
    }).catch(() => {
      if (!controller.signal.aborted) {
        setTargets([...available.values()]);
        setTargetStatus("Shared targets are unavailable. You can use the flat reference or a saved private target.");
      }
    });
    return () => controller.abort();
  }, [mode]);

  useEffect(() => () => fitRequest.current?.abort(), [setupKey, mode]);
  const songPeaks = localSong ? ownPeaks : curatedSongPeaks(chosenSong?.url);
  useEffect(() => { engine.current?.setSong(songPeaks); }, [songPeaks]);
  useEffect(() => {
    engine.current?.configure({ base: auditionFilters, preamp: basePreamp, adjustments, bypass,
      focus: bandFocus, match, matchOn });
  }, [auditionFilters, basePreamp, adjustments, bypass, bandFocus, match, matchOn]);
  const followSweep = useCallback(() => engine.current?.heardSweepPosition ?? null, []);
  useEffect(() => {
    if (!sweeping) return;
    let frame: number, shown = 0;
    // The graphs move their own playhead on every frame. Ten times a second is enough for the numbers.
    const readSweep = (time: number) => {
      swept.current = followSweep() ?? swept.current;
      if (swept.current !== null && time - shown >= 100) {
        shown = time;
        setHz(boundHz(swept.current));
      }
      frame = requestAnimationFrame(readSweep);
    };
    frame = requestAnimationFrame(readSweep);
    return () => cancelAnimationFrame(frame);
  }, [sweeping, followSweep]);

  function takeSetup({ headphone, target: goal }: SharedSetup, saved = savedMeasurements) {
    const row = headphone && (saved.find(item => sameHeadphone(item, headphone)) ?? headphone);
    setCarried(current => ({ headphone: row ?? current.headphone, target: goal && goal.points.length > 1 ? goal : current.target }));
    if (row) setMeasurementId(row.id);
    if (goal) setTargetId(goal.id);
    setupSeen("finder"); setOffer(null);
  }

  function stop() {
    playIntent.current++;
    engine.current?.stop();
    halted();
  }

  function requestListening(action: () => void) {
    if (warningAcknowledged.current) {
      action();
      return;
    }
    pendingListening.current = action;
    setWarningOpen(true);
  }

  function acknowledgeWarning() {
    warningAcknowledged.current = true;
    const action = pendingListening.current;
    pendingListening.current = null;
    setWarningOpen(false);
    action?.();
  }

  function dismissWarning() {
    pendingListening.current = null;
    setWarningOpen(false);
  }

  function continueGenerated(next: Exclude<EarSignal, "music">, frequency: number) {
    try {
      if (!engine.current?.switchGenerated(next, frequency)) return false;
      swept.current = null;
      setSweeping(false);
      return true;
    } catch {
      return false;
    }
  }

  function chooseSignal(next: EarSignal) {
    if (signal === next) return;
    const frequency = boundHz(engine.current?.sweepPosition ?? hz);
    setMessage("");
    if (playing && signal !== "music" && next !== "music") {
      if (!continueGenerated(next, frequency)) {
        stop();
        setMessage("This sound could not start. Press Play sound to try again.");
      }
    } else {
      stop();
    }
    if (sweeping) setPitchAnchor(null);
    engine.current?.setFrequency(frequency);
    setHz(frequency);
    setSignal(next);
  }

  async function play(scan = false) {
    if (!canPlay || !audio.current) return;
    stopPracticeRef.current?.();
    stopRankedRef.current?.();
    const intent = ++playIntent.current;
    setMessage("");
    setStarting(true);
    try {
      engine.current ??= new EarTuningAudio(audio.current, sweepEnd => {
        playIntent.current++;
        swept.current = sweepEnd ?? swept.current;
        halted();
      }, { useListeningHeadroom: true });
      const player = engine.current;
      player.configure({ base: auditionFilters, preamp: basePreamp, adjustments, bypass,
        focus: bandFocus, match, matchOn });
      player.setSong(songPeaks);
      player.setFrequency(hz);
      const started = await player.play(signal, () => volumeRef.current, scan ? sweepRanges[rangeIndex] : undefined);
      if (intent !== playIntent.current) return;
      setPlaying(started);
      setSweeping(started && scan);
      if (started && scan) setPitchAnchor(null);
    } catch {
      if (intent === playIntent.current) {
        stop();
        setMessage("Playback could not start. Check your audio output or try a different file.");
      }
    } finally {
      if (intent === playIntent.current) setStarting(false);
    }
  }

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setOutputPeak(engine.current?.outputPeak ?? 0), 150);
    return () => window.clearInterval(timer);
  }, [playing]);

  function seekFrequency(value: number, anchor: number | null = null) {
    if (!Number.isFinite(value)) return;
    const frequency = boundHz(value);
    if (engine.current?.sweepPosition != null && (signal === "music" || !continueGenerated(signal, frequency))) stop();
    engine.current?.setFrequency(frequency);
    setHz(frequency);
    setPitchAnchor(anchor);
  }

  function togglePlayback() {
    if (playing || starting) stop();
    else if (canPlay) requestListening(() => void play());
  }
  const playbackKeys = useEarPlaybackKeys("finder", {
    toggle: togglePlayback,
    frequency: { hz, seek: seekFrequency },
  });

  function mark(kind: MarkKind) {
    const frequency = boundHz(engine.current?.heardSweepPosition ?? hz);
    const shifted = sweeping && !engine.current?.context.outputLatency;
    seekFrequency(frequency, frequency);
    const adjustment: Adjustment = { id: crypto.randomUUID(), kind, hz: frequency, gain: kind === "peak" ? -3 : 2, q: 4, type: "PK" };
    setAdjustments(rows => rows.length < EAR_ADJUSTMENT_LIMIT ? [...rows, adjustment] : rows);
    setSelectedAdjustment(adjustment.id);
    setComparison("adjusted");
    setMessage(`${kind === "peak" ? "Peak marked" : "Dip marked"} at ${prettyHz(frequency)}.${shifted ? " Bluetooth can shift marks made during a sweep." : ""}`);
  }

  function changeAdjustment(id: string, update: Partial<Pick<Adjustment, "hz" | "gain" | "q">>) {
    const current = adjustments.find(row => row.id === id);
    if (current && ((update.hz !== undefined && update.hz !== current.hz) ||
      (update.gain !== undefined && update.gain !== current.gain) || (update.q !== undefined && update.q !== current.q))) {
      setComparison("adjusted");
    }
    setAdjustments(rows => rows.map(row => row.id === id ? { ...row, ...update } : row));
  }

  function chooseFile(file: File | undefined) {
    if (!file) return;
    stop();
    if (fileUrl.current) URL.revokeObjectURL(fileUrl.current);
    fileUrl.current = URL.createObjectURL(file);
    setOwnPeaks(undefined); setLocalSong({ url: fileUrl.current, title: file.name, file });
    setSongIndex(-1);
    setMessage("");
  }

  function chooseLibrarySong(index: number) {
    stop();
    if (fileUrl.current) URL.revokeObjectURL(fileUrl.current);
    fileUrl.current = "";
    setSongIndex(index); setLocalSong(null); setMessage("");
  }
  const songUrl = localSong ? undefined : listeningPool[songIndex]?.url, songKey = localSong?.file ?? songUrl ?? null;
  const stepSong = useSongSteps(songKey, NO_FILES, song => {
    goingOn.current = playing || starting;
    if (typeof song === "string") chooseLibrarySong(listeningPool.findIndex(track => track.url === song)); else chooseFile(song);
  });
  // Playback goes on once the audio element has the new song.
  const playNext = useEffectEvent(() => { if (signal === "music") requestListening(() => void play()); });
  useEffect(() => { if (goingOn.current) { goingOn.current = false; playNext(); } }, [songKey]);

  function changeSetup() {
    stop();
    fitRequest.current?.abort();
    fitRequest.current = null;
    setFitting(false);
    setComparison("adjusted");
    setMessage("");
  }

  function chooseMeasurement(id: string) {
    setMeasurementId(id);
    const row = measurements.find(item => item.id === id);
    if (row) shareSetup("finder", { headphone: row });
  }
  function chooseTarget(id: string) {
    setTargetId(id);
    const row = targets.find(item => item.id === id);
    if (row) shareSetup("finder", { target: { ...row, creator: row.creator ?? "" } });
  }

  function choosePreset(id: string) {
    changeSetup();
    const preset = presets.find(row => row.id === id);
    setSelectedPreset(preset);
    if (preset?.measurementId && measurements.some(row => row.id === preset.measurementId)) {
      setMeasurementId(preset.measurementId);
    }
  }

  async function fitTarget() {
    if (!measurement || fitting || !sourceCurves.ready) return;
    stop();
    setMessage("");
    const controller = new AbortController();
    fitRequest.current = controller;
    setFitting(true);
    try {
      // All-Band Fit covers 44.1 to 192 kHz. Outside that, use the nearest supported rate.
      const sampleRate = Math.min(192_000, Math.max(44_100, engine.current?.context.sampleRate ?? 48_000));
      const [fit] = await fitAutoEqAsync({ raw: measurement.points, targets: [target.points], kind: "export", ...JOINT_FITTER, sampleRate }, controller.signal);
      if (!controller.signal.aborted) {
        setBase({ key: setupKey, fit });
        setMessage("Reference EQ ready. Compare before and after adjustments using the same sound.");
      }
    } catch (error) {
      if (!controller.signal.aborted) setMessage(errorMessage(error, "Could not prepare this target."));
    } finally {
      if (fitRequest.current === controller && !controller.signal.aborted) setFitting(false);
    }
  }

  const exportLabel = (fit: Label["fit"]) => ({ headphones: referenceName && measurement ? measurement.device || measurement.name : undefined, measuredBy: referenceName ? measuredBy(measurement) : undefined, target: mode === "target" ? target : undefined, tool: "Peak & Dip Finder", part: "main" as const, fit, format: "Parametric-EQ" });
  function output(download = false) {
    if (!canExport || (!download && !fitsCollection)) return;
    try {
      const filters = [...baseFilters, ...activeAdjustments.map(({ hz, q, gain }) => ({ type: "PK" as const, hz, q, gain }))];
      const preamp = savedReference?.preamp ?? 0;
      const sampleRate = savedReference ? savedReference.sampleRate : currentBase?.sampleRate;
      if (download) {
        const lines = filters.map((row, i) => `Filter ${i + 1}: ON ${row.type ?? "PK"} Fc ${row.hz} Hz Gain ${row.gain.toFixed(4)} dB Q ${row.q.toFixed(4)}`).join("\n");
        const label = exportLabel({ filters, sampleRate });
        downloadLocalFile(exportName(label, "txt"), noteEqText(`${sampleRateNote(fitSampleRate({ sampleRate }))}Preamp: ${libraryEqPreamp(filters, preamp).toFixed(1)} dB\n${lines}\n`, label), "text/plain");
        setSaveMessage("EQ settings downloaded.");
      } else {
        const presetName = (name.trim() || (referenceName ? `${referenceName} · peak and dip adjustments` : "Peak & Dip Finder · manual adjustments")).slice(0, 100);
        saveLibraryEq({
          id: crypto.randomUUID(), name: presetName, filters, preamp, sampleRate, channelMatch: savedReference?.channelMatch,
          source: savedReference ? "Peak & Dip Finder · saved EQ and manual adjustments" : currentBase ? "Peak & Dip Finder · target and manual adjustments" : "Peak & Dip Finder · manual adjustments",
          measurementId: referenceName ? measurement?.id : undefined,
          headphone: referenceName && measurement ? measurement.device || measurement.name : undefined,
          ...(currentBase ? { target: isSourceAutoEqTarget(target.id) ? undefined : target, fitter: JOINT_FITTER,
            engine: currentBase.engine, engineVersion: `${currentBase.engineVersion};ear-adjustments-v1` } : {}),
        });
        setSaveMessage(`Saved “${presetName}” to ${PERSONAL_AREA_TITLE}. Account Sync includes saved EQs on approved browsers when enabled.`);
      }
    } catch (error) { setSaveMessage(errorMessage(error, "Could not save this EQ.")); }
  }

  return <><main className="ear-tool">
    <header className="ear-intro">
      <h1>Peak &amp; Dip Finder</h1>
      <p className="ear-order"><strong>Use this last, not to start an EQ.</strong> Start with a target for your headphones in <Link className="ear-link" href="/preference-tuning">Advanced Tuning</Link> and adjust it there. Come here afterwards, only for a narrow resonance peak or sibilance you still hear.</p>
      <p>Find a peak that sounds too strong, try a small cut and check it with music you know. Dips can be marked too, but treat them with caution.</p>
      <div className="ear-safety">
        <p><strong>Start low and listen briefly.</strong> Consider skipping the sound tests if you have tinnitus, sound sensitivity, or an elevated risk of hearing damage.</p>
        <button type="button" onClick={() => { stop(); stopPracticeRef.current?.(); stopRankedRef.current?.(); setWarningOpen(true); }}>Before you listen</button>
      </div>
    </header>
    <div className="ear-practice-options">
      <EarTuningGuide requestListening={requestListening} stopPracticeRef={stopPracticeRef}
        onBeforePractice={() => { stop(); stopRankedRef.current?.(); }}
        onOpenRanked={() => {
          const details = rankedDetails.current;
          if (!details) return;
          details.open = true;
          details.querySelector("summary")?.focus();
        }}/>
      <RankedPractice detailsRef={rankedDetails} stopRef={stopRankedRef} requestListening={requestListening}
        onBeforePractice={() => { stop(); stopPracticeRef.current?.(); }}/>
    </div>
    <section className="ear-card" aria-labelledby="ear-listen" data-ear-player="finder" onKeyDown={playbackKeys} tabIndex={0}>
      <div className="ear-step"><AudioLines size={19} aria-hidden="true"/><h2 id="ear-listen">1. Find a Peak or Dip</h2></div>
      {offer && <SetupOffer setup={offer} onUse={() => { changeSetup(); takeSetup(offer); }} onDismiss={() => { setupSeen("finder"); setOffer(null); }}/>}
      <details className="ear-setup">
        <summary>Reference sound · {referenceName ?? { manual: "Manual adjustments only", target: "Target setup", saved: "Saved EQ setup" }[mode]}</summary>
      <fieldset className="ear-mode">
        <legend>Reference sound</legend>
        <label><input type="radio" name="ear-base" checked={mode === "manual"} onChange={() => { changeSetup(); setMode("manual"); }}/> Manual adjustments only</label>
        <label><input type="radio" name="ear-base" checked={mode === "target"} onChange={() => { changeSetup(); setMode("target"); }}/> Fit a target, then add my changes</label>
        <label><input type="radio" name="ear-base" checked={mode === "saved"} onChange={() => { changeSetup(); setMode("saved"); }}/> Use a saved EQ</label>
      </fieldset>
      {mode === "saved" && <div className="ear-base">
        <label>Saved EQ<select value={selectedPreset?.id ?? ""} disabled={!presets.length && !selectedPreset} onChange={event => choosePreset(event.target.value)}>
          <option value="">Choose an EQ</option>
          {selectedPreset && !presets.some(row => row.id === selectedPreset.id) && <option value={selectedPreset.id}>{selectedPreset.name}</option>}
          {presets.map(row => <option key={row.id} value={row.id}>{row.id === selectedPreset?.id ? selectedPreset.name : row.name}</option>)}
        </select></label>
        <label>Headphone measurement (optional)<select value={measurement?.id ?? ""} onChange={event => chooseMeasurement(event.target.value)}>
          <option value="">EQ response only</option>
          {measurements.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>
        {!presets.length && !selectedPreset && <p>Save an EQ in <Link className="ear-link" href="/preference-tuning">Advanced Tuning</Link> or import a preset in the <Link className="ear-link" href="/music-library">Music Library</Link>.</p>}
        {selectedPreset && <p>A headphone measurement lets you see how the EQ and your edits change its response.</p>}
        {selectedPreset?.channelMatch && <p>This EQ has a left and right correction. You hear it with the EQ, but the graphs don’t show it. A copy you save keeps it. A TXT file can’t hold it.</p>}
      </div>}
      {mode === "target" && <div className="ear-base">
        <label>Saved measurement<select value={measurementId} onChange={event => { changeSetup(); chooseMeasurement(event.target.value); }}>
          <option value="">Choose headphones or IEMs</option>
          {measurements.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>
        <label>Target<select value={targetId} onChange={event => { changeSetup(); chooseTarget(event.target.value); }}>
          {targets.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>
        <TargetCurveDownloads key={selectedTarget.id} target={selectedTarget}/>
        <AutoEqCurveStatus {...sourceCurves}/>
        <button type="button" disabled={!measurement || !sourceCurves.ready} aria-disabled={fitting || undefined} onClick={() => void fitTarget()}>{fitting ? "Fitting target…" : currentBase ? "Rebuild reference EQ" : "Prepare reference EQ"}</button>
        {!measurement && <p><Link className="ear-link-button" href="/preference-tuning">Add a headphone measurement in Tuning</Link> to fit a target.</p>}
        {currentBase && <p>The reference follows {target.name} for {measurement?.name}.</p>}
        {targetStatus && <p role="status">{targetStatus}</p>}
      </div>}
      </details>
      <div className="ear-sources" role="group" aria-label="Sound source">
        {stimuli.map(item => <button type="button" aria-pressed={signal === item.id} key={item.id}
          onClick={() => chooseSignal(item.id)}>{item.name}</button>)}
      </div>
      <p>{stimuli.find(item => item.id === signal)?.help} Start with a low listening level.</p>
      {signal === "music" && <div className="ear-music">
        <JukeboxButton song={localSong ? { title: localSong.title, artist: "Your music", file: localSong.file } : listeningPool[songIndex] ?? null}
          selectedFile={localSong?.file} selectedUrl={listeningPool[songIndex]?.url} onPick={song=>{
          if(song.file){chooseFile(song.file);return;}
          chooseLibrarySong(song.index);
        }}/>
        {songKey !== null && <div className="ear-song-controls"><SongTransport onStep={stepSong}/>{songUrl && <SongVote url={songUrl}/>}</div>}
        {chosenSong?.title && <MusicPreview key={chosenSong.url} song={{ ...chosenSong, artist: localSong ? "" : listeningPool[songIndex]?.artist ?? "" }} audio={audio} playing={playing} onPeaks={setOwnPeaks} onSeek={seconds => { if (audio.current) audio.current.currentTime = seconds; }}/>}
        <p>Your file stays on this device.</p>
      </div>}
      <audio ref={audio} src={chosenSong?.url} crossOrigin="anonymous" preload="none" onError={() => {
        if (signal === "music" && chosenSong?.url) {
          stop(); setMessage("This recording could not be played. Try another song or audio file.");
        }
      }}/>
      <div className="ear-transport">
        <PlayButton playing={playing || starting} playLabel="Play sound" pauseLabel={starting ? "Cancel playback" : "Stop"} disabled={!canPlay && !playing && !starting} onClick={togglePlayback}/>
        {sweepAvailable && <>
          <label>Sweep region<select value={rangeIndex} disabled={sweeping} onChange={event => setRangeIndex(Number(event.target.value))}>
            {sweepRanges.map((range, index) => <option key={range.name} value={index}>{range.name}</option>)}
          </select></label>
          <button type="button" disabled={!canPlay || starting || sweeping} onClick={() => requestListening(() => void play(true))}>Sweep · {EAR_SWEEP_SECONDS} s</button>
        </>}
        <label className="ear-volume">Listening level · {Math.round(volume * 100)}%
          <input type="range" min={0} max={1} step={.01} value={volume} aria-valuetext={`${Math.round(volume * 100)}%`} onChange={event => {
            const value = Number(event.target.value);
            volumeRef.current = value;
            setVolume(value);
            if (playing) engine.current?.volume(value);
          }}/>
        </label>
        <EarSetup/>
      </div>
      {!canAudition && <p>{mode === "saved" ? "Choose a saved EQ under Reference sound to start listening." : "Prepare a reference EQ under Reference sound to start listening."}</p>}
      <p className="ear-help">Volume starts at 10% each visit. With this player focused, Space plays or stops the sound and the arrow keys change frequency.</p>
      {playing && <div className="ear-signal">
        <meter min={0} max={100} value={Math.max(0, 100 + 20 * Math.log10(Math.max(outputPeak, .00001)))} aria-label="Browser audio output level"/>
        <span>{outputPeak > .0001 ? "Browser audio signal detected" : "No output signal"}</span>
      </div>}
      {mode === "manual" && measurements.length > 0 && <label className="ear-measurement">Graph measurement
        <select value={measurement?.id ?? ""} onChange={event => chooseMeasurement(event.target.value)}>
          <option value="">Flat guide</option>
          {measurements.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select>
      </label>}
      {mode === "manual" && measurements.length === 0 && <p className="ear-help"><Link className="ear-link-button" href="/preference-tuning">Add a headphone measurement in Tuning</Link> to show its response here.</p>}
      <FrequencyNavigator frequency={hz} follow={sweeping ? followSweep : undefined} points={measurement?.points} referenceFilters={referenceFilters} editor={editor} onSeek={seekFrequency}/>
      {sweepAvailable && <div className="ear-sources" role="group" aria-label="Check nearby pitches">
        {pitchOffsets.map(({ label, octaves }) => {
          const frequency = boundHz(pitchReference * 2 ** octaves);
          const outOfRange = octaves !== 0 && frequency === pitchReference;
          return <button type="button" key={label} disabled={sweeping || outOfRange}
            aria-pressed={!sweeping && !outOfRange && hz === frequency} onClick={() => seekFrequency(frequency, pitchReference)}>{label} · {prettyHz(frequency)}</button>;
        })}
      </div>}
      {(signal === "music" || signal === "pink") && <div className="ear-focus">
        <label className="ear-check"><input type="checkbox" aria-describedby="ear-focus-help" checked={bandFocus}
          onChange={event => (signal === "pink" ? setPinkFocus : setMusicFocus)(event.target.checked)}/> Isolate frequencies at the playhead</label>
        <small id="ear-focus-help">Dragging the playhead changes which part of the original sound the filter lets through. Drag left to hear its lower frequencies or right to hear its higher ones. {bandFocus ? "Turn this off for the full sound." : "Turn this on to isolate a band."}</small>
      </div>}
      <div className="ear-add">
        <button type="button" disabled={adjustments.length >= EAR_ADJUSTMENT_LIMIT} onClick={() => mark("peak")}><PeakDipIcon kind="peak"/> Mark peak at {prettyHz(hz)}</button>
        <button type="button" disabled={adjustments.length >= EAR_ADJUSTMENT_LIMIT} onClick={() => mark("dip")}><PeakDipIcon kind="dip"/> Mark dip at {prettyHz(hz)}</button>
        <a href="#ear-adjust">{adjustments.length} of {EAR_ADJUSTMENT_LIMIT} adjustments</a>
      </div>
      <p className="ear-help">Start with one or two changes you can hear repeatedly. This tool allows up to {EAR_ADJUSTMENT_LIMIT} manual adjustments.</p>
      {message && <p className="ear-status" role="status">{message}</p>}
    </section>
    <section className="ear-card" aria-labelledby="ear-adjust">
      <div className="ear-step"><SlidersHorizontal size={19} aria-hidden="true"/><h2 id="ear-adjust" tabIndex={-1}>2. Adjust and Compare</h2></div>
      <p>Peaks start with a small cut and dips start with a small boost. Check the result with full music and the headphones seated as you normally wear them.</p>
      <FrequencyNavigator frequency={hz} follow={sweeping ? followSweep : undefined} points={referenceFilters ? measurement?.points : undefined}
        referenceFilters={referenceFilters} legendLabel="Flat EQ reference" editor={editor}/>
      <div className="ear-sources ear-compare" role="group" aria-label="Compare playback">
        {referenceName && <button type="button" aria-pressed={comparison === "raw"} onClick={() => setComparison("raw")}>Raw headphones</button>}
        <button type="button" disabled={!canAudition || (!referenceName && !adjustments.length)} aria-pressed={comparison === "reference"} onClick={() => setComparison("reference")}>{referenceName ? "Reference EQ" : "Before adjustments"}</button>
        <button type="button" disabled={!canAudition || (!referenceName && !adjustments.length)} aria-pressed={comparison === "adjusted"} onClick={() => setComparison("adjusted")}>{referenceName ? "EQ + adjustments" : "After adjustments"}</button>
      </div>
      {adjustments.length === 0 && <p>Mark a peak or dip to edit its frequency, strength, and width here.</p>}
      {adjustments.map((row, index) => {
        const peak = row.kind === "peak";
        const label = peak ? "Peak" : "Dip";
        return <fieldset className="ear-adjustment" key={row.id}>
          <legend>{label} {index + 1}</legend>
          <AdjustmentNumber label="Frequency (Hz)" unit=" Hz" value={row.hz} min={EAR_LOW_HZ} max={EAR_HIGH_HZ} step={1} onCommit={hz => changeAdjustment(row.id, { hz })}/>
          <label>{peak ? "Cut" : "Boost"} · {Math.abs(row.gain)} dB<input type="range" min={0} max={gainLimit(row)} step={.5} value={Math.abs(row.gain)}
            onChange={event => changeAdjustment(row.id, { gain: (peak ? -1 : 1) * Number(event.target.value) })}/></label>
          <AdjustmentWidth hz={row.hz} q={row.q} onChange={q => changeAdjustment(row.id, { q })}/>
          <button type="button" className="ear-icon" aria-label={`Remove ${label.toLowerCase()} ${index + 1}`}
            onClick={event => {
              // This button goes away, so the focus moves to the next adjustment, or to the heading after the last one.
              const card = event.currentTarget.closest("section"), removers = card?.querySelectorAll<HTMLElement>(".ear-adjustment > .ear-icon");
              (removers?.[index + 1] ?? removers?.[index - 1] ?? card?.querySelector("h2"))?.focus();
              setAdjustments(rows => rows.filter(item => item.id !== row.id));
            }}><Trash2 size={16} aria-hidden="true"/></button>
        </fieldset>;
      })}
    </section>
    <section className="ear-card" aria-labelledby="ear-save">
      <div className="ear-step"><Save size={19} aria-hidden="true"/><h2 id="ear-save">3. Save Your EQ</h2></div>
      <label className="ear-name">Preset name<input type="text" value={name} maxLength={100} placeholder="My headphone EQ" onChange={event => setName(event.target.value)}/></label>
      <div className="ear-save-actions">
        <button type="button" className="ear-primary" disabled={!canExport || !fitsCollection} onClick={() => output()}>Save EQ to {PERSONAL_AREA_TITLE}</button>
        <button type="button" disabled={!canExport} onClick={() => output(true)}>Download EQ TXT</button>
        <Link href="/shootout?tab=eqs">View saved EQs</Link>
      </div>
      {canExport && <ExportNameEditor names={settings => [exportName(exportLabel({ filters: [...baseFilters, ...activeAdjustments], sampleRate: savedReference ? savedReference.sampleRate : currentBase?.sampleRate }), "txt", settings)]}/>}
      {canExport && !fitsCollection && <p>{PERSONAL_AREA_TITLE} supports up to {LIBRARY_EQ_FILTER_LIMIT} filters per preset. Download the EQ TXT to keep all filters.</p>}
      <p>Saved EQs are available in Tuning and the Music Library. They sync when Account Sync is enabled on an approved browser.</p>
      {saveMessage && <p className="ear-status" role="status">{saveMessage}</p>}
    </section>
  </main>
    {warningOpen && <BeforeYouListen earTuning onReady={acknowledgeWarning} onCancel={dismissWarning}/>}
  </>;
}
