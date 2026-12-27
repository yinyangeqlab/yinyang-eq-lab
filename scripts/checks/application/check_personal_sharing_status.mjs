// When the sharing status asks the server again, and what it says when the answer is no answer. The real component with a
// stand-in for React and the browser. No network.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import * as dataChoices from '../../../site/lib/data-choices.ts';
import ts from 'typescript';

const FALLBACK = 'Could not load saved sharing choices.', SHARING = 'yinyang-sharing-event';
const source = ts.transpileModule(readFileSync('site/components/personal-sharing-status.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const settle = () => new Promise(resolve => setTimeout(resolve, 0));
const json = (body, ok = true) => ({ ok, json: async () => body });
const html = ok => ({ ok, json: async () => JSON.parse('<!DOCTYPE html>') });
const shared = () => json({ enabled: true, token: 'made-up' });

async function openBox({ answer = shared, declined = false } = {}) {
  const box = { answer, declined, requests: 0, research: [], community: [] };
  const listeners = new Map(), states = [], effects = [], exports = {};
  const window = {
    addEventListener: (type, work) => listeners.set(type, [...listeners.get(type) ?? [], work]),
    removeEventListener: (type, work) => listeners.set(type, (listeners.get(type) ?? []).filter(item => item !== work)),
  };
  const deps = {
    react: {
      useState: first => { const at = states.push(first) - 1; return [first, value => { states[at] = value; }]; },
      useRef: current => ({ current }), useCallback: work => work, useEffect: work => effects.push(work),
    },
    'react/jsx-runtime': { jsx: () => null, jsxs: () => null },
    '@/lib/sharing-choice': { sharingDeclined: () => box.declined },
    '@/lib/data-choices': dataChoices,
    '@/lib/personal-sharing-notice': { personalSharingLabel: (a, b) => a && b ? 'On' : a || b ? 'Partly enabled' : 'Off' },
  };
  vm.runInNewContext(source, {
    exports, window, encodeURIComponent, require: name => { assert.ok(name in deps, name); return deps[name]; },
    fetch: async url => { box.requests++; return box.answer(url); },
  });
  exports.default({ onResearchChange: value => box.research.push(value), onCommunityChange: value => box.community.push(value) });
  const cleanups = effects.map(work => work());
  await settle();
  return Object.assign(box, {
    status: () => states[0], error: () => states[1],
    listening: () => [...listeners.values()].flat().length,
    leave: () => cleanups.forEach(work => work?.()),
    /** How many requests one event causes. */
    async send(type, detail = {}) {
      const before = box.requests;
      for (const work of listeners.get(type) ?? []) work({ type, ...detail });
      await settle();
      return box.requests - before;
    },
  });
}

{
  const box = await openBox();
  assert.deepEqual([box.requests, box.status()], [2, 'On'], 'Opening asks once for each choice');
  for (const key of ['yinyang-account-sync', 'target-lab-trials', 'yinyang-display-preferences'])
    assert.equal(await box.send('storage', { key, newValue: '1' }), 0, `${key} in another tab asks nothing`);
  assert.equal(await box.send('storage', { key: SHARING, newValue: 'kept:1' }), 0, 'PrivacyEvents answers this one with yinyang-data-changed');
  assert.equal(await box.send('yinyang-data-changed'), 2);
  assert.equal(await box.send('focus'), 2);

  // Permission taken away in another tab: the signal is written and removed at once, which is two events.
  box.answer = () => json({ enabled: false, token: null });
  assert.equal(await box.send('storage', { key: SHARING, newValue: 'changed' }), 2);
  assert.equal(await box.send('storage', { key: SHARING, newValue: null }), 0);
  assert.equal(box.status(), 'Off');
  assert.equal(box.research.at(-1).enabled || box.community.at(-1).enabled, false, 'Nothing more is shared');
  assert.equal(await box.send('storage', { key: null, newValue: null }), 2, 'Cleared storage is checked');

  box.leave();
  assert.equal(box.listening(), 0, 'Nothing listens after the page is left');
}

for (const [name, answer, message] of [
  ['an error page', () => html(false), FALLBACK],
  ['a sign-in page instead of the choices', () => html(true), FALLBACK],
  ['no connection', async () => { throw new TypeError('Failed to fetch'); }, FALLBACK],
  ['an error without words', () => json({}, false), FALLBACK],
  ['words from the site', () => json({ error: 'Sign in first.' }, false), 'Sign in first.'],
  ['one good answer and one error page', url => url.includes('community') ? html(false) : shared(), FALLBACK],
]) {
  const box = await openBox({ answer });
  assert.deepEqual([box.status(), box.error()], ['Unavailable', message], name);
  for (const choice of [box.research.at(-1), box.community.at(-1)])
    assert.deepEqual([choice.enabled, choice.token, choice.state], [false, null, 'unavailable'], `${name}: nothing is shared`);
  box.answer = shared;
  await box.send('focus');
  assert.deepEqual([box.status(), box.error()], ['On', ''], `${name}: the message goes once it works again`);
}
{
  const box = await openBox({ answer: () => html(false), declined: true });
  assert.deepEqual([box.status(), box.error(), box.research.at(-1).state], ['Off', '', 'ready'], 'Someone who said no is not held up');
}
console.log('PASS sharing status: asks again only for a permission change, cleared storage, new data and focus; plain words and nothing shared when the answer cannot be read.');
