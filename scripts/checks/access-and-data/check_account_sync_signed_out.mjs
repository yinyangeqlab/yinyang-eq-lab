import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

// Runs the real automatic-sync effect with stubbed transport. A browser with no sign of a Sync account must not send the
// account check from ordinary pages (the server refuses it with 401, which browsers log as an error), while sign-in and
// Sync pages, "Sync now" and permission changes still check, and browsers that synced before keep checking everywhere.
const source = readFileSync('site/components/account-auto-sync.tsx', 'utf8');
const ast = ts.createSourceFile('client.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let effect;
(function visit(node) { if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useEffect') effect = node.arguments[0].getText(ast); ts.forEachChild(node, visit); })(ast);
assert.ok(effect, 'automatic sync effect found');
const compiled = ts.transpileModule('const run=' + effect + ';run();', { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

const KNOWN = 'yinyang-account-sync-known', LAST_POLL = 'yinyang-account-sync-last-poll';
const remote = { epoch: 'e1', revision: 1, initialized: true, enabled: true, segmented: true, values: { 'target-lab-trials': '[]' }, accountKey: 'k', sections: {}, protectedAccount: true };
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function browser({ stored = {}, base = null } = {}) {
  const values = new Map([['target-lab-trials', '[]'], ...Object.entries(stored)]);
  const storage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, String(v)), removeItem: k => values.delete(k) };
  const state = { clock: 1_000_000_000_000, signedIn: false, reads: 0, base };
  const TestDate = class extends Date { static now() { return state.clock; } };
  function mount(pathname) {
    const handlers = new Map();
    const add = (type, fn) => handlers.set(type, [...(handlers.get(type) || []), fn]);
    let timer;
    const doc = { visibilityState: 'visible', addEventListener: add, removeEventListener() {} };
    const win = { dispatchEvent() {}, setInterval(fn) { timer = fn; return 1; }, clearInterval() {}, addEventListener: add, removeEventListener() {} };
    vm.runInContext(compiled, vm.createContext({
      pathname, Date: TestDate, localStorage: storage, document: doc, window: win, Event, Math, JSON, Number, Promise, Error, console, String,
      navigator: { locks: { request: async (_name, work) => work() } },
      same: sameJson,
      setStatus() {}, setConflicts() {}, setRefresh() {}, setAccountSyncActivity() {},
      readSyncBase: async () => state.base, writeSyncBase: async (_storage, saved) => { state.base = { ...saved }; },
      captureAccountValues: () => ({ 'target-lab-trials': values.get('target-lab-trials') }),
      applyAccountValues() {}, validateAccountValues() {}, mergeAccountValues: (_b, local) => ({ values: local, conflicts: [] }),
      accountDataDigest: async () => 'digest',
      readAccountState: async () => {
        state.reads++;
        if (!state.signedIn) throw Object.assign(Error('Sign in required.'), { status: 401 });
        return { ...remote };
      },
      writeAccountState: async () => remote,
      fetch: async () => ({ ok: true, json: async () => ({}) }),
    }));
    const fire = type => Promise.all((handlers.get(type) || []).map(fn => fn()));
    return { tick: () => timer(), fire };
  }
  return { state, values, mount };
}
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(resolve => setTimeout(resolve, 1)); };
const later = (b, ms = 31_000) => { b.state.clock += ms; };

// A first-time, signed-out visitor sends nothing from ordinary pages, even after focus, data events and the interval.
let b = browser();
for (const path of ['/', '/shootout', '/music-library', '/miscellaneous']) { b.mount(path); await settle(); }
let page = b.mount('/');
later(b, 70_000); await page.fire('focus'); await page.fire('yinyang-data-changed'); page.tick(); await settle();
assert.equal(b.state.reads, 0, 'ordinary pages send no account check for a browser with no sign of a Sync account');
assert.equal(b.values.get(KNOWN), undefined, 'no hint is recorded without a check');

// Sign-in and Sync pages always check, so a refused check is still possible there; it records that this browser is signed out.
b.mount('/account-sync'); await settle();
assert.equal(b.state.reads, 1, 'the Sync page checks');
assert.equal(b.values.get(KNOWN), 'false', 'a refused check records that this browser has no Sync account');
later(b); page = b.mount('/'); await settle(); page.tick(); await settle();
assert.equal(b.state.reads, 1, 'after a refusal, ordinary pages stay quiet');

// "Sync now" and permission changes check from any page.
await page.fire('yinyang-sync-check-now'); await settle();
assert.equal(b.state.reads, 2, '"Sync now" checks from an ordinary page');
later(b); await page.fire('yinyang-sync-permission-changed'); await settle();
assert.equal(b.state.reads, 3, 'a permission change checks from an ordinary page');

// Signing in lands on a Sync page; its successful check lets ordinary pages check again.
b.state.signedIn = true; later(b); b.mount('/sync'); await settle();
assert.equal(b.state.reads, 4, 'the sign-in landing page checks');
assert.equal(b.values.get(KNOWN), 'true', 'a successful check records the Sync account');
later(b); b.mount('/'); await settle();
assert.equal(b.state.reads, 5, 'ordinary pages check once this browser has reached its account');

// Signing out again: the next ordinary-page check is refused once, then ordinary pages stay quiet.
b.state.signedIn = false; later(b); b.mount('/shootout'); await settle();
assert.equal(b.state.reads, 6, 'a known browser still checks, so it notices being signed out');
assert.equal(b.values.get(KNOWN), 'false');
later(b); b.mount('/'); await settle(); later(b); b.mount('/music-library'); await settle();
assert.equal(b.state.reads, 6, 'ordinary pages stay quiet after the refusal');

// Browsers that synced before this hint existed keep checking: an earlier successful check or saved sync state counts.
b = browser({ stored: { [LAST_POLL]: String(1_000_000_000_000 - 120_000) } }); b.state.signedIn = true;
b.mount('/'); await settle();
assert.equal(b.state.reads, 1, 'a browser with an earlier successful check keeps checking from ordinary pages');
assert.equal(b.values.get(KNOWN), 'true');
b = browser({ base: { epoch: 'e1', revision: 1, accountKey: 'k', values: { ...remote.values } } }); b.state.signedIn = true;
b.mount('/'); await settle();
assert.equal(b.state.reads, 1, 'a browser with saved sync state keeps checking from ordinary pages');

// The hint is device-local: never copied into the account or merged between devices.
const { ACCOUNT_SYNC_KEYS } = await import('../../../site/lib/account-sync.mjs');
assert.equal(ACCOUNT_SYNC_KEYS.includes(KNOWN), false, KNOWN + ' is not account-synced');

console.log('Signed-out sync checks passed: no account check from ordinary pages without a Sync account, Sync pages and explicit actions still check, sign-in resumes checks, sign-out quiets them, and existing synced browsers keep checking.');
