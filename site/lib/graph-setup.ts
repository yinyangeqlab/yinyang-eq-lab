// Headphones and targets on their way between Graph Viewer and the EQ tools.
import { at } from "./channel-balance";
import type { Point } from "./curves";
import { measuredBy } from "./export-label";
import { pairedMeasurement, singleMeasurement } from "./file-measurement";
import { addCurves, sideCurves, type GraphEntry, type NewCurve } from "./graph-list";
import type { HeadphoneMeasurement } from "./measurement";
import { sameHeadphone, type SetupTarget, type SharedSetup } from "./shared-setup";

const levelsOf = ({ leftLevelDb, rightLevelDb }: HeadphoneMeasurement): [number, number] => leftLevelDb !== undefined && rightLevelDb !== undefined ? [leftLevelDb, rightLevelDb] : [0, 0];
/** A saved or catalog headphone as a curve, with its measurement kept beside it for the EQ tools. */
export const headphoneCurve = (row: HeadphoneMeasurement): NewCurve => ({
  kind: "headphone", name: row.name, points: row.points, source: `headphone:${row.source || row.id}:${row.name}`, by: measuredBy(row), measured: row,
  channels: row.leftPoints?.length && row.rightPoints?.length ? sideCurves(row.leftPoints, row.rightPoints, ...levelsOf(row), row.points) : undefined,
});
/** The measurement the EQ tools take. An opened file becomes what the same file gives in Quick AutoEQ. Averages stay on the graph. */
export function curveMeasurement(entry: GraphEntry, type: "ie" | "oe"): HeadphoneMeasurement | null {
  if (entry.kind !== "headphone" || entry.averageOf) return null;
  if (entry.measured) return entry.measured;
  const sides = entry.channels;
  if (sides) return pairedMeasurement({ name: `${entry.name} L`, points: sides.left }, { name: `${entry.name} R`, points: sides.right }, type, entry.id);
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
  function place(find: (entry: GraphEntry) => boolean, row: NewCurve) {
    if (!next.some(find)) {
      const grown = addCurves(next, [row]);
      (grown.length > next.length ? added : left).push(row.name);
      next = grown;
    }
    return next.find(find)?.id;
  }
  const curve = headphone && headphoneCurve(headphone);
  const headphoneId = curve && place(entry => entry.id === headphone.id || entry.source === curve.source || !!entry.measured && sameHeadphone(entry.measured, headphone), curve);
  const targetId = target && target.points.length > 1 ? place(entry => entry.source === `target:${target.id}` || `tuning-file-${entry.id}` === target.id, { kind: "target", name: target.name, points: target.points, source: `target:${target.id}`, target }) : undefined;
  return { entries: next, headphoneId, targetId, added, left };
}
