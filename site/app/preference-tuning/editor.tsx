"use client";
import SetupOffer from "@/components/setup-offer";
import { keepInTab, keptInTab, QUICK_SESSION_KEY, REPLACED_SESSION_KEY } from "@/lib/tab-memory";
import { keepDraft, readDraft } from "@/lib/tuning-draft";
import { savedCopy, savedEqFingerprint } from "@/lib/eq-fingerprint";
import { currentSetup, forgetHeadphone, importedTargetId, inputFingerprint, newSetup, sameHeadphone, setupChanges, setupNames, setupSeen, shareSetup, type SharedSetup } from "@/lib/shared-setup";
import JukeboxButton from "@/components/jukebox-button";
import { useOwnMusic } from "@/lib/use-own-music";
import { PERSONAL_AREA_TITLE } from "@/lib/personal-area";
import { graphColor } from "@/lib/graph-theme";
import { shortcutDecision } from "@/lib/playback-shortcuts";
import { usePlaybackShortcutContext } from "@/lib/use-playback-shortcut-context";
import { sharingAgreed } from "@/components/use-consent-prompt";
import { useSavedEqSharing } from "./saved-eq-sharing";
import type { SavedEqRecord } from "@/lib/saved-eq-record";
import { useSiteHelpActions, type BassCutApproval, type BassCutReceipt, type BassCutRequest } from "@/components/site-help-actions";
import "@/components/alpha-audio-workbench.css";
import { TargetCurveDownloads } from "@/components/target-curve-downloads";
import AutoEqCurveStatus from "@/components/autoeq-curve-status";
import { useAutoEqSourceCurves } from "@/lib/use-autoeq-source-curves";
import { isLocalAutoEqTarget, isSourceAutoEqTarget } from "@/lib/autoeq-target-sources";
import { recordAdminTestIfNeeded } from "@/lib/admin-test-store";
import {musicDisplayTitle} from "@/lib/music-display";

import { Suspense, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import Link from "next/link";
import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import { usePathname, useSearchParams } from "next/navigation";
import { CircleDot, ListFilter, AudioLines, BookOpen, ChartSpline, Check, ChevronDown, Download, FileAudio, FolderOpen, Headphones, Music2, RotateCcw, Redo2, Scale, Shuffle, SlidersHorizontal, Trash2, Undo2, Upload, Volume2, X } from "lucide-react";
import { curveSideNote, parseCurve, type Point } from "@/lib/curves";
import { fileText } from "@/lib/file-text";
import { loadCuratedWaveform } from "@/lib/load-curated-waveform";
import { readSavedMeasurements, removeSavedMeasurement, SAVED_MEASUREMENTS_KEY, sameRows, saveRows, withRows } from "@/lib/saved-measurements";
import { packRegionLabels, placeMarkerLabels } from "@/lib/curve-label-layout";
import { peakingHalfGainEdges, presetFilterResponse, tuningFilterEffectRange, type PresetFilter } from "@/lib/peq-preset";
import { fitAutoEqAsync } from "@/lib/autoeq-client";
import EqCandidateResults, { EqDeviceLimitFields } from "@/components/eq-candidate-results";
import { MAX_MAIN_EQ_BANDS, sampleRateResultKeys, useEqDeviceLimits, useEqSampleRate, useGeneratedEqResults } from "@/lib/use-generated-eq-results";
import EqSampleRateField from "@/components/eq-sample-rate-field";
import { generateEqCandidates } from "@/lib/eq-candidates";
import FitterControls from "@/components/fitter-controls";
import { useFitterSettings } from "@/lib/use-fitter-settings";
import { FIT_BANDS, WEB_FIT_METHODS, JOINT_FITTER, WEB_FIT_CANDIDATE_COUNT, fitSampleRate, fitterLabel, fitterNames, isLouderFit, sampleRateLabel, sampleRateNote, type EqSampleRate, type FitterSettings } from "@/lib/fitter-settings";
import type { AutoEqFit } from "@/lib/autoeq-fit";
import { replaceEqStage, safeGain, watchAudioInterruptions, type EqStage } from "@/lib/eq-playback";
import { peakBoost, type FinalizedVariant } from "@/lib/preference-finalize";
import { candidateKey } from "@/lib/eq-recommendation";
import ChannelMatchOptions from "@/components/channel-match-options";
import type { ChannelMatchPriority } from "@/lib/channel-match-ranking";
import EqExportControls, { channelMatchSource } from "@/components/eq-export-controls";
import type { HeadphoneMeasurement } from "@/lib/measurement";
import HeadphonePicker, { type CatalogMeasurement } from "@/components/headphone-picker";
import MeasurementManager from "@/components/measurement-manager";
import { importCatalogEntry } from "@/lib/public-measurements";
import { LIBRARY_EQ_KEY, LIBRARY_EQ_FILTER_LIMIT, libraryEqPreamp, measurementChannelMatch, loadLibraryEqs, readLibraryEqs, saveLibraryEq, type LibraryEq } from "@/lib/music-library-eq";
import SoundSetup, { type SoundMode } from "@/components/sound-setup";
import { PlaybackTime, playbackClock } from "@/components/playback-transport";
import { measurementResponsePoints, tuningResponsePlot } from "@/lib/eq-response";
import type { NameSettings } from "@/lib/export-name-settings";
import { exportName, measuredBy, noteCurveText, noteEqText, noteWav, type ExportAbout, type Label } from "@/lib/export-label";
import { channelMatchWav, downloadLocalFile, downloadChannelMatch } from "@/lib/channel-match-export";
import { CHANNEL_MATCH_DELAY_FRAMES } from "@/lib/channel-balance";
import { Cover } from "@/components/music-cover";
import TuningMusicList from "./tuning-music-list";
import QuickAutoEq, { rankQuickFits } from "./quick-autoeq";
import { BANDS, MAX_VIEW_HZ, SHORT_REGION, bandColor, groundInMono, inkInMono } from "./regions";
import PlaybackEdgeToggle from "@/components/playback-edge-toggle";
import PlayButton from "@/components/play-button";
import LoopToggle from "@/components/loop-toggle";
import TrackWaveform from "@/components/track-waveform";
import { insideLoop } from "@/lib/playback-loop";
import type { TrackAnalysis } from "@/lib/loudness";
import { canAnalyzePreview, localPreviewWaveform } from "@/lib/local-preview-waveform";
import { closeWithDynamics } from "@/lib/close-dynamics";
import { ceilingGuard, loudestGainDb } from "@/lib/play-level";
import { attachPauseFade } from "@/lib/pause-fade";
import { START_VOLUME, type SongPeaks } from "@/lib/song-peaks";
import { blindEqHref } from "@/lib/blind-eq";
import { EQ_COMPARISON_PLAY_EVENT } from "@/lib/blind-eq-audio";
import { listeningPool as curatedMusic } from "@/lib/music-catalog";
import { claimTuningPlayback, TUNING_PLAYBACK_EVENT } from "@/lib/tuning-playback-owner";
import { loadTuningTargets, tuningTargetOptions } from "@/lib/tuning-target-options";
import LoadPart from "@/components/load-part";
import { GAIN_LIMITS } from "@/lib/tone-limits";
import { SLIDER_KEYS, TONE_LANDMARKS, toneLandmarks, tonePin } from "@/lib/tone-map";
import { frequencyGrid, responseAt } from "@/lib/guided-tuning";
import { useReducedMotion } from "@/lib/reduced-motion";
import TuningTargetPicker, { RecommendedStarts, type TargetRanking } from "./target-picker";
import TuningGuide, { type GuideTopic } from "./guide";
import { FIRST_CUT_DB, LOOP_MIN_SECONDS, LOUDNESS_MIN_FRAMES, SILENCE_POWER, accumulateBandPowers, boundedLoop, curveFingerprint, flippedGain, loopAt, loudnessBands, matchTrims, optionLevel, poolBandPowers, slewTrim, trimDb, type LoopPassage, type LoudnessBands } from "./listening";
import { Button, Sheet } from "@/components/kit";
import "@/components/kit/theme.css";
import "@/components/kit/kit.css";
import "./style.css";
import { SongTransport, SongVote } from "@/components/song-controls";
import { useSongSteps } from "@/lib/use-song-steps";
import { randomSong } from "@/lib/song-steps";
import "./tuning-dock.css";

// The wheel and the Well come with their own drawing code. Quick AutoEQ opens this file too and never shows them.
const loadSoundWheel = () => import("./personal-tone-map");

/** A finished Quick AutoEQ, kept in this tab. `pick` is the fit chosen instead of the best one. */
type QuickRun = { measurementId: string; targetId: string; pick?: string };
type Target = { submittedBy?: string; id: string; name: string; creator: string; points: Point[]; privateCopy?: boolean };

// Detect changed inputs, including channel-match coefficients, without copying source curves into draft metadata.
function measurementFingerprint(row: HeadphoneMeasurement) {
  return inputFingerprint([row.type, row.rig, row.device, row.points, row.leftPoints, row.rightPoints, row.leftLevelDb, row.rightLevelDb, row.channelMatchMode, row.channelMatchPreset]);
}
function readImportedTargets(): Target[] {
  const stored: unknown = JSON.parse(localStorage.getItem(IMPORT_KEY) || "[]");
  if (!Array.isArray(stored)) return [];
  return stored.filter((row): row is Target => row && typeof row.id === "string" && row.id.startsWith("imported:") && typeof row.name === "string" && Array.isArray(row.points) && row.points.length >= 10 && row.points.length <= 2000 && row.points.every((p: unknown) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) && (row.id === importedTargetId(row.points) || row.id === `imported:${curveFingerprint(row.points)}`));
}
function previewFitKey(
  mode: SoundMode,
  preset: LibraryEq | undefined,
  measurement: HeadphoneMeasurement | undefined,
  target: Point[],
  fitter: FitterSettings,
  sampleRate: number,
) {
  return JSON.stringify([mode, preset?.id, preset?.filters, preset?.preamp, measurement?.points, target, fitter, measurement?.type, sampleRate]);
}

type GainKey = "sub" | "bass" | "body" | "ear" | "air" | "treble";
type FilterType = PresetFilter["type"];
type FocusedFilter = Pick<PresetFilter, "hz" | "gain" | "q"> & { type?: FilterType };
type DragPreview = { delta: number } & ({ filter: FocusedFilter } | { bandIndex: number });
type Settings = Record<GainKey | `${GainKey}Q`, number> & Record<`${GainKey}Type`, FilterType> & Record<`${GainKey}Hz`, number> & { removed: number; focused: FocusedFilter[] };
const SHELF_MAX_Q = Math.SQRT1_2;
const FOCUSED_Q = 4;
const BAND_LIMIT = 30;
const defaults: Settings = {
  removed: 0, subHz: 40, bodyHz: 320, airHz: 6500,
  sub: 0, bass: 0, ear: 0, treble: 0, body: 0, air: 0, bassHz: 105, earHz: 2800, trebleHz: 6500,
  subType: "PK", bassType: "LSC", bodyType: "PK", earType: "PK", airType: "PK", trebleType: "HSC",
  subQ: 1.5, bassQ: SHELF_MAX_Q, bodyQ: .8, earQ: .9, airQ: 1.5, trebleQ: SHELF_MAX_Q,
  focused: [],
};
const CURVE_VIEW = { min: 55, max: 90, anchor: 75 } as const;
const EXPANDED_GAIN_LIMIT = 20;
type AxisView = { dragBands?: boolean; freqMin: number; freqMax: number; dbMin: number; dbMax: number; autoDb: boolean; width: number; height: number; alignPrediction: boolean };
const defaultAxis: AxisView = { freqMin: 20, freqMax: 20000, dbMin: 55, dbMax: 90, autoDb: true, width: 100, height: 0, alignPrediction: true };
const formatHz = (hz: number) => hz >= 1000 ? `${hz / 1000}k` : String(hz);
const formatHzWithUnit = (hz: number) => hz >= 1000 ? `${hz / 1000} kHz` : `${hz} Hz`;
const formatGraphGain = (gain: number) => `${gain > 0 ? "+" : ""}${gain.toFixed(2)} dB`;
const PERSONAL_MODE_KEY = "yinyang-personal-sound-drafts-v1";
const IMPORT_KEY = "yinyang-personal-imported-targets-v1";
const stockTarget: Target = { id: "stock", name: "Stock headphones", creator: "", points: [[20, 0], [20000, 0]] };
const fallback: Target = { id: "flat", name: "Flat reference", creator: "Reference", points: [[20, 0], [20000, 0]] };
type EditSnapshot = { settings: Settings; selected: string; expanded: boolean };
type PlacementKey = "bassHz" | "earHz" | "trebleHz";
const GAIN_CONTROLS: { key: GainKey; limit: number; hint: string; placement?: PlacementKey }[] = [
  { key: "sub", limit: GAIN_LIMITS.sub, hint: "Deep rumble and the lowest bass notes" },
  { key: "bass", limit: GAIN_LIMITS.bass, hint: "Weight and drum impact", placement: "bassHz" },
  { key: "body", limit: GAIN_LIMITS.body, hint: "Fullness in voices and instruments" },
  { key: "ear", limit: GAIN_LIMITS.ear, hint: "Vocal presence", placement: "earHz" },
  { key: "air", limit: GAIN_LIMITS.air, hint: "Crisp sounds and sharp “s” sounds" },
  { key: "treble", limit: GAIN_LIMITS.treble, hint: "Cymbal detail", placement: "trebleHz" },
];
const FOCUSED_FILTER_LIMIT = BAND_LIMIT - GAIN_CONTROLS.length;
const FIT_CHOICES: readonly FitterSettings["method"][] = [JOINT_FITTER.method, ...WEB_FIT_METHODS];
/** A fitter saved before PEQdB’s own settings were added stays listed while it is in use. */
const fitChoices = (current: FitterSettings["method"]) => FIT_CHOICES.includes(current) ? FIT_CHOICES : [...FIT_CHOICES, current];
const removedBand = (settings: Settings, index: number) => Boolean(settings.removed & (1 << index));
/** Tone is the everyday view: broad gains. Filters is the exact view: shape, frequency, Q and narrow corrections. */
type EditorView = "tone" | "filters";
/** The large side: what you look at. */
type StageTab = "graph" | "music" | "sound" | "export";
const STAGE_TABS: readonly { id: StageTab; label: string; title: string; icon: typeof Music2 }[] = [
  { id: "graph", label: "Graph", title: "See and pull the curve", icon: ChartSpline },
  { id: "music", label: "Music", title: "Choose a song, see its waveform and repeat a part", icon: Music2 },
  { id: "sound", label: "Headphones", title: "Choose your headphones and the sound you start from", icon: Headphones },
  { id: "export", label: "Save & Export", title: "Save your tuning, manage snapshots or download EQ files", icon: Download },
];
/** The small side: what you change. Each side shows one job at a time, so the whole page fits on a screen. */
type PanelTab = "wheel" | "sliders" | "filters";
const PANEL_TABS: readonly { id: PanelTab; icon: typeof Music2; label: string; title: string }[] = [
  { id: "wheel", icon: CircleDot, label: "Wheel", title: "Shape the whole sound at once, or go to a known target" },
  { id: "sliders", icon: SlidersHorizontal, label: "Sliders", title: "Broad gain changes by ear, one part at a time" },
  { id: "filters", icon: ListFilter, label: "Filters", title: "Exact shape, frequency, Q and narrow corrections" },
];
const TONE_GAIN_STEP = .5;

/** Both switch rows keep native buttons and reserve arrows for navigation even during playback. */
function switchView(event: ReactKeyboardEvent<HTMLDivElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return;
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-tab]"));
  const current = buttons.findIndex(button => button === event.target);
  if (current < 0) return;
  let next: number;
  switch (event.key) {
    case "Home": next = 0; break;
    case "End": next = buttons.length - 1; break;
    case "ArrowLeft": next = (current + buttons.length - 1) % buttons.length; break;
    case "ArrowRight": next = (current + 1) % buttons.length; break;
    default: return;
  }
  event.preventDefault();
  buttons[next].focus({ preventScroll: true });
  buttons[next].click();
}

function finishNumberEdit(event: ReactKeyboardEvent<HTMLInputElement>) {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.value = event.currentTarget.defaultValue;
    event.currentTarget.blur();
  } else if (event.key === "Enter") {
    event.currentTarget.blur();
  }
}
const shownToneGain = (value: number) => String(Number(value.toFixed(2)));
/**
 * Boost/cut switch beside a signed dB field, for phone keyboards with no minus key.
 * It keeps focus where it was on press, so a value still being typed is flipped and committed as one undo step rather than two.
 */
function SignButton({ name, disabled, buttonRef, onFlip, onLeave }: { name: string; disabled?: boolean; buttonRef?: import("react").Ref<HTMLButtonElement>; onFlip: () => void; onLeave?: (next: EventTarget | null) => void }) {
  return <button ref={buttonRef} type="button" className="pt-sign-button" disabled={disabled} aria-label={`Switch ${name} between boost and cut`} title={`Switch between boost (+) and cut (−). From 0 dB it starts a ${FIRST_CUT_DB} dB cut.`}
    onMouseDown={event => event.preventDefault()} onClick={onFlip} onBlur={event => onLeave?.(event.relatedTarget)}><span aria-hidden="true">±</span></button>;
}
/** Keep a valid, bounded value pending when focus moves from the number to its sign button. */
function prepareGainSign(input: HTMLInputElement, shown: string, limit: number) {
  const value = input.valueAsNumber;
  if (!Number.isFinite(value)) input.value = shown;
  else if (Math.abs(value) > limit) input.value = String(Math.sign(value) * limit);
}
/** Typed gain for a Filters row, with a ± switch. Commits on Enter or blur; the rounded text stands for the full saved value until it is changed. */
function SignedGainInput({ label, value, limit, step, onCommit }: { label: string; value: number; limit: number; step: string; onCommit: (gain: number) => void }) {
  const field = useRef<HTMLInputElement>(null), sign = useRef<HTMLButtonElement>(null);
  const shown = Number(value.toFixed(2));
  // Undo, redo and graph drags change the gain from outside this field.
  useEffect(() => { if (field.current) field.current.value = String(shown); }, [shown]);
  const bounded = (gain: number) => Math.round(Math.max(-limit, Math.min(limit, gain)) * 1000) / 1000;
  function commit() {
    const input = field.current;
    if (!input) return;
    const typed = input.valueAsNumber;
    input.value = String(shown);
    if (Number.isFinite(typed) && typed !== shown) onCommit(bounded(typed));
  }
  function flip() {
    const input = field.current;
    if (!input) return;
    const typed = input.valueAsNumber;
    const next = bounded(flippedGain(!Number.isFinite(typed) || typed === shown ? value : typed));
    input.value = String(shown);
    if (next !== value) onCommit(next);
  }
  return <span className="pt-fx-signed">
    <input ref={field} type="number" inputMode="decimal" aria-label={label} min={-limit} max={limit} step={step} defaultValue={shown}
      onKeyDown={event => {
        if (event.key !== "Escape") { finishNumberEdit(event); return; }
        event.preventDefault(); event.stopPropagation();
        event.currentTarget.value = String(shown); event.currentTarget.blur();
      }}
      onBlur={event => {
        if (event.relatedTarget === sign.current) prepareGainSign(event.currentTarget, String(shown), limit);
        else commit();
      }}/>
    <SignButton name={label} buttonRef={sign} onFlip={flip} onLeave={next => { if (next !== field.current) commit(); }}/>
  </span>;
}
/** Seconds field for a loop bound. Valid entries apply as they are typed or stepped; anything else is dropped on leaving the field. */
function SecondsField({ label, value, min, max, onCommit }: { label: string; value: number; min: number; max?: number; onCommit: (seconds: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  return <label className="pt-loop-field"><span>{label}</span><input type="number" inputMode="decimal" aria-label={`${label}, seconds`} min={Number(min.toFixed(1))} max={max === undefined ? undefined : Number(max.toFixed(1))} step=".1" value={text ?? value.toFixed(1)}
    onChange={event => {
      setText(event.target.value);
      const seconds = event.target.valueAsNumber;
      if (Number.isFinite(seconds) && seconds >= min - .05 && (max === undefined || seconds <= max + .05)) onCommit(seconds);
    }}
    onKeyDown={event => { if (event.key === "Enter" || event.key === "Escape") { event.preventDefault(); event.stopPropagation(); event.currentTarget.blur(); } }}
    onBlur={() => setText(null)}/></label>;
}
/** One number of the graph's scale or size. Typing applies on Enter or on leaving the field, so an unfinished number is never corrected. Steps apply at once. */
function AxisField({ label, unit, value, precision = 2, onCommit, ...range }: { label: string; unit: string; value: number; precision?: number; min: number; max: number; step: number; disabled?: boolean; onCommit: (value: number) => void }) {
  const field = useRef<HTMLInputElement>(null);
  const shown = String(Number(value.toFixed(precision)));
  useEffect(() => { if (field.current) field.current.value = shown; }, [shown]);
  function commit(input: HTMLInputElement) {
    const typed = input.valueAsNumber;
    input.value = shown;
    if (Number.isFinite(typed) && typed !== Number(shown)) onCommit(typed);
  }
  return <label>{label} <span>{unit}</span><input ref={field} type="number" defaultValue={shown} {...range}
    onChange={event => {
      // A step has no input type, or in Firefox this one.
      if ([undefined, "", "insertReplacementText"].includes((event.nativeEvent as InputEvent).inputType)) commit(event.currentTarget);
    }}
    onKeyDown={event => {
      const input = event.currentTarget;
      if (event.key === "Enter") { event.preventDefault(); commit(input); input.select(); }
      // Escape first drops what was typed, then closes the panel.
      else if (event.key === "Escape" && input.value !== shown) { event.preventDefault(); event.stopPropagation(); input.value = shown; input.select(); }
    }}
    onBlur={event => commit(event.currentTarget)}/></label>;
}
/** The six faders and Filters edit the same settings. The drawing identifies the filter shape. */
function BandButton({ name, filter, disabled, onSelect, onShape, onFrequency, onQ, onReset }: {
  name: string; filter: PresetFilter; disabled: boolean; onSelect: () => void; onShape: (type: FilterType) => void;
  onFrequency: (value: number) => void; onQ: (value: number) => void; onReset: () => void;
}) {
  const { hz, type, q } = filter;
  const shape = FILTER_SHAPE[type];
  const description = shape + " · " + FILTER_RELATION[type].toLowerCase() + " " + formatHzWithUnit(hz);
  const path = { PK: "M1 11C9 11 8 2 14 2S19 11 27 11", LSC: "M1 2H9C15 2 13 11 20 11H27", HSC: "M1 11H9C15 11 13 2 20 2H27" }[type];
  return <Popover.Root onOpenChange={open => { if (open) onSelect(); }}>
    <Popover.Trigger className="pt-band-button" disabled={disabled} aria-label={name + " filter settings, " + description} title={description + " · Edit filter"}>
      <strong>{SHORT_REGION[name] ?? name}</strong>
      <svg viewBox="0 0 28 14" width="28" height="14" aria-hidden="true"><path d={path} stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round"/></svg>
      <span>{formatHz(Number(hz.toPrecision(3)))}</span>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Positioner className="pt-axis-positioner" sideOffset={6} collisionPadding={12}>
        <Popover.Popup className="pt-axis-panel pt-band-panel">
          <Popover.Title>{name}</Popover.Title>
          <Popover.Description>{type === "PK" ? "A peak changes the sound around its center. Higher Q makes it narrower." :
            type === "LSC" ? "A low shelf changes the bass below its transition." : "A high shelf changes the treble above its transition."}</Popover.Description>
          <label>Shape<select value={type} disabled={disabled} onChange={event => onShape(event.target.value as FilterType)}>
            {Object.entries(FILTER_SHAPE).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></label>
          <div className="pt-axis-fields">
            <AxisField label={type === "PK" ? "Center" : "Transition"} unit="Hz" value={hz} min={20} max={20000} step={1} disabled={disabled} onCommit={value => onFrequency(Math.min(20000, Math.max(20, value)))}/>
            <AxisField label="Q" unit="" precision={4} value={q} min={.1} max={maxQ(type)} step={.05} disabled={disabled} onCommit={value => onQ(boundedQ(value, type))}/>
          </div>
          <div className="pt-axis-actions"><button type="button" disabled={disabled} onClick={onReset}>Reset filter settings</button><Popover.Close>Done</Popover.Close></div>
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>;
}

/** Typed gain for one Tone band. Commits on Enter or blur, steps live with the arrow keys, and never rewrites a saved value the listener did not change. */
function ToneGainField({ name, value, limit, disabled, onSelect, onCommit, onStepStart, onStepEnd }: { name: string; value: number; limit: number; disabled: boolean; onSelect: () => void; onCommit: (gain: number) => void; onStepStart: () => void; onStepEnd: () => void }) {
  const field = useRef<HTMLInputElement>(null), sign = useRef<HTMLButtonElement>(null);
  const shown = shownToneGain(value);
  // Undo, redo, sliders and graph drags change the gain from outside this field.
  useEffect(() => { if (field.current) field.current.value = shown; }, [shown]);
  const bounded = (gain: number) => Math.round(Math.max(-limit, Math.min(limit, gain)) * 1000) / 1000;
  /** The rounded text stands for the full saved value until the listener types something different. */
  const typedGain = (input: HTMLInputElement) => { const typed = input.valueAsNumber; return !Number.isFinite(typed) || typed === Number(shown) ? null : typed; };
  function commit(input: HTMLInputElement) {
    const typed = typedGain(input);
    if (typed === null) { input.value = shown; return; }
    const next = bounded(typed);
    input.value = shownToneGain(next);
    onCommit(next);
  }
  /** Flips what is in the field, typed or saved, and commits it once. */
  function flip() {
    const input = field.current;
    if (!input) return;
    const next = bounded(flippedGain(typedGain(input) ?? value));
    input.value = shown;
    onSelect();
    if (next !== value) onCommit(next);
  }
  return <span className="pt-signed"><label className="pt-tone-value" title={`−${limit} to +${limit} dB`}>
    <input ref={field} type="number" aria-label={`${name} dB value`} min={-limit} max={limit} step="any" defaultValue={shown} disabled={disabled} autoComplete="off"
      onFocus={onSelect}
      onKeyDown={event => {
        const input = event.currentTarget;
        if (event.key === "Enter") { event.preventDefault(); commit(input); input.select(); }
        else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); input.value = shown; input.select(); }
        else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          const next = bounded((typedGain(input) ?? value) + (event.key === "ArrowUp" ? 1 : -1) * (event.shiftKey ? .1 : .5));
          input.value = shownToneGain(next);
          onStepStart();
          if (next !== value) onCommit(next);
        }
      }}
      onKeyUp={onStepEnd}
      onBlur={event => {
        // Moving to the ± button keeps the typed text pending, so the flip commits it once.
        if (event.relatedTarget === sign.current) prepareGainSign(event.currentTarget, shown, limit);
        else commit(event.currentTarget);
        onStepEnd();
      }}/>
    <span aria-hidden="true">dB</span>
  </label><SignButton name={`${name} gain`} disabled={disabled} buttonRef={sign} onFlip={flip} onLeave={next => { if (next !== field.current && field.current) commit(field.current); }}/></span>;
}
const PLACEMENTS = {
  bassHz: { band: "Bass", gain: "bass", tag: "Bass", min: 20, max: 20000, step: 5 },
  earHz: { band: "Ear gain", gain: "ear", tag: "Ear gain", min: 20, max: 20000, step: 50 },
  trebleHz: { band: "Treble", gain: "treble", tag: "Treble", min: 20, max: 20000, step: 100 },
} as const;
const FILTER_SHAPE = { PK: "Peak", LSC: "Low shelf", HSC: "High shelf" } as const;
const FILTER_RELATION = { PK: "Around", LSC: "Below", HSC: "Above" } as const;
const maxQ = (type: FilterType) => type === "PK" ? 20 : SHELF_MAX_Q;
const boundedQ = (q: number, type: FilterType) => Math.max(.1, Math.min(maxQ(type), q));
const placementName = (key: PlacementKey, settings: Settings) => {
  const placement = PLACEMENTS[key];
  return `${placement.band} ${settings[`${placement.gain}Type`] === "PK" ? "center" : "transition"}`;
};
function regionIndexAt(hz: number) {
  const index = BANDS.findIndex(band => hz < band.high);
  return index < 0 ? BANDS.length - 1 : index;
}
const at = (points: Point[], hz: number) => {
  if (!points.length) return 0;
  if (hz <= points[0][0]) return points[0][1];
  if (hz >= points[points.length - 1][0]) return points[points.length - 1][1];
  let low = 0, high = points.length - 1;
  while (high - low > 1) { const middle = (low + high) >>> 1; if (points[middle][0] < hz) low = middle; else high = middle; }
  const [a, y0] = points[low], [b, y1] = points[high];
  return y0 + (y1 - y0) * Math.log(hz / a) / Math.log(b / a);
};
const filtersFor = (s: Settings): PresetFilter[] => [
  ...GAIN_CONTROLS.map(({ key }) => ({
    type: s[`${key}Type`], hz: s[`${key}Hz`], gain: s[key], q: s[`${key}Q`],
  })),
  ...s.focused.map(filter => ({ ...filter, type: filter.type ?? "PK" })),
];
const audibleToneFilters = (filters: PresetFilter[], enabled: boolean, rate: number) => enabled
  ? filters.filter(filter => filter.gain !== 0).map(filter => ({ ...filter, hz: Math.min(filter.hz, rate * .49) }))
  : [];
// The same multirate peak headroom is used in the graph, downloaded files and saved EQs.
function stagePreamp(filters: LibraryEq["filters"], requested: number) {
  try { return libraryEqPreamp(filters, requested); }
  catch { return Math.min(requested, -Math.ceil((Math.max(0, peakBoost(filters)) + 1.5) * 10) / 10); }
}
/** How loud a sound plays, in dB: as loud as the song's peaks allow through both sets of filters. Until the song is measured
 * it is the level that fits any song, which is also what downloads and the graph use. */
