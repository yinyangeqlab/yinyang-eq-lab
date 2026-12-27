// The Graph Viewer's list: what is on the graph, its order, and the EQs on each headphone. Headphones and targets each have
// a column. The top of a column is drawn over the rows below it, and the listener chooses which column is in front. An EQ
// belongs to a headphone and changes that headphone's line; without a headphone it is drawn on its own.
import { isLouderFit } from "./fitter-settings";
import type { Point } from "./curves";
import { eqCurveChannelsDiffer } from "./eq-curve";
import type { EqPreset } from "./blind-eq";
import { channelMatchGain, eqLoudness, savedEqLoudness, type EarLoudness } from "./eq-loudness";
import type { CurveColor } from "./graph-color";
import { graphFitLevels, type GraphFit } from "./graph-fit";
import { pairSides } from "./graph-files";
import { averageCurve, averageCurves, cleanCurve, eqResponsePoints, GRAPH_MIN_RATIO, withEq, type FixedAlign } from "./graph-view";
import type { HeadphoneMeasurement } from "./measurement";
import type { LibraryEq } from "./music-library-eq";
import type { TargetCurve } from "./target-curve-file";

export type CurveKind = "target" | "headphone" | "eq";
/** The two columns. An EQ drawn on its own sits with the headphones. */
export type CurveColumn = "headphone" | "target";
export const columnOf = (kind: CurveKind): CurveColumn => kind === "target" ? "target" : "headphone";
/** One line, and what the listener chose to see: one of the three, or left and right together. */
export type Side = "average" | "left" | "right";
export type Channel = Side | "both";
export type Sides = Record<Side, Point[]>;
export const SIDE_NAME: Record<Side, string> = { average: "", left: "Left", right: "Right" };
export type GraphEq = {
  id: string; name: string; /** What it was made from, so the same EQ is not added twice. */ source: string; points: Sides;
  /** The Main EQ's preamp and how much louder or quieter music gets, for each ear. */ preamp: EarLoudness; loudness?: EarLoudness;
  /** The loudness change without its Channel Match, when it has one. */ mainLoudness?: number;
  /** Made here, so it can be downloaded. */ fit?: GraphFit;
};
export type NewCurve = {
  /** Given when the caller needs to find the curve again. */ id?: string;
  kind: CurveKind; name: string; points: Point[]; source?: string; channels?: Sides; channel?: Channel;
  /** Opened from a file, so the listener says what it is. */ opened?: boolean;
  /** A target from the site, as its download holds it. */ target?: TargetCurve;
  /** Who measured a headphone, when its source says so. */ by?: string;
  /** A saved or catalog headphone as the EQ tools take it. */ measured?: HeadphoneMeasurement;
  /** The names of the curves an average was made from. */ averageOf?: string[];
};
export type GraphEntry = NewCurve & {
  id: string; /** Rises with every curve added. */ order: number; /** Its place among the starting colors. */ slot: number;
  visibility: Visibility; offset: number; color: CurveColor; channel: Channel;
  /** Headphones: the EQs to choose from, the chosen one, and whether it is on. */ eqs: GraphEq[]; eqId?: string; eqOn: boolean;
};
export const MAX_CURVES = 12;
/** How many files are read at once. The left and the right file of a headphone take one place. */
export const MAX_FILES = 2 * MAX_CURVES;

/** Faded keeps a curve in view as a reference, behind the ones being compared. */
export type Visibility = "full" | "faded" | "hidden";
/** What pressing the eye does next, and the word for it. */
export const NEXT_VISIBILITY: Record<Visibility, { to: Visibility; action: string }> = {
  full: { to: "faded", action: "Fade" }, faded: { to: "hidden", action: "Hide" }, hidden: { to: "full", action: "Show" },
};

