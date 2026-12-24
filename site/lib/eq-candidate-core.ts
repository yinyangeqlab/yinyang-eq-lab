import type { Point } from "./curves";
import type { HeadphoneMeasurement } from "./measurement";
import type { FinalizedVariant } from "./preference-finalize";
import { exportFitRms } from "./preference-finalize";
import { FIT_BANDS, FIT_METHODS, JOINT_FITTER, isJointMethod, type FitBands, type FitterMethod } from "./fitter-settings";
export async function collectEqCandidates(fitAutoEqAsync: typeof import("./autoeq-client").fitAutoEqAsync, raw: Point[], target: Point[], signal: AbortSignal, onProgress: (count: number) => void = () => {}, headphoneType?: HeadphoneMeasurement["type"], tuning = false, helper?: typeof fitAutoEqAsync, methods: readonly FitterMethod[] = FIT_METHODS, sampleRate = 48000, bandLimits: readonly FitBands[] = FIT_BANDS) {
  const candidates: FinalizedVariant[] = [];
  const settings = methods.flatMap(method => bandLimits.map(bands => ({ method, bands })));
  const otherJointFits = bandLimits.filter(bands => bands !== JOINT_FITTER.bands).map(bands => ({ ...JOINT_FITTER, bands }));
  const requested = tuning ? [JOINT_FITTER, ...otherJointFits, ...settings] : settings;
  // Keep the original order for ties and exports, independent of completion time.
  // The 30-band job dominates on most curves, so let it start immediately.
  const lanes = helper ? [fitAutoEqAsync, helper] : [fitAutoEqAsync];
  let completed = 0;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal.aborted) cancel();
  else signal.addEventListener("abort", cancel, { once: true });
  try {
    await Promise.all(lanes.map(async (run, lane) => {
      for (const [index, { method, bands }] of requested.entries()) {
        // Louder starts from the same search, so it runs where that search was made.
        const worker = helper && isJointMethod(method) && bands === 30 ? 1 : 0;
        if (lane !== worker) continue;
        if (controller.signal.aborted) throw new DOMException("EQ calculation cancelled.", "AbortError");
        try {
          const request = { raw, targets: [target], kind: "export" as const, method, bands,
            headphoneType: method === "peqdb-smoothed" || method === "peqdb-standard" ? headphoneType : undefined, sampleRate };
          const [fit] = await run(request, controller.signal).catch(error => {
            // Worker quotas should only cost speed, never the 30-band option.
            if (!lane || controller.signal.aborted) throw error;
            return fitAutoEqAsync(request, controller.signal);
          });
          if (controller.signal.aborted) throw new DOMException("EQ calculation cancelled.", "AbortError");
          candidates[index] = { ...fit, bands, method, priority: "close", rms: exportFitRms(raw, target, fit.filters, sampleRate) };
        } catch (error) {
          // Keep established export choices if Joint Fit isn't supported.
          if (!isJointMethod(method) || controller.signal.aborted) throw error;
        }
        onProgress(++completed);
      }
    }));
    return candidates.filter(Boolean);
  } finally {
    signal.removeEventListener("abort", cancel);
    cancel();
  }
}
