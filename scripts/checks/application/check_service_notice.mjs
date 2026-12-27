// The admin's notice panel and the notice listeners see, by pressing their buttons: what is sent for each choice, that
// clearing never publishes again, and when a page shows, keeps, hides or asks for the notice.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as options from '../../../site/lib/maintenance-options.ts';
import * as duration from '../../../site/lib/notice-duration.ts';

const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const walk = node => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(walk) : [node, ...walk(node.props?.children)];
const text = node => node == null || typeof node === 'boolean' ? '' : typeof node !== 'object' ? String(node) : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);
const compile = file => ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;

/** Runs one component with a small stand-in for React. Effects run once, after the first render. */
async function mount(file, globals, modules = {}) {
  const cells = [], effects = []; let at = 0, started = false;
  const useState = first => { const n = at++; if (!(n in cells)) cells[n] = typeof first === 'function' ? first() : first; return [cells[n], value => { cells[n] = typeof value === 'function' ? value(cells[n]) : value; }]; };
  const react = { useState, useRef: current => useState({ current })[0], useCallback: work => work, useEffect: work => { if (!started) effects.push(work); } };
  const jsx = (type, props) => ({ type, props: props ?? {} }), exports = {};
  const known = { react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' }, '@/lib/maintenance-options': options, '@/lib/notice-duration': duration, 'lucide-react': new Proxy({}, { get: () => 'icon' }), ...modules };
  vm.runInNewContext(compile(file), { exports, require: name => { if (name.endsWith('.css')) return {}; assert.ok(name in known, name); return known[name]; }, Response, Request, URL, AbortSignal, Date, clearInterval() {}, ...globals });
  const render = () => { at = 0; return exports.default({}); };
  render(); started = true; for (const run of effects) run(); await settle();
  return render;
}

// The panel
for (const live of [false, true]) {
  const sent = [], stored = { id: 'made-up', active: live, message: 'Made up', pauseSubmissions: true, lockedFeatures: ['shootouts'], expiresAt: live ? Date.now() + 3_600_000 : null, enabled: false };
  const render = await mount('site/components/service-status-panel.tsx', {
    window: { setTimeout: () => 0, clearTimeout() {} },
    fetch: async (url, init) => { if (init?.method === 'POST') { sent.push(JSON.parse(init.body)); return Response.json({ ...stored, active: sent.at(-1).active }); } return Response.json(stored); },
  });
  const button = name => walk(render()).find(node => node.type === 'button' && name.test(text(node)));
  const press = async name => { sent.length = 0; button(name).props.onClick(); await settle(); assert.equal(sent.length, 1); return sent[0]; };
  const choose = value => walk(render()).find(node => node.type === 'input' && node.props.name === 'maintenance-duration' && node.props.value === value).props.onChange();
  assert.equal(button(/^Clear/).props.disabled, !live, 'only a live notice can be cleared');
  for (const [value, expected] of [['60', 60], ['120', 120], ['480', 480], ['1440', 1440]]) {
    choose(value);
    const { active, durationMinutes, indefinite, message, lockedFeatures, pauseSubmissions } = await press(/^Publish/);
    assert.deepEqual([active, durationMinutes, indefinite, pauseSubmissions, lockedFeatures], [true, expected, undefined, true, ['shootouts']]);
    if (live) assert.equal(message, 'Made up', 'the live text is in the form');
  }
  choose('indefinite');
  { const { active, durationMinutes, indefinite } = await press(/^Publish/); assert.deepEqual([active, durationMinutes, indefinite], [true, undefined, true]); }
  choose('custom');
  const days = walk(render()).filter(node => node.type === 'input' && node.props.type === 'number')[2];
  days.props.onChange({ target: { value: '7' } });
  const custom = (await press(/^Publish/)).durationMinutes; assert.ok(custom >= 7 * 1440, 'a week stays a week');
  // Publishing made the notice live, so it can be cleared now in both cases.
  assert.equal((await press(/^Clear/)).active, false, 'clearing does not publish again');
  assert.equal(button(/^Clear/).props.disabled, true);
}

// The notice on a page
{
  let state = { id: 'a', active: true, message: 'Made up notice', pauseSubmissions: false, lockedFeatures: [] }, asked = 0, hidden = false;
  const heard = {}, timers = [], storage = new Map();
  const window = {
    location: { href: 'https://example.test/', origin: 'https://example.test', reload() { throw Error('reloaded'); } },
    setInterval: work => { timers.push(work); return 1; }, addEventListener: (name, work) => { heard[name] = work; }, removeEventListener() {},
    fetch: async () => new Response('{}', { status: 429, headers: { 'Retry-After': '60' } }),
  };
  const render = await mount('site/components/service-warning.tsx', {
    window, document: { get visibilityState() { return hidden ? 'hidden' : 'visible'; }, addEventListener: (name, work) => { heard[name] = work; }, removeEventListener() {} },
    sessionStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    fetch: async () => { asked++; return Response.json(state); },
  }, { '@/lib/service-warning': await import('../../../site/lib/service-warning.ts') });
  const shown = () => render()?.props.warning ?? null, minute = async () => { timers[0](); await settle(); };
  assert.equal(shown().detail, 'Made up notice');
  hidden = true; const before = asked; await minute(); assert.equal(asked, before, 'a hidden tab asks nothing');
  hidden = false; heard.visibilitychange(); await settle(); assert.equal(asked, before + 1, 'and asks when it is seen again');
  render().props.onDismiss(); assert.equal(shown(), null); await minute(); assert.equal(shown(), null, 'a closed notice stays closed');
  state = { ...state, id: 'b' }; await minute(); assert.ok(shown(), 'a new publication shows again');
  state = { active: false }; await minute(); assert.equal(shown(), null, 'a notice that ended goes away');
  await window.fetch('https://elsewhere.test/api/votes'); assert.equal(shown(), null, 'another site says nothing about this one');
  await window.fetch('https://example.test/api/votes'); assert.ok(shown(), 'too many requests are explained');
  render().props.onDismiss(); assert.equal(shown(), null);
}
console.log('PASS site notice: every duration is sent as chosen, clearing never publishes again, and a page shows, closes, renews and removes the notice at the right time.');
