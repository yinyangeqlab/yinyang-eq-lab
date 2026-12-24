"use client";
// The graph itself: placed curves in, drawing and the inspected frequency out. Alignment and scale live in lib/graph-view.ts.
import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { FADED } from "@/lib/graph-image";
import type { Side } from "@/lib/graph-list";
import { frequencyTicks, graphHzAt, graphX, type GraphView, type PlacedCurve, type Span } from "@/lib/graph-view";

export type PlotCurve = PlacedCurve & { id: string; /** The row it belongs to. A headphone can draw its left and right sides. */ row: string; side: Side; name: string; color: string; line: { dash?: string; weight: number }; /** Kept in view as a reference. */ faded?: boolean };
const tickLabel = (hz: number) => hz < 1000 ? String(hz) : `${hz / 1000}k`;
export const hzLabel = (hz: number) => hz < 1000 ? `${Math.round(hz)} Hz` : `${(hz / 1000).toFixed(hz < 10000 ? 2 : 1)} kHz`;

export default function GraphPlot({ curves, view, range, active, inspect, onPoint, onHold, label, unit, alignX }: {
  curves: PlotCurve[]; view: GraphView; range: Span; active: string | null; inspect: number; /** Pointing reads a frequency until the pointer leaves; clicking, touching or the arrow keys keep it. */ onPoint: (hz: number | null) => void; onHold: (hz: number) => void; label: string; unit: string; alignX: [number, number];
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
  const left = 44, right = width - 14, top = 26, bottom = height - 26;
  const x = (hz: number) => left + (right - left) * graphX(hz, range);
  const y = (db: number) => top + (bottom - top) * (view.high - db) / (view.high - view.low);
  const path = (points: PlotCurve["points"]) => points.map(([hz, db], i) => `${i ? "L" : "M"}${x(hz).toFixed(1)} ${y(db).toFixed(1)}`).join("");
  const pointed = (event: PointerEvent<SVGSVGElement>) => graphHzAt((event.clientX - event.currentTarget.getBoundingClientRect().left - left) / (right - left), range);
  const alignLeft = Math.max(left, x(alignX[0])), alignRight = Math.min(right, x(alignX[1]));
  // Curves arrive front first, and what is drawn last covers the rest. `active` is the row being pointed at, highlighted in its place.
  const drawn = [...curves].reverse();
  // Pointing at a faded curve only makes its line heavier, so a curve can be seen fading while the pointer is still on its row.
  const lit = curves.some(curve => curve.row === active && !curve.faded);
  const strength = (curve: PlotCurve) => (curve.faded ? FADED : 1) * (lit && curve.row !== active ? curve.faded ? .5 : .4 : 1);
  return <div className="graph-plot" ref={box}>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} onPointerDown={event => onHold(pointed(event))} onPointerLeave={() => onPoint(null)}
      onPointerMove={event => { if (event.buttons) onHold(pointed(event)); else if (event.pointerType === "mouse") onPoint(pointed(event)); }}>
      <defs><clipPath id={clip}><rect x={left} y={top} width={Math.max(0, right - left)} height={Math.max(0, bottom - top)}/></clipPath></defs>
      {alignRight >= alignLeft && <rect className="graph-align" x={alignLeft - 1} width={Math.max(2, alignRight - alignLeft)} y={top} height={Math.max(0, bottom - top)}/>}
      {view.ticks.map(db => <g key={db}><line className="graph-grid" x1={left} x2={right} y1={y(db)} y2={y(db)}/><text x={left - 7} y={y(db) + 4} textAnchor="end">{db < 0 ? `−${-db}` : db}</text></g>)}
      {frequencyTicks(range, right - left).map(({ hz, label: named }) => <g key={hz}><line className="graph-grid" x1={x(hz)} x2={x(hz)} y1={top} y2={bottom}/>
        {named && <text x={x(hz)} y={bottom + 18} textAnchor={x(hz) > right - 12 ? "end" : x(hz) < left + 12 ? "start" : "middle"}>{tickLabel(hz)}</text>}</g>)}
      <rect className="graph-grid" fill="none" x={left} y={top} width={Math.max(0, right - left)} height={Math.max(0, bottom - top)}/>
      <text x={left} y={top - 10}>{unit}</text><text x={right} y={top - 10} textAnchor="end">Hz</text>
      <g clipPath={`url(#${clip})`}>
        {drawn.map(curve => <path key={curve.id} d={path(curve.points)} fill="none" stroke={curve.color} strokeDasharray={curve.line.dash} strokeWidth={curve.line.weight + (curve.row === active ? 1.75 : 0)} opacity={strength(curve)} strokeLinejoin="round"/>)}
        <line className="graph-inspect" x1={x(inspect)} x2={x(inspect)} y1={top} y2={bottom}/>
      </g>
      <text className="graph-reading" x={Math.min(right - 60, Math.max(left + (unit.length > 2 ? 135 : 60), x(inspect)))} y={top - 10} textAnchor="middle">{hzLabel(inspect)}</text>
    </svg>
    <input className="graph-reader" type="range" min={0} max={1000} step={1} value={Math.round(graphX(inspect, range) * 1000)} aria-label="Frequency to read levels at" aria-valuetext={hzLabel(inspect)} onChange={event => onHold(graphHzAt(Number(event.target.value) / 1000, range))}/>
    {!curves.length && <p className="graph-empty">Add a headphone, target or EQ to see its curve.</p>}
  </div>;
}
