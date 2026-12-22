import type { AutoEqFit, AutoEqRequest } from "./autoeq-fit";
import { PEQDB_STUDIO_METHODS, fitSampleRate, fitterLabel, type PeqdbComparisonBands, type PeqdbStudioMethod } from "./fitter-settings";
import { parseMeasurement, type HeadphoneMeasurement } from "./measurement";
import type { LibraryEq } from "./music-library-eq";
import type { FinalizedVariant } from "./preference-finalize";

/** PEQdB's Standard and Precise fits at one band count, other than the chosen EQ itself. A fallback is never offered as PEQdB. */
export function peqdbCounterparts(fit: FinalizedVariant, variants: readonly FinalizedVariant[], bands: PeqdbComparisonBands) {
  return PEQDB_STUDIO_METHODS.filter(method => method !== fit.method || bands !== fit.bands).flatMap(method =>
    variants.find(row => row.method === method && row.bands === bands && row.engine === "peqdb") ?? []);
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
export async function fitPeqdbForSavedEq(eq: LibraryEq, method: PeqdbStudioMethod, bands: PeqdbComparisonBands,
  fit: (request: AutoEqRequest, signal?: AbortSignal) => Promise<AutoEqFit[]>, signal?: AbortSignal): Promise<LibraryEq> {
  const measurement = savedEqMeasurement(eq);
  if (!measurement || !eq.target) throw Error("This saved EQ needs its headphone measurement and target to make a PEQdB fit.");
  const [result] = await fit({ raw: measurement.points, targets: [eq.target.points], kind: "export", method, bands,
    headphoneType: measurement.type, sampleRate: fitSampleRate(eq) }, signal);
  if (result.engine !== "peqdb") throw Error("PEQdB’s engine couldn’t run in this browser. Reload the page to try again.");
  return { id: `${method}:${bands}:${eq.id}`, name: `${fitterLabel({ method, bands })} · ${eq.target.name}`.slice(0, 100), source: fitterLabel({ method, bands }),
    fitter: { method, bands }, engine: result.engine, engineVersion: result.engineVersion, sampleRate: result.sampleRate, filters: result.filters, preamp: result.preamp,
    measurementId: eq.measurementId, headphone: eq.headphone, channelMatch: eq.channelMatch, target: eq.target };
}
