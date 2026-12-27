"use client";

import { type KeyboardEvent, type PointerEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { response as filterResponse, type PeqFilter } from "@/lib/autoeq";
import type { Point } from "@/lib/curves";
import { EAR_HIGH_HZ, EAR_LOW_HZ, sweepFrequency, type EarSweep } from "@/lib/ear-tuning-audio";
import AdjustmentHandles, { AdjustmentSelection, gainLimit, type AdjustmentEditor } from "./adjustment-handles";
import { frequencyForKey } from "./playback-keys";
import "./frequency-navigator.css";

type Props = {
  frequency: number;
  points?: readonly Point[];
  referenceFilters?: readonly PeqFilter[];
  range?: EarSweep;
  legendLabel?: string;
  markers?: readonly number[];
  editor?: AdjustmentEditor;
  onSeek?: (hz: number) => void;
  /** Where a sweep is now. The playhead then moves by itself between two values of `frequency`. */
  follow?: () => number | null;
};

/** `press` is where a finger went down, until it is clear that it isn't scrolling the page. */
type Drag = { pointerId: number; lastX: number; position: number; width: number; frequency: number; press?: { x: number; y: number } };

const interiorTicks = [100, 250, 1000, 4000, 500, 2000, 8000, 125, 160, 200, 315, 400, 630, 800, 1250, 1600, 2500, 3150, 5000, 6300, 10000, 12500];
const fineSpeed = .18;
const touchSlop = 8;
const defaultRange = { from: EAR_LOW_HZ, to: EAR_HIGH_HZ };
const clampPosition = (position: number) => Math.min(1, Math.max(0, position));
const frequencyPosition = (hz: number, { from, to }: EarSweep) => Math.log(hz / from) / Math.log(to / from);
const boundHz = (hz: number, { from, to }: EarSweep) => Number.isFinite(hz) ? Math.min(to, Math.max(from, Math.round(hz))) : from;
const frequencyAt = (position: number, range: EarSweep) => boundHz(sweepFrequency(range, position), range);
const tickLabel = (hz: number) => hz < 1000 ? String(hz) : `${hz / 1000}k`;

function axisLabels(range: EarSweep, width: number) {
  const occupied: [number, number][] = [[0, tickLabel(range.from).length * 8 + 8], [width - (tickLabel(range.to).length + 3) * 8 - 8, width]];
  const labels = [range.from, range.to];
  for (const tick of interiorTicks) {
    if (tick <= range.from || tick >= range.to) continue;
    const x = frequencyPosition(tick, range) * width;
    const radius = tickLabel(tick).length * 4 + 5;
    if (occupied.some(([left, right]) => x - radius < right && x + radius > left)) continue;
    occupied.push([x - radius, x + radius]);
    labels.push(tick);
  }
  return labels.sort((a, b) => a - b);
}

function responseAt(points: readonly Point[], hz: number) {
  if (!points.length || hz < points[0][0] || hz > points[points.length - 1][0]) return undefined;
  let low = 0, high = points.length - 1;
  while (high - low > 1) {
    const middle = Math.floor((high + low) / 2);
    if (points[middle][0] <= hz) low = middle;
    else high = middle;
  }
  const [fromHz, fromDb] = points[low];
  const [toHz, toDb] = points[high];
  if (hz === fromHz) return fromDb;
  if (hz === toHz) return toDb;
  const span = Math.log(toHz) - Math.log(fromHz);
  const proportion = span ? (Math.log(hz) - Math.log(fromHz)) / span : (hz - fromHz) / (toHz - fromHz);
  return fromDb * (1 - proportion) + toDb * proportion;
}

function plotFrequencies(range: EarSweep, points: readonly Point[], filters: readonly PeqFilter[]) {
  const from = points[0]?.[0] ?? range.from;
  const to = points.at(-1)?.[0] ?? range.to;
  const frequencies = new Set([from, to, ...points.map(([hz]) => hz)]);
  for (let index = 1; index < 400; index++) frequencies.add(sweepFrequency({ from, to }, index / 400));
  for (const filter of filters) {
    if (filter.hz >= from && filter.hz <= to) frequencies.add(filter.hz);
  }
  return [...frequencies].sort((a, b) => a - b);
}

const applyFilters = (hz: number, baseline: number, filters: readonly PeqFilter[]) =>
  filters.reduce((db, filter) => db + filterResponse(hz, filter), baseline);

function plotReference(range: EarSweep, points?: readonly Point[], referenceFilters?: readonly PeqFilter[]) {
  const { from, to } = range;
  const unique = new Map<number, number>();
  for (const point of points ?? []) {
    if (!Array.isArray(point)) continue;
    const [hz, db] = point;
    if (Number.isFinite(hz) && hz >= 20 && hz <= 20000 && Number.isFinite(db) && db >= -200 && db <= 200) {
      unique.set(hz, db);
    }
  }
  const sorted = [...unique].sort(([a], [b]) => a - b);
  const visible = sorted.filter(([hz]) => hz >= from && hz <= to);
  const left = responseAt(sorted, from);
  const right = responseAt(sorted, to);
  if (left !== undefined && visible[0]?.[0] !== from) visible.unshift([from, left]);
  if (right !== undefined && visible[visible.length - 1]?.[0] !== to) visible.push([to, right]);

  if (!referenceFilters) return { before: visible, raw: [] };
  const frequencies = visible.length === 1 ? [visible[0][0]] : plotFrequencies(range, visible, referenceFilters);
  const before = frequencies.map((hz): Point => [hz, applyFilters(hz, responseAt(visible, hz) ?? 0, referenceFilters)]);
  return { before, raw: visible };
}

function measurementPlot(range: EarSweep, { before, raw }: ReturnType<typeof plotReference>, bands?: AdjustmentEditor["bands"]) {
  const after = bands?.length && before.length !== 1 ? plotFrequencies(range, before, bands).map((hz): Point =>
    [hz, applyFilters(hz, responseAt(before, hz) ?? 0, bands)]) : [];
  let min = before[0]?.[1] ?? -6;
  let max = before[0]?.[1] ?? 6;
  for (const series of [raw, before, after]) {
    for (const [, db] of series) {
      min = Math.min(min, db);
      max = Math.max(max, db);
    }
  }
  const bandResponse = (hz: number) => applyFilters(hz, responseAt(before, hz) ??
    before[hz < (before[0]?.[0] ?? range.from) ? 0 : before.length - 1]?.[1] ?? 0, bands ?? []);
  for (const band of bands ?? []) {
    const withoutBand = bandResponse(band.hz) - band.gain;
    min = Math.min(min, withoutBand - (band.kind === "peak" ? gainLimit(band) : 0));
    max = Math.max(max, withoutBand + (band.kind === "dip" ? gainLimit(band) : 0));
  }
  const margin = Math.max(.5, (max - min) * .08);
  const gainSpan = max - min + 2 * margin;
  const y = (db: number) => 100 * (max + margin - db) / gainSpan;
  const path = (rows: Point[]) => rows.map(([hz, db], index) =>
    `${index ? "L" : "M"}${(frequencyPosition(hz, range) * 1000).toFixed(2)} ${y(db).toFixed(2)}`).join(" ");
  return {
    before, y, path: path(before), after: path(after), raw: raw.length > 1 ? path(raw) : "",
    gainSpan, min, max,
    centerY: (band: NonNullable<typeof bands>[number]) => y(bandResponse(band.hz)) / 100,
    zero: min <= 0 && max >= 0 ? y(0) : undefined,
  };
}

function Playhead({ frequency, range, plot, follow }: { frequency: number; range: EarSweep; plot: ReturnType<typeof measurementPlot>; follow: Props["follow"] }) {
  const line = useRef<HTMLSpanElement>(null), dot = useRef<HTMLSpanElement>(null);
  const place = useCallback((hz: number) => {
    const response = plot.before.length ? responseAt(plot.before, hz) : 0;
    return { left: `${frequencyPosition(hz, range) * 100}%`, top: response === undefined ? undefined : `${plot.y(response)}%` };
  }, [plot, range]);
  useEffect(() => {
    if (!follow) return;
    let frame: number;
    const move = () => {
      const hz = follow();
      if (hz !== null && line.current && dot.current) {
        const { left, top } = place(hz);
        line.current.style.left = dot.current.style.left = left;
        dot.current.hidden = top === undefined;
        if (top !== undefined) dot.current.style.top = top;
      }
      frame = requestAnimationFrame(move);
    };
    frame = requestAnimationFrame(move);
    return () => cancelAnimationFrame(frame);
  }, [follow, place]);
  const { left, top } = place(frequency);
  return <>
    <span className="ear-frequency-playhead" ref={line} style={{ left }} aria-hidden="true"/>
    <span className="ear-frequency-marker" ref={dot} hidden={top === undefined} style={{ left, top }} aria-hidden="true"/>
  </>;
}

export default function FrequencyNavigator({ frequency, points, referenceFilters, range = defaultRange, legendLabel, markers, editor, onSeek, follow }: Props) {
  const drag = useRef<Drag | null>(null);
  const axis = useRef<HTMLDivElement>(null);
  const [axisWidth, setAxisWidth] = useState(320);
  const [draft, setDraft] = useState<string | null>(null);
  const hintId = useId();
  const legendId = useId();
  const hz = boundHz(frequency, range);
  const position = frequencyPosition(hz, range);
  const reference = useMemo(() => plotReference(range, points, referenceFilters), [points, range, referenceFilters]);
  const plot = useMemo(() => measurementPlot(range, reference, editor?.bands), [range, reference, editor?.bands]);
  const ticks = axisLabels(range, axisWidth);
  const measured = plot.before.length > 0;
  /** A measurement shows levels. Without one the graph shows changes, which need a sign. */
  const absolute = !!points?.length;
  const response = measured ? responseAt(plot.before, hz) : 0;
  const singlePoint = plot.before.length === 1 ? plot.before[0] : undefined;
  const gainTicks = editor ? [Math.ceil(plot.min), ...(plot.zero !== undefined ? [0] : []), Math.floor(plot.max)]
    .filter((db, index, ticks) => ticks.indexOf(db) === index && db >= plot.min && db <= plot.max)
    .filter((db, _, ticks) => db === 0 || !ticks.includes(0) || Math.abs(plot.y(db) - plot.y(0)) >= 14) : [];

  useEffect(() => {
    if (!axis.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setAxisWidth(entry.contentRect.width);
    });
    observer.observe(axis.current);
    return () => observer.disconnect();
  }, []);

  function beginDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || drag.current) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width) return;
    const relativeX = event.clientX - bounds.left;
    const nearPlayhead = Math.abs(relativeX - position * bounds.width) <= 12;
    const start = nearPlayhead || event.shiftKey ? position : clampPosition(relativeX / bounds.width);
    const next = frequencyAt(start, range);
    const touch = event.pointerType === "touch";
    drag.current = { pointerId: event.pointerId, lastX: event.clientX, position: start, width: bounds.width, frequency: next, press: touch ? { x: event.clientX, y: event.clientY } : undefined };
    if (!touch) takeDrag(event, next);
  }

  function takeDrag(event: PointerEvent<HTMLDivElement>, next: number) {
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    onSeek?.(next);
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    if (active.press) {
      const across = Math.abs(event.clientX - active.press.x), down = Math.abs(event.clientY - active.press.y);
      if (Math.max(across, down) <= touchSlop) return;
      if (down >= across) {
        drag.current = null;
        return;
      }
      active.press = undefined;
      takeDrag(event, active.frequency);
    }
    // Apply the current speed only to new movement, so pressing Shift never shifts the playhead by itself.
    const delta = (event.clientX - active.lastX) / active.width;
    active.lastX = event.clientX;
    active.position = clampPosition(active.position + delta * (event.shiftKey ? fineSpeed : 1));
    const next = frequencyAt(active.position, range);
    if (next !== active.frequency) {
      active.frequency = next;
      onSeek?.(next);
    }
  }

  function finishDrag(event: PointerEvent<HTMLDivElement>) {
    moveDrag(event);
    // A tap: the finger never moved far enough to scroll or drag.
    if (drag.current?.pointerId === event.pointerId && drag.current.press) takeDrag(event, drag.current.frequency);
    endDrag(event);
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId === event.pointerId) drag.current = null;
  }

  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    const next = frequencyForKey(event.key, hz, event.shiftKey, range);
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    onSeek?.(next);
  }

  function commitInput() {
    const next = draft?.trim() ? Number(draft) : NaN;
    if (Number.isFinite(next)) onSeek?.(boundHz(next, range));
    setDraft(null);
  }

  return <div className="ear-frequency-navigator">
    <div className="ear-frequency-heading">
      <div>
        <strong>{onSeek ? "Frequency navigator" : "EQ adjustment graph"}</strong>
        <div className="ear-frequency-legend" id={legendId}>
          {plot.raw && <span><i className="ear-frequency-raw" aria-hidden="true"/>Raw measurement</span>}
          <span><i data-measured={measured} data-before={!!plot.after} data-reference={!!referenceFilters} aria-hidden="true"/>
            {referenceFilters ? "Reference EQ" : legendLabel ?? (measured ? "Saved measurement" : "Flat guide")}</span>
          {plot.after && <span><i data-measured="true" aria-hidden="true"/>{referenceFilters ? "EQ + adjustments" : "After adjustments"}</span>}
          {measured && response === undefined && <span className="ear-frequency-outside">Outside measured range</span>}
        </div>
      </div>
      {onSeek && <label className="ear-frequency-entry">Exact frequency (Hz)
        <input type="number" inputMode="numeric" min={range.from} max={range.to} step={1} value={draft ?? hz}
          onChange={event => setDraft(event.currentTarget.value)} onBlur={commitInput} onKeyDown={event => {
            if (event.key !== "Enter" && event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            if (event.key === "Enter") commitInput();
            else setDraft(null);
          }}/>
      </label>}
    </div>
    <div className="ear-frequency-chart" data-gain-axis={!!editor}>
      <div className="ear-frequency-stage" data-editing={!!editor?.bands.length}>
        <div className="ear-frequency-plot" data-seek={!!onSeek} {...(onSeek && {
          role: "slider", tabIndex: 0, "aria-label": "Frequency navigator", "aria-describedby": `${legendId} ${hintId}`,
          "aria-orientation": "horizontal", "aria-valuemin": range.from, "aria-valuemax": range.to, "aria-valuenow": hz,
          "aria-valuetext": `${hz.toLocaleString("en-US")} hertz`,
          onPointerDown: beginDrag, onPointerMove: moveDrag,
          onPointerUp: finishDrag,
          onPointerCancel: endDrag, onLostPointerCapture: endDrag, onKeyDown: handleKeys,
        })}>
          <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
            {ticks.map(tick => {
              const x = frequencyPosition(tick, range) * 1000;
              return <line key={tick} x1={x} x2={x} y1={0} y2={100} className="ear-frequency-grid" vectorEffect="non-scaling-stroke"/>;
            })}
            {plot.zero !== undefined && <line x1={0} x2={1000} y1={plot.zero} y2={plot.zero}
              className="ear-frequency-reference" vectorEffect="non-scaling-stroke"/>}
            {plot.raw && <path d={plot.raw} className="ear-frequency-curve ear-frequency-raw" vectorEffect="non-scaling-stroke"/>}
            {plot.before.length > 1 && <path d={plot.path} className="ear-frequency-curve" data-before={!!plot.after} data-reference={!!referenceFilters} vectorEffect="non-scaling-stroke"/>}
            {plot.after && <path d={plot.after} className="ear-frequency-curve" data-after="true" vectorEffect="non-scaling-stroke"/>}
          </svg>
          {singlePoint && <span className="ear-frequency-sample" aria-hidden="true"
            style={{ left: `${frequencyPosition(singlePoint[0], range) * 100}%`, top: `${plot.y(singlePoint[1])}%` }}/>}
          <Playhead key={follow ? "sweep" : "still"} frequency={hz} range={range} plot={plot} follow={follow}/>
          {markers?.map((marker, index) => <span className="ear-frequency-reveal-marker" aria-hidden="true" key={marker}
            style={{ left: `${frequencyPosition(marker, range) * 100}%`, top: `${plot.y(responseAt(plot.before, marker) ?? 0)}%` }}>{index + 1}</span>)}
          {markers && [...new Set([plot.min, 0, plot.max])].map(gain => <span className="ear-frequency-gain-label" aria-hidden="true" key={gain}
            style={{ top: `${plot.y(gain)}%` }}>{gain > 0 ? "+" : ""}{gain.toFixed(1)} dB</span>)}
        </div>
        {gainTicks.map(db => <span key={db} className="ear-frequency-edit-gain-label" aria-hidden="true"
          style={{ top: `${plot.y(db)}%` }}>{db > 0 && !absolute ? "+" : ""}{db}{db === Math.max(...gainTicks) ? " dB" : ""}</span>)}
        {editor && <AdjustmentHandles editor={editor} range={range} x={hz => frequencyPosition(hz, range)}
          centerY={plot.centerY} gainSpan={plot.gainSpan}/>}
      </div>
      <div className="ear-frequency-axis" ref={axis} aria-hidden="true">
        {ticks.map(tick => <span key={tick} style={{ left: `${frequencyPosition(tick, range) * 100}%` }}>
          {tickLabel(tick)}{tick === range.to ? " Hz" : ""}
        </span>)}
      </div>
    </div>
    {onSeek && <p className="ear-frequency-hint" id={hintId}>Tap or drag the playhead to seek. Use the arrow keys or hold Shift while dragging for finer control.</p>}
    {editor && editor.bands.length > 0 && <>
      <AdjustmentSelection editor={editor}/>
      <p className="ear-frequency-hint">Drag a peak or dip marker up or down to change its gain. Drag either edge to change width while the center stays fixed.</p>
    </>}
  </div>;
}
