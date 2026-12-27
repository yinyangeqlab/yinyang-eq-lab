// What an open tab does when another tab changes a name, a permission or the saved data. The real PrivacyEvents component and
// activity contract with a stand-in for the browser. No network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const MONITORING = 'yinyang-activity-monitoring', SHARING = 'yinyang-sharing-event', DECLINED = 'yinyang-sharing-declined';
function load(file, deps, globals) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { exports, require: name => { assert.ok(name in deps, name); return deps[name]; }, crypto, Event, CustomEvent, ...globals });
  return exports;
}
function openTab({ path = '/', status = 200, saved = { [MONITORING]: 'true' } } = {}) {
  const tab = { reloads: 0, refreshed: 0, visited: [], forgotten: 0, requests: 0, values: new Map(Object.entries(saved)), timers: [], channels: new Map() };
  const target = () => {
    const listeners = new Map();
    return {
      addEventListener: (type, work) => listeners.set(type, [...listeners.get(type) ?? [], work]),
      removeEventListener: (type, work) => listeners.set(type, (listeners.get(type) ?? []).filter(item => item !== work)),
      dispatchEvent: event => { for (const work of listeners.get(event.type) ?? []) work(event); },
    };
  };
  const storage = { getItem: key => tab.values.get(key) ?? null, setItem: (key, value) => tab.values.set(key, value), removeItem: key => tab.values.delete(key) };
  const contract = load('site/lib/activity-contract.ts', {}, {}), cleanups = [];
  const document = { ...target(), visibilityState: 'visible' };
  const window = {
    ...target(), location: { reload: () => tab.reloads++, replace: url => tab.visited.push(url) },
    setTimeout: work => tab.timers.push(work), clearTimeout: id => { if (id) tab.timers[id - 1] = null; }, setInterval: () => 1, clearInterval() {},
  };
  const sharing = load('site/lib/sharing-choice.ts', { '@/lib/vote-data-notice': { VOTE_DATA_NOTICE_VERSION: 'notice' } }, { window, localStorage: storage });
  window.addEventListener('yinyang-data-changed', () => tab.refreshed++);
  class BroadcastChannel { constructor(name) { tab.channels.set(name, this); } close() {} }
  const component = load('site/components/privacy-events.tsx', {
    react: { useEffect: work => cleanups.push(work()) }, 'next/navigation': { usePathname: () => path },
    '@/lib/browser-navigation': { navigateFresh: url => tab.visited.push(url) }, '@/lib/tab-memory': { forgetTab: () => tab.forgotten++ }, '@/lib/activity-contract': contract, '@/lib/sharing-choice': sharing,
  }, { window, document, BroadcastChannel, localStorage: storage, sessionStorage: storage, fetch: async () => { tab.requests++; return { status }; } });
  component.default();
  return Object.assign(tab, {
    contract, document,
    // As in use-running-test.ts: the screen reports its phase, then announces the starts and ends.
    report: (phase, mode) => { for (const eventType of contract.reportComparison(phase, mode)) window.dispatchEvent(new CustomEvent('yinyang-activity', { detail: { eventType } })); },
    declined: value => value ? tab.values.set(DECLINED, 'notice') : tab.values.delete(DECLINED),
    stored: (key, newValue) => window.dispatchEvent({ type: 'storage', key, newValue }),
    show: visible => { document.visibilityState = visible ? 'visible' : 'hidden'; document.dispatchEvent({ type: 'visibilitychange' }); },
    runTimers: () => { for (const work of tab.timers.splice(0)) work?.(); },
    leave: () => cleanups.forEach(work => work?.()),
  });
}

{
  const tab = openTab();
  tab.stored(SHARING, 'kept:1');
  assert.deepEqual([tab.reloads, tab.refreshed], [0, 1], 'A new name or a single deletion only refreshes the tab');
  tab.stored(SHARING, null);
  assert.deepEqual([tab.reloads, tab.refreshed], [0, 1]);
  tab.stored(SHARING, 'any other value');
  assert.equal(tab.reloads, 1, 'After any other change the tab starts again at once');
}

