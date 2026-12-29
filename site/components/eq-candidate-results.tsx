"use client";
import { PERSONAL_AREA_TITLE } from "@/lib/personal-area";
import { peqdbCounterparts } from "@/lib/peqdb-comparison";
import { graphColor, useSiteTheme } from "@/lib/graph-theme";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type {Point} from "@/lib/curves";
import {eqResponse} from "@/lib/eq-response";
import {candidateKey,fitsWithinBandLimit,recommendCandidates} from "@/lib/eq-recommendation";
import {FIT_BANDS, PEQDB_COMPARISON_BANDS, fitterLabel, fitterName, isLouderFit, isPeqdbMethod, isPeqdbStudioMethod, fitSampleRate, sampleRateLabel } from "@/lib/fitter-settings";
import { levelMatchedExportFit, type FinalizedVariant } from "@/lib/preference-finalize";
import { qudelixChannelBudget, type EqExportFile, type QudelixModel } from "@/lib/platform-eq-export";
import { readFormatChoice } from "@/lib/export-format-choice";
import EqExportControls, { type EqExportProps } from "./eq-export-controls";
import { MAX_MAIN_EQ_BANDS, type EqDeviceLimits } from "@/lib/use-generated-eq-results";
import type { ChannelMatchPriority } from "@/lib/channel-match-ranking";
import { MAX_CHANNEL_MATCH_BANDS } from "@/lib/channel-match-export";
import "./eq-candidate-results.css";
import GeneratedEqComparison, { type GeneratedEqContext } from "./generated-eq-comparison";
import { generatedSignature } from "@/lib/generated-eq-comparison";
import type { ChannelMatch } from "@/lib/channel-balance";
import { CHANNEL_MATCH_BAND_OPTIONS, useEqDeviceLimits } from "@/lib/use-generated-eq-results";
import type { ExportAbout } from "@/lib/export-label";
import { buildPlatformEq, type MatchFit, type MatchRequest } from "@/lib/platform-eq-export";
import { useChannelMatchFit, useQudelixChoice, type QudelixChoice, type QudelixSettings } from "@/lib/qudelix-choice";
import { bothEars, LOUDNESS_MEANING, signedDb } from "@/lib/eq-loudness";
import { headroomNote, scoringTarget } from "@/lib/headroom-mode";
import { LOUDER_GAIN_DB, LOUDER_MEANING } from "@/lib/louder-mode";
const curveColors = [
  ["#ffdc83", "#805504"], ["#6de7cd", "#00665a"], ["#f3a3e2", "#8a3575"],
  ["#81c6ff", "#165f9c"], ["#f3a176", "#963b21"], ["#c1abfa", "#65449d"],
  ["#b5df80", "#426814"], ["#ff8ea8", "#a32d50"], ["#7edeea", "#146976"],
  ["#f9b7a9", "#8c413b"], ["#9aafff", "#4250a1"], ["#e9cfac", "#745b2f"],
  ["#b9ebc3", "#2f6f47"], ["#ffd8ad", "#9c541e"], ["#b7dafe", "#1c5a84"],
  ["#edbaff", "#76328c"], ["#b2db98", "#3e702b"],
].map(([dark, light]) => graphColor(dark, light));
const QUDELIX_MODELS = ["5k-plus", "5k"] as const;
/** What each Qudelix model holds: Main EQ filters, and Channel Match filters for each ear. */
/** The 5K Plus shares 30 filters between Main EQ and Channel Match. */
const QUDELIX_PLUS_TOTAL = 30;
const QUDELIX_LIMITS = { "5k": { mainBands: 10, channelBands: 10 }, "5k-plus": { mainBands: MAX_MAIN_EQ_BANDS, channelBands: 20 } } satisfies Record<QudelixModel, EqDeviceLimits>;
/** pairRms: when the 5K Plus split is chosen, the deviation it was chosen on, across both ears with Channel Match applied. */
/** Names the count as Main EQ, so it is not read against the Channel Match count beside it. */
const mainEqNote = (fit: FinalizedVariant) => `${fitterName(fit)} · ${fit.filters.length} Main EQ filters`;
type DeviceChoice = { model: QudelixModel; fit: FinalizedVariant; matched: boolean; matchBands: number; balancePreferred: boolean; pairRms?: number; loudness?: number; mainLoudness?: number };
/**
 * How much louder or quieter the download makes typical music, filters and preamp together: Main EQ plus Channel Match when
 * one is given, as one figure for both ears. It comes from the same calculation as the export panel, so they agree.
 */
function loudnessOf(fit: FinalizedVariant, preset: MatchFit["preset"],
  target: { destination: "equalizerapo" | "qudelix"; model: QudelixModel; mainLimit: number }) {
  try {
    return bothEars(buildPlatformEq({ ...target, contents: preset ? "both" : "main", fit, match: preset }, "loudness").loudness);
  } catch { return undefined; }
}
/** How many Channel Match filters a Qudelix file holds for an ear. Main EQ filters after the first 10 are in it as well and do not count. */
const filtersPerEar = (matchFile: string, mainCount: number) =>
  Math.max(0, ...[...matchFile.matchAll(/^Filter (\d+): ON/gm)].map(([, slot]) => Number(slot))) - Math.max(0, mainCount - 10);