function heardGainDb(song: SongPeaks | undefined, base: Pick<LibraryEq, "filters" | "preamp"> | null, tone: PresetFilter[], rate: number) {
  const filters = base?.filters ?? [];
  return loudestGainDb(song, [...filters, ...tone], rate, stagePreamp(filters, base?.preamp ?? 0) + 20 * Math.log10(previewGain(tone, rate)));
}
/** Sets the level after the EQ. The two effects that call it can ask for the same level, so only a new one starts a ramp. */
function setOutput(current: AudioGraph, db: number, rise?: number) {
  if (db === current.outputDb) return;
  current.outputDb = db;
  safeGain(current.output, 10 ** (db / 20), current.context.currentTime, true, rise);
}
const previewGain = (filters: PresetFilter[], rate: number) => {
  if (!filters.length) return 1;
  const frequencies = [
    ...Array.from({ length: 241 }, (_, i) => 20 * (Math.min(22000, rate / 2) / 20) ** (i / 240)),
    ...filters.map(filter => Math.min(filter.hz, rate * .49)),
    0, rate / 2,
  ];
  const peak = Math.max(0, ...frequencies.map(hz => filters.reduce((sum, filter) => sum + presetFilterResponse(hz, filter, rate), 0)));
  // The base stage already provides the 1.5 dB margin, including unmeasured stock.
  return 10 ** (Math.min(-peak, stagePreamp(filters, 0) + 1.5) / 20);
};
const bandCurves = new WeakMap<number[], Map<string, number[]>>();
/** One filter's response at every frequency of the graph, kept while other filters are being edited. */
function bandCurve(frequencies: number[], filter: PresetFilter, sampleRate: number) {
  const curves = bandCurves.get(frequencies) ?? new Map<string, number[]>(), key = [filter.type, filter.hz, filter.gain, filter.q, sampleRate].join();
  let curve = curves.get(key);
  if (!curve) {
    curve = frequencies.map(hz => presetFilterResponse(hz, filter, sampleRate));
    if (curves.size > BAND_LIMIT) curves.delete(curves.keys().next().value!);
  }
  curves.delete(key); curves.set(key, curve);
  bandCurves.set(frequencies, curves);
  return curve;
}
type CurveOverlay = { key: "raw" | "after" | "target"; label: string; points?: Point[]; color: string; dash?: string };
function CurveChart({ mode, points, playingLabel, playingSettings, baselineLabel, relativeDb = false, curveBase, overlays = [], saved = false, editable = true, idleNote, settings, expanded, axis, sampleRate = 48000, analyser, playing, fitterControls, onBandSelect, selectedGraphBand, selectedFocusHz, onFocusSelection, onGraphBandChange, onWheelQ, onFocusedChange, onDragStart, onDrag, onDragEnd }: { mode: EditorView; points: Point[]; /** What plays when it is not the curve being edited. */ playingLabel?: string; /** Its settings, or null when it has none of the listener’s. Without them there is no line for it. */ playingSettings?: Settings | null; baselineLabel?: string; relativeDb?: boolean; curveBase?: Point[]; overlays?: CurveOverlay[]; saved?: boolean; editable?: boolean; idleNote?: string; settings: Settings; expanded: boolean; axis: AxisView; sampleRate?: number; analyser: AnalyserNode | null; playing: boolean; fitterControls?: import("react").ReactNode; onBandSelect: (index: number) => void; selectedGraphBand: GainKey | null; selectedFocusHz: number | null; onFocusSelection: (hz: number | null) => void; onGraphBandChange: (key: GainKey | null) => void; onWheelQ: (key: GainKey, delta: number) => void; onFocusedChange: (filter: FocusedFilter, previousHz: number) => void; onDragStart: () => void; onDrag: (key: keyof Settings, value: number) => void; onDragEnd: () => void }) {
  const surface = useRef<HTMLDivElement>(null);
  const [comparison, setComparison] = useState({ raw: true, after: true, target: true });
  const [size, setSize] = useState({ width: 800, height: 230 });
  const selectedRegionIndex = editable && selectedGraphBand ? GAIN_CONTROLS.findIndex(control => control.key === selectedGraphBand) : -1;
  const selectedRegion = selectedRegionIndex < 0 ? null : BANDS[selectedRegionIndex];
  const [hover, setHover] = useState<{ hz: number; shift: boolean } | null>(null);
  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null);
  const drag = useRef<{
    pointer: number; key: GainKey; bandIndex: number; startX: number; startY: number; startHz: number; startGain: number;
    focused?: FocusedFilter; previousHz: number; otherFilters: PresetFilter[]; startLevel: number;
    pixelsPerDb: number; viewMin: number; viewMax: number; limit: number;
  } | null>(null);
  const markerDrag = useRef<{key: PlacementKey; min: number; max: number; step: number; gainKey: GainKey; startX: number; startY: number; startGain: number; sideways: boolean; upright: boolean } | null>(null);
  useEffect(() => {
    const node = surface.current;
    // The wheel edits Q only in the Filters view, so everyday Tone edits never capture page scrolling.
    if (!node || !editable || mode !== "filters" || selectedGraphBand === null) return;
    const changeQ = (event: WheelEvent) => {
      if (!event.cancelable || event.ctrlKey || event.metaKey || event.shiftKey || drag.current || markerDrag.current || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      event.preventDefault();
      const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 120 : 1);
      onWheelQ(selectedGraphBand, Math.max(-160, Math.min(160, pixels)));
    };
    node.addEventListener("wheel", changeQ, { passive: false });
    return () => node.removeEventListener("wheel", changeQ);
  }, [editable, mode, onWheelQ, selectedGraphBand]);
  useEffect(() => {
    const shift = (event: KeyboardEvent) => {
      if (event.key !== "Shift") return;
      const pressed = event.type === "keydown";
      setHover(current => current && current.shift !== pressed ? { ...current, shift: pressed } : current);
    };
    const blur = () => setHover(null);
    window.addEventListener("keydown", shift); window.addEventListener("keyup", shift); window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", shift); window.removeEventListener("keyup", shift); window.removeEventListener("blur", blur); };
  }, []);
  function selectGraphBand(index: number) {
    const { key } = GAIN_CONTROLS[index];
    onBandSelect(index);
    onGraphBandChange(key);
  }
  useEffect(() => {
    const node = surface.current;
    if (!node) return;
    const update = () => { const bounds = node.getBoundingClientRect(); const width = Math.round(bounds.width), height = Math.round(bounds.height); if (width && height) setSize(current => current.width === width && current.height === height ? current : { width, height }); };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  // Only a target is dotted. Stock headphones, no EQ and a saved EQ are solid.
  const fromTarget = !saved && !baselineLabel;
  const filters = useMemo(() => filtersFor(settings), [settings]);
  // As text, because dragging a narrow correction up or down moves none of these.
  const focusedKnots = settings.focused.flatMap(filter => [filter.hz, ...peakingHalfGainEdges(Math.min(filter.hz, sampleRate * .49), filter.q, sampleRate)]).join();
  const frequencies = useMemo(() => [...new Set([
    ...Array.from({ length: 961 }, (_, i) => 20 * (MAX_VIEW_HZ / 20) ** (i / 960)),
    ...(curveBase ?? points).map(([hz]) => hz),
    ...focusedKnots.split(",").map(Number),
  ])].filter(hz => hz >= 20 && hz <= MAX_VIEW_HZ).sort((a, b) => a - b), [curveBase, points, focusedKnots]);
  const baseAt = useCallback((hz: number) => curveBase ? at(curveBase, hz) : at(points, hz) - at(points, 1000) + CURVE_VIEW.anchor, [curveBase, points]);
  const base = useMemo(() => frequencies.map(baseAt), [frequencies, baseAt]);
  const visibleOverlays = useMemo(() => overlays.filter(row => comparison[row.key] && row.points?.length), [overlays, comparison]);
  const adjusted = useMemo(() => {
    const curves = filters.map(filter => bandCurve(frequencies, filter, sampleRate));
    return base.map((db, i) => db + curves.reduce((sum, curve) => sum + curve[i], 0));
  }, [base, filters, frequencies, sampleRate]);
  // The bold line is what plays. While that is another sound, the listener's own curve stays in view as a thin one.
  const played = useMemo(() => {
    if (!playingLabel || playingSettings === undefined) return undefined;
    const curves = (playingSettings ? filtersFor(playingSettings) : []).map(filter => bandCurve(frequencies, filter, sampleRate));
    return base.map((db, i) => db + curves.reduce((sum, curve) => sum + curve[i], 0));
  }, [playingLabel, playingSettings, base, frequencies, sampleRate]);
  const [lowest, highest] = useMemo(() => {
    let low = Infinity, high = -Infinity;
    function include(value: number) {
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
    frequencies.forEach((hz, i) => {
      if (hz >= axis.freqMin && hz <= axis.freqMax) { include(base[i]); include(adjusted[i]); if (played) include(played[i]); }
    });
    if (low === Infinity) { base.forEach(include); adjusted.forEach(include); }
    for (const row of visibleOverlays) {
      const points = row.points!;
      include(at(points, axis.freqMin));
      include(at(points, axis.freqMax));
      for (const [hz, db] of points) if (hz >= axis.freqMin && hz <= axis.freqMax) include(db);
    }
    return [low, high];
  }, [frequencies, base, adjusted, played, axis.freqMin, axis.freqMax, visibleOverlays]);
  // A graph of changes has 0 dB in the middle, so a boost and a cut of the same size look the same.
  // Keep the vertical scale steady under the pointer until release.
  const viewMin = drag.current?.viewMin ?? (axis.autoDb ? Math.min(relativeDb ? CURVE_VIEW.anchor - 15 : CURVE_VIEW.min, Math.floor((lowest - 2) / 5) * 5) : axis.dbMin);
  const viewMax = drag.current?.viewMax ?? (axis.autoDb ? Math.max(relativeDb ? CURVE_VIEW.anchor + 15 : CURVE_VIEW.max, Math.ceil((highest + 2) / 5) * 5) : axis.dbMax);
  const unitOffset = relativeDb ? CURVE_VIEW.anchor : 0;
  const plotLeft = 48, plotRight = size.width - 17, plotBottom = size.height - 38;
  const plotWidth = plotRight - plotLeft;
  const x = useCallback((hz: number) => plotLeft + plotWidth * Math.log(hz / axis.freqMin) / Math.log(axis.freqMax / axis.freqMin), [plotLeft, plotWidth, axis.freqMin, axis.freqMax]);
  const visibleBands = BANDS.filter(b => b.high > axis.freqMin && b.low < axis.freqMax);
  // On a narrow graph the long names are shortened, so all six stay on one line and the plot keeps its height.
  const regionName = (name: string) => size.width < 640 ? SHORT_REGION[name] ?? name : name;
  const regionLabels = packRegionLabels(visibleBands.map(b => ({ x: x(Math.sqrt(Math.max(b.low, axis.freqMin) * Math.min(b.high, axis.freqMax))), width: regionName(b.name).length * (size.width < 640 ? 6 : 6.7) + 4 })), plotLeft, plotRight);
  const plot = { left: plotLeft, right: plotRight, top: 25 + Math.max(0, ...regionLabels.map(label => label.row)) * 16, bottom: plotBottom };
  const plotHeight = plot.bottom - plot.top;
  const y = useCallback((db: number) => plot.top + (viewMax - db) * plotHeight / (viewMax - viewMin), [plot.top, plotHeight, viewMin, viewMax]);
  const lineOf = useCallback((points?: Point[]) => points?.map(([hz, db], index) => `${index ? "L" : "M"}${x(hz).toFixed(2)} ${y(db).toFixed(2)}`).join(" "), [x, y]);
  const pointsOf = (key: CurveOverlay["key"]) => visibleOverlays.find(row => row.key === key)?.points;
  const rawPoints = pointsOf("raw"), afterPoints = pointsOf("after"), targetPoints = pointsOf("target");
  const rawLine = useMemo(() => lineOf(rawPoints), [lineOf, rawPoints]), afterLine = useMemo(() => lineOf(afterPoints), [lineOf, afterPoints]), targetLine = useMemo(() => lineOf(targetPoints), [lineOf, targetPoints]);
  const overlayLines = { raw: rawLine, after: afterLine, target: targetLine };
  const overlayPaths = visibleOverlays.map(row => <path key={row.key} d={overlayLines[row.key]} clipPath="url(#pt-plot-clip)" fill="none" stroke={row.color} className={`pt-overlay pt-overlay-${row.key}`} strokeWidth={row.key === "after" ? "3" : "1.8"} strokeDasharray={row.dash} strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>);
  // Dots that mark the predicted EQ in Mono, where its color cannot (style.css).
  const predictedDots = useMemo(() => {
    let last = -Infinity, dots = "";
    for (const [hz, db] of afterPoints ?? []) if (x(hz) - last >= 36) { last = x(hz); dots += `M${last.toFixed(1)} ${y(db).toFixed(1)}h0`; }
    return dots;
  }, [afterPoints, x, y]);
  const tickStep = viewMax - viewMin > 55 ? 10 : 5;
  const ticks = Array.from({ length: Math.floor((viewMax - viewMin) / tickStep) + 1 }, (_, i) => viewMin + i * tickStep);
  const standardTicks = (size.width < 650 ? [20, 100, 500, 2000, 10000, 20000] : [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]).filter(hz => hz > axis.freqMin && hz < axis.freqMax);
  const frequencyTicks = [axis.freqMin, ...standardTicks.filter(hz => x(hz) - plot.left > 32 && plot.right - x(hz) > 32), axis.freqMax];
  const path = useCallback((dbs: number[]) => dbs.map((db, i) => `${i ? "L" : "M"}${x(frequencies[i]).toFixed(2)} ${y(db).toFixed(2)}`).join(" "), [frequencies, x, y]);
  const paths = useMemo(() => {
    const own = path(adjusted), line = playingLabel ? played && path(played) : own, back = frequencies.map((hz, i) => `L${x(hz).toFixed(2)} ${y(base[i]).toFixed(2)}`).reverse().join(" ");
    return { base: path(base), own: playingLabel ? own : undefined, playing: line, change: line && `${line} ${back} Z` };
  }, [path, base, adjusted, played, playingLabel, frequencies, x, y]);
  const adjustedAt = (hz: number) => baseAt(hz) + filters.reduce((sum, filter) => sum + presetFilterResponse(hz, filter, sampleRate), 0);
  const placementMarkers = [
    { key: "bassHz" as const, min: 20, max: 20000, step: 5, name: placementName("bassHz", settings), tag: "Bass", hz: settings.bassHz, color: bandColor(BANDS[1]) },
    { key: "earHz" as const, min: 20, max: 20000, step: 50, name: placementName("earHz", settings), tag: "Ear gain", hz: settings.earHz, color: bandColor(BANDS[3]) },
    { key: "trebleHz" as const, min: 20, max: 20000, step: 100, name: placementName("trebleHz", settings), tag: "Treble", hz: settings.trebleHz, color: bandColor(BANDS[5]) },
  ];
  const visibleMarkers = placementMarkers.filter(marker => !removedBand(settings, GAIN_CONTROLS.findIndex(row => row.placement === marker.key)) && marker.hz >= axis.freqMin && marker.hz <= axis.freqMax).map(marker => ({ ...marker, x: x(marker.hz), y: Math.max(plot.top + 3, Math.min(plot.bottom - 3, y(adjustedAt(marker.hz)))), width: marker.tag.length * 7.2 + 14 }));
  const markerLabels = placeMarkerLabels(visibleMarkers, { left: plot.left, right: plot.right, top: plot.top, bottom: plot.bottom });
  function pointerFrequency(event: ReactPointerEvent<SVGRectElement>) {
    const bounds = event.currentTarget.ownerSVGElement!.getBoundingClientRect();
    const xx = (event.clientX - bounds.left) * size.width / bounds.width;
    return axis.freqMin * (axis.freqMax / axis.freqMin) ** Math.max(0, Math.min(1, (xx - plot.left) / plotWidth));
  }
  function focusedAt(hz: number): FocusedFilter {
    const nearest = settings.focused.reduce<FocusedFilter | undefined>((best, filter) =>
      Math.abs(x(filter.hz) - x(hz)) < 12 && (!best || Math.abs(x(filter.hz) - x(hz)) < Math.abs(x(best.hz) - x(hz))) ? filter : best, undefined);
    return nearest ?? { hz: Math.round(Math.max(20, Math.min(20000, sampleRate * .49, hz))), gain: 0, q: mode === "filters" ? FOCUSED_Q : 1.4 };
  }
  function finishDrag() {
    if (!drag.current) return;
    drag.current = null;
    setDragPreview(null);
    onDragEnd();
  }
  const selectedFocus = settings.focused.find(filter => filter.hz === selectedFocusHz);
  let inspectedRegionIndex = -1;
  let focusPreview: FocusedFilter | undefined;
  if (dragPreview) {
    if ("bandIndex" in dragPreview) inspectedRegionIndex = dragPreview.bandIndex;
    else focusPreview = dragPreview.filter;
  } else if (hover) {
    if (!!axis.dragBands !== hover.shift) inspectedRegionIndex = regionIndexAt(hover.hz);
    else focusPreview = focusedAt(hover.hz);
  } else if (selectedFocus) {
    focusPreview = selectedFocus;
  } else {
    inspectedRegionIndex = selectedRegionIndex;
  }
  const inspectedRegion = inspectedRegionIndex < 0 ? null : { ...BANDS[inspectedRegionIndex], filter: filters[inspectedRegionIndex] };
  const minimumChangeDb = .1;
  const inspectedFilter: PresetFilter | undefined = focusPreview ? { type: "PK", ...focusPreview } : inspectedRegion?.filter;
  const effectEdges = inspectedFilter ? tuningFilterEffectRange(inspectedFilter, axis.freqMin, axis.freqMax, minimumChangeDb, sampleRate) : null;
  const formatRange = (edges: [number, number]) => edges.map(hz => formatHzWithUnit(Number(hz.toPrecision(3)))).join("–");
  const hoverHz = hover || dragPreview ? focusPreview?.hz ?? hover?.hz : undefined;
  const focusFull = focusPreview && settings.focused.length >= FOCUSED_FILTER_LIMIT && !settings.focused.some(filter => filter.hz === focusPreview.hz);
  return <div className="pt-chart-wrap"><div className="pt-chart-surface" id="pt-response-graph" ref={surface} onPointerLeave={() => setHover(null)} style={{ width: `${axis.width}%`, height: axis.height || undefined }}><svg viewBox={`0 0 ${size.width} ${size.height}`} role="group" aria-label={`${baselineLabel ?? (saved ? "Saved EQ settings" : "Starting target")} in gray and region colored adjusted curve with ${visibleOverlays.map(row => row.label).join(", ") || "no additional curves"}, plotted from ${axis.freqMin} to ${axis.freqMax} hertz and ${viewMin - unitOffset} to ${viewMax - unitOffset} dB`}>
    <defs><clipPath id="pt-plot-clip"><rect x={plot.left} y={plot.top} width={plotWidth} height={plotHeight} /></clipPath>
      <linearGradient id="pt-curve-colors" gradientUnits="userSpaceOnUse" x1={plot.left} x2={plot.right} y1="0" y2="0">{visibleBands.map(b => <stop key={b.name} offset={Math.max(0, Math.min(1, (x(Math.sqrt(b.low * b.high)) - plot.left) / plotWidth))} stopColor={bandColor(b)}/>)}</linearGradient>
    </defs>
    {selectedRegion && selectedRegion.high > axis.freqMin && selectedRegion.low < axis.freqMax && <rect
      className="pt-wheel-region" aria-hidden="true" pointerEvents="none"
      x={x(Math.max(selectedRegion.low, axis.freqMin))} y={plot.top}
      width={x(Math.min(selectedRegion.high, axis.freqMax)) - x(Math.max(selectedRegion.low, axis.freqMin))} height={plotHeight}
      fill={bandColor(selectedRegion)} fillOpacity=".05"
    />}
    {/* The active band is a faint tint with a thin colored bar between its label and the plot. */}
    {selectedRegion && selectedRegion.high > axis.freqMin && selectedRegion.low < axis.freqMax && <line
      className="pt-wheel-region-edge" aria-hidden="true" pointerEvents="none"
      x1={x(Math.max(selectedRegion.low, axis.freqMin)) + 1} x2={x(Math.min(selectedRegion.high, axis.freqMax)) - 1} y1={plot.top - 2.5} y2={plot.top - 2.5}
      stroke={bandColor(selectedRegion)} strokeWidth="2" strokeOpacity=".85" strokeLinecap="round"
    />}
    {ticks.map(db => <g key={db}><line className="pt-grid-line" x1={plot.left} x2={plot.right} y1={y(db)} y2={y(db)} stroke={db === CURVE_VIEW.anchor ? "rgba(160,185,190,.30)" : db % 10 === 0 ? "rgba(130,160,175,.16)" : "rgba(130,160,175,.10)"} strokeWidth={db === CURVE_VIEW.anchor ? .8 : db % 10 === 0 ? .7 : .6} vectorEffect="non-scaling-stroke" /><text x={plot.left - 9} y={y(db) + 3.5} textAnchor="end" fill={graphColor("#a8afbd", "#4a5262")} fontSize="12">{db - unitOffset}</text></g>)}
    {BANDS.slice(1).filter(b => b.low > axis.freqMin && b.low < axis.freqMax).map(b => <line className="pt-region-grid-line" key={b.name} x1={x(b.low)} x2={x(b.low)} y1={plot.top} y2={plot.bottom} stroke="rgba(130,160,175,.14)" strokeWidth=".65" vectorEffect="non-scaling-stroke"/>)}
    {/* Under the line being edited, so its colors stay in view where the two agree. */}
    {overlayPaths}
    <path className="pt-overlay-dots" d={predictedDots} clipPath="url(#pt-plot-clip)" aria-hidden="true"/>
    <path className={fromTarget ? undefined : "pt-saved-line"} d={paths.base} clipPath="url(#pt-plot-clip)" fill="none" stroke={inkInMono(graphColor("#8a999c", "#56656d"))} strokeWidth="2" strokeDasharray={fromTarget ? "1 5" : undefined} strokeLinecap="round" />
    {visibleBands.map((b, index) => <g key={b.name}><text className="pt-region-label" x={regionLabels[index].x} y={16 + regionLabels[index].row * 16} textAnchor="middle" fill={bandColor(b)} fontSize="12.5" fontWeight="650">{regionName(b.name)}</text></g>)}
    {paths.own && <path className="pt-curve-own" d={paths.own} clipPath="url(#pt-plot-clip)" fill="none" stroke="url(#pt-curve-colors)" strokeWidth="1.5" strokeOpacity=".55" strokeLinejoin="round"/>}
    <path className="pt-curve-change" d={paths.change} clipPath="url(#pt-plot-clip)" fill="url(#pt-curve-colors)" fillOpacity=".24"/>
    <path className="pt-curve-line" d={paths.playing} clipPath="url(#pt-plot-clip)" fill="none" stroke="url(#pt-curve-colors)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>
    {frequencyTicks.map(hz => <text key={hz} x={x(hz)} y={plot.bottom + 16} textAnchor="middle" fill={graphColor("#a8afbd", "#4a5262")} fontSize="12">{formatHz(hz)}</text>)}
    <text x={plot.right} y={size.height - 5} textAnchor="end" fill={graphColor("#a8afbd", "#4a5262")} fontSize="12">Frequency (Hz) · {relativeDb ? "change (dB)" : "level (dB)"}</text>
    <g clipPath="url(#pt-plot-clip)" pointerEvents="none" aria-hidden="true">
      {settings.focused.map(filter => <circle key={filter.hz} cx={x(filter.hz)} cy={y(adjustedAt(filter.hz))} r="5" fill={inkInMono("#fff")} stroke={groundInMono("#061116")} strokeWidth="2"/>)}
      {effectEdges && <rect className={focusPreview ? "pt-focus-range" : "pt-region-preview"}
        x={x(effectEdges[0])} y={plot.top} width={x(effectEdges[1]) - x(effectEdges[0])} height={plotHeight}
        fill={inkInMono(graphColor("#fff", "#314d5d"))} fillOpacity=".035" stroke={inkInMono(graphColor("#fff", "#314d5d"))} strokeOpacity=".36" strokeWidth="1" strokeDasharray="2 5" vectorEffect="non-scaling-stroke"/>}
      {hoverHz !== undefined && (mode === "filters" || focusPreview) && <line className="pt-hover-line" x1={x(hoverHz)} x2={x(hoverHz)} y1={plot.top} y2={plot.bottom} stroke={inkInMono(graphColor("#fff", "#314d5d"))} strokeWidth="1" vectorEffect="non-scaling-stroke"/>}
    </g>
    {hoverHz !== undefined && <text pointerEvents="none" x={Math.max(plot.left + 3, Math.min(plot.right - 3, x(hoverHz)))} y={plot.top + 12} textAnchor={x(hoverHz) > (plot.left + plot.right) / 2 ? "end" : "start"} fill={graphColor("#fff", "#061116")} stroke={groundInMono(graphColor("#061116", "#fff"))} strokeWidth="3" paintOrder="stroke" fontSize="11">{Math.round(hoverHz)} Hz</text>}
    <rect x={plot.left} y={plot.top} width={plotWidth} height={plotHeight} fill="transparent" className="pt-curve-drag" aria-hidden="true" onPointerDown={event => {
      if (!editable || event.button > 0 || drag.current || markerDrag.current) return;
      const hz = pointerFrequency(event);
      const index = regionIndexAt(hz);
      const control = GAIN_CONTROLS[index];
      const focused = !!axis.dragBands === !!event.shiftKey ? focusedAt(hz) : undefined;
      const existing = settings.focused.findIndex(filter => filter.hz === focused?.hz);
      if (focused && existing < 0 && settings.focused.length >= FOCUSED_FILTER_LIMIT) return;
      if (focused) onFocusSelection(focused.hz);
      else { onFocusSelection(null); selectGraphBand(index); }
      const bounds = event.currentTarget.ownerSVGElement!.getBoundingClientRect();
      drag.current = {
        pointer: event.pointerId, key: control.key, bandIndex: index, startX: event.clientX, startY: event.clientY, startHz: hz,
        startGain: focused?.gain ?? settings[control.key], focused, previousHz: focused?.hz ?? hz,
        otherFilters: existing < 0 ? filters : filters.filter((_, i) => i !== GAIN_CONTROLS.length + existing),
        startLevel: focused ? adjustedAt(focused.hz) : 0, viewMin, viewMax,
        pixelsPerDb: bounds.height / size.height * plotHeight / (viewMax - viewMin),
        limit: expanded ? EXPANDED_GAIN_LIMIT : focused ? 12 : control.limit,
      };
      setDragPreview(focused ? { filter: focused, delta: 0 } : { bandIndex: index, delta: 0 });
      event.currentTarget.setPointerCapture(event.pointerId);
      onDragStart();
    }} onPointerMove={event => {
      const active = drag.current;
      if (event.pointerType === "mouse") {
        const bounds = event.currentTarget.getBoundingClientRect();
        const inside = event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
        setHover(inside ? { hz: pointerFrequency(event), shift: event.shiftKey } : null);
      }
      if (!active || event.pointerId !== active.pointer) return;
      const delta = (active.startY - event.clientY) / active.pixelsPerDb;
      const bounded = (value: number) => Math.round(Math.max(-active.limit, Math.min(active.limit, value)) * 1000) / 1000;
      if (active.focused) {
        // Keep a point grabbed slightly off-center under the same part of the pointer.
        const original = active.focused;
        const moved = Math.abs(event.clientX - active.startX) > 3;
        const hz = moved ? Math.round(Math.max(20, Math.min(20000, sampleRate * .49, original.hz * pointerFrequency(event) / active.startHz))) : original.hz;
        if (hz !== active.previousHz && settings.focused.some(row => row.hz === hz)) return;
        // At its center a peak contributes its full gain, a shelf contributes half.
        // Subtract the other bands so dragging across a slope follows the pointer.
        const rest = baseAt(hz) + active.otherFilters.reduce((sum, row) => sum + presetFilterResponse(hz, row, sampleRate), 0);
        const factor = original.type && original.type !== "PK" ? 2 : 1;
        const gain = bounded(hz === original.hz ? active.startGain + delta * factor : (active.startLevel + delta - rest) * factor);
        const filter = { ...original, hz, gain };
        onFocusSelection(hz);
        setDragPreview({ filter, delta: gain - active.startGain });
        onFocusedChange(filter, active.previousHz);
        active.previousHz = hz;
      } else {
        const gain = bounded(active.startGain + delta);
        onFocusSelection(null);
        setDragPreview({ bandIndex: active.bandIndex, delta: gain - active.startGain });
        onDrag(active.key, gain);
      }
    }} onPointerUp={event => {
      if (drag.current?.pointer !== event.pointerId) return;
      finishDrag(); event.currentTarget.releasePointerCapture(event.pointerId);
    }} onPointerCancel={finishDrag} onLostPointerCapture={finishDrag}/>
    {editable && hover && focusPreview && !dragPreview && !focusFull && (() => { const hx = x(focusPreview.hz), hy = Math.max(plot.top + 26, Math.min(plot.bottom - 26, y(adjustedAt(focusPreview.hz)))); return <g className="pt-curve-handle" pointerEvents="none" aria-hidden="true"><circle cx={hx} cy={hy} r="8"/><path d={`M${hx - 6} ${hy - 15}l6-6 6 6M${hx - 6} ${hy + 15}l6 6 6-6`}/></g>; })()}
    {(editable ? visibleMarkers : []).map((marker, index) => {
      const mx = marker.x, my = marker.y, label = markerLabels[index], labelCenter = label.x + label.width / 2, labelEdge = my < label.y ? label.y : label.y + label.height;
      const gainKey = PLACEMENTS[marker.key].gain, control = GAIN_CONTROLS.find(row => row.key === gainKey)!, limit = expanded ? EXPANDED_GAIN_LIMIT : control.limit;
      const setGain = (gain: number) => onDrag(gainKey, Math.round(Math.max(-limit, Math.min(limit, gain)) * 10) / 10);
      return <g key={marker.name} className="pt-placement-marker" role="slider" tabIndex={0} aria-label={marker.name} aria-valuemin={marker.min} aria-valuemax={marker.max} aria-valuenow={marker.hz} aria-valuetext={`${marker.hz} hertz, ${settings[gainKey]} decibels`} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home End"
        onKeyDown={event => {
          const lift = event.key === "ArrowUp" ? TONE_GAIN_STEP : event.key === "ArrowDown" ? -TONE_GAIN_STEP : 0;
          const next = { ArrowLeft: marker.hz - marker.step, ArrowRight: marker.hz + marker.step, Home: marker.min, End: marker.max }[event.key];
          if (!lift && next === undefined) return;
          event.preventDefault(); event.stopPropagation(); onDragStart();
          if (lift) setGain(settings[gainKey] + lift); else onDrag(marker.key, Math.max(marker.min, Math.min(marker.max, next!)));
        }} onKeyUp={onDragEnd} onBlur={onDragEnd}
        onPointerDown={event => {
          if (event.button > 0 || drag.current || markerDrag.current) return;
          event.stopPropagation();
          selectGraphBand(GAIN_CONTROLS.indexOf(control));
          markerDrag.current = { ...marker, gainKey, startX: event.clientX, startY: event.clientY, startGain: settings[gainKey], sideways: false, upright: false };
          event.currentTarget.setPointerCapture(event.pointerId); onDragStart();
        }}
        onPointerMove={event => {
          const active = markerDrag.current, svg = event.currentTarget.ownerSVGElement;
          if (!active || !svg) return;
          const bounds = svg.getBoundingClientRect();
          // Each direction wakes up after a few pixels, so a straight pull changes one thing.
          if (Math.abs(event.clientX - active.startX) > 8) active.sideways = true;
          if (Math.abs(event.clientY - active.startY) > 3) active.upright = true;
          if (active.upright) setGain(active.startGain + (active.startY - event.clientY) * size.height / bounds.height * (viewMax - viewMin) / plotHeight);
          if (active.sideways) {
            const xx = (event.clientX - bounds.left) * size.width / bounds.width;
            const frequency = axis.freqMin * (axis.freqMax / axis.freqMin) ** Math.max(0, Math.min(1, (xx - plot.left) / plotWidth));
            onDrag(active.key, Math.max(active.min, Math.min(active.max, Math.round(frequency / active.step) * active.step)));
          }
        }}
        onPointerUp={event => { if (markerDrag.current) { markerDrag.current = null; event.currentTarget.releasePointerCapture(event.pointerId); onDragEnd(); } }} onPointerCancel={() => { markerDrag.current = null; onDragEnd(); }}>
        <title>{`${marker.tag}: drag up or down for more or less, sideways to move it. Arrow keys work too.`}</title>
        <circle className="pt-marker-halo" cx={mx} cy={my} r="22" fill={marker.color} fillOpacity="0"/>
        <line x1={mx} x2={labelCenter} y1={my} y2={labelEdge} stroke={marker.color} strokeWidth="1" opacity=".7"/>
        <circle cx={mx} cy={my} r="8" fill={marker.color} stroke={graphColor("#0b0d12", "#fff")} strokeWidth="2.5"/>
        <rect className="pt-marker-tag" x={label.x} y={label.y} width={label.width} height={label.height} rx="9" fill={graphColor("#0b0d12", "#fff")} fillOpacity=".85"/>
        <text x={labelCenter} y={label.y + 13} textAnchor="middle" fill={marker.color} fontSize="12.5" fontWeight="650">{marker.tag}</text>
      </g>;
    })}
  </svg><LiveSpectrum analyser={analyser} playing={playing} size={size} plot={plot} freqMin={axis.freqMin} freqMax={axis.freqMax}/></div>
  <div className="pt-graph-footer">
    <p className="pt-graph-readout"><output aria-label="Graph focus">
      {inspectedFilter ? <>
        <strong>{focusPreview ? formatHzWithUnit(focusPreview.hz) : inspectedRegion?.name}</strong>
        {effectEdges ? <> · ≥{minimumChangeDb} dB change: {formatRange(effectEdges)}</> : <> · Under {minimumChangeDb} dB change across this view</>}
        {(mode === "filters" || focusPreview) && <> · Q {Number(inspectedFilter.q.toFixed(4))}</>}
        {" · "}{formatGraphGain(inspectedFilter.gain)} gain
        {hoverHz !== undefined && !focusPreview && <> · {formatGraphGain(presetFilterResponse(hoverHz, inspectedFilter, sampleRate))} at {formatHzWithUnit(Math.round(hoverHz))}</>}
      </> : hoverHz !== undefined ? `${Math.round(hoverHz)} Hz` : editable ? axis.dragBands ? "Drag a band · Shift-drag a point" : mode === "tone" ? "Drag a point · Shift-drag a band" : "Drag for a narrow peak · Shift-drag a band" : idleNote ?? "Choose a saved EQ to start"}
      {dragPreview && <> · change {formatGraphGain(dragPreview.delta)}</>}
      {focusFull && " · Remove a narrow correction to add another"}
    </output>
      {mode === "filters" && selectedRegion && selectedGraphBand && <span className="pt-wheel-band" role="status"> · Scroll adjusts {BANDS[selectedRegionIndex].name} Q · {Number(settings[`${selectedGraphBand}Q`].toFixed(4))}</span>}
    </p>
    {editable && <p className="pt-visually-hidden" id="pt-curve-drag-help">Drag to {axis.dragBands ? "move a whole band" : "add or move a point"}. Hold Shift to {axis.dragBands ? "move a point instead" : "move the whole band"}. Graph display changes the default. Named dots move slider bands. The dashed area shows changes of at least 0.1 dB.</p>}
    <div className="pt-graph-keys"><div className="pt-legend"><span><i className={fromTarget ? "baseline" : "baseline saved"}/>{baselineLabel ?? (saved ? "Saved EQ" : "Starting target")}</span>{playingLabel && paths.playing && <span><i className="adjusted"/>Playing: {playingLabel}</span>}<span><i className={playingLabel ? "own" : "adjusted"}/>Your curve{playingLabel && " (not playing)"}</span></div>{overlays.some(row => row.points?.length) && <div className="pt-response-overlays" role="group" aria-label="Response curves">{overlays.filter(row => row.points?.length).map(row => <label key={row.key}><input type="checkbox" checked={comparison[row.key]} disabled={!row.points?.length} onChange={event => setComparison(state => ({ ...state, [row.key]: event.target.checked }))}/><i aria-hidden="true" data-curve={row.key} style={{ borderTop: `3px ${row.key === "target" ? "dotted" : "solid"} ${row.color}` }}/>{row.label}</label>)}</div>}</div>
    {fitterControls}
  </div></div>;
}
function LiveSpectrum({ analyser, playing, size, plot, freqMin, freqMax }: { analyser: AnalyserNode | null; playing: boolean; size: { width: number; height: number }; plot: { left: number; right: number; top: number; bottom: number }; freqMin: number; freqMax: number }) {
  const canvas = useRef<HTMLCanvasElement>(null), still = useReducedMotion();
  useEffect(() => {
    const element = canvas.current, pen = element?.getContext("2d");
    if (!element || !pen) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    element.width = Math.round(size.width * ratio); element.height = Math.round(size.height * ratio);
    pen.setTransform(ratio, 0, 0, ratio, 0, 0); pen.lineJoin = "round";
    pen.clearRect(0, 0, size.width, size.height);
    if (!analyser || !playing || still) return;
    let lastDraw = -Infinity;
    let frame = 0;
    const data = new Uint8Array(analyser.frequencyBinCount);
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - lastDraw < 1000 / 30 - 1) return;
      lastDraw = now;
      const theme = document.documentElement.dataset.siteTheme, light = theme === "light", mono = theme === "mono";
      analyser.getByteFrequencyData(data); pen.clearRect(0, 0, size.width, size.height);
      for (let layer = 2; layer >= 0; layer--) for (const band of BANDS) {
        if (band.high <= freqMin || band.low >= freqMax) continue;
        const plotWidth = plot.right - plot.left, plotHeight = plot.bottom - plot.top;
        const left = plot.left + plotWidth * Math.log(Math.max(band.low, freqMin) / freqMin) / Math.log(freqMax / freqMin), right = plot.left + plotWidth * Math.log(Math.min(band.high, freqMax) / freqMin) / Math.log(freqMax / freqMin);
        pen.beginPath(); pen.moveTo(left, plot.bottom);
        for (let x = left; x <= right; x += 2) {
          const hz = freqMin * (freqMax / freqMin) ** ((x - plot.left) / plotWidth);
          const bin = Math.max(0, Math.min(data.length - 1, Math.round(hz / analyser.context.sampleRate * analyser.fftSize)));
          const energy = Math.max(0, (data[bin] - 42) / 213);
          pen.lineTo(x, plot.bottom - Math.min(plotHeight * .68, energy * plotHeight * (.48 + layer * .08)));
        }
        const tone = mono ? "#ffffff" : light ? band.lightColor : band.color;
        // The glow is a wide, faint line under the front one. Canvas shadows took most of the time spent here.
        if (layer === 0 && !light && !mono) { pen.strokeStyle = tone + "2c"; pen.lineWidth = 7; pen.stroke(); }
        pen.strokeStyle = layer === 0 ? (light ? tone : "#efffff") : tone + (layer === 1 ? "b8" : "70");
        pen.lineWidth = layer === 0 ? 2.3 : 1.6;
        pen.stroke();
        pen.lineTo(right, plot.bottom); pen.closePath(); pen.fillStyle = tone + ["24", "15", "0b"][layer]; pen.fill();
      }
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      pen.clearRect(0, 0, size.width, size.height);
    };
  }, [analyser, playing, still, size.width, size.height, plot.left, plot.right, plot.top, plot.bottom, freqMin, freqMax]);
  return <canvas ref={canvas} className="pt-spectrum" aria-label="Live music spectrum across the labeled frequency regions" role="img"/>;
}
/** Which sound is playing: the live tuning, the starting sound, or a saved snapshot. A snapshot only counts for the starting sound it was saved with. */
type SlotId = "A" | "B" | "C";
const SLOT_IDS: readonly SlotId[] = ["A", "B", "C"];
type TuningSnapshot = { slot: SlotId; name: string; settings: Settings };
type Audition = { key: "live" | "start" | SlotId; scope: string | null };
const LIVE_AUDITION: Audition = { key: "live", scope: null };
const NO_SNAPSHOTS: TuningSnapshot[] = [];
const SNAPSHOT_STORE = "preference-tuning-snapshots-v1";
const SNAPSHOT_NAME_LIMIT = 24;
/** Whether these gains need the ±20 dB range. */
const needsWideRange = (settings: Settings) => GAIN_CONTROLS.some(control => Math.abs(settings[control.key]) > control.limit) || settings.focused.some(filter => Math.abs(filter.gain) > 12);
/** The edit with the draft of another starting sound, and the gain range that draft needs. */
const withDraft = (edit: EditSnapshot, draft: Settings): EditSnapshot => ({ ...edit, settings: { ...draft }, expanded: edit.expanded || needsWideRange(draft) });
const cloneSettings = (settings: Settings): Settings => ({ ...settings, focused: settings.focused.map(filter => ({ ...filter })) });
const snapshotName = (name: unknown, slot: SlotId) => (typeof name === "string" ? name.trim().slice(0, SNAPSHOT_NAME_LIMIT) : "") || `Snapshot ${slot}`;
/** Strict check for stored snapshot settings: every value must be present, finite and inside the editor's own ranges, or the snapshot is rejected. */
function validSnapshotSettings(value: unknown): Settings | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const within = (entry: unknown, min: number, max: number) => typeof entry === "number" && Number.isFinite(entry) && entry >= min && entry <= max ? entry : null;
  const settings: Settings = { ...defaults, focused: [] };
  const removed = raw.removed ?? 0;
  if (typeof removed !== "number" || !Number.isInteger(removed) || removed < 0 || removed >= 1 << GAIN_CONTROLS.length) return null;
  settings.removed = removed;
  for (const [index, { key, placement }] of GAIN_CONTROLS.entries()) {
    const typeKey = `${key}Type` as const, qKey = `${key}Q` as const;
    const type = raw[typeKey];
    if (typeof type !== "string" || !Object.hasOwn(FILTER_SHAPE, type)) return null;
    const shape = type as FilterType;
    const gain = within(raw[key], -EXPANDED_GAIN_LIMIT, EXPANDED_GAIN_LIMIT), q = within(raw[qKey], .1, maxQ(shape) + 1e-9);
    if (gain === null || q === null) return null;
    settings[key] = gain; settings[typeKey] = shape; settings[qKey] = boundedQ(q, shape);
    const freqKey = `${key}Hz` as const;
    const hz = within(!placement && raw[freqKey] === undefined ? defaults[freqKey] : raw[freqKey], 20, 20000);
    if (hz === null || (removedBand(settings, index) && gain !== 0)) return null;
    settings[freqKey] = hz;
  }
  if (!Array.isArray(raw.focused) || raw.focused.length > FOCUSED_FILTER_LIMIT) return null;
  for (const item of raw.focused as unknown[]) {
    if (!item || typeof item !== "object") return null;
    const row = item as Record<string, unknown>;
    const type = row.type ?? "PK";
    if (typeof type !== "string" || !Object.hasOwn(FILTER_SHAPE, type)) return null;
    const hz = within(row.hz, 20, 20000), gain = within(row.gain, -EXPANDED_GAIN_LIMIT, EXPANDED_GAIN_LIMIT), q = within(row.q, .1, maxQ(type as FilterType) + 1e-9);
    if (hz === null || gain === null || q === null || settings.focused.some(filter => filter.hz === hz)) return null;
    settings.focused.push({ hz, gain, q, type: type as FilterType });
  }

  return settings;
}
/** Reads the snapshot store. Missing, legacy or damaged data reads as empty; unavailable storage throws nothing. */
function readSnapshotStore(): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SNAPSHOT_STORE) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch { return {}; }
}
function readSnapshots(scope: string): TuningSnapshot[] {
  const entry = readSnapshotStore()[scope];
  const stored = entry && typeof entry === "object" ? (entry as { rows?: unknown }).rows : null;
  if (!Array.isArray(stored)) return [];
  const rows: TuningSnapshot[] = [];
  for (const item of stored as unknown[]) {
    if (!item || typeof item !== "object") continue;
    const { slot, name, settings } = item as Record<string, unknown>;
    const id = SLOT_IDS.find(candidate => candidate === slot), valid = validSnapshotSettings(settings);
    if (id && valid && !rows.some(row => row.slot === id)) rows.push({ slot: id, name: snapshotName(name, id), settings: valid });
  }
  return rows.sort((a, b) => a.slot.localeCompare(b.slot));
}
const firstFreeSlot = (rows: TuningSnapshot[]) => SLOT_IDS.find(slot => !rows.some(row => row.slot === slot));
/** Updates one starting sound's snapshots without replacing other sounds' slots. */
function writeSnapshots(scope: string, rows: TuningSnapshot[]) {
  const store = readSnapshotStore();
  if (rows.length) store[scope] = { rows }; else delete store[scope];
  localStorage.setItem(SNAPSHOT_STORE, JSON.stringify(store));
}
type LoudnessInfo = { state: "pending" | "ready" | "unavailable"; cut: number };
type LoudnessEstimate = { rate: number; bands: LoudnessBands; mean: Float64Array; frame: Float64Array; frames: number; quiet: number };
type AudioGraph = { context: AudioContext; input: GainNode; level: GainNode; levelValue: number; levelKey: string; taps?: AnalyserNode[]; toneInput: GainNode; toneOutput: GainNode; tone: EqStage; toneKey: string; toneFilters: PresetFilter[]; outputDb: number; song?: SongPeaks; toneChangedAt: number; fit: EqStage; balance: EqStage; fitKey?: string; fitAbort?: AbortController; fitPromise?: Promise<AutoEqFit[]>; prepared?: AutoEqFit; appliedFitKey?: string; fitReady?: boolean; output: GainNode; spectrum: AnalyserNode; media?: MediaElementAudioSourceNode; dynamics?: AudioWorkletNode; dynamicsLoading?: boolean; playbackInitialized?: boolean; stopInterruptions?: () => void; volumeGain: GainNode; fade?: ReturnType<typeof attachPauseFade> };
/** Stops and starts without a click. */
function addPauseFade(current: AudioGraph, audio: HTMLMediaElement) {
  current.fade = attachPauseFade(audio, current.context);
  current.level.disconnect(); current.level.connect(current.fade.node); current.fade.output.connect(current.volumeGain);
}
function sameEdit(a: EditSnapshot, b: EditSnapshot) {
  return a.selected === b.selected && a.expanded === b.expanded &&
    (Object.keys(defaults) as (keyof Settings)[]).every(key => key === "focused" || a.settings[key] === b.settings[key]) &&
    JSON.stringify(a.settings.focused) === JSON.stringify(b.settings.focused);
}
const sameSettings = (a: Settings, b: Settings) => sameEdit({ selected: "", expanded: false, settings: a }, { selected: "", expanded: false, settings: b });
/** The adjustments that Quick AutoEQ replaced, while the draft is still the one it put in their place. */
function replacedEdit(draft: EditSnapshot): EditSnapshot | null {
  try {
    const kept = JSON.parse(keptInTab(REPLACED_SESSION_KEY) ?? "null") as { by: string; edit: EditSnapshot } | null;
    if (kept?.by !== draft.selected || !sameSettings(draft.settings, defaults)) return null;
    const settings = validSnapshotSettings(kept.edit.settings);
    return settings && { selected: String(kept.edit.selected), settings, expanded: kept.edit.expanded === true };
  } catch { return null; }
}
const TUNING_ROUTE = "/preference-tuning";
const STORAGE_NOTICE = "Browser storage is unavailable. Tuning and headphone changes apply in this tab only; they will not be saved when you leave.";
const RESET_EQ_NOTICE = "EQ edits reset. Use Undo to bring them back.";
const STOPPED_NOTICE = "Stopped because the sound changed. Generate again for the new sound.";
/**
 * Tells the persistent editor that the site route or query changed. It renders nothing and sits in its own Suspense boundary,
 * so reading the query never suspends or hides the audio subtree.
 */
