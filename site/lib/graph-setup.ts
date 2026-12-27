// Headphones and targets on their way between Graph Viewer and the EQ tools.
import { at } from "./channel-balance";
import type { Point } from "./curves";
import { measuredBy } from "./export-label";
import { pairedMeasurement, singleMeasurement } from "./file-measurement";
import { addCurves, sideCurves, type GraphEntry, type NewCurve } from "./graph-list";
import { GRAPH_HIGH_HZ, GRAPH_LOW_HZ, levelAt } from "./graph-view";
import { isImportedMeasurement, type HeadphoneMeasurement } from "./measurement";
import { sameHeadphone, type SetupTarget, type SharedSetup } from "./shared-setup";

const levelsOf = ({ leftLevelDb, rightLevelDb }: HeadphoneMeasurement): [number, number] => leftLevelDb !== undefined && rightLevelDb !== undefined ? [leftLevelDb, rightLevelDb] : [0, 0];
const headphoneSource = (row: HeadphoneMeasurement) => `headphone:${row.source || row.id}:${row.name}`;
/** The same line within a hundredth of a dB, wherever it lies. Saving and keeping a curve rounds it and can move it as a whole. */
function sameLine(a: readonly Point[] = [], b: readonly Point[] = []) {
  if (!a.length || !b.length) return a.length === b.length;
  const apart = (hz: number) => levelAt(a, hz) - levelAt(b, hz), moved = apart(1000);
  return [...a, ...b].every(([hz]) => Math.abs(apart(hz) - moved) < .01);
}
/** Two of the listener's own files can have one name, and a saved one can get a new file, so what was measured tells them apart. */
function sameMeasured(a: HeadphoneMeasurement, b: HeadphoneMeasurement) {
  if (isImportedMeasurement(a) && isImportedMeasurement(b)) return sameHeadphone(a, b);
  const [[aLeft, aRight], [bLeft, bRight]] = [levelsOf(a), levelsOf(b)];
  return (a.id === b.id || headphoneSource(a) === headphoneSource(b)) && Math.abs(aLeft - aRight - bLeft + bRight) < .01
    && sameLine(a.points, b.points) && sameLine(a.leftPoints, b.leftPoints) && sameLine(a.rightPoints, b.rightPoints);
}
/** A saved or catalog headphone as a curve, with its measurement kept beside it for the EQ tools. */
export function headphoneCurve(row: HeadphoneMeasurement): NewCurve {
  const sides = row.leftPoints?.length && row.rightPoints?.length ? sideCurves(row.leftPoints, row.rightPoints, ...levelsOf(row)) : undefined, channels = sides && sides.average.length > 1 ? sides : undefined;
  return { kind: "headphone", name: row.name, points: channels?.average ?? row.points, source: isImportedMeasurement(row) ? headphoneSource(row) : undefined, by: measuredBy(row), measured: row, channels };
}
/** The curve a headphone already has on the graph, also when it was opened there. */
export const placedHeadphone = (entries: readonly GraphEntry[], row: HeadphoneMeasurement): GraphEntry | undefined =>
  entries.find(entry => entry.id === row.id || !!entry.measured && sameMeasured(entry.measured, row));
/** A pair as Fit EQ takes it: with the average that Quick AutoEQ fits, so both give the same EQ. That one is coarser than the
 * average drawn here and carries on where a side ends, so a pair that doesn't cover nearly everything is fitted as it is drawn. */
export function forFit(entry: GraphEntry): GraphEntry {
  const drawn = entry.channels?.average, average = entry.measured?.points;
  if (!entry.channels || !drawn?.length || !average || drawn[0][0] > GRAPH_LOW_HZ * 1.5 || drawn[drawn.length - 1][0] < GRAPH_HIGH_HZ / 1.5) return entry;
  return { ...entry, channels: { ...entry.channels, average } };
}
/** The measurement the EQ tools take. An opened file becomes what the same file gives in Quick AutoEQ. Averages stay on the graph. */
export function curveMeasurement(entry: GraphEntry, type: "ie" | "oe"): HeadphoneMeasurement | null {
  if (entry.kind !== "headphone" || entry.averageOf) return null;
  if (entry.measured) return entry.measured;
  const sides = entry.channels;
  if (sides) return pairedMeasurement({ name: `${entry.name} L`, points: sides.left }, { name: `${entry.name} R`, points: sides.right }, type, entry.id, entry.name);
  const level = at(entry.points, 1000);
  return entry.points.length < 10 ? null : singleMeasurement(entry.name, entry.points.map(([hz, db]): Point => [hz, db - level]), type, entry.id);
}
/** A target on the graph, as the EQ tools list it. An opened file is the listener's own. */
export function curveTarget(entry: Pick<GraphEntry, "id" | "name" | "points" | "target" | "kind">): SetupTarget | null {
  if (entry.kind !== "target") return null;
  if (entry.target) return { creator: "", ...entry.target };
  const level = at(entry.points, 1000);
  return { id: `tuning-file-${entry.id}`, name: entry.name, creator: "Your file", points: entry.points.map(([hz, db]): Point => [hz, db - level]), privateCopy: true };
}

/** Puts what was chosen in an EQ tool on the graph. A curve that is already there is used again. */
export function placeSetup(entries: readonly GraphEntry[], { headphone, target }: SharedSetup): { entries: GraphEntry[]; headphoneId?: string; targetId?: string; added: string[]; left: string[] } {
  let next = [...entries];
  const added: string[] = [], left: string[] = [];
  function place(find: () => GraphEntry | undefined, row: NewCurve) {
    if (!find()) {
      next = addCurves(next, [row]);
      // Not by the length: an EQ drawn on its own leaves the list when it moves to the headphone.
      (find() ? added : left).push(row.name);
    }
    return find()?.id;
  }
  const headphoneId = headphone && place(() => placedHeadphone(next, headphone), headphoneCurve(headphone));
  const targetId = target && target.points.length > 1 ? place(() => next.find(entry => entry.source === `target:${target.id}` || `tuning-file-${entry.id}` === target.id), { kind: "target", name: target.name, points: target.points, source: `target:${target.id}`, target }) : undefined;
  return { entries: next, headphoneId, targetId, added, left };
}
