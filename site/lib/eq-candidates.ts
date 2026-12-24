import { createAutoEqService, fitAutoEqAsync } from "./autoeq-client";
import { collectEqCandidates, type EarlyFits } from "./eq-candidate-core";
import { DEFAULT_EQ_SAMPLE_RATE, FIT_BANDS, WEB_FIT_METHODS } from "./fitter-settings";
import type { Point } from "./curves";
import type { HeadphoneMeasurement } from "./measurement";

// Only the shared worker loads WASM. Two more workers run All-Band Fit searches
// in parallel and release their resources after the usual idle timeout.
let helpers: ReturnType<typeof createAutoEqService>[] | undefined;
function parallelFits() {
  if (typeof navigator === "undefined" || typeof Worker === "undefined") return [];
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (!(navigator.hardwareConcurrency >= 6) || (memory !== undefined && memory <= 4)) return [];
  helpers ??= [createAutoEqService(), createAutoEqService()];
  return helpers.map(service => service.fit);
}

export function generateEqCandidates(raw: Point[], target: Point[], signal: AbortSignal, onProgress?: (count: number) => void, headphoneType?: HeadphoneMeasurement["type"], sampleRate: number = DEFAULT_EQ_SAMPLE_RATE, early?: EarlyFits) {
  return collectEqCandidates(fitAutoEqAsync, raw, target, signal, onProgress, headphoneType, true, parallelFits(), WEB_FIT_METHODS, sampleRate, FIT_BANDS, early);
}
