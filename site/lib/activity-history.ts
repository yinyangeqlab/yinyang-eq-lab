/**
 * Owner activity panel: loaded history and the active-session count (Codex R4 review, low finding).
 *
 * The count comes from the server's active-window summary, so it never depends on how much history is loaded.
 * Loaded history is kept contiguous from the newest event: a refresh fetches pages until they reach REREAD_MS
 * below the newest event already loaded. If that takes more than MAX_CATCH_UP_PAGES extra pages, the disconnected
 * older part is dropped (and the panel says so) rather than shown with a gap. Older pages continue from the oldest
 * loaded event.
 *
 * Codex R5 review: rows below the refreshed range are not re-read, so an opt-out or erasure could leave them on
 * screen indefinitely. Each loaded row remembers when the server last returned it (when the page holding it
 * arrived); rows not returned again within CONFIRM_MS are cleared from the bottom (keeping the history contiguous)
 * and can be loaded again from the server. Times compared with event times use the server's clock (the summary's
 * asOf plus elapsed time on this device).
 *
 * Codex R6 review: the lifetime holds whether or not requests succeed. The panel applies clearUnconfirmed on a
 * one-second tick as well as after each response, and a refresh or older-page load that finishes after rows expired
 * merges with the history as it is then (`current`), never with the snapshot it started from, so it cannot bring
 * back a row the server has not returned again.
 */
export type ActivityEvent = { retained_indefinitely?: number; id: string; subject_id: string; session_id: string; event_type: string; route: string; shootout_tab: string | null; test_mode: string | null; test_active: number; created_at: number; listener_label: string };
export type ActivityCursor = { beforeAt: number; beforeId: string } | null;
/** Server summary of sessions whose latest event is inside the active window and says a test is active. */
export type ActiveSummary = { latestAt: number[]; limited: boolean; asOf: number; receivedAt?: number };
export type ActivityPage = { events: ActivityEvent[]; hasMore: boolean; next: ActivityCursor; retentionDays: number; activeWindowSeconds: number; active?: ActiveSummary };
/** `seenAt`: device clock reading when the server last returned each loaded row (elapsed time only, never an event time). */
export type ActivityHistory = { events: ActivityEvent[]; older: ActivityCursor; hasMore: boolean; seenAt: ReadonlyMap<string, number> };
export type FetchActivityPage = (cursor: ActivityCursor, signal?: AbortSignal) => Promise<ActivityPage>;

/** Extra pages a refresh may read to reach already-loaded history (each holds up to 200 events). */
export const MAX_CATCH_UP_PAGES = 4;
/** Extra pages a refresh may read inside the re-read margin, once it has reached loaded history. Never a reset. */
export const MAX_REREAD_PAGES = 2;
/**
 * A refresh re-reads loaded history this far below its newest event. Events are stored with the server time of
 * their request, so one committed late, or with the same millisecond and a smaller id, can sort inside the loaded
 * range; re-reading the margin picks it up. An event stored more than this behind, or deeper than MAX_REREAD_PAGES
 * pages into loaded history, would stay unloaded until the panel is reloaded; the active count is unaffected
 * because the server computes it.
 */
export const REREAD_MS = 90_000;
/**
 * A loaded row the server has not returned again for this long is cleared, with everything below it. Refreshes
 * re-read the newest rows every 30 seconds, so this affects only older pages while refreshes succeed: an entry
 * removed by an opt-out or a deletion leaves the screen within CONFIRM_MS of when the server last returned it, plus
 * at most one display tick (one second), whether refreshes succeed, fail, time out or are still reading pages.
 */
export const CONFIRM_MS = 120_000;
export const EMPTY_HISTORY: ActivityHistory = { events: [], older: null, hasMore: false, seenAt: new Map() };

