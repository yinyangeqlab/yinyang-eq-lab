// Made-up browsers that share one made-up listening account. The Sync effect, the conflict manager, the API routes and
// the deletion code are the real ones, over the real schema in memory. No network and no participant data.
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { accountSyncFixtureDeps } from './account-sync-fixture.mjs';
import * as preferences from '../site/lib/account-preferences.mjs';
import { SYNC_KEYS, isSiteBrowserKey, validateSyncPayload } from '../site/lib/browser-sync.mjs';
import * as sync from '../site/lib/account-sync.mjs';
import * as device from '../site/lib/device-sync.mjs';
import * as requestError from '../site/lib/request-error.ts';
import * as summary from '../site/lib/saved-section-summary.ts';
import * as transfer from '../site/lib/account-sync-transfer.mjs';

const ORIGIN = 'https://fixture.invalid';
const js = (source, options = {}) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, ...options },
}).outputText;

function load(file, deps, globals = {}) {
  const exports = {};
  vm.runInNewContext(js(readFileSync(file, 'utf8'), { jsx: ts.JsxEmit.ReactJSX }), {
    exports,
    require: name => { assert.ok(name in deps, `${file} needs ${name}`); return deps[name]; },
    crypto, Date, Request, Response, Headers, URL, URLSearchParams, TextEncoder, TextDecoder, AbortController, Event, btoa, atob, ...globals,
  });
  return exports;
}

