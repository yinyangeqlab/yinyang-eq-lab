// The Graph Viewer's list: what is on the graph, its order, and the EQs on each headphone. The top of the list is drawn
// in front. An EQ belongs to a headphone and changes that headphone's line; without a headphone it is drawn on its own.
import type { Point } from "./curves";
import { eqCurveChannelsDiffer } from "./eq-curve";
import type { EqPreset } from "./blind-eq";
import type { CurveColor } from "./graph-color";
import type { GraphFit } from "./graph-fit";
import { cleanCurve, eqResponsePoints, levelAt, withEq } from "./graph-view";

export type CurveKind = "target" | "headphone" | "eq";
export type Channel = "average" | "left" | "right";
export type GraphEq = { id: string; name: string; /** What it was made from, so the same EQ is not added twice. */ source: string; points: Record<Channel, Point[]>; /** Made here, so it can be downloaded. */ fit?: GraphFit };
export type NewCurve = { kind: CurveKind; name: string; points: Point[]; source?: string; channels?: Record<Channel, Point[]>; /** Opened from a file, so the listener says what it is. */ opened?: boolean };
export type GraphEntry = NewCurve & {
  id: string; /** Rises with every curve added. */ order: number; /** Its place among the starting colors. */ slot: number;
  hidden: boolean; offset: number; color: CurveColor; channel: Channel;
  /** Headphones: the EQs to choose from, the chosen one, and whether it is on. */ eqs: GraphEq[]; eqId?: string; eqOn: boolean;
};
export const MAX_CURVES = 12;

export function presetEq(preset: EqPreset, source: string): GraphEq {
  const [left, right] = preset.channels.map(channel => eqResponsePoints(channel.filters));
  const average = !eqCurveChannelsDiffer(preset) ? left
    : [...new Set([...left, ...right].map(([hz]) => hz))].sort((a, b) => a - b).map((hz): Point => [hz, (levelAt(left, hz) + levelAt(right, hz)) / 2]);
  return { id: crypto.randomUUID(), name: preset.name, source, points: { left, right, average } };
}
export function fitEq(fit: GraphFit, source: string): GraphEq {
  const points = eqResponsePoints(fit.filters);
  return { id: crypto.randomUUID(), name: `${fit.goal}, ${fit.bands} bands`, source, points: { left: points, right: points, average: points }, fit };
}

export const eqInUse = (entry: GraphEntry) => entry.eqOn ? entry.eqs.find(eq => eq.id === entry.eqId) : undefined;
/** A headphone as measured, for the chosen side. */
export const ownPoints = (entry: GraphEntry) => entry.channels?.[entry.channel] ?? entry.points;
/** What is drawn: the headphone with its EQ while that is on. */
export function drawnPoints(entry: GraphEntry) {
  const eq = eqInUse(entry);
  return eq ? withEq(ownPoints(entry), eq.points[entry.channel]) : ownPoints(entry);
}

/** The headphone an EQ goes on: the chosen one, or the one added last. */
export function eqHeadphone(entries: readonly GraphEntry[], chosen = ""): GraphEntry | undefined {
  const headphones = entries.filter(entry => entry.kind === "headphone");
  return headphones.find(entry => entry.id === chosen) ?? headphones.reduce<GraphEntry | undefined>((last, entry) => !last || entry.order > last.order ? entry : last, undefined);
}

/** Puts an EQ on a headphone, turned on. One it already has is chosen again. */
export function attachEq(entries: readonly GraphEntry[], headphoneId: string, eq: GraphEq): GraphEntry[] {
  return entries.map(entry => {
    if (entry.id !== headphoneId || entry.kind !== "headphone") return entry;
    const same = entry.eqs.find(row => row.source === eq.source);
    return { ...entry, eqs: same ? entry.eqs : [...entry.eqs, eq], eqId: (same ?? eq).id, eqOn: true };
  });
}
export function removeEq(entry: GraphEntry, id: string): GraphEntry {
  const eqs = entry.eqs.filter(eq => eq.id !== id), eqId = entry.eqId === id ? eqs[eqs.length - 1]?.id : entry.eqId;
  return { ...entry, eqs, eqId, eqOn: entry.eqOn && !!eqId };
}

function addCurve(entries: GraphEntry[], row: NewCurve, extra: Partial<GraphEntry> = {}): GraphEntry[] {
  const points = cleanCurve(row.points);
  if (entries.length >= MAX_CURVES || points.length < 2 || row.source && entries.some(entry => entry.source === row.source)) return entries;
  const slot = Array.from({ length: MAX_CURVES }, (_, i) => i).find(place => !entries.some(entry => entry.slot === place))!;
  return [...entries, { ...row, points, id: crypto.randomUUID(), order: Math.max(0, ...entries.map(entry => entry.order)) + 1, slot, hidden: false, offset: 0, color: slot, channel: "average", eqs: [], eqOn: false, ...extra }];
}

/** Every way of adding curves and EQs, in one step, so files opened together work in any order. */
export function addCurves(current: readonly GraphEntry[], rows: readonly NewCurve[], eqs: readonly GraphEq[] = [], chosen = ""): GraphEntry[] {
  let entries = [...current];
  for (const row of rows) entries = addCurve(entries, row);
  const added = eqHeadphone(entries.filter(entry => !current.some(row => row.id === entry.id))), headphone = added ?? eqHeadphone(entries, chosen);
  if (headphone) {
    // EQs that were drawn on their own move to the first headphone that arrives.
    const waiting = entries.flatMap(entry => entry.kind === "eq" ? entry.eqs : []);
    entries = entries.filter(entry => entry.kind !== "eq");
    for (const eq of [...waiting, ...eqs]) entries = attachEq(entries, headphone.id, eq);
    return entries;
  }
  for (const eq of eqs) {
    const sides: [string, Point[], string][] = eq.points.left === eq.points.average ? [["", eq.points.average, ""]] : [[" (Left)", eq.points.left, ":left"], [" (Right)", eq.points.right, ":right"]];
    for (const [side, points, tag] of sides) entries = addCurve(entries, { kind: "eq", name: eq.name + side, points, source: eq.source + tag }, { eqs: [eq] });
  }
  return entries;
}

/** Moves a curve to a place among its own kind. 0 is the top, drawn in front of the others. */
export function moveCurve(entries: readonly GraphEntry[], id: string, index: number): GraphEntry[] {
  const moved = entries.find(entry => entry.id === id);
  if (!moved) return [...entries];
  const rest = entries.filter(entry => entry.id !== id), peers = rest.filter(entry => entry.kind === moved.kind), next = peers[Math.max(0, index)];
  const at = next ? rest.indexOf(next) : peers.length ? rest.indexOf(peers[peers.length - 1]) + 1 : rest.length;
  return [...rest.slice(0, at), moved, ...rest.slice(at)];
}

/** Front to back: kinds in the given order, and each kind in its own order. */
export const stacked = (entries: readonly GraphEntry[], kinds: readonly CurveKind[]) => kinds.flatMap(kind => entries.filter(entry => entry.kind === kind));

/** Names as shown. The same model can come from two sources, so a repeated name is counted in the order it was added. */
export function curveNames(entries: readonly GraphEntry[]): Map<string, string> {
  return new Map(entries.map(entry => {
    const earlier = entries.filter(row => row.name === entry.name && row.order < entry.order).length;
    return [entry.id, earlier ? `${entry.name} (${earlier + 1})` : entry.name];
  }));
}
