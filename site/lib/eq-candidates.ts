import { createAutoEqService, fitAutoEqAsync } from "./autoeq-client";
import { collectEqCandidates } from "./eq-candidate-core";
import { DEFAULT_EQ_SAMPLE_RATE, WEB_FIT_METHODS } from "./fitter-settings";
import type { Point } from "./curves";
import type { HeadphoneMeasurement } from "./measurement";

// Only the shared worker loads WASM. A second worker runs the longest Joint
// Fit in parallel and releases its resources after the usual idle timeout.
let helper: ReturnType<typeof createAutoEqService> | undefined;
function parallelFit() {
  if (typeof navigator === "undefined" || typeof Worker === "undefined") return;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (!(navigator.hardwareConcurrency >= 6) || (memory !== undefined && memory <= 4)) return;
  return (helper ??= createAutoEqService()).fit;
}

export function generateEqCandidates(raw: Point[], target: Point[], signal: AbortSignal, onProgress?: (count: number) => void, headphoneType?: HeadphoneMeasurement["type"], sampleRate: number = DEFAULT_EQ_SAMPLE_RATE) {
  return collectEqCandidates(fitAutoEqAsync, raw, target, signal, onProgress, headphoneType, true, parallelFit(), WEB_FIT_METHODS, sampleRate);
}