/** The function the Sync component hands to useEffect, as source text. */
function syncEffect(file = 'site/components/account-auto-sync.tsx') {
  const tree = ts.createSourceFile('client.tsx', readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let effect;
  const visit = node => {
    if (ts.isCallExpression(node) && node.expression.getText(tree) === 'useEffect') effect ??= node.arguments[0].getText(tree);
    ts.forEachChild(node, visit);
  };
  visit(tree);
  assert.ok(effect, 'The Sync component still mounts one effect');
  return new vm.Script(js(`(${effect})()`));
}

/** The part of IndexedDB that the saved Sync state uses, with its rule that a page cannot open a database newer than it asks for. */
function memoryIndexedDB() {
  const databases = new Map();
  let queue = Promise.resolve();
  const ask = work => {
    const request = {};
    queue = queue.then(async () => {
      await new Promise(resolve => setImmediate(resolve));
      try { request.result = work(request); request.onsuccess?.({ target: request }); }
      catch (error) { request.error = error; request.onerror?.({ target: request }); }
      await new Promise(resolve => setImmediate(resolve));
    });
    return request;
  };
  const connect = saved => ({
    get version() { return saved.version; },
    objectStoreNames: { contains: name => saved.stores.has(name) },
    createObjectStore: name => { const rows = new Map(); saved.stores.set(name, rows); return store(rows); },
    transaction: name => {
      const transaction = { objectStore: () => store(saved.stores.get(name)) };
      setTimeout(() => transaction.oncomplete?.(), 0);
      return transaction;
    },
    close() {},
  });
  const reply = result => { const request = { result }; queueMicrotask(() => request.onsuccess?.()); return request; };
  const store = rows => ({
    get: key => reply(structuredClone(rows.get(key))), delete: key => reply(void rows.delete(key)),
    put: (value, key) => reply(void rows.set(key, structuredClone(value))),
  });
  return {
    databases,
    deleteDatabase: name => ask(() => { databases.delete(name); }),
    open: (name, version) => ask(request => {
      const earlier = databases.get(name)?.version ?? 0, next = version ?? (earlier || 1);
      if (next < earlier) throw Object.assign(Error('The requested version is less than the existing version.'), { name: 'VersionError' });
      if (!earlier) databases.set(name, { stores: new Map() });
      const saved = databases.get(name);
      saved.version = next;
      request.result = connect(saved);
      if (next > earlier) request.onupgradeneeded?.({ oldVersion: earlier, target: request });
      return request.result;
    }),
  };
}

/**
 * The Sync client of update286, for a tab that was opened before an update and stays open. The files are exact copies of the
 * ones in public commit 87b3f81. Never edit them: such a tab cannot be updated, so the server and the newer client adapt to it.
 */
function update286Client() {
  const folder = 'scripts/update286-sync-client/';
  const values = load(folder + 'account-sync.mjs', { './account-preferences.mjs': preferences, './browser-sync.mjs': { SYNC_KEYS, validateSyncPayload } });
  const pieces = load(folder + 'account-sync-transfer.mjs', { './account-sync.mjs': values, './device-sync.mjs': device });
  return { effect: syncEffect(folder + 'account-auto-sync.tsx'), cache: folder + 'account-sync-cache.mjs', modules: { ...values, ...pieces } };
}

/** What the listening page does with a choice: it saves the result, sends it, and sends it again when the listener asks. */
let choiceCode;
function choiceHandlers() {
  if (choiceCode) return choiceCode;
  const file = 'site/components/use-blind-open-session.tsx', wanted = ['sendComparison', 'vote', 'saveTrial'], found = new Map();
  const tree = ts.createSourceFile('session.tsx', readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const visit = node => {
    if (ts.isFunctionDeclaration(node) && wanted.includes(node.name?.text)) found.set(node.name.text, node.getText(tree));
    ts.forEachChild(node, visit);
  };
  visit(tree);
  assert.equal(found.size, wanted.length, 'The listening page still has these functions');
  return choiceCode = new vm.Script(js([...found.values()].join('\n')));
}

function memoryDatabase() {
  const sql = new DatabaseSync(':memory:');
  sql.exec('PRAGMA foreign_keys=ON');
  for (const name of readdirSync('site/drizzle').filter(name => name.endsWith('.sql')).sort()) sql.exec(readFileSync('site/drizzle/' + name, 'utf8'));
  const statement = (query, args = []) => ({
    bind: (...next) => statement(query, next),
    first: async () => sql.prepare(query).get(...args) || null,
    all: async () => ({ results: sql.prepare(query).all(...args) }),
    run: async () => ({ meta: { changes: sql.prepare(query).run(...args).changes } }),
  });
  return {
    sql,
    DB: {
      prepare: query => statement(query),
      async batch(items) {
        sql.exec('BEGIN');
        try {
          const results = [];
          for (const item of items) results.push(await item.run());
          sql.exec('COMMIT');
          return results;
        } catch (error) {
          sql.exec('ROLLBACK');
          throw error;
        }
      },
    },
  };
}

/** `protectedAccount` uses the YinYangEQ account, which keeps its copy in a table of its own. */
export async function syncWorld({ protectedAccount = false } = {}) {
  const { sql, DB } = memoryDatabase();
  const request = new AsyncLocalStorage();
  const input = load('site/lib/request-json.ts', {});
  const profile = load('site/lib/yinyangeq-account.ts', { '@/lib/request-json': input, '@/lib/browser-sync.mjs': { validateSyncPayload } });
  const deps = accountSyncFixtureDeps({
    'cloudflare:workers': { env: { DB } },
    '@/lib/request-json': input,
    '@/lib/yinyangeq-account': profile,
    '@/lib/admin-contributions': load('site/lib/admin-contributions.ts', { '@/lib/request-json': input }),
    '@/lib/account-sync.mjs': sync,
    '@/lib/submission-ownership': { dataIdentity: async () => ({ subjectId: request.getStore().subject, sessionHash: request.getStore().session }) },
  });
  deps['@/lib/profile-api'] = load('site/lib/profile-api.ts', deps);
  const routes = {
    '/api/my-profile/sync': load('site/app/api/my-profile/sync/route.ts', deps),
    '/api/my-profile/devices': load('site/app/api/my-profile/devices/route.ts', deps),
  };
  const erasure = load('site/lib/privacy-erasure.ts', deps);
  const current = { effect: syncEffect(), cache: 'site/lib/account-sync-cache.mjs', modules: { ...sync, ...transfer } };
  let update286;
  const world = { sql, clock: Date.now(), subject: '' };
  const Clock = class extends Date { static now() { return world.clock; } };
  const token = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  const seconds = () => Math.floor(Date.now() / 1000);

  async function createAccount(protectedAccount = false) {
    const account = { subject_id: '', slug: '', protectedAccount };
    if (protectedAccount) Object.assign(account, await profile.createProfileAccount(DB));
    else {
      const id = crypto.randomUUID();
      Object.assign(account, { invite_id: 'open-' + id, subject_id: 'browser:' + id });
      sql.prepare('INSERT INTO private_tester_invites(id,label,code_hash,created_at,code_expires_at,redeemed_at,session_hash,session_expires_at) VALUES(?,?,?,?,?,?,?,?)')
        .run(account.invite_id, 'Fixture', 'unusable-' + id, seconds(), seconds(), seconds(), 'unused-' + id, seconds() + 86400);
      sql.prepare('INSERT INTO privacy_accounts(subject_id) VALUES(?)').run(account.subject_id);
    }
    sql.prepare('UPDATE privacy_accounts SET submissions_enabled=1,agreement_version=?,agreed_at=0 WHERE subject_id=?')
      .run(deps['@/lib/vote-data-notice'].VOTE_DATA_NOTICE_VERSION, account.subject_id);
    await DB.batch([deps['@/lib/account-sync-permission'].accountSyncPermissionStatement(DB, account.subject_id, true)]);
    return account;
  }
  let own = await createAccount(protectedAccount);
  world.subject = own.subject_id;

  /** Approve one more browser and return its two cookies: `access`, and `session` as the server stores it. */
  async function approveBrowser(account = own) {
    if (protectedAccount) {
      const grant = await profile.createProfileGrant(DB, 'Fixture'), claim = await profile.claimProfileGrant(DB, grant.code);
      const cookies = await profile.completeProfileGrant(DB, claim.secret, false);
      return { access: cookies.access, session: await profile.profileHash(cookies.data) };
    }
    const access = token(), session = await profile.profileHash(token());
    sql.prepare('INSERT INTO private_tester_devices(session_hash,invite_id,data_token_hash,created_at,expires_at) VALUES(?,?,?,?,?)')
      .run(await profile.profileHash(access), account.invite_id, session, seconds(), seconds() + 86400);
    sql.prepare('INSERT INTO privacy_sessions(token_hash,subject_id,expires_at) VALUES(?,?,?)').run(session, account.subject_id, Date.now() + 864e5);
    return { access, session };
  }

  /** Store one submission as the listening pages do. A ranked vote has a listening run of its own; `run` is that run's id. */
  world.submit = (kind, id, { account = own, run = id } = {}) => {
    const session = sql.prepare('SELECT token_hash FROM privacy_sessions WHERE subject_id=?').get(account.subject_id).token_hash;
    const record = (table, values) => {
      const names = Object.keys(values);
      sql.prepare(`INSERT INTO ${table}(${names.join()}) VALUES(${names.map(() => '?').join()})`).run(...Object.values(values));
    };
    const owned = (recordKind, recordId) => record('submission_owners', { record_kind: recordKind, record_id: recordId, subject_id: account.subject_id, session_hash: session });
    const comparison = { headphone_type: 'ie', target_a_id: 'a', target_b_id: 'b', test_mode: 'open', result: 'tie', created_at: 0 };
    // The choice of an Open test arrives after its listening run.
    if (kind === 'vote' || kind === 'run' || kind === 'open' && !sql.prepare('SELECT 1 FROM listening_runs WHERE id=?').get(run)) {
      record('listening_runs', { ...comparison, id: run, voter_id: 'fixture', target_a_name: 'A', target_b_name: 'B', intervals: '[]', heard_a: 5, heard_b: 5, overlap_seconds: 5, protocol_version: 'fixture', trial_id: kind === 'vote' ? id : null });
      owned('run', run);
      record('comparison_records', { record_kind: 'run', record_id: run, comparison_id: id });
    }
    if (kind === 'vote') record('votes', { id, winner_id: 'a', loser_id: 'b', voter_id: 'fixture', created_at: 0, protocol_version: 'fixture' });
    if (kind === 'open') record('comparison_choices', { ...comparison, id, participant_id: 'fixture' });
    if (kind === 'measurement') record('research_measurements', { id, contributor_id: 'fixture', local_id: 'fixture', name: 'Fixture', device: 'Fixture', type: 'ie', rig: 'Fixture', files: '[]', created_at: 0 });
    if (kind === 'target') record('targets', { id, name: 'Fixture', creator: 'Fixture', points: '[]', created_at: 0, status: 'pending' });
    if (kind !== 'run') owned(kind, id);
    if (kind === 'vote' || kind === 'open') record('comparison_records', { record_kind: kind, record_id: id, comparison_id: id });
  };
  /** Delete one submission through the code behind My Data. */
  world.erase = (kind, id, account = own) => erasure.eraseData(account.subject_id, { kind, id }, account.protectedAccount);
  /** Delete everything another account submitted, and its Sync copy. */
  world.eraseAccount = account => erasure.eraseData(account.subject_id, undefined, account.protectedAccount);
  /** Withdraw a pending target, as DELETE /api/targets does: the record goes, the account copy still names it. */
  world.withdraw = id => {
    sql.prepare("DELETE FROM targets WHERE id=? AND status='pending'").run(id);
    sql.prepare("DELETE FROM submission_owners WHERE record_kind='target' AND record_id=?").run(id);
  };
  /** The account copy after "Delete linked data" for the YinYangEQ account, which keeps its sign-in. */
  world.deleteLinkedData = () => erasure.eraseData(own.subject_id, undefined, true);
  world.recreate = async () => {
    own = await createAccount(true);
    world.subject = own.subject_id;
  };
  world.emptyAccount = () => sql.prepare("UPDATE owner_account_sync SET payload='{}',initialized=1,epoch=lower(hex(randomblob(16))),revision=revision+1").run();
  /** The server lost the account copy, for example after a restore from an older backup. */
  world.loseAccount = () => sql.exec('DELETE FROM account_sync_parts; DELETE FROM account_sync_entries; DELETE FROM account_sync_versions; DELETE FROM account_browser_sync');
  world.otherAccount = async () => {
    const account = await createAccount();
    sql.prepare('INSERT INTO privacy_sessions(token_hash,subject_id,expires_at) VALUES(?,?,?)').run(await profile.profileHash(token()), account.subject_id, Date.now() + 864e5);
    return account;
  };

  /** Turn Sync on or off in the data choices of the account. */
  world.setSync = on => DB.batch([deps['@/lib/account-sync-permission'].accountSyncPermissionStatement(DB, own.subject_id, on)]);

  world.browser = async (path = '/my-profile') => {
    let { access, session } = await approveBrowser(), subject = own.subject_id;
    const values = new Map(), uploads = [];
    const used = () => [...values].reduce((sum, [key, value]) => sum + key.length + value.length, 0);
    // `browser.limit` is the space for saved data. As in a real browser, a value that shrinks always fits.
    // Closed in the middle of its work: whatever the page still tries has no effect.
    // Its notes about time are no saved data and do not count.
    const wrote = key => { browser.onStep?.(key); if (browser.closing && !/sync-(last|retry|known|ended)/.test(key)) { browser.closing.writes.push(key); if (browser.closing.writes.length === browser.closing.after) browser.closed = true; } };
    const alive = () => { if (browser.closed) throw Error('This tab was closed'); };
    const localStorage = {
      get length() { return values.size; }, key: index => [...values.keys()][index] ?? null,
      getItem: key => values.get(key) ?? null, removeItem: key => { alive(); if (values.delete(key)) wrote(key); },
      setItem: (key, value) => {
        alive();
        const text = String(value), growth = values.has(key) ? text.length - values.get(key).length : key.length + text.length;
        if (growth > 0 && used() + growth > browser.limit) throw Object.assign(Error('The quota has been exceeded.'), { name: 'QuotaExceededError' });
        values.set(key, text);
        wrote(key);
      },
    };
    const browser = { values, uploads, reads: 0, online: true, status: '', conflicts: [], needsRefresh: false, beforeCommit: null, afterQuestion: null, whileReleasing: null, onStep: null, breakBase: false, failBase: false, reports: 0, signedIn: true, onPage: null, limit: Infinity, closing: null, closed: false, sent: [] };
    /** Leave only `spare` characters of room for saved data. */
    browser.fill = spare => { browser.limit = used() + spare; };
    // Another browser disconnected this one, or its access ran out: the cookie is no longer accepted.
    browser.signOut = () => { browser.signedIn = false; };
    browser.signIn = () => { browser.signedIn = true; };
    // After a disconnection the site gives the browser a new account without Sync as soon as it opens a page.
    browser.startOver = async (withSync = false) => {
      const account = await createAccount();
      await DB.batch([deps['@/lib/account-sync-permission'].accountSyncPermissionStatement(DB, account.subject_id, withSync)]);
      ({ access, session } = await approveBrowser(account)); subject = account.subject_id;
      return account;
    };
    // Linked to the first account again, or to another one. Saved data stays.
    browser.relink = async (account = own) => { ({ access, session } = await approveBrowser(account)); subject = account.subject_id; };
    const fetcher = async (address, options = {}) => {
      alive();
      if (!browser.online) throw Error('offline');
      browser.onStep?.(address);
      const body = options.body ? JSON.parse(options.body) : null;
      if (!body) browser.reads++;
      else if (address.includes('/devices')) browser.reports++;
      else { uploads.push(body.action); browser.sent.push(options.body); }
      if (body?.action === 'commit' && browser.beforeCommit) { const work = browser.beforeCommit; browser.beforeCommit = null; await work(); }
      const route = routes[new URL(ORIGIN + address).pathname];
      const call = new Request(ORIGIN + address, {
        method: options.method || 'GET', body: options.body,
        headers: { Cookie: browser.signedIn ? '__Host-yinyangeq_tester=' + access : '', Origin: ORIGIN, 'Content-Type': 'application/json' },
      });
      const answer = await request.run({ subject, session }, () => options.method === 'POST' ? route.POST(call) : route.GET(call));
      if (!body && browser.onPage && answer.ok) browser.onPage(await answer.clone().json());
      if (body?.action === 'erased' && browser.afterQuestion) { const work = browser.afterQuestion; browser.afterQuestion = null; await work(); }
      return answer;
    };
    // Tabs of one browser take turns, as with the real lock.
    let turn = Promise.resolve();
    // `signal` ends the waiting, not the work.
    const locks = { request: (_name, ...rest) => {
      const work = rest.at(-1), signal = rest.length > 1 ? rest[0].signal : null;
      let started = false;
      const mine = turn.then(() => { signal?.throwIfAborted(); started = true; return work(); });
      turn = mine.catch(() => {});
      return signal ? Promise.race([mine, new Promise((_, reject) => signal.addEventListener('abort', () => { if (!started) reject(signal.reason); }))]) : mine;
    } };
    browser.locks = locks;
    const indexedDB = memoryIndexedDB(), caches = new Map();
    /** The saved Sync state of this browser as one version of the site reads it. */
    const cacheOf = file => caches.get(file) ?? caches.set(file, load(file, { './account-sync.mjs': sync }, { navigator: { locks }, indexedDB: {
      open: (name, version) => { alive(); if (typeof browser.breakBase === 'function' ? browser.breakBase() : browser.breakBase) { const refused = {}; queueMicrotask(() => refused.onerror()); return refused; } const request = indexedDB.open(name, version); if (version) wrote(version > 1 ? 'hold older tabs' : 'older tabs released'); return request; },
      deleteDatabase: name => { alive(); const request = indexedDB.deleteDatabase(name); browser.whileReleasing?.(); wrote('release older tabs'); return request; },
    } })).get(file);
    const cache = cacheOf(current.cache);
    browser.base = () => indexedDB.databases.get('yinyang-private-sync')?.stores.get('bases')?.get('current');
    /** Stop the tabs from before update287, as the current site does before it moves results. */
    browser.hold = () => cache.holdOlderTabs();
    /** Read the saved Sync state without the lock, as Account Sync and My Data do when they open. */
    browser.readBase = () => cache.readSyncBase(localStorage);
    browser.holdOlder = () => cache.holdOlderTabs();
    /** Clear the browser with the page's own code. `finished` is what My Data names it, `wait` how long it waits for Sync, or a signal. */
    browser.clearData = (finished, wait = 15000) => load('site/lib/clear-browser-data.ts', { '@/lib/account-sync-cache.mjs': cache, '@/lib/browser-sync.mjs': { isSiteBrowserKey }, '@/lib/browser-data': { clearOldPersonalCovers() {}, signalOtherTabs() {} } },
      { localStorage, sessionStorage: { length: 0, key: () => null, setItem() {}, removeItem() {} }, crypto, navigator: { locks }, AbortSignal: { timeout: () => typeof wait === 'number' ? AbortSignal.timeout(wait) : wait }, BroadcastChannel: undefined }).clearSiteBrowserData(finished);
    /** Everything is gone, also in other tabs. */
    browser.clear = () => { values.clear(); indexedDB.databases.clear(); };
    const saveBase = cache => (storage, value) => {
      if (browser.failBase) { browser.failBase = false; throw Error('This tab was closed'); }
      return cache.writeSyncBase(storage, value);
    };
    /** One tab of this browser. All its tabs share the saved data, the sign-in and the last synced copy. */
    const makeTab = (tab, client) => {
      let timer, finished = () => {}, unmount = () => {};
      const settled = () => new Promise((resolve, reject) => {
        const limit = setTimeout(() => reject(Error('Sync did not finish. ' + tab.status)), 20000);
        finished = () => { clearTimeout(limit); resolve(); };
      });
      /** Open a page: the Sync effect starts with an empty memory, as after a reload. */
      tab.open = async next => {
        unmount();
        const done = settled();
        world.clock += 61000;
        unmount = client.effect.runInNewContext({
          ...device, ...client.modules, ...cacheOf(client.cache), writeSyncBase: saveBase(cacheOf(client.cache)),
          same: (a, b) => JSON.stringify(a) === JSON.stringify(b), pathname: next, localStorage, fetch: fetcher, Date: Clock, Event, navigator: { locks },
          document: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} },
          window: { dispatchEvent() {}, addEventListener() {}, removeEventListener() {}, clearInterval() {}, setInterval: work => { timer = work; return 1; } },
          setAccountSyncActivity: phase => { if (phase === 'idle') finished(); },
          setStatus: value => { tab.status = value; }, setConflicts: value => { tab.conflicts = value; }, setRefresh: value => { tab.needsRefresh = value; },
        });
        await done;
      };
      /** Let the page check once more. The default lets every waiting time pass first. */
      tab.check = async (wait = 61000) => {
        const done = settled();
        world.clock += wait;
        timer();
        await done;
      };
      /** Let some time pass. A page that has nothing to do may do nothing. */
      tab.tick = async wait => {
        world.clock += wait;
        timer();
        await new Promise(resolve => setTimeout(resolve, 5));
      };
      return tab;
    };
    makeTab(browser, current);
    /** Close the current tab right after its nth write to saved data during `work`. Returns the names of what it wrote. */
    browser.closeAfter = async (after, work) => {
      const closing = browser.closing = { after, writes: [] };
      try { await work(); } catch (error) { if (!browser.closed) throw error; }
      Object.assign(browser, { closing: null, closed: false });
      return closing.writes;
    };
    /** Another tab of this browser that was opened under update286 and never reloaded. */
    browser.oldTab = async (path = '/my-profile') => {
      const tab = makeTab({ status: '', conflicts: [], needsRefresh: false }, update286 ??= update286Client());
      await tab.open(path);
      return tab;
    };
    /**
     * A listening tab of this browser, with the page's own code for a choice. `answers` says what happens to each request it sends:
     * 'ok', 'lost' (it never arrives), 'unheard' (it arrives and its answer is lost) or the status of a refusal. A function runs
     * while the request is on its way and returns one of these.
     */
    browser.listen = (mode = 'open') => {
      const tab = { answers: [], requests: [], message: '', trials: [], again: null, problem: '' };
      const names = { id: 'target', status: 'approved', points: [[20, 0]] };
      const targets = [{ ...names, id: 'a', name: 'Alpha' }, { ...names, id: 'b', name: 'Beta' }], round = crypto.randomUUID();
      const data = load('site/lib/browser-data.ts', { '@/lib/account-sync.mjs': sync }, { localStorage });
      const arrived = kind => world.sql.prepare(`SELECT 1 FROM ${kind === 'run' ? 'listening_runs' : 'comparison_choices'} WHERE id=?`);
      const page = vm.createContext({
        ...sync, ...data, ...cache, localStorage, crypto, AbortSignal, Date: Clock, STORAGE_PROBLEM: 'Storage problem', VOTE_DATA_NOTICE_VERSION: 'fixture',
        canTest: true, requireMeasurement: () => true, touchBlind() {}, sourceCurves: { ready: true }, pair: ['a', 'b'], playbackTargets: targets,
        busy: false, revealed: false, sessionExpired: false, sessionFinished: false, passageRequired: true, levelMatchPassage: false, sharedAdmin: false, keepLocal: false,
        testMode: mode, trialId: mode === 'open' ? null : crypto.randomUUID(), sessionId: 'session', headphoneType: 'ie', selectedMeasurement: null,
        musicPanelRef: { current: { heard: () => [6, 6], isHashing: () => false, snapshot: () => ({ overlapSeconds: 6 }), finish: () => ({ consent: true, songTitle: 'Marker song', heardA: 6, heardB: 6, overlapSeconds: 6, intervals: [] }) } },
        openFeedbackId: () => round, openFeedbackIdRef: { current: round }, browserVoterId: () => 'fixture', curveVersion: async () => 'fixture', refresh: async () => {},
        setSelectedChoice() {}, setRevealed() {}, setBusy() {}, setResearchComparisonId() {}, setReviewVoteData() {},
        setStorageProblem: value => { tab.problem = value; }, setMessage: value => { tab.message = value; },
        setSendAgain: value => { tab.again = typeof value === 'function' ? value() : value; },
        setTrials: value => { tab.trials = typeof value === 'function' ? value(tab.trials) : value; },
        fetch: async (path, options) => {
          const body = JSON.parse(options.body), kind = path.endsWith('listening-runs') ? 'run' : 'open', id = body.id ?? body.comparisonId;
          tab.requests.push(kind);
          let answer = tab.answers.shift();
          assert.ok(answer, 'An answer is planned for every request');
          if (typeof answer === 'function') answer = await answer();
          const earlier = arrived(kind).get(id);
          if ((answer === 'ok' || answer === 'unheard') && !earlier) world.submit(kind, id);
          if (answer === 'lost' || answer === 'unheard') throw TypeError('Failed to fetch');
          if (kind === 'open' && earlier && answer === 'ok') return Response.json({ error: 'This comparison was already saved.' }, { status: 409 });
          return typeof answer === 'number' ? Response.json({ error: 'Refused.' }, { status: answer }) : Response.json({ ok: true }, { status: 201 });
        },
      });
      choiceHandlers().runInContext(page);
      /** Choose A (0), B (1) or a tie (2). */
      tab.choose = async (choice, ...answers) => { tab.answers = answers; await vm.runInContext(`vote(${choice})`, page); tab.id = tab.trials.at(-1).id; return tab.id; };
      /** Press "Send again". */
      tab.sendAgain = async (...answers) => { assert.ok(tab.again, 'Send again is offered. ' + tab.message); tab.answers = answers; await tab.again(); };
      return tab;
    };
    browser.rows = section => JSON.parse(values.get(section) || '[]');
    browser.ids = section => browser.rows(section).map(row => row.id ?? row.context ?? row.recordId).sort();
    browser.save = (section, ...rows) => {
      const changed = new Map(rows.map(row => [row.id ?? row.context, row]));
      const kept = browser.rows(section).map(row => { const next = changed.get(row.id ?? row.context); changed.delete(row.id ?? row.context); return next ?? row; });
      values.set(section, JSON.stringify([...kept, ...changed.values()]));
    };
    browser.remove = (section, id) => values.set(section, JSON.stringify(browser.rows(section).filter(row => (row.id ?? row.context) !== id)));
    /** The results that wait for the listener because the server no longer has them, and the answer to that question. */
    browser.missing = () => sync.missingRows(localStorage).map(row => row.id).sort();
    /** The whole of what waits, as it is kept in the browser. */
    browser.waiting = () => JSON.parse(values.get('yinyang-sync-waiting-v1') ?? '{"trials":[],"reviews":[]}');
    browser.answer = keep => { sync.settleMissingRows(localStorage, browser.missing(), keep); return cache.moveMissingRowsLocked(localStorage).catch(() => {}); };
    /** The listening page hears that the server has this result. */
    browser.confirm = row => { sync.saveSentRow(localStorage, row); return cache.moveMissingRowsLocked(localStorage).catch(() => {}); };
    /** Press one button for one section in "Saved data and conflicts". */
    browser.resolve = async (section, label) => (await browser.review()).press(section, label);
    /** Open "Saved data and conflicts": its text, its buttons and the questions it asks. `answer` replies to a question. */
    browser.review = async (answer = () => true) => {
      const manager = conflictManager({ localStorage, locks, fetch: fetcher, confirm: answer, cache });
      await manager.ready;
      return manager;
    };
    await browser.open(path);
    return browser;
  };

  /** The account copy as a browser that has never synced would read it. */
  world.account = async () => {
    const row = await deps['@/lib/account-sync-state'].readAccountSync(DB, own);
    const values = row ? await deps['@/lib/account-sync-segments'].storedAccountValues(DB, own, row) : {};
    return { epoch: row?.epoch, revision: row?.revision, values, ids: section => JSON.parse(values[section] || '[]').map(item => item.id ?? item.context ?? item.recordId).sort() };
  };
  return world;
}

