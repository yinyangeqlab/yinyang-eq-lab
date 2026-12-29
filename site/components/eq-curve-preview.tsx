"use client";
// The curve preview shared by Quick AutoEQ and Guided tuning, so both show a headphone, its target and an EQ the same way.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { BANDS, SHORT_REGION, bandColor } from "@/app/preference-tuning/regions";
import type { PeqFilter } from "@/lib/autoeq";
import type { Point } from "@/lib/curves";
import { tuningResponsePlot } from "@/lib/eq-response";
import { graphColor } from "@/lib/graph-theme";
import "./eq-curve-preview.css";

export type EqPreviewCurves = { raw?: Point[]; target?: Point[]; after?: Point[]; change?: Point[] };
/** A measured headphone, its target and the EQ’s predicted result, each at the target’s level. */
export function eqPreviewCurves(raw: Point[], target?: Point[], filters?: PeqFilter[], sampleRate = 48000): EqPreviewCurves {
  const goal = target && [...target].sort((a, b) => a[0] - b[0]);
  const plot = tuningResponsePlot(raw, goal, filters ?? [], [], sampleRate, "shootout", true, 75, { alignPrediction: true });
  if (!filters) return { raw: plot.raw, target: plot.target };
  const rawAt = new Map(plot.raw);
  return {
    raw: plot.raw,
    target: plot.target,
    after: plot.after,
    change: plot.after?.map(([hz, db]): Point => [hz, db - (rawAt.get(hz) ?? db)])
  };
}

// AutoEQ is a wide colored line and the target a thin dashed one drawn over it, so both can be followed even where they meet.
const CURVES = {
  raw: { color: graphColor("#93a1ad", "#6b7a86"), width: 2, dash: undefined },
  after: { color: "", width: 6, dash: undefined },
  target: { color: graphColor("#ffffff", "#10161b"), width: 2, dash: "9 8" },
} as const;
/** Other targets, for comparison only: thin, gray and each with its own pattern. */
const REFERENCE = { color: graphColor("#93a1ad", "#6b7a86"), width: 1.5, dashes: ["1 5", "10 4 1 4", "4 4"] };
const ORDER = ["raw", "after", "target"] as const;
const TICKS: readonly [number, string][] = [
  [20, "20"],
  [100, "100"],
  [500, "500"],
  [1000, "1k"],
  [5000, "5k"],
  [10000, "10k"],
  [20000, "20k"]
];
const inRange = (points: Point[]) => points.filter(([hz]) => hz >= 20 && hz <= 20000);

export type EqPreviewLabels = { raw: string; after: string; target: string; change: string; changeShort: string; empty: string };
const QUICK_LABELS: EqPreviewLabels = {
  raw: "Your Headphones Now",
  after: "With AutoEQ",
  target: "Target",
  change: "What AutoEQ turns up and down",
  changeShort: "What AutoEQ changes",
  empty: "Choose your headphones to see their response"
};

