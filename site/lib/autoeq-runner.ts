import { at, createEngine } from './peqdb-engine';
import type { Point } from './curves';
import { fitJointEq } from './joint-fit';
import { headroomLimit, limitedTarget } from './headroom-mode';
import { isPeqdbStudioMethod } from './fitter-settings';
import { correction, describeFit, fitSmoothing, legacyBatch, validateRequest, type AutoEqRequest } from './autoeq-fit';
/** Installed companion apps download a fitter built from this file, so headroom mode is on only where it is asked for. */
export function createFitRunner(loadEngine: () => ReturnType<typeof createEngine>, { headroomMode = false } = {}) {
  let engine: ReturnType<typeof createEngine> | undefined;
  let unavailable = false;
  return async (request: AutoEqRequest) => {
    validateRequest(request);
    let results;
    if (request.method === "joint") {
      const limit = headroomMode ? headroomLimit(request.raw, request.targets) : null;
      const headroom = limit !== null;
      results = request.targets.map(target => {
        const goal = headroom ? limitedTarget(request.raw, target, limit) : target;
        return describeFit(request, target, fitJointEq(request.raw, goal, request.sampleRate, request.bands, headroom), "joint", undefined, headroom);
      });
      return { results, unavailable: false };
    }
    if (request.method === "standard" || request.method === "precise") {
      results = legacyBatch(request, "");
      return {results, unavailable};
    }
    try {
      if (unavailable) throw Error('Engine unavailable');
      engine ??= loadEngine().catch(error => { unavailable = true; throw error; });
      const loaded = await engine;
      results = request.targets.map(target => {
        if (isPeqdbStudioMethod(request.method)) {
          // PEQdB's published configuration: original curves, its own smoothing choice, 3,000 steps and a free overall level.
          const fit = loaded.fit(request.raw, target, fitSmoothing(request), request.bands, 3000, request.sampleRate, true);
          return describeFit(request, target, fit.filters, 'peqdb');
        }
        const desired = correction(request.raw, target, request.kind);
        const smoothing = fitSmoothing(request);
        // Smoothing acts on the measurement. Preserve the fixed reference computed from the original curves.
        const raw: Point[] = smoothing === 'none' ? [[20, 0], [20000, 0]] : request.raw;
        const alignedTarget: Point[] = smoothing === 'none' ? desired
          : desired.map(([hz, db]) => [hz, db + at(request.raw, hz)]);
        const fit = loaded.fit(raw, alignedTarget, smoothing, request.bands, 3000, request.sampleRate, false);
        return describeFit(request, target, fit.filters, 'peqdb');
      });
    } catch {
      // The whole pair uses the same engine even when one fit fails validation.
      results = legacyBatch(request, 'PEQdB could not run; the original fitter was used.');
    }
    return { results, unavailable };
  };
}
