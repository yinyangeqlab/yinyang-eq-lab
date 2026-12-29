"use client";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import EqCurvePreview, { type EqPreviewCurves } from "@/components/eq-curve-preview";
import { BANDS, bandColor, SHORT_REGION } from "@/app/preference-tuning/regions";
import type { Point } from "@/lib/curves";
import { tuningResponsePlot } from "@/lib/eq-response";
import { recommendedTuningTargets, loadTuningTargets, type TuningTargetOption } from "@/lib/tuning-target-options";
import { curveAt, frequencyGrid, guidedFilters, responseAt, type Bands, type Baseline } from "@/lib/guided-tuning";

const GUIDED_LABELS = { after: "With Your Tuning", change: "What your tuning turns up and down", changeShort: "What your tuning changes" };
/** Beside the control there is room for the whole preview. Above it there is only room for what the tuning changes. The width matches guided.css. */
const BESIDE = "(min-width: 52rem)";
const watchRoom = (listener: () => void) => { const query = matchMedia(BESIDE); query.addEventListener("change", listener); return () => query.removeEventListener("change", listener); };
const useRoom = () => useSyncExternalStore(watchRoom, () => matchMedia(BESIDE).matches, () => true);

/** The lower half of the curve preview on its own, small enough to stay on a phone's screen with the control. */
function ChangeStrip({ change }: { change: Point[] }) {
  const box = useRef<HTMLDivElement>(null), id = `gt-strip-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [{ width, height }, setSize] = useState({ width: 343, height: 84 });
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => { const { width, height } = entry.contentRect; if (width && height) setSize({ width, height }); });
    if (box.current) observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  const left = 30, right = width - 4, top = 20, bottom = height - 18, zero = (top + bottom) / 2, reach = Math.max(6, Math.ceil(Math.max(...change.map(([, db]) => Math.abs(db))) / 3) * 3);
  const x = (hz: number) => left + (right - left) * Math.log(hz / 20) / Math.log(1000), y = (db: number) => zero - db / reach * (bottom - top) / 2;
  const line = change.map(([hz, db], i) => `${i ? "L" : "M"}${x(hz).toFixed(1)} ${y(db).toFixed(1)}`).join("");
  return <div ref={box} className="gt-strip"><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${GUIDED_LABELS.change}, in decibels from 20 hertz to 20 kilohertz.`}>
    <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1={left} x2={right} y1="0" y2="0">{BANDS.map(band => <stop key={band.name} offset={(x(Math.sqrt(band.low * Math.min(20000, band.high))) - left) / (right - left)} stopColor={bandColor(band)}/>)}</linearGradient></defs>
    {BANDS.map(band => { const from = x(band.low), to = x(Math.min(20000, band.high)); return <g key={band.name}>{band.low > 20 && <line className="gt-strip-grid" x1={from} x2={from} y1={top} y2={bottom}/>}
      <text className="gt-strip-region" x={to === right ? width : (from + to) / 2 - (band.low !== 4000 ? 0 : width < 330 ? 8 : width < 420 ? 4 : 0)} y={13} textAnchor={to === right ? "end" : "middle"} style={{ fill: bandColor(band) }}>{SHORT_REGION[band.name] ?? band.name}</text></g>; })}
    <line className="gt-strip-zero" x1={left} x2={right} y1={zero} y2={zero}/>
    {[reach, -reach].map(db => <text key={db} x={left - 5} y={y(db) + (db > 0 ? 9 : 1)} textAnchor="end">{db > 0 ? "+" : "−"}{Math.abs(db)}</text>)}
    <text x={left - 5} y={zero + 5} textAnchor="end">dB</text>
    {([[20, "20"], [100, "100"], [1000, "1k"], [10000, "10k"]] as const).map(([hz, label]) => <text key={hz} x={x(hz)} y={height - 3} textAnchor={hz === 20 ? "start" : "middle"}>{label}</text>)}
    <path d={`${line}L${right} ${zero}L${left} ${zero}Z`} fill={`url(#${id})`} fillOpacity=".35"/><path d={line} fill="none" stroke={`url(#${id})`} strokeWidth="2.5" strokeLinejoin="round"/>
  </svg></div>;
}

/** Harman, YinYang II and Diamond, without the one the run started from. They load with the page and are never kept with the run. */
function useReferences(baseline: Baseline, type?: "ie" | "oe") {
  const wanted = !!type && !!baseline.predicted && !!baseline.target, [rows, setRows] = useState<TuningTargetOption[]>([]);
  useEffect(() => {
    if (!wanted) return;
    let here = true;
    // Without them the graph is still complete, so a list that cannot be read is left out quietly.
    loadTuningTargets().then(list => { if (here) setRows(list); }, () => {});
    return () => { here = false; };
  }, [wanted]);
  return useMemo(() => !wanted ? [] : recommendedTuningTargets(type).flatMap(({ id, name }) => {
    const row = id !== baseline.targetId && rows.find(item => item.id === id);
    if (!row || row.points.length < 2) return [];
    const points = [...row.points].sort((a, b) => a[0] - b[0]), level = curveAt(points, 1000);
    return [{ name, points: points.map(([hz, db]): Point => [hz, db - level + 75]) }];
  }), [wanted, type, rows, baseline.targetId]);
}

/** The same curve preview as Quick AutoEQ. The tuning is drawn with the same biquads and sample rate as the live chain.
 * For a target kept here, the starting sound is the measured headphone with its fitted filters, at the target's level. */
export default function GuidedGraph({ baseline, bands, slim, compare }: { baseline: Baseline; bands: Bands; /** Also draws the well-known targets for these headphones, to compare with. */ compare?: "ie" | "oe"; /** Only what the tuning changes, wherever the whole preview would push the control off the screen. */ slim?: boolean }) {
  const { predicted, target, sampleRate } = baseline, room = useRoom(), references = useReferences(baseline, compare);
  const start = useMemo(() => {
    // Without a measurement only the changes are known, so they are drawn around 0 dB, like in Advanced Tuning.
    if (!predicted) return { raw: frequencyGrid(181).map((hz): Point => [hz, 0]), target: undefined };
    const plot = tuningResponsePlot(predicted, target && [...target].sort((a, b) => a[0] - b[0]), [], [], sampleRate, "shootout", true, 75, { alignPrediction: true });
    return { raw: plot.after ?? [], target: plot.target };
  }, [predicted, target, sampleRate]);
  const filters = guidedFilters(bands);
  const change = start.raw.map(([hz]): Point => [hz, responseAt(hz, filters, sampleRate)]);
  if (slim && !room) return <ChangeStrip change={change}/>;
  const curves: EqPreviewCurves = { raw: start.raw, target: start.target, after: start.raw.map(([hz, db], i): Point => [hz, db + change[i][1]]), change };
  return <EqCurvePreview references={references} relative={!predicted} curves={curves} labels={{ ...GUIDED_LABELS, ...(references.length ? { target: `Target: ${baseline.name}` } : {}), raw: predicted ? "Starting Sound" : "Starting Sound (0 dB)" }}/>;
}
