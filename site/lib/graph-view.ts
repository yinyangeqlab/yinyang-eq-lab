// Alignment and scale for the Graph Viewer. Every level drawn is finite and stays within GRAPH_LIMIT_DB of the
// level the curves are aligned to, so the graph can always show every curve, however large.
import type { Point } from "./curves";
import { presetFilterResponse, type PresetFilter } from "./peq-preset";

export const GRAPH_LOW_HZ = 20;
export const GRAPH_HIGH_HZ = 20000;
/** The level curves meet at unless another is typed, as on the site's other graphs. */
export const GRAPH_LEVEL_DB = 75;
/** Levels that can be typed for the curves to meet at. */
export const GRAPH_LEVEL_MIN_DB = 0;
export const GRAPH_LEVEL_MAX_DB = 150;
/** The furthest a curve is drawn above or below the level it is aligned to. */
export const GRAPH_LIMIT_DB = 200;
/** Largest manual move for one curve. */
export const GRAPH_OFFSET_DB = 60;
/** The automatic view never zooms in further than this, so a small difference does not look like a large one. */
export const GRAPH_MIN_SPAN_DB = 40;
/** "Fit dB" may go closer, because it was asked for. Also the smallest height that can be typed. */
export const GRAPH_CLOSE_SPAN_DB = 10;
/** The lowest and highest levels any curve can be drawn at, and so the widest view that can be typed. */
export const GRAPH_VIEW_LOW_DB = GRAPH_LEVEL_MIN_DB - GRAPH_LIMIT_DB;
export const GRAPH_VIEW_HIGH_DB = GRAPH_LEVEL_MAX_DB + GRAPH_LIMIT_DB;
/** The narrowest frequency range shown: one octave. */
export const GRAPH_MIN_RATIO = 2;
const EQ_RATE = 48000;

/** "auto" lines the curves up as closely as one move each allows, across the range they all cover. */
export type GraphAlign = { kind: "hz"; hz: number } | { kind: "range"; from: number; to: number } | { kind: "auto" };
export type FixedAlign = Exclude<GraphAlign, { kind: "auto" }>;
export type Span = readonly [low: number, high: number];
/** Levels shown: "auto" and "fit" follow the curves, "fit" more closely; a span stays where it was set. */
export type GraphLevels = "auto" | "fit" | Span;
/** Frequencies shown: everything, only the part that has curves, or a span. */
export type GraphFrequencies = "full" | "fit" | Span;
export type GraphView = { low: number; high: number; ticks: number[] };
export type PlacedCurve = { points: Point[]; /** Some levels passed the limit and are drawn at it. */ limited: boolean };

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
export const graphHz = (value: number, fallback: number) => Number.isFinite(value) ? clamp(value, GRAPH_LOW_HZ, GRAPH_HIGH_HZ) : fallback;

export const FULL_RANGE: Span = [GRAPH_LOW_HZ, GRAPH_HIGH_HZ];
/** Position on the log frequency axis, from 0 (the lowest frequency shown) to 1 (the highest). */
export const graphX = (hz: number, [low, high]: Span = FULL_RANGE) => Math.log(hz / low) / Math.log(high / low);
export const graphHzAt = (x: number, [low, high]: Span = FULL_RANGE) => clamp(low * (high / low) ** clamp(x, 0, 1), low, high);

/** Levels are held to this before any arithmetic, so differences and sums of huge numbers cannot overflow to infinity. */
const INPUT_LIMIT_DB = 1e6;

/** Usable points only: finite, audible, in order, one per frequency. */
export function cleanCurve(points: readonly Point[]): Point[] {
  return points.filter(([hz, db]) => Number.isFinite(hz) && Number.isFinite(db) && hz >= GRAPH_LOW_HZ && hz <= GRAPH_HIGH_HZ)
    .map(([hz, db]): Point => [hz, clamp(db, -INPUT_LIMIT_DB, INPUT_LIMIT_DB)])
    .sort((a, b) => a[0] - b[0])
    .filter(([hz], index, rows) => index === 0 || hz !== rows[index - 1][0]);
}

/** Level at a frequency, interpolated on the log axis. Past the ends of the curve it returns the end level. */
export function levelAt(points: readonly Point[], hz: number): number {
  if (!points.length) return 0;
  let low = 0, high = points.length - 1;
  if (hz <= points[low][0]) return points[low][1];
  if (hz >= points[high][0]) return points[high][1];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (points[middle][0] <= hz) low = middle; else high = middle;
  }
  const [x0, y0] = points[low], [x1, y1] = points[high];
  return y0 + (y1 - y0) * Math.log(hz / x0) / Math.log(x1 / x0);
}

