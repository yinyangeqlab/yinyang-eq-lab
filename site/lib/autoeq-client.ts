import { LOUDER_METHOD, WEB_FIT_CANDIDATE_COUNT, isJointMethod, jointFitterVersion, louderFitterVersion } from './fitter-settings';
import { legacyBatch, validateRequest, type AutoEqFit, type AutoEqRequest } from './autoeq-fit';
type Reply = { id: number; results?: AutoEqFit[]; error?: string; unavailable?: boolean };
type Pending = { resolve: (fits: AutoEqFit[]) => void; reject: (error: Error) => void; request: AutoEqRequest; cleanup: () => void };
const abortError = () => new DOMException('EQ request cancelled.', 'AbortError');
/** All-Band Fit and Louder have no older fitter to fall back on, so they get a new worker until this many have failed in a row. */
const MAX_JOINT_FAILURES = 2;

export function createAutoEqService(makeWorker = () => new Worker(new URL('./autoeq.worker.ts', import.meta.url), { type: 'module' }), timeoutMs = 20000, idleMs = 30000) {
  let worker: Worker | null = null, id = 0, timer: ReturnType<typeof setTimeout> | undefined;
  let peqdbUnavailable = false, jointFailures = 0;
  const pending = new Map<number, Pending>();
  const cache = new Map<string, AutoEqFit[]>();
  let cacheChars = 0;
  const key = (request: AutoEqRequest) => JSON.stringify(request);
  const remember = (request: AutoEqRequest, results: AutoEqFit[]) => {
    const encoded = key(request); if (encoded.length > 500000) return;
    if (cache.has(encoded)) { cache.delete(encoded); cacheChars -= encoded.length; }
    while (cache.size && (cache.size >= WEB_FIT_CANDIDATE_COUNT || cacheChars + encoded.length > 500000)) { const oldest = cache.keys().next().value!; cacheChars -= oldest.length; cache.delete(oldest); }
    cache.set(encoded, structuredClone(results)); cacheChars += encoded.length;
  };
  const versions = ({ method, bands }: AutoEqRequest) => (["full", "headroom"] as const).map(mode => method === LOUDER_METHOD ? louderFitterVersion(mode) : jointFitterVersion(bands, mode));
  const validResults = (results: AutoEqFit[] | undefined, request: AutoEqRequest) => Array.isArray(results) && results.length === request.targets.length && results.every(f =>
    f && (!request.method || f.method === request.method && f.bands === request.bands) && (isJointMethod(request.method) ? f.engine === 'joint' && versions(request).includes(f.engineVersion) && f.engineVersion === results[0].engineVersion : ['peqdb', 'legacy'].includes(f.engine)) && f.engine === results[0].engine && typeof f.engineVersion === 'string' && f.engineVersion.length <= 160 && f.sampleRate === request.sampleRate &&
    [f.preamp, f.rms, f.peakBoost].every(Number.isFinite) && f.preamp <= 0 && f.rms >= 0 && Array.isArray(f.filters) && (isJointMethod(request.method) ? f.filters.length === request.bands : f.filters.length >= 1 && f.filters.length <= request.bands) && f.filters.every(filter =>
      ['PK', 'LSC', 'HSC'].includes(filter.type ?? 'PK') && [filter.hz, filter.gain, filter.q].every(Number.isFinite) && filter.hz >= 20 && filter.hz < request.sampleRate / 2 && Math.abs(filter.gain) <= 24 && filter.q >= .1 && filter.q <= 20));
  function stop() {
    if (worker) { worker.onmessage = null; worker.onerror = null; worker.onmessageerror = null; worker.terminate(); }
    worker = null; clearTimeout(timer);
  }
  /** The worker makes one fit after another, so it has one timer: for its next answer while requests wait, then for closing it. */
  function watch() { clearTimeout(timer); timer = pending.size ? setTimeout(failWorker, timeoutMs) : setTimeout(stop, idleMs); }
  function fitWithoutWorker(request: AutoEqRequest) {
    if (isJointMethod(request.method)) throw Error('The EQ engine stopped. Reload the page to try again.');
    const fits = legacyBatch(request, 'The background EQ engine was unavailable; the original fitter was used.');
    remember(request, fits); return fits;
  }
  function failWorker() {
    peqdbUnavailable = true;
    stop();
    if ([...pending.values()].some(p => isJointMethod(p.request.method))) jointFailures++;
    for (const [id, p] of pending) {
      if (isJointMethod(p.request.method) && jointFailures < MAX_JOINT_FAILURES) continue;
      pending.delete(id); p.cleanup();
      try { p.resolve(fitWithoutWorker(p.request)); }
      catch (error) { p.reject(error instanceof Error ? error : Error('EQ fitting failed.')); }
    }
    if (!pending.size) return;
    watch();
    try { for (const [id, { request }] of pending) connect().postMessage({ id, request }); } catch { failWorker(); }
  }
  function connect() {
    if (worker) return worker;
    const connected = makeWorker();
    worker = connected;
    connected.onmessage = (event: MessageEvent<Reply>) => {
      if (worker !== connected) return;
      const p = pending.get(event.data.id);
      // Every answer shows that the worker is still going, also one to a cancelled request.
      pending.delete(event.data.id); watch();
      if (!p) return;
      if (event.data.unavailable === true) peqdbUnavailable = true;
      p.cleanup();
      if (event.data.error || !validResults(event.data.results, p.request)) {
        try { const fits = legacyBatch(p.request, 'The background EQ result was invalid; the original fitter was used.'); remember(p.request, fits); p.resolve(fits); }
        catch { p.reject(Error('Could not prepare headphone EQ.')); }
      } else { jointFailures = 0; remember(p.request, event.data.results!); p.resolve(event.data.results!); }
    };
    connected.onerror = connected.onmessageerror = () => { if (worker === connected) failWorker(); };
    return connected;
  }
  return {
    async fit(request: AutoEqRequest, signal?: AbortSignal): Promise<AutoEqFit[]> {
      validateRequest(request);
      if (signal?.aborted) throw abortError();
      // Match the worker's cloned inputs throughout fallback and cache insertion.
      request = structuredClone(request);
      const cached = cache.get(key(request)); if (cached) return structuredClone(cached);
      if (isJointMethod(request.method) ? jointFailures >= MAX_JOINT_FAILURES : peqdbUnavailable) return fitWithoutWorker(request);
      return new Promise((resolve, reject) => {
        const next = ++id;
        const onAbort = () => { const p = pending.get(next); if (!p) return; pending.delete(next); p.cleanup(); p.reject(abortError()); if (!pending.size) stop(); };
        const cleanup = () => signal?.removeEventListener('abort', onAbort);
        pending.set(next, { request, resolve, reject, cleanup });
        signal?.addEventListener('abort', onAbort, { once: true });
        if (pending.size === 1) watch();
        try { connect().postMessage({ id: next, request }); } catch { failWorker(); }
      });
    },
    dispose() { stop(); for (const p of pending.values()) { p.cleanup(); p.reject(abortError()); } pending.clear(); cache.clear(); cacheChars = 0; },
  };
}
let shared: ReturnType<typeof createAutoEqService> | undefined;
export function fitAutoEqAsync(request: AutoEqRequest, signal?: AbortSignal) { shared ??= createAutoEqService(); return shared.fit(request, signal); }