/** The curve preview shared by Quick AutoEQ and Guided tuning: the sound before, the sound with EQ and the target, with the EQ's own change underneath. */
export default function EqCurvePreview({ curves, working, labels, className, relative = false, references = [] }: {
  curves: EqPreviewCurves | null;
  /** Named targets to compare with, at the same level as the target. */
  references?: readonly { name: string; points: Point[] }[];
  /** The curves are changes around 0 dB, not levels. The change is then the graph itself, so it is not drawn again underneath. */
  relative?: boolean;
  working?: ReactNode;
  labels?: Partial<EqPreviewLabels>;
  className?: string
}) {
  const text = { ...QUICK_LABELS, ...labels }, id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const colors = `eqp-colors-${id}`, clip = `eqp-clip-${id}`, legendColors = `eqp-legend-${id}`;
  const box = useRef<HTMLDivElement>(null);
  const [{ width, height }, setSize] = useState({ width: 720, height: 420 });
  useEffect(() => {
    const node = box.current;
    if (!node) return;
    // Size the viewBox in units of the graph's 13px type, so larger text also gets more space between ticks.
    const observer = new ResizeObserver(() => {
      if (!node.clientWidth || !node.clientHeight) return;
      const scale = parseFloat(getComputedStyle(node).fontSize) / 13;
      const width = node.clientWidth / scale, height = node.clientHeight / scale;
      setSize(current => current.width === width && current.height === height ? current : { width, height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const narrow = width < 520, snug = width < 680, stagger = width < 375, shown = ORDER.filter(key => curves?.[key]?.length);
  const levels = [...shown.map(key => curves![key]!), ...references.map(row => row.points)].flatMap(points => inRange(points).map(([, db]) => db));
  // At least 30 dB tall, so a small difference never looks like a big one. Changes keep 0 dB in the middle.
  const high = Math.ceil(Math.max(relative ? 15 : 90, ...levels.map(db => relative ? Math.abs(db) : db)) / 5) * 5, low = relative ? -high : Math.max(high - 60, Math.floor(Math.min(60, ...levels) / 5) * 5);
  const reach = Math.max(6, Math.ceil(Math.max(0, ...inRange(curves?.change ?? []).map(([, db]) => Math.abs(db))) / 3) * 3);
  const left = 40, right = width - 12, top = stagger ? 40 : 26, bottom = height - 22;
  const frequencyTicks = TICKS.filter(([hz]) => {
    if (hz === 10000) return !snug;
    if (hz === 500) return !narrow;
    if (hz === 5000) return width >= 285;
    if (hz === 100) return width >= 200;
    return true;
  });
  const stripHeight = Math.round((bottom - top) * .24), plotBottom = relative ? bottom : bottom - stripHeight - 30, stripTop = bottom - stripHeight, zero = stripTop + stripHeight / 2;
  const x = (hz: number) => left + (right - left) * Math.log(hz / 20) / Math.log(1000);
  const y = (db: number) => top + (plotBottom - top) * (high - db) / (high - low);
  const change = (db: number) => zero - db / reach * stripHeight / 2;
  const path = (points: Point[], level: (db: number) => number) => inRange(points).map(([hz, db], i) => `${i ? "L" : "M"}${x(hz).toFixed(1)} ${level(db).toFixed(1)}`)
    .join(
    ""
  );
  const step = relative ? 5 : (high - low) / (plotBottom - top) * 34 > 10 ? 20 : 10;
  const ticks = Array.from({ length: Math.floor((high - low) / step) + 1 }, (_, i) => Math.ceil(low / step) * step + i * step)
    .filter(db => db <= high);
  const changeLine = relative ? undefined : curves?.change && path(curves.change, change);
  return <div className={className ? `eqp ${className}` : "eqp"}>
    <div className="eqp-plot" ref={box}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={shown.length
          ? relative ? `Graph from 20 hertz to 20 kilohertz of how much each part is turned up or down, within ${high} decibels: ${shown.map(key => text[key].toLowerCase()).join(", ")}.` : `Two graphs from 20 hertz to 20 kilohertz. The first shows level in decibels with every curve at the target’s level: ${shown.map(key => text[key].toLowerCase()).join(", ")}.${changeLine ? ` The second shows how much the EQ turns each part up or down, within ${reach} decibels.` : ""}`
          : "Empty graph. Choose your headphones to see their sound."}
      >
        <defs>
          <linearGradient id={colors} gradientUnits="userSpaceOnUse" x1={left} x2={right} y1="0" y2="0">
            {BANDS.map(band => <stop
              key={band.name}
              offset={(x(Math.sqrt(band.low * Math.min(20000, band.high))) - left) / (right - left)}
              stopColor={bandColor(band)}
            />)}
          </linearGradient>
          <clipPath id={clip}><rect x={left} y={top} width={right - left} height={Math.max(0, plotBottom - top)}/></clipPath>
        </defs>
        {BANDS.map((band, i) => { const from = x(band.low), to = x(Math.min(20000, band.high));
          const showLabel = width >= 235 || i % 2 === 1;
          const upperRow = stagger && (width < 235 ? i === 3 : i % 2 === 0);
          return <g key={band.name}>
          {band.low > 20 && <line x1={from} x2={from} y1={top} y2={bottom} className="eqp-grid"/>}
          {showLabel
            && <text
              className="eqp-region"
              x={(from + to) / 2}
              y={top - (upperRow ? 24 : 10)}
              textAnchor="middle"
              style={{ fill: bandColor(band) }}
            >
              {snug ? SHORT_REGION[band.name] ?? band.name : band.name}
            </text>}
          </g>;
          })}
        {ticks.map(db => <g key={db}>
          <line x1={left} x2={right} y1={y(db)} y2={y(db)} className="eqp-grid"/>
          <text x={left - 7} y={y(db) + 4} textAnchor="end">{relative && db > 0 ? "+" : ""}{db < 0 ? "−" : ""}{Math.abs(db)}</text>
        </g>)}
        {frequencyTicks.map(([hz, label]) => <text
          key={hz}
          x={x(hz)}
          y={bottom + 18}
          textAnchor={hz === 20 ? "start" : hz === 20000 ? "end" : "middle"}
        >
          {label}
          {hz === 20000 ? " Hz" : ""}
        </text>)}
        <text x={left + 6} y={top + 16}>dB</text>
        <g clipPath={`url(#${clip})`}>
          {references.map((row, i) => <path key={row.name} className="eqp-line eqp-line-reference" d={path(row.points, y)} fill="none" stroke={REFERENCE.color}
            strokeWidth={REFERENCE.width} strokeDasharray={REFERENCE.dashes[i % 3]} strokeLinecap="round" strokeLinejoin="round"/>)}
          {shown.map(key => <path
            key={key}
            className={`eqp-line eqp-line-${key}`}
            d={path(curves![key]!, y)}
            fill="none"
            stroke={key === "after" ? `url(#${colors})` : CURVES[key].color}
            strokeWidth={CURVES[key].width}
            strokeDasharray={CURVES[key].dash}
            strokeLinecap="round"
            strokeLinejoin="round"
          />)}
        </g>
        {!relative && <><text x={left} y={stripTop - 8} className="eqp-strip-title">
          {width < 200 ? "EQ change" : narrow ? text.changeShort : text.change}
        </text>
        <line x1={left} x2={right} y1={zero} y2={zero} className="eqp-zero"/>
        {[reach, 0, -reach].map(db => <text key={db} x={left - 7} y={change(db) + (db > 0 ? 8 : db < 0 ? 0 : 4)} textAnchor="end">
          {db > 0 ? "+" : db < 0 ? "−" : ""}
          {Math.abs(db)}
        </text>)}</>}
        {changeLine
          && <>
            <path d={`${changeLine}L${right} ${zero}L${left} ${zero}Z`} fill={`url(#${colors})`} fillOpacity=".35"/>
            <path d={changeLine} fill="none" stroke={`url(#${colors})`} strokeWidth="2"/>
          </>}
      </svg>
      {!shown.length && <p className="eqp-empty"><span>{text.empty}</span></p>}
      {working}
    </div>
    <ul className="eqp-legend">{shown.map(key => <li key={key}><svg width="34" height="8" aria-hidden="true">
      {key === "after"
        ? <>
          <defs>
            <linearGradient id={legendColors}>
              {BANDS.map((band, i) => <stop key={band.name} offset={i / 5} stopColor={bandColor(band)}/>)}
            </linearGradient>
          </defs>
          <rect x="1" y="1" width="32" height="6" rx="3" fill={`url(#${legendColors})`}/>
        </>
        : <line
          className={`eqp-key-${key}`}
          x1="3"
          x2="31"
          y1="4"
          y2="4"
          stroke={CURVES[key].color}
          strokeWidth={CURVES[key].width}
          strokeDasharray={CURVES[key].dash}
          strokeLinecap="round"
        />}
    </svg>{text[key]}</li>)}
      {references.map((row, i) => <li key={row.name}><svg width="34" height="8" aria-hidden="true"><line className="eqp-key-reference" x1="3" x2="31" y1="4" y2="4"
        stroke={REFERENCE.color} strokeWidth={REFERENCE.width} strokeDasharray={REFERENCE.dashes[i % 3]} strokeLinecap="round"/></svg>{row.name}</li>)}</ul>
  </div>;
}