/** Mono has no colors, so the fits differ by shade and by number there. The chosen one is always the thick line in full ink. */
const monoShades = ["var(--yy-text)", "var(--yy-text-faint)", "var(--yy-line)"];
const targetColor = graphColor("#c0c5cb", "#58656f");
const rawColor = graphColor("#839ba9", "#466170");
const gridColor = graphColor("#253946", "#c5d4d5");
type PlotRows = NonNullable<ReturnType<typeof eqResponse>>;
/** `rows` works a curve out when it is first drawn, because the graph usually shows one of twenty. */
type Plot = { id: string; label: string; fit: FinalizedVariant; rows: () => PlotRows };
/** Remembers one answer for each fit, and only works out those that are asked for. */
function onceForEach<T>(work: (fit: FinalizedVariant) => T) {
  const answers = new Map<FinalizedVariant, T>();
  return (fit: FinalizedVariant): T => {
    if (!answers.has(fit)) answers.set(fit, work(fit));
    return answers.get(fit)!;
  };
}
type CurveSelection = "selected" | "all" | Set<string>;
type PlotAlignment = { enabled: boolean; onChange: (enabled: boolean) => void };

/** Moves the numbers beside the graph apart where they would touch: in the order of their lines, and as near to them as possible. */
function spreadLabels(ends: number[], top: number, bottom: number) {
  const gap = Math.min(12, (bottom - top) / (ends.length - 1));
  const down = [...ends], up = [...ends];
  for (let i = 1; i < ends.length; i++) down[i] = Math.max(ends[i], down[i - 1] + gap);
  for (let i = ends.length - 2; i >= 0; i--) up[i] = Math.min(ends[i], up[i + 1] - gap);
  return down.map((y, i) => Math.min(bottom - (ends.length - 1 - i) * gap, Math.max(top + i * gap, (y + up[i]) / 2)));
}

