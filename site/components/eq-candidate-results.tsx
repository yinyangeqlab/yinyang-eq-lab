"use client";
import { PERSONAL_AREA_TITLE } from "@/lib/personal-area";
import { graphColor } from "@/lib/graph-theme";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type {Point} from "@/lib/curves";
import {eqResponse} from "@/lib/eq-response";
import {candidateKey,fitsWithinBandLimit,recommendCandidates} from "@/lib/eq-recommendation";
import {FIT_BANDS, PEQDB_STUDIO_METHODS, fitterLabel, fitterNames, isPeqdbMethod, type FitBands, fitSampleRate, sampleRateLabel } from "@/lib/fitter-settings";
import { levelMatchedExportFit, type FinalizedVariant } from "@/lib/preference-finalize";
import { buildQuickQudelixExport, type EqExportFile, type QudelixModel } from "@/lib/platform-eq-export";
import EqExportControls from "./eq-export-controls";
import { MAX_MAIN_EQ_BANDS, type EqDeviceLimits } from "@/lib/use-generated-eq-results";
import type { ChannelMatchPriority } from "@/lib/channel-match-ranking";
import { MAX_CHANNEL_MATCH_BANDS } from "@/lib/channel-match-export";
import "./eq-candidate-results.css";
import PeqdbComparison from "./peqdb-comparison";
import GeneratedEqComparison, { type GeneratedEqContext } from "./generated-eq-comparison";
import { generatedSignature } from "@/lib/generated-eq-comparison";
import type { ChannelMatch } from "@/lib/channel-balance";
import { CHANNEL_MATCH_BAND_OPTIONS, useEqDeviceLimits } from "@/lib/use-generated-eq-results";
import { buildPlatformEq, exportPeakDb } from "@/lib/platform-eq-export";
import { channelMatchIirPreset } from "@/lib/channel-match-export";
const curveColors = [
  ["#ffdc83", "#805504"], ["#6de7cd", "#00665a"], ["#f3a3e2", "#8a3575"],
  ["#81c6ff", "#165f9c"], ["#f3a176", "#963b21"], ["#c1abfa", "#65449d"],
  ["#b5df80", "#426814"], ["#ff8ea8", "#a32d50"], ["#7edeea", "#146976"],
  ["#f9b7a9", "#8c413b"], ["#9aafff", "#4250a1"], ["#e9cfac", "#745b2f"],
  ["#b9ebc3", "#2f6f47"], ["#ffd8ad", "#9c541e"], ["#b7dafe", "#1c5a84"],
  ["#edbaff", "#76328c"], ["#b2db98", "#3e702b"],
].map(([dark, light]) => graphColor(dark, light));
/** What each Qudelix model holds: Main EQ filters, and Channel Match filters for each ear. */
/** The 5K Plus shares 30 filters between Main EQ and Channel Match. */
const QUDELIX_PLUS_TOTAL = 30;
const QUDELIX_LIMITS = { "5k": { mainBands: 10, channelBands: 10 }, "5k-plus": { mainBands: MAX_MAIN_EQ_BANDS, channelBands: 20 } } satisfies Record<QudelixModel, EqDeviceLimits>;
/** pairRms: when the 5K Plus split is chosen, the deviation it was chosen on, across both ears with Channel Match applied. */
/** Names the count as Main EQ, so it is not read against the Channel Match count beside it. */
const mainEqNote = (fit: FinalizedVariant) => `${fitterNames[fit.method]} · ${fit.filters.length} Main EQ filters`;
type DeviceChoice = { model: QudelixModel; fit: FinalizedVariant; matchBands: number; balancePreferred: boolean; pairRms?: number; gain?: number; mainGain?: number };
const flatStage = (filters: FinalizedVariant["filters"]) => ({ preampDb: 0, filters });
/**
 * The level the download gives up so the combined filters do not clip: Main EQ plus Channel Match when one is given.
 * It comes from the same calculation as the export panel, so a card and its download agree.
 */
