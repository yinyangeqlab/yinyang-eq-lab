// Keeps the Graph Viewer's graph while the listener visits other pages. It lives in this browser tab's session storage, which
// the browser empties when the tab closes. It is never synced, sent anywhere or recorded for research.
import { parseHex } from "./graph-color";
import type { Point } from "./curves";
import { MAX_CURVES, type CurveColumn, type GraphEntry, type GraphEq } from "./graph-list";
import { GRAPH_SESSION_KEY, keepInTab, keptInTab } from "./tab-memory";
import type { GraphAlign, GraphFrequencies, GraphLevels } from "./graph-view";

export type GraphSession = {
  entries: GraphEntry[]; align: GraphAlign; level: number; levels: GraphLevels; frequencies: GraphFrequencies; baselineId: string;
  held: number; type: "ie" | "oe" | null; eqOn: string; front: CurveColumn; checked: string[]; /** The target or headphone EQs are matched to, once one was chosen. */ goalId?: string;
};

const isCurve = (value: unknown): value is Point[] => Array.isArray(value) && Array.isArray(value[0]) && typeof value[0][0] === "number";
/**
 * Curves are stored once each and referred to by number. Lines that were one array stay one array, because that is how an EQ
 * says it treats both ears alike.
 */
export function packGraph(graph: GraphSession): string {
  const lines: string[] = [], refs: number[] = [], seen = new Map<Point[], number>(), places = new Map<string, number>();
  const kept = JSON.stringify(graph, (_, value: unknown) => {
    if (!isCurve(value)) return value;
    if (!seen.has(value)) {
      const text = value.map(([hz, db]) => `${Number(hz.toPrecision(7))},${Number(db.toFixed(4))}`).join();
      if (!places.has(text)) places.set(text, lines.push(text) - 1);
      seen.set(value, refs.push(places.get(text)!) - 1);
    }
    return { line: seen.get(value) };
  });
  return JSON.stringify({ lines, refs, graph: kept });
}

const text = (value: unknown) => typeof value === "string", number = (value: unknown) => Number.isFinite(value);
const one = (value: unknown, ...allowed: unknown[]) => allowed.includes(value);
const pair = (value: unknown) => Array.isArray(value) && value.length === 2 && value.every(number);
const sides = (value: GraphEq["points"] | undefined) => !!value && [value.average, value.left, value.right].every(isCurve);
const eqIsWhole = (eq: GraphEq) => text(eq.id) && text(eq.name) && text(eq.source) && sides(eq.points) && pair(eq.preamp) && (eq.loudness === undefined || pair(eq.loudness))
  && (eq.fit === undefined || Array.isArray(eq.fit.filters) && !!eq.fit.variant);
const entryIsWhole = (entry: GraphEntry) => text(entry.id) && text(entry.name) && one(entry.kind, "headphone", "target", "eq") && isCurve(entry.points) && (entry.channels === undefined || sides(entry.channels))
  && one(entry.channel, "average", "left", "right", "both") && one(entry.visibility, "full", "faded", "hidden") && [entry.order, entry.slot, entry.offset].every(number) && (number(entry.color) || text(entry.color) && !!parseHex(entry.color as string))
  && (entry.target === undefined || isCurve(entry.target.points)) && (entry.measured === undefined || text(entry.measured.id) && isCurve(entry.measured.points)) && (entry.averageOf === undefined || entry.averageOf.every(text)) && entry.eqs.every(eqIsWhole);
const alignIsWhole = (align: GraphAlign) => align.kind === "auto" || (align.kind === "hz" ? number(align.hz) : align.kind === "range" && number(align.from) && number(align.to));

/** The kept graph, or null when there is none or any part of it can't be used. */
export function unpackGraph(stored: string | null): GraphSession | null {
  if (!stored) return null;
  try {
    const { lines, refs, graph: kept } = JSON.parse(stored) as { lines: string[]; refs: number[]; graph: string };
    const curves = refs.map(place => {
      const values = lines[place].split(",").map(Number);
      if (values.length < 4 || values.length % 2 || !values.every(number)) throw Error("Not a curve.");
      return Array.from({ length: values.length / 2 }, (_, i): Point => [values[i * 2], values[i * 2 + 1]]);
    });
    const graph = JSON.parse(kept, (_, value) => value && typeof value === "object" && "line" in value ? curves[value.line] : value) as GraphSession;
    const whole = graph.entries.length <= MAX_CURVES && graph.entries.every(entryIsWhole) && alignIsWhole(graph.align) && number(graph.level) && number(graph.held)
      && (one(graph.levels, "auto", "fit") || pair(graph.levels)) && (one(graph.frequencies, "full", "fit") || pair(graph.frequencies))
      && one(graph.front, "headphone", "target") && one(graph.type, "ie", "oe", null) && text(graph.baselineId) && text(graph.eqOn) && graph.checked.every(text) && (graph.goalId === undefined || text(graph.goalId));
    return whole ? graph : null;
  } catch { return null; }
}

export function loadGraph(): GraphSession | null {
  return unpackGraph(keptInTab(GRAPH_SESSION_KEY));
}
/** False when the browser has no room or doesn't allow it. */
export const keepGraph = (graph: GraphSession): boolean => keepInTab(GRAPH_SESSION_KEY, packGraph(graph));