/** Mount the real conflict manager with a small stand-in for React and return a function that presses its buttons. */
function conflictManager({ localStorage, locks, fetch, confirm, cache }) {
  const hooks = [], effects = [];
  let index = 0;
  const jsx = (type, props) => ({ type, props: props || {} });
  const react = {
    useCallback: work => { const slot = index++; return hooks[slot] ??= work; },
    useState: initial => { const slot = index++; if (!(slot in hooks)) hooks[slot] = initial; return [hooks[slot], next => { hooks[slot] = typeof next === 'function' ? next(hooks[slot]) : next; }]; },
    useRef: initial => { const slot = index++; return hooks[slot] ??= { current: initial }; },
    useEffect: (work, keys) => { const slot = index++; if (!hooks[slot] || keys.some((key, at) => key !== hooks[slot][at])) { hooks[slot] = keys; effects.push(work); } },
  };
  const manager = load('site/components/account-sync-manager.tsx', {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' }, '@/components/account-device-status': { default: 'status' },
    '@/lib/account-sync-activity': { setAccountSyncActivity() {} }, '@/lib/account-sync-cache.mjs': cache, '@/lib/account-sync.mjs': sync,
    '@/lib/account-sync-transfer.mjs': transfer, '@/lib/saved-section-summary': summary, '@/lib/request-error': requestError,
  }, { fetch, localStorage, navigator: { locks }, setTimeout, clearTimeout, window: { confirm, dispatchEvent() {}, addEventListener() {}, removeEventListener() {} } });
  const render = () => { index = 0; const tree = manager.default({}); for (const work of effects.splice(0)) work(); return tree; };
  const walk = node => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(walk) : typeof node.type === 'function' ? walk(node.type(node.props)) : [node, ...walk(node.props?.children)];
  const text = node => node == null || typeof node === 'boolean' ? '' : typeof node !== 'object' ? String(node) : Array.isArray(node) ? node.map(text).join('') : text(typeof node.type === 'function' ? node.type(node.props) : node.props?.children);
  const until = async test => { for (let tries = 0; tries < 2000; tries++) { const found = test(render()); if (found) return found; await new Promise(resolve => setTimeout(resolve, 1)); } throw Error('The conflict manager did not answer: ' + text(render())); };
  render().props.onToggle({ currentTarget: { open: true } });
  const details = (tree, section) => walk(tree).filter(node => node.props.className === 'sync-saved-section' && text(node).startsWith(summary.savedSectionName(section)));
  const press = async (section, label) => {
    const button = await until(tree => details(tree, section).flatMap(walk).find(node => node.type === 'button' && text(node) === label && !node.props.disabled));
    button.props.onClick();
    const answer = await until(tree => walk(tree).find(node => node.type === 'p' && (node.props.role === 'status' || node.props.role === 'alert')));
    assert.equal(answer.props.role, 'status', text(answer));
  };
  const ready = until(tree => details(tree, '').length && walk(tree).some(node => node.type === 'button' && text(node) === 'Reload saved copies' && !node.props.disabled));
  return {
    ready, press, text: section => details(render(), section).map(text).join(''),
    buttons: section => details(render(), section).flatMap(walk).filter(node => node.type === 'button').map(text),
    click: (section, label) => details(render(), section).flatMap(walk).find(node => node.type === 'button' && text(node) === label).props.onClick(),
    message: () => walk(render()).filter(node => node.type === 'p' && node.props.role).map(text).join(' '),
  };
}
