import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

// Minimal browser globals: storage, events and the root element the shell marks for reduced motion.
const store = new Map();
let storageBroken = false;
globalThis.localStorage = {
  getItem: key => { if (storageBroken) throw Error('denied'); return store.has(key) ? store.get(key) : null; },
  setItem: (key, value) => { if (storageBroken) throw Error('denied'); store.set(key, String(value)); },
};
const listeners = new Map();
globalThis.window = {
  addEventListener: (type, fn) => listeners.set(type, [...(listeners.get(type) || []), fn]),
  removeEventListener: (type, fn) => listeners.set(type, (listeners.get(type) || []).filter(item => item !== fn)),
  dispatchEvent: event => { for (const fn of listeners.get(event.type) || []) fn(event); return true; },
};
globalThis.document = { documentElement: { dataset: {} } };
// The browser's own light or dark setting.
let systemLight = false;
const systemListeners = new Set();
globalThis.matchMedia = query => {
  assert.equal(query, '(prefers-color-scheme: light)');
  return { get matches() { return systemLight; }, addEventListener: (_, fn) => systemListeners.add(fn), removeEventListener: (_, fn) => systemListeners.delete(fn) };
};

const prefs = await import('../../../site/lib/display-preferences.ts');
const KEY = 'yinyang-display-preferences';
const defaults = { motion: 'auto', welcomeFlights: false, singleKeyShortcuts: true, shortcutScope: 'everywhere', siteTheme: 'system', monoGround: 'black' };

assert.deepEqual(prefs.readDisplayPreferences(), defaults, 'motion and shortcuts start on; flying artwork starts off');
store.set(KEY, '{not json');
assert.deepEqual(prefs.readDisplayPreferences(), defaults, 'corrupt storage falls back to defaults');
store.set(KEY, JSON.stringify({ motion: 'sideways', singleKeyShortcuts: 'no', welcomeFlights: 'true', siteTheme: 'sepia' }));
assert.deepEqual(prefs.readDisplayPreferences(), defaults, 'unrecognized values fall back to the defaults');
store.set(KEY, JSON.stringify({ shortcutScope: 'player' }));assert.equal(prefs.readDisplayPreferences().shortcutScope, 'player');store.set(KEY, JSON.stringify({ shortcutScope: 'off' }));assert.equal(prefs.readDisplayPreferences().shortcutScope, 'off');store.set(KEY, JSON.stringify({ shortcutScope: 'bogus' }));assert.equal(prefs.readDisplayPreferences().shortcutScope, 'everywhere');store.delete(KEY);
store.set(KEY, JSON.stringify({ navigation: 'topbar' }));assert.deepEqual(prefs.readDisplayPreferences(), defaults, 'the retired sidebar/top bar choice is ignored');
store.delete(KEY);

let notified = 0;
const stop = prefs.subscribeDisplayPreferences(() => notified++);
prefs.writeDisplayPreferences({ motion: 'reduced' });
assert.equal(document.documentElement.dataset.motion, 'reduced', 'pausing motion marks the root element');
assert.deepEqual(JSON.parse(store.get(KEY)), { ...defaults, motion: 'reduced' }, 'writes merge with existing choices');
prefs.writeDisplayPreferences({ singleKeyShortcuts: false });
assert.deepEqual(prefs.readDisplayPreferences(), { ...defaults, motion: 'reduced', singleKeyShortcuts: false }, 'second choice keeps the first');
prefs.writeDisplayPreferences({ motion: 'auto' });
assert.equal('motion' in document.documentElement.dataset, false, 'resuming motion removes the root marker');
assert.equal(notified, 3, 'each write notifies subscribers in this tab');
stop();
prefs.writeDisplayPreferences({ motion: 'auto' });
assert.equal(notified, 3, 'unsubscribed listeners are not called');

prefs.writeDisplayPreferences({ welcomeFlights: true });
assert.equal(prefs.readDisplayPreferences().welcomeFlights, true, 'a saved choice to show carpets is retained');
prefs.writeDisplayPreferences({ welcomeFlights: false });
assert.equal(prefs.readDisplayPreferences().welcomeFlights, false, 'the flying-artwork choice persists');
assert.equal(prefs.readDisplayPreferences().motion, 'auto', 'hiding the flying artwork leaves landscape motion on');
prefs.writeDisplayPreferences({ motion: 'reduced' });
assert.equal(prefs.readDisplayPreferences().welcomeFlights, false, 'motion changes preserve the flying-artwork choice');

storageBroken = true;
assert.doesNotThrow(() => prefs.writeDisplayPreferences({ motion: 'reduced' }), 'unavailable storage never breaks the page');
assert.equal(document.documentElement.dataset.motion, 'reduced', 'the current page still applies the choice without storage');
storageBroken = false;

