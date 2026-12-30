"use client";
// The graph itself: placed curves in, drawing and the inspected frequency out. Alignment and scale live in lib/graph-view.ts.
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent } from "react";
import { FADED, isHollow, lineTags, markPlaces, markShape } from "@/lib/graph-image";
import type { Side } from "@/lib/graph-list";
import { frequencyTicks, graphHzAt, graphX, levelAt, levelText, readerHz, readerSpan, readerStep, readOut, type GraphView, type PlacedCurve, type Span } from "@/lib/graph-view";

export type PlotCurve = PlacedCurve & { id: string; /** The row it belongs to. A headphone can draw its left and right sides. */ row: string; /** The row's number, drawn at the end of its line. */ rank?: number; side: Side; name: string; color: string; line: { dash?: string; weight: number; mark?: number }; /** Kept in view as a reference. */ faded?: boolean };
const tickLabel = (hz: number) => hz < 1000 ? String(hz) : `${hz / 1000}k`;
export const hzLabel = (hz: number) => hz < 1000 ? `${Math.round(hz)} Hz` : `${(hz / 1000).toFixed(hz < 10000 ? 2 : 1)} kHz`;

/** The frequency under the pointer. It changes with every move, so it is kept outside the page, and only what shows it is drawn again. */
export type Pointed = { get: () => number | null; set: (hz: number | null) => void; follow: (listener: () => void) => () => void };
export function createPointed(): Pointed {
  let now: number | null = null;
  const listeners = new Set<() => void>();
  return { get: () => now, set: hz => { now = hz; listeners.forEach(listener => listener()); }, follow: listener => { listeners.add(listener); return () => { listeners.delete(listener); }; } };
}
/** What is being read: the frequency pointed at, or the one that was clicked. */
export type Reading = { pointed: Pointed; held: number; range: Span };
export const readNow = ({ pointed, held, range }: Reading) => Math.min(range[1], Math.max(range[0], pointed.get() ?? held));
export const useReading = (reading: Reading) => useSyncExternalStore(reading.pointed.follow, () => readNow(reading), () => readNow(reading));
export function ReadHz({ reading }: { reading: Reading }) { return <>{hzLabel(useReading(reading))}</>; }

type Layout = ReturnType<typeof layOut>;
const TAG = { width: 20, height: 17, gap: 6 }, MARK = 5.5;
/** Every position in the drawing. None of it depends on the frequency being read. */
function layOut(curves: PlotCurve[], view: GraphView, range: Span, width: number, height: number) {
  const numbered = curves.some(curve => curve.rank !== undefined), left = 40, right = width - (numbered ? TAG.gap + TAG.width + 2 : 14), top = 26, bottom = height - 26;
  const x = (hz: number) => left + (right - left) * graphX(hz, range);
  const y = (db: number) => top + (bottom - top) * (view.high - db) / (view.high - view.low);
  const join = (spots: readonly (readonly [number, number])[]) => spots.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join("");
  const lines = curves.map(({ points, line: { mark } }) => ({
    d: join(points.map(([hz, db]) => [x(hz), y(db)] as const)),
    marks: mark === undefined ? undefined : markPlaces(points, mark, right - left, range).map(([hz, db]) => `${join(markShape(mark, x(hz), y(db), MARK))}Z`).join(""),
  }));
  return { left, right, top, bottom, x, y, lines, tags: lineTags(curves, range, { x, y, top, bottom }, TAG) };
}

const ROW = 19;
/** The reading line: a dot where it meets each curve and, while pointing, the levels there from the highest down, in the order the curves cross it. */
function Inspect({ reading, curves, layout: { left, right, top, bottom, x, y }, unit, relative }: { reading: Reading; curves: PlotCurve[]; layout: Layout; unit: string; relative: boolean }) {
  const hz = useReading(reading), pointing = useSyncExternalStore(reading.pointed.follow, () => reading.pointed.get() !== null, () => false);
  const met = curves.flatMap(curve => { const level = levelText(curve.points, hz, relative), db = level === null ? 0 : levelAt(curve.points, hz); return level === null || y(db) < top - 1 || y(db) > bottom + 1 ? [] : [{ curve, level, db }]; });
  const wide = met.some(({ curve }) => curve.side !== "average") ? 98 : 84, tall = met.length * ROW + 10, beside = x(hz) + 14 + wide > right ? x(hz) - 14 - wide : x(hz) + 14;
  return <>{met.map(({ curve, db }) => <circle key={curve.id} className="graph-dot" cx={x(hz)} cy={y(db)} r={4} fill={curve.color} opacity={curve.faded ? FADED : 1}/>)}
    {pointing && met.length > 0 && tall < bottom - top && <g className="graph-readout"><rect x={beside} y={top + 8} width={wide} height={tall} rx={8}/>
      {[...met].sort((a, b) => b.db - a.db).map(({ curve, level }, i) => { const middle = top + 8 + 5 + ROW * (i + .5); return <g key={curve.id}><line x1={beside + 10} x2={beside + 24} y1={middle} y2={middle} stroke={curve.color} strokeWidth={3} strokeDasharray={curve.line.dash && "5 4"}/>
        <text x={beside + 31} y={middle + 4.5}>{curve.rank}{curve.side === "average" ? "" : curve.side === "left" ? " L" : " R"}</text><text className="graph-reading" x={beside + wide - 10} y={middle + 4.5} textAnchor="end">{level}</text></g>; })}</g>}
    <line className="graph-inspect" x1={x(hz)} x2={x(hz)} y1={top} y2={bottom}/>
    <text className="graph-reading" x={Math.min(right - 60, Math.max(left + (unit.length > 2 ? 135 : 60), x(hz)))} y={top - 10} textAnchor="middle">{hzLabel(hz)}</text></>;
}
/** The arrow keys move the reading, and a screen reader hears the levels there. */
function Reader({ reading, curves, relative, onHold }: { reading: Reading; curves: PlotCurve[]; relative: boolean; onHold: (hz: number) => void }) {
  const hz = useReading(reading), [min, max] = readerSpan(reading.range);
  return <input className="graph-reader" type="range" min={min} max={max} step={1} value={readerStep(hz, reading.range)} aria-label="Frequency to read levels at" aria-valuetext={`${hzLabel(hz)}. ${readOut(curves, hz, relative)}`} onChange={event => onHold(readerHz(Number(event.target.value), reading.range))}/>;
}