function EqResultsPlot({ plots, activeKey, levelMatched, alignment }: { plots: Plot[]; activeKey: string; levelMatched: boolean; alignment?: PlotAlignment }) {
  const [deviation, setDeviation] = useState(true);
  const [selection, setSelection] = useState<CurveSelection>("selected");
  // Mono has one ink. There each line ends in its number from Graph options, beside the patterns in the style file.
  const mono = useSiteTheme() === "mono";
  const surface = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  useEffect(() => {
    const node = surface.current;
    if (!node) return;
    const resize = () => setWidth(Math.round(node.clientWidth) || 720);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const series = plots.map(({ id, label, fit, rows }, index) => ({
    id,
    rows,
    rms: fit.rms,
    number: index + 1,
    color: !mono ? curveColors[index % curveColors.length] : id === activeKey ? monoShades[0] : monoShades[index % monoShades.length],
    chosen: id === activeKey || undefined,
    label,
  }));
  const visible = series.filter(row => selection === "all" || (selection === "selected" ? row.id === activeKey : selection.has(row.id)));
  const base = plots[0].rows();
  const levels = (row: PlotRows[number]) => deviation ? row.after - row.target! : row.after;
  let min = 0, max = 0;
  for (const curve of visible) for (const row of curve.rows()) {
    const level = levels(row);
    min = Math.min(min, level);
    max = Math.max(max, level);
  }
  if (!deviation) for (const row of base) {
    min = Math.min(min, row.raw, row.target!);
    max = Math.max(max, row.raw, row.target!);
  }

  const extent = Math.max(-min, max);
  const step = deviation
    ? ([.5, 1, 2, 5, 10].find(value => value * 4 >= extent) ?? Math.ceil(extent / 40) * 10)
    : Math.max(5, Math.ceil((max - min + 4) / 45) * 5);
  const limit = Math.max(step * 2, Math.ceil(extent / step) * step);
  const low = deviation ? -limit : Math.floor((min - 2) / step) * step;
  const high = deviation ? limit : Math.ceil((max + 2) / step) * step;
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step);
  const left = 40, right = width - (mono ? 38 : 17), top = 18, bottom = 209;
  const x = (hz: number) => left + Math.log(hz / 20) / Math.log(1000) * (right - left);
  const y = (db: number) => top + (high - db) / (high - low) * (bottom - top);
  const path = (rows: PlotRows, value: (row: PlotRows[number]) => number) =>
    rows.map((row, i) => `${i ? "L" : "M"}${x(row.hz).toFixed(2)} ${y(value(row)).toFixed(2)}`).join(" ");
  const drawn = [...visible.filter(row => row.id !== activeKey), ...visible.filter(row => row.id === activeKey)];
  const target = deviation ? `M${left} ${y(0)} H${right}` : path(base, row => row.target!);
  const ends = mono ? visible.map(row => ({ number: row.number, y: y(levels(row.rows().at(-1)!)) })).sort((a, b) => a.y - b.y) : [];
  const labels = spreadLabels(ends.map(end => end.y), 2, 240);

  return <section className="eq-results-plot" aria-label="Generated EQ graph">
    <div className="eq-plot-tools">
      <div role="group" aria-label="Graph view">
        <button type="button" aria-pressed={deviation} onClick={() => setDeviation(true)}>Deviation from target</button>
        <button type="button" aria-pressed={!deviation} onClick={() => setDeviation(false)}>Response</button>
      </div>
      <p className="eq-plot-caption">{deviation ? "The dotted line is your target." : "Dotted: target. Thin: headphones without EQ."}{!levelMatched && alignment ? " Each curve is at its Main EQ level." : ""}</p>
    </div>
    <div className="eq-plot-surface" ref={surface}>
      <svg viewBox={`0 -6 ${width} 254`} role="img" aria-label={deviation ? "Predicted EQ deviation from the target in decibels" : "Raw response, target and predicted EQ responses"}>
        {ticks.map(db => <g key={db}>
          <line x1={left} x2={right} y1={y(db)} y2={y(db)} stroke={mono ? `var(--yy-grid, ${gridColor})` : gridColor}/>
          <text x={left - 7} y={y(db) + 4} textAnchor="end">{deviation && db > 0 ? "+" : ""}{db}</text>
        </g>)}
        {(width < 380 ? [20, 100, 1000, 5000, 20000] : [20, 100, 1000, 10000, 20000]).map(hz => <text key={hz} x={x(hz)} y="227" textAnchor={hz === 20000 ? "end" : "middle"}>{hz >= 1000 ? `${hz / 1000}k` : hz}</text>)}
        <text x={right} y="244" textAnchor="end">Hz</text>
        <text x={left - 7} y="6" textAnchor="end">dB</text>
        {!deviation && <path d={path(base, row => row.raw)} fill="none" stroke={mono ? "var(--yy-text-faint)" : rawColor} strokeWidth={mono ? 1 : 1.6}/>}
        {drawn.map(row => <path key={row.id} data-eq-curve={row.id} d={path(row.rows(), levels)} fill="none"
          stroke={row.color} opacity={mono || row.id === activeKey ? 1 : .88} strokeWidth={row.id === activeKey ? mono ? 4 : 2.8 : 1.7} strokeLinejoin="round">
          <title>{row.label} · {row.rms.toFixed(2)} dB average deviation from target</title>
        </path>)}
        {/* In Mono the target's dots have a core in the page color, so they show on the thick line as well. */}
        {mono && <path d={target} fill="none" stroke="var(--yy-text)" strokeWidth="4" strokeDasharray="1 7" strokeLinecap="round"/>}
        <path d={target} fill="none" stroke={mono ? "var(--yy-bg)" : targetColor} strokeWidth="1.8" strokeDasharray={mono ? "1 7" : "1 5"} strokeLinecap="round"/>
        {ends.map((end, i) => <g key={end.number}>
          <line x1={right} x2={right + 16} y1={end.y} y2={labels[i]} stroke="var(--yy-line)"/>
          <text x={right + 19} y={labels[i] + 4.5}>{end.number}</text>
        </g>)}
      </svg>
    </div>
    <details className="eq-plot-series">
      <summary>Graph options · {visible.length} of {series.length} curves shown</summary>
      <p className="eq-plot-tools">
        <button type="button" onClick={() => setSelection("all")}>Show all</button>
        <button type="button" onClick={() => setSelection("selected")}>Only the chosen EQ</button>
        {alignment && <label className="eq-plot-align">
          <input type="checkbox" checked={alignment.enabled} onChange={event => alignment.onChange(event.target.checked)}/>
          Align fits to target
        </label>}
      </p>
      <div role="group" aria-label="Individual EQ curves">
        {series.map(row => <label key={row.id}>
          <input type="checkbox" checked={visible.includes(row)} onChange={event => {
            const keys = new Set(visible.map(curve => curve.id));
            if (event.target.checked) keys.add(row.id);
            else keys.delete(row.id);
            setSelection(keys);
          }}/>
          {mono && <b className="eq-curve-number" aria-hidden="true">{row.number}</b>}
          <span className="eq-curve-swatch" data-chosen={row.chosen} style={{ backgroundColor: row.color }} aria-hidden="true"/>
          <span>{row.label}<small>{row.rms.toFixed(2)} dB from target</small></span>
        </label>)}
      </div>
    </details>
  </section>;
}

/** Fits are generated at these band counts only, so they are the only limits that change the results. */
const mainBandOptions = FIT_BANDS;
const channelBandOptions = CHANNEL_MATCH_BAND_OPTIONS;

export function EqDeviceLimitFields({ limits, onChange }: { limits: EqDeviceLimits; onChange: (limits: EqDeviceLimits) => void }) {
  const mainLabel = useId();
  const channelLabel = useId();
  return <fieldset className="eq-device-limits">
    <legend>Device filter limits</legend>
    <label><span id={mainLabel}>Main EQ filter limit</span>
      <select aria-labelledby={mainLabel} value={limits.mainBands} onChange={event => onChange({ ...limits, mainBands: Number(event.target.value) })}>
        {mainBandOptions.map(bands => <option key={bands} value={bands}>{bands === MAX_MAIN_EQ_BANDS ? `${bands} bands or more` : `${bands} bands`}</option>)}
      </select>
    </label>
    <label><span id={channelLabel}>Channel Match filters, up to</span>
      <select aria-labelledby={channelLabel} value={limits.channelBands} onChange={event => onChange({ ...limits, channelBands: Number(event.target.value) })}>
        <option value={0}>No Channel Match TXT</option>
        {channelBandOptions.map(bands => <option key={bands} value={bands}>{bands} each L/R ({bands === MAX_CHANNEL_MATCH_BANDS ? "software EQ" : bands === 10 ? "Qudelix 5K limit" : "Qudelix 5K Plus limit"})</option>)}
      </select>
    </label>
    <p>Set these to what your EQ app or device can hold.</p>
  </fieldset>;
}

type EqCandidateResultsProps = {
  variants: FinalizedVariant[];
  raw: Point[];
  target: Point[];
  limits: EqDeviceLimits;
  onDownload: (file: EqExportFile, fit: FinalizedVariant) => void;
  exportBase: (fit: FinalizedVariant) => string;
  about?: ExportAbout;
  availableMatch?: ChannelMatch;
  matchPriority?: ChannelMatchPriority;
  savesLocally?: boolean;
  onSave: (fit: FinalizedVariant) => void;
  comparisonContext: GeneratedEqContext;
  channelMatch?: ChannelMatch;
  onCompare?: () => void;
  tuning?: boolean;
  alignment?: PlotAlignment;
  /** The note under the save button once the chosen fit is saved. */
  savedNote?: (fit: FinalizedVariant) => ReactNode;
  /** The tuning as it plays now, listed beside the generated fits. */
  current?: { fit: Pick<FinalizedVariant, "filters" | "preamp" | "sampleRate">; save: EqExportProps["save"]; exact: EqExportProps["exact"] };
};

export default function EqCandidateResults({ variants: generatedVariants, raw, target, limits, onDownload, onSave, comparisonContext, channelMatch, availableMatch = channelMatch, matchPriority, exportBase, about, savesLocally, onCompare, tuning = false, alignment, savedNote, current }: EqCandidateResultsProps) {
 const goal = useMemo(() => scoringTarget(generatedVariants, raw, target), [generatedVariants, raw, target]);
 const scored = useMemo(() => {
   const offsets = new Map<FinalizedVariant, number>();
   // All-Band and PEQdB fits leave the overall level free, so every fit is scored at its best level.
   const fits = generatedVariants.map(variant => {
     const { rms, offset } = levelMatchedExportFit(raw, goal.points, variant.filters, fitSampleRate(variant));
     const fit = { ...variant, rms };
     offsets.set(fit, offset);
     return fit;
   });
   return { fits, offsets };
 }, [generatedVariants, raw, goal]);
 /** Only fits within the chosen Main EQ filter limit are offered, so every fit shown can be saved and downloaded. */
 const variants = useMemo(() => scored.fits.filter(fit => fit.filters.length <= limits.mainBands), [scored, limits.mainBands]);
 const hiddenFits = scored.fits.length - variants.length;
 const recommended = useMemo(() => fitsWithinBandLimit(variants, limits.mainBands).best, [variants, limits.mainBands]);
 /**
  * The Qudelix choices always use the device's full capacity, whatever the filter limits above say, so a low
  * setting cannot quietly cost accuracy. They go through the same selection as Quick AutoEQ's Qudelix downloads,
  * so the Main EQ and Channel Match split and the balance rules stay in one place.
  */
 const qudelixSettings = useMemo(() => {
   const ranked = [...scored.fits].sort((a, b) => a.rms - b.rms);
   const settingsFor = (model: QudelixModel): QudelixSettings | undefined => {
     const device = QUDELIX_LIMITS[model], preferred = fitsWithinBandLimit(ranked, device.mainBands).best;
     return preferred && { preferred, ranked, match: availableMatch, target: goal.points, limits: device, model, basename: "qudelix", priority: matchPriority };
   };
   return { "5k": settingsFor("5k"), "5k-plus": settingsFor("5k-plus") };
 }, [scored, availableMatch, goal, matchPriority]);
 const qudelix5kChoice = useQudelixChoice(qudelixSettings["5k"]), qudelixPlusChoice = useQudelixChoice(qudelixSettings["5k-plus"]);
 const qudelix = useMemo(() => {
   const rowOf = (model: QudelixModel, result: QudelixChoice | undefined): DeviceChoice | undefined => {
     const fit = result?.score?.fit ?? result?.fit;
     if (!result || !fit) return;
     // The loudness and the filter count are those of the finished files. A match without filters still balances the level.
     const matchBands = result.matchFile ? filtersPerEar(result.matchFile.text, fit.filters.length) : 0;
     const matched = !!result.matchFile && (matchBands > 0 || result.loudness?.[0] !== result.loudness?.[1]);
     const mainLoudness = loudnessOf(fit, undefined, { destination: "qudelix", model, mainLimit: QUDELIX_LIMITS[model].mainBands });
     return { model, fit, matched, matchBands, balancePreferred: !!result.balancePreferred, pairRms: result.score?.rms,
       loudness: matched && result.loudness ? bothEars(result.loudness) : mainLoudness, mainLoudness };
   };
   return { "5k": rowOf("5k", qudelix5kChoice), "5k-plus": rowOf("5k-plus", qudelixPlusChoice) };
 }, [qudelix5kChoice, qudelixPlusChoice]);
 /** With a left/right pair a worker needs a moment for each device. Its row keeps its place meanwhile. */
 const qudelixWaits = { "5k": !!qudelixSettings["5k"] && !qudelix5kChoice, "5k-plus": !!qudelixSettings["5k-plus"] && !qudelixPlusChoice };
 const louderFit = useMemo(() => fitsWithinBandLimit(variants.filter(isLouderFit), limits.mainBands).best, [variants, limits.mainBands]);
 const qudelix5kFit = qudelix["5k"]?.fit;
 const qudelixFit = qudelix["5k-plus"]?.fit;
 const overall = recommended;
 const lowerBoost = useMemo(() => {
   if (!tuning) return null;
   const fit = recommendCandidates(variants.filter(fit => fit.filters.length <= limits.mainBands), { raw, target: goal.points })?.lowerBoost;
   return fit?.reducedBoost ? { ...fit, rms: levelMatchedExportFit(raw, goal.points, fit.filters, fitSampleRate(fit)).rms } : fit;
 }, [variants, tuning, raw, goal, limits.mainBands]);
 const exactFit = current?.fit;
 /** Method and bands are placeholders: the row and the graph name this one “Current EQ”. */
 const currentFit = useMemo<FinalizedVariant | undefined>(() => exactFit && { ...exactFit, bands: 30, method: "joint", priority: "close", peakBoost: 0,
   rms: levelMatchedExportFit(raw, goal.points, exactFit.filters, fitSampleRate(exactFit)).rms }, [exactFit, raw, goal]);
 const [selected, setSelected] = useState("");
 const tableId = useId();
 /** Two rows can hold the same fit (Best fit and a Qudelix row, say), so the clicked row is remembered as well as the fit. */
 // Someone who last chose Qudelix files starts on the row made for that Qudelix.
 const [pickedRow, setPickedRow] = useState(() => { const last = readFormatChoice(); return last?.destination === "qudelix" && !last.exact ? `Recommended fits:${last.model}` : ""; });
 const { changeLimits } = useEqDeviceLimits();
 /** The long list is made when it is opened. */
 const [allOpen, setAllOpen] = useState(false);
 const [comparison, setComparison] = useState<"pair" | "all" | null>(null);
 /** What the chosen EQ is compared with by ear. */
 const [against, setAgainst] = useState("");
 const pickedModel = QUDELIX_MODELS.find(model => pickedRow === `Recommended fits:${model}`), pickedDevice = pickedModel && qudelix[pickedModel];
 /** A chosen Qudelix row whose answer is being worked out again. It stays chosen, with the EQ it had. */
 const awaited = pickedModel && qudelixWaits[pickedModel] ? pickedModel : undefined;
 const heldFit = awaited && scored.fits.find(fit => candidateKey(fit) === selected);
 /** The Qudelix choices can use more filters than the limit allows, so they join the list when picked. */
 const candidates = useMemo(() => [...new Set([...variants, ...(lowerBoost?.reducedBoost ? [lowerBoost] : []),
   ...[qudelix5kFit, qudelixFit, heldFit, currentFit].filter((fit): fit is FinalizedVariant => !!fit)])], [lowerBoost, variants, qudelix5kFit, qudelixFit, heldFit, currentFit]);
 const keyOf = (fit: FinalizedVariant) => fit === currentFit ? "current" : candidateKey(fit) + (fit.reducedBoost ? ":reduced" : "");
 const nameOf = (fit: FinalizedVariant) => fit === currentFit ? "Current EQ" : fitterLabel(fit) + (fit.reducedBoost ? " · reduced boost" : fit.fallbackReason ? " · fallback" : "");
 // A chosen Qudelix row follows its answer to another fit.
 if (pickedDevice && keyOf(pickedDevice.fit) !== selected) setSelected(keyOf(pickedDevice.fit));
 const active = pickedDevice?.fit ?? candidates.find(fit => keyOf(fit) === selected) ?? recommended;
 /**
  * The Qudelix row in use, if any: the one that was clicked, or the one whose fit is selected when that fit is
  * outside the filter limits. Its download then follows the device's limits, so it makes the same choice again.
  */
 const activeDevice = pickedDevice
   ?? (!awaited && active && active !== currentFit && !variants.includes(active) ? QUDELIX_MODELS.map(model => qudelix[model]).find(device => device?.fit === active) : undefined);
 const panelModel = awaited ?? activeDevice?.model;
 const exportLimits = awaited ? QUDELIX_LIMITS[awaited] : activeDevice ? { mainBands: QUDELIX_LIMITS[activeDevice.model].mainBands,
   // At least 1, because 0 would also refuse a match that only balances the level.
   channelBands: availableMatch && !activeDevice.matched ? 0 : Math.max(1, qudelixChannelBudget(activeDevice.model, QUDELIX_LIMITS[activeDevice.model].channelBands, activeDevice.fit.filters.length)) } : limits;
 const levelMatched = alignment?.enabled ?? true;
 const rowsOf = useMemo(() => onceForEach(fit => {
   const rows = eqResponse(raw, target, fit.filters, [], fitSampleRate(fit), "1khz") ?? [];
   const displayGain = levelMatched ? -(scored.offsets.get(fit) ?? levelMatchedExportFit(raw, goal.points, fit.filters, fitSampleRate(fit)).offset) : fit.preamp;
   return displayGain ? rows.map(row => ({ ...row, after: row.after + displayGain })) : rows;
 }), [raw, target, goal, scored, levelMatched]);
 const plots = candidates.map(fit => ({ fit, rows: () => rowsOf(fit), id: keyOf(fit), label: nameOf(fit) }));
 const showAllFits = hiddenFits > 0 && <p className="eq-hidden-fits">
   {variants.length ? `Fits with more than ${limits.mainBands} filters are left out, as your limit asks.` : `No generated fit uses ${limits.mainBands} filters or fewer.`}
   <button type="button" onClick={() => changeLimits({ ...limits, mainBands: MAX_MAIN_EQ_BANDS })}>Raise the limit to {MAX_MAIN_EQ_BANDS}</button>
 </p>;
 const matchRate = fitSampleRate(candidates[0]);
 /**
  * The loudness change of the download: Main EQ plus Channel Match when one is attached.
  * It comes from the same calculation as the export panel, so a card and its download agree.
  */
 const matchRequest = useMemo<MatchRequest | undefined>(() => availableMatch && limits.channelBands
   ? { match: availableMatch, bands: limits.channelBands, rate: matchRate, priority: matchPriority } : undefined, [availableMatch, limits.channelBands, matchRate, matchPriority]);
 const matchFit = useChannelMatchFit(matchRequest), matchWaits = !!matchRequest && !matchFit;
 const change = useMemo(() => {
   // Without a usable match the figures are those of Main EQ.
   const preset = matchFit?.preset;
   const matchBands = preset ? Math.max(...preset.channels.map(channel => channel.filters.length)) : 0;
   const matched = !!preset && (matchBands > 0 || preset.channels[0].preampDb !== preset.channels[1].preampDb);
   const at = { destination: "equalizerapo", model: "5k-plus", mainLimit: MAX_MAIN_EQ_BANDS } as const;
   return { matched, matchBands, of: onceForEach(fit => loudnessOf(fit, preset, at)),
     mainOnly: onceForEach(fit => preset ? loudnessOf(fit, undefined, at) : undefined) };
 }, [matchFit]);
 if (!variants.length) return showAllFits ? <div className="eq-candidates">{showAllFits}</div> : null;
 if (!overall || !active || !plots[0]?.rows().length) return null;

 /** Listening compares generated fits with each other, so Current EQ stands aside for the best one. */
 const listener = active === currentFit ? overall : active;
 const opponents = [...variants, ...(lowerBoost?.reducedBoost ? [lowerBoost] : [])].filter(fit => fit !== listener);
 const studio = opponents.filter(fit => isPeqdbStudioMethod(fit.method) && fit.engine === "peqdb");
 const others = opponents.filter(fit => !studio.includes(fit));
 // Starts at PEQdB's own fit with the closest filter count.
 const closest = PEQDB_COMPARISON_BANDS.filter(bands => peqdbCounterparts(listener, variants, bands).length)
   .sort((a, b) => Math.abs(a - listener.bands) - Math.abs(b - listener.bands))[0];
 const opponent = opponents.find(fit => keyOf(fit) === against) ?? (closest && peqdbCounterparts(listener, variants, closest)[0]) ?? opponents[0];
 const listeningFits = comparison === "pair" && opponent ? [listener, opponent] : variants;
 const signature = comparison ? generatedSignature({ raw, target, comparisonContext, channelMatch }, listeningFits) : "";
 const peqdbFellBack = variants.some(fit => isPeqdbMethod(fit.method) && fit.engine !== "peqdb");

 function openComparison(mode: "pair" | "all") {
   onCompare?.();
   setComparison(mode);
 }
 /** What the Channel Match column says for a fit. With a left/right pair it is the filters used; without one, what the setting or device leaves for it. */
 function matchCell(fit: FinalizedVariant, device?: DeviceChoice) {
   if (device) {
     if (availableMatch) return device.matchBands ? <><b>{device.matchBands}</b> filters each L/R{device.balancePreferred && <small>Better balance</small>}</> : device.matched ? "Level only" : "None";
     const room = device.model === "5k" ? QUDELIX_LIMITS["5k"].channelBands
       : Math.max(0, Math.min(QUDELIX_LIMITS["5k-plus"].channelBands, QUDELIX_PLUS_TOTAL - fit.filters.length));
     return room ? <>Room for <b>{room}</b> filters each L/R</> : "No room left";
   }
   if (!limits.channelBands) return "Off";
   if (matchWaits) return "…";
   return availableMatch ? change.matchBands ? <><b>{change.matchBands}</b> filters each L/R</> : change.matched ? "Level only" : "None" : <>Up to <b>{limits.channelBands}</b> filters each L/R</>;
 }
 function loudnessCell(fit: FinalizedVariant, device?: DeviceChoice) {
   if (!device && matchWaits) return "…";
   const loudness = device ? device.loudness : change.of(fit);
   if (loudness === undefined) return <><b>{signedDb(fit.preamp)}</b><small>Main EQ preamp</small></>;
   const withMatch = device ? device.matched : change.matched;
   const main = availableMatch && withMatch ? device ? device.mainLoudness : change.mainOnly(fit) : undefined;
   return <><b>{signedDb(loudness)}</b>{main !== undefined && <small>Main EQ only {signedDb(main)}</small>}</>;
 }
 /** The deviation in plain words, so the number does not have to be read as a grade. */
 const matchWords = (db: number) => db < 0.25 ? "Very close match" : db < 0.75 ? "Close match" : db < 1.5 ? "Fair match" : "Loose match";
 function deviationCell(fit: FinalizedVariant, device?: DeviceChoice) {
   return device?.pairRms !== undefined
     ? <><b>{device.pairRms.toFixed(3)} dB</b><small>{matchWords(device.pairRms)} · both ears</small></>
     : <><b>{fit.rms.toFixed(3)} dB</b><small>{matchWords(fit.rms)}</small></>;
 }
 type Row = { key: string; label: string; best?: boolean; note?: string } & ({ fit: FinalizedVariant; device?: DeviceChoice } | { fit?: undefined });
 /**
  * One table instead of a box per fit: each number appears once, under a labeled column, and a row is chosen with
  * its radio button. On narrow screens each row becomes a short block with the column names beside the values.
  */
 function fitTable(rows: Row[], caption: string) {
   return <table className="eq-fit-table">
     <caption className="sr-only">{caption}</caption>
     <thead><tr><th scope="col">EQ</th><th scope="col">Deviation from target</th><th scope="col">Loudness change</th><th scope="col">Channel Match</th></tr></thead>
     <tbody>{rows.map(row => {
       const id = `${tableId}-${caption}-${row.key}`, rowKey = `${caption}:${row.key}`, held = !!awaited && pickedRow === rowKey;
       if (!row.fit) return <tr key={row.key} className="is-waiting" aria-busy="true">
         <th scope="row"><div className="eq-fit-choice"><input type="radio" id={id} name={`${tableId}-${caption}`} disabled={!held} checked={held} readOnly/><label htmlFor={id}><span>{row.label}</span><small>Working out…</small></label></div></th>
         <td data-label="Deviation">…</td><td data-label="Loudness change">…</td><td data-label="Channel Match">…</td>
       </tr>;
       const checked = !(awaited && rows.some(other => `${caption}:${other.key}` === pickedRow)) && active === row.fit && (pickedRow.startsWith(`${caption}:`) && rows.some(other => `${caption}:${other.key}` === pickedRow && other.fit === active)
         ? pickedRow === rowKey : rows.find(other => other.fit === active) === row);
       const pick = () => { setPickedRow(rowKey); setSelected(keyOf(row.fit)); };
       return <tr key={row.key} aria-busy={!row.device && matchWaits || undefined} className={`${checked ? "is-selected" : ""}${row.best ? " is-best" : ""}`} onClick={pick}>
         <th scope="row"><div className="eq-fit-choice">
           <input type="radio" id={id} name={`${tableId}-${caption}`} checked={checked} onChange={pick}/>
           <label htmlFor={id}><span>{row.label}</span>{row.note !== "" && <small>{row.note ?? fitterLabel(row.fit)}</small>}</label>
         </div></th>
         <td data-label="Deviation">{deviationCell(row.fit, row.device)}</td>
         <td data-label="Loudness change">{loudnessCell(row.fit, row.device)}</td>
         <td data-label="Channel Match">{matchCell(row.fit, row.device)}</td>
       </tr>;
     })}</tbody>
   </table>;
 }
 /** Only worth a row when it plays louder. A few headphones leave nothing to win back. */
 const louderGain = louderFit && recommended && !isLouderFit(recommended) ? (change.of(louderFit) ?? 0) - (change.of(recommended) ?? 0) : 0;
 const choiceRows: Row[] = [
   ...(recommended ? [{ key: "best", label: "Best fit", fit: recommended, best: true, note: mainEqNote(recommended) }] : []),
   ...(louderFit && louderGain >= LOUDER_GAIN_DB ? [{ key: "louder", label: "Louder", fit: louderFit, note: `${matchWaits ? "" : `${signedDb(louderGain)} over Best fit · `}${louderFit.filters.length} Main EQ filters` }] : []),
   ...(qudelix5kFit ? [{ key: "5k", label: "Qudelix 5K", fit: qudelix5kFit, device: qudelix["5k"], note: mainEqNote(qudelix5kFit) }] : qudelixWaits["5k"] ? [{ key: "5k", label: "Qudelix 5K" }] : []),
   ...(qudelixFit ? [{ key: "5k-plus", label: "Qudelix 5K Plus", fit: qudelixFit, device: qudelix["5k-plus"], note: mainEqNote(qudelixFit) }] : qudelixWaits["5k-plus"] ? [{ key: "5k-plus", label: "Qudelix 5K Plus" }] : []),
   ...(currentFit ? [{ key: "current", label: "Current EQ", fit: currentFit, note: `Exactly as you hear it · ${currentFit.filters.length} filters` }] : []),
 ];
 const deviceName = panelModel && (panelModel === "5k" ? "Qudelix 5K" : "Qudelix 5K Plus");
 const isCurrent = !!current && active === currentFit;
 const chosenName = isCurrent ? "Current EQ" : deviceName ?? (active === recommended ? "Best fit" : active === louderFit ? "Louder" : nameOf(active));
 return <div className="eq-candidates">
   {comparison && <GeneratedEqComparison
     key={`${comparison}:${signature}`}
     variants={listeningFits}
     quick={comparison === "pair"}
     quickText={comparison === "pair" ? { title: `${nameOf(listeningFits[0])} and ${nameOf(listeningFits[1])}`, labels: [nameOf(listeningFits[0]), nameOf(listeningFits[1])] } : undefined}
     signature={signature}
     context={comparisonContext}
     sharedMatch={channelMatch}
     onClose={() => setComparison(null)}
     onChoose={fit => { if (fit !== active) setPickedRow(""); setSelected(keyOf(fit)); setComparison(null); }}
   />}
   <h3 className="eq-results-heading">Choose an EQ</h3>
   {choiceRows.length ? fitTable(choiceRows, "Recommended fits") : <p className="eq-results-caveat">No generated fit uses {limits.mainBands} filters or fewer.</p>}
   {goal.limit !== null && <p className="eq-results-caveat">{headroomNote(goal.limit)}</p>}
   {hiddenFits > 0 && showAllFits}
   <details className="eq-results-advanced" onToggle={event => setAllOpen(event.currentTarget.open)}>
     <summary>All {variants.length} fits</summary>
     {allOpen && fitTable([...variants, ...(lowerBoost?.reducedBoost ? [lowerBoost] : [])].map(fit => ({ key: keyOf(fit), label: nameOf(fit), fit, best: fit === overall,
       note: isPeqdbMethod(fit.method) && fit.engine !== "peqdb" ? fitSampleRate(fit) > 48_000 ? `Backup method used · PEQdB couldn’t fit this at ${sampleRateLabel(fitSampleRate(fit))}` : "Backup method used · PEQdB unavailable" : fit === overall ? "Closest to target" : fit === lowerBoost ? "Needs the least headroom" : "" })), "All generated fits")}
   </details>
   <EqExportControls key={isCurrent ? "current" : panelModel ? `${panelModel}${activeDevice && !activeDevice.matched ? ":main" : ""}` : "fit"} waiting={!!awaited} title={`Download · ${chosenName}`}
     basename={isCurrent ? "current-eq" : exportBase(active)} fit={isCurrent ? current.fit : active} match={availableMatch} matchName={comparisonContext.headphones} about={about}
     limits={exportLimits} matchPriority={matchPriority} onRecordedDownload={isCurrent ? undefined : onDownload} savesLocally={savesLocally}
     exact={isCurrent ? current.exact : undefined}
     save={isCurrent ? current.save : { label: `Keep a copy in ${PERSONAL_AREA_TITLE}`, onSave: () => onSave(active), saved: savedNote?.(active) }}
     start={panelModel && { contents: channelMatch && (awaited || activeDevice?.matched) ? "both" : "main", destination: "qudelix", model: panelModel }}/>
   <EqResultsPlot plots={plots} activeKey={keyOf(active)} levelMatched={levelMatched} alignment={tuning ? alignment : undefined}/>
   {opponent && <section className="eq-compare-by-ear" aria-label="Compare by ear">
     <h3 className="eq-results-heading">Compare by ear</h3>
     <div className="eq-results-actions">
       <label>{nameOf(listener)} against<select value={keyOf(opponent)} onChange={event => setAgainst(event.target.value)}>
         {studio.length > 0 && <optgroup label="PEQdB’s own fits">{studio.map(fit => <option key={keyOf(fit)} value={keyOf(fit)}>{nameOf(fit)}</option>)}</optgroup>}
         {others.length > 0 && <optgroup label="Other fits">{others.map(fit => <option key={keyOf(fit)} value={keyOf(fit)}>{nameOf(fit)}</option>)}</optgroup>}
       </select></label>
       <button type="button" onClick={() => openComparison("pair")}>Listen to both</button>
       {variants.length > 2 && <button type="button" onClick={() => openComparison("all")}>Rank all {variants.length} blind</button>}
     </div>
     <p className="eq-results-caveat">From target: {listener.rms.toFixed(2)} and {opponent.rms.toFixed(2)} dB. Peak boost: {listener.peakBoost.toFixed(1)} and {opponent.peakBoost.toFixed(1)} dB. Levels are matched while you listen.</p>
     {studio.length === 0 && listener.engine !== "peqdb" && <p className="eq-results-caveat">{!peqdbFellBack ? "Generate the EQs again to add PEQdB’s own fits."
       : fitSampleRate(variants[0]) > 48_000 ? `PEQdB couldn’t fit this headphone at ${sampleRateLabel(fitSampleRate(variants[0]))}.` : "PEQdB was unavailable for this set."}</p>}
   </section>}
   <details className="eq-results-advanced">
     <summary>What the numbers mean</summary>
     <p className="eq-results-caveat"><strong>Deviation from target</strong> is the average gap between the predicted response and your target, with the overall level aligned. Lower is closer.</p>
     <p className="eq-results-caveat"><strong>Loudness change</strong> {LOUDNESS_MEANING} With Channel Match, it’s one figure for both ears.</p>
     <p className="eq-results-caveat"><strong>Louder</strong> {LOUDER_MEANING}</p>
     <p className="eq-results-caveat"><strong>Peak headroom</strong> is worked out from the filters at 44.1, 48, 88.2 and 96 kHz and aims for 2 dB within the format’s gain limits. A recording’s peaks and other effects can change the actual level.</p>
     <p className="eq-results-caveat"><strong>Qudelix rows</strong> use the device’s full filter count, whatever your limits say.{!qudelixFit && !qudelixWaits["5k-plus"] && " No generated fit works on the Qudelix 5K Plus."}</p>
   </details>
 </div>;
}