/** Server order: created_at, then id compared as text (SQLite BINARY, which is code-unit order). */
export function compareEvents(a: Pick<ActivityEvent, "created_at" | "id">, b: Pick<ActivityEvent, "created_at" | "id">) {
  return a.created_at - b.created_at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
/** Newest first, one row per id. */
function ordered(rows: Iterable<ActivityEvent>) {
  const byId = new Map<string, ActivityEvent>();
  for (const row of rows) byId.set(row.id, row);
  return [...byId.values()].sort((a, b) => compareEvents(b, a));
}
/** Retention keeps protected (retained_indefinitely) rows, as the server does. `serverNow` is the server's time. */
function withinRetention(rows: ActivityEvent[], retentionDays: number, serverNow: number) {
  return rows.filter(row => row.retained_indefinitely === 1 || row.created_at >= serverNow - retentionDays * 86_400_000);
}
function makeHistory(events: ActivityEvent[], older: ActivityCursor, hasMore: boolean, seenAt: ReadonlyMap<string, number>): ActivityHistory {
  return { events, older, hasMore, seenAt: new Map(events.map(row => [row.id, seenAt.get(row.id) ?? -Infinity])) };
}
function seen(previous: ReadonlyMap<string, number>, rows: ActivityEvent[], at: number) {
  const next = new Map(previous);
  for (const row of rows) next.set(row.id, at);
  return next;
}
/**
 * Clear rows the server has not returned within CONFIRM_MS, from the first such row down, so what stays is
 * contiguous from the newest event and older pages continue right below it.
 */
export function clearUnconfirmed(h: ActivityHistory, now: number): { history: ActivityHistory; cleared: boolean } {
  const cut = h.events.findIndex(row => (h.seenAt.get(row.id) ?? -Infinity) < now - CONFIRM_MS);
  if (cut < 0) return { history: h, cleared: false };
  const kept = h.events.slice(0, cut), last = kept.at(-1);
  return { history: makeHistory(kept, last ? { beforeAt: last.created_at, beforeId: last.id } : null, last ? true : false, h.seenAt), cleared: true };
}

export type RefreshResult = { history: ActivityHistory; page: ActivityPage; requests: number; reset: boolean; cleared: boolean; receivedAt: number };
/**
 * Fetch the newest page and reconcile it with loaded history. Reads further pages only until the fetched events
 * reach REREAD_MS below the newest loaded event, and at most MAX_CATCH_UP_PAGES of them. `clock` is this device's
 * clock: `receivedAt` is when the first page (and its summary) arrived, the anchor for aging the summary.
 * `previous` decides how far to read; `current` is the loaded history when the pages have arrived (it can be
 * shorter if rows expired meanwhile) and is what the fetched rows are merged with.
 */
export async function refreshActivity(previous: ActivityHistory, fetchPage: FetchActivityPage, clock: () => number, current: () => ActivityHistory = () => previous): Promise<RefreshResult> {
  const first = await fetchPage(null);
  const receivedAt = clock();
  const serverNow = first.active?.asOf ?? receivedAt;
  const retained = (h: ActivityHistory) => withinRetention(h.events, first.retentionDays, serverNow);
  const kept = retained(previous);
  const collected = [...first.events];
  let confirmedAt = seen(new Map(), first.events, receivedAt);
  let last = first, requests = 1, catchUp = 0, reread = 0;
  const done = (events: ActivityEvent[], older: ActivityCursor, hasMore: boolean, reset = false) => {
    const seenAt = new Map(current().seenAt);
    for (const [id, at] of confirmedAt) seenAt.set(id, at);
    const confirmed = clearUnconfirmed(makeHistory(ordered(events), older, hasMore, seenAt), clock());
    return { history: confirmed.history, page: first, requests, reset, cleared: confirmed.cleared, receivedAt };
  };
  // Nothing loaded yet: the newest page starts the history.
  if (!kept.length) return done(collected, first.next, first.hasMore);
  const newest = kept[0];
  // Contiguous: keep loaded rows older than the fetched range, taken from the history as it is now, so rows that
  // expired while the pages were loading stay cleared. Loaded rows inside the fetched range that the server no
  // longer returns (for example after an opt-out) are dropped, never kept as stale state; older ones are cleared
  // once unconfirmed for CONFIRM_MS. With no loaded rows left below the fetched range, the fetched pages are the
  // history and older pages continue below the last of them.
  const merge = (reached: ActivityEvent) => {
    const now = current(), below = retained(now).filter(row => compareEvents(row, reached) < 0);
    return below.length ? done([...collected, ...below], now.older, now.hasMore) : done(collected, last.next, last.hasMore);
  };
  for (;;) {
    // The server returned everything in retention: that is the whole history.
    if (!last.hasMore) return done(collected, null, false);
    const reached = collected.at(-1);
    if (reached && compareEvents(reached, newest) <= 0) {
      // Loaded history reached: re-read the margin below it, within its own page limit, then merge.
      if (reached.created_at < newest.created_at - REREAD_MS || reread >= MAX_REREAD_PAGES) return merge(reached);
      reread++;
    } else {
      // Too many new events to reach loaded history: drop the disconnected part instead of leaving a gap.
      if (catchUp >= MAX_CATCH_UP_PAGES) return done(collected, last.next, true, true);
      catchUp++;
    }
    last = await fetchPage(last.next);
    requests++;
    collected.push(...last.events);
    confirmedAt = seen(confirmedAt, last.events, clock());
  }
}

/**
 * Continue from the oldest loaded event. `clock` is this device's clock, read when the page arrives. If loaded rows
 * expired while the page was loading, the page no longer joins the history below its last row, so it is not added:
 * the history as it is now is returned with `accepted` false (rows and cursor unchanged apart from expiry), and
 * loading older again continues from it. Rows above the cursor can also have expired with no display tick since,
 * so the cursor still matches; expiry at `clock` then removes the page with them. `accepted` is true only when the
 * page is still in the returned history, and `cleared` says whether expiry removed rows (Codex R8 review).
 */
export async function loadOlderPage(previous: ActivityHistory, fetchPage: FetchActivityPage, clock: () => number, current: () => ActivityHistory = () => previous): Promise<{ history: ActivityHistory; accepted: boolean; cleared: boolean }> {
  if (!previous.older) return { history: current(), accepted: false, cleared: false };
  const page = await fetchPage(previous.older);
  const at = clock(), now = current();
  if (now.older?.beforeAt !== previous.older.beforeAt || now.older?.beforeId !== previous.older.beforeId) return { ...clearUnconfirmed(now, at), accepted: false };
  // The page's own rows were just returned, so any cut lies above them and takes the page with it.
  const result = clearUnconfirmed(makeHistory(ordered([...now.events, ...page.events]), page.next, page.hasMore, seen(now.seenAt, page.events, at)), at);
  return { ...result, accepted: !result.cleared };
}
/** loadOlderPage's history only. */
export async function loadOlderActivity(previous: ActivityHistory, fetchPage: FetchActivityPage, clock: () => number, current: () => ActivityHistory = () => previous) {
  return (await loadOlderPage(previous, fetchPage, clock, current)).history;
}

/**
 * The server's time now: the summary's own time plus what has elapsed on this device since its first page
 * arrived, so a device clock that differs from the server's shifts neither the count nor the row status.
 */
export function serverClock(summary: ActiveSummary | null, clock: number) {
  return summary?.receivedAt === undefined ? clock : summary.asOf + (clock - summary.receivedAt);
}
/** Sessions still inside the window at `clock`, from the last summary. */
export function activeCount(summary: ActiveSummary | null, windowSeconds: number, clock: number) {
  if (!summary) return null;
  const serverNow = serverClock(summary, clock);
  return summary.latestAt.filter(at => serverNow - at <= windowSeconds * 1000).length;
}
/** Row status from the newest loaded event of its session, aged on the server's clock. */
export function rowStatus(row: ActivityEvent, latest: ReadonlyMap<string, ActivityEvent>, serverNow: number, windowSeconds: number) {
  if (latest.get(JSON.stringify([row.subject_id, row.session_id]))?.id !== row.id) return "Event";
  return row.test_active === 1 && serverNow - row.created_at <= windowSeconds * 1000 ? "Active in test" : "Last seen";
}

/**
 * The newest loaded event of each session, for row status. History is contiguous from the newest event, but an
 * event stored late and deeper than the re-read limit can be missing, so this is the latest *loaded* event.
 */
export function latestBySession(events: ActivityEvent[]) {
  const latest = new Map<string, ActivityEvent>();
  for (const row of events) {
    const key = JSON.stringify([row.subject_id, row.session_id]);
    if (!latest.has(key)) latest.set(key, row);
  }
  return latest;
}

/** The panel's count sentence. A failed refresh or a capped summary is said, never shown as a verified count. */
export function activeCountText(state: { liveCount: number | null; countLimited: boolean; countAsOf: number | null; refreshFailed: boolean; windowSeconds: number }, time = (at: number) => new Date(at).toLocaleTimeString()) {
  const { liveCount, countLimited, countAsOf, refreshFailed, windowSeconds } = state;
  if (liveCount === null) return refreshFailed ? "The active count is unavailable: activity could not be loaded." : "Loading the active count…";
  const shown = countLimited ? `At least ${liveCount}` : String(liveCount);
  const stale = refreshFailed && countAsOf !== null ? ` The last refresh failed, so this count is from ${time(countAsOf)} and may be out of date.` : "";
  return `${shown} session${liveCount===1&&!countLimited?"":"s"} currently reporting a Blind or Open comparison on screen and ready: the session’s latest event, sent in the last ${windowSeconds} seconds, said so. Counted by the server across all opted-in activity, not only the events loaded below${countLimited ? `, and capped at ${liveCount}` : ""}.${stale}`;
}
