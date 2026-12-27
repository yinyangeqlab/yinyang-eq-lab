// Headphone measurements made from the listener's own files, the same way wherever the files were opened.
import { at, averageChannels } from "./channel-balance";
import { SIDE_WORD, type Point } from "./curves";
import type { HeadphoneMeasurement } from "./measurement";

type SideFile = { name: string; points: Point[] };
export const baseName = (name: string) => name.replace(/\.(txt|csv)$/i, "");
/** The side a file name ends with or mentions last, and the name without it: "HD 600 L" is the left of "HD 600". */
export function fileSide(name: string): { side: "left" | "right"; base: string } | null {
  const words = [...name.matchAll(SIDE_WORD)];
  // Right after a digit it is more likely the end of a model name, as in "L EM6L", unless there is no other.
  const found = words.findLast(word => !/\d/.test(word[1])) ?? words.at(-1);
  if (!found) return null;
  const at = found.index + found[1].length, gap = `${name.slice(0, at)}\0${name.slice(at + found[2].length)}`;
  // The word takes its brackets with it and leaves one space or hyphen. The rest of the name stays as it was written.
  const base = gap.replace(/[([{]\s*\0\s*[)\]}]/, "\0").replace(/[\s_.-]*\0[\s_.-]*/, around => around.replace("\0", "").slice(0, 1)).replace(/^[\s_.-]+|[\s_.-]+$/g, "");
  return base ? { side: /^l/i.test(found[2]) ? "left" : "right", base } : null;
}
/** One measurement for both ears. */
export function singleMeasurement(file: string, points: Point[], type: "ie" | "oe", id: string = crypto.randomUUID()): HeadphoneMeasurement {
  const name = baseName(file).slice(0, 80);
  return { id, name, device: name, type, rig: "Rig unknown", fit: "", notes: "", source: file.slice(0, 500), origin: "upload", points, createdAt: Date.now() };
}
/** More than this between the ears comes from how the files were saved. No headphone is that uneven. */
const SIDE_LEVEL_LIMIT_DB = 10;
/** The level of each side for the channel match. When one is unknown or they are too far apart, neither is kept and only the shape is matched. */
export function sideLevels(leftLevelDb?: number, rightLevelDb?: number): { leftLevelDb?: number; rightLevelDb?: number; note?: string } {
  if (leftLevelDb === undefined || rightLevelDb === undefined) return {};
  const apart = Math.abs(leftLevelDb - rightLevelDb);
  if (apart <= SIDE_LEVEL_LIMIT_DB) return { leftLevelDb, rightLevelDb };
  return { note: `At 1 kHz the two files are ${Math.round(apart)} dB apart. That looks like a difference between the files, not the headphones, so the level is not used. Only the shape of the two sides is matched.` };
}
const pairName = (left: string, right: string) => fileSide(baseName(left))?.base ?? fileSide(baseName(right))?.base ?? baseName(left);
/** One headphone from a left and a right file: their average is what is fitted, and the two sides make the channel match. */
export function pairedMeasurement(left: SideFile, right: SideFile, type: "ie" | "oe", id: string = crypto.randomUUID(), headphone = pairName(left.name, right.name)): HeadphoneMeasurement {
  const name = headphone.slice(0, 80);
  const leftLevel = at(left.points, 1000), rightLevel = at(right.points, 1000), { leftLevelDb, rightLevelDb } = sideLevels(leftLevel, rightLevel);
  const leftPoints = left.points.map(([hz, db]): Point => [hz, db - leftLevel]);
  const rightPoints = right.points.map(([hz, db]): Point => [hz, db - rightLevel]);
  return { id, name, device: name, type, rig: "Rig unknown", fit: "", notes: "", source: `${left.name}, ${right.name}`.slice(0, 500), origin: "upload",
    points: averageChannels(leftPoints, rightPoints), leftPoints, rightPoints, leftLevelDb, rightLevelDb, leftFileName: left.name.slice(0, 180), rightFileName: right.name.slice(0, 180),
    channelMatchMode: "auto", createdAt: Date.now() };
}