function totalGainChange(fit: FinalizedVariant, preset: ReturnType<typeof channelMatchIirPreset> | undefined,
  target: { destination: "equalizerapo" | "qudelix"; model: QudelixModel; mainLimit: number }) {
  const ears = preset && [flatStage(preset.channels[0].filters), flatStage(preset.channels[1].filters)] as [ReturnType<typeof flatStage>, ReturnType<typeof flatStage>];
  try {
    const { headroomDb } = buildPlatformEq({ ...target, contents: preset ? "both" : "main", fit, match: preset }, "gain");
    return -headroomDb - exportPeakDb(flatStage(fit.filters), ears);
  } catch { return undefined; }
}
const targetColor = graphColor("#c0c5cb", "#58656f");
const rawColor = graphColor("#839ba9", "#466170");
type Plot = { fit: FinalizedVariant; rows: NonNullable<ReturnType<typeof eqResponse>> };
type CurveSelection = "selected" | "all" | Set<string>;
type PlotAlignment = { enabled: boolean; onChange: (enabled: boolean) => void };

function EqResultsPlot({ plots, active, levelMatched, alignment }: { plots: Plot[]; active: FinalizedVariant; levelMatched: boolean; alignment?: PlotAlignment }) {
  const [deviation, setDeviation] = useState(true);
  const [selection, setSelection] = useState<CurveSelection>("selected");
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

  const series = plots.map(({ fit, rows }, index) => ({
    id: candidateKey(fit),
    rows,
    rms: fit.rms,
    color: curveColors[index % curveColors.length],
    line: candidateKey(fit) === candidateKey(active) ? undefined : index % 4,
    label: fitterLabel(fit) + (fit.reducedBoost ? " · reduced boost" : fit.fallbackReason ? " · fallback" : ""),
  }));
  const activeKey = candidateKey(active);
  const visible = series.filter(row => selection === "all" || (selection === "selected" ? row.id === activeKey : selection.has(row.id)));
  const base = plots[0].rows;
  const levels = (row: Plot["rows"][number]) => deviation ? row.after - row.target! : row.after;
  let min = 0, max = 0;
  for (const curve of visible) for (const row of curve.rows) {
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
  const left = 40, right = width - 17, top = 18, bottom = 209;
  const x = (hz: number) => left + Math.log(hz / 20) / Math.log(1000) * (right - left);
  const y = (db: number) => top + (high - db) / (high - low) * (bottom - top);
  const path = (rows: Plot["rows"], value: (row: Plot["rows"][number]) => number) =>
    rows.map((row, i) => `${i ? "L" : "M"}${x(row.hz).toFixed(2)} ${y(value(row)).toFixed(2)}`).join(" ");
  const drawn = [...visible.filter(row => row.id !== activeKey), ...visible.filter(row => row.id === activeKey)];

  return <section className="eq-results-plot" aria-label="Generated EQ graph">
    <div className="eq-plot-tools">
      <div role="group" aria-label="Graph view">
        <button type="button" aria-pressed={deviation} onClick={() => setDeviation(true)}>Deviation from target</button>
        <button type="button" aria-pressed={!deviation} onClick={() => setDeviation(false)}>Response</button>
      </div>
      <div role="group" aria-label="Curves to show">
        <button type="button" onClick={() => setSelection("all")}>Show all EQs</button>
        <button type="button" onClick={() => setSelection("selected")}>Show selected EQ</button>
      </div>
      {alignment && <label className="eq-plot-align">
        <input type="checkbox" checked={alignment.enabled} onChange={event => alignment.onChange(event.target.checked)}/>
        Align fits to target
      </label>}
    </div>
    <p className="eq-plot-caption">{levelMatched ? "Each fit is aligned to the target’s overall level. " : alignment && "Each fit is shown at its Main EQ level. "}{deviation
      ? "The gray dotted line is the target at 0 dB. Above it means more level than the target. Below it means less."
      : "Compare the solid predictions with the gray dotted target and the muted raw headphone response."}</p>
    <div className="eq-plot-surface" ref={surface}>
      <svg viewBox={`0 0 ${width} 248`} role="img" aria-label={deviation ? "Predicted EQ deviation from the target in decibels" : "Raw response, target and predicted EQ responses"}>
        {ticks.map(db => <g key={db}>
          <line x1={left} x2={right} y1={y(db)} y2={y(db)} stroke={graphColor("#253946", "#c5d4d5")}/>
          <text x={left - 7} y={y(db) + 4} textAnchor="end">{deviation && db > 0 ? "+" : ""}{db}</text>
        </g>)}
        {(width < 380 ? [20, 100, 1000, 5000, 20000] : [20, 100, 1000, 10000, 20000]).map(hz => <text key={hz} x={x(hz)} y="227" textAnchor={hz === 20000 ? "end" : "middle"}>{hz >= 1000 ? `${hz / 1000}k` : hz}</text>)}
        <text x={right} y="244" textAnchor="end">Hz</text>
        <text x={left - 7} y="11" textAnchor="end">dB</text>
        {!deviation && <path d={path(base, row => row.raw)} fill="none" stroke={rawColor} strokeWidth="1.6"/>}
        {drawn.map(row => <path key={row.id} data-eq-curve={row.id} data-line={row.line} d={path(row.rows, levels)} fill="none"
          stroke={row.color} opacity={row.id === activeKey ? 1 : .88} strokeWidth={row.id === activeKey ? 2.8 : 1.7} strokeLinejoin="round">
          <title>{row.label} · {row.rms.toFixed(2)} dB average deviation from target</title>
        </path>)}
        <path d={deviation ? `M${left} ${y(0)} H${right}` : path(base, row => row.target!)}
          fill="none" stroke={targetColor} strokeWidth="1.8" strokeDasharray="1 5" strokeLinecap="round"/>
      </svg>
    </div>
    <details className="eq-plot-series">
      <summary>Advanced curve selection · {visible.length} of {series.length} shown</summary>
      <div role="group" aria-label="Individual EQ curves">
        {series.map(row => <label key={row.id}>
          <input type="checkbox" checked={visible.includes(row)} onChange={event => {
            const keys = new Set(visible.map(curve => curve.id));
            if (event.target.checked) keys.add(row.id);
            else keys.delete(row.id);
            setSelection(keys);
          }}/>
          <span className="eq-curve-swatch" data-line={row.line} style={{ backgroundColor: row.color }} aria-hidden="true"/>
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
    <p>Set these to what your EQ app or device can hold. Total gain includes Channel Match when left and right measurements are loaded.</p>
  </fieldset>;
}

type EqCandidateResultsProps = {
  variants: FinalizedVariant[];
  raw: Point[];
  target: Point[];
  limits: EqDeviceLimits;
  onDownload: (file: EqExportFile, fit: FinalizedVariant) => void;
  exportBase: (fit: FinalizedVariant) => string;
  availableMatch?: ChannelMatch;
  matchPriority?: ChannelMatchPriority;
  savesLocally?: boolean;
  onSave: (fit: FinalizedVariant) => void;
  comparisonContext: GeneratedEqContext;
  channelMatch?: ChannelMatch;
  onCompare?: () => void;
  tuning?: boolean;
  alignment?: PlotAlignment;
};

export default function EqCandidateResults({ variants: generatedVariants, raw, target, limits, onDownload, onSave, comparisonContext, channelMatch, availableMatch = channelMatch, matchPriority, exportBase, savesLocally, onCompare, tuning = false, alignment }: EqCandidateResultsProps) {
 const scored = useMemo(() => {
   const offsets = new Map<FinalizedVariant, number>();
   // All-Band and PEQdB fits leave the overall level free, so every fit is scored at its best level.
   const fits = generatedVariants.map(variant => {
     const { rms, offset } = levelMatchedExportFit(raw, target, variant.filters, fitSampleRate(variant));
     const fit = { ...variant, rms };
     offsets.set(fit, offset);
     return fit;
   });
   return { fits, offsets };
 }, [generatedVariants, raw, target]);
 /** Only fits within the chosen Main EQ filter limit are offered, so every fit shown can be saved and downloaded. */
 const variants = useMemo(() => scored.fits.filter(fit => fit.filters.length <= limits.mainBands), [scored, limits.mainBands]);
 const hiddenFits = scored.fits.length - variants.length;
 const recommended = useMemo(() => fitsWithinBandLimit(variants, limits.mainBands).best, [variants, limits.mainBands]);
 /**
  * The Qudelix choices always use the device's full capacity, whatever the filter limits above say, so a low
  * setting cannot quietly cost accuracy. They go through the same selection as Quick AutoEQ's Qudelix downloads,
  * so the Main EQ and Channel Match split and the balance rules stay in one place.
  */
 const qudelix = useMemo(() => {
   const ranked = [...scored.fits].sort((a, b) => a.rms - b.rms);
   return Object.fromEntries((["5k", "5k-plus"] as const).map(model => {
     const device = QUDELIX_LIMITS[model];
     const preferred = fitsWithinBandLimit(ranked, device.mainBands).best;
     if (!preferred) return [model, undefined];
     const result = buildQuickQudelixExport({ preferred, ranked, match: availableMatch, target, limits: device, model, basename: "qudelix" });
     const fit = result.score?.fit ?? result.fit;
     if (!fit) return [model, undefined];
     // The gain is worked out for the split this device actually gets: the Channel Match the selection kept, on the device itself.
     let preset: ReturnType<typeof channelMatchIirPreset> | undefined;
     try { if (availableMatch && !result.matchIssue) preset = channelMatchIirPreset(availableMatch, device.channelBands, undefined, false, fitSampleRate(fit)); } catch { /* Main EQ only. */ }
     if (preset && result.score) {
       const count = result.score.count;
       preset = count ? { channels: [0, 1].map(side => ({ ...preset!.channels[side], filters: preset!.channels[side].filters.slice(0, count) })) as typeof preset.channels } : undefined;
     }
     const matchBands = preset ? Math.max(...preset.channels.map(channel => channel.filters.length)) : 0;
     return [model, { model, fit, matchBands, balancePreferred: !!result.balancePreferred, pairRms: result.score?.rms, gain: totalGainChange(fit, preset, { destination: "qudelix", model, mainLimit: device.mainBands }),
       mainGain: totalGainChange(fit, undefined, { destination: "qudelix", model, mainLimit: device.mainBands }) }];
   })) as Record<QudelixModel, DeviceChoice | undefined>;
 }, [scored, availableMatch, target]);
 const qudelix5kFit = qudelix["5k"]?.fit;
 const qudelixFit = qudelix["5k-plus"]?.fit;
 const overall = recommended;
 const lowerBoost = useMemo(() => {
   if (!tuning) return null;
   const fit = recommendCandidates(variants.filter(fit => fit.filters.length <= limits.mainBands), { raw, target })?.lowerBoost;
   return fit?.reducedBoost ? { ...fit, rms: levelMatchedExportFit(raw, target, fit.filters, fitSampleRate(fit)).rms } : fit;
 }, [variants, tuning, raw, target, limits.mainBands]);
 const [selected, setSelected] = useState("");
 const tableId = useId();
 /** Two rows can hold the same fit (Best fit and a Qudelix row, say), so the clicked row is remembered as well as the fit. */
 const [pickedRow, setPickedRow] = useState("");
 const { changeLimits } = useEqDeviceLimits();
 const [comparison, setComparison] = useState<"pair" | "all" | "smoothing" | null>(null);
 const [comparisonBands, setComparisonBands] = useState<FitBands>();
 const smoothingHeading = useId();
 const smoothingBandLabel = useId();
 const quickPair = recommended && lowerBoost ? [recommended, lowerBoost] : null;
 /** The Qudelix choices can use more filters than the limit allows, so they join the list when picked. */
 const candidates = useMemo(() => [...new Set([...variants, ...(lowerBoost?.reducedBoost ? [lowerBoost] : []),
   ...[qudelix5kFit, qudelixFit].filter((fit): fit is FinalizedVariant => !!fit)])], [lowerBoost, variants, qudelix5kFit, qudelixFit]);
 const active = candidates.find(fit => candidateKey(fit) === selected) ?? recommended;
 /**
  * The Qudelix row in use, if any: the one that was clicked, or the one whose fit is selected when that fit is
  * outside the filter limits. Its download then follows the device's limits and its own Channel Match split.
  */
 const activeDevice = (["5k-plus", "5k"] as const).map(model => qudelix[model])
   .find(device => device && device.fit === active && pickedRow === `Recommended fits:${device.model}`)
   ?? (active && !variants.includes(active) ? (["5k-plus", "5k"] as const).map(model => qudelix[model]).find(device => device?.fit === active) : undefined);
 const exportLimits = activeDevice ? { mainBands: QUDELIX_LIMITS[activeDevice.model].mainBands,
   channelBands: availableMatch ? activeDevice.matchBands : QUDELIX_LIMITS[activeDevice.model].channelBands } : limits;
 const levelMatched = alignment?.enabled ?? true;
 const plots = useMemo(() => candidates.map(fit => {
   const rows = eqResponse(raw, target, fit.filters, [], fitSampleRate(fit), "1khz") ?? [];
   const displayGain = levelMatched ? -(scored.offsets.get(fit) ?? levelMatchedExportFit(raw, target, fit.filters, fitSampleRate(fit)).offset) : fit.preamp;
   return { fit, rows: displayGain ? rows.map(row => ({ ...row, after: row.after + displayGain })) : rows };
 }), [candidates, raw, target, scored, levelMatched]);
 const showAllFits = hiddenFits > 0 && <p className="eq-hidden-fits">
   {variants.length ? `Best fit stays within your ${limits.mainBands}-filter limit. Qudelix rows always use the device's full filter count.` : `No generated fit uses ${limits.mainBands} filters or fewer.`}
   <button type="button" onClick={() => changeLimits({ ...limits, mainBands: MAX_MAIN_EQ_BANDS })}>Raise the limit to {MAX_MAIN_EQ_BANDS}</button>
 </p>;
 /**
  * The level the download gives up so the combined filters do not clip: Main EQ plus Channel Match when one is attached.
  * It comes from the same calculation as the export panel, so a card and its download agree.
  */
 const gainChange = useMemo(() => {
   let preset: ReturnType<typeof channelMatchIirPreset> | undefined;
   try { if (availableMatch && limits.channelBands) preset = channelMatchIirPreset(availableMatch, limits.channelBands, undefined, false, fitSampleRate(candidates[0])); } catch { /* Main EQ only. */ }
   const matchBands = preset ? Math.max(...preset.channels.map(channel => channel.filters.length)) : 0;
   const at = { destination: "equalizerapo", model: "5k-plus", mainLimit: MAX_MAIN_EQ_BANDS } as const;
   return { matchBands, of: new Map(candidates.map(fit => [fit, totalGainChange(fit, preset, at)])),
     mainOnly: new Map(candidates.map(fit => [fit, preset ? totalGainChange(fit, undefined, at) : undefined])) };
 }, [candidates, availableMatch, limits.channelBands]);
 if (!variants.length) return showAllFits ? <div className="eq-candidates">{showAllFits}</div> : null;
 if (!overall || !active || !plots[0]?.rows.length) return null;

 const availableBands = FIT_BANDS.filter(bands => PEQDB_STUDIO_METHODS.every(method =>
   variants.some(fit => fit.bands === bands && fit.method === method && fit.engine === "peqdb")));
 const compareBands = comparisonBands && availableBands.includes(comparisonBands) ? comparisonBands
   : availableBands.includes(active.bands) ? active.bands : availableBands[0];
 const smoothingPair = PEQDB_STUDIO_METHODS
   .map(method => variants.find(fit => fit.bands === compareBands && fit.method === method && fit.engine === "peqdb"))
   .filter((fit): fit is FinalizedVariant => !!fit);
 const listeningFits = comparison === "smoothing" ? smoothingPair : comparison === "pair" && quickPair ? quickPair : variants;
 const signature = comparison ? generatedSignature({ raw, target, comparisonContext, channelMatch }, listeningFits) : "";

 function openComparison(mode: "pair" | "all" | "smoothing") {
   onCompare?.();
   setComparison(mode);
 }
 const db = (value: number) => value.toFixed(1).replace("-", "−");
 /** What the Channel Match column says for a fit. With a left/right pair it is the filters used; without one, what the setting or device leaves for it. */
 function matchCell(fit: FinalizedVariant, device?: DeviceChoice) {
   if (device) {
     if (availableMatch) return device.matchBands ? <><b>{device.matchBands}</b> filters each L/R{device.balancePreferred && <small>Better balance</small>}</> : "None";
     const room = device.model === "5k" ? QUDELIX_LIMITS["5k"].channelBands
       : Math.max(0, Math.min(QUDELIX_LIMITS["5k-plus"].channelBands, QUDELIX_PLUS_TOTAL - fit.filters.length));
     return room ? <>Room for <b>{room}</b> filters each L/R</> : "No room left";
   }
   if (!limits.channelBands) return "Off";
   return availableMatch ? gainChange.matchBands ? <><b>{gainChange.matchBands}</b> filters each L/R</> : "None" : <>Up to <b>{limits.channelBands}</b> filters each L/R</>;
 }
 function gainCell(fit: FinalizedVariant, device?: DeviceChoice) {
   const gain = device ? device.gain : gainChange.of.get(fit);
   if (gain === undefined) return <><b>{db(fit.preamp)} dB</b><small>Main EQ preamp</small></>;
   const withMatch = device ? device.matchBands > 0 : gainChange.matchBands > 0;
   const mainGain = availableMatch && withMatch ? device ? device.mainGain : gainChange.mainOnly.get(fit) : undefined;
   return <><b>{db(gain)} dB</b>{mainGain !== undefined && <small>Main EQ only {db(mainGain)} dB</small>}</>;
 }
 /** The deviation in plain words, so the number does not have to be read as a grade. */
 const matchWords = (db: number) => db < 0.25 ? "Very close match" : db < 0.75 ? "Close match" : db < 1.5 ? "Fair match" : "Loose match";
 function deviationCell(fit: FinalizedVariant, device?: DeviceChoice) {
   return device?.pairRms !== undefined
     ? <><b>{device.pairRms.toFixed(3)} dB</b><small>{matchWords(device.pairRms)} · both ears</small></>
     : <><b>{fit.rms.toFixed(3)} dB</b><small>{matchWords(fit.rms)}</small></>;
 }
 type Row = { key: string; label: string; fit: FinalizedVariant; device?: DeviceChoice; best?: boolean; note?: string };
 /**
  * One table instead of a box per fit: each number appears once, under a labeled column, and a row is chosen with
  * its radio button. On narrow screens each row becomes a short block with the column names beside the values.
  */
 function fitTable(rows: Row[], caption: string) {
   return <table className="eq-fit-table">
     <caption className="sr-only">{caption}</caption>
     <thead><tr><th scope="col">Main EQ fit</th><th scope="col">Deviation from target</th><th scope="col">Total gain</th><th scope="col">Channel Match</th></tr></thead>
     <tbody>{rows.map(row => {
       const id = `${tableId}-${caption}-${row.key}`;
       const rowKey = `${caption}:${row.key}`;
       const checked = active === row.fit && (pickedRow.startsWith(`${caption}:`) && rows.some(other => `${caption}:${other.key}` === pickedRow && other.fit === active)
         ? pickedRow === rowKey : rows.find(other => other.fit === active) === row);
       const pick = () => { setPickedRow(rowKey); setSelected(candidateKey(row.fit)); };
       return <tr key={row.key} className={`${checked ? "is-selected" : ""}${row.best ? " is-best" : ""}`} onClick={pick}>
         <th scope="row"><div className="eq-fit-choice">
           <input type="radio" id={id} name={`${tableId}-${caption}`} checked={checked} onChange={pick}/>
           <label htmlFor={id}><span>{row.label}</span>{row.note !== "" && <small>{row.note ?? fitterLabel(row.fit)}</small>}</label>
         </div></th>
         <td data-label="Deviation">{deviationCell(row.fit, row.device)}</td>
         <td data-label="Total gain">{gainCell(row.fit, row.device)}</td>
         <td data-label="Channel Match">{matchCell(row.fit, row.device)}</td>
       </tr>;
     })}</tbody>
   </table>;
 }
 const choiceRows: Row[] = [
   ...(recommended ? [{ key: "best", label: "Best fit", fit: recommended, best: true, note: mainEqNote(recommended) }] : []),
   ...(qudelix5kFit ? [{ key: "5k", label: "Qudelix 5K", fit: qudelix5kFit, device: qudelix["5k"], note: mainEqNote(qudelix5kFit) }] : []),
   ...(qudelixFit ? [{ key: "5k-plus", label: "Qudelix 5K Plus", fit: qudelixFit, device: qudelix["5k-plus"], note: mainEqNote(qudelixFit) }] : []),
 ];
 return <div className="eq-candidates">
   {comparison && <GeneratedEqComparison
     key={`${comparison}:${signature}`}
     variants={listeningFits}
     quick={comparison === "pair"}
     signature={signature}
     context={comparisonContext}
     sharedMatch={channelMatch}
     onClose={() => setComparison(null)}
     onChoose={fit => { setSelected(candidateKey(fit)); setComparison(null); }}
   />}
   <h3 className="eq-results-heading">Choose a Fit</h3>
   {choiceRows.length ? fitTable(choiceRows, "Recommended fits") : <p className="eq-results-caveat">No generated fit uses {limits.mainBands} filters or fewer.</p>}
   {hiddenFits > 0 ? showAllFits
     : <p className="eq-results-caveat">{qudelixFit ? "Best fit follows your limits. Qudelix rows always use the device's full filter count." : "No generated fit works on the Qudelix 5K Plus."}</p>}
   <div className="eq-results-actions eq-selected-fit">
     <h3 className="eq-results-heading">Selected · {activeDevice && `Qudelix ${activeDevice.model === "5k" ? "5K" : "5K Plus"} · `}{fitterLabel(active)}</h3>
     <button type="button" onClick={() => onSave(active)}>Save selected EQ to {PERSONAL_AREA_TITLE}</button>
   </div>
   <EqExportControls basename={exportBase(active)} fit={active} match={availableMatch} matchName={comparisonContext.headphones}
     limits={exportLimits} matchPriority={matchPriority} onRecordedDownload={onDownload} savesLocally={savesLocally}/>
   {activeDevice && <p className="eq-results-caveat">For the device files, set Download format to Qudelix and the model to {activeDevice.model === "5k" ? "Qudelix 5K" : "Qudelix 5K Plus"}.</p>}
   <EqResultsPlot plots={plots} active={active} levelMatched={levelMatched} alignment={tuning ? alignment : undefined}/>
   <PeqdbComparison fit={active} variants={variants} context={comparisonContext} sharedMatch={channelMatch} onCompare={onCompare} onChoose={fit => setSelected(candidateKey(fit))}/>
   <details className="eq-results-advanced">
     <summary>Compare all fits</summary>
     <div className="eq-results-audition">
       <button type="button" onClick={() => openComparison("all")}>Listen to {variants.length} generated EQs</button>
       <p>Choose Tie if both fits sound the same to you. If there’s no clear preference, use the best fit.</p>
     </div>
     {fitTable(variants.map(fit => ({ key: candidateKey(fit), label: fitterLabel(fit), fit, best: fit === overall,
       note: isPeqdbMethod(fit.method) && fit.engine !== "peqdb" ? fitSampleRate(fit) > 48_000 ? `Backup method used · PEQdB couldn’t fit this at ${sampleRateLabel(fitSampleRate(fit))}` : "Backup method used · PEQdB unavailable" : fit === overall ? "Closest to target" : "" })), "All generated fits")}
     {quickPair && lowerBoost && <section className="eq-results-audition" aria-label="Lower boost comparison">
       <button type="button" onClick={() => setSelected(candidateKey(lowerBoost))}>Select lower boost</button>
       <button type="button" onClick={() => openComparison("pair")}>Listen to both EQs</button>
       <p>{lowerBoost.rms.toFixed(3)} dB from target · {lowerBoost.peakBoost.toFixed(1)} dB peak boost</p>
     </section>}
 {smoothingPair.length === 2 ? <section className="eq-smoothing-comparison" aria-labelledby={smoothingHeading}>
   <div className="eq-smoothing-header">
     <h3 id={smoothingHeading}>Compare PEQdB Standard and Precise</h3>
     <label><span id={smoothingBandLabel}>Band count</span><select aria-labelledby={smoothingBandLabel} value={compareBands} onChange={event => setComparisonBands(Number(event.target.value) as FitBands)}>
       {availableBands.map(bands => <option key={bands} value={bands}>{bands} bands</option>)}
     </select></label>
   </div>
   <p>Lower deviation means a closer match to your target. Lower peak boost needs less headroom.</p>
   <div className="eq-smoothing-choices" role="group" aria-label="PEQdB fits with the same band count">
     {smoothingPair.map((fit, index) => {
       const other = smoothingPair[1 - index];
       const error = fit.rms.toFixed(2), boost = fit.peakBoost.toFixed(1);
       const closer = fit.rms < other.rms;
       const lessBoost = Number(boost) < Number(other.peakBoost.toFixed(1));
       return <button type="button" className="eq-candidate" key={fit.method} aria-pressed={active === fit}
         onClick={() => { setComparisonBands(fit.bands); setSelected(candidateKey(fit)); }}>
         <strong>{fitterNames[fit.method]}</strong>
         <small>{index === 0 ? "Softens narrow peaks and dips before fitting." : "Follows finer details in the measurement."}</small>
         <span>Average deviation from target <b>{error} dB</b>{closer && <small className="eq-fit-advantage">Closer to target</small>}</span>
         <span>Peak boost <b>{boost} dB</b>{lessBoost && <small className="eq-fit-advantage">Less peak boost</small>}</span>
       </button>;
     })}
   </div>
   <div className="eq-results-audition"><button type="button" onClick={() => openComparison("smoothing")}>Listen to both PEQdB fits</button></div>
 </section> : variants.some(fit => isPeqdbMethod(fit.method) && fit.engine !== "peqdb") ?
   <p className="eq-results-caveat">{fitSampleRate(variants[0]) > 48_000 ? `PEQdB couldn’t fit this headphone at ${sampleRateLabel(fitSampleRate(variants[0]))}.` : "PEQdB was unavailable for this generation."} The backup results can’t stand in for PEQdB Standard and Precise.</p> :
   <p className="eq-results-caveat">Regenerate EQ settings to compare PEQdB Standard and Precise.</p>}
   </details>
   <p className="eq-results-caveat">Deviation from target is the average gap between the predicted response and the target. Lower is closer. Total gain is how much quieter the download plays, Main EQ and Channel Match together, so the filters keep safe headroom. The export controls show the full gain at 1 kHz.</p>
 </div>;
}
