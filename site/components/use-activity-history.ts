"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { activeCount, clearUnconfirmed, EMPTY_HISTORY, latestBySession, loadOlderPage, refreshActivity, serverClock, type ActiveSummary, type ActivityCursor, type ActivityHistory, type ActivityPage, type FetchActivityPage } from "@/lib/activity-history";

const REFRESH_MS = 30_000;
/** One page that does not arrive in time fails, so a stalled request cannot hold up the refreshes queued behind it. */
export const PAGE_TIMEOUT_MS = 20_000;
/** Elapsed time on this device, unaffected by changes to its wall clock. Values are comparable with Date.now(). */
const deviceClock = () => typeof performance !== "undefined" ? performance.timeOrigin + performance.now() : Date.now();

async function fetchPage(cursor: ActivityCursor, signal?: AbortSignal): Promise<ActivityPage> {
  const query = cursor ? `?beforeAt=${cursor.beforeAt}&beforeId=${encodeURIComponent(cursor.beforeId)}` : "";
  const response = await fetch(`/api/owner-research/activity${query}`, { cache: "no-store", signal });
  const result = await response.json() as ActivityPage & { error?: string };
  if (!response.ok) throw new Error(result.error || "Activity records could not be loaded.");
  return result;
}

/**
 * Loaded activity and the server's active count. Requests run one at a time, in the order they were asked for,
 * so a refresh and an older-page load never overlap and a late response can't replace newer state. A refresh
 * already waiting is not queued twice. Each page has PAGE_TIMEOUT_MS to arrive; unmounting cancels the one in
 * flight. Every second, rows the server has not returned within CONFIRM_MS are cleared, even while a request is
 * failing or still in flight (Codex R6 review). `now` is this device's clock (injectable for checks).
 */
export function useActivityHistory(load: FetchActivityPage = fetchPage, { now = deviceClock, pageTimeoutMs = PAGE_TIMEOUT_MS }: { now?: () => number; pageTimeoutMs?: number } = {}) {
  const [clock, setClock] = useState(now);
  const [history, setHistory] = useState<ActivityHistory>(EMPTY_HISTORY);
  const [summary, setSummary] = useState<ActiveSummary | null>(null);
  const [windowSeconds, setWindowSeconds] = useState(90);
  const [error, setError] = useState("");
  const [refreshFailed, setRefreshFailed] = useState(false);
  /** Whether the server has answered a refresh yet; until then an empty list says nothing about what is recorded. */
  const [answered, setAnswered] = useState(false);
  const [historyReset, setHistoryReset] = useState(false);
  const [historyCleared, setHistoryCleared] = useState(false);
  const [loading, setLoading] = useState(false);
  const historyRef = useRef(history);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const refreshWaiting = useRef(false);
  const mounted = useRef(true);
  const inFlight = useRef<AbortController | null>(null);

  const timedLoad = useCallback<FetchActivityPage>(cursor => new Promise<ActivityPage>((resolve, reject) => {
    const controller = new AbortController();
    inFlight.current = controller;
    let settled = false;
    const finish = (action: () => void) => { if (settled) return; settled = true; window.clearTimeout(timer); action(); };
    const timer = window.setTimeout(() => { finish(() => reject(new Error("Activity records took too long to load."))); controller.abort(); }, pageTimeoutMs);
    controller.signal.addEventListener("abort", () => finish(() => reject(new Error("Activity records could not be loaded."))));
    load(cursor, controller.signal).then(page => finish(() => resolve(page)), cause => finish(() => reject(cause)));
  }), [load, pageTimeoutMs]);

  const run = useCallback((task: () => Promise<void>) => {
    const next = queue.current.then(async () => {
      if (!mounted.current) return;
      setLoading(true); setError("");
      try { await task(); }
      catch (cause) { if (mounted.current) setError(cause instanceof Error ? cause.message : "Activity records could not be loaded."); }
      finally { inFlight.current = null; if (mounted.current) setLoading(false); }
    });
    queue.current = next;
    return next;
  }, []);
  const commit = useCallback((next: ActivityHistory) => { historyRef.current = next; setHistory(next); }, []);
  const current = useCallback(() => historyRef.current, []);
  /** The display tick: expiry does not wait for a request to succeed. */
  const expire = useCallback(() => {
    const result = clearUnconfirmed(historyRef.current, now());
    if (result.cleared) { commit(result.history); setHistoryCleared(true); }
  }, [commit, now]);

  const refresh = useCallback(() => {
    if (refreshWaiting.current) return queue.current;
    refreshWaiting.current = true;
    return run(async () => {
      refreshWaiting.current = false;
      try {
        const result = await refreshActivity(historyRef.current, timedLoad, now, current);
        if (!mounted.current) return;
        commit(result.history);
        // Aged from when the first page arrived, not from the end of the refresh.
        setSummary(result.page.active ? { ...result.page.active, receivedAt: result.receivedAt } : null);
        setWindowSeconds(result.page.activeWindowSeconds);
        setHistoryReset(result.reset);
        // Cleared rows stay off screen until older activity is loaded again; with nothing older, nothing is hidden. A
        // refresh slow enough to clear its own rows leaves no cursor, but the server still has them (Codex, update265).
        setHistoryCleared(cleared => result.cleared || (cleared && result.history.hasMore));
        setRefreshFailed(false);
        setAnswered(true);
        setClock(now());
      } catch (cause) { if (mounted.current) setRefreshFailed(true); throw cause; }
    });
  }, [commit, current, now, run, timedLoad]);
  const loadOlder = useCallback(() => run(async () => {
    const { history: next, accepted, cleared } = await loadOlderPage(historyRef.current, timedLoad, now, current);
    if (!mounted.current) return;
    commit(next);
    // The notices explain how to see cleared rows again, so they stay until an older page is actually added. A page
    // discarded because its cursor expired meanwhile changes nothing the notice says (Codex R7 review). Expiry found
    // when the page arrives, before the next display tick, is reported as the tick would and takes priority: the page
    // went with the rows above it, so it was not added (Codex R8 review).
    if (cleared) setHistoryCleared(true);
    else if (accepted) { setHistoryReset(false); setHistoryCleared(false); }
  }), [commit, current, now, run, timedLoad]);

  useEffect(() => { const timer = window.setInterval(() => { setClock(now()); expire(); }, 1000); return () => window.clearInterval(timer); }, [expire, now]);
  useEffect(() => {
    mounted.current = true;
    void refresh();
    const timer = window.setInterval(() => void refresh(), REFRESH_MS);
    return () => { mounted.current = false; window.clearInterval(timer); inFlight.current?.abort(); };
  }, [refresh]);

  const latest = useMemo(() => latestBySession(history.events), [history.events]);
  return {
    events: history.events, hasMore: history.hasMore, latest, windowSeconds, clock, error, loading, loadOlder, refresh,
    serverNow: serverClock(summary, clock),
    liveCount: activeCount(summary, windowSeconds, clock), countLimited: summary?.limited ?? false, countAsOf: summary?.asOf ?? null,
    refreshFailed, answered, historyReset, historyCleared,
  };
}
