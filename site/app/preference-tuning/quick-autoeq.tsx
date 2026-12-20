"use client";
// Quick AutoEQ: choose headphones, choose a target, see the match, then save and download it.
// The graph previews the match as soon as both are chosen. Generate hands the choices to the editor, which makes every fit and plays the chosen one.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, Download, SlidersHorizontal, Sparkles } from "lucide-react";
import PhoneAppStatus, { OpenInPhoneEq, useAndroidShare } from "@/components/phone-eq-link";
import { useEqExport } from "@/components/eq-export-controls";
import { fitAutoEqAsync } from "@/lib/autoeq-client";
import type { PeqFilter } from "@/lib/autoeq";
import type { ChannelMatch } from "@/lib/channel-balance";
import { downloadLocalFile } from "@/lib/channel-match-export";
import { CHANNEL_MATCH_WIDEBAND_REFERENCE_BANDS } from "@/lib/channel-match-ranking";
import type { Point } from "@/lib/curves";
import { candidateKey, fitsWithinBandLimit } from "@/lib/eq-recommendation";
import { tuningResponsePlot } from "@/lib/eq-response";
import { FIT_BANDS, JOINT_FITTER, WEB_FIT_CANDIDATE_COUNT, fitterLabel, isPeqdbMethod, type FitterSettings } from "@/lib/fitter-settings";
import { graphColor } from "@/lib/graph-theme";
import type { HeadphoneMeasurement } from "@/lib/measurement";
import { PERSONAL_AREA_TITLE } from "@/lib/personal-area";
import { buildQuickQudelixExport, EXPORT_DESTINATIONS, MAX_STACKED_EXTRA_ATTENUATION_DB, supportsContents, type EqExportFile, type ExportDestination, type QudelixModel } from "@/lib/platform-eq-export";
import { levelMatchedExportFit, type FinalizedVariant } from "@/lib/preference-finalize";
import { FIRST_TARGET_ID } from "@/lib/tuning-target-options";
import { quickPlusLimits, type EqDeviceLimits } from "@/lib/use-generated-eq-results";
import { BANDS, SHORT_REGION } from "./regions";
import { TargetSetup, type TargetStart } from "./tuning-baseline-picker";
import "./quick-autoeq.css";

/** The fits ranked as Export ranks them: measured error at the best overall level, closest first, and the one to suggest. */
export function rankQuickFits(variants: FinalizedVariant[], raw: Point[], target: Point[], limit: number) {
  const fits = variants.map(fit => ({ ...fit, rms: levelMatchedExportFit(raw, target, fit.filters).rms })).sort((a, b) => a.rms - b.rms);
  const { best } = fitsWithinBandLimit(fits, limit);
  return { fits, best: best ?? fits[0] };
}

type Result = {
  variants: FinalizedVariant[]; raw: Point[]; target: Point[]; headphones: string; targetName: string; match?: ChannelMatch;
  fitter: FitterSettings; limits: EqDeviceLimits; isSaved: (fit: FinalizedVariant) => string;
};
type Props = {
  /** False until this browser’s saved headphones have been read. */
  ready: boolean; headphones: HeadphoneMeasurement | null; targetId: string; busy: boolean; progress: number; message: string; result: Result | null; replacesEdits: boolean;
  onGenerate: (headphones: HeadphoneMeasurement, target: { id: string; name: string; points: Point[] }) => void; onChange: () => void;
  onPick: (fit: FinalizedVariant) => void; onSave: (fit: FinalizedVariant) => boolean; onDownload: (file: EqExportFile, fit: FinalizedVariant) => void;
  disclosure: string; advancedHref: string; compare: ReactNode; player: ReactNode;
};

type Curves = { raw?: Point[]; target?: Point[]; after?: Point[]; change?: Point[] };
function curvesFor(raw: Point[], target?: Point[], filters?: PeqFilter[]): Curves {
  const goal = target && [...target].sort((a, b) => a[0] - b[0]);
  const plot = tuningResponsePlot(raw, goal, filters ?? [], [], 48000, "shootout", true, 75, { alignPrediction: true });
  if (!filters) return { raw: plot.raw, target: plot.target };
  const rawAt = new Map(plot.raw);
  return { raw: plot.raw, target: plot.target, after: plot.after, change: plot.after?.map(([hz, db]): Point => [hz, db - (rawAt.get(hz) ?? db)]) };
}

