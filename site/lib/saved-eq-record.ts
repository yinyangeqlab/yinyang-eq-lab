import type { Point } from "@/lib/curves";
import { validExportFitter } from "@/lib/fitter-settings";
import { isPresetQ } from "@/lib/peq-preset";

/**
 * What is kept for research when a participating listener saves an EQ to My Collection. It never holds the EQ's own
 * name, a headphone measurement, Channel Match or anything from a target that is not public.
 */
export type SavedEqRecord = {
  from: "quick" | "advanced";
  /** "stock": the listener tuned the headphones as they are. */
  start: { mode: "stock" } | { mode: "target"; targetId: string };
  /** Named only when it came from the catalog. */
  headphone: string | null;
  fitter: { method: string; bands: number; engineVersion: string } | null;
  filters: { type: "PK" | "LSC" | "HSC"; hz: number; gain: number; q: number }[];
  preamp: number;
  sampleRate: number | null;
  /** The listener's adjustments, as plain numbers, switches and lists. */
  settings: Record<string, unknown>;
  /** The adjusted target, or the tuning's own response when there is no target. */
  curve: Point[];
};
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const inRange = (value: unknown, min: number, max: number): value is number => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const text = (value: unknown, max: number) => typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "";

/** Reads a submitted record, keeping only the fields above. Null when anything is malformed. */
export function parseSavedEqRecord(value: unknown): SavedEqRecord | null {
  if (!isObject(value) || value.from !== "quick" && value.from !== "advanced" || !isObject(value.start) || !isObject(value.settings) || JSON.stringify(value.settings).length > 2000) return null;
  const targetId = value.start.mode === "target" ? text(value.start.targetId, 120) : "";
  if (value.start.mode !== "stock" && !targetId) return null;
  const filters = value.filters, curve = value.curve;
  if (!Array.isArray(filters) || filters.length < 1 || filters.length > 40 || !Array.isArray(curve) || curve.length < 2 || curve.length > 2000) return null;
  if (!filters.every(f => isObject(f) && ["PK", "LSC", "HSC"].includes(f.type as string) && inRange(f.hz, 20, 20000) && inRange(f.gain, -24, 24) && isPresetQ(f.q as number))) return null;
  if (!curve.every(p => Array.isArray(p) && p.length === 2 && inRange(p[0], 1, 96000) && inRange(p[1], -200, 200))) return null;
  if (!inRange(value.preamp, -60, 0) || value.sampleRate !== null && !inRange(value.sampleRate, 8000, 384000)) return null;
  let fitter: SavedEqRecord["fitter"] = null;
  if (value.fitter !== null) {
    if (!isObject(value.fitter) || !validExportFitter({ method: value.fitter.method, bands: value.fitter.bands })) return null;
    fitter = { method: value.fitter.method as string, bands: value.fitter.bands as number, engineVersion: text(value.fitter.engineVersion, 160) };
  }
  return { from: value.from, start: targetId ? { mode: "target", targetId } : { mode: "stock" }, headphone: text(value.headphone, 120) || null, fitter,
    filters: filters.map(({ type, hz, gain, q }) => ({ type, hz, gain, q })), preamp: value.preamp, sampleRate: value.sampleRate as number | null,
    settings: value.settings, curve: curve as Point[] };
}

/** The same EQ as a readable preset, for the admin's download. */
export const savedEqText = (record: SavedEqRecord) => [`Preamp: ${record.preamp.toFixed(2)} dB`,
  ...record.filters.map((f, i) => `Filter ${i + 1}: ON ${f.type} Fc ${f.hz} Hz Gain ${f.gain} dB Q ${f.q}`)].join("\n") + "\n";
