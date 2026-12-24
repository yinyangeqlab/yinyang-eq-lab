// The file a target downloads as, the same from every page that offers it.
import type { Point } from "./curves";
import { exportName, noteCurveText } from "./export-label";

export type TargetCurve = { id: string; name: string; creator?: string; points: Point[] };

export function targetCurveFile(target: TargetCurve, format: "csv" | "txt") {
  const separator = format === "csv" ? "," : "\t";
  // Flat references have two endpoints in the player. Add equivalent rows so the importer accepts the file.
  const rows = target.id === "flat"
    ? [20, 40, 80, 160, 320, 640, 1000, 2000, 4000, 8000, 16000, 20000].map(hz => [hz, 0])
    : [...target.points].sort(([a], [b]) => a - b);
  const contents = [`frequency_hz${separator}level_db`, ...rows.map(point => point.join(separator))].join("\n") + "\n";
  const { id, name, creator } = target, label = { target: { id, name, creator }, part: "curve" as const, kind: "Target-Curve" };
  return { filename: exportName(label, format), text: format === "csv" ? contents : noteCurveText(contents, label), mime: format === "csv" ? "text/csv" : "text/plain" };
}