// AutoEQ is a wide colored line and the target a thin dotted one drawn over it, so both can be followed even where they meet.
const CURVES = {
  raw: { label: "Your headphones now", color: graphColor("#93a1ad", "#6b7a86"), width: 2, dash: undefined },
  after: { label: "With AutoEQ", color: "url(#qa-colors)", width: 6, dash: undefined },
  target: { label: "Target", color: graphColor("#ffffff", "#10161b"), width: 2, dash: "1 6" },
} as const;
const ORDER = ["raw", "after", "target"] as const;
const TICKS: readonly [number, string][] = [[20, "20"], [100, "100"], [500, "500"], [1000, "1k"], [5000, "5k"], [10000, "10k"], [20000, "20k"]];
const inRange = (points: Point[]) => points.filter(([hz]) => hz >= 20 && hz <= 20000);

function QuickGraph({ curves, working }: { curves: Curves | null; working: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [{ width, height }, setSize] = useState({ width: 720, height: 420 });
  useEffect(() => {
    const node = box.current;
    if (!node) return;
    // Size the viewBox in units of the graph's 13px type, so larger text also gets more space between ticks.
    const observer = new ResizeObserver(() => {
      if (!node.clientWidth || !node.clientHeight) return;
      const scale = parseFloat(getComputedStyle(node).fontSize) / 13;
      setSize({ width: node.clientWidth / scale, height: node.clientHeight / scale });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const narrow = width < 520, stagger = width < 375, shown = ORDER.filter(key => curves?.[key]?.length);
  const levels = shown.flatMap(key => inRange(curves![key]!).map(([, db]) => db));
  // At least 30 dB tall, so a small difference never looks like a big one.
  const high = Math.ceil(Math.max(90, ...levels) / 5) * 5, low = Math.max(high - 60, Math.floor(Math.min(60, ...levels) / 5) * 5);
  const reach = Math.max(6, Math.ceil(Math.max(0, ...inRange(curves?.change ?? []).map(([, db]) => Math.abs(db))) / 3) * 3);
  const left = 40, right = width - 12, top = stagger ? 40 : 26, bottom = height - 22;
  const frequencyTicks = TICKS.filter(([hz]) => {
    if (hz === 500 || hz === 10000) return !narrow;
    if (hz === 5000) return width >= 285;
    if (hz === 100) return width >= 200;
    return true;
  });
  const stripHeight = Math.round((bottom - top) * .24), plotBottom = bottom - stripHeight - 30, stripTop = bottom - stripHeight, zero = stripTop + stripHeight / 2;
  const x = (hz: number) => left + (right - left) * Math.log(hz / 20) / Math.log(1000);
  const y = (db: number) => top + (plotBottom - top) * (high - db) / (high - low);
  const change = (db: number) => zero - db / reach * stripHeight / 2;
  const path = (points: Point[], level: (db: number) => number) => inRange(points).map(([hz, db], i) => `${i ? "L" : "M"}${x(hz).toFixed(1)} ${level(db).toFixed(1)}`).join("");
  const step = (high - low) / (plotBottom - top) * 34 > 10 ? 20 : 10;
  const ticks = Array.from({ length: Math.floor((high - low) / step) + 1 }, (_, i) => Math.ceil(low / step) * step + i * step).filter(db => db <= high);
  const changeLine = curves?.change && path(curves.change, change);
  return <div className="qa-graph">
    <div className="qa-plot" ref={box}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={shown.length ? `Two graphs from 20 hertz to 20 kilohertz. The first shows level in decibels with every curve at the target’s level: ${shown.map(key => CURVES[key].label.toLowerCase()).join(", ")}.${changeLine ? ` The second shows how much AutoEQ turns each part up or down, within ${reach} decibels.` : ""}` : "Empty graph. Choose your headphones to see their sound."}>
        <defs>
          <linearGradient id="qa-colors" gradientUnits="userSpaceOnUse" x1={left} x2={right} y1="0" y2="0">{BANDS.map(band => <stop key={band.name} offset={(x(Math.sqrt(band.low * Math.min(20000, band.high))) - left) / (right - left)} stopColor={graphColor(band.color, band.lightColor)}/>)}</linearGradient>
          <clipPath id="qa-clip"><rect x={left} y={top} width={right - left} height={Math.max(0, plotBottom - top)}/></clipPath>
        </defs>
        {BANDS.map((band, i) => { const from = x(band.low), to = x(Math.min(20000, band.high));
          const showLabel = width >= 235 || i % 2 === 1;
          const upperRow = stagger && (width < 235 ? i === 3 : i % 2 === 0);
          return <g key={band.name}>
          {band.low > 20 && <line x1={from} x2={from} y1={top} y2={bottom} className="qa-grid"/>}
          {showLabel && <text className="qa-region" x={(from + to) / 2} y={top - (upperRow ? 24 : 10)} textAnchor="middle" style={{ fill: graphColor(band.color, band.lightColor) }}>{narrow ? SHORT_REGION[band.name] ?? band.name : band.name}</text>}</g>; })}
        {ticks.map(db => <g key={db}><line x1={left} x2={right} y1={y(db)} y2={y(db)} className="qa-grid"/><text x={left - 7} y={y(db) + 4} textAnchor="end">{db}</text></g>)}
        {frequencyTicks.map(([hz, label]) => <text key={hz} x={x(hz)} y={bottom + 18} textAnchor={hz === 20 ? "start" : hz === 20000 ? "end" : "middle"}>{label}{hz === 20000 ? " Hz" : ""}</text>)}
        <text x={left + 6} y={top + 16}>dB</text>
        <g clipPath="url(#qa-clip)">{shown.map(key => <path key={key} className={`qa-line qa-line-${key}`} d={path(curves![key]!, y)} pathLength={key === "after" ? 1 : undefined} fill="none" stroke={CURVES[key].color} strokeWidth={CURVES[key].width} strokeDasharray={CURVES[key].dash} strokeLinecap="round" strokeLinejoin="round"/>)}</g>
        <text x={left} y={stripTop - 8} className="qa-strip-title">{width < 200 ? "EQ change" : narrow ? "What AutoEQ changes" : "What AutoEQ turns up and down"}</text>
        <line x1={left} x2={right} y1={zero} y2={zero} className="qa-zero"/>
        {[reach, 0, -reach].map(db => <text key={db} x={left - 7} y={change(db) + (db > 0 ? 8 : db < 0 ? 0 : 4)} textAnchor="end">{db > 0 ? "+" : db < 0 ? "−" : ""}{Math.abs(db)}</text>)}
        {changeLine && <><path d={`${changeLine}L${right} ${zero}L${left} ${zero}Z`} fill="url(#qa-colors)" fillOpacity=".35"/><path d={changeLine} fill="none" stroke="url(#qa-colors)" strokeWidth="2"/></>}
      </svg>
      {!shown.length && <p className="qa-empty">Choose your headphones to see their response</p>}
      {working}
    </div>
    <ul className="qa-legend">{shown.map(key => <li key={key}><svg width="34" height="8" aria-hidden="true">
      {key === "after" ? <><defs><linearGradient id="qa-legend-colors">{BANDS.map((band, i) => <stop key={band.name} offset={i / 5} stopColor={graphColor(band.color, band.lightColor)}/>)}</linearGradient></defs><rect x="1" y="1" width="32" height="6" rx="3" fill="url(#qa-legend-colors)"/></>
        : <line x1="3" x2="31" y1="4" y2="4" stroke={CURVES[key].color} strokeWidth={CURVES[key].width} strokeDasharray={CURVES[key].dash} strokeLinecap="round"/>}
    </svg>{CURVES[key].label}</li>)}</ul>
  </div>;
}

const MAIN_NAME = "quick-autoeq";
/** Plain TXT formats hold one EQ for both ears, so their Channel Match comes as an Equalizer APO TXT, which keeps the two sides. */
const matchFormat = (destination: ExportDestination): ExportDestination => supportsContents(destination, "match") ? destination : "equalizerapo";
/** Qudelix's Main EQ and Channel Match files are two banks of one preset. */
function QuickSave({ fit, qudelix, onDevice, result, onSave, onDownload, disclosure }: {
  fit: FinalizedVariant; qudelix?: ReturnType<typeof buildQuickQudelixExport>; onDevice: (model?: QudelixModel) => void;
  result: Result; onSave: Props["onSave"]; onDownload: Props["onDownload"]; disclosure: string;
}) {
  const { match, limits, headphones, targetName } = result, id = useId();
  const eq = useEqExport({ basename: `${MAIN_NAME}-${fit.bands}band-${fit.method}`, fit, match, limits, onRecordedDownload: onDownload, start: { contents: "main", destination: "equalizerapo" } });
  const { destination, model } = eq;
  const canOpenPhoneEq = useAndroidShare();
  const pair = useEqExport({ basename: MAIN_NAME, match: destination === "qudelix" ? undefined : match, limits, start: { contents: "match", destination: "equalizerapo" } });
  const phone = destination === "phone-eq" || destination === "qudelix";
  const saveFit = qudelix?.fit ?? fit;
  const saved = result.isSaved(saveFit);
  const eqIssue = qudelix ? qudelix.issue : eq.issue;
  const matchIssue = !match ? "Channel Match needs a left and a right measurement. Choose Change, then add both files."
    : qudelix ? qudelix.matchIssue ?? qudelix.issue : pair.issue;
  function chooseFormat(next: ExportDestination) {
    onDevice(next === "qudelix" ? model : undefined);
    eq.setDestination(next);
    pair.setDestination(matchFormat(next));
  }
  function downloadEq() {
    if (!saved) onSave(saveFit);
    const file = qudelix?.mainFile;
    if (file) downloadLocalFile(file.filename, file.text, file.mime);
    else if (!qudelix) eq.download();
  }
  function downloadMatch() {
    const file = qudelix?.matchFile;
    if (file) downloadLocalFile(file.filename, file.text, file.mime);
    else if (!qudelix) pair.download();
  }
  return <div className="qa-save">
    <label className="qa-field"><span>Format</span><select value={destination} aria-describedby={`${id}-help`} onChange={event => chooseFormat(event.target.value as ExportDestination)}>
      {(Object.entries(EXPORT_DESTINATIONS) as [ExportDestination, string][]).map(([value, name]) => <option key={value} value={value}>{value === "qudelix" ? "YYEQ 5K (Qudelix hardware)" : value === "phone-eq" ? "YYEQ PhoneEQ (Android system EQ)" : name}</option>)}
    </select></label>
    {qudelix && <>
      <label className="qa-field"><span>Model</span><select value={model} onChange={event => { const next = event.target.value as QudelixModel; eq.setModel(next); onDevice(next); }}><option value="5k">Qudelix 5K</option><option value="5k-plus">Qudelix 5K Plus</option></select></label>
      {!qudelix.score && <p className="qa-note">Use these files in <strong>YYEQ 5K</strong> for your Qudelix. For system-wide Android EQ, choose <strong>YYEQ PhoneEQ</strong> above.</p>}
      {qudelix.fit && qudelix.fit !== fit && <p className="qa-note">This export uses the best compatible {qudelix.fit.filters.length}-band fit for the selected model{qudelix.matchFile ? " with room for Channel Match" : ""}.</p>}
    </>}
    {qudelix?.capGainRecoveredDb !== undefined && <p className="qa-note" role="status">{MAX_STACKED_EXTRA_ATTENUATION_DB} dB cap applied. Recovered {qudelix.capGainRecoveredDb.toFixed(2)} dB of gain in the combined export.</p>}
    <div className="qa-actions">
      <button type="button" className="pt-btn pt-primary" disabled={!!eqIssue} onClick={downloadEq}><Download size={18} aria-hidden="true"/>Download EQ</button>
      <button type="button" className="pt-btn" disabled={!!matchIssue} aria-describedby={`${id}-match`} onClick={downloadMatch}><Download size={18} aria-hidden="true"/>Download Channel Match</button>
    </div>
    <p className="qa-note" id={`${id}-match`}>{matchIssue ? matchIssue
      : qudelix?.score ? <>Import both files in <strong>YYEQ 5K</strong>. USR holds {Math.min(10, fit.filters.length)} Main filters. SPK holds {fit.filters.length > 10 && <>the other {fit.filters.length - 10} Main filters and </>}{qudelix.score.count} matching filters per ear.</>
      : qudelix ? <>Import the EQ into <strong>Main EQ (USR)</strong> and Channel Match into <strong>Channel Match (SPK)</strong>. Use both files for this fit.</>
      : destination === "phone-eq" ? <>Use <strong>Open in PhoneEQ</strong> to send the EQ and Channel Match together as one preset{canOpenPhoneEq ? "." : " from your Android phone."}</>
      : supportsContents(destination, "match") ? <><strong>Channel Match</strong> evens out your left and right sides. Use it alongside the EQ.</>
      : <><strong>Channel Match</strong> evens out your left and right sides. Channel Match downloads as an Equalizer APO TXT for this format.</>}</p>
    <div className="qa-actions">
      {saved ? null : <button type="button" className="pt-btn" onClick={() => onSave(saveFit)}>Save only</button>}
      {destination === "phone-eq" && <OpenInPhoneEq className="pt-btn" eq={{ name: `${headphones} → ${targetName}`, filters: fit.filters, preamp: fit.preamp, match }} onShared={() => { if (!saved) onSave(fit); }}/>}
    </div>
    {eqIssue && <p className="qa-note" role="status">{eqIssue}</p>}
    {saved && <p className="pt-saved-note" role="status"><Check size={18} aria-hidden="true"/><span>Saved as <strong>{saved}</strong>. <Link href="/shootout?tab=eqs" prefetch={false}>Open {PERSONAL_AREA_TITLE}</Link></span></p>}
    {(qudelix ? [] : [eq.shown, pair.shown]).map((shown, i) => shown && <div key={i} className="qa-shown">
      <p className="qa-note" role="status">{shown.message}</p>
      {shown.files && <div className="qa-actions">{shown.files.map(item => <a key={item.filename} className="pt-btn" download={item.filename} href={`data:${item.mime};charset=utf-8,${encodeURIComponent(item.text)}`}>{item.label}</a>)}</div>}
    </div>)}
    {phone && <PhoneAppStatus app={destination} saved={!!saved}/>}
    <details className="qa-more"><summary>How to use these files, and what is kept</summary>
      {qudelix?.score && <p>The 5K Plus has 30 slots per ear. We compare both ears with the target at 48 kHz after rounding the filters. Both ears share one volume adjustment. The scores show RMS error in dB. The first 10 Main filters go in USR. Any remaining Main filters go in both sides of SPK alongside Channel Match.</p>}
      <p id={`${id}-help`}>{eq.help ?? "Import this TXT in your EQ app."}</p>
      <p>Saving puts the EQ in {PERSONAL_AREA_TITLE} in this browser. If you turned on <a href="/account-sync">Sync</a>, your other devices get it too.</p>
      <p>{disclosure}</p>
    </details>
  </div>;
}

function OtherFits({ fits, best, chosen, limit, onPick }: { fits: FinalizedVariant[]; best: FinalizedVariant; chosen: FinalizedVariant; limit: number; onPick: Props["onPick"] }) {
  const closest = fits[0].rms, furthest = Math.max(closest + .5, ...fits.map(fit => fit.rms));
  return <details className="qa-fits"><summary>Compare all {fits.length} fits</summary>
    <p className="qa-note">These scores compare Main EQ alone, before device rounding and Channel Match. Your Main EQ limit is {limit} filters.</p>
    <div role="group" aria-label="All fits">{FIT_BANDS.map(bands => <div key={bands} className="qa-fit-group"><h3>{bands} bands</h3>{fits.filter(fit => fit.bands === bands).map(fit =>
      <button type="button" key={candidateKey(fit)} aria-pressed={candidateKey(fit) === candidateKey(chosen)} onClick={() => onPick(fit)}>
        <span>{fitterLabel(fit).split(" · ").slice(0, -1).join(" · ")}{candidateKey(fit) === candidateKey(best) && <b>Best Main EQ</b>}{isPeqdbMethod(fit.method) && fit.engine !== "peqdb" && <small>Backup method used</small>}</span>
        <i aria-hidden="true" style={{ inlineSize: `${Math.round(100 * fit.rms / furthest)}%` }}/><em>{fit.rms.toFixed(2)} dB</em>
      </button>)}</div>)}</div>
  </details>;
}

export default function QuickAutoEq({ ready, headphones, targetId, busy, progress, message, result, replacesEdits, onGenerate, onChange, onPick, onSave, onDownload, disclosure, advancedHref, compare, player }: Props) {
  const [pairPending, setPairPending] = useState(false);
  const [choice, setChoice] = useState<TargetStart>({ mode: "target", measurement: headphones, target: null });
  // The editor restores its headphones a moment after the first render; take them while nothing has been chosen here.
  const [offered, setOffered] = useState(headphones);
  if (headphones !== offered) { setOffered(headphones); if (headphones && !choice.measurement) setChoice({ ...choice, measurement: headphones }); }
  const { measurement, target } = choice;
  // The preview is the same All-Band Fit the editor starts from. It stays here until Generate is pressed.
  const [preview, setPreview] = useState<{ measurement: HeadphoneMeasurement; target: TargetStart["target"]; filters?: PeqFilter[] } | null>(null);
  useEffect(() => {
    if (!measurement?.points.length || !target) return;
    const request = new AbortController();
    fitAutoEqAsync({ raw: measurement.points, targets: [target.points], kind: "shootout", ...JOINT_FITTER, headphoneType: measurement.type, sampleRate: 48000 }, request.signal)
      .then(([fit]) => { if (!request.signal.aborted) setPreview({ measurement, target, filters: fit.filters }); })
      .catch(() => { if (!request.signal.aborted) setPreview({ measurement, target }); });
    return () => request.abort();
  }, [measurement, target]);
  const previewed = preview?.measurement === measurement && preview?.target === target ? preview : null;
  const { variants, raw, target: goal, limits: savedLimits, match } = result ?? {};
  const [device, setDevice] = useState<QudelixModel>();
  const automaticMatch = !!match && match.channelMatchMode !== "custom";
  const limits = useMemo(() => device === "5k-plus" && savedLimits && automaticMatch
    ? quickPlusLimits(savedLimits) : savedLimits, [device, savedLimits, automaticMatch]);
  const ranked = useMemo(() => variants && raw && goal && limits && rankQuickFits(variants, raw, goal, limits.mainBands),
    [variants, raw, goal, limits]);
  const [manualKey, setManualKey] = useState<string>();
  const manual = manualKey ? ranked?.fits.find(fit => candidateKey(fit) === manualKey) : undefined;
  const preferred = manual ?? ranked?.best;
  const qudelix = useMemo(() => device && ranked && preferred && limits
    ? buildQuickQudelixExport({ preferred, ranked: ranked.fits, manual: !!manual, target: goal, match, limits, model: device, basename: MAIN_NAME })
    : undefined, [device, ranked, preferred, manual, goal, match, limits]);
  const score = qudelix?.score;
  const chosen = score?.fit ?? preferred;
  // Selecting a model can also change the Main fit. Keep the editor's audition on the displayed method and size.
  useEffect(() => {
    if (chosen && result && (chosen.method !== result.fitter.method || chosen.bands !== result.fitter.bands)) onPick(chosen);
  }, [chosen, result, onPick]);
  const curves = useMemo<Curves | null>(() => result && chosen ? curvesFor(result.raw, result.target, chosen.filters)
    : measurement?.points.length ? curvesFor(measurement.points, target?.points, previewed?.filters) : null, [result, chosen, measurement, target, previewed]);
  const before = useMemo(() => raw && goal ? levelMatchedExportFit(raw, goal, []).rms : 0, [raw, goal]);
  const heading = useRef<HTMLHeadingElement>(null), done = !!result;
  useEffect(() => { if (done) heading.current?.focus({ preventScroll: true }); }, [done]);
  const fitting = !result && !!measurement && !!target && !previewed;
  return <div className="pt-content qa-page">
    <header className="qa-top">
      <h1>Quick AutoEQ</h1>
      <p>{result ? "Listen with or without EQ." : "AutoEQ matches your headphones to the sound you choose."}</p>
      {result && compare}
    </header>
    <div className="qa-body">
      <QuickGraph curves={curves} working={busy ? <div className="pt-generating" role="status"><span>Generating AutoEQ · fit {Math.min(progress + 1, WEB_FIT_CANDIDATE_COUNT)} of {WEB_FIT_CANDIDATE_COUNT}</span><progress className="pt-finalize-progress" max={WEB_FIT_CANDIDATE_COUNT} value={progress} aria-label="Generating AutoEQ"/></div>
        : fitting ? <div className="pt-generating" role="status"><span>Drawing your AutoEQ…</span><i aria-hidden="true"/></div> : null}/>
      <section className="qa-panel" aria-label={result ? "Your AutoEQ" : "Set up AutoEQ"}>
        {result && ranked && chosen && limits ? <div className="qa-result">
          <h2 ref={heading} tabIndex={-1}>Your AutoEQ is ready</h2>
          <p className="qa-pair"><strong>{result.headphones}</strong> matched to <strong>{result.targetName}</strong> <button type="button" className="pt-link-button" onClick={() => { setDevice(undefined); setManualKey(undefined); onChange(); }}>Change</button></p>
          <p className="qa-fit" role="status">
            <strong>{manual ? "Your pick" : qudelix?.balancePreferred ? "Better channel balance" : score ? "Best 5K Plus fit" : "Best fit"}</strong> ·{" "}
            {score ? <>{chosen.filters.length} Main + {score.count} Channel Match filters per ear.{" "}
              <b>{score.rms.toFixed(2)} dB</b> from target.</>
              : <>{fitterLabel(chosen)}. Typical distance from the target: {before.toFixed(1)} dB before, <b>{chosen.rms.toFixed(2)} dB with AutoEQ</b>.</>}
            {manual && <> <button type="button" className="pt-link-button" onClick={() => setManualKey(undefined)}>Back to best fit</button></>}
          </p>
          {qudelix?.matchRms && <div className="qa-note" role="status">
            <div><strong>Channel Match RMS</strong> · {qudelix.matchRms.recommended.toFixed(3)} dB · 100 Hz–10 kHz · used by Recommended</div>
            <div><strong>Wideband L/R RMS</strong> · {qudelix.matchRms.wideband.toFixed(2)} dB · 20 Hz–20 kHz, weighted · Recommended guard above {CHANNEL_MATCH_WIDEBAND_REFERENCE_BANDS} bands</div>
          </div>}
          <QuickSave key={result.match ? "match" : "main"} fit={chosen} qudelix={qudelix} onDevice={setDevice} result={result} onSave={onSave} onDownload={onDownload} disclosure={disclosure}/>
          <OtherFits fits={ranked.fits} best={ranked.best} chosen={chosen} limit={limits.mainBands} onPick={fit => setManualKey(candidateKey(fit))}/>
          <Link href={advancedHref} prefetch={false} className="pt-btn qa-adjust"><SlidersHorizontal size={16} aria-hidden="true"/>Adjust to my taste in Advanced tuning</Link>
        </div> : <>
          {ready && <TargetSetup value={choice} onChange={setChoice} disabled={busy} headings={["1. Your headphones", "2. The sound you want"]} pairedUpload onPairPendingChange={setPairPending} restoreTargetId={targetId !== "flat" ? targetId : FIRST_TARGET_ID}/>}
          <div className="qa-go">
            <button type="button" className="pt-btn pt-primary" disabled={busy || pairPending || !measurement || !target} onClick={() => { if (measurement && target) onGenerate(measurement, target); }}><Sparkles size={18} aria-hidden="true"/>{busy ? "Generating…" : "Generate AutoEQ"}</button>
            <p className="qa-note">{pairPending ? "Finish or cancel the paired upload first." : message || (!measurement ? "Choose your headphones first." : !target ? "Choose a target sound." : replacesEdits ? "This replaces your adjustments in Advanced tuning. Undo there brings them back." : "Next: save it, download it or try other fits.")}</p>
          </div>
        </>}
      </section>
    </div>
    {result && player}
  </div>;
}