/** The level a curve is aligned by: one frequency, or the average in dB across a range, evenly spaced on the log axis. */
export function alignmentLevel(points: readonly Point[], align: FixedAlign): number {
  if (align.kind === "hz") return levelAt(points, graphHz(align.hz, 1000));
  const a = graphHz(align.from, 250), b = graphHz(align.to, 2500), from = Math.min(a, b), to = Math.max(a, b);
  const steps = 128;
  let sum = 0;
  for (let i = 0; i <= steps; i++) sum += levelAt(points, from * (to / from) ** (i / steps));
  return sum / (steps + 1);
}

/**
 * "auto" as an actual range: the one every curve covers. Curves with the same average level over a range have the
 * smallest possible RMS difference there, so averaging across it is the closest overall match.
 */
export function resolveAlign(align: GraphAlign, curves: readonly (readonly Point[])[]): FixedAlign {
  if (align.kind !== "auto") return align;
  const [from, to] = curves.map(cleanCurve).filter(points => points.length > 1)
    .reduce<Span>(([low, high], points) => [Math.max(low, points[0][0]), Math.min(high, points[points.length - 1][0])], FULL_RANGE);
  return to > from ? { kind: "range", from, to } : { kind: "range", from: GRAPH_LOW_HZ, to: GRAPH_HIGH_HZ };
}

const covers = (points: readonly Point[], hz: number) => hz >= points[0][0] && hz <= points[points.length - 1][0];

/** Frequencies of both curves, so neither one loses a narrow peak when they are combined. */
function sharedFrequencies(a: readonly Point[], b: readonly Point[]) {
  return [...new Set([...a, ...b].map(([hz]) => hz))].filter(hz => covers(a, hz) && covers(b, hz)).sort((x, y) => x - y);
}

/**
 * One curve as drawn: aligned, moved by its own offset, and shown as the difference from `baseline` when there is one.
 * Without a baseline curves meet at `meet`; with one they meet at 0 dB and the baseline is a flat line.
 * `together` is the level to align by when two lines move as one, so the difference between them stays visible.
 * With a baseline, `offset` is the curve's own move without the baseline's, so it can be twice as far.
 */
export function placeCurve(input: readonly Point[], align: FixedAlign, offset = 0, baseline?: readonly Point[], meet = GRAPH_LEVEL_DB, together?: number): PlacedCurve {
  const points = cleanCurve(input), base = baseline && cleanCurve(baseline);
  if (!points.length) return { points: [], limited: false };
  const level = together ?? alignmentLevel(points, align), furthest = GRAPH_OFFSET_DB * (base?.length ? 2 : 1), move = Number.isFinite(offset) ? clamp(offset, -furthest, furthest) : 0;
  const baseLevel = base?.length ? alignmentLevel(base, align) : 0;
  const centre = base?.length ? 0 : Number.isFinite(meet) ? clamp(meet, GRAPH_LEVEL_MIN_DB, GRAPH_LEVEL_MAX_DB) : GRAPH_LEVEL_DB;
  let limited = false;
  const place = (hz: number, relative: number): Point => {
    const held = clamp(relative + move, -GRAPH_LIMIT_DB, GRAPH_LIMIT_DB);
    if (held !== relative + move) limited = true;
    return [hz, centre + held];
  };
  const placed = base?.length
    ? sharedFrequencies(points, base).map(hz => place(hz, levelAt(points, hz) - level - (levelAt(base, hz) - baseLevel)))
    : points.map(([hz, db]) => place(hz, db - level));
  return { points: placed, limited };
}

/** The level of a drawn curve as text, or null where it has no data. A difference from a baseline has a sign. */
export function levelText(points: readonly Point[], hz: number, relative: boolean): string | null {
  if (!points.length || !covers(points, hz)) return null;
  const tenths = Math.round(levelAt(points, hz) * 10) / 10;
  return `${tenths < 0 ? "−" : relative && tenths > 0 ? "+" : ""}${Math.abs(tenths).toFixed(1)}`;
}
const READ_OUT = 4;
/** What a screen reader hears at a frequency: the first curves with their levels, and how many more there are. */
export function readOut(curves: readonly { name: string; points: readonly Point[] }[], hz: number, relative: boolean): string {
  const rows = curves.slice(0, READ_OUT).map(({ name, points }) => { const level = levelText(points, hz, relative); return `${name} ${level === null ? "no data" : `${level} dB`}`; });
  return [...rows, ...(curves.length > READ_OUT ? [`${curves.length - READ_OUT} more`] : [])].join("; ");
}
/** The arrow keys read every twelfth of an octave, counted from 1 kHz, and both ends of the range. */
const readerSteps = (hz: number) => 12 * Math.log2(hz / 1000);
export const readerSpan = ([low, high]: Span): Span => [Math.floor(readerSteps(low)), Math.ceil(readerSteps(high))];
export const readerStep = (hz: number, range: Span) => hz <= range[0] ? readerSpan(range)[0] : hz >= range[1] ? readerSpan(range)[1] : Math.round(readerSteps(hz));
export const readerHz = (step: number, [low, high]: Span) => clamp(1000 * 2 ** (step / 12), low, high);