const legacy = prefs.parseDisplayPreferences(JSON.stringify({ theme: 'light', motion: 'reduced', shortcutScope: 'player' }));
assert.deepEqual(legacy, { ...defaults, motion: 'reduced', shortcutScope: 'player' }, 'light choices saved under the retired key are ignored while motion and shortcuts are retained');
assert.equal('siteTheme' in document.documentElement.dataset, false, 'a dark browser leaves the root element unmarked');
prefs.writeDisplayPreferences({ siteTheme: 'light' });
assert.equal(document.documentElement.dataset.siteTheme, 'light', 'choosing the light theme marks the root element');
assert.equal(prefs.readDisplayPreferences().siteTheme, 'light', 'the light theme is a saved choice');
prefs.writeDisplayPreferences({ siteTheme: 'dark' });
assert.equal('siteTheme' in document.documentElement.dataset, false, 'choosing dark removes the root marker');
assert.equal(prefs.readDisplayPreferences().siteTheme, 'dark', 'dark is a saved choice too');
prefs.writeDisplayPreferences({ siteTheme: 'mono' });
assert.equal(document.documentElement.dataset.siteTheme, 'mono', 'choosing black and white marks the root element');
assert.equal(prefs.readDisplayPreferences().siteTheme, 'mono', 'black and white is a saved choice');
prefs.writeDisplayPreferences({ siteTheme: 'dark' });
assert.equal('siteTheme' in document.documentElement.dataset, false, 'returning to dark removes the root marker');