export default function GraphPlot({ curves, view, range, active, reading, onHold, label, relative, alignX }: {
  curves: PlotCurve[]; view: GraphView; range: Span; active: string | null; reading: Reading; /** Pointing reads a frequency until the pointer leaves; clicking, touching or the arrow keys keep it. */ onHold: (hz: number) => void; label: string; /** Levels are differences from one curve. */ relative: boolean; alignX: [number, number];
}) {
  const clip = `graph-clip-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const box = useRef<HTMLDivElement>(null);
  const [{ width, height }, setSize] = useState({ width: 800, height: 460 });
  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const observer = new ResizeObserver(() => { if (node.clientWidth && node.clientHeight) setSize({ width: node.clientWidth, height: node.clientHeight }); });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const layout = useMemo(() => layOut(curves, view, range, width, height), [curves, view, range, width, height]), { left, right, top, bottom, x, y } = layout, unit = relative ? "dB difference" : "dB";
  const pointed = (event: PointerEvent<SVGSVGElement>) => graphHzAt((event.clientX - event.currentTarget.getBoundingClientRect().left - left) / (right - left), range);
  const alignLeft = Math.max(left, x(alignX[0])), alignRight = Math.min(right, x(alignX[1]));
  // Curves arrive front first, and what is drawn last covers the rest. `active` is the row being pointed at, highlighted in its place.
  const drawn = curves.map((curve, i) => ({ curve, ...layout.lines[i] })).reverse();
  // Pointing at a faded curve only makes its line heavier, so a curve can be seen fading while the pointer is still on its row.
  const lit = curves.some(curve => curve.row === active && !curve.faded);
  const strength = (curve: PlotCurve) => (curve.faded ? FADED : 1) * (lit && curve.row !== active ? curve.faded ? .5 : .4 : 1);
  return <div className="graph-plot" ref={box}>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} onPointerDown={event => onHold(pointed(event))} onPointerLeave={() => reading.pointed.set(null)}
      onPointerMove={event => { if (event.buttons) onHold(pointed(event)); else if (event.pointerType === "mouse") reading.pointed.set(pointed(event)); }}>
      <defs><clipPath id={clip}><rect x={left} y={top} width={Math.max(0, right - left)} height={Math.max(0, bottom - top)}/></clipPath></defs>
      {alignRight >= alignLeft && <rect className="graph-align" x={alignLeft - 1} width={Math.max(2, alignRight - alignLeft)} y={top} height={Math.max(0, bottom - top)}/>}
      {view.ticks.map(db => <g key={db}><line className="graph-grid" x1={left} x2={right} y1={y(db)} y2={y(db)}/><text x={left - 7} y={y(db) + 4} textAnchor="end">{db < 0 ? `−${-db}` : db}</text></g>)}
      {frequencyTicks(range, right - left).map(({ hz, label: named }) => <g key={hz}><line className="graph-grid" data-main={hz === 100 || hz === 1000 || hz === 10000 || undefined} x1={x(hz)} x2={x(hz)} y1={top} y2={bottom}/>
        {named && <text x={x(hz)} y={bottom + 18} textAnchor={x(hz) > right - 12 ? "end" : x(hz) < left + 12 ? "start" : "middle"}>{tickLabel(hz)}</text>}</g>)}
      <text x={left} y={top - 10}>{unit}</text><text x={right} y={top - 10} textAnchor="end">Hz</text>
      <g clipPath={`url(#${clip})`}>
        {drawn.map(({ curve, d }) => <path key={curve.id} d={d} fill="none" stroke={curve.color} strokeDasharray={curve.line.dash} strokeWidth={curve.line.weight + (curve.row === active ? 1.75 : 0)} opacity={strength(curve)} strokeLinejoin="round" strokeLinecap={curve.line.dash ? undefined : "round"}/>)}
        {drawn.map(({ curve, marks }) => marks && <path key={curve.id} className="graph-mark" color={curve.color} data-hollow={isHollow(curve.line.mark!) || undefined} d={marks} opacity={strength(curve)}/>)}
      </g>
      <Inspect reading={reading} curves={curves} layout={layout} unit={unit} relative={relative}/>
      {layout.tags.map(({ rank, x: at, y: middle, end }) => { const curve = curves.find(row => row.rank === rank)!; return <g key={rank} className="graph-tag" stroke={curve.color} strokeOpacity={strength(curve)}>
        <line x1={end[0]} y1={end[1]} x2={at} y2={middle}/><rect x={at} y={middle - TAG.height / 2 + 1} width={TAG.width} height={TAG.height - 2} rx={3}/><text x={at + TAG.width / 2} y={middle + 4.5} textAnchor="middle">{rank}</text></g>; })}
    </svg>
    <Reader reading={reading} curves={curves} relative={relative} onHold={onHold}/>
    {!curves.length && <p className="graph-empty"><span>Search for a headphone or target, or drop TXT or CSV files here.</span></p>}
  </div>;
}
