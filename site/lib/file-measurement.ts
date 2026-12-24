// Headphone measurements made from the listener's own files, the same way wherever the files were opened.
import { at, averageChannels } from "./channel-balance";
import type { Point } from "./curves";
import type { HeadphoneMeasurement } from "./measurement";

type Side = "left" | "right";
type SideFile = { name: string; points: Point[] };
export const baseName = (name: string) => name.replace(/\.(txt|csv)$/i, "");
const SIDE_WORDS: Record<Side, RegExp> = { left: /(^|[^a-z])(l|left|lch)(?=[^a-z]|$)/i, right: /(^|[^a-z])(r|right|rch)(?=[^a-z]|$)/i };
/** Left or right, when a file name says one and not the other, as in "Model L.csv" or "model_right.txt". */
export function sideFromName(name: string): Side | undefined {
  const base = baseName(name), left = SIDE_WORDS.left.test(base), right = SIDE_WORDS.right.test(base);
  return left === right ? undefined : left ? "left" : "right";
}
/** One measurement for both ears. */
export function singleMeasurement(file: string, points: Point[], type: "ie" | "oe", id: string = crypto.randomUUID()): HeadphoneMeasurement {
  const name = baseName(file).slice(0, 80);
  return { id, name, device: name, type, rig: "Rig unknown", fit: "", notes: "", source: file.slice(0, 500), origin: "upload", points, createdAt: Date.now() };
}
/** One headphone from a left and a right file: their average is what is fitted, and the two sides make the channel match. */
export function pairedMeasurement(left: SideFile, right: SideFile, type: "ie" | "oe", id: string = crypto.randomUUID()): HeadphoneMeasurement {
  const strip = (name: string) => baseName(name).replace(SIDE_WORDS[sideFromName(name) ?? "left"], "$1").replace(/[\s_\-.()[\]]+$/, "").replace(/^[\s_\-.()[\]]+/, "").trim();
  const name = (strip(left.name) || strip(right.name) || baseName(left.name)).slice(0, 80);
  const leftLevelDb = at(left.points, 1000), rightLevelDb = at(right.points, 1000);
  const leftPoints = left.points.map(([hz, db]): Point => [hz, db - leftLevelDb]);
  const rightPoints = right.points.map(([hz, db]): Point => [hz, db - rightLevelDb]);
  return { id, name, device: name, type, rig: "Rig unknown", fit: "", notes: "", source: `${left.name}, ${right.name}`.slice(0, 500), origin: "upload",
    points: averageChannels(leftPoints, rightPoints), leftPoints, rightPoints, leftLevelDb, rightLevelDb, leftFileName: left.name.slice(0, 180), rightFileName: right.name.slice(0, 180),
    channelMatchMode: "auto", createdAt: Date.now() };
}