const oneLine = (points: Point[]): Sides => ({ average: points, left: points, right: points });
/** Left and right with their real difference in level, which one shared move keeps. */
export function sideCurves(left: readonly Point[], right: readonly Point[], leftDb = 0, rightDb = 0): Sides {
  const by = (leftDb - rightDb) / 2, shift = (points: readonly Point[], db: number) => db ? points.map(([hz, level]): Point => [hz, level + db]) : [...points];
  const sides = { left: shift(left, by), right: shift(right, -by) };
  return { ...sides, average: averageCurve(cleanCurve(sides.left), cleanCurve(sides.right)) };
}
export function presetEq(preset: EqPreset, source: string): GraphEq {
  const [left, right] = preset.channels, base = { id: crypto.randomUUID(), name: preset.name, source, preamp: [left.preampDb, right.preampDb] as const };
  let loudness: EarLoudness | undefined;
  try { loudness = [eqLoudness([left]), eqLoudness([right])]; } catch { /* A filter above the playback range has no level to show. */ }
  const same = left.preampDb === right.preampDb && !eqCurveChannelsDiffer(preset), points = eqResponsePoints(left.filters);
  return { ...base, loudness, points: same ? oneLine(points) : sideCurves(points, eqResponsePoints(right.filters), left.preampDb, right.preampDb) };
}
/** A saved EQ with the Channel Match saved beside it, which gives each ear its own line. */
export function savedEq(preset: EqPreset, { preamp, filters, sampleRate, channelMatch }: Pick<LibraryEq, "preamp" | "filters" | "sampleRate" | "channelMatch">, source: string): GraphEq {
  const eq = presetEq(preset, source), [left, right] = channelMatch ? [channelMatchGain(channelMatch, 0), channelMatchGain(channelMatch, 1)] : [];
  const { main, ears } = savedEqLoudness({ preamp, filters, sampleRate, channelMatch }) ?? {};
  if (!left || !right) return { ...eq, ...(main !== undefined ? { loudness: [main, main] as const } : {}) };
  const add = (gain: (hz: number) => number) => eq.points.average.map(([hz, db]): Point => [hz, db + gain(hz)]);
  return { ...eq, points: sideCurves(add(left), add(right)), loudness: ears, mainLoudness: main };
}
export function fitEq(fit: GraphFit, source: string): GraphEq {
  return { id: crypto.randomUUID(), name: `${fit.goal}, ${fit.bands} bands${isLouderFit(fit.variant) ? ", louder" : ""}${fit.side ? ` (${fit.side})` : ""}`, source, points: oneLine(eqResponsePoints(fit.filters)), ...graphFitLevels(fit), fit };
}

export const eqInUse = (entry: GraphEntry) => entry.eqOn ? entry.eqs.find(eq => eq.id === entry.eqId) : undefined;
/** Whether left and right can be drawn apart: the headphone was measured that way, or its EQ treats the ears differently. */
export const hasSides = (entry: GraphEntry) => { const eq = entry.kind === "headphone" ? eqInUse(entry) : undefined; return !!entry.channels || !!eq && eq.points.left !== eq.points.average; };
/** What is shown, which is the average once there is nothing left to tell apart. */
export const shownChannel = (entry: GraphEntry): Channel => hasSides(entry) ? entry.channel : "average";
/** The one line that stands for a curve, for fitting, comparing and aligning. Left and right together count as their average. */
export const mainSide = (entry: GraphEntry): Side => { const channel = shownChannel(entry); return channel === "both" ? "average" : channel; };
/** The lines a curve is drawn with. */
export const shownSides = (entry: GraphEntry): Side[] => shownChannel(entry) === "both" ? ["left", "right"] : [mainSide(entry)];
/** A headphone as measured. */
export const ownPoints = (entry: GraphEntry, side = mainSide(entry)) => entry.channels?.[side] ?? entry.points;
/** Which of a curve's lines something was made from. It changes when the other side is opened, because the average is then another line. */
export const lineKey = (entry: GraphEntry, side = mainSide(entry)) => `${entry.id}/${entry.channels ? "sides" : "one"}/${side}`;
/** What is drawn: the headphone with its EQ while that is on. */
export function drawnPoints(entry: GraphEntry, side = mainSide(entry)) {
  const eq = entry.kind === "headphone" ? eqInUse(entry) : undefined;
  return eq ? withEq(ownPoints(entry, side), eq.points[side]) : ownPoints(entry, side);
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
  return [...entries, { ...row, points, id: row.id ?? crypto.randomUUID(), order: Math.max(0, ...entries.map(entry => entry.order)) + 1, slot, visibility: "full", offset: 0, color: slot, channel: row.channel ?? "average", eqs: [], eqOn: false, ...extra }];
}

/** The other side of a curve that is already open, so left and right can be opened one after the other. Null when there is none. */
export function joinSide(entries: readonly GraphEntry[], row: NewCurve): { mate: GraphEntry; joined: GraphEntry } | null {
  if (!row.opened || row.channels) return null;
  for (const mate of entries) {
    if (!mate.opened || mate.channels || mate.kind !== row.kind) continue;
    const [pair] = pairSides<{ name: string; points: Point[] }>([mate, row]);
    if (!("left" in pair)) continue;
    const channels = sideCurves(cleanCurve(pair.left.points), cleanCurve(pair.right.points));
    if (channels.average.length > 1) return { mate, joined: { ...mate, name: pair.name, points: channels.average, channels, channel: "both" } };
  }
  return null;
}

/** Puts removed curves back at their old places in their columns. Curves that stayed keep any change made since, and their order. */
export const putBack = (current: readonly GraphEntry[], before: readonly GraphEntry[]) => before.reduce((rows, entry) => rows.some(row => row.id === entry.id) ? rows
  : moveCurve([...rows, entry], entry.id, before.filter(row => columnOf(row.kind) === columnOf(entry.kind)).indexOf(entry)), [...current]);

/** Whether the others can be shown relative to this curve: it is on the graph, and not alone. */
export const canCompare = (entries: readonly GraphEntry[], id: string) => entries.length > 1 && entries.some(entry => entry.id === id);