function RouteWatcher({ onRoute }: { onRoute: () => void }) {
  const pathname = usePathname(), query = useSearchParams()?.toString() ?? "";
  useEffect(() => { onRoute(); }, [pathname, query, onRoute]);
  return null;
}
/** The songs of a folder by file name. Equal names also show the folder they are in. */
function folderSongNames(files: File[]) {
  const seen = new Set<string>(), twice = new Set<string>();
  for (const { name } of files) (seen.has(name) ? twice : seen).add(name);
  return files.map(file => twice.has(file.name) && file.webkitRelativePath ? file.webkitRelativePath.split("/").slice(1).join("/") : file.name);
}
/** A layout preference for this editor session. Resizing never touches the EQ undo stack. */
function WorkspaceDivider() {
  const grip = useRef<HTMLDivElement>(null);
  const grab = useRef<{ pointer: number; offset: number } | null>(null);
  const [width, setWidth] = useState(0);
  const [split, setSplit] = useState(62);
  const min = width ? Math.max(32, Math.ceil(40000 / width)) : 42;
  const max = width ? Math.min(80, Math.floor(100 - 34400 / width)) : 66;
  const current = Math.max(min, Math.min(max, split));
  useEffect(() => {
    const workspace = grip.current?.parentElement;
    if (!workspace) return;
    const observer = new ResizeObserver(() => {
      if (workspace.clientWidth >= 800) setWidth(workspace.clientWidth);
    });
    observer.observe(workspace);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    grip.current?.parentElement?.style.setProperty("--pt-split", current + "%");
  }, [current]);
  const resize = (value: number) => setSplit(Math.max(min, Math.min(max, value)));
  return <div ref={grip} className="pt-divider" role="separator" tabIndex={0} aria-orientation="vertical"
    aria-label="Resize graph and tuning controls" aria-controls="pt-stage" aria-valuemin={min} aria-valuemax={max}
    aria-valuenow={current} aria-valuetext={Math.round(current) + "% for the left pane"} data-arrow-keys=""
    title="Drag to resize · Double-click or press Enter to reset"
    onDoubleClick={() => setSplit(62)}
    onKeyDown={event => {
      const step = event.shiftKey ? 5 : 1;
      const value = { ArrowLeft: current - step, ArrowRight: current + step, Home: min, End: max, Enter: 62 }[event.key];
      if (value === undefined) return;
      event.preventDefault();
      resize(value);
    }}
    onPointerDown={event => {
      if (event.button !== 0 || grab.current) return;
      grab.current = { pointer: event.pointerId, offset: event.clientX - event.currentTarget.getBoundingClientRect().left };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      const box = event.currentTarget.parentElement?.getBoundingClientRect();
      if (!box?.width || grab.current?.pointer !== event.pointerId) return;
      resize(100 * (event.clientX - grab.current.offset - box.left) / box.width);
    }}
    onLostPointerCapture={() => { grab.current = null; }}/>
}

/**
 * The whole Tuning page. The site keeps one instance mounted across client navigation (see components/tuning-session.tsx):
 * `visible` is false on other routes, where the page is hidden but the audio element, Web Audio graph and all editing state live on,
 * and the mini-player appears there once a song is loaded.
 */