/** An EQ's own response. The preamp is left out: it moves the whole line, which alignment undoes. */
export function eqResponsePoints(filters: readonly PresetFilter[]): Point[] {
  const steps = 480, frequencies = new Set<number>();
  for (let i = 0; i <= steps; i++) frequencies.add(clamp(graphHzAt(i / steps), GRAPH_LOW_HZ, GRAPH_HIGH_HZ));
  // Sample around each centre, so a narrow filter keeps its full height and shape.
  for (const { hz, q } of filters) for (let i = -6; i <= 6; i++) {
    const near = hz * 2 ** (i / (6 * Math.max(.5, q)));
    if (near >= GRAPH_LOW_HZ && near <= GRAPH_HIGH_HZ) frequencies.add(near);
  }
  return [...frequencies].sort((a, b) => a - b).map(hz => [hz, filters.reduce((sum, filter) => sum + presetFilterResponse(hz, filter, EQ_RATE), 0)]);
}

/** Two curves averaged in dB, over the range both cover. */
export function averageCurve(a: readonly Point[], b: readonly Point[]): Point[] {
  return a.length && b.length ? sharedFrequencies(a, b).map((hz): Point => [hz, (levelAt(a, hz) + levelAt(b, hz)) / 2]) : [];
}

/** More points than this add nothing to an average, and would slow the graph down. */
const AVERAGE_POINTS = 4000;
/**
 * Several curves averaged in dB, over the range they all cover, so no curve joins or leaves partway along. Each is first
 * moved to meet the others at `meet`, so the recorded levels, which depend on how loud each was measured, play no part.
 */
export function averageCurves(curves: readonly (readonly Point[])[], align: FixedAlign, meet = GRAPH_LEVEL_DB): Point[] {
  const rows = curves.map(cleanCurve);
  if (!rows.length || rows.some(points => points.length < 2)) return [];
  const from = Math.max(...rows.map(points => points[0][0])), to = Math.min(...rows.map(points => points[points.length - 1][0]));
  if (from >= to) return [];
  let frequencies = [...new Set(rows.flatMap(points => points.map(([hz]) => hz)))].filter(hz => hz >= from && hz <= to).sort((a, b) => a - b);
  if (frequencies.length > AVERAGE_POINTS) frequencies = Array.from({ length: AVERAGE_POINTS }, (_, i) => i === AVERAGE_POINTS - 1 ? to : from * (to / from) ** (i / (AVERAGE_POINTS - 1)));
  const levels = rows.map(points => alignmentLevel(points, align));
  return frequencies.map(hz => [hz, meet + rows.reduce((sum, points, i) => sum + levelAt(points, hz) - levels[i], 0) / rows.length]);
}

/** A headphone with an EQ applied, over the range the headphone was measured. */
export function withEq(headphone: readonly Point[], eq: readonly Point[]): Point[] {
  const points = cleanCurve(headphone), response = cleanCurve(eq);
  if (!points.length || !response.length) return points;
  return sharedFrequencies(points, response).map(hz => [hz, levelAt(points, hz) + levelAt(response, hz)]);
}

function levelTicks(low: number, high: number, step: number) {
  const first = Math.ceil(low / step), last = Math.floor(high / step);
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
}
const levelStep = (low: number, high: number) => [1, 2, 5, 10, 20, 50, 100].find(size => Math.ceil(high / size) - Math.floor(low / size) <= 9) ?? 100;

/** The part of a curve inside a frequency range, with its levels at the edges, so nothing between two points is missed. */
function levelsWithin(points: readonly Point[], [from, to]: Span): number[] {
  if (!points.length || points[0][0] > to || points[points.length - 1][0] < from) return [];
  const edges = [from, to].filter(hz => covers(points, hz)).map(hz => levelAt(points, hz));
  return [...edges, ...points.filter(([hz]) => hz >= from && hz <= to).map(([, db]) => db)];
}

