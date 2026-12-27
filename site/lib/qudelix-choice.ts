import { useEffect, useMemo, useState } from "react";
import type { ChannelMatch } from "./channel-balance";
import { buildQuickQudelixExport, fitChannelMatch, type MatchFit, type MatchRequest } from "./platform-eq-export";

export type QudelixSettings = Parameters<typeof buildQuickQudelixExport>[0];
export type QudelixChoice = ReturnType<typeof buildQuickQudelixExport>;
/** `place` says which of the settings' fits was chosen, so the page keeps comparing its own objects. */
type QudelixReply = { choice: QudelixChoice; place: number };
export type ExportJob = { settings?: QudelixSettings; request?: MatchRequest };
export type WorkerReply = { started: true } | { fitted: MatchFit } | QudelixReply;

/** How long the worker's file may take to arrive and start. */
const START_LIMIT_MS = 20_000;

const startWorker = () => new Worker(new URL("./qudelix.worker.ts", import.meta.url), { type: "module" });

function ask(worker: Worker, job: ExportJob, signal?: AbortSignal) {
  return new Promise<Exclude<WorkerReply, { started: true }>>((resolve, reject) => {
    const stop = () => { clearTimeout(limit); worker.terminate(); };
    const fail = () => { stop(); reject(Error("The background worker stopped.")); };
    const limit = setTimeout(fail, START_LIMIT_MS);
    signal?.addEventListener("abort", stop, { once: true });
    worker.onerror = worker.onmessageerror = fail;
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      clearTimeout(limit);
      if (!("started" in data)) resolve(data);
    };
    worker.postMessage(job);
  });
}

async function choose(settings: QudelixSettings, signal: AbortSignal): Promise<QudelixChoice> {
  let reply;
  // Without a worker the page has to do it, as slow as that is.
  try {
    const worker = startWorker();
    reply = await ask(worker, { settings }, signal) as QudelixReply;
    worker.terminate();
  } catch { return buildQuickQudelixExport(settings); }
  const { choice, place } = reply, fit = [settings.preferred, ...settings.ranked][place];
  return { ...choice, fit, score: choice.score && { ...choice.score, fit } };
}

/**
 * The files for a Qudelix, or undefined until they are ready. Fitting a Channel Match beside the EQ takes a second or more,
 * so a worker does that. An answer to earlier settings is dropped. Keep `settings` the same object while nothing changes.
 */
export function useQudelixChoice(settings: QudelixSettings | undefined) {
  const [answer, setAnswer] = useState<{ settings: QudelixSettings; choice: QudelixChoice }>();
  const slow = settings?.match && settings.match.channelMatchMode !== "custom" ? settings : undefined;
  const quick = useMemo(() => settings && !slow ? buildQuickQudelixExport(settings) : undefined, [settings, slow]);
  useEffect(() => {
    if (!slow) return;
    const request = new AbortController(), show = (choice: QudelixChoice) => { if (!request.signal.aborted) setAnswer({ settings: slow, choice }); };
    choose(slow, request.signal).then(show, () => show({ issue: "Could not prepare the Qudelix files." }));
    return () => request.abort();
  }, [slow]);
  return quick ?? (slow && answer?.settings === slow ? answer.choice : undefined);
}

/** Finished matches. The results and the download beside them ask for the same one, in requests of their own. */
const fitted = new WeakMap<ChannelMatch, Map<string, MatchFit>>();
/** Everything the answer depends on. Only Recommended weighs the EQ beside it. */
const nameOf = ({ bands, rate, device = false, priority = "recommended", beside }: MatchRequest) =>
  JSON.stringify([bands, rate, device, priority, priority === "recommended" ? beside : undefined]);
const finishedFit = (request: MatchRequest) => fitted.get(request.match)?.get(nameOf(request));

/** The worker for one left/right pair stays, because it keeps the rankings. Without `worker` it failed, and the page does the work. */
let matcher: { match: ChannelMatch; worker?: Worker } | undefined;
let lastTurn: Promise<unknown> = Promise.resolve(), users = 0;
const stopMatcher = () => { matcher?.worker?.terminate(); matcher = undefined; };

/** One request at a time. One that is no longer wanted when its turn comes is left out. */
function fitMatch(request: MatchRequest, signal: AbortSignal) {
  const { match } = request;
  const turn = lastTurn.then(async () => {
    let fit = finishedFit(request);
    if (fit || signal.aborted) return fit;
    try {
      if (matcher?.match !== match) { stopMatcher(); matcher = { match }; matcher.worker = startWorker(); }
      if (matcher.worker) fit = (await ask(matcher.worker, { request }) as { fitted: MatchFit }).fitted;
    } catch { matcher = { match }; }
    if (!fit && signal.aborted) return;
    fit ??= fitChannelMatch(request);
    fitted.set(match, (fitted.get(match) ?? new Map<string, MatchFit>()).set(nameOf(request), fit));
    return fit;
  });
  lastTurn = turn;
  return turn;
}

/** The Channel Match for a download, or undefined until it is ready. Keep `request` the same object while nothing changes. */
export function useChannelMatchFit(request: MatchRequest | undefined) {
  const [answer, setAnswer] = useState<{ request: MatchRequest; fit: MatchFit }>();
  const quick = useMemo(() => {
    if (!request) return;
    if (request.match.channelMatchMode === "custom") return fitChannelMatch(request);
    return finishedFit(request);
  }, [request]);
  useEffect(() => {
    users++;
    return () => { users--; void lastTurn.then(() => { if (!users) stopMatcher(); }); };
  }, []);
  useEffect(() => {
    if (!request || quick) return;
    const stop = new AbortController();
    void fitMatch(request, stop.signal).then(fit => { if (fit && !stop.signal.aborted) setAnswer({ request, fit }); });
    return () => stop.abort();
  }, [request, quick]);
  return quick ?? (request && answer?.request === request ? answer.fit : undefined);
}
