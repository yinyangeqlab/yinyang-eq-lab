"use client";
/**
 * The one graph of the guided flow: the starting target (dashed) and the listener's tuning (solid), on a
 * logarithmic frequency axis and a dB scale that is fixed for the whole run, so a 2 dB change always looks
 * like 2 dB. The region being adjusted has a handle on the tuned line: a dot that is dragged up or down (or moved
 * with the arrow keys) and so bends the curve directly. Regions overlap, so no bands are drawn.
 */
import { useMemo, useRef } from "react";
import type { Point } from "@/lib/curves";
import { GAIN_STEP, HANDLE_HZ, REGIONS, curveAt, frequencyGrid, gainForHandle, guidedResponse, handleChange, type Gains, type RegionKey } from "@/lib/guided-tuning";

const WIDTH = 640, HEIGHT = 280, LEFT = 44, RIGHT = 10, TOP = 12, BOTTOM = 26;
const HZ_TICKS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const MINOR_HZ = new Set([50, 200, 500, 2000, 5000, 10000]);
const hzLabel = (hz: number) => hz >= 1000 ? `${hz / 1000}k` : String(hz);
const x = (hz: number) => LEFT + (WIDTH - LEFT - RIGHT) * Math.log(hz / 20) / Math.log(1000);
export const signedDb = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(1)} dB`;

export default function GuidedGraph({ target, gains, active, raw = false, onGain }: {
  target: readonly Point[]; gains: Gains; active: RegionKey | null; raw?: boolean;
  /** Given while the active region can be adjusted: its handle is then a slider. */
  onGain?: (value: number) => void;
}) {
  const startLabel = raw ? "Your headphones as they are" : "Starting target";
  const grid = useMemo(() => frequencyGrid(161), []);
  const reference = useMemo(() => curveAt(target, 1000), [target]);
  const start = useMemo(() => grid.map(hz => curveAt(target, hz) - reference), [target, grid, reference]);
  // The scale depends on the starting target and the widest allowed change only, never on the current setting.
  const [low, high] = useMemo(() => [Math.floor((Math.min(...start) - 8) / 5) * 5, Math.ceil((Math.max(...start) + 11) / 5) * 5], [start]);
  const y = (db: number) => TOP + (HEIGHT - TOP - BOTTOM) * (high - Math.max(low, Math.min(high, db))) / (high - low);
  const tuned = grid.map((hz, index) => start[index] + guidedResponse(hz, gains));
  const path = (values: number[]) => values.map((db, index) => `${index ? "L" : "M"}${x(grid[index]).toFixed(1)} ${y(db).toFixed(1)}`).join(" ");
  const level = (hz: number, settings: Gains) => curveAt(target, hz) - reference + guidedResponse(hz, settings);
  const region = active ? REGIONS.find(row => row.key === active)! : null;
  const dbTicks = Array.from({ length: (high - low) / 5 + 1 }, (_, index) => low + index * 5);
  const summary = region
    ? `${region.name} is at ${signedDb(gains[region.key])}, ${region.reach}.`
    : `Your tuning: ${REGIONS.map(row => `${row.name} ${signedDb(gains[row.key])}`).join(", ")}.`;

  // The handle of the active region, and the stretch of the graph it can travel.
  const svg = useRef<SVGSVGElement>(null);
  const grab = useRef<number | null>(null);
  const handleHz = region ? HANDLE_HZ[region.key] : 0;
  const rest = region ? level(handleHz, { ...gains, [region.key]: 0 }) : 0;
  const handleDb = region ? rest + handleChange(region.key, gains[region.key]) : 0;
  const pointerDb = (clientY: number) => {
    const box = svg.current?.getBoundingClientRect();
    if (!box?.height) return handleDb;
    return high - ((clientY - box.top) / box.height * HEIGHT - TOP) / (HEIGHT - TOP - BOTTOM) * (high - low);
  };
  const move = (value: number) => { if (region && onGain && value !== gains[region.key]) onGain(Math.max(region.min, Math.min(region.max, value))); };
  const keys: Record<string, (value: number) => number> = region ? {
    ArrowUp: value => value + GAIN_STEP, ArrowRight: value => value + GAIN_STEP, ArrowDown: value => value - GAIN_STEP, ArrowLeft: value => value - GAIN_STEP,
    PageUp: value => value + 4 * GAIN_STEP, PageDown: value => value - 4 * GAIN_STEP, Home: () => region.min, End: () => region.max,
  } : {};
  const others = REGIONS.filter(row => row.key !== active && gains[row.key] !== 0);
  const description = `Frequency response from 20 hertz to 20 kilohertz on a logarithmic scale. Level in decibels, ${raw ? "where 0 is your headphones unchanged" : "with the starting target set to 0 at 1 kilohertz"}; the scale runs from ${low} to ${high} decibels and stays fixed. Dashed line: ${startLabel.toLowerCase()}. Solid line: your tuning. ${summary}`;

  return <figure className="gt-graph">
    <svg ref={svg} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role={onGain ? "group" : "img"} aria-label={description}>
      <g aria-hidden={onGain ? true : undefined}>
        {dbTicks.map(db => <g key={db}>
          <line x1={LEFT} x2={WIDTH - RIGHT} y1={y(db)} y2={y(db)} className={db === 0 ? "gt-grid gt-grid-zero" : "gt-grid"}/>
          <text x={LEFT - 6} y={y(db) + 4} textAnchor="end" className={db % 10 ? "gt-tick gt-minor" : "gt-tick"}>{db}</text>
        </g>)}
        {HZ_TICKS.map(hz => <g key={hz}>
          <line x1={x(hz)} x2={x(hz)} y1={TOP} y2={HEIGHT - BOTTOM} className="gt-grid"/>
          <text x={hz === 20000 ? WIDTH - RIGHT : x(hz)} y={HEIGHT - 8} textAnchor={hz === 20000 ? "end" : "middle"} className={MINOR_HZ.has(hz) ? "gt-tick gt-minor" : "gt-tick"}>{hzLabel(hz)}{hz === 20000 ? " Hz" : ""}</text>
        </g>)}
        <text x={6} y={TOP + 4} className="gt-tick gt-minor">dB</text>
        {region && <g>
          <line x1={x(handleHz)} x2={x(handleHz)} y1={TOP} y2={HEIGHT - BOTTOM} className="gt-marker"/>
          {onGain && <line x1={x(handleHz)} x2={x(handleHz)} y1={y(rest + handleChange(region.key, region.max))} y2={y(rest + handleChange(region.key, region.min))} className="gt-track"/>}
          <text x={x(handleHz) + (region.type === "HSC" ? -10 : 10)} y={TOP + 12} textAnchor={region.type === "HSC" ? "end" : "start"} className="gt-marker-label">{region.name}</text>
        </g>}
        <path d={path(start)} className="gt-line-start"/>
        <path d={path(tuned)} className="gt-line-tuned"/>
        {others.map(row => <circle key={row.key} cx={x(HANDLE_HZ[row.key])} cy={y(level(HANDLE_HZ[row.key], gains))} r={3.5} className="gt-dot gt-dot-quiet"/>)}
        {region && !onGain && <circle cx={x(handleHz)} cy={y(handleDb)} r={7} className="gt-dot"/>}
      </g>
      {region && onGain && <g className="gt-handle" role="slider" tabIndex={0} aria-label={`${region.name} level`} aria-orientation="vertical"
        aria-valuemin={region.min} aria-valuemax={region.max} aria-valuenow={gains[region.key]} aria-valuetext={signedDb(gains[region.key])}
        onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); grab.current = pointerDb(event.clientY) - handleDb; }}
        onPointerMove={event => { if (grab.current !== null) move(gainForHandle(region.key, pointerDb(event.clientY) - grab.current - rest)); }}
        onPointerUp={() => { grab.current = null; }} onPointerCancel={() => { grab.current = null; }}
        onKeyDown={event => {
          const step = keys[event.key]; if (!step) return;
          event.preventDefault();
          // Shift with an arrow takes the larger step, as Page Up and Page Down do.
          const big = event.shiftKey && event.key.startsWith("Arrow") ? keys[event.key === "ArrowUp" || event.key === "ArrowRight" ? "PageUp" : "PageDown"] : step;
          move(big(gains[region.key]));
        }}>
        {/* 52 units is at least 44 px across at the narrowest supported width (320 px). */}
        <circle cx={x(handleHz)} cy={y(handleDb)} r={52} className="gt-handle-reach"/>
        <circle cx={x(handleHz)} cy={y(handleDb)} r={13} className="gt-handle-ring"/>
        <circle cx={x(handleHz)} cy={y(handleDb)} r={8} className="gt-dot"/>
      </g>}
    </svg>
    <figcaption>
      <span><i className="gt-key gt-key-start" aria-hidden="true"/>{startLabel}</span>
      <span><i className="gt-key gt-key-tuned" aria-hidden="true"/>Your tuning</span>
      <span className="gt-graph-note">{raw ? "0 dB is your headphones unchanged" : "0 dB is the starting target at 1 kHz"}</span>
    </figcaption>
  </figure>;
}
