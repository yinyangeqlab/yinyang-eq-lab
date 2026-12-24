// Codex R4 review (2026-12-12), low finding: a refresh could skip the event that ends a test, so the activity
// panel counted 201 sessions when 200 were active. Codex R5 review (2026-12-13): rows deleted below the re-read
// range stayed on screen, the summary aged from the end of a slow refresh, row status used the device clock, a
// stalled page blocked later refreshes, and the tab-return heartbeat was best-effort (sections 9 to 12). Codex R6
// review: expired rows stayed visible while refreshes failed, and the periodic heartbeat could send during the
// tab-return wait (sections 12 to 15). Codex R7 review: the notice after a discarded older page (section 15) and a
// mixed-confirmation refresh (section 16). Codex R8 review: an older page accepted and pruned in the same call
// (section 17). Codex R9 review: the reset notice after the reset history expired (section 18). Codex review of
// update265: a refresh slow enough to clear its own rows (section 19). Owner request after update267: the table's
// text before anything has loaded (section 20).
// Behavioral checks with the real owner route on in-memory SQLite with every migration, the real reconciliation
// module, the real hook and the real PrivacyEvents component mounted in React. Synthetic data only.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import ts from 'typescript';

const sql = new DatabaseSync(':memory:');
for (const f of readdirSync('site/drizzle').filter(f => f.endsWith('.sql')).sort()) sql.exec(readFileSync('site/drizzle/' + f, 'utf8'));
class Statement { constructor(query, args = []) { this.query = query; this.args = args; } bind(...args) { return new Statement(this.query, args); } async first() { return sql.prepare(this.query).get(...this.args) || null; } async all() { return { results: sql.prepare(this.query).all(...this.args) }; } async run() { return sql.prepare(this.query).run(...this.args); } }
const env = { DB: { prepare: q => new Statement(q) }, OWNER_ANALYTICS_TOKEN: crypto.randomUUID() + crypto.randomUUID() };
const require = createRequire(import.meta.url);
const React = require('react'), { createRoot } = require('react-dom/client');
function load(file, deps = {}, extra = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { exports, require: n => { assert.ok(n in deps, n); return deps[n]; }, Date, Request, Response, Headers, URL, crypto, TextEncoder, Uint8Array, Promise, JSON, Map, Set, Error, AbortController, ...extra });
  return exports;
}
const ownerAccess = load('site/lib/owner-access.ts', { 'cloudflare:workers': { env } });
const monitoring = load('site/lib/activity-monitoring.ts');
const route = load('site/app/api/owner-research/activity/route.ts', { 'cloudflare:workers': { env }, '@/lib/owner-access': ownerAccess, '@/lib/activity-monitoring': monitoring });
const history = load('site/lib/activity-history.ts');
const plain = v => JSON.parse(JSON.stringify(v));

// --- Synthetic opted-in events ------------------------------------------------------------------------------
const subject = 'invite:history-fixture';
sql.prepare('INSERT INTO privacy_accounts(subject_id,submissions_enabled,agreement_version,activity_monitoring_enabled,activity_monitoring_version) VALUES(?,1,?,1,?)').run(subject, '2026-10-18-v7', monitoring.ACTIVITY_MONITORING_NOTICE_VERSION);
const insert = sql.prepare("INSERT INTO activity_events VALUES(?,?,?,?,'/listen',NULL,?,?,?)");
const event = (session, at, type = 'heartbeat', active = 1) => { const id = crypto.randomUUID(); insert.run(id, subject, session, type, active ? 'blind' : null, active, at); return id; };
const startSessions = (n, at, step = 0) => Array.from({ length: n }, (_, i) => { const s = crypto.randomUUID(); event(s, at + i * step, 'test_started'); return s; });
const clear = () => sql.exec('DELETE FROM activity_events');
let requests = 0;
const fetchPage = async cursor => {
  requests++;
  const query = cursor ? `?beforeAt=${cursor.beforeAt}&beforeId=${encodeURIComponent(cursor.beforeId)}` : '';
  const response = await route.GET(new Request('https://fixture.test/api/owner-research/activity' + query, { headers: { Authorization: 'Bearer ' + env.OWNER_ANALYTICS_TOKEN } }));
  const body = await response.json();
  if (!response.ok) throw new Error(body.error);
  return body;
};
const ids = h => Array.from(h.events, e => e.id);
const allIds = () => sql.prepare('SELECT id FROM activity_events ORDER BY created_at DESC,id DESC').all().map(r => r.id);
const sessionStatus = (h, session, clock, windowSeconds = 90) => { const row = history.latestBySession(h.events).get(JSON.stringify([subject, session])); return row.test_active === 1 && clock - row.created_at <= windowSeconds * 1000 ? 'Active in test' : 'Last seen'; };

/** The R4 panel's merge and count (site/components/activity-monitoring-panel.tsx at R4), kept to show the before value. */
function r4Panel() {
  let events = [], cursor = null, loaded = false, hasMore = false;
  const apply = (result, older) => {
    const merged = new Map(); for (const row of [...events, ...result.events]) merged.set(row.id, row);
    events = [...merged.values()].sort((a, b) => b.created_at - a.created_at || b.id.localeCompare(a.id));
    if (older || !loaded) { loaded = true; cursor = result.next; hasMore = result.hasMore; }
  };
  return {
    refresh: async () => apply(await fetchPage(null), false),
    older: async () => apply(await fetchPage(cursor), true),
    count: clock => { const latest = new Map(); for (const row of events) { const k = JSON.stringify([row.subject_id, row.session_id]); if (!latest.has(k)) latest.set(k, row); } return [...latest.values()].filter(r => r.test_active === 1 && clock - r.created_at <= 90000).length; },
    get hasMore() { return hasMore; },
  };
}
const measured = {};

// 1. Initial 201 active sessions with a 200-row page; loading the older page reconciles the history.
{
  clear(); const now = Date.now();
  startSessions(201, now - 60_000, 10);
  const first = await history.refreshActivity(history.EMPTY_HISTORY, fetchPage, () => now);
  assert.equal(first.history.events.length, 200);
  assert.equal(first.history.hasMore, true);
  assert.equal(history.activeCount(first.page.active, 90, now), 201, 'The server count does not depend on the loaded page');
  assert.equal(first.page.active.limited, false);
  const older = await history.loadOlderActivity(first.history, fetchPage, () => now);
  assert.deepEqual(ids(older), allIds(), 'The older page completes the history in server order');
  assert.equal(older.hasMore, false);
  const r4 = r4Panel(); await r4.refresh();
  measured.initial201 = { r4CountBeforeOlder: r4.count(now), serverCount: history.activeCount(first.page.active, 90, now) };
  assert.equal(r4.count(now), 200, 'R4 showed 200 until the older page was loaded');
}

// 2. One active session, then its end and 200 newer active sessions before the next poll (Codex's case).
{
  clear(); const now = Date.now();
  const [first] = startSessions(1, now - 45_000);
  const r4 = r4Panel(); await r4.refresh();
  const initial = await history.refreshActivity(history.EMPTY_HISTORY, fetchPage, () => now);
  assert.deepEqual([initial.history.events.length, initial.history.hasMore, history.activeCount(initial.page.active, 90, now)], [1, false, 1]);
  event(first, now - 40_000, 'test_ended', 0);
  startSessions(200, now - 30_000, 10);
  await r4.refresh();
  requests = 0;
  const next = await history.refreshActivity(initial.history, fetchPage, () => now);
  measured.endingEvent = { r4Count: r4.count(now), r4HasMore: r4.hasMore, count: history.activeCount(next.page.active, 90, now), requests, loaded: next.history.events.length, status: sessionStatus(next.history, first, now) };
  assert.equal(r4.count(now), 201, 'R4 reproduction: the skipped end event left the first session active');
  assert.equal(r4.hasMore, false, 'R4 reproduction: with no warning');
  assert.equal(history.activeCount(next.page.active, 90, now), 200, 'Only 200 sessions remain active');
  assert.equal(requests, 2, 'The refresh read through to the loaded history');
  assert.deepEqual(ids(next.history), allIds(), 'No gap: the end event is loaded');
  assert.equal(sessionStatus(next.history, first, now), 'Last seen', 'The ended session is not shown as active');
}

// 3. Several pages of new events between polls, above an older history that is still partly unloaded.
{
  clear(); const now = Date.now();
  startSessions(250, now - 3_600_000, 1000);
  let h = (await history.refreshActivity(history.EMPTY_HISTORY, fetchPage, () => now)).history;
  assert.deepEqual([h.events.length, h.hasMore], [200, true]);
  const olderCursor = h.older;
  startSessions(450, now - 60_000, 100);
  requests = 0;
  const r = await history.refreshActivity(h, fetchPage, () => now);
  h = r.history;
  measured.multiplePages = { requests, loaded: h.events.length, reset: r.reset };
  assert.equal(requests, 3, 'Three pages reach the loaded history');
  assert.equal(r.reset, false);
  assert.deepEqual(h.older, olderCursor, 'The older-history cursor is kept');
  assert.equal(h.events.length, 650, '450 new and the 200 already loaded, each once');
  h = await history.loadOlderActivity(h, fetchPage, () => now);
  assert.deepEqual(ids(h), allIds(), 'Older pagination continues independently and the history is complete');
}

