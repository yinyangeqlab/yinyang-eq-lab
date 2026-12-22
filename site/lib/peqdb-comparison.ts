import type { AutoEqFit, AutoEqRequest } from "./autoeq-fit";
import { FIT_BANDS, PEQDB_STUDIO_METHODS, fitterNames, type FitBands, type PeqdbStudioMethod } from "./fitter-settings";
import { parseMeasurement, type HeadphoneMeasurement } from "./measurement";
import type { LibraryEq } from "./music-library-eq";
import type { FinalizedVariant } from "./preference-finalize";

/** PEQdB's Standard and Precise fits at the chosen EQ's band count. A fallback is never offered as PEQdB. */
export function peqdbCounterparts(fit: FinalizedVariant, variants: readonly FinalizedVariant[]) {
  return PEQDB_STUDIO_METHODS.filter(method => method !== fit.method).flatMap(method =>
    variants.find(row => row.method === method && row.bands === fit.bands && row.engine === "peqdb") ?? []);
}

/** The saved EQ's own band limit, or the smallest one that holds its filters. */
export function comparisonBands(eq: Pick<LibraryEq, "fitter" | "filters">): FitBands {
  return eq.fitter?.bands ?? FIT_BANDS.find(bands => eq.filters.length <= bands) ?? FIT_BANDS[FIT_BANDS.length - 1];
}

/** The measurement a saved EQ was made with, if this browser still has it. */
export function savedEqMeasurement(eq: LibraryEq): HeadphoneMeasurement | undefined {
  if (!eq.measurementId) return;
  try {
    const rows: unknown = JSON.parse(localStorage.getItem("target-lab-measurements") || "[]");
    const row = Array.isArray(rows) ? rows.find(item => item?.id === eq.measurementId) : undefined;
    const measurement = row && parseMeasurement(row);
    return measurement?.points.length ? measurement : undefined;
  } catch { return; }
}

/** Fits a saved EQ's headphones and target with PEQdB. The result is only for this comparison and is not saved. */
export async function fitPeqdbForSavedEq(eq: LibraryEq, method: PeqdbStudioMethod,
  fit: (request: AutoEqRequest, signal?: AbortSignal) => Promise<AutoEqFit[]>, signal?: AbortSignal): Promise<LibraryEq> {
  const measurement = savedEqMeasurement(eq), bands = comparisonBands(eq);
  if (!measurement || !eq.target) throw Error("This saved EQ needs its headphone measurement and target to make a PEQdB fit.");
  const [result] = await fit({ raw: measurement.points, targets: [eq.target.points], kind: "export", method, bands,
    headphoneType: measurement.type, sampleRate: 48000 }, signal);
  if (result.engine !== "peqdb") throw Error("PEQdB’s engine couldn’t run in this browser. Reload the page to try again.");
  return { id: `${method}:${bands}:${eq.id}`, name: `${fitterNames[method]} · ${eq.target.name}`.slice(0, 100), source: `${fitterNames[method]} · ${bands} bands`,
    fitter: { method, bands }, engine: result.engine, engineVersion: result.engineVersion, filters: result.filters, preamp: result.preamp,
    measurementId: eq.measurementId, headphone: eq.headphone, channelMatch: eq.channelMatch, target: eq.target };
}