// Until a theme is chosen the site follows the browser. The early script and the page agree in every case.
const init = readFileSync(new URL('../../../public/theme-init.js', import.meta.url), 'utf8');
const pairing = readFileSync(new URL('../../../site/lib/browser-pairing.mjs', import.meta.url), 'utf8').match(/<script nonce="\$\{nonce\}">(let t;.*?)<\/script>/)[1];
const shown = () => document.documentElement.dataset.siteTheme ?? 'dark';
for (const [saved, light, expected] of [
  [undefined, false, 'dark'], [undefined, true, 'light'], ['system', true, 'light'], ['system', false, 'dark'], ['sepia', true, 'light'],
  ['dark', true, 'dark'], ['light', false, 'light'], ['mono', true, 'mono'], ['mono', false, 'mono'],
]) {
  systemLight = light; store.set(KEY, JSON.stringify(saved ? { siteTheme: saved } : { motion: 'auto' }));
  document.documentElement.dataset = {}; prefs.applyThemePreference(prefs.readDisplayPreferences().siteTheme);
  assert.equal(shown(), expected, `saved ${saved}, browser ${light ? 'light' : 'dark'}`);
  for (const [name, code] of [['early theme script', init], ['browser linking page', pairing]]) {
    document.documentElement.dataset = {}; vm.runInNewContext(code, { document, localStorage, matchMedia, JSON });
    assert.equal(shown(), expected, `${name}: saved ${saved}, browser ${light ? 'light' : 'dark'}`);
  }
}
// Mono's background is a second choice that only Mono shows.
const ground = () => document.documentElement.dataset.monoGround ?? 'black';
for (const [siteTheme, monoGround, expected] of [['mono', 'white', 'white'], ['mono', 'black', 'black'], ['mono', undefined, 'black'], ['mono', 'pink', 'black'], ['dark', 'white', 'black'], ['light', 'white', 'black'], ['system', 'white', 'black']]) {
  store.set(KEY, JSON.stringify({ siteTheme, monoGround })); const saved = prefs.readDisplayPreferences();
  document.documentElement.dataset = {}; prefs.applyThemePreference(saved.siteTheme, saved.monoGround);
  assert.equal(ground(), expected, `the page: ${siteTheme} on ${monoGround}`);
  document.documentElement.dataset = {}; vm.runInNewContext(init, { document, localStorage, matchMedia, JSON });
  assert.equal(ground(), expected, `early theme script: ${siteTheme} on ${monoGround}`);
}
prefs.writeDisplayPreferences({ siteTheme: 'mono', monoGround: 'white' }); assert.equal(ground(), 'white', 'choosing the white background marks the root element');
prefs.writeDisplayPreferences({ siteTheme: 'dark' }); assert.equal(ground(), 'black', 'another theme removes the marker');
prefs.writeDisplayPreferences({ siteTheme: 'mono' }); assert.equal(ground(), 'white', 'the background is remembered when Mono comes back');
// The bar of a phone browser: one color, the same from the early script and from the page.
for (const [siteTheme, monoGround] of [['dark'], ['light'], ['mono'], ['mono', 'white']]) {
  store.set(KEY, JSON.stringify({ siteTheme, monoGround }));
  const [page, early] = [() => prefs.applyThemePreference(siteTheme, monoGround), () => vm.runInNewContext(init, { document, localStorage, matchMedia, JSON })].map(run => {
    const metas = [], add = node => metas.push(node);
    Object.assign(document, { head: { querySelector: () => metas[0] ?? null, append: add, appendChild: add }, createElement: () => ({}) }); document.documentElement.dataset = {};
    run(); return metas.map(({ name, content }) => `${name} ${content}`);
  });
  assert.equal(page.length, 1); assert.match(page[0], /^theme-color #[0-9a-f]{6}$/); assert.deepEqual(early, page, `${siteTheme} ${monoGround ?? ''}: the browser bar`);
}
delete document.head; delete document.createElement;
systemLight = true; storageBroken = true; document.documentElement.dataset = {};
vm.runInNewContext(init, { document, localStorage, matchMedia, JSON });
assert.equal(shown(), 'light', 'the browser setting still applies when storage is blocked');
storageBroken = false;
for (const motion of ['reduced', 'auto', undefined]) {
  store.set(KEY, JSON.stringify({ motion })); document.documentElement.dataset = {}; vm.runInNewContext(init, { document, localStorage, matchMedia, JSON });
  assert.equal(document.documentElement.dataset.motion, motion === 'reduced' ? 'reduced' : undefined, `early script: motion ${motion}`);
}
store.delete(KEY); prefs.writeDisplayPreferences({ motion: 'reduced' });
assert.equal(prefs.readDisplayPreferences().siteTheme, 'system', 'changing another setting does not pick a theme');
let switched = 0;
const stopSystem = prefs.watchSystemTheme(() => switched++);
for (const fn of systemListeners) fn();
stopSystem();
assert.equal(switched, 1); assert.equal(systemListeners.size, 0, 'the page follows the browser while it is open');
// Every kind of page follows Settings, other tabs and the browser: the frame, shared shootouts and embeds alike.
function load(path, deps) {
  const exports = {}, code = ts.transpileModule(readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, require: id => { if (id in deps) return deps[id]; assert.ok(id.startsWith('@/components/'), `unexpected import ${id}`); return { default() {} }; } });
  return exports;
}
let unfollow;
const followed = load('site/lib/use-display-preferences.ts', { react: { useEffect: effect => { unfollow = effect(); } }, '@/lib/display-preferences': prefs });
for (const pathname of ['/', '/eq-compare', '/share-shootout', '/s/abc123', '/embed/abc123']) {
  let calls = 0;
  const jsx = () => null, chrome = load('site/components/site-chrome.tsx', {
    'react/jsx-runtime': { jsx, jsxs: jsx }, 'next/dynamic': { default: jsx }, 'next/navigation': { usePathname: () => pathname }, '@/lib/blind-eq': { BLIND_EQ_COMPARE_PATH: '/eq-compare' },
    '@/lib/use-display-preferences': { useDisplayPreferences() { calls++; followed.useDisplayPreferences(); } },
  }).default;
  systemLight = false; store.set(KEY, JSON.stringify({ motion: 'reduced' })); document.documentElement.dataset = {}; chrome({});
  assert.equal(calls, 1, `${pathname} follows Settings once`); assert.equal(document.documentElement.dataset.motion, 'reduced', `${pathname} pauses motion`);
  systemLight = true; for (const fn of systemListeners) fn();
  assert.equal(shown(), 'light', `${pathname} follows the browser`);
  store.set(KEY, JSON.stringify({ siteTheme: 'mono' })); window.dispatchEvent({ type: 'storage', key: KEY });
  assert.equal(shown(), 'mono', `${pathname} follows another tab`); assert.equal(document.documentElement.dataset.motion, undefined, `${pathname} moves again`);
  unfollow(); assert.equal(systemListeners.size, 0, `${pathname} stops listening`); assert.equal(listeners.get('storage').length, 0);
}
systemLight = false; prefs.writeDisplayPreferences({ siteTheme: 'dark', motion: 'auto' });

// Display preferences are per-browser: they must not enter account Sync.
const { ACCOUNT_SYNC_KEYS } = await import('../../../site/lib/account-sync.mjs');
assert.equal(ACCOUNT_SYNC_KEYS.includes(KEY), false, 'display preferences are excluded from account Sync');

// The playback handler only suppresses letter/number shortcuts; Space and arrows are handled before the check.
const panel = readFileSync(new URL('../../../site/components/use-music-engine.tsx', import.meta.url), 'utf8');
const handler = panel.slice(panel.indexOf('const handlePlaybackShortcut'), panel.indexOf('event.preventDefault(); event.stopPropagation();', panel.indexOf('const handlePlaybackShortcut')));
assert.match(handler, /singleKey: preferences\.singleKeyShortcuts/, 'letter/number shortcuts honor the preference');assert.match(handler, /scope: preferences\.shortcutScope/, 'the scope preference reaches the decision');
assert.ok(handler.includes('toggleWithSpace(event); return;'), 'Space playback is handled before letter shortcuts');

console.log('Display preference checks passed.');
