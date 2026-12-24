// The files the Graph Viewer saves for the curves on it. Each one opens again here and in REW.
import type { Point } from "./curves";
import { exportName, namePart, noteCurveText, type Label } from "./export-label";
import { graphFitFile } from "./graph-fit";
import { drawnPoints, eqInUse, shownSides, SIDE_NAME, type GraphEntry } from "./graph-list";
import { targetCurveFile } from "./target-curve-file";
import { uniqueNames, zipFiles } from "./zip";

type CurveFile = { filename: string; text: string; mime: string };
const TOOL = "Graph Viewer";
const listed = (names: readonly string[]) => names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

function curveFile(points: readonly Point[], label: Label, now: Date): CurveFile {
  const rows = points.map(([hz, db]) => `${Number(hz.toFixed(4))}\t${Number(db.toFixed(4))}`);
  return { filename: exportName(label, "txt", undefined, now), text: noteCurveText(["frequency_hz\tlevel_db", ...rows].join("\n") + "\n", label, now), mime: "text/plain" };
}

/** One curve as it is drawn: both sides when both are shown, with its EQ while that is on, and the EQ itself when it was made here. */
export function entryFiles(entry: GraphEntry, title: string, now = new Date()): CurveFile[] {
  if (entry.kind === "target" && entry.target) return [targetCurveFile(entry.target, "txt")];
  const base: Label = { tool: TOOL, part: "curve", made: !entry.opened, notes: entry.averageOf ? [`The average of ${listed(entry.averageOf)}.`] : [] };
  if (entry.kind === "target") return [curveFile(drawnPoints(entry), { ...base, target: { name: title }, kind: "Target-Curve" }, now)];
  const eq = entry.kind === "headphone" ? eqInUse(entry) : undefined;
  const curves = shownSides(entry).map(side => {
    const name = SIDE_NAME[side], notes = [...base.notes!, ...(name ? [`This is the ${name.toLowerCase()} side.`] : [])];
    return curveFile(drawnPoints(entry, side), entry.kind === "eq"
      ? { ...base, measured: true, kind: [namePart(title), "EQ-Response", name].filter(Boolean).join("_"), notes: ["This is what an EQ does to the sound, not a headphone measurement. Its preamp is left out.", ...notes] }
      : { ...base, headphones: title, measuredBy: entry.by, measured: true, kind: [eq ? "Response-with-EQ" : "Response", name].filter(Boolean).join("_"), notes: [...notes, ...(eq ? [`With this EQ: ${eq.name}. Its preamp is left out.`] : [])] }, now);
  });
  return eq?.fit ? [...curves, graphFitFile(eq.fit)] : curves;
}

/** One file as it is, or several together in a ZIP, so the browser asks about one download and not each of them. */
export function graphDownload(rows: readonly { entry: GraphEntry; title: string }[], now = new Date()): { filename: string; contents: string | Uint8Array<ArrayBuffer>; mime: string; count: number } | null {
  const files = uniqueNames(rows.flatMap(({ entry, title }) => entryFiles(entry, title, now)));
  if (!files.length) return null;
  if (files.length === 1) return { filename: files[0].filename, contents: files[0].text, mime: files[0].mime, count: 1 };
  return { filename: exportName({ part: "curve", kind: "Graph-Curves" }, "zip", undefined, now), contents: zipFiles(files, now), mime: "application/zip", count: files.length };
}