/** `quick` shows the short Quick AutoEQ page over the same headphones, target, fit and player; the audio engine and draft stay mounted; expensive hidden controls wait until they are needed. */
export default function TuningEditor({ visible = true, quick = false }: { visible?: boolean; quick?: boolean }) {
  const [targets, setTargets] = useState<Target[]>([fallback]);
  const [targetRanking, setTargetRanking] = useState<TargetRanking>({ rows: [], earlier: false });
  const [selected, setSelected] = useState("flat");
  const [settings, setSettings] = useState<Settings>(defaults);
  const [expanded, setExpanded] = useState(false);
  const [axis, setAxis] = useState<AxisView>(defaultAxis);
  const [axisLoaded, setAxisLoaded] = useState(false);
  const [audioName, setAudioName] = useState("");
  const [localAudioFile, setLocalAudioFile] = useState<File>();
  // The dock and Music tab open the same library. Sheets unmount on close, the editor lasts for the visit.
  const { own, add } = useOwnMusic();
  const genreChoice = useState(() => new Map<string, string>());
  const jukeboxFiles = { files: own, addFiles: add, genreChoice, selectedFile: localAudioFile };
  const [audioUrl, setAudioUrl] = useState("");
  const [audioAnalysis, setAudioAnalysis] = useState<Pick<TrackAnalysis, "waveform"> | null>(null);
  const [analysisFailed, setAnalysisFailed] = useState(false);
  const [queue, setQueue] = useState<File[]>([]);
  const queueNames = useMemo(() => folderSongNames(queue), [queue]);
  const [folderTrack, setFolderTrack] = useState("");
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(START_VOLUME);
  const [waveZoom, setWaveZoom] = useState(1);
  const [dynamicRange, setDynamicRange] = useState(0);
  const [songPeaks, setSongPeaks] = useState<SongPeaks | undefined>();
  const dynamicRangeRef = useRef(0);
  const [dynamicSliderEnabled, setDynamicSliderEnabled] = useState(false);
  const [dynamicsReady, setDynamicsReady] = useState(false);
  const [dynamicsFailed, setDynamicsFailed] = useState(false);
  const dynamicsMeter = useRef<HTMLOutputElement>(null);
  const [playing, setPlaying] = useState(false);
  const [past, setPast] = useState<EditSnapshot[]>([]);
  const [future, setFuture] = useState<EditSnapshot[]>([]);
  const restoredSource = useRef(false);
  const editRef = useRef<EditSnapshot>({ settings: defaults, selected: "flat", expanded: false });
  const siteHelpActions = useSiteHelpActions();
  const pendingBassCut = useRef<{ approval: BassCutApproval; before: EditSnapshot; scope: string | null; route: string } | null>(null);
  const appliedBassCut = useRef<{ receipt: BassCutReceipt; before: EditSnapshot; after: EditSnapshot; scope: string | null } | null>(null);
  const gestureRef = useRef<EditSnapshot | null>(null);
  const [dragging, setDragging] = useState(false);
  const toneSliderDrag = useRef<{ pointerId: number; key: GainKey; thumbInset: number; offset: number } | null>(null);
  const lastWheelEdit = useRef<{ key: GainKey; at: number } | null>(null);
  const [savedMeasurements, setMeasurements] = useState<HeadphoneMeasurement[]>([]);
  /** Could not be saved in this browser, so only this tab has them. The next one saved takes them along. */
  const unsavedMeasurements = useRef<HeadphoneMeasurement[]>([]);
  /** Shows what is stored now. Unchanged headphones, also those in `known`, stay the same objects, so nothing is worked out again for them. */
  const loadMeasurements = useCallback((known: HeadphoneMeasurement[] = []) => {
    let stored: HeadphoneMeasurement[] | undefined;
    try { stored = readSavedMeasurements(); } catch { /* Keep what is shown. */ }
    setMeasurements(shown => sameRows(shown, withRows(stored ?? shown, unsavedMeasurements.current), known));
  }, []);
  /** Chosen in another tool and not saved in this browser. They are saved with the first change or EQ made with them here. */
  const [tabHeadphone, setTabHeadphone] = useState<HeadphoneMeasurement | null>(null), [tabTarget, setTabTarget] = useState<Target | null>(null);
  const measurements = useMemo(() => tabHeadphone && !savedMeasurements.some(row => row.id === tabHeadphone.id) ? [...savedMeasurements, tabHeadphone] : savedMeasurements, [savedMeasurements, tabHeadphone]);
  const [targetMeasurementId, setTargetMeasurementId] = useState("");
  const [stockMeasurementId, setStockMeasurementId] = useState("");
  const [pins, setPins] = useState<Record<string,string>>({});
  const pinInput = useCallback((key: string, fingerprint: string) => {
    setPins(current => current[key] === fingerprint ? current : { ...current, [key]: fingerprint });
  }, []);
  const [headphoneType, setHeadphoneType] = useState<"ie" | "oe" | null>(null);
  const [managerOpen, setManagerOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [activeBand, setActiveBand] = useState(3);
  const [selectedGraphBand, setSelectedGraphBand] = useState<GainKey | null>(null);
  const [selectedFocusHz, setSelectedFocusHz] = useState<number | null>(null);
  const [panel, setPanel] = useState<PanelTab>("wheel");
  const view: EditorView = panel === "filters" ? "filters" : "tone";
  const [stage, setStage] = useState<StageTab>("graph");
  const advancedVisible = visible && !quick;
  const [advancedOpened, setAdvancedOpened] = useState(advancedVisible);
  if (advancedVisible && !advancedOpened) setAdvancedOpened(true);
  const addBandButton = useRef<HTMLButtonElement>(null);
  /** The sound being auditioned. "start" mutes only the added tuning, keeping the target fit or saved EQ; a slot plays a saved snapshot without touching the live draft. */
  const [audition, setAudition] = useState<Audition>(LIVE_AUDITION);
  /** Last snapshot action, shown beside the snapshots of the starting sound it happened on. */
  const [snapshotNote, setSnapshotNote] = useState<{ scope: string | null; text: string }>({ scope: null, text: "" });
  /** Snapshot names and actions are revealed on request, and straight after a save so the new snapshot can be named. */
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [namingSlot, setNamingSlot] = useState<SlotId | null>(null);
  const snapshotGroup = useRef<HTMLDivElement>(null);
  const [trackError, setTrackError] = useState("");
  const musicChooser = useRef<HTMLDivElement>(null);
  const [snapshotState, setSnapshotState] = useState<{ scope: string | null; rows: TuningSnapshot[] }>({ scope: null, rows: NO_SNAPSHOTS });
  /** Set while the browser could not keep this tab's snapshots, so the stored ones do not replace them. */
  const snapshotsTabOnly = useRef(false);
  /** Loop passage in seconds on the current track, or null for normal playback. */
  const [loop, setLoop] = useState<LoopPassage | null>(null);
  const loopRef = useRef<LoopPassage | null>(null);
  /** When the loop was last heard playing (performance.now), used to tell a loop reaching the track end from the track simply ending. */
  const loopInside = useRef(false);
  /** Optional A/B loudness matching: attenuation only, estimated from the playing track. */
  const [matchLoudness, setMatchLoudness] = useState(false);
  const [loudnessInfo, setLoudnessInfo] = useState<LoudnessInfo>({ state: "pending", cut: 0 });
  const loudnessEstimate = useRef<LoudnessEstimate | null>(null);
  const setupMissingSeen = useRef<boolean | null>(null);
  const [message, setMessage] = useState("");
  const [storageNotice, setStorageNotice] = useState("");
  const playbackAllowed = useRef(false);
  const sourceGeneration = useRef(0);
  const playbackIntent = useRef(0);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  /** The guide topic to open first. */
  const [guideTopic, setGuideTopic] = useState<GuideTopic | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const finalizeButton = useRef<HTMLButtonElement>(null);
  const resetNoButton = useRef<HTMLButtonElement>(null);
  const [finalizing, setFinalizing] = useState(false);
  const [finalProgress, setFinalProgress] = useState(0);
  const finalizeAbort = useRef<AbortController | null>(null);
  const graph = useRef<AudioGraph | null>(null);
  const [analyser,setAnalyser]=useState<AnalyserNode | null>(null);
  const media = useRef<HTMLAudioElement>(null);
  const pauseMedia = useCallback(() => { const fade = graph.current?.fade; if (fade) void fade.pause(); else media.current?.pause(); }, []);
  const objectUrl = useRef("");
  const { fitter, setFitter, defaultFitter, saveDefault, notice: fitterNotice } = useFitterSettings("tuning");
  const [bypass, setBypass] = useState(false);
  const [matchEnabled, setMatchEnabled] = useState(true);
  const modeMatches = useRef<Record<SoundMode, boolean>>({ stock: false, target: true, saved: true });
  const [soundMode, setSoundMode] = useState<SoundMode>("stock");
  const measurementId = soundMode === "stock" ? stockMeasurementId : targetMeasurementId;
  const setMeasurementId = soundMode === "stock" ? setStockMeasurementId : setTargetMeasurementId;
  const [presets, setPresets] = useState<LibraryEq[]>([]);
  const [presetId, setPresetId] = useState("");
  const openedPresetLink = useRef("");
  const [previewRate, setPreviewRate] = useState(48000);
  const [preparingEq, setPreparingEq] = useState(false);
  const modeDrafts = useRef<Record<SoundMode, Settings>>({ stock: { ...defaults }, target: { ...defaults }, saved: { ...defaults } });
  /** The adjustments made to each saved EQ since the page was loaded, by its ID. */
  const savedDrafts = useRef(new Map<string, Settings>());
  const shell = useRef<HTMLElement>(null);
  const [dockOpen, setDockOpen] = useState(false);
  /** The status line as it stood on leaving Tuning, so the mini-player only reports what happened since. */
  const [awayMessage, setAwayMessage] = useState("");
  /** The headphones and target last matched on Quick AutoEQ. Its result stays up while the editor still holds exactly that. */
  const [quickRun, setQuickRun] = useState<QuickRun | null>(null);
  /** Set by Quick AutoEQ until the editor has taken on its choices and can make the fits. */
  const quickWaiting = useRef(false);
  /** Headphones or a target chosen in another tool, waiting for an answer because taking them would change work in progress. */
  const [setupOffer, setSetupOffer] = useState<SharedSetup | null>(null);
  const [savedName, setSavedName] = useState(""), [savedKey, setSavedKey] = useState(""), [savedEarlier, setSavedEarlier] = useState(false);
  // Quick AutoEQ has no Undo.
  if (quick && message === RESET_EQ_NOTICE) setMessage("");
  const [seenVisible, setSeenVisible] = useState(visible);
  // Leaving Tuning closes its modal dialogs so they cannot hold focus out of sight. Everything else is kept.
  if (seenVisible !== visible) {
    setSeenVisible(visible);
    if (!visible) { setAwayMessage(message); setResetOpen(false); setInstructionsOpen(false); }
  }
  /** Site location last reported by the router, and the ?target= it carried. */
  const [route, setRoute] = useState<{ key: string; target: string | null } | null>(null);
  const [targetsReady, setTargetsReady] = useState(false);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [catalogRequest, setCatalogRequest] = useState(0);
  const approvedTargets = useRef<Target[]>([]);
  const seenRoute = useRef<string | null>(null);
  const pendingTarget = useRef<string | null>(null);
  /** Set when the browser's back or forward button caused the route change being handled. */
  const historyNav = useRef(false);
  const noteRoute = useCallback(() => {
    const key = window.location.pathname + window.location.search;
    const requested = new URLSearchParams(window.location.search).get("target");
    setRoute(current => current?.key === key ? current : { key, target: requested });
  }, []);
  useEffect(() => {
    // Back and forward return to a page already visited, so its ?target= is not a new request. Hash-only moves are not route changes.
    const mark = () => { if (window.location.pathname + window.location.search !== seenRoute.current) historyNav.current = true; };
    window.addEventListener("popstate", mark);
    return () => window.removeEventListener("popstate", mark);
  }, []);
  useEffect(() => {
    if (visible) {
      // The playhead is only tracked to the second while away.
      const audio = media.current;
      if (audio) setPosition(audio.currentTime || 0);
      return;
    }
    // Leaving: commit a value still being typed and close any open slider or keyboard gesture as one undo step.
    const active = document.activeElement;
    if (active instanceof HTMLElement && shell.current?.contains(active)) active.blur();
    const start = gestureRef.current;
    gestureRef.current = null; setDragging(false);
    if (start && !sameEdit(start, editRef.current)) { setPast(rows => [...rows, start]); setFuture([]); }
  }, [visible]);
  useEffect(() => {
    // Give a newly started player the audio output, including comparisons that use Web Audio directly.
    const yieldPlayback = () => {
      playbackAllowed.current = false; playbackIntent.current++;
      pauseMedia();
      setPlaying(false);
    };
    const onMediaPlay = (event: Event) => {
      const other = event.target;
      if (other instanceof HTMLMediaElement && other !== media.current && !other.muted && other.volume > 0) yieldPlayback();
    };
    document.addEventListener("play", onMediaPlay, true);
    const onTuningPlay = (event: Event) => { if ((event as CustomEvent).detail !== "personal") yieldPlayback(); };
    window.addEventListener(TUNING_PLAYBACK_EVENT, onTuningPlay);
    window.addEventListener(EQ_COMPARISON_PLAY_EVENT, yieldPlayback);
    return () => {
      document.removeEventListener("play", onMediaPlay, true);
      window.removeEventListener(TUNING_PLAYBACK_EVENT, onTuningPlay);
      window.removeEventListener(EQ_COMPARISON_PLAY_EVENT, yieldPlayback);
    };
  }, [pauseMedia]);
  useEffect(() => {
    let cancel: (() => void) | undefined;
    const refresh = (event?: Event) => {
      const key = event?.type === "library-eqs-changed" ? LIBRARY_EQ_KEY : (event as StorageEvent | undefined)?.key;
      if (!key || key === LIBRARY_EQ_KEY) { cancel?.(); cancel = loadLibraryEqs(setPresets); }
      if (!key || key === SAVED_MEASUREMENTS_KEY) loadMeasurements();
    }; refresh();
    window.addEventListener("library-eqs-changed", refresh); window.addEventListener("storage", refresh); window.addEventListener("yinyang-data-changed", refresh);
    return () => { cancel?.(); window.removeEventListener("library-eqs-changed", refresh); window.removeEventListener("storage", refresh); window.removeEventListener("yinyang-data-changed", refresh); };
  }, [loadMeasurements]);
  useEffect(() => { const current = graph.current; if (current) current.volumeGain.gain.setTargetAtTime(volume, current.context.currentTime, .01); }, [volume]);
  const showEdit = useCallback((next: EditSnapshot, listenToLive = true) => {
    if (listenToLive) setAudition(LIVE_AUDITION);
    lastWheelEdit.current = null;
    editRef.current = next;
    setSettings(next.settings);
    setSelected(next.selected);
    setExpanded(next.expanded);
  }, []);
  const applyEdit = useCallback((next: EditSnapshot, groupWithLast = false) => {
    const previous = editRef.current;
    // A wheel or slider gesture that changes a removed band brings that band back.
    let removed = next.settings.removed;
    GAIN_CONTROLS.forEach(({ key }, i) => { if (next.settings[key] !== 0) removed &= ~(1 << i); });
    if (removed !== next.settings.removed) next = { ...next, settings: { ...next.settings, removed } };
    if (sameEdit(next, previous)) return;
    if (!gestureRef.current && !groupWithLast) { setPast(rows => [...rows, previous]); setFuture([]); }
    showEdit(next);
  }, [showEdit]);
  const adjustQFromWheel = useCallback((key: GainKey, delta: number) => {
    const current = editRef.current;
    const qKey = `${key}Q` as const;
    const q = boundedQ(Number((current.settings[qKey] * 2 ** (-delta / 500)).toFixed(4)), current.settings[`${key}Type`]);
    if (q === current.settings[qKey]) return;
    const at = performance.now(), last = lastWheelEdit.current;
    applyEdit({ ...current, settings: { ...current.settings, [qKey]: q } }, last?.key === key && at - last.at < 300);
    lastWheelEdit.current = { key, at };
  }, [applyEdit]);

  useEffect(() => {
    try {
      const savedText = readDraft("personal-tuning-v1");

      const saved = JSON.parse(savedText || "{}");
      const restoredSettings: Settings = { ...defaults, ...saved.settings };
      const validated = validSnapshotSettings(restoredSettings);
      restoredSettings.focused = validated?.focused ?? [];
      restoredSettings.removed = validated?.removed ?? 0;
      for (const { key } of GAIN_CONTROLS) {
        const hzKey = `${key}Hz` as const;
        if (!Number.isFinite(restoredSettings[hzKey]) || restoredSettings[hzKey] < 20 || restoredSettings[hzKey] > 20000) restoredSettings[hzKey] = defaults[hzKey];
        const typeKey = `${key}Type` as const, qKey = `${key}Q` as const;
        if (!Object.hasOwn(FILTER_SHAPE, restoredSettings[typeKey])) restoredSettings[typeKey] = defaults[typeKey];
        const q = restoredSettings[qKey];
        restoredSettings[qKey] = boundedQ(Number.isFinite(q) ? q : defaults[qKey], restoredSettings[typeKey]);
      }
      const restored = { settings: restoredSettings, selected: typeof saved.selected === "string" ? saved.selected : "flat", expanded: saved.expanded === true };
      modeDrafts.current.target = restored.settings;
      const local = JSON.parse(readDraft(PERSONAL_MODE_KEY) || "{}");
      modeDrafts.current.stock = validSnapshotSettings(local.stock) ?? { ...defaults };
      modeDrafts.current.saved = validSnapshotSettings(local.saved) ?? { ...defaults };
      const initialMode: SoundMode = local.mode === "stock" || local.mode === "saved" || local.mode === "target" ? local.mode
        : savedText || localStorage.getItem("target-lab-active-measurement") ? "target" : "stock";
      restored.settings = modeDrafts.current[initialMode]; restored.expanded ||= needsWideRange(restored.settings);
      const targetHeadphone = typeof local.targetMeasurementId === "string" ? local.targetMeasurementId : localStorage.getItem("target-lab-active-measurement") || "";
      const stockHeadphone = typeof local.stockMeasurementId === "string" ? local.stockMeasurementId : "";
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Hydrate browser-only tuning, measurements and saved settings after SSR.
      setTargetMeasurementId(targetHeadphone); setStockMeasurementId(stockHeadphone);
      if (local.pins && typeof local.pins === "object" && !Array.isArray(local.pins)) setPins(local.pins);
      const initialHeadphone = readSavedMeasurements().find(row => row.id === (initialMode === "stock" ? stockHeadphone : targetHeadphone));
      if (initialHeadphone) setHeadphoneType(initialHeadphone.type);
      if (typeof local.presetId === "string") setPresetId(local.presetId);
      for (const mode of ["stock", "target", "saved"] as const) if (typeof local.match?.[mode] === "boolean") modeMatches.current[mode] = local.match[mode];
      setMatchEnabled(modeMatches.current[initialMode]); setSoundMode(initialMode);
      const replaced = initialMode === "target" && replacedEdit(restored); if (replaced) setPast([replaced]);
      editRef.current = restored; setSettings(restored.settings); setSelected(restored.selected); setExpanded(restored.expanded);
      restoredSource.current = true;
    } catch {}
    try {
      const savedAxis = JSON.parse(localStorage.getItem("preference-tuning-axis-v1") || "{}");
      const restored = { ...defaultAxis, ...savedAxis } as AxisView;
      if (restored.freqMin >= 20 && restored.freqMax <= MAX_VIEW_HZ && restored.freqMax > restored.freqMin * 1.2 && restored.dbMax > restored.dbMin + 5 && restored.width >= 65 && restored.width <= 100 && restored.height >= 0 && restored.height <= 520) setAxis({ ...restored, alignPrediction: restored.alignPrediction !== false });
    } catch {}
    try {
      const run = JSON.parse(keptInTab(QUICK_SESSION_KEY) ?? "null") as QuickRun | null;
      if (run && typeof run.measurementId === "string" && typeof run.targetId === "string") { setQuickRun(run); quickWaiting.current = true; }
    } catch {}
    setAxisLoaded(true);
    const generationRef = sourceGeneration, intentRef = playbackIntent, audio = media.current;
    return () => { generationRef.current++; intentRef.current++; audio?.pause(); if (graph.current) { graph.current.fade?.dispose(); graph.current.fitAbort?.abort(); graph.current.stopInterruptions?.(); closeWithDynamics(graph.current.context, graph.current.media, graph.current.dynamics); } graph.current = null; if (objectUrl.current) URL.revokeObjectURL(objectUrl.current); };
  }, []);
  useEffect(() => {
    if (!visible) return;
    let latest = 0;
    async function refreshRanking() {
      const request = ++latest;
      try {
        const response = await fetch("/api/research?view=tuning", { cache: "no-store" });
        if (!response.ok) throw Error();
        const ranking = await response.json() as TargetRanking;
        if (!Array.isArray(ranking?.rows)) throw Error();
        if (request === latest) setTargetRanking(ranking);
      } catch {
        // Keep the last successful ranking during a temporary failure.
        if (request === latest) setTargetRanking(current => current.rows.length || current.failed ? current : { ...current, failed: true });
      }
    }
    void refreshRanking();
    const timer = window.setInterval(() => { if (!document.hidden) void refreshRanking(); }, 60_000);
    const onFocus = () => { void refreshRanking(); };
    window.addEventListener("focus", onFocus);
    return () => { latest = -1; window.clearInterval(timer); window.removeEventListener("focus", onFocus); };
  }, [visible]);
  useEffect(() => {
    let active = true;
    async function loadCatalog() {
      try {
        const rows = await loadTuningTargets();
        if (!active) return;
        approvedTargets.current = rows;
        setCatalogFailed(false);
      } catch {
        if (!active) return;
        setCatalogFailed(true);
      }
      let storage: Storage | undefined;
      try { storage = window.localStorage ?? localStorage; } catch { /* Public targets work without browser storage. */ }
      const available = tuningTargetOptions(approvedTargets.current, storage);
      let imports: Target[] = [];
      try { imports = readImportedTargets(); } catch { /* A missing import must be reselected. */ }
      setTargets(current => [...available, ...new Map([...imports, ...current.filter(row => row.id.startsWith("imported:"))].map(row => [row.id, row])).values()]);
      setTargetsReady(true);
    }
    void loadCatalog();
    return () => { active = false; };
  }, [catalogRequest]);
  // An explicit ?target= link loads that target when Tuning is entered or its query changes. A plain return, including back and forward, changes nothing.
  useEffect(() => {
    if (!route) return;
    if (seenRoute.current !== route.key) {
      seenRoute.current = route.key;
      pendingTarget.current = visible && !historyNav.current ? route.target : null;
      historyNav.current = false;
    }
    const id = pendingTarget.current;
    if (!id || !visible || !targetsReady) return;
    const requested = targets.find(row => row.id === id);
    if (!requested && catalogFailed) return;
    pendingTarget.current = null;
    if (!requested) {
      setMessage("The requested curve is unavailable. Your existing tuning is unchanged; choose a target or import its curve.");
      return;
    }
    if (soundMode !== "target") {
      // Same hand-over as the Target / Saved EQ switch: keep the saved-EQ draft and start the target's history afresh.
      modeDrafts.current[soundMode] = { ...settings };
      // eslint-disable-next-line react-hooks/set-state-in-effect -- An explicit router deep link changes the sound mode.
      setSoundMode("target"); setMatchEnabled(modeMatches.current.target); setSelectedGraphBand(null); setSelectedFocusHz(null);
      showEdit(withDraft(editRef.current, modeDrafts.current.target)); setPast([]); setFuture([]);
    }
    if (requested.points.length) pinInput(`target:${requested.id}`,inputFingerprint(requested.points));
    applyEdit({ selected: requested.id, settings: { ...defaults }, expanded: false });
    setMessage(`Loaded ${requested.name} for fine-tuning with neutral adjustments. Undo restores your previous tuning.`);
  }, [route, visible, targetsReady, targets, catalogFailed, soundMode, settings, showEdit, applyEdit, pinInput]);
  // A failed external storage write needs immediate visible feedback; editing remains available.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (!axisLoaded || soundMode !== "target") return; if (!sameSettings(settings, defaults)) keepInTab(REPLACED_SESSION_KEY, "null"); try { keepDraft("personal-tuning-v1", JSON.stringify({ settings, selected, expanded })); } catch { setStorageNotice("Browser storage is unavailable. Tuning still works in this tab; changes will not be saved when you leave."); } }, [settings, selected, expanded, axisLoaded, soundMode]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Report an external storage failure.
  useEffect(() => { if (axisLoaded) try { localStorage.setItem("preference-tuning-axis-v1", JSON.stringify(axis)); } catch { setStorageNotice("Browser storage is unavailable. Tuning still works in this tab; changes will not be saved when you leave."); } }, [axis, axisLoaded]);
  useEffect(() => {
    if (!axisLoaded || !restoredSource.current) return;
    modeDrafts.current[soundMode] = settings; modeMatches.current[soundMode] = matchEnabled;
    try { keepDraft(PERSONAL_MODE_KEY, JSON.stringify({ mode: soundMode, presetId, match: modeMatches.current, pins, targetMeasurementId, stockMeasurementId, stock: modeDrafts.current.stock, saved: modeDrafts.current.saved })); }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Surface the failure of the browser storage write.
    catch { setStorageNotice("Browser storage is unavailable. This tuning can only be kept in the open tab."); }
  }, [axisLoaded, soundMode, settings, presetId, matchEnabled, pins, targetMeasurementId, stockMeasurementId]);
  const resolvedTarget = targets.find(t => t.id === selected);
  const selectedTarget = useMemo(() => soundMode === "stock" ? stockTarget : resolvedTarget ?? { id: selected, name: "Unavailable target", creator: "", points: [] }, [soundMode, resolvedTarget, selected]);
  const sourceCurves = useAutoEqSourceCurves(soundMode === "target" ? [selectedTarget.id] : []);
  const target = useMemo(() => sourceCurves.resolve(selectedTarget), [selectedTarget, sourceCurves]);
  const localAutoEq = isSourceAutoEqTarget(target.id);
  const targetSignature = useMemo(() => sourceCurves.ready && resolvedTarget && target.points.length > 1 ? inputFingerprint(target.points) : "", [target, resolvedTarget, sourceCurves.ready]);
  const targetPinKey = `target:${selected}`;
  const changedTarget = !!targetSignature && !!pins[targetPinKey] && pins[targetPinKey] !== targetSignature;
  const missingTarget = soundMode === "target" && (!resolvedTarget || changedTarget);
  const normalized = useMemo(() => missingTarget ? [] : [...target.points].sort((a, b) => a[0] - b[0]), [target, missingTarget]);

  const targetOptions = useMemo(() => {
    const ranks = new Map(targetRanking.rows.map(row => [row.id, row.rank]));
    return targets.map(({ id, name, creator, privateCopy, submittedBy }) => ({ id, name, submittedBy, creator: creator ?? "", rank: ranks.get(id), privateCopy: privateCopy || isLocalAutoEqTarget(id) }));
  }, [targets, targetRanking]);
  const selectedTargetOption = targetOptions.find(row => row.id === selectedTarget.id) ?? selectedTarget;
  const filters = useMemo(() => filtersFor(settings), [settings]);
  const candidateEq = presets.find(eq => eq.id === presetId);
  const savedSignature = useMemo(() => candidateEq ? savedEqFingerprint(candidateEq) : "", [candidateEq]);
  const savedPinKey = `saved:${presetId}`;
  const changedSaved = !!savedSignature && !!pins[savedPinKey] && savedSignature !== pins[savedPinKey];
  const savedEq = changedSaved ? undefined : candidateEq;

  const candidateMeasurement = measurements.find(row => row.id === (soundMode === "saved" ? savedEq?.measurementId : measurementId));
  const measurementSignature = useMemo(() => candidateMeasurement ? measurementFingerprint(candidateMeasurement) : "", [candidateMeasurement]);
  const measurementPinKey = `${soundMode}-measurement:${measurementId}`;
  const changedMeasurement = soundMode !== "saved" && !!measurementId && (!candidateMeasurement || !!pins[measurementPinKey] && pins[measurementPinKey] !== measurementSignature);
  const measurement = changedMeasurement ? undefined : candidateMeasurement;
  const unavailableReason = missingTarget ? "Choose an available target or restore the original curve."
    : changedMeasurement ? "Restore or reselect the measurement for this draft."
    : soundMode === "saved" && !savedEq ? "Choose an available saved EQ."
    : soundMode === "target" && !measurement?.points.length ? "Choose a headphone measurement to fit this target, or switch to Stock headphones."
    : soundMode === "target" && normalized.length < 2 ? "Load the selected target curve to prepare its fit." : "";
  const unavailableSound = !!unavailableReason;
  const quickActive = !!quickRun && soundMode === "target" && quickRun.measurementId === measurementId && quickRun.targetId === selected && sameSettings(settings, defaults);
  const targetHeadphones = useMemo(() => measurements.find(row => row.id === targetMeasurementId) ?? null, [measurements, targetMeasurementId]);

  useEffect(() => {
    if (!axisLoaded) return;
    const bindings: [string,string][] = soundMode === "saved" ? [[savedPinKey,savedSignature]] : [[measurementPinKey,measurementSignature]];
    if (soundMode === "target") bindings.push([targetPinKey,targetSignature]);
    const missing = bindings.filter(([key,signature]) => signature && !pins[key]);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Bind a legacy draft once its external catalog or local measurement has loaded.
    if (missing.length) setPins(current => ({ ...Object.fromEntries(missing), ...current }));
  }, [axisLoaded, soundMode, pins, targetPinKey, targetSignature, savedPinKey, savedSignature, measurementPinKey, measurementSignature]);
  useEffect(() => {
    if (unavailableSound || !sourceCurves.ready) { playbackAllowed.current = false; playbackIntent.current++; media.current?.pause(); }
  }, [unavailableSound, sourceCurves.ready]);
  const activeMatch = useMemo(() => soundMode === "saved" ? savedEq?.channelMatch : measurementChannelMatch(measurement), [soundMode, savedEq, measurement]);
  /** What every download from this page says about itself. */
  const exportAbout: ExportAbout = soundMode === "saved" ? { headphones: savedEq?.headphone, target: savedEq?.target, tool: "Advanced Tuning" }
    : { headphones: measurement?.device || measurement?.name, measuredBy: measuredBy(measurement), target: soundMode === "target" ? target : undefined, tool: "Advanced Tuning" };
  const matchHeadphone = soundMode === "saved" ? savedEq?.headphone || savedEq?.name : measurement?.device || measurement?.name;
  const tweaksChanged = filters.some(filter => Math.abs(filter.gain) > .0001);
  const eqAvailable = !unavailableSound && sourceCurves.ready;
  const eqOn = !bypass && eqAvailable;
  const playbackMatch = matchEnabled && (!quick || eqOn) ? activeMatch : undefined;
  // Snapshots belong to one starting sound: the target (by id and curve content) with its headphone measurement, or one saved EQ.
  const targetPrint = useMemo(() => curveFingerprint(normalized), [normalized]);
  const snapshotScope = soundMode === "saved" ? savedEq ? `eq:${savedEq.id}` : null : soundMode === "stock" ? `stock:${measurement?.id ?? "none"}` : missingTarget ? null : `target:${target.id}:${targetPrint}:${measurement?.id ?? "none"}`;
  const snapshots = snapshotState.scope === snapshotScope && snapshotScope ? snapshotState.rows : NO_SNAPSHOTS;
  useEffect(() => {
    const refresh = (event?: Event) => {
      const key = (event as StorageEvent | undefined)?.key;
      if (!snapshotsTabOnly.current && (!key || key === SNAPSHOT_STORE)) setSnapshotState({ scope: snapshotScope, rows: snapshotScope ? readSnapshots(snapshotScope) : NO_SNAPSHOTS });
    };
    snapshotsTabOnly.current = false; refresh();
    window.addEventListener("storage", refresh); window.addEventListener("yinyang-data-changed", refresh);
    return () => { window.removeEventListener("storage", refresh); window.removeEventListener("yinyang-data-changed", refresh); };
  }, [snapshotScope]);
  const canCompare = eqOn && (tweaksChanged || snapshots.length > 0);
  const auditionSlot = eqOn && audition.key !== "live" && audition.key !== "start" && audition.scope === snapshotScope ? snapshots.find(row => row.slot === audition.key) : undefined;
  const comparing = audition.key === "start" && canCompare;
  /** What is audible right now. Editing is paused only while a snapshot plays. */
  const heardKey: Audition["key"] = comparing ? "start" : auditionSlot ? auditionSlot.slot : "live";
  const toneOn = eqOn && !comparing;
  const heardFilters = useMemo(() => auditionSlot ? filtersFor(auditionSlot.settings) : filters, [auditionSlot, filters]);
  /** Every sound offered for comparison, for loudness matching. With EQ off they are all the original sound. */
  const loudnessOptions = useMemo(() => [
    { key: "start", filters: [] as PresetFilter[] },
    { key: "live", filters: eqOn ? filters : [] },
    ...snapshots.map(row => ({ key: row.slot as string, filters: eqOn ? filtersFor(row.settings) : [] })),
  ], [eqOn, filters, snapshots]);
  const [fit, setFit] = useState<AutoEqFit | null>(null);
  const [fitFailed, setFitFailed] = useState(false);
  const baseEq = soundMode === "saved" ? savedEq : soundMode === "target" ? fit : null;
  const basePreamp = useMemo(() => stagePreamp(baseEq?.filters ?? [], baseEq?.preamp ?? 0), [baseEq]);
  // Changed dynamics move the song's peaks, so then the level that fits any song is used.
  const heardSong = Math.abs(dynamicRange) < .0001 ? songPeaks : undefined;
  const applyOutput = useCallback((current: AudioGraph, base: Pick<LibraryEq, "filters" | "preamp"> | null) => {
    // A song measured while it plays gets louder gently. Everything else changes at once, so a comparison stays exact.
    const rise = current.song !== heardSong && media.current?.paused === false ? .4 : undefined;
    current.song = heardSong;
    setOutput(current, heardGainDb(heardSong, base, current.toneFilters, current.context.sampleRate), rise);
  }, [heardSong]);
  const responseRaw = useMemo(() => measurementResponsePoints(measurement), [measurement]);
  // What the wheel starts from: the target being tuned, or the chosen headphones with their saved EQ. Without either there is nothing to measure a target against.
  const showWheel = advancedVisible && panel === "wheel";
  const wheelStart = useMemo<readonly Point[]>(() => {
    if (!showWheel) return [];
    if (soundMode === "target") return normalized;
    const base = (soundMode === "saved" ? savedEq?.filters ?? [] : []).map(filter => ({ ...filter, type: filter.type ?? "PK" as const }));
    if (responseRaw?.length) return base.length ? responseRaw.map(([hz, level]) => [hz, level + responseAt(hz, base, 48000)] as Point) : responseRaw;
    return soundMode === "saved" ? savedEq?.target?.points ?? [] : [];
  }, [showWheel, soundMode, normalized, savedEq, responseRaw]);
  const toneShapes = useMemo(() => {
    const shape = (type: FilterType, hz: number, q: number): PresetFilter => ({ type, hz, gain: 0, q });
    return { bass: shape(settings.bassType, settings.bassHz, settings.bassQ), ear: shape(settings.earType, settings.earHz, settings.earQ), treble: shape(settings.trebleType, settings.trebleHz, settings.trebleQ) };
  }, [settings.bassType, settings.bassHz, settings.bassQ, settings.earType, settings.earHz, settings.earQ, settings.trebleType, settings.trebleHz, settings.trebleQ]);
  const wheelMarks = toneLandmarks(measurement?.type === "oe" || measurement?.type === "ie" ? measurement.type : headphoneType ?? "ie");
  const wheelStartMark = soundMode === "target" ? wheelMarks.find(mark => TONE_LANDMARKS[mark].id === target.id) : undefined;
  const wheelType = wheelMarks.join();
  const wheelPins = useMemo(() => !showWheel ? [] : wheelType.split(",").flatMap(key => {
    const mark = key as keyof typeof TONE_LANDMARKS, { id, label } = TONE_LANDMARKS[mark], row = targets.find(item => item.id === id);
    const pin = row && (soundMode !== "target" || id !== target.id) ? tonePin({ id: mark, name: label, points: [...row.points].sort((a, b) => a[0] - b[0]) }, wheelStart, toneShapes) : null;
    return pin ? [pin] : [];
  }), [showWheel, wheelType, targets, wheelStart, toneShapes, soundMode, target.id]);
  /** Only a target is fitted to an app or device, so the other starting sounds have no Export side. */
  const shown: StageTab = stage;
  const setAlignPrediction = (alignPrediction: boolean) => setAxis(current => ({ ...current, alignPrediction }));
  // The predicted response follows the filters that are actually audible; the editable curve stays on the live draft.
  const showGraph = advancedVisible;
  const responsePlot = useMemo(() => {
    if (!showGraph) return null;
    const added = audibleToneFilters(heardFilters, toneOn, previewRate);
    return tuningResponsePlot(
      responseRaw, soundMode === "target" ? normalized : savedEq?.target?.points,
      soundMode === "saved" ? savedEq?.filters ?? [] : soundMode === "stock" ? [] : fit?.filters ?? [], added, previewRate,
      soundMode === "saved" ? "1khz" : "shootout", eqOn, CURVE_VIEW.anchor, {
        referenceRaw: measurement?.points,
        channelMatch: playbackMatch,
        alignPrediction: axis.alignPrediction,
        draft: dragging,
        preampDb: basePreamp + 20 * Math.log10(previewGain(added, previewRate)),
      });
  }, [showGraph, responseRaw, measurement, normalized, savedEq, fit, heardFilters, previewRate, soundMode, eqOn, toneOn, playbackMatch, axis.alignPrediction, basePreamp, dragging]);
  const responseReady = !preparingEq && (soundMode === "stock" || (soundMode === "saved" ? !!savedEq : !!fit));
  const responseOverlays = useMemo<CurveOverlay[]>(() => responsePlot ? [
    { key: "raw", label: "Raw measurement", points: responsePlot.raw, color: `var(--yy-mono-line, ${graphColor("#d6e0e7", "#7c8994")})` },
    { key: "after", label: "Predicted EQ", points: responseReady ? responsePlot.after : undefined, color: inkInMono(graphColor("#a4ffe4", "#086751")) },
    ...(soundMode === "saved" ? [{ key: "target" as const, label: "Saved target", points: responsePlot.target, color: inkInMono(graphColor("#aeb7be", "#68727a")), dash: "1 5" }] : []),
  ] : [], [responsePlot, responseReady, soundMode]);
  const preferenceCurve = useMemo<Point[]>(() => {
    const frequencies = [...new Set([
      ...Array.from({ length: 241 }, (_, i) => 20 * 1000 ** (i / 240)),
      ...settings.focused.flatMap(filter => [filter.hz, ...peakingHalfGainEdges(filter.hz, filter.q)]),
    ])].filter(hz => hz >= 20 && hz <= 20000).sort((a, b) => a - b);
    return frequencies.map(hz => [hz, at(normalized, hz) - at(normalized, 1000) + filters.reduce((sum, filter) => sum + presetFilterResponse(hz, filter, 48000), 0)]);
  }, [normalized, filters, settings.focused]);
  const priorFinalizeKey = useMemo(() => JSON.stringify({ selected, settings, measurementId, raw: measurement?.points, target: normalized }), [selected, settings, measurementId, measurement?.points, normalized]);
  const { sampleRate, changeSampleRate } = useEqSampleRate();
  const fitSetupKey = JSON.stringify([priorFinalizeKey, measurement?.type]);
  const [finalizeKey, olderFinalizeKey] = sampleRateResultKeys(fitSetupKey, priorFinalizeKey, sampleRate);
  useEffect(() => () => { finalizeAbort.current?.abort(STOPPED_NOTICE); }, [finalizeKey]);
  const { limits: deviceLimits, changeLimits } = useEqDeviceLimits();
  const [matchPriority, setMatchPriority] = useState<ChannelMatchPriority>("recommended");
  const { result: previousResults, current: finalized, heading: resultsHeading, save: saveResults } = useGeneratedEqResults("tuning", finalizeKey, olderFinalizeKey);
  /** The set on screen while Quick AutoEQ fits the same headphones and target again for another sample rate. */
  const [refit, setRefit] = useState<{ key: string; variants: FinalizedVariant[] } | null>(null);
  /** The suggested EQ, then also its louder version, which Quick AutoEQ shows while the others are made. */
  const [earlyFits, setEarlyFits] = useState<{ key: string; variants: FinalizedVariant[] } | null>(null);
  // An EQ picked from the set before comes back only once it is made again.
  const early = !finalized && earlyFits?.key === finalizeKey && (!quickRun?.pick || earlyFits.variants.some(fit => candidateKey(fit) === quickRun.pick)) ? earlyFits.variants : undefined;
  const refitting = !finalized && !early && refit?.key === fitSetupKey;
  const quickVariants = finalized?.variants ?? early ?? (refitting ? refit.variants : undefined);
  /** Tuning, the finished EQ and its downloads need no agreement. Viewing the EQ saves nothing. */
  async function finalizeCurve() { if (!sourceCurves.ready || missingTarget) return; await runFinalize(); }
  async function runFinalize() {
    if (!measurement?.points?.length || finalizing) return;
    finalizeAbort.current?.abort(); const request = new AbortController(); finalizeAbort.current = request;
    setFinalizing(true); setFinalProgress(0); setEarlyFits(null); setMessage(current => current === STOPPED_NOTICE ? "" : current);
    const curve = preferenceCurve;
    const variants: FinalizedVariant[] = [];
    let shown = false;
    const early = {
      bands: FIT_BANDS.findLast(bands => bands <= deviceLimits.mainBands) ?? JOINT_FITTER.bands,
      show: (fits: FinalizedVariant[]) => { if (!request.signal.aborted) { shown = true; setEarlyFits({ key: finalizeKey, variants: fits }); } },
    };
    try {
      variants.push(...await generateEqCandidates(measurement.points,curve,request.signal,setFinalProgress,measurement.type,sampleRate,early));
      // Quick AutoEQ already plays the early one, and moves on by itself if another is closer.
      if (!request.signal.aborted) { saveResults(variants); setEarlyFits(null); if (quick && !shown) playBestFit(variants); }
    } catch (error) { if (!request.signal.aborted) setMessage(error instanceof Error ? error.message : "Could not generate EQ filters."); }
    finally { if (finalizeAbort.current === request) { setFinalizing(false); setRefit(null); if (request.signal.aborted) setEarlyFits(null); if (request.signal.reason === STOPPED_NOTICE) setMessage(STOPPED_NOTICE); } }
  }
  function playBestFit(variants: FinalizedVariant[]) {
    const best = variants.find(variant => candidateKey(variant) === quickRun?.pick) ?? rankQuickFits(variants, measurement!.points, preferenceCurve, deviceLimits.mainBands).best;
    if (best) setFitter({ method: best.method, bands: best.bands });
  }
  // A set this browser kept from before Louder is fitted again, so Generate always offers it.
  const startQuickFits = useEffectEvent(() => { if (finalized?.variants.some(isLouderFit)) playBestFit(finalized.variants); else void finalizeCurve(); });
  useEffect(() => { if (axisLoaded) keepInTab(QUICK_SESSION_KEY, JSON.stringify(quickRun)); }, [axisLoaded, quickRun]);
  const ownTarget = selected.startsWith("imported:") ? targets.find(row => row.id === selected) : undefined;
  const quickOwnTarget = useMemo(() => ownTarget && { ...ownTarget, privateCopy: true }, [ownTarget]);
  const quickReady = quickActive && sourceCurves.ready && !missingTarget && !!measurement?.points?.length;
  useEffect(() => { if (quickReady && quickWaiting.current) { quickWaiting.current = false; startQuickFits(); } }, [quickReady, quickRun]);
  // Results replace the form inside the same scroll area. Start at the EQ and its downloads.
  const quickResult = quick && quickActive && !!quickVariants && !!measurement;
  function changeQuickRate(rate: EqSampleRate) {
    if (quickVariants) setRefit({ key: fitSetupKey, variants: quickVariants });
    // A rate change replaces a fit still in progress.
    finalizeAbort.current?.abort(); finalizeAbort.current = null; setFinalizing(false); setEarlyFits(null);
    changeSampleRate(rate); setMessage(""); quickWaiting.current = true; setQuickRun(run => run && { ...run });
  }
  useEffect(() => {
    if (!quickResult) return;
    const body = document.querySelector<HTMLElement>("#tuning-page .qa-body");
    const result = body?.querySelector<HTMLElement>(".qa-result");
    if (body && result && body.scrollHeight > body.clientHeight) {
      body.scrollTop += result.getBoundingClientRect().top - body.getBoundingClientRect().top;
    }
  }, [quickResult]);
  const variantKey = (variant: FinalizedVariant) => JSON.stringify([finalizeKey, candidateKey(variant), !!variant.reducedBoost, matchEnabled]);
  const savedEqSharing = useSavedEqSharing();
  /** Private, imported and unreviewed targets are never sent for research. */
  const isPublic = (id: string) => !isSourceAutoEqTarget(id) && (id === "flat" || approvedTargets.current.some(row => row.id === id));
  /** The research copy of an EQ just saved, or null when it must stay here: only EQs for a public target, or for the headphones as they are, are ever copied. */
  function savedEqRecord(eq: Pick<LibraryEq, "filters" | "preamp" | "sampleRate">, fit?: FinalizedVariant): SavedEqRecord | null {
    const base = soundMode === "saved" ? savedEq?.target : soundMode === "target" ? { id: target.id, points: preferenceCurve } : undefined;
    if (soundMode !== "stock" && (!base?.id || !isPublic(base.id))) return null;
    const filters = eq.filters.map(f => ({ type: f.type ?? "PK", hz: f.hz, gain: f.gain, q: f.q }));
    // Only a catalog import names its source, as in Guided tuning.
    const catalog = soundMode !== "saved" && measurement?.origin === "imported" && /^Imported from ./.test(measurement.notes ?? "");
    return { from: quick ? "quick" : "advanced", start: base?.id ? { mode: "target", targetId: base.id } : { mode: "stock" },
      headphone: catalog ? measurement.device || measurement.name : null, fitter: fit ? { method: fit.method, bands: fit.bands, engineVersion: fit.engineVersion ?? "" } : null,
      filters, preamp: eq.preamp, sampleRate: eq.sampleRate ?? null, settings: { ...settings },
      curve: base ? base.points : frequencyGrid(61).map(hz => [+hz.toFixed(1), +responseAt(hz, filters, eq.sampleRate ?? 48000).toFixed(2)]) };
  }
  /** The EQ in `rows` that already is this fit, for these headphones and with this Channel Match. */
  const savedVariant = (rows: LibraryEq[], { filters, preamp, sampleRate }: FinalizedVariant) => savedCopy(rows, { filters, preamp, sampleRate, measurementId: measurement?.id, channelMatch: matchEnabled ? activeMatch : undefined });
  function noteSaved(name: string, key: string, earlier = false) { setSavedName(name); setSavedKey(key); setSavedEarlier(earlier); setMessage(""); }
  /** Saves one generated fit, with its left and right match, to My Collection, unless it is there already. Sync carries the collection when it is on. */
  function saveVariant(variant: FinalizedVariant, recorded = false) {
    const headphone = measurement?.device || measurement?.name;
    const name = `${headphone} · ${target.name} · AutoEQ${tweaksChanged ? " with adjustments" : ""}`;
    try {
      const copy = savedVariant(readLibraryEqs(), variant);
      keepTabSetup();
      if (copy) { noteSaved(copy.name, variantKey(variant), true); return true; }
      saveLibraryEq({ id: crypto.randomUUID(), name, fitter: { method: variant.method, bands: variant.bands }, source: `Tuning · ${variant.bands} bands · ${variant.method}${variant.reducedBoost ? " · reduced boost" : ""}`,
        engine: variant.engine, engineVersion: variant.engineVersion, sampleRate: variant.sampleRate, filters: variant.filters, preamp: variant.preamp, measurementId: measurement?.id, headphone,
        channelMatch: matchEnabled ? activeMatch : undefined, target: localAutoEq ? undefined : { id: target.id, name: target.name, points: preferenceCurve } }, { refuseIfFull: true });
      noteSaved(name, variantKey(variant));
      if (!recorded) void savedEqSharing.share(savedEqRecord(variant, variant));
      return true;
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save this EQ."); return false; }
  }
  function downloadTargetCurve(kind: "original-target" | "preference-target", format: "csv" | "txt") {
    const points = kind === "preference-target" ? preferenceCurve : normalized;
    // The flat reference has two endpoints. Export equivalent samples accepted by the importer.
    const rows = kind === "original-target" && target.id === "flat"
      ? [20, 40, 80, 160, 320, 640, 1000, 2000, 4000, 8000, 16000, 20000].map(hz => [hz, 0])
      : points;
    const separator = format === "csv" ? "," : "\t";
    const contents = [
      `frequency_hz${separator}level_db`,
      ...rows.map(([hz, db]) => `${hz.toFixed(2)}${separator}${db.toFixed(3)}`),
    ].join("\n") + "\n";
    return downloadText(`${kind}.${format}`, contents, format === "csv" ? "text/csv" : "text/plain", undefined, curveCopy(kind, format, contents));
  }
  /** The listener's own copy of a target curve. A CSV holds numbers only, so its details are in the name. */
  function curveCopy(kind: "original-target" | "preference-target", format: "csv" | "txt", text: string) {
    const label = { target: exportAbout.target, tool: exportAbout.tool, part: "curve" as const, kind: kind === "original-target" ? "Target-Curve" : "Preference-Target-Curve",
      notes: kind === "original-target" ? [] : ["Preference curve: the target above with my adjustments."] };
    return { filename: exportName(label, format), text: format === "csv" ? text : noteCurveText(text, label) };
  }
  async function downloadText(filename: string, contents: string, type = "text/plain", variant?: FinalizedVariant, saveAs?: { filename: string; text: string }) { if (!sourceCurves.ready || missingTarget) return; await runDownload(filename, contents, type, variant, saveAs); }
  /** `filename` and `contents` are what research records. `saveAs` is the listener's copy, with its own name and notes. */
  async function runDownload(filename: string, contents: string, type = "text/plain", variant?: FinalizedVariant, saveAs = { filename, text: contents }) {
    const exportKind = variant ? "eq" : filename.startsWith("original-target.") ? "original-target" : "preference-target";
    const format = filename.endsWith("-equalizerapo.txt") ? "equalizerapo" : filename.endsWith("-easyeffects.txt") ? "easyeffects" : filename.endsWith("-qudelix5k.txt") ? "qudelix5k" : filename.endsWith(".csv") ? "csv" : "txt";
    try {
      const url = URL.createObjectURL(new Blob([saveAs.text], { type }));
      const link = document.createElement("a"); link.href = url; link.download = saveAs.filename; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setMessage("This file could not be created. Please try again."); return; }
    // The listener has the file. From here on only its research copy can fail.
    try {
      // Recorded for research only when the listener has already agreed; otherwise the file just downloads.
      const record = isPublic(target.id) && await sharingAgreed();
      const adminTestOnly=record && await recordAdminTestIfNeeded("export",{targetName:target.name,exportKind,format,filename,contents,settings,curve:exportKind==="original-target"?normalized:preferenceCurve,variant});
      if(!adminTestOnly && record){
      const response = await fetch("/api/preference-exports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        targetId: target.id, targetName: target.name, targetCreator: target.creator, measurementName: variant ? measurement?.name : null,
        exportKind, format, filename, contents, settings: variant ? { ...settings, sampleRate: fitSampleRate(variant) } : settings, curve: exportKind === "original-target" ? normalized : preferenceCurve, variant,
      }) });
      if (!response.ok) throw new Error(`Status ${response.status}`);
      }
      setMessage(!record?"Downloaded on this device.":adminTestOnly?"Admin test download · saved locally; no official contribution was recorded.":"");
    } catch { setMessage("Downloaded. The research copy was not saved."); }
  }
  /** Loudness trim (≤ 1) for one sound from the captured spectrum, or null while no reliable estimate exists. */
  const targetTrim = useCallback((rate: number, key: string) => {
    const estimate = loudnessEstimate.current;
    if (!matchLoudness || !estimate || estimate.rate !== rate || estimate.frames < LOUDNESS_MIN_FRAMES) return null;
    const trims = matchTrims(loudnessOptions.map(option => {
      const audible = audibleToneFilters(option.filters, true, rate);
      return optionLevel(estimate.bands, estimate.mean, audible, 10 ** (heardGainDb(heardSong, eqOn ? baseEq ?? null : null, audible, rate) / 20), rate);
    }));
    const index = loudnessOptions.findIndex(option => option.key === key);
    return trims && index >= 0 ? trims[index] : null;
  }, [matchLoudness, loudnessOptions, heardSong, baseEq, eqOn]);
  /**
   * Sets the separate loudness-match gain. It only ever attenuates, and sits after the EQ output and before the volume control,
   * so headroom, play volume, the graph and exports are untouched. Switching sounds applies the trim at once; estimate updates glide.
   */
  const applyTrim = useCallback((current: AudioGraph, key: string, direct: boolean) => {
    const target = targetTrim(current.context.sampleRate, key);
    const next = Math.min(1, direct ? target ?? 1 : slewTrim(current.levelValue, target ?? 1));
    if (Math.abs(next - current.levelValue) > 1e-4) { safeGain(current.level, next, current.context.currentTime); current.levelValue = next; }
    return target;
  }, [targetTrim]);
  useEffect(() => {
    const current = graph.current;
    if (!current) return;
    const { context } = current;
    const next = audibleToneFilters(heardFilters, toneOn, context.sampleRate);
    const key = JSON.stringify(next);
    const apply = () => {
      if (graph.current !== current) return;
      if (key !== current.toneKey) {
        current.tone = replaceEqStage(context, current.toneInput, current.toneOutput, next, current.tone);
        current.toneFilters = next;
        current.toneKey = key;
        current.toneChangedAt = performance.now();
      }
      if (current.fitReady) applyOutput(current, eqOn ? baseEq ?? null : null);
      else setOutput(current, -Infinity);
      applyTrim(current, heardKey, !matchLoudness || current.levelKey !== heardKey || media.current?.paused !== false);
      current.levelKey = heardKey;
    };
    // Keep rapid drags from stacking several 30 ms crossfades.
    const wait = 40 - (performance.now() - current.toneChangedAt);
    if (eqOn && key !== current.toneKey && wait > 0) {
      const timer = setTimeout(apply, wait);
      return () => clearTimeout(timer);
    }
    apply();
  }, [heardFilters, heardKey, eqOn, toneOn, baseEq, matchLoudness, applyTrim, applyOutput]);
  // A loudness estimate describes one track, one starting sound and one passage. Drop it when any of those change, and never reuse it.
  useEffect(() => {
    loudnessEstimate.current = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- The estimate was discarded with its source.
    setLoudnessInfo(info => info.state === "pending" && info.cut === 0 ? info : { state: "pending", cut: 0 });
    const current = graph.current;
    // Nothing is audible while paused, so the trim can return to unity at once; during playback the sampler glides it back.
    if (current && media.current?.paused !== false && current.levelValue !== 1) { safeGain(current.level, 1, current.context.currentTime); current.levelValue = 1; }
  }, [audioUrl, soundMode, savedEq?.id, measurement?.id, normalized, fit, eqOn, loop, matchLoudness]);
  // While music plays with Match loudness on, sample the pre-tone spectrum four times a second and settle the trim.
  useEffect(() => {
    const current = graph.current;
    if (!matchLoudness || !playing || !current) return;
    const taps = current.taps;
    if (!taps?.length) { setLoudnessInfo(info => info.state === "unavailable" ? info : { state: "unavailable", cut: 0 }); return; }
    const rate = current.context.sampleRate;
    const frames = taps.map(tap => new Float32Array(tap.frequencyBinCount));
    const timer = window.setInterval(() => {
      if (graph.current !== current) return;
      let estimate = loudnessEstimate.current;
      if (!estimate || estimate.rate !== rate) {
        const bands = loudnessBands(rate, taps[0].fftSize);
        estimate = loudnessEstimate.current = { rate, bands, mean: new Float64Array(bands.hz.length), frame: new Float64Array(bands.hz.length), frames: 0, quiet: 0 };
      }
      const audio = media.current;
      if (audio && !audio.paused && !audio.seeking) {
        taps.forEach((tap, index) => tap.getFloatFrequencyData(frames[index]));
        // Silence, fades and unreadable audio are left out, so they cannot drag the estimate around.
        if (poolBandPowers(estimate.bands, frames, estimate.frame) >= SILENCE_POWER) { accumulateBandPowers(estimate.mean, estimate.frame, estimate.frames); estimate.frames++; estimate.quiet = 0; }
        else estimate.quiet++;
      }
      const target = applyTrim(current, heardKey, false);
      const state: LoudnessInfo["state"] = target !== null ? "ready" : estimate.quiet >= 32 ? "unavailable" : "pending";
      const cut = target !== null ? trimDb(current.levelValue) : 0;
      setLoudnessInfo(info => info.state === state && info.cut === cut ? info : { state, cut });
    }, 250);
    return () => window.clearInterval(timer);
  }, [matchLoudness, playing, analyser, heardKey, applyTrim]);
  const ensureGraph = useCallback(() => {
    if (graph.current) return graph.current;
    let context = new AudioContext();
    if (context.sampleRate < 44_100 || context.sampleRate > 192_000) {
      void context.close();
      context = new AudioContext({ sampleRate: 48000 });
    }
    setPreviewRate(context.sampleRate);
    const input = context.createGain();
    const toneInput = context.createGain(), toneOutput = context.createGain();
    const activeFilters = audibleToneFilters(heardFilters, toneOn, context.sampleRate);
    const output = context.createGain();
    output.gain.value = 0;
    const fitStage = replaceEqStage(context, input, toneInput, []);
    const tone = replaceEqStage(context, toneInput, toneOutput, activeFilters);
    const balance = replaceEqStage(context, toneOutput, output, [], undefined, playbackMatch);
    const spectrum = context.createAnalyser(); spectrum.fftSize = 8192; spectrum.smoothingTimeConstant = .78;
    const volumeGain = context.createGain(); volumeGain.gain.value = volume;
    // Loudness matching has its own gain after the EQ output and live spectrum, before volume. It stays at 1 unless matching turns a sound down.
    const level = context.createGain();
    // A narrow boost on a note of the song can pass the peak the song was expected to reach. The guard acts after the volume,
    // so it touches only what would clip, and the gain behind it takes back the level the guard adds.
    const guard = ceilingGuard(context), guardLevel = context.createGain(); guardLevel.gain.value = 10 ** (-guard.addsDb / 20);
    output.connect(spectrum); spectrum.connect(level); level.connect(volumeGain); volumeGain.connect(guard.node).connect(guardLevel).connect(context.destination);
    let taps: AnalyserNode[] | undefined;
    try {
      // One analyser per stereo channel on the starting sound, ending in a silent sink so every browser keeps them running.
      const splitter = context.createChannelSplitter(2), sink = context.createGain();
      sink.gain.value = 0; sink.connect(context.destination);
      toneInput.connect(splitter);
      taps = [0, 1].map(channel => {
        const tap = context.createAnalyser(); tap.fftSize = 8192; tap.smoothingTimeConstant = 0;
        splitter.connect(tap, channel); tap.connect(sink);
        return tap;
      });
    } catch { taps = undefined; }
    const stopInterruptions = watchAudioInterruptions(context, () => graph.current?.context === context ? media.current : null, () => {
      playbackIntent.current++; setPlaying(false); setMessage("Audio was interrupted. Press Play music to resume.");
    });
    const source = media.current ? context.createMediaElementSource(media.current) : undefined;
    source?.connect(input);
    graph.current = { context, input, level, levelValue: 1, levelKey: "", taps, toneInput, toneOutput, tone, toneKey: JSON.stringify(activeFilters), toneFilters: activeFilters, outputDb: -Infinity, toneChangedAt: 0, fit: fitStage, balance, output, spectrum, stopInterruptions, volumeGain, media: source };
    if (media.current) addPauseFade(graph.current, media.current);
    setAnalyser(spectrum);
    return graph.current;
  }, [heardFilters, toneOn, volume, playbackMatch, setMessage]);
  useEffect(() => {
    const current = graph.current;
    if (!current) return;
    current.balance = replaceEqStage(current.context, current.toneOutput, current.output, [], current.balance, playbackMatch);
  }, [playbackMatch]);
  const preparePreviewFit = useCallback(async (current: AudioGraph) => {
    const raw = measurement?.points;
    const key = previewFitKey(soundMode, savedEq, measurement, normalized, fitter, current.context.sampleRate);
    const apply = (baseFilters: AutoEqFit["filters"], preamp: number) => {
      const appliedKey = JSON.stringify([key, eqOn]);
      if (current.appliedFitKey !== appliedKey) {
        current.fit = replaceEqStage(current.context, current.input, current.toneInput, eqOn ? baseFilters : [], current.fit);
        current.appliedFitKey = appliedKey;
      }
      applyOutput(current, eqOn ? { filters: baseFilters, preamp } : null);
    };
    if ((soundMode === "target" && (!raw?.length || !normalized.length)) || (soundMode === "saved" && !savedEq)) {
      current.fitAbort?.abort(); current.fitKey = key; current.fitReady = false; current.prepared = undefined;
      setFit(null); setFitFailed(false); setPreparingEq(false); setOutput(current, -Infinity);
      return false;
    }
    if (soundMode !== "target") {
      current.fitAbort?.abort(); current.fitKey = key; current.fitReady = true; current.prepared = undefined;
      setFit(null); setFitFailed(false); setPreparingEq(false);
      apply(soundMode === "saved" ? savedEq?.filters ?? [] : [], soundMode === "saved" ? savedEq?.preamp ?? 0 : 0);
      return true;
    }
    if (current.fitKey !== key || current.fitAbort?.signal.aborted) {
      current.fitAbort?.abort(); current.fitAbort = new AbortController(); current.fitKey = key; current.fitReady = false;
      setFitFailed(false); setPreparingEq(true);
      // Stop an old baseline before showing or fitting the new selection.
      if (current.playbackInitialized) { playbackAllowed.current = false; playbackIntent.current++; media.current?.pause(); }
      setOutput(current, -Infinity);
      current.fitPromise = fitAutoEqAsync({ raw: raw!, targets: [normalized], kind: "shootout", ...fitter, headphoneType: measurement?.type, sampleRate: current.context.sampleRate }, current.fitAbort.signal);
    }
    try {
      const [prepared] = await current.fitPromise!;
      if (graph.current !== current || current.fitKey !== key || current.fitAbort?.signal.aborted) return false;
      current.prepared = prepared; current.fitReady = true; setFit(prepared); setPreparingEq(false); apply(prepared.filters, prepared.preamp);
      return true;
    } catch (error) {
      if (graph.current !== current || current.fitKey !== key || current.fitAbort?.signal.aborted || error instanceof Error && error.name === "AbortError") return false;
      // The fit still shown was made for the choice before.
      current.fitAbort?.abort(); setFit(null); setFitFailed(true); setPreparingEq(false); setMessage(error instanceof Error ? error.message : "Could not prepare headphone EQ."); return false;
    }
  }, [soundMode, savedEq, measurement, normalized, fitter, eqOn, setMessage, applyOutput]);
  useEffect(() => {
    // Quick has its own preview fit. Do not construct an audio graph or queue a second fit before it can play.
    if (quick && !quickResult && !graph.current) return;
    if (savedEq || measurement?.points?.length || graph.current) try { void preparePreviewFit(ensureGraph()); } catch { /* Play reports audio initialization failures. */ }
  }, [quick, quickResult, savedEq, measurement, preparePreviewFit, ensureGraph]);
  const updateDynamicRange = useCallback((value: number) => {
    const amount = Math.max(-1, Math.min(1, value));
    dynamicRangeRef.current = amount; setDynamicRange(amount);
    graph.current?.dynamics?.port.postMessage({ amount });
  }, []);
  const setupDynamics = useCallback((current: AudioGraph) => {
    if (!current.context.audioWorklet) { setDynamicsFailed(true); return; }
    if (current.dynamics || current.dynamicsLoading) return;
    setDynamicsFailed(false);
    current.dynamicsLoading = true;
    void current.context.audioWorklet.addModule("/dynamic-range-worklet.js").then(() => {
      if (graph.current !== current || !current.media) return;
      const node = new AudioWorkletNode(current.context, "target-dynamic-range", { outputChannelCount: [2] });
      // The processor already reports actual gain six times a second. Paint only the readout, not the editor.
      node.port.onmessage = ({ data }) => {
        const meter = dynamicsMeter.current;
        if (!meter || current.dynamics !== node || data?.type !== "dynamics" || !Number.isFinite(data.netGainDb)) return;
        meter.value = (data.netGainDb > .05 ? "+" : "") + data.netGainDb.toFixed(1) + " dB";
        meter.style.setProperty("--change", Math.min(100, Math.abs(data.netGainDb) * 5) + "%");
      };
      node.port.postMessage({ amount: dynamicRangeRef.current });
      node.onprocessorerror = () => {
        if (graph.current !== current || current.dynamics !== node || !current.media) return;
        current.media.disconnect(node); node.disconnect(); current.media.connect(current.input);
        current.dynamics = undefined; setDynamicsFailed(true); setDynamicsReady(false); setDynamicSliderEnabled(false); updateDynamicRange(0);
      };
      current.media.disconnect(current.input); current.media.connect(node); node.connect(current.input);
      current.dynamics = node; setDynamicsReady(true);
    }).catch(() => { if (graph.current !== current) return; setDynamicsFailed(true); setDynamicsReady(false); setDynamicSliderEnabled(false); updateDynamicRange(0); }).finally(() => { current.dynamicsLoading = false; });
  }, [updateDynamicRange]);
  const stop = useCallback(() => {
    playbackAllowed.current = false; playbackIntent.current++;
    pauseMedia();
    setPlaying(false);
  }, [pauseMedia]);
  const play = useCallback(async () => {
    if (!sourceCurves.ready || unavailableSound) return;
    const audio = media.current;
    if (!audio || !(audio.currentSrc || audio.src)) return;
    claimTuningPlayback("personal");
    playbackAllowed.current = true;
    const intent = ++playbackIntent.current;
    const source = sourceGeneration.current;
    try {
      const current = ensureGraph();
      if (!current.media) { current.media = current.context.createMediaElementSource(audio); current.media.connect(current.input); addPauseFade(current, audio); }
      setupDynamics(current);
      const key = previewFitKey(soundMode, savedEq, measurement, normalized, fitter, current.context.sampleRate);
      if (!current.fitReady || current.fitKey !== key) {
        void preparePreviewFit(current);
        if (!current.fitReady) { setMessage("AutoEQ is still being generated. Press Play when it is ready."); return; }
      }
      current.playbackInitialized = true;
      // After the track has ended, Play resumes at the loop instead of the top of the track.
      const passage = loopRef.current;
      if (passage && audio.ended) audio.currentTime = passage.start;
      current.fade?.end();
      await Promise.all([current.context.resume(), audio.play()]);
      if (intent !== playbackIntent.current || source !== sourceGeneration.current) return;
      setPlaying(!audio.paused); setMessage("");
    } catch { if (intent === playbackIntent.current && source === sourceGeneration.current) setMessage("Playback could not start. Choose another track or check browser audio permissions."); }
  }, [ensureGraph, setupDynamics, preparePreviewFit, measurement, normalized, soundMode, savedEq, fitter, setMessage, sourceCurves.ready, unavailableSound]);
  function handleMediaPlay() {
    const current = graph.current, audio = media.current;
    if (!audio) return;
    if (!playbackAllowed.current || !sourceCurves.ready || unavailableSound) { audio.pause(); if (!playbackAllowed.current) setMessage("Press Play music on this page to hear your EQ."); return; }
    if (!current?.media || !current.playbackInitialized) {
      audio.pause(); setPlaying(false); setMessage("Press Play music to initialize audio processing."); return;
    }
    const key = previewFitKey(soundMode, savedEq, measurement, normalized, fitter, current.context.sampleRate);
    if (!current.fitReady || current.fitKey !== key) {
      audio.pause(); setPlaying(false); void preparePreviewFit(current); setMessage("AutoEQ is still being generated. Press Play music when it is ready."); return;
    }
    const intent = playbackIntent.current, source = sourceGeneration.current;
    if (current.context.state !== "running") void current.context.resume().catch(() => {
      if (graph.current === current && intent === playbackIntent.current && source === sourceGeneration.current) { audio.pause(); setPlaying(false); setMessage("Audio was interrupted. Press Play music to resume."); }
    });
    // Resuming from the dock hands playback back to Tuning.
    if (!visible) for (const other of document.querySelectorAll("audio")) {
      if (other !== audio && !other.paused && !other.muted && other.volume > 0) other.pause();
    }
    setPlaying(true);
  }
  useEffect(() => {
    const audio = media.current;
    const edited = loopRef.current !== loop;
    loopRef.current = loop;
    if (!audio) return;
    // Whole-track loops use the media element, including tracks shorter than the minimum selection.
    audio.loop = !!loop && duration > 0 && loop.start === 0 && loop.end >= duration;
    if (!loop || audio.loop) { loopInside.current = false; return; }
    // Choosing a part somewhere else in the song cues its start without starting playback.
    if (edited && !audio.seeking && insideLoop(loop, audio.currentTime) !== audio.currentTime) {
      audio.currentTime = loop.start;
      setPosition(loop.start);
    }
    if (!playing) return;
    let last = audio.currentTime;
    const seeked = () => {
      last = audio.currentTime;
      loopInside.current = last >= loop.start && last < loop.end;
    };
    const check = () => {
      if (audio.paused || audio.seeking) return;
      const now = audio.currentTime;
      if (last < loop.end && now >= loop.end) {
        audio.currentTime = loop.start;
        setPosition(loop.start);
        last = loop.start;
      } else {
        loopInside.current = now >= loop.start && now < loop.end;
        last = now;
      }
    };
    seeked();
    audio.addEventListener("seeking", seeked);
    audio.addEventListener("seeked", seeked);
    const timer = window.setInterval(check, 25);
    return () => { window.clearInterval(timer); audio.removeEventListener("seeking", seeked); audio.removeEventListener("seeked", seeked); };
  }, [loop, duration, playing]);
  function toggleLoop() {
    if (loop) { setLoop(null); return; }
    const audio = media.current;
    setLoop(loopAt(audio?.currentTime ?? position, audio && Number.isFinite(audio.duration) ? audio.duration : duration));
  }
  function changeLoop(next: LoopPassage) { setLoop(boundedLoop(next, duration)); }
  /** Moves one loop bound to the playhead. If that would cross the other bound, the loop keeps its length and moves instead. */
  function loopBoundHere(bound: "start" | "end") {
    if (!loop) return;
    const now = media.current?.currentTime ?? position, length = loop.end - loop.start;
    if (bound === "start") changeLoop(now < loop.end - LOOP_MIN_SECONDS ? { start: now, end: loop.end } : { start: now, end: now + length });
    else changeLoop(now > loop.start + LOOP_MIN_SECONDS ? { start: loop.start, end: now } : { start: Math.max(0, now - length), end: Math.max(now, LOOP_MIN_SECONDS) });
  }
  function handleMediaEnded() {
    const passage = loopRef.current, audio = media.current;
    // The loop was playing and ran into the end of the track before the wrap could happen: continue it. Otherwise the track simply ends.
    // (Browsers report "pause" just before "ended", so this goes by when the loop was last heard playing.)
    if (playbackAllowed.current && passage && audio && passage.end >= audio.duration && loopInside.current) { audio.currentTime = passage.start; setPosition(passage.start); void play(); return; }
    setPlaying(false);
  }
  async function loadAudio(file: File | undefined) {
    if (!file) return;
    ++sourceGeneration.current;
    loopRef.current = null;
    if (media.current) media.current.loop = false;
    setLoop(null);
    stop(); if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = URL.createObjectURL(file);
    if (media.current) { try { ensureGraph(); } catch { /* Play reports unsupported audio initialization. */ } media.current.src = objectUrl.current; media.current.load(); }
    setTrackError("");
    setLocalAudioFile(file);
    setAudioUrl(objectUrl.current); setAudioName(file.name); setSongPeaks(undefined); setAudioAnalysis(null); setAnalysisFailed(false);
    setPosition(0); setDuration(0); setWaveZoom(1); setMessage("");
  }
  function readTrack() {
    const audio = media.current;
    if (!audio) return;
    const total = Number.isFinite(audio.duration) ? audio.duration : 0;
    setDuration(total);
    setLoop(current => current && total > 0 ? boundedLoop(current, total) : current);
    audio.volume = 1;
    const file = localAudioFile;
    if (!file || audio.currentSrc !== objectUrl.current) return;
    if (!canAnalyzePreview(file, total)) { setAnalysisFailed(true); return; }
    // A waveform does not need a full stereo loudness analysis. Reuse the Jukebox decode, including mono.
    const generation = sourceGeneration.current, active = () => generation === sourceGeneration.current;
    void localPreviewWaveform(file, active, setSongPeaks).then(result => {
      if (active() && result) setAudioAnalysis(result);
    }).catch(() => { if (active()) setAnalysisFailed(true); });
  }
  function loadCurated(index: number, autoPlay = false) {
    const track = curatedMusic[index]; if (!track) return;
    const generation = ++sourceGeneration.current;
    loopRef.current = null;
    if (media.current) media.current.loop = false;
    setLoop(null);
    stop(); if (objectUrl.current) { URL.revokeObjectURL(objectUrl.current); objectUrl.current = ""; }
    if (media.current) { try { ensureGraph(); } catch { /* Play reports unsupported audio initialization. */ } media.current.src = track.fileUrl; media.current.load(); }
    setTrackError("");
    setLocalAudioFile(undefined);
    setAudioUrl(track.fileUrl); setAudioName(musicDisplayTitle(track.title, track.url) + " · " + track.artist); setSongPeaks(undefined); setAudioAnalysis(null); setAnalysisFailed(false); setPosition(0); setDuration(0); setWaveZoom(1);
    void import("@/lib/curated-song-peaks").then(({ curatedSongPeaks }) => {
      if (generation === sourceGeneration.current) setSongPeaks(curatedSongPeaks(track.fileUrl));
    }).catch(() => { /* Keep the conservative level for an unmeasured song. */ });
    void loadCuratedWaveform(track.fileUrl).then(drawn => {
      if (generation !== sourceGeneration.current) return;
      setAudioAnalysis(drawn); setAnalysisFailed(!drawn);
    }).catch(() => { if (generation === sourceGeneration.current) setAnalysisFailed(true); });
    setMessage("");
    if (autoPlay) void play();
  }
  function playRandomCurated() {
    if (!curatedMusic.length) return;
    const url = randomSong(curatedMusic[selectedCuratedIndex]?.url);
    loadCurated(curatedMusic.findIndex(track => track.url === url), true);
  }
  function loadFolder(chosen: FileList | null) {
    const files = Array.from(chosen ?? []).filter(file => /\.(mp3|m4a|flac|wav|ogg|opus|aac)$/i.test(file.name));
    if (!files.length) { setMessage("No songs found in that folder. Choose one with MP3, M4A, AAC, FLAC, WAV, OGG or Opus files."); return; }
    setQueue(files); setFolderTrack("0"); void loadAudio(files[0]);
  }
  function shuffleFolder() {
    if (!queue.length) return;
    const currentIndex = queue.findIndex(file => file === localAudioFile);
    const nextIndex = queue.length === 1 ? 0 : currentIndex < 0 ? Math.floor(Math.random() * queue.length) : (() => { const pick = Math.floor(Math.random() * (queue.length - 1)); return pick >= currentIndex ? pick + 1 : pick; })();
    setFolderTrack(String(nextIndex));
    void loadAudio(queue[nextIndex]);
  }
  async function loadCurve(file: File | undefined) {
    if (!file) return;
    try {
      const text = await fileText(file), points = parseCurve(text, true, true), note = curveSideNote(text);
      const custom = { id: importedTargetId(points), name: file.name.replace(/\.[^.]+$/, ""), creator: "Imported in this browser", points };
      setTargets(current => [...current.filter(t => t.id !== custom.id), custom]);
      changeTarget(custom.id, custom);
      try { saveRows(IMPORT_KEY, [custom]); setMessage(`Target imported and kept in this browser.${note ? ` ${note}` : ""}`); }
      catch { setStorageNotice("This target works in this tab. Browser storage could not keep it for next time."); if (note) setMessage(note); }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not read curve."); }
  }
  /** Lists a target from another tool like one imported here. */
  function listTarget(goal: { name: string; points: Point[] }) {
    const custom: Target = { id: importedTargetId(goal.points), name: goal.name, creator: "Imported in this browser", points: goal.points };
    setTargets(current => [...current.filter(item => item.id !== custom.id), custom]);
    return custom;
  }
  /** Also saves it in this browser, and returns its ID. */
  function keepTarget(goal: { name: string; points: Point[] }) {
    const custom = listTarget(goal);
    try { saveRows(IMPORT_KEY, [custom]); }
    catch { setStorageNotice("This target works in this tab. Browser storage could not keep it for next time."); }
    return custom.id;
  }
  /** Quick AutoEQ hands its two choices to the full editor, which fits them. Earlier target adjustments go on the undo list. */
  function generateAutoEq(row: HeadphoneMeasurement, goal: { id: string; name: string; points: Point[] }) {
    stop();
    if (!savedMeasurements.some(item => item.id === row.id)) saveMeasurement(row);
    pinInput(`target-measurement:${row.id}`, measurementFingerprint(row));
    setTargetMeasurementId(row.id); setHeadphoneType(row.type); persistBrowserValue("target-lab-active-measurement", row.id);
    const id = targets.some(item => item.id === goal.id) ? goal.id : keepTarget(goal);
    pinInput(`target:${id}`, inputFingerprint(goal.points));
    const previous: EditSnapshot = soundMode === "target" ? editRef.current : withDraft(editRef.current, modeDrafts.current.target);
    const next: EditSnapshot = { selected: id, settings: { ...defaults }, expanded: false };
    if (soundMode !== "target") { modeDrafts.current[soundMode] = { ...settings }; setSoundMode("target"); setMatchEnabled(modeMatches.current.target); }
    setPast(rows => sameEdit(previous, next) ? rows : [...(soundMode === "target" ? rows : []), previous]); setFuture([]);
    // The menu loads Advanced as a new page, which has no undo list. So the replaced adjustments also stay in this tab.
    const replaced = sameSettings(previous.settings, defaults) ? replacedEdit(previous) : previous;
    keepInTab(REPLACED_SESSION_KEY, JSON.stringify(replaced && { by: id, edit: replaced }));
    setSelectedGraphBand(null); setSelectedFocusHz(null); setBypass(false); setMessage("");
    showEdit(next);
    if (fitter.method !== JOINT_FITTER.method) setFitter({ ...JOINT_FITTER });
    setMatchEnabled(true);
    setStage("graph"); setQuickRun({ measurementId: row.id, targetId: id }); quickWaiting.current = true;
  }
  function beginGesture() { lastWheelEdit.current = null; if (!gestureRef.current) gestureRef.current = editRef.current; setDragging(true); }
  function endGesture() { const start = gestureRef.current; gestureRef.current = null; setDragging(false); if (start && !sameEdit(start, editRef.current)) { setPast(rows => [...rows, start]); setFuture([]); } }
  function startToneSliderDrag(event: ReactPointerEvent<HTMLInputElement>, index: number) {
    if (!event.isPrimary || event.button !== 0 || toneSliderDrag.current) return;
    const input = event.currentTarget;
    const mouse = event.pointerType === "mouse";
    if (mouse) {
      // Own the mouse drag so crossing an endpoint or leaving the track keeps the same gesture.
      event.preventDefault();
      input.focus({ preventScroll: true });
    }
    beginGesture();
    selectBand(index);
    if (!mouse) return;

    const style = getComputedStyle(input);
    const thumbInset = parseFloat(style.getPropertyValue("--pt-tone-thumb-width")) / 2;
    const { bottom, height } = input.getBoundingClientRect();
    const min = Number(input.min), max = Number(input.max);
    const fraction = (input.valueAsNumber - min) / (max - min);
    const thumbY = bottom - thumbInset - (height - 2 * thumbInset) * fraction;
    const offset = event.clientY - thumbY;
    const onThumb = Math.abs(offset) <= thumbInset;
    toneSliderDrag.current = { pointerId: event.pointerId, key: GAIN_CONTROLS[index].key, thumbInset, offset: onThumb ? offset : 0 };
    input.setPointerCapture(event.pointerId);
    if (!onThumb) moveToneSliderDrag(event);
  }
  function moveToneSliderDrag(event: ReactPointerEvent<HTMLInputElement>) {
    const drag = toneSliderDrag.current;
    if (drag?.pointerId !== event.pointerId) return;
    const input = event.currentTarget;
    const { bottom, height } = input.getBoundingClientRect();
    const travel = height - 2 * drag.thumbInset;
    if (travel <= 0) return;
    const position = Math.max(0, Math.min(1, (bottom - drag.thumbInset - (event.clientY - drag.offset)) / travel));
    const min = Number(input.min), max = Number(input.max);
    const steps = Math.round(position * (max - min) / TONE_GAIN_STEP);
    set(drag.key, min + steps * TONE_GAIN_STEP);
  }
  function finishToneSliderDrag(event: ReactPointerEvent<HTMLInputElement>) {
    if (toneSliderDrag.current?.pointerId === event.pointerId) {
      toneSliderDrag.current = null;
      endGesture();
    } else if (!toneSliderDrag.current && event.pointerType !== "mouse" && event.type !== "lostpointercapture" && event.isPrimary) {
      requestAnimationFrame(endGesture);
    }
  }
  function set<K extends keyof Settings>(key: K, value: Settings[K]) { applyEdit({ ...editRef.current, settings: { ...editRef.current.settings, [key]: value } }); }
  function changeFilterType(key: GainKey, type: FilterType) {
    const settings = editRef.current.settings;
    const qKey = `${key}Q` as const;
    applyEdit({ ...editRef.current, settings: { ...settings, [`${key}Type`]: type, [qKey]: boundedQ(settings[qKey], type) } });
  }
  function changeFocusedFilter(filter: FocusedFilter, keepZero = false, previousHz = filter.hz) {
    const current = editRef.current;
    const rows = current.settings.focused;
    if (previousHz !== filter.hz && rows.some(item => item.hz === filter.hz)) return;
    const index = rows.findIndex(item => item.hz === previousHz);
    if (index === -1 && rows.length >= FOCUSED_FILTER_LIMIT) return;
    const focused = rows.slice();
    if (!keepZero && filter.gain === 0) {
      if (index === -1) return;
      focused.splice(index, 1);
      if (selectedFocusHz === filter.hz) setSelectedFocusHz(null);
    } else if (index === -1) focused.push(filter);
    else focused[index] = filter;
    set("focused", focused);
  }
  function toggleExpanded() {
    const next = !editRef.current.expanded;
    const limited = { ...editRef.current.settings };
    if (!next) for (const control of GAIN_CONTROLS) limited[control.key] = Math.max(-control.limit, Math.min(control.limit, limited[control.key]));
    if (!next) limited.focused = limited.focused.map(filter => ({ ...filter, gain: Math.max(-12, Math.min(12, filter.gain)) }));
    applyEdit({ ...editRef.current, expanded: next, settings: limited });
  }
  function changeTarget(id: string, selected = id === target.id ? target : targets.find(row => row.id === id)) {
    if (selected?.points.length) pinInput(`target:${id}`, inputFingerprint(selected.points));
    applyEdit({ ...editRef.current, selected: id });
    if (selected) shareSetup("advanced", { target: { ...selected, privateCopy: selected.privateCopy || id.startsWith("imported:") } });
    setSetupOffer(null);
  }
  /** Also has what another tab saved since. */
  function latestSnapshots() {
    if (!snapshotScope || snapshotsTabOnly.current) return snapshots;
    try { localStorage.getItem(SNAPSHOT_STORE); } catch { return snapshots; }
    return readSnapshots(snapshotScope);
  }
  function storeSnapshots(rows: TuningSnapshot[]) {
    if (!snapshotScope) return;
    setSnapshotState({ scope: snapshotScope, rows });
    try { writeSnapshots(snapshotScope, rows); snapshotsTabOnly.current = false; }
    catch { snapshotsTabOnly.current = true; setStorageNotice("Browser storage is unavailable. Snapshots work in this tab only; they will not be saved when you leave."); }
  }
  const noteSnapshot = (text: string) => setSnapshotNote({ scope: snapshotScope, text });
  /** Saves the live tuning into a slot, replacing what was there, or into the first free one. The live draft and its undo history are untouched. */
  function saveSnapshot(replace?: SlotId) {
    const rows = latestSnapshots(), slot = replace ?? firstFreeSlot(rows);
    if (!slot) { storeSnapshots(rows); noteSnapshot("All three slots are in use. Replace or remove a snapshot to save another."); return; }
    const existing = rows.find(row => row.slot === slot);
    storeSnapshots([...rows.filter(row => row.slot !== slot), { slot, name: existing?.name ?? `Snapshot ${slot}`, settings: cloneSettings(editRef.current.settings) }].sort((a, b) => a.slot.localeCompare(b.slot)));
    // A new snapshot opens its row with the name field ready, so naming is offered at once and never required.
    if (!existing) { setSnapshotsOpen(true); setNamingSlot(slot); }
    noteSnapshot(existing ? `Replaced snapshot ${slot} with your current tuning.` : `Saved your current tuning as snapshot ${slot}. Type a name for it, or keep “Snapshot ${slot}”.`);
  }
  function renameSnapshot(slot: SlotId, name: string) {
    const next = snapshotName(name, slot), rows = latestSnapshots();
    if (!snapshots.some(row => row.slot === slot && row.name !== next)) return;
    storeSnapshots(rows.map(row => row.slot === slot ? { ...row, name: next } : row));
    if (rows.some(row => row.slot === slot)) noteSnapshot(`Snapshot ${slot} is now named “${next}”.`);
  }
  function removeSnapshot(slot: SlotId) {
    if (audition.key === slot) setAudition(LIVE_AUDITION);
    if (namingSlot === slot) setNamingSlot(null);
    storeSnapshots(latestSnapshots().filter(row => row.slot !== slot));
    noteSnapshot(`Removed snapshot ${slot}. Its slot is free again.`);
    // The pressed button is gone with its row, so keyboard focus moves to the nearest snapshot control.
    requestAnimationFrame(() => snapshotGroup.current?.querySelector<HTMLElement>(".pt-snapshot-save, .pt-slot")?.focus({ preventScroll: true }));
  }
  /** Copies a snapshot into the live tuning as one undoable step, widening the gain range only if the snapshot needs it. */
  function applySnapshot(row: TuningSnapshot) {
    endGesture();
    const current = editRef.current;
    applyEdit({ ...current, settings: cloneSettings(row.settings), expanded: current.expanded || needsWideRange(row.settings) });
    setAudition(LIVE_AUDITION);
    noteSnapshot(`Applied snapshot ${row.slot} to your tuning. Undo brings back the previous tuning.`);
  }
  // Saving opens the naming row below the button. Allow focus to bring it above the player. The hint stays afterwards:
  // taking it away while the field is left would move the button that is being pressed.
  useEffect(() => {
    if (!namingSlot) return;
    const field = document.getElementById(`pt-snapshot-name-${namingSlot}`);
    if (field instanceof HTMLInputElement) { field.focus(); field.select(); }
  }, [namingSlot]);
  function openInstructions(topic: GuideTopic | null) {
    setGuideTopic(topic);
    setInstructionsOpen(true);
  }
  function chooseAnotherTrack() {
    setStage("music");
    requestAnimationFrame(() => (musicChooser.current?.querySelector<HTMLElement>(".jb-launch") ?? musicChooser.current?.querySelector<HTMLElement>("input[type=file]"))?.focus());
  }
  const listenTo = (key: Audition["key"]) => setAudition(key === "live" ? LIVE_AUDITION : { key, scope: snapshotScope });
  const undo = useCallback(() => {
    if (!past.length) return;
    const previous = past[past.length - 1];
    setPast(past.slice(0, -1));
    setFuture([editRef.current, ...future]);
    showEdit(previous);
    setMessage(current => current === RESET_EQ_NOTICE ? "" : current);
  }, [past, future, showEdit, setMessage]);
  const redo = useCallback(() => { if (!future.length) return; const next = future[0]; setPast([...past, editRef.current]); setFuture(future.slice(1)); showEdit(next); }, [past, future, showEdit]);
  function confirmReset() {
    gestureRef.current = null; setDragging(false);
    const previous = editRef.current;
    const reset = { ...previous, settings: defaults };
    if (!sameEdit(previous, reset)) {
      setPast(rows => [...rows, previous]);
      setFuture([]);
      showEdit(reset, false);
      setSelectedFocusHz(null);
      finalizeAbort.current?.abort();
      setMessage(RESET_EQ_NOTICE);
    }
    setResetOpen(false);
  }
  // Tuning's page-wide shortcuts are off while another page is showing, and in Quick AutoEQ, which has no Undo to show for them.
  useEffect(() => { if (!visible || quick) return; const keydown = (event: KeyboardEvent) => { if (resetOpen || instructionsOpen || event.target instanceof Element && event.target.closest("dialog[open]")) return; if (!(event.ctrlKey || event.metaKey) || event.altKey) return; const target = event.target; if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement && ["text", "search", "url", "number"].includes(target.type)) return; if (event.key.toLowerCase() === "z") { event.preventDefault(); if (event.shiftKey) redo(); else undo(); } else if (event.key.toLowerCase() === "y") { event.preventDefault(); redo(); } }; window.addEventListener("keydown", keydown); return () => window.removeEventListener("keydown", keydown); }, [undo, redo, resetOpen, instructionsOpen, visible, quick]);
  const shortcutContext = usePlaybackShortcutContext(".pt-transport, .pt-listen");
  useEffect(() => {
    if (!visible || !audioUrl || resetOpen || instructionsOpen) return;
    const toggleWithSpace = (event: KeyboardEvent) => {
      if (!["Space", "ArrowLeft", "ArrowRight"].includes(event.code) || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.defaultPrevented) return;
      const decision = shortcutDecision(event.target instanceof Element ? event.target : null, event, shortcutContext());
      if (!decision.run) return;
      if (decision.blurTarget && event.target instanceof HTMLElement) event.target.blur();
      event.preventDefault(); event.stopPropagation();
      if (event.code === "ArrowLeft" || event.code === "ArrowRight") { const audio = media.current; if (audio) { audio.currentTime = Math.max(0, Math.min(Number.isFinite(audio.duration) ? audio.duration : 0, audio.currentTime + (event.code === "ArrowRight" ? 1 : -1) * (event.shiftKey ? 1 : .25))); setPosition(audio.currentTime); } } else if (media.current?.paused) void play(); else stop();
    };
    window.addEventListener("keydown", toggleWithSpace, true);
    return () => window.removeEventListener("keydown", toggleWithSpace, true);
  }, [visible, audioUrl, resetOpen, instructionsOpen, play, stop, shortcutContext]);
  // The sheet is on screen before these run. The safe answer has the focus first, and the guide starts at the topic asked for.
  useEffect(() => { if (resetOpen) resetNoButton.current?.focus(); }, [resetOpen]);
  useEffect(() => { if (instructionsOpen && guideTopic) document.getElementById(`pt-guide-${guideTopic}`)?.scrollIntoView({ block: "start" }); }, [instructionsOpen, guideTopic]);
  const persistBrowserValue = useCallback((key: string, value: string | null) => {
    try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); }
    catch { setStorageNotice(STORAGE_NOTICE); }
  }, []);
  /** Saves these headphones in this browser. The rest of the list stays as other tabs and Sync have saved it. */
  const saveMeasurement = useCallback((row: HeadphoneMeasurement) => {
    const rows = withRows(unsavedMeasurements.current, [row]);
    try { saveRows(SAVED_MEASUREMENTS_KEY, rows); unsavedMeasurements.current = []; }
    catch { unsavedMeasurements.current = rows; setStorageNotice(STORAGE_NOTICE); }
    loadMeasurements([row]);
  }, [loadMeasurements]);
  /** Saves the headphones and target in use that came from another tool, because the listener's work now depends on them. */
  function keepTabSetup() {
    if (tabHeadphone && tabHeadphone.id === measurementId) {
      if (!savedMeasurements.some(row => row.id === tabHeadphone.id)) saveMeasurement(tabHeadphone);
      setTabHeadphone(null);
    }
    if (tabTarget && soundMode === "target" && tabTarget.id === selected) { keepTarget(tabTarget); setTabTarget(null); }
  }
  const keepOnChange = useEffectEvent(keepTabSetup);
  useEffect(() => { if (tweaksChanged) queueMicrotask(keepOnChange); }, [tweaksChanged, measurementId, selected]);
  const chooseMeasurement = useCallback((id: string) => { setMeasurementId(id); persistBrowserValue("target-lab-active-measurement", id); const row = measurements.find(item => item.id === id); if (row) { if (row === tabHeadphone) saveMeasurement(row); setHeadphoneType(row.type); pinInput(`${soundMode}-measurement:${id}`,measurementFingerprint(row)); shareSetup("advanced", { headphone: row }); setSetupOffer(null); } }, [measurements, tabHeadphone, saveMeasurement, persistBrowserValue, pinInput, soundMode, setMeasurementId]);
  function clearMeasurement() { setMeasurementId(""); shareSetup("advanced", { headphone: null }); setSetupOffer(null); if (soundMode === "target") persistBrowserValue("target-lab-active-measurement", null); }
  function addMeasurement(row: HeadphoneMeasurement) { saveMeasurement(row); pinInput(`${soundMode}-measurement:${row.id}`,measurementFingerprint(row)); setMeasurementId(row.id); setHeadphoneType(row.type); persistBrowserValue("target-lab-active-measurement", row.id); shareSetup("advanced", { headphone: row }); setSetupOffer(null); }
  function deleteMeasurement(id: string) {
    if (tabHeadphone?.id === id) setTabHeadphone(null);
    unsavedMeasurements.current = unsavedMeasurements.current.filter(row => row.id !== id);
    if (removeSavedMeasurement(id)) loadMeasurements(); else { forgetHeadphone(id); setMeasurements(shown => shown.filter(row => row.id !== id)); setStorageNotice(STORAGE_NOTICE); }
    if (measurementId === id) clearMeasurement();
  }
  function updateMeasurement(row: HeadphoneMeasurement) {
    // Removed meanwhile, so it does not come back. The form shows this and keeps what was typed.
    if (!measurements.some(item => item.id === row.id)) throw new Error("These headphones were removed in another tab, so your changes can’t be saved. What you typed is still here.");
    if (row.id === measurementId) pinInput(`${soundMode}-measurement:${row.id}`, measurementFingerprint(row));
    saveMeasurement(row);
  }
  // An import or upload can finish after the list or the starting sound has changed, so it goes to the functions of that moment.
  const measurementsLatest = useRef({ addMeasurement, updateMeasurement });
  useEffect(() => { measurementsLatest.current = { addMeasurement, updateMeasurement }; });
  async function importMeasurement(entry: CatalogMeasurement) { const row = await importCatalogEntry(entry); measurementsLatest.current.addMeasurement(row); }
  const changeSoundMode = useCallback((next: SoundMode) => {
    if (next === soundMode) return;
    setSelectedGraphBand(null);
    setSelectedFocusHz(null);
    // Each start keeps its own headphones. One that has none yet takes the headphones already chosen, so a pick is not lost by switching.
    const currentId = soundMode === "stock" ? stockMeasurementId : targetMeasurementId;
    let nextId = next === "stock" ? stockMeasurementId : targetMeasurementId;
    if (!measurements.some(row => row.id === nextId) && measurements.some(row => row.id === currentId)) {
      nextId = currentId;
      (next === "stock" ? setStockMeasurementId : setTargetMeasurementId)(currentId);
      pinInput(`${next}-measurement:${currentId}`, measurementFingerprint(measurements.find(row => row.id === currentId)!));
    }
    const nextHeadphone = measurements.find(row => row.id === nextId);
    setHeadphoneType(nextHeadphone?.type ?? null);
    modeDrafts.current[soundMode] = { ...settings }; setSoundMode(next); setMatchEnabled(modeMatches.current[next]);
    showEdit(withDraft(editRef.current, modeDrafts.current[next])); setPast([]); setFuture([]);
  }, [settings, showEdit, soundMode, measurements, stockMeasurementId, targetMeasurementId, setMatchEnabled, pinInput]);
  /** Takes headphones and a target chosen in another tool. Adjustments stay, and the headphones used for listening tests don't change. */
  function takeSetup({ headphone, target: goal }: SharedSetup) {
    const mode = soundMode === "stock" && !goal ? "stock" : "target", known = goal && targets.find(row => row.id === goal.id);
    setupSeen("advanced"); setSetupOffer(null);
    if (mode !== soundMode) changeSoundMode(mode);
    if (headphone) {
      const saved = savedMeasurements.find(row => sameHeadphone(row, headphone)), row = saved ?? headphone;
      if (!saved) setTabHeadphone(row);
      pinInput(`${mode}-measurement:${row.id}`, measurementFingerprint(row));
      (mode === "stock" ? setStockMeasurementId : setTargetMeasurementId)(row.id); setHeadphoneType(row.type);
    }
    if (goal && (known || goal.points.length > 1)) {
      const listed = known ?? listTarget(goal), { id, points } = listed;
      if (!known) setTabTarget(listed);
      if (points.length) pinInput(`target:${id}`, inputFingerprint(points));
      applyEdit({ ...editRef.current, selected: id });
    }
  }
  /** What was chosen elsewhere is used at once, unless that would change work in progress. */
  const lookForSetup = useEffectEvent(() => {
    // After a reload, a setup that was only in this tab is listed again.
    const last = currentSetup();
    if (last?.headphone && last.headphone.id === measurementId && !measurements.some(row => row.id === measurementId)) { setTabHeadphone(last.headphone); setHeadphoneType(last.headphone.type); }
    if (last?.target && selected === importedTargetId(last.target.points) && !targets.some(row => row.id === selected)) setTabTarget(listTarget(last.target));
    const found = newSetup("advanced");
    // A link that names a target decides the target.
    const next = setupChanges(found && route?.target ? { ...found, target: undefined } : found, soundMode === "saved" ? null : measurements.find(row => row.id === measurementId) ?? (last?.headphone?.id === measurementId ? last.headphone : null), soundMode === "target" ? selected : "");
    if (!next) { setupSeen("advanced"); setSetupOffer(null); return; }
    if (soundMode === "saved" || tweaksChanged || playing || !sameSettings(modeDrafts.current.target, defaults)) { setSetupOffer(next); return; }
    takeSetup(next); setMessage(`Using ${setupNames(next)}, chosen in ${next.from}.`);
  });
  useEffect(() => {
    if (!advancedVisible || !axisLoaded || !targetsReady) return;
    let live = true;
    queueMicrotask(() => { if (live) lookForSetup(); });
    return () => { live = false; };
  }, [advancedVisible, axisLoaded, targetsReady]);
  const chooseSavedEq = useCallback((id: string) => {
    const next = presets.find(row => row.id === id);
    if (next) pinInput(`saved:${id}`, savedEqFingerprint(next));
    setPresetId(id); setMessage("");
    if (id === presetId) return;
    if (presetId) savedDrafts.current.set(presetId, modeDrafts.current.saved);
    const draft = savedDrafts.current.get(id) ?? { ...defaults };
    showEdit(withDraft(editRef.current, draft)); modeDrafts.current.saved = draft; setPast([]); setFuture([]);
  }, [showEdit, presets, presetId, pinInput, setMessage]);
  const exactIssue = unavailableReason || (!eqOn ? "Turn EQ on to hear the sound you want to save." : heardKey !== "live"
    ? "Choose Your adjustments to save these edits." : soundMode !== "target" ? "" : fitFailed
    ? "The AutoEQ for this target could not be made. Reload the page to try again." : preparingEq || !fit ? "Wait for the selected headphone fit before saving." : "");
  /** Everything that decides the saved filters, so the Saved note goes away as soon as the sound changes. */
  const exactKey = JSON.stringify([soundMode, presetId, selected, measurementId, settings, matchEnabled, fitter]);
  function currentSettings() {
    const current = graph.current;
    const rate = current?.context.sampleRate ?? previewRate;
    const additions = audibleToneFilters(filters, true, rate);
    const base = soundMode === "saved" ? savedEq?.filters ?? [] : soundMode === "target" ? fit?.filters ?? [] : [];
    const combined = [...base, ...additions];
    const match = matchEnabled ? activeMatch : undefined;
    // The collection and PEQ importers require one filter even for an unchanged stock sound.
    if (!combined.length) combined.push({ type: "PK", hz: 1000, q: 1, gain: 0 });
    const preamp = basePreamp + 20 * Math.log10(previewGain(additions, rate));
    return { filters: combined, preamp, additions, match, rate, sampleRate: soundMode === "saved" ? savedEq?.sampleRate : undefined };
  }
  /** Rebuilt only when the filters change, so the export math is not repeated while music plays. */
  const exactText = shown === "export" && advancedVisible && !exactIssue ? JSON.stringify(currentSettings(), ["filters", "preamp", "sampleRate", "type", "hz", "gain", "q"]) : "";
  const exactFit = useMemo<Pick<FinalizedVariant, "filters" | "preamp" | "sampleRate"> | undefined>(() => exactText ? JSON.parse(exactText) : undefined, [exactText]);
  const exactLabel = (fit?: Label["fit"]) => ({ ...exportAbout, part: "main" as const, fit, format: "Exact" });
  function keepExact(action: "save" | "download" | "match") {
    if (exactIssue) { setMessage(exactIssue); return; }
    try {
      const current = graph.current;
      if (soundMode === "target" && (!current?.fitReady || current.fitKey !== previewFitKey(soundMode, savedEq, measurement, normalized, fitter, current.context.sampleRate))) {
        setMessage("Wait for the selected headphone fit before saving."); return;
      }
      const { filters: combined, preamp, additions, match, rate, sampleRate: savedRate } = currentSettings();
      // The TXT loads the WAV by name, so that name leaves out the date and time.
      const matchFile = exportName({ headphones: matchHeadphone, part: "match", format: `FIR-${rate / 1000}kHz`, fixedName: true }, "wav");
      if (playing && current?.toneKey !== JSON.stringify(additions)) { setMessage("Wait for the edit to reach playback."); return; }
      const name = soundMode === "saved" ? `${savedEq!.name} · tuned` : `${measurement?.device || measurement?.name || "My headphones"} · ${soundMode === "stock" ? "stock tuning" : `${target.name} · AutoEQ${tweaksChanged ? " with adjustments" : ""}`}`;
      if (action === "save") {
        if (combined.length > LIBRARY_EQ_FILTER_LIMIT) {
          setMessage(`This EQ has ${combined.length} filters. Your collection supports ${LIBRARY_EQ_FILTER_LIMIT}. Download the exact TXT to keep every filter.`); return;
        }
        const metadata = soundMode === "saved" ? savedEq?.target : soundMode === "target" && !localAutoEq ? { id: target.id, name: target.name, points: preferenceCurve } : undefined;
        const eq: LibraryEq = { id: crypto.randomUUID(), name, source: "Personal tuning · exact filters", sampleRate: savedRate, filters: combined, preamp,
          measurementId: measurement?.id ?? (soundMode === "saved" ? savedEq?.measurementId : undefined), headphone: matchHeadphone,
          channelMatch: match, target: metadata };
        keepTabSetup();
        const copy = savedCopy(readLibraryEqs(), eq);
        if (copy) { noteSaved(copy.name, exactKey, true); return; }
        saveLibraryEq(eq, { refuseIfFull: true });
        noteSaved(name, exactKey);
        void savedEqSharing.share(savedEqRecord(eq));
      } else if (action === "match") {
        if (match) downloadLocalFile(matchFile, noteWav(channelMatchWav(match, rate), { ...exportAbout, part: "match", sampleRate: rate }), "audio/wav");
      } else {
        // channelMatchWav includes 1.5 dB additional global attenuation versus the live FIR.
        const filePreamp = match ? preamp + 1.5 : preamp;
        const lines = [`# ${quick ? "Quick AutoEQ" : "Advanced Tuning"} · ${name.replace(/[\r\n]/g, " ")}`, ...(sampleRateNote(fitSampleRate({ sampleRate: savedRate })) ? [sampleRateNote(fitSampleRate({ sampleRate: savedRate })).trim()] : []), `Preamp: ${filePreamp.toFixed(6)} dB`,
          ...combined.map((f,i) => `Filter ${i + 1}: ON ${f.type ?? "PK"} Fc ${f.hz} Hz Gain ${f.gain} dB Q ${f.q}`)];
        if (match) lines.push(`Convolution: ${matchFile}`);
        const label = { ...exactLabel({ filters: combined, sampleRate: savedRate }),
          notes: match ? ["Keep the Channel Match WAV in the same folder. This file loads it."] : [] };
        downloadLocalFile(exportName(label, "txt"), noteEqText(lines.join("\n") + "\n", label), "text/plain");
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not keep this EQ."); }
  }
  function selectBand(index: number) {
    setActiveBand(index);
    setSelectedGraphBand(GAIN_CONTROLS[index].key);
    setSelectedFocusHz(null);
  }
  function selectFocusedFilter(hz: number | null) {
    setSelectedFocusHz(hz);
    if (hz !== null) setSelectedGraphBand(null);
  }
  const focusedGainLimit = expanded ? EXPANDED_GAIN_LIMIT : 12;
  const bandCount = GAIN_CONTROLS.filter((_, i) => !removedBand(settings, i)).length + settings.focused.length;
  function removeBand(index: number) {
    const current = editRef.current;
    const { key } = GAIN_CONTROLS[index];
    const next = { ...current.settings, [key]: 0, removed: current.settings.removed | (1 << index) };
    next[`${key}Hz`] = defaults[`${key}Hz`];
    next[`${key}Q`] = defaults[`${key}Q`];
    next[`${key}Type`] = defaults[`${key}Type`];
    applyEdit({ ...current, settings: next });
    setSelectedGraphBand(null);
    addBandButton.current?.focus({ preventScroll: true });
  }
  function addBand() {
    const current = editRef.current.settings;
    const slot = GAIN_CONTROLS.findIndex((_, index) => removedBand(current, index));
    if (slot >= 0) {
      set("removed", current.removed & ~(1 << slot));
      selectBand(slot);
    } else {
      if (current.focused.length >= FOCUSED_FILTER_LIMIT) return;
      let hz = 1000;
      while (current.focused.some(row => row.hz === hz)) hz += 100;
      changeFocusedFilter({ type: "PK", hz, gain: 0, q: 1 }, true);
      selectFocusedFilter(hz);
    }
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLInputElement>(".pt-fx-row[data-active=true] input[data-hz]");
      field?.focus();
      field?.select();
    });
  }
  function moveFocusedFilter(filter: FocusedFilter, value: number) {
    if (!Number.isFinite(value)) return;
    if (value < 20 || value > 20000) return;
    const hz = value;
    const current = editRef.current;
    if (hz === filter.hz) return;
    if (current.settings.focused.some(item => item.hz === hz)) { setMessage(`There is already an added band at ${hz} Hz.`); return; }
    const focused = current.settings.focused.map(item => item.hz === filter.hz ? { ...item, hz } : item);
    selectFocusedFilter(hz);
    applyEdit({ ...current, settings: { ...current.settings, focused } });
  }
  // The browser-local preset ID stays in the fragment. Opening a link does not start audio.
  useEffect(() => {
    if (!visible || !axisLoaded) { openedPresetLink.current = ""; return; }
    const openPreset = () => {
      const hash = window.location.hash ?? "";
      if (!hash.startsWith("#saved-eq=")) { openedPresetLink.current = ""; return; }
      if (openedPresetLink.current === hash) return;
      openedPresetLink.current = hash;
      const id = new URLSearchParams(hash.slice(1)).get("saved-eq");
      const eq = readLibraryEqs().find(item => item.id === id);
      changeSoundMode("saved");
      chooseSavedEq(eq?.id ?? "");
      const destination = eq ? "saved-eq-listening" : "tuning-headphones";
      if (eq) {
        setBypass(false);
        setStage("graph");
      } else {
        setMessage("This EQ is unavailable in this browser. Choose or upload a saved EQ.");
        setStage("sound");
      }
      requestAnimationFrame(() => document.getElementById(destination)?.scrollIntoView({ block: "start" }));
    };
    openPreset();
    window.addEventListener("hashchange", openPreset);
    return () => window.removeEventListener("hashchange", openPreset);
  }, [axisLoaded, visible, route, changeSoundMode, chooseSavedEq]);
  // Links to #tuning-headphones, #saved-eq-listening and the rest, from this page or another, open the tab they point at.
  // Client navigation raises no hashchange, so the hash is also read each time Tuning is entered or its route changes.
  useEffect(() => {
    if (!visible) return;
    const openFromHash = () => {
      const hash = window.location.hash;
      if (hash === "#filters") { setStage("graph"); showPanel("filters"); return; }
      if (hash === "#saved-eq-listening") {
        setStage("music");
        requestAnimationFrame(() => document.getElementById("saved-eq-listening")?.scrollIntoView({ block: "start" }));
        return;
      }
      if (["#tuning-export", "#tuning-eq-results", "#tuning-channel-match", "#tuning-saved"].includes(hash)) {
        setStage("export");
        requestAnimationFrame(() => {
          const element = document.getElementById(hash.slice(1));
          if (element instanceof HTMLDetailsElement) element.open = true;
          element?.scrollIntoView({ block: "nearest" });
        });
        return;
      }
      if (hash !== "#tuning-headphones") return;
      setStage("sound");
      // The section may have been hidden or not yet loaded when the browser tried to scroll to it.
      requestAnimationFrame(() => document.getElementById("tuning-headphones")?.scrollIntoView({ block: "start" }));
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, [visible, route]);
  function showStage(next: StageTab) {
    setStage(next);
    const desk = document.querySelector<HTMLElement>("#tuning-page .pt-desk");
    if (!desk) return;
    desk.scrollTop = 0;
    // Wider screens scroll each page independently of the editing tools.
    requestAnimationFrame(() => {
      const page = desk.querySelector<HTMLElement>(".pt-stage > :not([hidden], .pt-stage-head)");
      if (page) page.scrollTop = 0;
    });
  }

  // On one-column screens the graph and controls share a scroll area. Bring the selected
  // controls into it without moving the page, the player or keyboard focus.
  function showPanel(next: PanelTab, focus = false) {
    setPanel(next);
    const desk = document.querySelector<HTMLElement>("#tuning-page .pt-desk");
    if (!desk) return;
    requestAnimationFrame(() => {
      const card = desk.querySelector<HTMLElement>(".pt-edit-card");
      if (!card) return;
      if (focus) card.querySelector<HTMLButtonElement>("button[aria-pressed=true]")?.focus({ preventScroll: true });
      const tabs = desk.querySelector<HTMLElement>(".pt-stage-switch");
      if (!tabs || getComputedStyle(tabs).position !== "sticky") {
        if (focus) card.scrollIntoView({ block: "nearest" });
        return;
      }
      const view = desk.getBoundingClientRect(), controls = card.getBoundingClientRect();
      const top = view.top + tabs.offsetHeight + 4;
      if (focus || controls.top < top || controls.bottom > view.bottom) desk.scrollTop += controls.top - top;
    });
  }
  function openSetup(focusSearch = false) {
    setStage("sound");
    requestAnimationFrame(() => {
      document.getElementById("tuning-headphones")?.scrollIntoView({ block: "nearest" });
      if (focusSearch) document.querySelector<HTMLInputElement>('.pt-headphones input[type="search"]')?.focus({ preventScroll: true });
    });
  }
  const setupHeadphones = measurement?.name || (soundMode === "saved" ? savedEq?.headphone : undefined);
  /** What tuning needs before it can start: headphones for a target, or a saved EQ (which stands alone, linked measurement or not). */
  const setupMissing = unavailableSound || (soundMode === "target" && !measurement);
  // Show the Headphones side once after loading when that selection is missing, and again whenever it is cleared; return to the graph when it
  // is completed. It reacts only to the selection changing, so the tabs keep working by hand and other renders never switch them.
  useEffect(() => {
    if (!axisLoaded) return;
    const before = setupMissingSeen.current;
    setupMissingSeen.current = setupMissing;
    if (before === setupMissing) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Follow a selection that storage or the chooser just changed.
    if (setupMissing) setStage("sound");
    else if (before === true) {
      // Hiding the chooser must not drop keyboard focus onto the page; nothing else moves focus.
      if (document.activeElement?.closest("#pt-sound-body")) document.querySelector<HTMLElement>('#tuning-page [data-tab="graph"]')?.focus({ preventScroll: true });
      setStage("graph");
    }
  }, [axisLoaded, setupMissing]);
  const editLocked = !!auditionSlot;
  const loopLeast = duration > 0 ? Math.min(LOOP_MIN_SECONDS, duration) : LOOP_MIN_SECONDS;
  const loudnessStatus = !matchLoudness ? "" : !eqOn ? "Nothing to match while EQ is off"
    : loudnessInfo.state === "unavailable" ? "Can’t estimate from this track · levels unchanged"
    : loudnessInfo.state === "ready" ? `Estimated from this track${loudnessInfo.cut < 0 ? ` · this sound ${loudnessInfo.cut} dB` : ""}`
    : playing ? "Listening to estimate…" : "Play music to estimate";
  /** What the adjustments are added to, by name: the AutoEQ fit, a saved EQ, or the headphones as they are. */
  const startLabel = soundMode === "target" ? "AutoEQ" : soundMode === "saved" ? "Saved EQ" : "Original";
  const heardLabel = comparing ? startLabel : auditionSlot ? `Snapshot ${auditionSlot.slot}${auditionSlot.name === `Snapshot ${auditionSlot.slot}` ? "" : ` “${auditionSlot.name}”`}` : tweaksChanged ? "Your adjustments" : startLabel;
  const freeSlot = firstFreeSlot(snapshots);
  const unitOffset = soundMode === "stock" && !measurement ? CURVE_VIEW.anchor : 0;
  const fitStatus = soundMode === "stock" ? "Stock headphones · no target fit" : soundMode === "saved" ? `Stored EQ · ${savedEq?.source || "original coefficients"}` : `${fitterLabel({ ...fitter, engineVersion: preparingEq ? undefined : fit?.engineVersion })}${preparingEq ? " · preparing fit" : fit?.fallbackReason ? " · original fitter fallback" : ""}`;
  // While a snapshot plays, the editor is paused so it is never unclear which sound an edit would change.
  const controlsDisabled = !eqAvailable || editLocked;
  useEffect(() => {
    if (!visible || !siteHelpActions) return;
    return siteHelpActions.register((request: BassCutRequest) => {
      const route = window.location.pathname + window.location.search;
      const available = window.location.pathname.replace(/\/$/, "") === TUNING_ROUTE &&
        axisLoaded && !controlsDisabled && !comparing && !resetOpen && !instructionsOpen && !gestureRef.current;
      const current = editRef.current;
      const limit = current.expanded ? EXPANDED_GAIN_LIMIT : GAIN_LIMITS.bass;

      switch (request.phase) {
        case "prepare": {
          pendingBassCut.current = null;
          if (!available) return { status: "unavailable" };
          const before = current.settings.bass;
          const after = before - 1;
          if (!Number.isFinite(before) || before > limit || after < -limit) return { status: "limit" };
          const approval = Object.freeze({ before, after });
          pendingBassCut.current = { approval, before: current, scope: snapshotScope, route };
          return { status: "ready", approval };
        }
        case "cancel":
          if (pendingBassCut.current?.approval === request.approval) pendingBassCut.current = null;
          return { status: "cancelled" };
        case "confirm": {
          const pending = pendingBassCut.current;
          if (!pending || pending.approval !== request.approval) return { status: "changed" };
          pendingBassCut.current = null;
          if (!available || pending.before !== current || pending.scope !== snapshotScope || pending.route !== route) return { status: "changed" };
          const after = { ...current, settings: { ...current.settings, bass: pending.approval.after } };
          applyEdit(after);
          const receipt = Object.freeze({ restoredGain: current.settings.bass });
          appliedBassCut.current = { receipt, before: current, after, scope: snapshotScope };
          return { status: "applied", receipt };
        }
        case "undo": {
          const applied = appliedBassCut.current;
          if (!available || !applied || request.receipt !== applied.receipt || current !== applied.after ||
              past[past.length - 1] !== applied.before || snapshotScope !== applied.scope) return { status: "changed" };
          appliedBassCut.current = null;
          undo();
          return { status: "undone" };
        }
      }
    });
  }, [siteHelpActions, visible, axisLoaded, controlsDisabled, comparing, resetOpen, instructionsOpen, snapshotScope, past, applyEdit, undo]);
  function downloadMatch() {
    if (!activeMatch) return;
    try {
      downloadChannelMatch(activeMatch, matchHeadphone || "headphones", "wav", deviceLimits.channelBands, matchPriority, sampleRate, exportAbout.measuredBy);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not download the channel match.");
    }
  }
  const selectedCuratedIndex = curatedMusic.findIndex(track => track.fileUrl === audioUrl), songUrl = curatedMusic[selectedCuratedIndex]?.url;
  const inFolder = !!localAudioFile && queue.includes(localAudioFile);
  /** Back and Next keep the music going, or leave it paused. */
  const stepSong = useSongSteps(localAudioFile ?? songUrl ?? null, inFolder ? queue : own.map(row => row.file), song => {
    if (typeof song === "string") { loadCurated(curatedMusic.findIndex(track => track.url === song), playing); return; }
    if (queue.includes(song)) setFolderTrack(String(queue.indexOf(song)));
    const resume = playing;
    void loadAudio(song);
    if (resume) void play();
  });
  const historyControls = (label: string) => <div className="pt-history" role="group" aria-label={label}><button type="button" disabled={!past.length} onClick={undo} title="Undo (Ctrl/⌘ Z)"><Undo2 size={16} aria-hidden="true"/>Undo</button><button type="button" disabled={!future.length} onClick={redo} title="Redo (Ctrl/⌘ Shift Z)"><Redo2 size={16} aria-hidden="true"/>Redo</button><button type="button" className="pt-reset" title="Reset EQ" aria-haspopup="dialog" aria-expanded={resetOpen} onClick={() => setResetOpen(true)}><RotateCcw size={16} aria-hidden="true"/>Reset EQ</button></div>;
  function seekPlayback(seconds: number) {
    if (media.current) media.current.currentTime = seconds;
    setPosition(seconds);
  }
  const trackSource = audioUrl.startsWith("blob:") ? "File on your device" : audioUrl ? "Music Library" : "";
  const playerNote = !audioUrl ? curatedMusic.length ? "" : "Open Music to play an audio file or folder from your device."
    : preparingEq ? "Generating AutoEQ…"
    : duration > 0 ? "" : "Loading track…";
  const channelMatchOn = !!playbackMatch;
  const bypassLabel = channelMatchOn ? "EQ off" : "EQ off · original sound";
  const listenNote = <p className="pt-listen-note pt-visually-hidden" id="pt-listening-status" role="status">{!eqAvailable ? "" : !eqOn ? (channelMatchOn ? "EQ is off. Channel match is on." : "EQ is off. You’re hearing the original sound.") : comparing ? `Hearing ${startLabel}. Your adjustments are paused.` : auditionSlot ? `Hearing ${heardLabel}. Editing is paused; your adjustments are unchanged.` : tweaksChanged ? "Hearing your adjustments." : `Hearing ${startLabel}. No adjustments yet.`}</p>;
  const hasAdjustments = tweaksChanged || snapshots.length > 0;
  function hear(key: Audition["key"]) { setBypass(false); listenTo(key); }
  /** Which sound plays: nothing, the AutoEQ (or whatever was started from), or that plus the listener's own changes. */
  const compareSwitch = quick ? <div className="qa-listening-toggle">
    <button type="button" className="pt-btn qa-eq-toggle" role="switch" aria-label="EQ" aria-checked={eqOn} aria-describedby="pt-listening-status" disabled={!eqAvailable}
      onClick={() => eqOn ? setBypass(true) : hear(hasAdjustments ? "start" : "live")}>EQ {eqOn ? "on" : "off"}</button>
    {listenNote}
  </div> : <div className="pt-monitor" role="group" aria-label="Which sound you hear" aria-describedby="pt-listening-status">
    <div className="pt-switches">
      <button type="button" className="pt-btn" role="switch" aria-label="EQ" aria-checked={eqOn}
        disabled={!eqAvailable} onClick={() => setBypass(eqOn)}>EQ {eqOn ? "on" : "off"}</button>
      {activeMatch && <label className="pt-match-switch">
        <input type="checkbox" role="switch" aria-label="Enable channel match" checked={matchEnabled}
          onChange={event => setMatchEnabled(event.target.checked)}/>Channel match {matchEnabled ? "on" : "off"}
      </label>}
    </div>
    {(tweaksChanged || auditionSlot) && <div className="pt-compare">
      <button type="button" className="pt-compare-start" disabled={!eqAvailable} aria-pressed={eqOn && comparing}
        onClick={() => hear("start")}>{startLabel}</button>
      <button type="button" disabled={!eqAvailable} aria-pressed={eqOn && heardKey === "live"}
        onClick={() => hear("live")}>Your adjustments</button>
    </div>}
    {listenNote}
  </div>;
  const volumePercent = Math.round(volume * 100);
  const volumeSlider = <label className="pt-vol" title="Volume"><Volume2 size={15} aria-hidden="true"/><span className="pt-visually-hidden">Volume</span><input type="range" aria-label="Volume" min={0} max={1} step={.01} value={volume} aria-valuetext={`${volumePercent} percent`} style={{ "--pt-level": `${volumePercent}%` } as import("react").CSSProperties} onChange={event => setVolume(Number(event.target.value))}/><output aria-hidden="true">{volumePercent}%</output></label>;
  const transport = <div className={`pt-transport pt-strip${playing ? " is-playing" : ""}`} id="tuning-listen" role="group" aria-label="Player">
    <SongTransport className="pt-steps" onStep={stepSong} disabled={!audioUrl}><PlayButton className="pt-transport-play" id="saved-eq-listening" playing={playing} aria-label={playing ? "Pause music" : "Play music"}
      disabled={!axisLoaded || (!playing && (!eqAvailable || preparingEq)) || (!audioUrl && !curatedMusic.length)}
      title={playing ? "Pause music" : audioUrl ? "Play music" : "Play music · starts a random library song"}
      onClick={() => { if (!audioUrl) playRandomCurated(); else if (media.current?.paused) void play(); else stop(); }}/></SongTransport>
    <div className="pt-now">
      <div className="pt-now-line">
        {audioUrl && <Cover row={curatedMusic[selectedCuratedIndex] ?? { title: audioName, artist: "Your music", own: true, file: localAudioFile }} size={32} eager/>}
        <p className="pt-strip-now" title={audioUrl ? `${audioName} · ${trackSource}` : undefined}>{audioUrl ? audioName : "Play a random song"}</p>
        {trackError ? <p className="pt-player-note" role="alert" data-error="true">{trackError} <button type="button" className="pt-link-button" onClick={quick ? playRandomCurated : chooseAnotherTrack}>{quick ? "Play another song" : "Choose another track"}</button></p>
          : !eqAvailable ? <p className="pt-player-note" role="status">{unavailableReason || "Load the selected target before listening."}</p>
          : playerNote ? <p className="pt-player-note" role="status">{playerNote}</p>
          : matchLoudness && <p className="pt-loudness-status" role="status">Match loudness · {loudnessStatus}</p>}</div>
      <div className="pt-strip-seek" hidden={!audioUrl || !(duration > 0) || (!quick && shown === "music")}>
        {visible && audioUrl && duration > 0 && (quick || shown !== "music") && <TrackWaveform playing={playing} getPlaybackPosition={() => media.current?.currentTime ?? position} compact hideZoom hideHeading showRuler={quick} showLevelKey={quick} analysis={audioAnalysis} sourceUrl={audioUrl} position={position} duration={duration} passage={loop} onLoopChange={changeLoop} onSeek={seekPlayback} dynamicRange={dynamicRange} onDynamicRangeChange={updateDynamicRange} dynamicRangeDisabled={!dynamicsReady} placeholder={analysisFailed ? "Waveform unavailable" : "Preparing waveform…"}/>}
        {duration > 0 && <LoopToggle className="pt-tool pt-strip-loop" loop={loop} onToggle={toggleLoop}/>}
        <span className="pt-strip-time">{duration > 0 ? `${playbackClock(position)} / ${playbackClock(duration)}` : ""}</span>
      </div>
    </div>
    {(quick || shown !== "music") && volumeSlider}
    <div className="jb-dock">{songUrl && <SongVote url={songUrl}/>}{(quick || shown !== "music") && <JukeboxButton compact {...jukeboxFiles} selectedUrl={curatedMusic[selectedCuratedIndex]?.url} onPick={song=>{if(song.file)void loadAudio(song.file);else loadCurated(song.index);}}/>}
    <button type="button" className="pt-tool pt-random" disabled={!axisLoaded || (!playing && (!eqAvailable || preparingEq)) || !curatedMusic.length} onClick={playRandomCurated} title="Load and play a random song from the music library"><Shuffle size={16} aria-hidden="true"/>Random song</button></div>
  </div>;
  const playerBar = <div className="pt-dock" data-compact-seek={!quick}>
    {message && <p className="pt-message" role="status">{message}<button type="button" aria-label="Dismiss this message" onClick={() => setMessage("")}><X size={16} aria-hidden="true"/></button></p>}
    {transport}
  </div>;
  const exportDisclosure = localAutoEq ? "Downloads from this local AutoEq curve stay on this device. Saved EQs store filters without the source curve, and are not recorded for research." : "For participating listener accounts, curve downloads and Main EQ downloads in EQ TXT, Equalizer APO TXT and Easy Effects APO TXT for a public target are recorded for administrator-only research, and so are EQs saved to My Collection for one. Nothing is recorded for a private or imported target, or one still in review. These records include the selected target, adjusted curve, settings, exported file and, for EQ, the measurement name. Saved EQs name the headphones only if they came from the catalog. Other app presets and Channel Match downloads stay on this device. Admin and hidden test accounts save local tests. If you have not agreed to data sharing, downloads and saved EQs stay on this device and nothing is recorded. Music and raw headphone measurements stay on this device.";
  const savedNoteFor = (key: string) => savedKey === key && savedName ? <p className="pt-saved-note" role="status"><Check size={18} aria-hidden="true"/><span>{savedEarlier ? `Already in ${PERSONAL_AREA_TITLE} as` : `Kept in ${PERSONAL_AREA_TITLE} as`} <strong>{savedName}</strong>. <Link href="/shootout?tab=eqs" prefetch={false}>Open {PERSONAL_AREA_TITLE}</Link></span></p> : null;
  /** The tuning as it plays, for the one save and download panel on this page. */
  const currentEq = exactFit && {
    fit: exactFit,
    save: { label: soundMode === "saved" ? "Save as new EQ" : `Keep a copy in ${PERSONAL_AREA_TITLE}`, onSave: () => keepExact("save"), saved: savedNoteFor(exactKey) },
    exact: { onDownload: () => keepExact("download"), names: (settings: NameSettings) => [exportName(exactLabel(exactFit), "txt", settings)], matchFile: matchEnabled && activeMatch ? () => keepExact("match") : undefined,
      help: `Your filters and adjustments, without volume, loudness matching or dynamics. The preamp leaves room for any song, so the file can play a little quieter than here.${matchEnabled && activeMatch ? " For Equalizer APO, put the TXT and the matching WAV in the same folder." : ""} The other formats set the gain again to keep headroom.` },
  };
  const audioFileTypes = "audio/*,.wav,.mp3,.flac,.m4a,.ogg,.opus";
  /** Music files from this device, opened from the player options. */
  const musicChoices = <div className="pt-music-choices" id="pt-music-choices" ref={musicChooser}>
      <div className="pt-full-group" role="group" aria-label="Music sources">
        <div className="pt-music-actions">
          {advancedVisible && shown === "music" && <TuningMusicList {...jukeboxFiles} libraryIndex={selectedCuratedIndex} onLibrary={index => loadCurated(index)} onFile={file => void loadAudio(file)}/>}
          <label className="pt-btn pt-file-btn"><FileAudio size={14} aria-hidden="true"/><span><span className="pt-file-prefix">Audio </span>file</span><input aria-label="Audio file" type="file" accept={audioFileTypes} onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; void loadAudio(file); }}/></label>
          <label className="pt-btn pt-file-btn"><FolderOpen size={14} aria-hidden="true"/><span><span className="pt-file-prefix">Music </span>folder</span><input aria-label="Music folder" type="file" accept={audioFileTypes} multiple {...{ webkitdirectory: "" }} onChange={e => { loadFolder(e.target.files); e.target.value = ""; }}/></label>
        </div>
        {queue.length > 0 && <div className="pt-music-actions pt-music-folder">
          <button type="button" className="pt-btn" onClick={shuffleFolder}><Shuffle size={14} aria-hidden="true"/>Shuffle folder</button>
          <select aria-label="Choose a track from the folder" value={folderTrack} onChange={event => setFolderTrack(event.target.value)}>
            <option value="" disabled>Choose from {queue.length} tracks</option>
            {queueNames.map((name, index) => <option key={index} value={index}>{name}</option>)}
          </select>
          <button type="button" className="pt-btn" disabled={!folderTrack} onClick={() => void loadAudio(queue[Number(folderTrack)])}>Load track</button>
        </div>}
        <p className="pt-full-hint">Files play in this browser and stay on your device.</p>
      </div>
  </div>;
  const dynamicsNeedsPlay = !dynamicsReady && !dynamicsFailed && !playing;
  const dynamicsChanged = Math.abs(dynamicRange) >= .0001;
  /** Time, volume and dynamics in one row directly under the waveform. Volume drives the same Web Audio gain as before. */
  const waveBar = <div className="pt-wave-bar">
    {audioUrl && <div className="pt-wave-clock"><PlaybackTime position={position} duration={duration}/></div>}
    {volumeSlider}
    <button type="button" className="pt-chip-toggle pt-loudness-toggle" aria-pressed={matchLoudness} onClick={() => setMatchLoudness(value => !value)} title="Turns the louder sounds down so they play at about the same level. Nothing is made louder, and your tuning and exports are not changed."><Scale size={14} aria-hidden="true"/>Match loudness</button>
    <div className="pt-wave-dynamics" role="group" aria-label="Dynamics">
      <button type="button" className="pt-chip-toggle" aria-label="Dynamics: show or hide the adjustment slider" aria-pressed={dynamicSliderEnabled} aria-describedby={dynamicsNeedsPlay ? "pt-dynamics-play" : undefined} disabled={!dynamicsReady || !duration} onClick={() => {
        setDynamicSliderEnabled(value => !value);
        const tools = document.querySelector("#tuning-page .pt-playback-tools");
        if (tools && !dynamicSliderEnabled) requestAnimationFrame(() => {
          tools.querySelector(".pt-dynamics-range")?.scrollIntoView({ block: "nearest" });
        });
      }} title="Adjust the difference between quiet and loud moments"><AudioLines size={14} aria-hidden="true"/>Dynamics</button>
      {dynamicsChanged && <button type="button" className="pt-chip-toggle pt-chip-reset" aria-label="Reset track dynamics" title="Back to the original dynamics (0%)" disabled={!dynamicsReady} onClick={() => updateDynamicRange(0)}><RotateCcw size={13} aria-hidden="true"/>Reset · {dynamicRange > 0 ? "+" : ""}{Math.round(dynamicRange * 100)}%</button>}
    </div>
  </div>;
  const dockNotice = message && message !== awayMessage ? message : "";
  const dockSound = !eqOn ? bypassLabel : heardLabel;
  return <><main ref={shell} className="pt-shell" id="tuning-page" hidden={!visible}>
    <audio ref={media} crossOrigin="anonymous" preload="metadata" onLoadedMetadata={readTrack} onTimeUpdate={() => { const now = media.current?.currentTime || 0; setPosition(visible ? now : Math.floor(now)); }} onPlay={handleMediaPlay} onPause={() => setPlaying(false)} onEnded={handleMediaEnded} onError={() => { setTrackError("This track could not be played here."); }}/>
    {savedEqSharing.dialog}
    {storageNotice && <p role="status" className="pt-message">{storageNotice}</p>}
    {quick && <QuickAutoEq ranking={targetRanking} ready={axisLoaded} headphones={targetHeadphones} targetId={selected} ownTarget={quickOwnTarget} busy={(finalizing || refitting) && !early} making={finalizing && !!early} progress={finalProgress} message={finalizing || refitting ? "" : message}
      result={quickActive && quickVariants && measurement ? { variants: quickVariants, raw: measurement.points, target: preferenceCurve, headphones: setupHeadphones ?? "Your headphones", targetName: target.name, about: { ...exportAbout, tool: "Quick AutoEQ" }, match: activeMatch, fitter, limits: deviceLimits, isSaved: variant => savedVariant(presets, variant)?.name ?? "" } : null}
      replacesEdits={soundMode === "target" && tweaksChanged} onGenerate={generateAutoEq} onChange={() => { stop(); finalizeAbort.current?.abort(); setRefit(null); setEarlyFits(null); setQuickRun(null); }} pick={quickRun?.pick} onManualPick={pick => setQuickRun(run => run && { ...run, pick })} onPick={variant => setFitter({ method: variant.method, bands: variant.bands })}
      onSave={saveVariant} onCompare={stop} sampleRate={sampleRate} onSampleRate={changeQuickRate} onDownload={(file, variant) => void downloadText(file.filename, file.text, file.mime, variant, file.saveAs)} disclosure={exportDisclosure} advancedHref={TUNING_ROUTE} compare={compareSwitch} player={playerBar}/>}
    {advancedOpened && <div className="pt-content" hidden={!advancedVisible}>
      <header className="pt-top">
        <h1>Advanced Tuning</h1>
        {shown !== "sound" && (setupHeadphones || soundMode !== "stock") && <p className="pt-sound-now" title={[setupHeadphones, soundMode === "saved" ? savedEq?.name : target.name].filter(Boolean).join(" · ")}>
          <strong>{setupHeadphones || "No headphones chosen"}</strong><span>{soundMode === "saved" ? savedEq?.name || "No saved EQ chosen" : target.name}</span></p>}
        {!quick && compareSwitch}
        <button type="button" className="pt-instructions-button" aria-haspopup="dialog" aria-expanded={instructionsOpen} title="A first pass, then a guide to every control on this page" onClick={() => openInstructions(null)}><BookOpen size={16} aria-hidden="true"/>Instructions</button>
      </header>
      {setupOffer && <SetupOffer setup={setupOffer} onUse={() => takeSetup(setupOffer)} onDismiss={() => { setupSeen("advanced"); setSetupOffer(null); }}/>}
      {!quick && <AutoEqCurveStatus {...sourceCurves}/>}
      <section className="pt-desk" id="tuning-curve" aria-label="Tune by ear">
          <div className="pt-workspace" data-stage={shown}>
          <div className="pt-stage" id="pt-stage">
            <div className="pt-stage-head">
              <div className="pt-view-switch pt-stage-switch" role="group" aria-label="Advanced Tuning" data-arrow-keys="" onKeyDown={switchView}>
                {STAGE_TABS.map(tab => <button type="button" key={tab.id} data-tab={tab.id} aria-pressed={shown === tab.id} aria-controls={tab.id === "export" ? "tuning-export" : undefined} title={tab.title} aria-label={tab.label} onClick={() => showStage(tab.id)}>
                  <tab.icon size={16} aria-hidden="true"/>
                  {tab.id === "export" ? <span><span className="pt-save-prefix">Save &amp; </span>Export</span> : tab.label}
                </button>)}
              </div>
              <div className="pt-graph-tools">
                <div className="pt-editor-actions">{historyControls("Tuning history")}</div>
                <button type="button" className="pt-link-button pt-jump" aria-controls="tuning-edit" onClick={() => showPanel(panel, true)}>Controls<ChevronDown size={16} aria-hidden="true"/></button>
              {shown === "graph" && <Popover.Root>
                <Popover.Trigger className="pt-axis-button" title="Graph display"><SlidersHorizontal size={14} aria-hidden="true"/>Graph display</Popover.Trigger>
                <Popover.Portal>
                  <Popover.Positioner className="pt-axis-positioner" align="end" sideOffset={8} collisionPadding={12}>
                    <Popover.Popup className="pt-axis-panel">
                      <Popover.Title className="pt-visually-hidden">Graph display</Popover.Title>
                      <div className="pt-axis-fields">
                        <AxisField label="Frequency start" unit="Hz" value={axis.freqMin} min={20} max={10000} step={10} onCommit={hz => setAxis(current => ({ ...current, freqMin: Math.min(current.freqMax / 1.25, Math.max(20, hz)) }))}/>
                        <AxisField label="Frequency end" unit="Hz" value={axis.freqMax} min={40} max={MAX_VIEW_HZ} step={10} onCommit={hz => setAxis(current => ({ ...current, freqMax: Math.max(current.freqMin * 1.25, Math.min(MAX_VIEW_HZ, hz)) }))}/>
                        <AxisField label="Bottom" unit="dB" value={axis.dbMin - unitOffset} min={-20 - unitOffset} max={110 - unitOffset} step={1} disabled={axis.autoDb} onCommit={db => setAxis(current => ({ ...current, dbMin: Math.min(current.dbMax - 5, Math.max(-20, db + unitOffset)) }))}/>
                        <AxisField label="Top" unit="dB" value={axis.dbMax - unitOffset} min={-unitOffset} max={120 - unitOffset} step={1} disabled={axis.autoDb} onCommit={db => setAxis(current => ({ ...current, dbMax: Math.max(current.dbMin + 5, Math.min(120, db + unitOffset)) }))}/>
                        <AxisField label="Width" unit="%" value={axis.width} min={65} max={100} step={1} onCommit={width => setAxis(current => ({ ...current, width: Math.max(65, Math.min(100, width)) }))}/>
                        <AxisField label="Height · 0 = auto" unit="px" value={axis.height} min={0} max={520} step={10} onCommit={height => setAxis(current => ({ ...current, height: Math.max(0, Math.min(520, height)) }))}/>
                      </div>
                      <div className="pt-axis-actions">
                        <label><input type="checkbox" checked={axis.autoDb} onChange={e => setAxis(current => ({ ...current, autoDb: e.target.checked }))}/>Auto-fit dB to curve</label>
                        <label><input type="checkbox" checked={!!axis.dragBands} onChange={e => setAxis(current => ({ ...current, dragBands: e.target.checked }))}/>Drag whole bands</label>
                        <label className="pt-align-toggle">
                          <input type="checkbox" checked={axis.alignPrediction} onChange={event => setAlignPrediction(event.target.checked)}
                            disabled={!measurement || soundMode === "saved" && !savedEq?.target?.points.length}/>
                          Align prediction to target
                        </label>
                        <button type="button" onClick={() => setAxis(current => ({ ...defaultAxis, alignPrediction: current.alignPrediction }))}>Reset view</button>
                      </div>
          <details className="pt-help-details pt-curve-help"><summary>About the curves on this graph</summary>
          <div className="pt-response-note">
            {!measurement ? <p>{soundMode === "saved" ? "Choose a saved EQ with a linked headphone measurement to see the headphone curves." : "Choose a headphone measurement to see the headphone curves."}</p> : <>
              <p><strong>Raw measurement</strong> shows the measurement before EQ.</p>
              <p><strong>Predicted EQ</strong> {preparingEq ? "will appear when the filters are ready." : "estimates the result on your headphones and follows the EQ switch."}</p>
              {matchEnabled && activeMatch && <p>The prediction includes channel matching. Paired measurements show the left and right average.</p>}
              <p>Alignment shifts the prediction to the target’s midrange level on the graph. Turn it off to show the EQ gain relative to the raw headphones.</p>
            </>}
            <p><strong>Your curve</strong> shows your tuning settings.{measurement && " The graph excludes playback volume and loudness matching."}</p>
            <p>The gray line is where you started. Your changes add to it, and <strong>{startLabel}</strong> at the top plays it without them.</p>
            {soundMode === "saved" && savedEq && !savedEq.target && <p>This saved EQ has no stored target curve.</p>}
          </div>
          </details>
                    </Popover.Popup>
                  </Popover.Positioner>
                </Popover.Portal>
              </Popover.Root>}
              </div>
            </div>
          <div className="pt-chart-column" hidden={shown !== "graph"}>
          {preparingEq && <div className="pt-generating" role="status"><span>Generating AutoEQ for {target.name}…</span><i aria-hidden="true"/></div>}
          <CurveChart mode={view} points={normalized} playingLabel={!eqOn ? eqAvailable && tweaksChanged ? "EQ off" : undefined : comparing && tweaksChanged ? startLabel : auditionSlot ? heardLabel : undefined} playingSettings={eqOn ? auditionSlot?.settings ?? null : soundMode === "stock" ? null : undefined} curveBase={soundMode === "target" ? undefined : responsePlot?.base} overlays={responseOverlays} saved={soundMode === "saved"} editable={!controlsDisabled} idleNote={editLocked ? `Editing is paused while ${heardLabel} plays` : undefined} settings={settings} expanded={expanded} axis={axis} sampleRate={previewRate} relativeDb={!!unitOffset} baselineLabel={soundMode === "stock" ? (measurement ? "Stock headphones" : "No EQ · 0 dB change") : undefined} analyser={analyser} playing={playing && advancedVisible && shown === "graph"} onBandSelect={setActiveBand} selectedGraphBand={selectedGraphBand} selectedFocusHz={selectedFocusHz} onFocusSelection={selectFocusedFilter} onGraphBandChange={setSelectedGraphBand} onWheelQ={adjustQFromWheel} onFocusedChange={(filter, previousHz) => changeFocusedFilter(filter, false, previousHz)} onDragStart={beginGesture} onDrag={(key,value) => { set(key,value); const index = GAIN_CONTROLS.findIndex(control => control.key === key); if (index >= 0) setActiveBand(index); }} onDragEnd={endGesture}/>
          </div>
          <section className="pt-playback-tools pt-unified-player" id="tuning-playback-tools" role="group" aria-label="Music and listening options" hidden={shown !== "music"} tabIndex={-1}>
            <div className="pt-player-row">
              {musicChoices}
            </div>
            <div className="pt-full" id="pt-playback-full" role="group" aria-label="Waveform and level" hidden={shown !== "music"}>{advancedVisible && shown === "music" && <>
              {audioUrl ? <div className={`pt-playback-deck${playing ? " is-playing" : ""}`}>
                <TrackWaveform key={audioUrl} failed={analysisFailed || !!trackError} playing={playing && visible} getPlaybackPosition={()=>media.current?.currentTime??position} compact hideZoom zoom={waveZoom} onZoom={setWaveZoom} analysis={audioAnalysis} sourceUrl={audioUrl} position={position} duration={duration} passage={loop} onLoopChange={changeLoop} onSeek={seekPlayback} dynamicRange={dynamicRange} onDynamicRangeChange={updateDynamicRange} dynamicSliderEnabled={dynamicSliderEnabled} dynamicRangeDisabled={!dynamicsReady} placeholder={trackError ? "No waveform for this track" : analysisFailed ? "No waveform for this track. It can still play." : "Reading the waveform…"}/>
              </div> : <p className="pt-full-hint">Choose a song in Jukebox or open a file.</p>}
              <div className="pt-loop-row">
              <LoopToggle className="pt-tool pt-loop-toggle" loop={loop} disabled={!audioUrl} onToggle={toggleLoop}/>
              {loop && <div className="pt-loop-bounds" role="group" aria-label="Loop passage range">
                <SecondsField label="Start" value={loop.start} min={0} max={Math.max(0, loop.end - loopLeast)} onCommit={start => changeLoop({ start, end: loop.end })}/>
                <SecondsField label="End" value={loop.end} min={loop.start + loopLeast} max={duration > 0 ? duration : undefined} onCommit={end => changeLoop({ start: loop.start, end })}/>
                <output aria-label="Loop length">{(loop.end - loop.start).toFixed(1)} s</output>
                <button type="button" title="Move the loop start to the playhead" onClick={() => loopBoundHere("start")}>Start here</button>
                <button type="button" title="Move the loop end to the playhead" onClick={() => loopBoundHere("end")}>End here</button>
              </div>}
              <div className="pt-zoom" role="group" aria-label="Waveform zoom" hidden={!audioUrl}>
                <button type="button" aria-label="Zoom out of the waveform" disabled={!audioAnalysis || waveZoom <= 1} onClick={() => setWaveZoom(zoom => Math.max(1, zoom / 2))}>−</button>
                <output aria-label="Waveform zoom level">{Number(waveZoom.toFixed(1))}×</output>
                <button type="button" aria-label="Zoom in to the waveform" disabled={!audioAnalysis || waveZoom >= 8} onClick={() => setWaveZoom(zoom => Math.min(8, zoom * 2))}>+</button>
              </div>
              </div>
              {waveBar}
              {dynamicsNeedsPlay && <p className="pt-dynamics-note" id="pt-dynamics-play">{audioUrl ? "Press Play to enable dynamics." : "Choose a song and press Play to enable dynamics."}</p>}
              {dynamicsFailed && <p className="pt-dynamics-note" role="status">Dynamics unavailable. You can still play music with EQ.</p>}
              {dynamicSliderEnabled && <label className="pt-dynamics-range">
                Compress
                <input type="range" min={-100} max={100} step={1} value={Math.round(dynamicRange*100)}
                  aria-label="Dynamics amount" aria-valuetext={dynamicRange === 0 ? "Original" : (dynamicRange > 0 ? "Expand " : "Compress ") + Math.round(Math.abs(dynamicRange)*100) + "%"}
                  onChange={e => updateDynamicRange(Number(e.target.value)/100)}/>
                Expand
              </label>}
              {dynamicsChanged && <div className="pt-dynamics-change">
                <span>{dynamicRange > 0 ? "Expansion lowers quiet passages." : "Compression reduces peaks and adds gain."}</span>
                {playing && <span>Live gain <output aria-live="off" ref={dynamicsMeter}>…</output></span>}
              </div>}
              <div className="pt-wave-notes">
              {audioUrl && <p className="pt-full-track"><strong>{audioName}</strong><span>{trackSource}</span></p>}
              <p className="pt-active-sound" role="status">{eqOn ? soundMode === "stock" ? "Stock headphones with your adjustments" : soundMode === "saved" ? `Saved EQ: ${savedEq?.name}` : `Target: ${target.name}${measurement ? ` · ${measurement.name}` : " · choose headphones to apply this target"}` : bypassLabel}{soundMode === "saved" && tweaksChanged ? " · edited, not saved" : ""}{comparing ? " · without your adjustments" : auditionSlot ? ` · playing ${heardLabel}` : ""}{matchEnabled && activeMatch ? " · channel match on" : ""}{matchLoudness && eqOn ? " · loudness match on" : ""}{loop ? " · looping a passage" : ""}{preparingEq ? " · preparing EQ…" : ""}</p>
              <p className="pt-playback-shortcut"><kbd>Space</kbd> play or pause, <kbd>←</kbd> <kbd>→</kbd> step back or forward</p>
              </div>
            </>}</div>
          </section>
            <section className="pt-sound-setup" id="tuning-headphones" aria-label="Headphones and starting sound" hidden={shown !== "sound"}>
          {soundMode === "saved" && !!presetId && !savedEq && <p role="status">{changedSaved ? "The selected saved EQ has changed. " : "This draft’s saved EQ is missing. Restore it or choose another EQ to resume."}
            {changedSaved && <button type="button" className="pt-btn" onClick={() => pinInput(savedPinKey, savedSignature)}>Use updated EQ</button>}</p>}
          <div className="pt-sound-body" id="pt-sound-body">{!measurement && soundMode !== "saved" && <p className="pt-quick-hint"><strong>Want it done for you?</strong> <Link href={`${TUNING_ROUTE}/quick`} prefetch={false}>Quick AutoEQ</Link> matches your headphones to a target. You can adjust it here afterwards.</p>}<SoundSetup allowStock mode={soundMode} onMode={changeSoundMode} presets={presets} presetId={presetId} onPreset={chooseSavedEq}
            headphones={<div className="shootout-content pt-headphones"><HeadphonePicker tuningSearch rows={measurements} selectedId={measurementId} headphoneType={headphoneType} onType={type => { if (type !== headphoneType) { setHeadphoneType(type); clearMeasurement(); } }} onSelect={chooseMeasurement} onClear={clearMeasurement} onImport={importMeasurement} onUpload={() => { setEditId(null); setManagerOpen(true); }} onEdit={id => { setEditId(id); setManagerOpen(true); }} onDelete={deleteMeasurement} responsiveUploadLabel/></div>}
            target={<>
              {missingTarget && <p role="status">{changedTarget ? "The target now has a different curve. " : "This draft’s target is unavailable. Reimport the original curve or select a new starting target to resume."}
                {changedTarget && <button type="button" className="pt-btn" onClick={() => pinInput(targetPinKey,targetSignature)}>Use updated target</button>}</p>}
              <RecommendedStarts type={headphoneType ?? "ie"} targets={targets} selected={selected} onSelect={changeTarget}/>
              {catalogFailed && <p role="status">The shared target catalog could not be loaded. Local targets remain available. <button type="button" className="pt-btn" onClick={() => setCatalogRequest(value => value + 1)}>Retry catalog</button></p>}
              <TuningTargetPicker ranking={targetRanking} measurementId={measurement?.id} targets={targetOptions} selected={selectedTargetOption} onSelect={changeTarget}/>
              <div className="pt-target-actions">
                <label className="pt-import" title="Import a target CSV or TXT"><Upload size={15} aria-hidden="true"/><span>Import</span><input type="file" aria-label="Import a target CSV or TXT" accept=".csv,.txt,text/plain,text/csv" onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; void loadCurve(file); }}/></label>
                <TargetCurveDownloads key={selectedTarget.id} target={selectedTarget}/>
                <a href="/curve-credits#autoeq-library">Sources and credits</a>
              </div>
              <p>{measurement ? `Fitted for ${measurement.name}.` : "Choose your headphones to hear this target applied to their measurement."}</p>
            </>}>
            {changedMeasurement && <p role="status">This draft’s headphone measurement has changed or is missing. Choose a measurement to resume. {candidateMeasurement && <button type="button" className="pt-btn" onClick={() => chooseMeasurement(candidateMeasurement.id)}>Use updated measurement</button>}</p>}
            {soundMode === "saved" && savedEq && !measurement && <p className="sound-state">{savedEq.measurementId ? "The linked headphone measurement is unavailable in this browser. Saved filters still work; raw and predicted headphone overlays need that measurement." : "This EQ has no linked headphone measurement. Saved filters still work; headphone response overlays are unavailable."}</p>}
          </SoundSetup></div>
          {managerOpen && <div className="pt-manager"><button type="button" className="pt-reset" onClick={() => setManagerOpen(false)}>Close measurement editor</button><div className="shootout-content"><MeasurementManager key={editId || "new"} rows={measurements} selectedId={measurementId} editId={editId} onAdd={row => { measurementsLatest.current.addMeasurement(row); setManagerOpen(false); }} onUpdate={row => { measurementsLatest.current.updateMeasurement(row); setManagerOpen(false); }} onDelete={deleteMeasurement} onSelect={chooseMeasurement}/></div></div>}
            </section>
        <section className="pt-finalize" id="tuning-export" aria-label="Save and export" hidden={shown !== "export"} tabIndex={-1}>
          <header className="pt-finalize-intro" id="device-eq">
            <div>
              <h2 id="tuning-eq-results" ref={resultsHeading} tabIndex={-1}>{soundMode === "target" && finalized ? `EQ results for ${measurement?.name}` : "Save & Export"}</h2>
              <p>{soundMode !== "target" ? "Save the sound you hear, or download it for an app or device."
                : finalized ? `Fitted for ${sampleRateLabel(sampleRate)}. ${finalized.saved ? "Kept in this browser for this setup." : "Kept in this tab only, because browser storage is unavailable."}`
                : previousResults ? "Your sound, headphones or sample rate changed. Generate the EQs again to see fits for it."
                : "Generate fits for your device’s filter limit, or keep your current EQ as it is."}</p>
              {soundMode === "target" && !measurement?.points?.length && <p id="pt-finalize-requirement" className="pt-finalize-requirement">Requires a headphone measurement.</p>}
            </div>
            {soundMode === "target" ? <div className="pt-finalize-action">
              <button ref={finalizeButton} type="button" className={finalized ? "pt-btn pt-finalize-again" : "pt-finalize-button"}
                disabled={finalizing || missingTarget || !sourceCurves.ready} aria-describedby={!measurement?.points?.length ? "pt-finalize-requirement" : undefined}
                onClick={() => {
                  if (!measurement?.points?.length) {
                    setMessage("Choose a headphone measurement to generate EQ filters.");
                    openSetup(true);
                    return;
                  }
                  void finalizeCurve();
                }}>
                {finalizing ? `Generating EQ ${finalProgress} / ${WEB_FIT_CANDIDATE_COUNT}…` : finalized ? "Regenerate EQ" : "Generate My EQ"}
              </button>
              {finalizing && <progress className="pt-finalize-progress" max={WEB_FIT_CANDIDATE_COUNT} value={finalProgress} aria-label="Generating EQ choices"/>}
            </div> : <button type="button" className="pt-btn" onClick={() => openSetup(true)}>Choose a target to generate fits</button>}
          </header>
          <details className="pt-finalize-note pt-fit-settings">
            <summary>Filter limits{soundMode === "target" || activeMatch ? " and sample rate" : ""}<span>{deviceLimits.mainBands === MAX_MAIN_EQ_BANDS ? `${deviceLimits.mainBands} or more` : deviceLimits.mainBands} filters · Channel Match {deviceLimits.channelBands ? `${deviceLimits.channelBands} each L/R` : "off"}{soundMode === "target" || activeMatch ? ` · ${sampleRateLabel(sampleRate)}` : ""}</span></summary>
            <EqDeviceLimitFields limits={deviceLimits} onChange={changeLimits}/>
            {(soundMode === "target" || activeMatch) && <EqSampleRateField value={sampleRate} onChange={changeSampleRate}/>}
          </details>
          <div id="tuning-saved">{soundMode === "target" && finalized && advancedVisible && shown === "export"
            ? <EqCandidateResults tuning key={deviceLimits.mainBands} limits={deviceLimits} comparisonContext={{headphones:measurement?.device || measurement?.name || "Selected headphones",target:target.name}} channelMatch={matchEnabled?activeMatch:undefined} availableMatch={activeMatch} matchPriority={matchPriority} onCompare={stop}
              variants={finalized.variants} raw={measurement!.points} target={preferenceCurve} current={currentEq}
              exportBase={variant=>`preference-${variant.bands}band-${variant.method}${variant.reducedBoost ? "-reduced-boost" : ""}`}
              alignment={{ enabled: axis.alignPrediction, onChange: setAlignPrediction }}
              about={exportAbout} onDownload={(file,variant)=>void downloadText(file.filename,file.text,file.mime,variant,file.saveAs)} savesLocally={localAutoEq} onSave={saveVariant} savedNote={variant => savedNoteFor(variantKey(variant))}/>
            : (currentEq || activeMatch) && <EqExportControls key={currentEq ? "eq" : "match"} title={currentEq ? "Current EQ" : "Channel Match"} basename="current-eq" about={exportAbout} fit={currentEq?.fit} exact={currentEq?.exact} save={currentEq?.save} sampleRate={sampleRate}
              limits={deviceLimits} match={activeMatch} matchName={matchHeadphone} matchPriority={matchPriority} savesLocally/>}</div>
          {exactIssue && <p className="pt-finalize-hint">Current EQ: {exactIssue}</p>}
          <div className="pt-keep">
          <details className="pt-match-download" id="tuning-channel-match">
            <summary>Channel Match<span>{activeMatch ? `${matchEnabled ? "On" : "Off"} · ${channelMatchSource(activeMatch)}` : "Needs left and right measurements"}</span></summary>
            {activeMatch ? <>
              <p>Turn it on or off at the top of Advanced Tuning. For its editable filters, pick an app or device format above and set What to include to Channel Match only.</p>
              <div className="pt-match-formats">
                <button type="button" onClick={downloadMatch} aria-describedby="pt-match-wav-help">Download WAV (FIR)</button>
                <p id="pt-match-wav-help">Load this {sampleRateLabel(sampleRate)} stereo impulse into a convolver to apply the full match to your music. It adds about {Math.round(CHANNEL_MATCH_DELAY_FRAMES / sampleRate * 1000)} ms of delay.</p>
              </div>
            </> : <div className="pt-match-heading">
              <span>Evens out the left and right sides. It needs separate left and right measurements, or a match preset.</span>
              <button type="button" className="pt-link-button" onClick={() => openSetup(true)}>Choose headphones</button>
            </div>}
            {activeMatch?.channelMatchMode !== "custom" && activeMatch?.leftPoints && activeMatch.rightPoints && deviceLimits.channelBands > 0 &&
              <ChannelMatchOptions match={activeMatch} bands={deviceLimits.channelBands} sampleRate={sampleRate} priority={matchPriority} onChange={setMatchPriority}/>}
            <Link href="/shootout?tab=eqs#channel-matches" prefetch={false} className="pt-nav-link">Saved channel matches</Link>
          </details>
            {soundMode === "target" && <div className="pt-curve-downloads">
              <h3>Target curves</h3>
              <div className="pt-export-downloads" role="group" aria-label="Target curve downloads" aria-describedby="pt-export-disclosure">
                {(["original-target", "preference-target"] as const).map(kind => <Menu.Root key={kind} modal={false}>
                  <Menu.Trigger disabled={missingTarget || !sourceCurves.ready} className={`pt-download-button ${kind}`}>
                    <Download size={15} aria-hidden="true"/>
                    {kind === "original-target" ? "Download original target" : "Download preference target"}
                    <ChevronDown size={14} aria-hidden="true"/>
                  </Menu.Trigger>
                  <Menu.Portal>
                    <Menu.Positioner className="pt-menu-positioner" align="end" sideOffset={5}>
                      <Menu.Popup className="pt-option-menu">
                        <Menu.Item onClick={() => void downloadTargetCurve(kind, "csv")}>CSV</Menu.Item>
                        <Menu.Item onClick={() => void downloadTargetCurve(kind, "txt")}>TXT</Menu.Item>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.Root>)}
              </div>
              <p id="pt-export-disclosure" className="pt-export-disclosure">{exportDisclosure}</p>
            </div>}
            {snapshotScope ? <div className="pt-snapshot-card" id="save-snapshots" ref={snapshotGroup} role="group" aria-label="Tuning snapshots">
            <div className="pt-snapshot-head">
              <h2>Snapshots</h2>
              <span>{snapshots.length === 0 ? "Save up to 3 versions and switch between them" : `${snapshots.length} of ${SLOT_IDS.length} slots used`}</span>
              {snapshots.length > 0 && <button type="button" className="pt-link-button pt-disclosure" aria-expanded={snapshotsOpen} aria-controls="pt-snapshot-manage" onClick={() => setSnapshotsOpen(open => !open)}>{snapshotsOpen ? "Close manager" : "Manage snapshots"}<ChevronDown size={13} aria-hidden="true"/></button>}
            </div>
            <div className="pt-slot-row" role="group" aria-label="Saved snapshots of your tuning">
              {snapshots.map(row => <button type="button" key={row.slot} className="pt-slot" aria-pressed={heardKey === row.slot} disabled={!eqAvailable} aria-label={`Listen to snapshot ${row.slot}${row.name === `Snapshot ${row.slot}` ? "" : `, ${row.name}`}`} title={`Listen to ${row.name}`} onClick={() => hear(row.slot)}><b aria-hidden="true">{row.slot}</b>{row.name !== `Snapshot ${row.slot}` && <span>{row.name}</span>}</button>)}
              {freeSlot && <button type="button" className="pt-chip-toggle pt-snapshot-save" aria-label={`Save tuning snapshot in slot ${freeSlot}`} title={`Keeps a copy of your current adjustments in slot ${freeSlot}. Your tuning and its undo history are not changed.`} onClick={() => saveSnapshot()}>Save tuning snapshot</button>}
            </div>
            <p className="pt-snapshot-status" role="status">{snapshotNote.scope === snapshotScope ? snapshotNote.text : ""}</p>
            <div className="pt-snapshots" id="pt-snapshot-manage" hidden={!snapshotsOpen || snapshots.length === 0}>
              {snapshots.map(row => <div className="pt-snapshot" key={row.slot} data-active={heardKey === row.slot}>
                <b aria-hidden="true">{row.slot}</b>
                <input type="text" id={`pt-snapshot-name-${row.slot}`} key={row.name} defaultValue={row.name} maxLength={SNAPSHOT_NAME_LIMIT} autoComplete="off" aria-label={`Name of snapshot ${row.slot}`} aria-describedby={namingSlot === row.slot ? "pt-snapshot-naming" : undefined}
                  onKeyDown={event => {
                    // Enter keeps the name and moves on to the snapshot's actions; Escape puts the old name back.
                    if (event.key === "Enter") { event.preventDefault(); const next = event.currentTarget.closest(".pt-snapshot")?.querySelector("button"); if (next) next.focus(); else event.currentTarget.blur(); }
                    else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); event.currentTarget.value = row.name; event.currentTarget.blur(); }
                  }}
                  onBlur={event => renameSnapshot(row.slot, event.currentTarget.value)}/>
                {namingSlot === row.slot && <p className="pt-snapshot-naming" id="pt-snapshot-naming">Type a name of up to {SNAPSHOT_NAME_LIMIT} characters and press Enter, or leave it as it is.</p>}
                <div className="pt-snapshot-actions">
                  <button type="button" className="pt-link-button" disabled={!eqAvailable} aria-pressed={heardKey === row.slot} aria-label={`Listen to snapshot ${row.slot}`} title="Plays this snapshot in place of your tuning. Editing is paused while it plays." onClick={() => hear(heardKey === row.slot ? "live" : row.slot)}>{heardKey === row.slot ? "Stop listening" : "Listen"}</button>
                  <button type="button" className="pt-link-button pt-apply" aria-label={`Apply snapshot ${row.slot} to tuning`} title="Copies this snapshot into your tuning as one edit. Undo brings back the previous tuning." onClick={() => applySnapshot(row)}>Apply to tuning</button>
                  <button type="button" className="pt-link-button" aria-label={`Replace snapshot ${row.slot} with your current tuning`} title="Overwrites this snapshot with your current tuning and keeps its name." onClick={() => saveSnapshot(row.slot)}>Replace</button>
                  <button type="button" className="pt-link-button pt-danger" aria-label={`Remove snapshot ${row.slot}`} title="Deletes this snapshot and frees its slot." onClick={() => removeSnapshot(row.slot)}><Trash2 size={12} aria-hidden="true"/>Remove</button>
                </div>
              </div>)}
              <ul className="pt-snapshot-legend">
                <li><strong>Listen</strong> plays a snapshot in place of your tuning. Editing is paused while it plays, so nothing changes by accident. Choose Your adjustments to carry on.</li>
                <li><strong>Apply to tuning</strong> copies the snapshot’s settings into your tuning as one edit. Undo brings back what you had.</li>
                <li><strong>Replace</strong> overwrites the snapshot with your current tuning and keeps its name. <strong>Remove</strong> deletes it and frees the slot. Neither can be undone.</li>
                <li>The three slots (A, B and C) are kept in this browser only, separately for each starting sound. Choosing another target, headphones or saved EQ shows that sound’s own snapshots.</li>
              </ul>
              <button type="button" className="pt-link-button pt-help-button" aria-haspopup="dialog" onClick={() => openInstructions("snapshots")}><BookOpen size={13} aria-hidden="true"/>More about snapshots</button>
            </div>
            </div> : <p className="pt-listen-note">Choose a saved EQ to save and compare snapshots.</p>}
            {soundMode === "saved" && <p className="pt-fit-status">{fitStatus} · {savedEq?.fitter ? fitterLabel(savedEq.fitter) : "fitter unrecorded"} · {savedEq?.filters.length ?? 0} stored filters{tweaksChanged ? " and your adjustments" : ""}</p>}
            {soundMode === "target" && <FitterControls advanced value={fitter} defaultValue={defaultFitter} onChange={setFitter} onDefault={saveDefault} notice={fitterNotice} status={fitStatus}/>}
          {soundMode === "saved" && savedEq && <p className="pt-compare-link"><a href={blindEqHref(savedEq.id)}>A/B EQs</a><span>Start with this saved EQ and pick a second.</span></p>}
          </div>
        </section>
          </div>
          <WorkspaceDivider/>
          <section className="pt-panel" aria-label="Tuning controls">
            <div className="pt-panel-scroll" data-panel={panel}>
            {editLocked && <p className="pt-limit-note pt-lock-note" role="status">Editing is paused while {heardLabel} plays, so the snapshot and your tuning both stay as they are. <span className="pt-note-actions"><button type="button" className="pt-link-button" onClick={() => listenTo("live")}>Back to your adjustments</button><button type="button" className="pt-link-button" onClick={() => auditionSlot && applySnapshot(auditionSlot)}>Apply to tuning</button></span></p>}
            <section className="pt-panel-block pt-edit-card" id="tuning-edit" aria-label="Edit EQ">
              <div className="pt-view-switch" role="group" aria-label="Editing view" data-arrow-keys="" onKeyDown={switchView}>
                {PANEL_TABS.map(tab => <button type="button" key={tab.id} data-tab={tab.id} aria-pressed={panel === tab.id} aria-controls="pt-edit-controls" title={tab.title} onClick={() => showPanel(tab.id)}><tab.icon size={16} aria-hidden="true"/>{tab.label}{tab.id === "filters" && settings.focused.length > 0 && <span aria-hidden="true">{bandCount}</span>}</button>)}
              </div>
            {panel === "wheel" && <fieldset className="pt-tone-controls" id="pt-edit-controls">
              <legend className="pt-visually-hidden">Sound wheel</legend>
              <LoadPart name="The sound wheel" load={loadSoundWheel} loading={<p className="pt-wheel-loading">Loading the sound wheel…</p>} props={{ bass: settings.bass, ear: settings.ear, treble: settings.treble, pins: wheelPins, startMark: wheelStartMark,
                startName: wheelStartMark ? TONE_LANDMARKS[wheelStartMark].label : soundMode === "target" ? target.name : soundMode === "saved" ? savedEq?.name ?? "Saved EQ" : "Stock headphones",
                note: wheelStart.length ? undefined : <>See where YinYang EQ, PEQdB Diamond and Harman sit on this wheel. <button type="button" className="pt-link-button" onClick={() => openSetup(true)}>Choose your headphones</button></>, disabled: controlsDisabled, onBegin: beginGesture, onEnd: endGesture,
                onChange: gains => { const current = editRef.current; applyEdit({ ...current, settings: { ...current.settings, ...gains } }); } }}/>
            </fieldset>}
            {panel === "sliders" && <fieldset className="pt-tone-controls" id="pt-edit-controls">
              <legend className="pt-visually-hidden">Added tuning adjustments</legend>
              <p className="pt-tone-intro">Select a band name to edit its shape, frequency (Hz) or Q.</p>
              <div className="pt-faders" id="pt-tone-bands">{GAIN_CONTROLS.map((control, index) => {
                const band = BANDS[index], filter = filters[index], name = BANDS[index].name;
                const limit = expanded ? EXPANDED_GAIN_LIMIT : control.limit, value = settings[control.key];
                return <div className="pt-tone-row" key={control.key} data-tone-band={control.key} data-active={activeBand === index} title={control.hint} style={{ color: bandColor(band) }}>
                  <BandButton name={name} filter={filter} disabled={controlsDisabled} onSelect={() => selectBand(index)}
                    onShape={type => changeFilterType(control.key, type)} onFrequency={hz => set(`${control.key}Hz`, hz)} onQ={q => set(`${control.key}Q`, q)}
                    onReset={() => {
                      const current = editRef.current, key = control.key;
                      applyEdit({ ...current, settings: { ...current.settings, [`${key}Hz`]: defaults[`${key}Hz`],
                        [`${key}Type`]: defaults[`${key}Type`], [`${key}Q`]: defaults[`${key}Q`] } });
                    }}/>
                  <div className="pt-tone-track">
                    <span aria-hidden="true">+{limit}</span>
                    <input className="pt-tone-slider" type="range" aria-orientation="vertical" disabled={controlsDisabled} min={-limit} max={limit}
                      step={TONE_GAIN_STEP} value={value} aria-label={`${name} gain`} style={{ "--pt-at": `${50 + value / limit * 50}%` } as import("react").CSSProperties}
                      aria-valuetext={`${value} decibels; ${FILTER_RELATION[filter.type].toLowerCase()} ${filter.hz} hertz`}
                      onPointerDown={event => startToneSliderDrag(event, index)} onPointerMove={moveToneSliderDrag}
                      onPointerUp={finishToneSliderDrag} onPointerCancel={finishToneSliderDrag} onLostPointerCapture={finishToneSliderDrag}
                      onFocus={() => selectBand(index)} onBlur={() => { if (!toneSliderDrag.current) endGesture(); }}
                      onKeyDown={event => { if (!toneSliderDrag.current && SLIDER_KEYS.has(event.key)) beginGesture(); }}
                      onKeyUp={event => { if (!toneSliderDrag.current && SLIDER_KEYS.has(event.key)) endGesture(); }}
                      onChange={event => set(control.key, Number(event.target.value))}/>
                    <span aria-hidden="true">−{limit}</span>
                  </div>
                  <ToneGainField name={name} value={value} limit={limit} disabled={controlsDisabled} onSelect={() => selectBand(index)} onCommit={gain => set(control.key, gain)} onStepStart={beginGesture} onStepEnd={endGesture}/>
                </div>;
              })}</div>
              <div className="pt-tone-more">
                <p className="pt-tone-intro"><strong>{BANDS[activeBand].name}</strong> {FILTER_SHAPE[filters[activeBand].type]} · {FILTER_RELATION[filters[activeBand].type].toLowerCase()} {formatHzWithUnit(filters[activeBand].hz)}</p>
                <label className="pt-range-toggle" title="Allow every gain to reach ±20 dB"><input type="checkbox" checked={expanded} disabled={editLocked} onChange={toggleExpanded}/>±20 dB range</label>
              </div>
              {!controlsDisabled && !expanded && Math.abs(settings[GAIN_CONTROLS[activeBand].key]) >= GAIN_CONTROLS[activeBand].limit && <p className="pt-limit-note" role="status">{BANDS[activeBand].name} is at its ±{GAIN_CONTROLS[activeBand].limit} dB limit. <button type="button" className="pt-link-button" onClick={toggleExpanded}>Allow ±20 dB</button></p>}
            </fieldset>}
            {panel === "filters" && <fieldset className="pt-filter-editors" id="pt-edit-controls" disabled={controlsDisabled}>
              <legend className="pt-visually-hidden">Edit tuning filters</legend>
              {soundMode === "target" && <div className="pt-fit-choice">
                <label>AutoEQ fitter
                  <select aria-label="AutoEQ fitter" value={fitter.method} onChange={event => {
                    const method = fitChoices(fitter.method).find(item => item === event.target.value);
                    if (method) setFitter({ ...fitter, method });
                  }}>
                    {fitChoices(fitter.method).map(method => <option key={method} value={method}>{fitterNames[method]}</option>)}
                  </select>
                </label>
                <label>Band limit
                  <select aria-label="AutoEQ band limit" value={fitter.bands} onChange={event => {
                    const bands = FIT_BANDS.find(item => item === Number(event.target.value));
                    if (bands) setFitter({ ...fitter, bands });
                  }}>
                    {FIT_BANDS.map(bands => <option key={bands}>{bands}</option>)}
                  </select>
                </label>
              </div>}
              <div className="pt-panel-title"><h2>PEQ · {bandCount}/{BAND_LIMIT}</h2><label className="pt-range-toggle"><input type="checkbox" checked={expanded} onChange={toggleExpanded}/>±20 dB</label>
                <button type="button" className="pt-btn" ref={addBandButton} disabled={bandCount >= BAND_LIMIT} onClick={addBand}>Add band</button>
              </div>
              <div className="pt-fx">
                <div className="pt-fx-head" aria-hidden="true"><span>Band</span><span>Shape</span><span>Hz</span><span>Q</span><span>dB</span></div>
                {filters.map((filter, index) => {
                  const control = GAIN_CONTROLS[index];
                  if (control && removedBand(settings, index)) return null;
                  const band = BANDS[index], name = band?.name ?? `Band ${index + 1}`;
                  const shape = filter.type;
                  const shownQ = Number(filter.q.toFixed(4));
                  const hzLabel = control?.placement ? placementName(control.placement, settings) : name;
                  const active = control ? selectedGraphBand === control.key : selectedFocusHz === filter.hz;
                  return <div className="pt-fx-row" key={control?.key ?? index} data-active={active}
                    onFocus={() => control ? selectBand(index) : selectFocusedFilter(filter.hz)}>
                    <strong title={name} style={{ color: band ? bandColor(band) : undefined }}>{band ? SHORT_REGION[name] ?? name : index + 1}</strong>
                    <select aria-label={`${name} filter shape`} value={shape} onChange={event => {
                      const type = event.target.value as FilterType;
                      if (control) changeFilterType(control.key, type);
                      else changeFocusedFilter({ ...filter, type, q: boundedQ(filter.q, type) }, true);
                    }}>
                      {(Object.keys(FILTER_SHAPE) as FilterType[]).map(type => <option key={type} value={type}>{FILTER_SHAPE[type]}</option>)}
                    </select>
                    <div className="pt-fx-units" aria-hidden="true"><span>Hz</span><span>Q</span><span>dB</span></div>
                    <input key={`hz${filter.hz}`} data-hz="" aria-label={`${hzLabel} frequency`} title="20–20000 Hz" type="number" inputMode="decimal" min={20} max={20000} step="any" defaultValue={filter.hz}
                      onKeyDown={finishNumberEdit} onBlur={event => {
                        const value = event.currentTarget.valueAsNumber;
                        event.currentTarget.value = String(filter.hz);
                        if (!Number.isFinite(value) || value < 20 || value > 20000 || value === filter.hz) return;
                        if (control) set(`${control.key}Hz`, value);
                        else moveFocusedFilter(filter, value);
                      }}/>
                    <input key={`q${filter.q}`} aria-label={`${name} Q`} type="number" inputMode="decimal" min=".1" max={maxQ(shape)} step="any" defaultValue={shownQ}
                      onKeyDown={finishNumberEdit} onBlur={event => {
                        const value = event.currentTarget.valueAsNumber;
                        event.currentTarget.value = String(shownQ);
                        if (!Number.isFinite(value) || value === shownQ) return;
                        const q = boundedQ(value, shape);
                        if (control) set(`${control.key}Q`, q);
                        else changeFocusedFilter({ ...filter, q }, true);
                      }}/>
                    <SignedGainInput label={`${name} gain`} value={filter.gain} limit={expanded ? EXPANDED_GAIN_LIMIT : control?.limit ?? focusedGainLimit} step="any"
                      onCommit={gain => control ? set(control.key, gain) : changeFocusedFilter({ ...filter, gain }, true)}/>
                    <button type="button" className="pt-fx-remove" aria-label={`Remove ${name}`} title={`Remove ${name}`} onClick={() => {
                      if (control) removeBand(index);
                      else { changeFocusedFilter({ ...filter, gain: 0 }); addBandButton.current?.focus({ preventScroll: true }); }
                    }}><X size={16} aria-hidden="true"/></button>
                  </div>;
                })}
              </div>
              <details className="pt-help-details"><summary>Shape and Q help</summary><p>Peak adjusts around a frequency. Low shelf changes the sound below it and High shelf above it. Q controls width or slope, up to 20 for peaks and 0.707 for shelves. Changing a removed slider brings its band back.</p></details>
            </fieldset>}

            </section>
            </div>
          </section>
          </div>
      </section>
      {advancedVisible && playerBar}
    </div>}
    {resetOpen && <Sheet open onClose={() => setResetOpen(false)} title="Reset EQ Edits?" describedBy="pt-reset-description" actions={<>
      <Button ref={resetNoButton} weight="quiet" onClick={() => setResetOpen(false)}>Keep my changes</Button>
      <Button weight="primary" onClick={confirmReset}>Reset EQ edits</Button>
    </>}>
      <p id="pt-reset-description">Restore the default sliders and filter settings, and clear narrow corrections. You can undo this reset.</p>
    </Sheet>}
    {instructionsOpen && <Sheet open wide onClose={() => setInstructionsOpen(false)} title="Instructions">
      <p>Start with the first pass. After that, open any topic to look up a button, switch or gesture.</p>
      <TuningGuide topic={guideTopic}/>
    </Sheet>}
  </main>
  <Suspense fallback={null}><RouteWatcher onRoute={noteRoute}/></Suspense>
  {!visible && audioUrl && <aside
    className={`music-panel-host persistent tuning-dock ${dockOpen ? "edge-expanded" : "edge-collapsed"}`}
    data-playing={playing}
    aria-label="Tuning player"
  >
    <PlaybackEdgeToggle expanded={dockOpen} playing={playing} label="Tuning player" controls="tuning-dock-details" onToggle={() => setDockOpen(open => !open)}/>
    <div className="music-panel">
      <div className={`player-row${playing ? " is-playing" : ""}`}>
        {dockOpen && <TrackWaveform
          playing={playing}
          getPlaybackPosition={() => media.current?.currentTime ?? position}
          compact
          hideZoom
          hideHeading
          analysis={audioAnalysis} sourceUrl={audioUrl}
          position={position}
          duration={duration}
          passage={loop}
          onLoopChange={changeLoop}
          onSeek={seekPlayback}
          dynamicRange={dynamicRange}
          onDynamicRangeChange={updateDynamicRange}
          dynamicRangeDisabled={!dynamicsReady}
          placeholder="Preparing waveform…"
        />}
        <PlayButton
          className="deck-play"
          playing={playing}
          playLabel="Play Tuning music"
          pauseLabel="Pause Tuning music"
          title={`${playing ? "Pause" : "Play"} Tuning music · ${audioName}`}
          disabled={!playing && (!eqAvailable || preparingEq)}
          onClick={() => { if (media.current?.paused) void play(); else stop(); }}
        />
        {/* Track and time sit beside the transport; what is being heard and the loop get their own row of controls below. */}
        <div className="tuning-dock-details" id="tuning-dock-details" hidden={!dockOpen}>
          <strong title={audioName}>{audioName}</strong>
          <span><span className="tuning-dock-time">{playbackClock(position)} / {duration > 0 ? playbackClock(duration) : "–:––"}</span> · {playing ? "Playing" : "Paused"} from Tuning</span>
        </div>
        {dockOpen && <Link href={TUNING_ROUTE} prefetch={false} className="tuning-dock-return" title="Go back to the Tuning page to edit. Music keeps playing.">Return to Tuning</Link>}
        {dockOpen && <div className="tuning-dock-actions">
          <div className="tuning-dock-group">
            <span className="tuning-dock-label" id="tuning-dock-sound-label">Hearing</span>
            {canCompare
              ? <div className="tuning-dock-compare" role="group" aria-labelledby="tuning-dock-sound-label">
                <button type="button" aria-pressed={heardKey === "live"} onClick={() => listenTo("live")}>Your adjustments</button>
                <button type="button" aria-pressed={comparing} onClick={() => listenTo("start")}>{startLabel}</button>
              </div>
              : <strong className="tuning-dock-sound">{dockSound}</strong>}
            {canCompare && auditionSlot && <strong className="tuning-dock-sound">{dockSound}</strong>}
          </div>
          <div className="tuning-dock-group"><SongTransport onStep={stepSong}/>{songUrl && <SongVote url={songUrl}/>}</div>
          <LoopToggle className="tuning-dock-loop" size={13} loop={loop} onToggle={toggleLoop}/>
        </div>}
        {dockOpen && dockNotice && <p className="tuning-dock-notice" role="status">{dockNotice}</p>}
      </div>
    </div>
  </aside>}
  </>;
}
