import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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

const prefs = await import('../../../site/lib/display-preferences.ts');
const KEY = 'yinyang-display-preferences';
const defaults = { motion: 'auto', welcomeFlights: false, singleKeyShortcuts: true, shortcutScope: 'everywhere', siteTheme: 'dark' };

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
assert.equal('siteTheme' in document.documentElement.dataset, false, 'the dark default leaves the root element unmarked');
prefs.writeDisplayPreferences({ siteTheme: 'light' });
assert.equal(document.documentElement.dataset.siteTheme, 'light', 'choosing the light theme marks the root element');
assert.equal(prefs.readDisplayPreferences().siteTheme, 'light', 'the light theme is a saved choice');
prefs.writeDisplayPreferences({ siteTheme: 'dark' });
assert.equal('siteTheme' in document.documentElement.dataset, false, 'choosing dark removes the root marker');
const init = readFileSync(new URL('../../../public/theme-init.js', import.meta.url), 'utf8');
assert.ok(init.includes("'yinyang-display-preferences'".replaceAll("'", '"')) && init.includes('.siteTheme;') && init.includes('theme === "light" || theme === "mono"'), 'the early theme script reads the same saved choice');
prefs.writeDisplayPreferences({ siteTheme: 'mono' });
assert.equal(document.documentElement.dataset.siteTheme, 'mono', 'choosing black and white marks the root element');
assert.equal(prefs.readDisplayPreferences().siteTheme, 'mono', 'black and white is a saved choice');
prefs.writeDisplayPreferences({ siteTheme: 'dark' });
assert.equal('siteTheme' in document.documentElement.dataset, false, 'returning to dark removes the root marker');

// Display preferences are per-browser: they must not enter account Sync.
const { ACCOUNT_SYNC_KEYS } = await import('../../../site/lib/account-sync.mjs');
assert.equal(ACCOUNT_SYNC_KEYS.includes(KEY), false, 'display preferences are excluded from account Sync');

// The playback handler only suppresses letter/number shortcuts; Space and arrows are handled before the check.
const panel = readFileSync(new URL('../../../site/components/use-music-engine.tsx', import.meta.url), 'utf8');
const handler = panel.slice(panel.indexOf('const handlePlaybackShortcut'), panel.indexOf('event.preventDefault(); event.stopPropagation();', panel.indexOf('const handlePlaybackShortcut')));
assert.match(handler, /singleKey: preferences\.singleKeyShortcuts/, 'letter/number shortcuts honor the preference');assert.match(handler, /scope: preferences\.shortcutScope/, 'the scope preference reaches the decision');
assert.ok(handler.includes('toggleWithSpace(event); return;'), 'Space playback is handled before letter shortcuts');

console.log('Display preference checks passed.');