// 4. More new events than a refresh may read: the disconnected older part is dropped, never left with a gap.
{
  clear(); const now = Date.now();
  startSessions(10, now - 3_600_000, 1000);
  let h = (await history.refreshActivity(history.EMPTY_HISTORY, fetchPage, () => now)).history;
  startSessions(1100, now - 45_000, 50);
  requests = 0;
  const r = await history.refreshActivity(h, fetchPage, () => now);
  h = r.history;
  measured.overLimit = { requests, loaded: h.events.length, reset: r.reset, hasMore: h.hasMore };
  assert.deepEqual([requests, r.reset, h.events.length, h.hasMore], [1 + history.MAX_CATCH_UP_PAGES, true, 1000, true]);
  assert.deepEqual(ids(h), allIds().slice(0, 1000), 'The newest 1000 events, contiguous');
  while (h.hasMore) h = await history.loadOlderActivity(h, fetchPage, () => now);
  assert.deepEqual(ids(h), allIds(), 'Loading older activity restores the rest without a gap');
}

// 4b. Many recent events already loaded and one new event: the re-read margin has its own limit and never resets.
{
  clear(); const now = Date.now();
  startSessions(200, now - 3_600_000, 1000);
  startSessions(1100, now - 55_000, 50);
  let h = (await history.refreshActivity(history.EMPTY_HISTORY, fetchPage, () => now)).history;
  while (h.hasMore) h = await history.loadOlderActivity(h, fetchPage, () => now);
  assert.equal(h.events.length, 1300);
  event(crypto.randomUUID(), now - 1_000);
  requests = 0;
  const r = await history.refreshActivity(h, fetchPage, () => now);
  measured.rereadLimit = { requests, reset: r.reset, loaded: r.history.events.length };
  assert.deepEqual([r.reset, requests, r.history.events.length], [false, 1 + history.MAX_REREAD_PAGES, 1301], 'Review finding: this reset and dropped 300 loaded events');
  assert.deepEqual(ids(r.history), allIds(), 'Loaded history kept, new event added, no gap');
}

// 5. Duplicate timestamps: the cursor's id order loses and repeats nothing, and merging overlapping pages keeps one row.
{
  clear(); const now = Date.now(), at = now - 30_000;
  for (let i = 0; i < 450; i++) event(crypto.randomUUID(), at);
  let h = (await history.refreshActivity(history.EMPTY_HISTORY, fetchPage, () => now)).history;
  while (h.hasMore) h = await history.loadOlderActivity(h, fetchPage, () => now);
  assert.deepEqual(ids(h), allIds(), '450 events with one timestamp, each once, in server order');
  const again = await history.refreshActivity(h, fetchPage, () => now);
  assert.deepEqual(ids(again.history), allIds(), 'A refresh over the same rows adds no duplicates');
  // New rows with the same timestamp sort anywhere by id. Within the re-read limit they are all reconciled; rows
  // inserted deeper than MAX_REREAD_PAGES pages into loaded history wait for a reload (the count is unaffected).
  for (let i = 0; i < 100; i++) event(crypto.randomUUID(), at);
  const later = await history.refreshActivity(again.history, fetchPage, () => now);
  assert.deepEqual(ids(later.history), allIds(), 'New rows with the same timestamp, sorting anywhere by id, are all reconciled');
  assert.equal(history.compareEvents({ created_at: 1, id: 'B' }, { created_at: 1, id: 'a' }) < 0, true, 'Ids compare as SQLite text (code units), not by locale');
  // An event stored late, a few seconds behind the newest loaded event, is picked up by the re-read margin.
  clear(); startSessions(300, now - 600_000, 1000);
  let h2 = (await history.refreshActivity(history.EMPTY_HISTORY, fetchPage, () => now)).history;
  const newest = h2.events[0].created_at;
  const late = event(crypto.randomUUID(), newest - 5_000);
  h2 = (await history.refreshActivity(h2, fetchPage, () => now)).history;
  assert.ok(Array.from(h2.events, e => e.id).includes(late), 'A late event inside the loaded range is loaded');
  assert.deepEqual(ids(h2), allIds().slice(0, h2.events.length), 'and the history stays contiguous');
}

// 6. Aging out of the active window, the latest event per session on the server, and the summary limit.
{
  clear(); const now = Date.now();
  const s = startSessions(3, now - 45_000);
  event(s[1], now - 100_000, 'heartbeat', 1);
  event(s[2], now - 20_000, 'test_ended', 0);
  const old = crypto.randomUUID(); event(old, now - 95_000, 'test_started');
  const tie = crypto.randomUUID(), tieAt = now - 10_000, a = event(tie, tieAt, 'test_started'), b = event(tie, tieAt, 'test_ended', 0);
  const page = await fetchPage(null);
  const tieActive = a > b; // the larger id is the session's latest event when timestamps tie
  assert.equal(history.activeCount(page.active, 90, now), 2 + (tieActive ? 1 : 0), 'Latest event per session inside the window: ended and stale sessions are excluded');
  assert.equal(history.activeCount(page.active, 90, now + 50_000), tieActive ? 1 : 0, 'Sessions age out between refreshes');
  // A device clock 3 minutes ahead of the server: elapsed time since the summary arrived is used, not the device time.
  const skewed = { ...plain(page.active), receivedAt: page.active.asOf + 180_000 };
  assert.equal(history.activeCount(skewed, 90, skewed.receivedAt + 1_000), 2 + (tieActive ? 1 : 0), 'A fast device clock does not empty the count');
  assert.equal(history.activeCount(skewed, 90, skewed.receivedAt + 50_000), tieActive ? 1 : 0, 'and sessions still age out by elapsed time');
  assert.equal((await fetchPage(page.next ?? { beforeAt: now, beforeId: crypto.randomUUID() })).active, undefined, 'Older-page requests do not compute the summary');
  assert.ok(!JSON.stringify(page.active).includes(subject) && !JSON.stringify(page.active).includes(s[0]), 'The summary carries timestamps only');
  clear(); startSessions(1001, now - 50_000, 10);
  const big = (await fetchPage(null)).active;
  assert.deepEqual([big.latestAt.length, big.limited], [1000, true], 'The summary is bounded');
  measured.limit = history.activeCountText({ liveCount: history.activeCount(big, 90, now), countLimited: true, countAsOf: now, refreshFailed: false, windowSeconds: 90 });
  assert.match(measured.limit, /^At least 1000 sessions currently reporting/);
  assert.match(measured.limit, /capped at 1000/);
}