/** Adds curves, and tells which ones found no room. The second side of a curve that is already open joins it and takes none. */
export function placeCurves(current: readonly GraphEntry[], rows: readonly NewCurve[]): { entries: GraphEntry[]; left: NewCurve[] } {
  let entries = [...current];
  const left: NewCurve[] = [];
  for (const row of rows) {
    const side = joinSide(entries, row), next = side ? entries.map(entry => entry === side.mate ? side.joined : entry) : addCurve(entries, row);
    if (next === entries) left.push(row);
    entries = next;
  }
  return { entries, left };
}

/** Every way of adding curves and EQs, in one step, so files opened together work in any order. */
export function addCurves(current: readonly GraphEntry[], rows: readonly NewCurve[], eqs: readonly GraphEq[] = [], chosen = ""): GraphEntry[] {
  let { entries } = placeCurves(current, rows);
  const added = eqHeadphone(entries.filter(entry => !current.some(row => row.id === entry.id))), headphone = added ?? eqHeadphone(entries, chosen);
  if (headphone) {
    // EQs that were drawn on their own move to the first headphone that arrives.
    const waiting = entries.flatMap(entry => entry.kind === "eq" ? entry.eqs : []);
    entries = entries.filter(entry => entry.kind !== "eq");
    for (const eq of [...waiting, ...eqs]) entries = attachEq(entries, headphone.id, eq);
    return entries;
  }
  for (const eq of eqs) {
    const apart = eq.points.left !== eq.points.average;
    entries = addCurve(entries, { kind: "eq", name: eq.name, points: eq.points.average, source: eq.source, ...(apart ? { channels: eq.points, channel: "both" as const } : {}) }, { eqs: [eq], eqId: eq.id });
  }
  return entries;
}

/** Moves a curve to a place in its own column. 0 is the top, drawn in front of the others. A curve that is already there changes nothing. */
export function moveCurve(entries: GraphEntry[], id: string, index: number): GraphEntry[] {
  const moved = entries.find(entry => entry.id === id);
  if (!moved) return entries;
  const rest = entries.filter(entry => entry.id !== id), peers = rest.filter(entry => columnOf(entry.kind) === columnOf(moved.kind)), next = peers[Math.max(0, index)];
  const at = next ? rest.indexOf(next) : peers.length ? rest.indexOf(peers[peers.length - 1]) + 1 : rest.length;
  return entries[at] === moved ? entries : [...rest.slice(0, at), moved, ...rest.slice(at)];
}

/** Front to back: the column in front, then the other, each in its own order. */
export const stacked = (entries: readonly GraphEntry[], front: CurveColumn) => [...entries.filter(entry => columnOf(entry.kind) === front), ...entries.filter(entry => columnOf(entry.kind) !== front)];

/**
 * Averages of the chosen curves, as they are drawn, each at the top of its column. Headphones and targets are averaged apart,
 * because a curve halfway between a headphone and its goal is neither. EQs drawn on their own are settings, not curves to average.
 */
export function addAverages(current: readonly GraphEntry[], ids: readonly string[], align: FixedAlign): { entries: GraphEntry[]; added: string[]; problem?: string } {
  let entries = [...current], problem: string | undefined;
  const added: string[] = [], names = curveNames(current);
  const groups = (["headphone", "target"] as const).map(kind => current.filter(entry => entry.kind === kind && ids.includes(entry.id))).filter(rows => rows.length > 1);
  if (!groups.length) return { entries, added, problem: "An average needs at least two headphones or two targets." };
  for (const rows of groups) {
    const kind = rows[0].kind, what = `${rows.length} ${kind}s`, points = averageCurves(rows.map(row => drawnPoints(row)), align);
    if (points.length < 2 || points[points.length - 1][0] / points[0][0] < GRAPH_MIN_RATIO) { problem = `These ${what} don’t share enough of the frequency range to average.`; continue; }
    const withEqs = rows.filter(row => row.kind === "headphone" && eqInUse(row)).length, name = `Average of ${what}${!withEqs ? "" : withEqs === rows.length ? " with EQ" : ", some with EQ"}`;
    const source = `average:${rows.map(row => [lineKey(row), row.kind === "headphone" && eqInUse(row)?.id || ""].join("/")).sort().join("|")}`;
    if (entries.some(entry => entry.source === source)) { problem = `The average of these ${what} is already on the graph.`; continue; }
    if (entries.length >= MAX_CURVES) { problem = `The graph holds ${MAX_CURVES} curves. Remove one to add an average.`; break; }
    entries = addCurve(entries, { kind, name, points, source, averageOf: rows.map(row => names.get(row.id)!) });
    entries = moveCurve(entries, entries[entries.length - 1].id, 0);
    added.push(name);
  }
  return { entries, added, problem };
}

/** Names as shown. The same model can come from two sources, so a repeated name is counted in the order it was added. */
export function curveNames(entries: readonly GraphEntry[]): Map<string, string> {
  return new Map(entries.map(entry => {
    const earlier = entries.filter(row => row.name === entry.name && row.order < entry.order).length;
    return [entry.id, earlier ? `${entry.name} (${earlier + 1})` : entry.name];
  }));
}