/** The frequencies the graph covers. */
export function graphRange(curves: readonly PlacedCurve[], frequencies: GraphFrequencies): Span {
  const ends = curves.filter(({ points }) => points.length > 0);
  if (frequencies === "full" || frequencies === "fit" && !ends.length) return FULL_RANGE;
  const [a, b] = frequencies !== "fit" ? frequencies : [Math.min(...ends.map(({ points }) => points[0][0])), Math.max(...ends.map(({ points }) => points[points.length - 1][0]))];
  const low = graphHz(Math.min(a, b), GRAPH_LOW_HZ), high = graphHz(Math.max(a, b), GRAPH_HIGH_HZ);
  if (high / low >= GRAPH_MIN_RATIO) return [low, high];
  // Too narrow to read: widen to an octave around the middle, inside the axis.
  const start = clamp(Math.sqrt(low * high / GRAPH_MIN_RATIO), GRAPH_LOW_HZ, GRAPH_HIGH_HZ / GRAPH_MIN_RATIO);
  return [start, start * GRAPH_MIN_RATIO];
}

/** The levels the graph covers. "auto" and "fit" always hold every curve across the frequencies shown. */
export function graphView(curves: readonly PlacedCurve[], levels: GraphLevels, centre: number, range: Span = FULL_RANGE): GraphView {
  if (typeof levels !== "string") {
    const low = clamp(Math.min(...levels), GRAPH_VIEW_LOW_DB, GRAPH_VIEW_HIGH_DB - GRAPH_CLOSE_SPAN_DB), high = clamp(Math.max(...levels), low + GRAPH_CLOSE_SPAN_DB, GRAPH_VIEW_HIGH_DB);
    return { low, high, ticks: levelTicks(low, high, levelStep(low, high)) };
  }
  const least = levels === "fit" ? GRAPH_CLOSE_SPAN_DB : GRAPH_MIN_SPAN_DB;
  let low = Infinity, high = -Infinity;
  for (const { points } of curves) for (const db of levelsWithin(points, range)) { if (db < low) low = db; if (db > high) high = db; }
  if (low > high) { low = centre; high = centre; }
  const room = Math.max(levels === "fit" ? .5 : 2, (high - low) * .04), short = Math.max(0, least - (high - low + 2 * room)) / 2;
  low -= room + short; high += room + short;
  const step = levelStep(low, high);
  // The automatic view ends on whole steps; Fit dB stays as close as whole decibels allow. Neither passes what can be typed.
  const round = levels === "fit" ? 1 : step;
  low = Math.max(GRAPH_VIEW_LOW_DB, Math.floor(low / round) * round); high = Math.min(GRAPH_VIEW_HIGH_DB, Math.ceil(high / round) * round);
  return { low, high, ticks: levelTicks(low, high, step) };
}

export const outsideView = ({ points }: PlacedCurve, { low, high }: GraphView, range: Span = FULL_RANGE) => levelsWithin(points, range).some(db => db < low - 1e-9 || db > high + 1e-9);

/** Frequency lines for a range. `label` marks those with room for their text on an axis `width` pixels wide. */
export function frequencyTicks(range: Span, width: number): { hz: number; label: boolean }[] {
  const [low, high] = range, wide = high / low > 100;
  let rows: { hz: number; rank: number }[] = [];
  for (const decade of [10, 100, 1000, 10000]) for (const digit of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    const hz = decade * digit, rank = digit === 1 ? 0 : digit === 2 || digit === 5 ? 1 : 2;
    if (hz >= low && hz <= high && !(wide && rank === 2)) rows.push({ hz, rank });
  }
  if (rows.length < 4) {
    const step = [5, 10, 20, 50, 100, 200, 500, 1000, 2000].find(size => (high - low) / size <= 8) ?? 5000;
    rows = Array.from({ length: Math.floor(high / step) - Math.ceil(low / step) + 1 }, (_, i) => ({ hz: (Math.ceil(low / step) + i) * step, rank: 1 }));
  }
  // The ends of the audible range are always worth naming.
  for (const row of rows) if (row.hz === GRAPH_LOW_HZ || row.hz === GRAPH_HIGH_HZ) row.rank = 0;
  const placed: number[] = [], named = new Set<number>();
  for (const { hz } of [...rows].sort((a, b) => a.rank - b.rank || a.hz - b.hz)) {
    const x = graphX(hz, range) * width;
    if (placed.every(other => Math.abs(other - x) >= 40)) { placed.push(x); named.add(hz); }
  }
  return rows.map(({ hz }) => ({ hz, label: named.has(hz) }));
}