// 7. The hook mounted in React: one request at a time, a refresh during an older load, and a failed refresh.
{
  const saved = { window: globalThis.window, document: globalThis.document, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  const timers = [], doc = { activeElement: null, addEventListener() {}, removeEventListener() {} };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.document = doc;
  globalThis.window = { HTMLIFrameElement: class {}, document: doc, addEventListener() {}, removeEventListener() {}, setInterval: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearInterval: id => { if (timers[id - 1]) timers[id - 1].f = () => {}; }, setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: id => clearTimeout(id) };
  const hook = load('site/components/use-activity-history.ts', { react: React, '@/lib/activity-history': history }, { window: globalThis.window, fetch: () => { throw Error('real fetch not used'); } });
  const pending = []; let inFlight = 0, maxInFlight = 0, fail = false;
  const gated = cursor => new Promise((resolve, reject) => { inFlight++; maxInFlight = Math.max(maxInFlight, inFlight); pending.push({ cursor, run: async () => { inFlight--; try { if (fail) throw new Error('Activity monitoring records could not be loaded.'); resolve(await fetchPage(cursor)); } catch (e) { reject(e); } } }); });
  const flush = async () => { while (pending.length) await React.act(async () => { await pending.shift().run(); }); };
  let state;
  const Probe = () => { state = hook.useActivityHistory(gated); return null; };
  const container = { nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', firstChild: null, lastChild: null, childNodes: [], ownerDocument: { nodeType: 9, addEventListener() {}, removeEventListener() {} }, addEventListener() {}, removeEventListener() {} };
  clear(); const now = Date.now();
  startSessions(1, now - 45_000);
  startSessions(250, now - 3_600_000, 1000);
  const root = createRoot(container);
  await React.act(async () => root.render(React.createElement(Probe)));
  assert.equal(state.liveCount, null, 'No count before the first response');
  assert.match(history.activeCountText({ ...state, windowSeconds: 90 }), /Loading the active count/);
  await flush();
  assert.deepEqual([state.events.length, state.hasMore, state.liveCount], [200, true, 1]);
  const poll = timers.find(t => t.ms === 30_000).f;
  // A refresh asked for while an older page is loading waits for it; a second refresh is not queued twice.
  await React.act(async () => { void state.loadOlder(); poll(); poll(); });
  assert.equal(pending.length, 1, 'Only the older-page request is in flight');
  startSessions(20, now - 20_000);
  await flush();
  assert.equal(maxInFlight, 1, 'Requests never overlap, so responses cannot arrive out of order');
  assert.deepEqual(Array.from(state.events, e => e.id), allIds(), 'Older load, then refresh: complete and contiguous');
  assert.equal(state.liveCount, 21);
  // A failed refresh keeps the last summary and says so; the count is not presented as current.
  fail = true;
  await React.act(async () => { poll(); });
  await flush();
  assert.equal(state.refreshFailed, true);
  const text = history.activeCountText({ liveCount: state.liveCount, countLimited: state.countLimited, countAsOf: state.countAsOf, refreshFailed: state.refreshFailed, windowSeconds: state.windowSeconds }, () => 'the last refresh time');
  measured.failedRefresh = text;
  assert.match(text, /The last refresh failed, so this count is from the last refresh time and may be out of date\.$/);
  assert.equal(state.error, 'Activity monitoring records could not be loaded.');
  fail = false;
  await React.act(async () => { poll(); });
  await flush();
  assert.deepEqual([state.refreshFailed, state.error], [false, ''], 'The next successful refresh clears the warning');
  await React.act(async () => root.unmount());
  // A first load that fails: no count at all.
  fail = true; pending.length = 0;
  const root2 = createRoot(container);
  await React.act(async () => root2.render(React.createElement(Probe)));
  await flush();
  assert.deepEqual([state.liveCount, state.refreshFailed], [null, true]);
  assert.equal(history.activeCountText({ ...state, windowSeconds: 90 }), 'The active count is unavailable: activity could not be loaded.');
  await React.act(async () => root2.unmount());
  globalThis.window = saved.window; globalThis.document = saved.document; globalThis.IS_REACT_ACT_ENVIRONMENT = saved.act;
}

// 8. The panel uses the hook and the server count, and keeps the honest explanation.
{
  const panel = readFileSync('site/components/activity-monitoring-panel.tsx', 'utf8');
  assert.match(panel, /useActivityHistory\(\)/);
  assert.match(panel, /activeCountText\(/);
  assert.match(panel, /This does not prove someone is listening\./);
  assert.ok(!/fetch\(/.test(panel), 'The panel itself sends no requests');
  assert.match(panel, /rowStatus\(row, latest, serverNow, windowSeconds\)/, 'Codex R5: row status uses the server-adjusted clock');
  assert.match(panel, /This refresh read the newest \{MAX_CATCH_UP_PAGES \* 200 \+ 200\} events without reaching the activity already loaded/, 'Codex R5: the reset notice describes the scan limit');
  assert.ok(!/More than \{MAX_CATCH_UP_PAGES/.test(panel), 'and no longer claims more events arrived');
  assert.match(panel, /Status uses the newest event loaded below for each session/, 'Codex R5: row status is described as loaded evidence');
  assert.match(panel, /Loaded activity the server hasn’t returned again for \{CONFIRM_MS \/ 60_000\} minutes is cleared, even while refreshes fail/, 'Codex R6: the expiry is described by when rows were last returned');
  assert.match(panel, /events\.length \? "Load older activity to see the entries still on the server again\." : "Activity loads again after the next successful refresh\."/, 'and says how to see them again, including when everything expired (Codex R7: only entries still on the server come back)');
  assert.match(history.activeCountText({ liveCount: 2, countLimited: false, countAsOf: 0, refreshFailed: false, windowSeconds: 90 }), /^2 sessions currently reporting a Blind or Open comparison on screen and ready: the session’s latest event, sent in the last 90 seconds, said so\. Counted by the server across all opted-in activity, not only the events loaded below\.$/);
}

// Shared by sections 9 to 12: accounts, events from any account, and a React mount with a minimal browser stub.
const account = (id, protectedProfile = false) => {
  sql.prepare('INSERT INTO privacy_accounts(subject_id,submissions_enabled,agreement_version,activity_monitoring_enabled,activity_monitoring_version) VALUES(?,1,?,1,?)').run(id, '2026-10-18-v7', monitoring.ACTIVITY_MONITORING_NOTICE_VERSION);
  if (protectedProfile) sql.prepare('INSERT INTO owner_public_profiles(slug,subject_id,invite_id,policy_at,created_at) VALUES(?,?,?,?,?)').run('yinyangeq', id, id.slice(7), 1, 1);
  return id;
};
const eventAs = (who, at, active = 1) => { const id = crypto.randomUUID(); sql.prepare("INSERT INTO activity_events VALUES(?,?,?,?,'/listen',NULL,?,?,?)").run(id, who, crypto.randomUUID(), active ? 'test_started' : 'heartbeat', active ? 'blind' : null, active, at); return id; };
const container = () => ({ nodeType: 1, nodeName: 'DIV', tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', firstChild: null, lastChild: null, childNodes: [], ownerDocument: { nodeType: 9, addEventListener() {}, removeEventListener() {} }, addEventListener() {}, removeEventListener() {} });
async function mountHook(load, options) {
  const saved = { window: globalThis.window, document: globalThis.document, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  const intervals = [], doc = { activeElement: null, addEventListener() {}, removeEventListener() {} };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.document = doc;
  globalThis.window = { HTMLIFrameElement: class {}, document: doc, addEventListener() {}, removeEventListener() {}, setInterval: (f, ms) => { intervals.push({ f, ms }); return intervals.length; }, clearInterval: id => { if (intervals[id - 1]) intervals[id - 1].f = () => {}; }, setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: id => clearTimeout(id) };
  const hook = load_('site/components/use-activity-history.ts', { react: React, '@/lib/activity-history': history }, { window: globalThis.window, fetch: () => { throw Error('real fetch not used'); } });
  const box = {};
  const Probe = () => { box.state = hook.useActivityHistory(load, options); return null; };
  const root = createRoot(container());
  await React.act(async () => root.render(React.createElement(Probe)));
  return { box, hook, poll: () => intervals.find(t => t.ms === 30_000).f(), tick: () => intervals.find(t => t.ms === 1000).f(), unmount: async () => { await React.act(async () => root.unmount()); globalThis.window = saved.window; globalThis.document = saved.document; globalThis.IS_REACT_ACT_ENVIRONMENT = saved.act; } };
}
const load_ = load;
const settle = ms => React.act(async () => { await new Promise(resolve => setTimeout(resolve, ms)); });

// 9. Codex R5 medium finding: rows removed on the server below the re-read range left the screen only on reload.
//    Now each loaded row must be returned again within CONFIRM_MS or it is cleared, with everything below it.
{
  const OPT_OUT = 'DELETE FROM activity_events WHERE subject_id=? AND subject_id NOT IN(SELECT subject_id FROM owner_public_profiles)';
  const ERASE = 'DELETE FROM activity_events WHERE subject_id=?';
  assert.ok(readFileSync('site/app/api/my-data/route.ts', 'utf8').includes(`"${OPT_OUT}"`), 'The opt-out statement is the one the My Data route runs');
  assert.ok(readFileSync('site/lib/privacy-erasure.ts', 'utf8').includes(`"${ERASE}"`), 'The erasure statement is the one account erasure runs');
  const optedOut = account('invite:history-opted-out'), erased = account('invite:history-erased'), kept = account('invite:history-protected', true);
  clear(); const now = Date.now();
  // Codex's case: 2000 recent events; the three rows sit 5 s below the newest, inside the time margin but deeper
  // than the 600 rows a re-read may read.
  for (let i = 0; i < 1300; i++) event(crypto.randomUUID(), now - 60_000 + i * 40);
  const newestAt = now - 60_000 + 1299 * 40;
  const victims = { optedOut: eventAs(optedOut, newestAt - 5_000), erased: eventAs(erased, newestAt - 5_001), protected: eventAs(kept, newestAt - 5_002) };
  for (let i = 0; i < 700; i++) event(crypto.randomUUID(), newestAt - 4_000 + i);
  const t0 = 5_000_000;
  let h = (await history.refreshActivity(history.EMPTY_HISTORY, fetchPage, () => t0)).history;
  while (h.hasMore) h = await history.loadOlderActivity(h, fetchPage, () => t0);
  const shown = (hist, id) => hist.events.some(e => e.id === id);
  assert.ok(Object.values(victims).every(id => shown(h, id)), 'All three rows loaded');
  sql.prepare(OPT_OUT).run(optedOut); sql.prepare(OPT_OUT).run(kept); sql.prepare(ERASE).run(erased);
  const soon = await history.refreshActivity(h, fetchPage, () => t0 + 30_000);
  assert.equal(soon.cleared, false, 'Inside CONFIRM_MS the older pages stay');
  const later = await history.refreshActivity(soon.history, fetchPage, () => t0 + history.CONFIRM_MS + 30_000);
  measured.deletedBelowReread = { withinConfirm: { optedOut: shown(soon.history, victims.optedOut), erased: shown(soon.history, victims.erased) }, afterConfirm: { optedOut: shown(later.history, victims.optedOut), erased: shown(later.history, victims.erased), protected: shown(later.history, victims.protected) }, cleared: later.cleared, loaded: later.history.events.length, hasMore: later.history.hasMore };
  assert.equal(later.cleared, true);
  assert.ok(!shown(later.history, victims.optedOut) && !shown(later.history, victims.erased), 'Codex R5: the opted-out and erased rows are no longer shown');
  assert.equal(later.history.hasMore, true, 'and the panel offers older activity again');
  const last = later.history.events.at(-1);
  assert.deepEqual(plain(later.history.older), { beforeAt: last.created_at, beforeId: last.id }, 'Older pages continue right below what is kept');
  assert.deepEqual(ids(later.history), allIds().slice(0, later.history.events.length), 'What is kept is the newest contiguous part');
  h = later.history;
  while (h.hasMore) h = await history.loadOlderActivity(h, fetchPage, () => t0 + history.CONFIRM_MS + 31_000);
  assert.deepEqual(ids(h), allIds(), 'Loading older again gives the server history: no gap, no deleted row');
  assert.ok(shown(h, victims.protected) && !shown(h, victims.optedOut) && !shown(h, victims.erased), 'The protected profile row survives the opt-out, as on the server; erasure removes rows');
  // A deleted row far outside the time margin: the same bound.
  clear();
  const old = eventAs(optedOut, now - 3_600_000);
  for (let i = 0; i < 400; i++) event(crypto.randomUUID(), now - 3_000_000 + i * 1000);
  h = (await history.refreshActivity(history.EMPTY_HISTORY, fetchPage, () => t0)).history;
  while (h.hasMore) h = await history.loadOlderActivity(h, fetchPage, () => t0);
  sql.prepare(OPT_OUT).run(optedOut);
  let shownAt = [];
  for (let i = 1; i <= 6; i++) { h = (await history.refreshActivity(h, fetchPage, () => t0 + i * 30_000)).history; shownAt.push(shown(h, old)); }
  measured.deletedOutsideMargin = shownAt;
  assert.deepEqual(shownAt, [true, true, true, true, false, false], 'Gone at the first refresh more than CONFIRM_MS after it was last returned (R5 kept it until reload)');
  // History within the refreshed range is confirmed on every refresh and never cleared.
  clear(); for (let i = 0; i < 150; i++) event(crypto.randomUUID(), now - 3_000_000 + i * 1000);
  h = (await history.refreshActivity(history.EMPTY_HISTORY, fetchPage, () => t0)).history;
  for (let i = 1; i <= 10; i++) { const r = await history.refreshActivity(h, fetchPage, () => t0 + i * 30_000); assert.equal(r.cleared, false); h = r.history; }
  assert.equal(h.events.length, 150, 'A history the refresh re-reads stays whole');
  // Protected rows older than retention stay, judged on the server's clock.
  clear(); const ancient = eventAs(kept, now - 40 * 86_400_000, 0); event(crypto.randomUUID(), now - 1_000);
  h = (await history.refreshActivity(history.EMPTY_HISTORY, fetchPage, () => t0)).history;
  assert.ok(shown(h, ancient), 'Protected history older than 30 days is still shown');
  h = (await history.refreshActivity(h, fetchPage, () => t0 + 30_000)).history;
  assert.ok(shown(h, ancient), 'and kept by a refresh');
  // The pure clearing rule: the first unconfirmed row and everything below it.
  const rows = [5, 4, 3, 2, 1].map(n => ({ id: 'r' + n, created_at: n, subject_id: 's', session_id: 'x', test_active: 0 }));
  const c = history.clearUnconfirmed({ events: rows, older: null, hasMore: false, seenAt: new Map([['r5', 1000], ['r4', 1000], ['r3', 0], ['r2', 1000], ['r1', 1000]]) }, 1000 + history.CONFIRM_MS - 1);
  assert.deepEqual([Array.from(c.history.events, r => r.id), plain(c.history.older), c.history.hasMore, c.cleared], [['r5', 'r4'], { beforeAt: 4, beforeId: 'r4' }, true, true], 'A recently loaded page below an unconfirmed one is cleared too, so nothing has a gap');
}

// 10. Codex R5 low finding: the summary ages from when its first page arrived, and row status uses the same
//     server-adjusted clock. Mounted hook, injected device clock.
{
  clear(); const now = Date.now();
  for (let i = 0; i < 10; i++) event(crypto.randomUUID(), now - 3_600_000 + i * 1000);
  let device = 9_000_000, pages = 0;
  const slow = async cursor => { pages++; if (cursor) device += 10_000; return fetchPage(cursor); };
  const m = await mountHook(slow, { now: () => device });
  await settle(5);
  const session = crypto.randomUUID(); const sessionRow = (() => { const id = crypto.randomUUID(); insert.run(id, subject, session, 'test_started', 'blind', 1, now - 80_000); return id; })();
  for (let i = 0; i < 600; i++) event(crypto.randomUUID(), now - 79_000 + i * 10, 'heartbeat', 0);
  pages = 0; const start = device;
  await React.act(async () => { await m.box.state.refresh(); });
  const r5Count = history.activeCount({ ...m.box.state, latestAt: [now - 80_000], asOf: now, receivedAt: device }, 90, device); // R5 anchored at the end
  measured.delayedReconciliation = { pages, secondsSpent: (device - start) / 1000, count: m.box.state.liveCount, r5Count };
  assert.deepEqual([pages, device - start], [4, 30_000], 'Three catch-up pages, 30 seconds on the device clock');
  assert.equal(r5Count, 1, 'R5 reproduction: anchored at the end of the refresh, the 80-second-old session still counted');
  assert.equal(m.box.state.liveCount, 0, 'Codex R5: aged from the first page, it has left the 90-second window');
  assert.equal(history.rowStatus(m.box.state.events.find(e => e.id === sessionRow), m.box.state.latest, m.box.state.serverNow, 90), 'Last seen', 'and its row agrees');
  await m.unmount();
  // A device clock three minutes ahead of the server.
  clear(); const s2 = crypto.randomUUID(); const row2 = crypto.randomUUID(); insert.run(row2, subject, s2, 'test_started', 'blind', 1, Date.now() - 45_000);
  const ahead = Date.now() + 180_000;
  const m2 = await mountHook(fetchPage, { now: () => ahead });
  await settle(5);
  const row = m2.box.state.events.find(e => e.id === row2);
  const r5Status = row.test_active === 1 && m2.box.state.clock - row.created_at <= 90_000 ? 'Active in test' : 'Last seen';
  measured.skewedRowStatus = { count: m2.box.state.liveCount, status: history.rowStatus(row, m2.box.state.latest, m2.box.state.serverNow, 90), r5Status };
  assert.equal(r5Status, 'Last seen', 'R5 reproduction: the device clock showed Last seen');
  assert.deepEqual([m2.box.state.liveCount, measured.skewedRowStatus.status], [1, 'Active in test'], 'Codex R5: the count and the row agree');
  await m2.unmount();
}

// 11. Codex R5 low finding: a page that never arrives times out, so later refreshes run; unmounting cancels it.
{
  clear(); event(crypto.randomUUID(), Date.now() - 10_000);
  const signals = []; let stall = true;
  const stalling = (cursor, signal) => { signals.push(signal); return stall ? new Promise(() => {}) : fetchPage(cursor); };
  const m = await mountHook(stalling, { pageTimeoutMs: 40 });
  await settle(80);
  measured.stalledPage = { error: m.box.state.error, refreshFailed: m.box.state.refreshFailed, aborted: signals[0].aborted };
  assert.deepEqual([m.box.state.error, m.box.state.refreshFailed, signals[0].aborted], ['Activity records took too long to load.', true, true], 'The stalled page failed and was cancelled');
  stall = false;
  await React.act(async () => { m.poll(); }); await settle(20);
  assert.deepEqual([m.box.state.refreshFailed, m.box.state.events.length, m.box.state.liveCount], [false, 1, 1], 'The next refresh runs and succeeds');
  stall = true;
  await React.act(async () => { m.poll(); }); await settle(5);
  await m.unmount();
  assert.equal(signals.at(-1).aborted, true, 'Unmounting cancels the request in flight');
}

// 12. Codex R5 low finding: the heartbeat sent when a tab becomes visible waits for the Listen screen to report its
//     resumed state, falls back when the state did not change, and is cancelled by hiding or leaving the page.
//     The real PrivacyEvents component and use-running-test hook, mounted together in React.
{
  const contract = load('site/lib/activity-contract.ts');
  const saved = { window: globalThis.window, document: globalThis.document, CustomEvent: globalThis.CustomEvent, act: globalThis.IS_REACT_ACT_ENVIRONMENT };
  const listeners = new Map(), docListeners = new Set(), timeouts = [], intervals = [], sent = [];
  let path = '/listen';
  const doc = { activeElement: null, visibilityState: 'visible', addEventListener: (t, f) => t === 'visibilitychange' && docListeners.add(f), removeEventListener: (t, f) => docListeners.delete(f) };
  const win = {
    HTMLIFrameElement: class {}, document: doc,
    addEventListener: (t, f) => { if (!listeners.has(t)) listeners.set(t, new Set()); listeners.get(t).add(f); },
    removeEventListener: (t, f) => listeners.get(t)?.delete(f),
    dispatchEvent: e => { for (const f of listeners.get(e.type) || []) f(e); return true; },
    setInterval: (f, ms) => { intervals.push({ f, ms, live: true }); return intervals.length; }, clearInterval: id => { if (intervals[id - 1]) intervals[id - 1].live = false; },
    setTimeout: (f, ms) => { timeouts.push({ f, ms, live: true }); return timeouts.length; }, clearTimeout: id => { if (timeouts[id - 1]) timeouts[id - 1].live = false; },
    location: { replace() {}, reload() {} },
  };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.document = doc; globalThis.window = win;
  globalThis.CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
  const store = new Map([['yinyang-activity-monitoring', 'true']]);
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const extra = { window: win, document: doc, CustomEvent: globalThis.CustomEvent, localStorage: storage, sessionStorage: storage, fetch: (_url, init) => { sent.push(JSON.parse(init.body)); return Promise.resolve(); } };
  const events = load('site/components/privacy-events.tsx', { react: React, 'next/navigation': { usePathname: () => path }, '@/lib/browser-navigation': { navigateFresh() {} }, '@/lib/tab-memory': { forgetTab() {} }, '@/lib/activity-contract': contract }, extra);
  const running = load('site/components/use-running-test.ts', { react: React, '@/lib/activity-contract': contract }, extra);
  const base = { ready: true, allowed: true, previewOfOtherMode: false, open: false, sessionExpired: false, sessionFinished: false, sharedAdmin: false, setupSheetOpen: false, afterPairSheetOpen: false, dataChoicesSheetOpen: false, soundCheckShown: false };
  const Screen = ({ state }) => { running.useRunningTestReport(contract.listenComparisonScreen(state), 'blind'); return null; };
  const App = ({ screen }) => React.createElement(React.Fragment, null, React.createElement(events.default), screen ? React.createElement(Screen, { state: { ...base, ...screen } }) : null);
  const root = createRoot(container());
  const show = (screen, at = path) => { path = at; return React.act(async () => root.render(React.createElement(App, { screen }))); };
  const visibility = v => React.act(async () => { doc.visibilityState = v; for (const f of [...docListeners]) f(); });
  const periodic = () => { for (const t of intervals) if (t.live && t.ms === 30_000) t.f(); };
  const runTimers = (upTo = Infinity) => { for (const t of timeouts) if (t.live && t.ms <= upTo) { t.live = false; t.f(); } };
  const beats = () => sent.filter(b => b.eventType === 'heartbeat').map(b => `${b.route} ${b.testActive}`);
  const step = async (label, action, expected) => { sent.length = 0; await action(); assert.deepEqual(beats(), expected, label); };
  contract.clearRunningTest();
  await show({});
  await visibility('hidden');
  await step('Listen, running, tab shown again: one heartbeat with the resumed test', () => visibility('visible'), ['/listen true']);
  await step('and the fallback was cancelled, so no second one', async () => runTimers(), []);
  // The screen publishing its state later than the next task (Codex: best-effort at R5).
  await show(null); const unregister = contract.registerComparisonReporter(); contract.reportComparison('running', 'blind'); contract.reportComparison('paused', 'blind');
  await visibility('hidden');
  await step('Screen not reported yet: nothing at the next task (R5 sent the paused state here)', async () => { await visibility('visible'); runTimers(0); }, []);
  await step('The screen reports the resumed test: the heartbeat carries it', async () => { contract.reportComparison('running', 'blind'); }, ['/listen true']);
  await step('No duplicate from the fallback', async () => runTimers(), []);
  await step('The ordinary periodic heartbeat sends the running test', async () => periodic(), ['/listen true']);
  // Codex R6 review: the 30-second heartbeat fired during the wait and sent the paused state first.
  contract.reportComparison('paused', 'blind'); await visibility('hidden');
  await step('Hidden: the periodic heartbeat sends nothing', async () => periodic(), []);
  sent.length = 0;
  await visibility('visible'); periodic();
  measured.periodicDuringResume = beats();
  assert.deepEqual(measured.periodicDuringResume, [], 'Codex R6: shown again and waiting for the Listen report, the periodic heartbeat sends nothing (R6 sent "/listen false")');
  await step('The report then sends exactly one active heartbeat', async () => { contract.reportComparison('running', 'blind'); runTimers(); }, ['/listen true']);
  await step('and the periodic heartbeat resumes as usual', async () => periodic(), ['/listen true']);
  // Phase unchanged on becoming visible (a sheet still covers it): the screen reports nothing, so the fallback sends.
  contract.reportComparison('paused', 'blind'); await visibility('hidden');
  await step('Phase unchanged: nothing at once', () => visibility('visible'), []);
  await step('then the fallback heartbeat, with no test', async () => runTimers(1000), ['/listen false']);
  await step('and the periodic heartbeat is not held back after the fallback', async () => periodic(), ['/listen false']);
  // Hidden again before the screen reports: cancelled.
  await visibility('hidden');
  await step('Shown, then hidden before the report: no heartbeat', async () => { await visibility('visible'); await visibility('hidden'); contract.reportComparison('running', 'blind'); runTimers(); }, []);
  contract.reportComparison('paused', 'blind');
  // Leaving the page before the scheduled send: nothing is sent for the old page.
  await step('Shown, then navigated to Privacy before the report: nothing for /listen', async () => { await visibility('visible'); await show(null, '/privacy'); contract.reportComparison('running', 'blind'); runTimers(); }, []);
  unregister(); contract.clearRunningTest();
  await visibility('hidden');
  await step('A page with no Listen comparison sends its heartbeat at once', () => visibility('visible'), ['/privacy false']);
  assert.equal(contract.comparisonReporters(), 0, 'Reporters unregister');
  await React.act(async () => root.unmount());
  globalThis.window = saved.window; globalThis.document = saved.document; globalThis.CustomEvent = saved.CustomEvent; globalThis.IS_REACT_ACT_ENVIRONMENT = saved.act;
}

// Shared by sections 13 to 15 (Codex R6 review, medium finding): three rows more than 800 events deep, below what a refresh
// re-reads (600 rows), removed on the server by the exact opt-out and erasure statements.
const OPT_OUT_SQL = 'DELETE FROM activity_events WHERE subject_id=? AND subject_id NOT IN(SELECT subject_id FROM owner_public_profiles)';
const ERASE_SQL = 'DELETE FROM activity_events WHERE subject_id=?';
const r7OptedOut = account('invite:r7-opted-out'), r7Erased = account('invite:r7-erased'), r7Protected = 'invite:history-protected';
function deepRows() {
  clear(); const now = Date.now();
  for (let i = 0; i < 1300; i++) event(crypto.randomUUID(), now - 60_000 + i * 40);
  const newestAt = now - 60_000 + 1299 * 40;
  const rows = { optedOut: eventAs(r7OptedOut, newestAt - 5_000), erased: eventAs(r7Erased, newestAt - 5_001), protected: eventAs(r7Protected, newestAt - 5_002) };
  for (let i = 0; i < 700; i++) event(crypto.randomUUID(), newestAt - 4_000 + i);
  assert.ok(allIds().indexOf(rows.optedOut) > 600, 'The rows sit below the 600 a refresh re-reads');
  return rows;
}
const removeRows = () => { sql.prepare(OPT_OUT_SQL).run(r7OptedOut); sql.prepare(OPT_OUT_SQL).run(r7Protected); sql.prepare(ERASE_SQL).run(r7Erased); };
const showing = (state, id) => state.events.some(e => e.id === id);
/** A refresh, awaited to the end (a failed one resolves too: the hook records the failure). */
const refreshed = m => React.act(async () => { await m.box.state.refresh(); });
const loadAll = async m => { while (m.box.state.hasMore) await React.act(async () => { await m.box.state.loadOlder(); }); };
const cursorOf = state => { const last = state.events.at(-1); return last ? { beforeAt: last.created_at, beforeId: last.id } : null; };

// 13. Codex R6 review: an opted-out and an erased row below the re-read range, then refreshes that keep failing.
//     The display tick clears them CONFIRM_MS after the server last returned them, with no successful request.
{
  const rows = deepRows();
  let device = 20_000_000, fail = false;
  const failing = cursor => fail ? Promise.reject(new Error('Activity monitoring records could not be loaded.')) : fetchPage(cursor);
  const m = await mountHook(failing, { now: () => device });
  await refreshed(m); await loadAll(m);
  assert.ok(Object.values(rows).every(id => showing(m.box.state, id)), 'All three rows loaded');
  removeRows(); fail = true;
  const visible = [];
  for (let i = 1; i <= 10; i++) {
    device += 30_000;
    await refreshed(m);
    await React.act(async () => { m.tick(); });
    visible.push(showing(m.box.state, rows.optedOut) || showing(m.box.state, rows.erased));
  }
  measured.failedRefreshExpiry = { visibleEvery30s: visible, refreshFailed: m.box.state.refreshFailed, loaded: m.box.state.events.length, hasMore: m.box.state.hasMore, cleared: m.box.state.historyCleared };
  assert.equal(m.box.state.refreshFailed, true, 'Every refresh failed');
  assert.deepEqual(visible, [true, true, true, true, false, false, false, false, false, false], 'Codex R6: gone at the first tick more than CONFIRM_MS after they were last returned (R6 still showed them after 300 s)');
  assert.deepEqual([m.box.state.events.length, m.box.state.hasMore, m.box.state.historyCleared], [0, false, true], 'Nothing was confirmed for CONFIRM_MS, so the whole cached list expired and the panel says so');
  // Exactly at the lifetime a row stays; one millisecond past it, it goes.
  fail = false; await refreshed(m);
  const confirmedAt = device;
  device = confirmedAt + history.CONFIRM_MS; await React.act(async () => { m.tick(); });
  assert.equal(m.box.state.events.length, 200, 'At CONFIRM_MS the newest page is still shown');
  device += 1; await React.act(async () => { m.tick(); });
  assert.equal(m.box.state.events.length, 0, 'and one millisecond later it is cleared');
  // Recovery: a successful refresh starts again from the newest page, and older pages come from the server.
  await refreshed(m);
  assert.deepEqual([m.box.state.refreshFailed, m.box.state.events.length, m.box.state.historyCleared], [false, 200, true], 'The notice stays while cleared rows can be loaded again');
  await loadAll(m);
  assert.equal(m.box.state.historyCleared, false, 'and goes once older activity is loaded');
  assert.deepEqual(Array.from(m.box.state.events, e => e.id), allIds(), 'Reloaded history equals the server history');
  assert.ok(showing(m.box.state, rows.protected) && !showing(m.box.state, rows.optedOut) && !showing(m.box.state, rows.erased), 'The protected row survives the opt-out; the opted-out and erased rows do not return');
  await m.unmount();
}

// 14. Codex R6 review: a refresh still in flight when cached rows expire. Expiry happens while the request is pending,
//     and the refresh, finishing later, merges with the history as it is then, not the snapshot it started from.
// 15. Then loading older activity from the cursor that is left returns the rows the server still has, including the
//     protected one, and an older-page load that finishes after its rows expired adds nothing out of place.
{
  const rows = deepRows();
  let device = 30_000_000, gated = false;
  const gate = [];
  const loader = cursor => gated ? new Promise((resolve, reject) => gate.push(() => fetchPage(cursor).then(resolve, reject))) : fetchPage(cursor);
  const release = () => React.act(async () => { await gate.shift()(); await new Promise(r => setTimeout(r, 2)); });
  const m = await mountHook(loader, { now: () => device });
  await refreshed(m); await loadAll(m);
  const start = device;
  device = start + 90_000; await refreshed(m);
  assert.equal(m.box.state.events.length, allIds().length, 'A successful refresh re-confirms the newest 600 rows and keeps the rest');
  removeRows(); gated = true;
  device = start + 100_000; await React.act(async () => { m.poll(); }); await settle(2);
  await release();
  assert.equal(gate.length, 1, 'The first page arrived before the deep rows expired; the refresh is waiting for its next page');
  device = start + 130_000; await React.act(async () => { m.tick(); });
  const during = { loading: m.box.state.loading, pending: gate.length, loaded: m.box.state.events.length, optedOut: showing(m.box.state, rows.optedOut), erased: showing(m.box.state, rows.erased) };
  device = start + 135_000;
  while (gate.length) await release();
  const after = { loaded: m.box.state.events.length, optedOut: showing(m.box.state, rows.optedOut), erased: showing(m.box.state, rows.erased), hasMore: m.box.state.hasMore, refreshFailed: m.box.state.refreshFailed };
  measured.inFlightExpiry = { during, after };
  assert.deepEqual(during, { loading: true, pending: 1, loaded: 600, optedOut: false, erased: false }, 'Codex R6: while the refresh waits, rows last returned 130 s ago are cleared (R6 kept them)');
  assert.deepEqual(after, { loaded: 600, optedOut: false, erased: false, hasMore: true, refreshFailed: false }, 'and the finished refresh does not bring them back (R6 merged its starting snapshot)');
  assert.deepEqual(Array.from(m.box.state.events, e => e.id), allIds().slice(0, 600), 'What is shown is the newest contiguous part');
  // 15. Older activity from the cursor that is left.
  gated = false;
  await loadAll(m);
  measured.olderAfterExpiry = { equalsServer: JSON.stringify(Array.from(m.box.state.events, e => e.id)) === JSON.stringify(allIds()), protected: showing(m.box.state, rows.protected), optedOut: showing(m.box.state, rows.optedOut), erased: showing(m.box.state, rows.erased) };
  assert.deepEqual(measured.olderAfterExpiry, { equalsServer: true, protected: true, optedOut: false, erased: false }, 'Codex R6: loading older returns the surviving rows, including the protected one');
  // Older-page loads still in flight when the rows above their cursor expire: the page no longer joins, so it is not
  // added, and the notice that explains how to see cleared rows stays until a page is actually added (Codex R7 review).
  await refreshed(m);
  device += history.CONFIRM_MS - 1_000; await refreshed(m);
  device += 2_000; await React.act(async () => { m.tick(); });
  assert.deepEqual([m.box.state.events.length, m.box.state.hasMore, m.box.state.historyCleared], [600, true, true], 'Older pages expired, the newest 600 stay, and the notice says so');
  await React.act(async () => { await m.box.state.loadOlder(); });
  assert.deepEqual([m.box.state.events.length, m.box.state.historyCleared], [800, false], 'An older page that joins is added and clears the notice');
  // Partial: the newest rows are confirmed again, then the page just loaded expires while the next one is loading.
  const pageAt = device;
  device += 5_000; await refreshed(m);
  gated = true;
  await React.act(async () => { void m.box.state.loadOlder(); }); await settle(2);
  device = pageAt + history.CONFIRM_MS + 1; await React.act(async () => { m.tick(); });
  const keptCursor = cursorOf(m.box.state);
  assert.deepEqual([m.box.state.events.length, m.box.state.historyCleared], [600, true], 'The page loaded first expired while the next one was loading');
  await release();
  measured.discardedOlderPartial = { loaded: m.box.state.events.length, cursorKept: JSON.stringify(cursorOf(m.box.state)) === JSON.stringify(keptCursor), hasMore: m.box.state.hasMore, notice: m.box.state.historyCleared };
  assert.deepEqual(measured.discardedOlderPartial, { loaded: 600, cursorKept: true, hasMore: true, notice: true }, 'Codex R7: the discarded page keeps the rows, the cursor and the notice (R7 cleared the notice)');
  gated = false;
  await React.act(async () => { await m.box.state.loadOlder(); });
  assert.deepEqual([m.box.state.events.length, m.box.state.historyCleared], [800, false], 'A page accepted from the kept cursor clears the notice');
  assert.deepEqual(Array.from(m.box.state.events, e => e.id), allIds().slice(0, 800), 'and joins without a gap');
  // Whole cache: everything expires while an older page is loading.
  gated = true;
  await React.act(async () => { void m.box.state.loadOlder(); }); await settle(2);
  device += history.CONFIRM_MS + 10_000; await React.act(async () => { m.tick(); });
  assert.equal(m.box.state.events.length, 0, 'Everything expired while the older page was loading');
  await release();
  measured.discardedOlderWhole = { loaded: m.box.state.events.length, hasMore: m.box.state.hasMore, notice: m.box.state.historyCleared };
  assert.deepEqual(measured.discardedOlderWhole, { loaded: 0, hasMore: false, notice: true }, 'Codex R7: the late older page is not shown below a gap, and the empty table keeps its explanation');
  gated = false;
  await refreshed(m);
  assert.deepEqual([m.box.state.events.length, m.box.state.hasMore, m.box.state.historyCleared], [200, true, true], 'A successful refresh restarts from the newest page; older rows are still to load, so the notice stays');
  await loadAll(m);
  assert.deepEqual(Array.from(m.box.state.events, e => e.id), allIds(), 'The next refresh and older pages give the server history again');
  assert.deepEqual([cursorOf(m.box.state) && m.box.state.hasMore, m.box.state.historyCleared], [false, false], 'with nothing further to load, and the notice gone');
  await m.unmount();
}

// 16. Codex R7 review: mixed confirmation times. A cached top row confirmed at t=0 and two older rows confirmed at
//     t=20 s; a tick at t=121 s clears the whole cache (the cut starts at the expired top row). A refresh held across
//     that tick then returns two rows and a valid continuation cursor. Its result must be exactly the fetched rows
//     and the server's cursor: merging the starting rows with their starting confirmation times would bring back the
//     two older rows, which the server did not return, and lose the continuation.
{
  const row = (id, at) => ({ id, created_at: at, subject_id: 'invite:mixed', session_id: 's-' + id, event_type: 'heartbeat', route: '/listen', shootout_tab: null, test_mode: null, test_active: 0, listener_label: 'Mixed' });
  const top = row('top', 1_000_000), olderA = row('older-a', 800_000), olderB = row('older-b', 750_000);
  const start = { events: [top, olderA, olderB], older: { beforeAt: olderB.created_at, beforeId: olderB.id }, hasMore: true, seenAt: new Map([['top', 0], ['older-a', 20_000], ['older-b', 20_000]]) };
  const fresh = row('fresh', 1_050_000), returned = row('returned', 850_000);
  const next = { beforeAt: returned.created_at, beforeId: returned.id };
  let device = 100_000, cache = start, answer;
  const held = cursor => { assert.equal(cursor, null, 'One page is enough: the fetched range ends below the re-read margin'); return new Promise(resolve => { answer = resolve; }); };
  const pending = history.refreshActivity(start, held, () => device, () => cache);
  await Promise.resolve();
  device = 121_000;
  const tick = history.clearUnconfirmed(cache, device);
  cache = tick.history;
  assert.deepEqual([tick.cleared, cache.events.length, cache.older, cache.hasMore], [true, 0, null, false], 'At t=121 s the expired top row clears the whole cached suffix, including the two rows confirmed at t=20 s');
  device = 122_000;
  answer({ events: [fresh, returned], hasMore: true, next, retentionDays: 30, activeWindowSeconds: 90, active: { latestAt: [], limited: false, asOf: 1_100_000 } });
  const result = await pending;
  measured.mixedConfirmation = { ids: Array.from(result.history.events, e => e.id), older: plain(result.history.older), hasMore: result.history.hasMore };
  assert.deepEqual(measured.mixedConfirmation, { ids: ['fresh', 'returned'], older: next, hasMore: true }, 'Exactly the fetched rows, the fetched continuation cursor, and more to load');
}

// 17. Codex R8 review (low): an older page that arrives after the rows above its cursor expired but before the next
//     display tick. The cursor still matches, yet expiry when the page is committed removes the page together with the
//     rows above it. That page was never shown, so it must not count as added, and the table that is left needs its
//     explanation (R8 reported it as added and cleared the notice).
{
  // Codex's exact case in the library: one cached row last returned at t=0, a valid older page at CONFIRM_MS + 1.
  const row = (id, at) => ({ id, created_at: at, subject_id: 'invite:late-older', session_id: 's-' + id, event_type: 'heartbeat', route: '/listen', shootout_tab: null, test_mode: null, test_active: 0, listener_label: 'Late' });
  const only = row('only', 900_000), older = row('older', 800_000);
  const cached = { events: [only], older: { beforeAt: only.created_at, beforeId: only.id }, hasMore: true, seenAt: new Map([['only', 0]]) };
  const late = await history.loadOlderPage(cached, async () => ({ events: [older], hasMore: true, next: { beforeAt: older.created_at, beforeId: older.id }, retentionDays: 30, activeWindowSeconds: 90, active: null }), () => history.CONFIRM_MS + 1);
  measured.lateOlderLibrary = { ids: Array.from(late.history.events, e => e.id), older: late.history.older, hasMore: late.history.hasMore, accepted: late.accepted, cleared: late.cleared };
  assert.deepEqual(measured.lateOlderLibrary, { ids: [], older: null, hasMore: false, accepted: false, cleared: true }, 'Codex R8: the page is not reported as added, and the expiry is reported');
  // The same in the mounted hook with the real route: the newest page, then an older page that arrives 1 ms past expiry.
  clear(); const now = Date.now();
  // One second apart, so the newest page spans more than the re-read margin and a refresh reads one page.
  for (let i = 0; i < 400; i++) event(crypto.randomUUID(), now - 500_000 + i * 1_000);
  let device = 40_000_000;
  const m = await mountHook(fetchPage, { now: () => device });
  await refreshed(m);
  assert.deepEqual([m.box.state.events.length, m.box.state.hasMore, m.box.state.historyCleared], [200, true, false], 'The newest page is loaded, with older activity to load and nothing cleared yet');
  device += history.CONFIRM_MS + 1;
  await React.act(async () => { await m.box.state.loadOlder(); });
  measured.lateOlderMounted = { loaded: m.box.state.events.length, hasMore: m.box.state.hasMore, notice: m.box.state.historyCleared };
  assert.deepEqual(measured.lateOlderMounted, { loaded: 0, hasMore: false, notice: true }, 'Codex R8: the empty table keeps an explanation (R8 showed none)');
  // With the notice already shown (an older page expired on a tick), a late page must not clear it either.
  await refreshed(m); await loadAll(m);
  assert.deepEqual([m.box.state.events.length, m.box.state.historyCleared], [400, false], 'Recovered: the server history again, notice gone');
  const confirmedAt = device;
  device += 60_000; await refreshed(m);
  device = confirmedAt + history.CONFIRM_MS + 1; await React.act(async () => { m.tick(); });
  assert.deepEqual([m.box.state.events.length, m.box.state.hasMore, m.box.state.historyCleared], [200, true, true], 'The older page expired on a tick and the notice says so');
  device = confirmedAt + 60_000 + history.CONFIRM_MS + 1;
  await React.act(async () => { await m.box.state.loadOlder(); });
  assert.deepEqual([m.box.state.events.length, m.box.state.historyCleared], [0, true], 'A late page pruned with the rows above it leaves the notice in place');
  await refreshed(m); await loadAll(m);
  assert.deepEqual(Array.from(m.box.state.events, e => e.id), allIds(), 'A refresh and older pages give the server history again');
  assert.equal(m.box.state.historyCleared, false, 'and the notice goes once a page is actually added');
  await m.unmount();
}

// 18. Codex R9 review (low): after a refresh hits its page limit (reset) and everything it loaded then expires, the panel
//     still showed the reset notice, which says to load older activity, with no button to do so. The real panel is
//     rendered from the mounted hook's state. Expiry is found by a late older page, and by a display tick.
{
  const { renderToStaticMarkup } = require('react-dom/server');
  const table = load('site/components/admin-table.tsx', { react: React, 'react/jsx-runtime': require('react/jsx-runtime') }, { Intl });
  const contract = load('site/lib/activity-contract.ts');
  const RESET = 'without reaching the activity already loaded', CLEARED = 'Loaded activity the server hasn’t returned again for 2 minutes is cleared';
  const AFTER_REFRESH = 'Activity loads again after the next successful refresh.', OLDER = 'Load older activity';
  const render = state => {
    const panel = load('site/components/activity-monitoring-panel.tsx', { 'react/jsx-runtime': require('react/jsx-runtime'), '@/components/admin-table': table, '@/components/use-activity-history': { useActivityHistory: () => state }, '@/lib/activity-contract': contract, '@/lib/activity-history': history });
    return renderToStaticMarkup(React.createElement(panel.default));
  };
  const shown = state => {
    const html = render(state);
    return { reset: html.includes(RESET), cleared: html.includes(CLEARED), afterRefresh: html.includes(AFTER_REFRESH), saysLoadOlder: html.replace(/<button.*?<\/button>/gs, '').includes(OLDER), button: new RegExp(`<button[^>]*>${OLDER}</button>`).test(html) };
  };
  // The table's own text must not say that nothing was recorded while the notice says activity will come back.
  const tableText = state => ['Loading activity…', 'No activity is loaded right now.', 'No opted-in activity recorded yet.'].filter(text => render(state).includes(text));
  measured.expiredReset = {};
  for (const path of ['late older page', 'display tick']) {
    clear(); const now = Date.now();
    event(crypto.randomUUID(), now - 3_600_000);
    let device = 50_000_000;
    const m = await mountHook(fetchPage, { now: () => device });
    await refreshed(m);
    startSessions(1100, now - 45_000, 20);
    await refreshed(m);
    assert.deepEqual([m.box.state.events.length, m.box.state.hasMore, m.box.state.historyReset, m.box.state.historyCleared], [1000, true, true, false], 'The refresh stopped at its page limit');
    assert.deepEqual(shown(m.box.state), { reset: true, cleared: false, afterRefresh: false, saysLoadOlder: true, button: true }, 'While the reset rows are loaded, the reset notice and the button it names are both shown');
    device += history.CONFIRM_MS + 1;
    await React.act(async () => { if (path === 'display tick') m.tick(); else await m.box.state.loadOlder(); });
    assert.deepEqual([m.box.state.events.length, m.box.state.hasMore, m.box.state.historyCleared], [0, false, true], `Everything expired (${path})`);
    measured.expiredReset[path] = shown(m.box.state);
    assert.deepEqual(measured.expiredReset[path], { reset: false, cleared: true, afterRefresh: true, saysLoadOlder: false, button: false }, `Codex R9: the empty panel points to the next refresh, not to a button that is absent (${path})`);
    assert.deepEqual(tableText(m.box.state), ['No activity is loaded right now.'], `The expired table does not say nothing was recorded (${path})`);
    await refreshed(m);
    assert.deepEqual([m.box.state.events.length, m.box.state.historyReset], [200, false], 'The next refresh loads the newest page');
    assert.deepEqual(shown(m.box.state), { reset: false, cleared: true, afterRefresh: false, saysLoadOlder: true, button: true }, 'and older activity can be loaded again');
    await m.unmount();
  }

  // 19. Codex review of update265 (low): a successful refresh so slow that its own first page expires before it is
  //     committed. Every page arrives 1 ms inside the page limit: the newest page, four catch-up pages and two re-read
  //     pages, then 8 ms pass before the commit. The whole result is cleared, so nothing older can be offered, but the
  //     server still has the events and the panel must say how they come back (update265 showed no notice).
  measured.slowRefresh = {};
  for (const recovery of ['more than a page', 'less than a page', 'empty server']) {
    clear(); const now = Date.now();
    event(crypto.randomUUID(), now - 3_600_000);
    let device = 60_000_000, slow = false, pages = 0, committing = false;
    const m = await mountHook(async cursor => {
      const page = await fetchPage(cursor);
      if (slow && ++pages > 1) device += hookTimeout - 1;
      if (pages === 7) committing = true;
      return page;
    }, { now: () => { const at = device; if (committing) device += 8; return at; } });
    const hookTimeout = m.hook.PAGE_TIMEOUT_MS;
    await refreshed(m);
    startSessions(1100, now - 45_000, 20);
    await refreshed(m);
    assert.deepEqual([m.box.state.events.length, m.box.state.historyReset], [1000, true], 'The catch-up reset left 1000 rows');
    const loaded = m.box.state.events.map(e => e.id);
    startSessions(800, now - 20_000, 10);
    slow = true;
    await refreshed(m);
    slow = committing = false;
    assert.equal(pages, 7, 'The newest page, four catch-up pages and two re-read pages');
    assert.deepEqual([m.box.state.refreshFailed, m.box.state.error], [false, ''], 'The slow refresh succeeded');
    assert.deepEqual([m.box.state.events.length, m.box.state.hasMore], [0, false], 'Expiry at the commit cleared every row, with no cursor left');
    assert.ok(loaded.every(id => !showing(m.box.state, id)) && allIds().length === 1901, 'Stale rows stay cleared while the server still has the events');
    measured.slowRefresh[recovery] = shown(m.box.state);
    assert.deepEqual(measured.slowRefresh[recovery], { reset: false, cleared: true, afterRefresh: true, saysLoadOlder: false, button: false }, 'Codex on update265: the empty panel says activity returns after the next refresh, with no older-page button');
    assert.deepEqual(tableText(m.box.state), ['No activity is loaded right now.'], 'and the table does not say nothing was recorded');
    await React.act(async () => { m.tick(); });
    assert.deepEqual(shown(m.box.state), measured.slowRefresh[recovery], 'A display tick changes nothing');
    if (recovery === 'more than a page') {
      await refreshed(m);
      assert.deepEqual([m.box.state.events.length, m.box.state.hasMore], [200, true], 'The next refresh restores the newest page');
      assert.deepEqual(shown(m.box.state), { reset: false, cleared: true, afterRefresh: false, saysLoadOlder: true, button: true }, 'with older activity to load');
      await loadAll(m);
      assert.deepEqual(Array.from(m.box.state.events, e => e.id), allIds(), 'Normal pagination gives the server history again');
      assert.equal(m.box.state.historyCleared, false, 'and the notice goes');
    } else {
      clear(); const left = recovery === 'empty server' ? 0 : 3;
      startSessions(left, now - 10_000, 10);
      await refreshed(m);
      assert.deepEqual([m.box.state.events.length, m.box.state.hasMore, m.box.state.historyCleared], [left, false, false], 'The next refresh shows exactly what the server has');
      assert.deepEqual(shown(m.box.state), { reset: false, cleared: false, afterRefresh: false, saysLoadOlder: false, button: false }, left ? 'A complete history needs no notice' : 'A genuinely empty history shows the ordinary empty state');
      assert.deepEqual(tableText(m.box.state), left ? [] : ['No opted-in activity recorded yet.'], 'The table says nothing was recorded only when that is true');
    }
    await m.unmount();
  }

  // 20. The table's text before the server has answered. update267 said that nothing was recorded while the first load
  //     was still running, and under the error when it failed, although nothing had been checked.
  measured.firstLoad = {};
  for (const recorded of [0, 3]) {
    clear(); startSessions(recorded, Date.now() - 10_000, 10);
    const pending = []; let fail = true;
    const answer = async () => { await React.act(async () => { const { cursor, resolve, reject } = pending.shift(); if (fail) reject(new Error('Activity monitoring records could not be loaded.')); else resolve(await fetchPage(cursor)); }); await settle(0); };
    const m = await mountHook(cursor => new Promise((resolve, reject) => pending.push({ cursor, resolve, reject })));
    const seen = measured.firstLoad[recorded] = {};
    seen.loading = tableText(m.box.state);
    assert.deepEqual(seen.loading, ['Loading activity…'], 'The first load has not answered yet');
    await answer();
    assert.deepEqual([m.box.state.refreshFailed, m.box.state.error], [true, 'Activity monitoring records could not be loaded.'], 'The first load failed');
    seen.failed = tableText(m.box.state);
    assert.deepEqual(seen.failed, ['No activity is loaded right now.'], 'A failed first load does not say nothing was recorded');
    await React.act(async () => { m.poll(); });
    assert.deepEqual([pending.length, m.box.state.error], [1, ''], 'The retry is running and the error is gone');
    seen.retrying = tableText(m.box.state);
    assert.deepEqual(seen.retrying, ['No activity is loaded right now.'], 'nor does the retry');
    fail = false; await answer();
    assert.deepEqual([m.box.state.events.length, m.box.state.refreshFailed], [recorded, false], 'The retry answered');
    seen.loaded = tableText(m.box.state);
    assert.deepEqual(seen.loaded, recorded ? [] : ['No opted-in activity recorded yet.'], 'Only an answer from the server can say nothing was recorded');
    if (!recorded) {
      fail = true; await React.act(async () => { m.poll(); }); await answer();
      assert.equal(m.box.state.refreshFailed, true, 'A later refresh failed');
      assert.deepEqual(tableText(m.box.state), ['No opted-in activity recorded yet.'], 'The last answer stands, with the error above the table');
    }
    await m.unmount();
  }
}

if (process.env.PROBE === '1') console.log(JSON.stringify(plain(measured), null, 1));
console.log('PASS activity history (Codex R4 low finding; Codex R5 findings): the active count comes from a bounded server summary aged from its first page; refreshes read through to loaded history (Codex\'s end-event case now 200, R4 showed 201), keep the older cursor, drop disconnected history past the page limit, clear rows the server has not returned within CONFIRM_MS (opt-out and erasure), use the server clock for row status, time out stalled pages, run one request at a time, survive duplicate timestamps, and say when a refresh failed or the count is capped; the tab-return heartbeat waits for the Listen screen\'s report; expired rows leave the screen on a display tick while refreshes fail or are in flight, late responses do not restore them, and the periodic heartbeat waits during a tab-return resume (Codex R6 review); a discarded older page keeps the rows, cursor and notice, and a refresh held across a mixed-confirmation expiry returns only the fetched rows and cursor (Codex R7 review); an older page pruned with the rows above it in the same call is not reported as added and keeps the notice (Codex R8 review); once a reset history has expired, the panel points to the next refresh instead of the absent older-activity button (Codex R9 review); a refresh slow enough to clear its own rows keeps the expiry notice until the next refresh (Codex review of update265); the table says nothing was recorded only after the server has answered, not while the first load runs or after it fails.');
sql.close();