{
  // A permission was changed while this tab shares its answers: it starts again before it can send another one.
  for (const withdrawn of [true, false]) {
    const tab = openTab({ path: '/listen' });
    tab.report('running', 'open');
    tab.declined(withdrawn);
    tab.stored(SHARING, 'reduced');
    tab.report('none', null);
    assert.equal(tab.reloads, 1, 'An open round that shares restarts at once, and once only');
  }
}

for (const [name, pause] of [
  ['a sheet over the round', tab => tab.report('paused', 'open')],
  ['a hidden tab', tab => { tab.show(false); tab.report('paused', 'open'); }],
]) {
  // The round stays in this browser, so it sends nothing and can end first.
  const tab = openTab({ path: '/listen', saved: { [DECLINED]: 'notice' } });
  tab.report('running', 'open');
  pause(tab);
  tab.stored(SHARING, 'granted');
  tab.runTimers();
  assert.equal(tab.reloads, 0, name + ' does not end the round');
  tab.show(true);
  tab.report('running', 'open');
  tab.runTimers();
  tab.stored(SHARING, 'kept:1');
  assert.deepEqual([tab.reloads, tab.refreshed], [0, 1], name + ': the round goes on');
  tab.report('none', null);
  tab.report('none', null);
  assert.equal(tab.reloads, 1, name + ': then it applies, once');
}

{
  // A round that stays in this browser has no server trial. After a yes elsewhere it ends as it began.
  const tab = openTab({ path: '/listen', saved: { [DECLINED]: 'notice' } });
  tab.report('running', 'blind');
  tab.declined(false);
  tab.stored(SHARING, 'granted');
  assert.equal(tab.reloads, 0, 'The round can still be answered');
  tab.report('none', null);
  assert.equal(tab.reloads, 1);
}

{
  // A sheet or a hidden tab without a started round holds nothing back.
  const tab = openTab({ path: '/listen' });
  tab.contract.registerComparisonReporter();
  tab.show(false);
  tab.report('paused', 'blind');
  tab.stored(SHARING, 'reduced');
  assert.equal(tab.reloads, 1);
}

{
  // Monitoring was switched off elsewhere: one refused event, then nothing. The key comes back from the account's choice.
  const tab = openTab({ status: 403 });
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.deepEqual([tab.requests, tab.values.has(MONITORING)], [1, false]);
  tab.show(false); tab.show(true);
  assert.equal(tab.requests, 1, 'No more refused events');
  for (const status of [200, 401, 503]) {
    const other = openTab({ status });
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(other.values.get(MONITORING), 'true', `Status ${status} says nothing about the choice`);
  }
}

{
  // Clearing the saved data sends every tab to My Data, the acting one too, and no tab writes old data back.
  const tab = openTab({ path: '/listen' });
  tab.contract.registerComparisonReporter();
  tab.report('running', 'blind');
  tab.channels.get('yinyang-privacy-erasure').onmessage();
  tab.stored('yinyang-erasure-event', '1');
  tab.stored(SHARING, 'reduced');
  tab.report('none', null);
  assert.deepEqual([tab.visited, tab.forgotten, tab.reloads], [['/my-data?browser-cleared=1'], 1, 0]);
}

{
  const tab = openTab();
  tab.leave();
  tab.stored(SHARING, 'reduced'); tab.runTimers();
  assert.equal(tab.reloads, 0, 'Nothing is left behind');
}

// A new username, a deleted result and withdrawn ranked scores do not restart other tabs.
for (const [file, call] of [['components/listener-name', 1], ['components/comparison-data-actions', 1], ['components/ranked-challenge-scores', 1], ['app/my-data/page', 1]])
  assert.equal(readFileSync(`site/${file}.tsx`, 'utf8').split('notifySharingChoicesChanged(true)').length - 1, call, file);
console.log('PASS other tabs: names and single deletions refresh, a round that shares restarts at once after a permission change and one that stays in the browser ends first, a refused activity event stops sending, and clearing the saved data reaches every tab.');
