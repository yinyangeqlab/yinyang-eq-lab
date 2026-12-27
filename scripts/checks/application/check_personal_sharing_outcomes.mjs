// Personal sharing on the unified Listen screen: the Setup summary is built from both actual permissions, and each
// saved choice reports its own Private research and Community results without a late response overwriting a newer
// choice, a withdrawal or the other destination. Synthetic fixtures only; no network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { personalSharingSummary as summary, personalSubmissionTargets as targetsFor, sendPersonalSubmissions as send, settleSubmission, submissionOutcomeText as text } from '../../../site/lib/personal-contribution-status.ts';

const versions = { research: 'research-notice', community: 'community-notice' };
const on = token => ({ enabled: true, token, state: 'ready' }), off = { enabled: false, token: null, state: 'ready' };
const checking = { enabled: false, token: null, state: 'checking' }, unavailable = { enabled: false, token: null, state: 'unavailable' };

// 1. The summary names each permission when they differ, and says so when nothing can be sent.
const cases = [
  ['neither', off, off, 'off', ['Private research and Community off']],
  ['private only', on('r'), off, 'research', ['Private research on', 'Community off']],
  ['community only', off, on('c'), 'community', ['Private research off', 'Community on']],
  ['both', on('r'), on('c'), 'both', ['Private research and Community on']],
  ['loading', checking, checking, 'checking', ['Private research and Community checking…']],
  ['failed lookup', unavailable, unavailable, 'unavailable', ['Private research and Community unavailable']],
  ['one lookup failed', on('r'), unavailable, 'research', ['Private research on', 'Community unavailable']],
  ['enabled without token', { ...on('r'), token: null }, off, 'unavailable', ['Private research unavailable', 'Community off']],
];
for (const [name, research, community, kind, parts] of cases) {
  const result = summary(research, community);
  assert.equal(result.kind, kind, name); assert.deepEqual([...result.parts], parts, name);
}
assert.match(summary(off, on('c')).text, /sent to Community\./); assert.doesNotMatch(summary(off, on('c')).text, /Private research/);
assert.match(summary(on('r'), on('c')).text, /Private research and Community/);
assert.match(summary(on('r'), unavailable).text, /Community could not be checked/);
assert.match(summary(off, off).text, /this device only/);
// Practice, private test (the hidden layout account) and sample runs never read as "on".
const hidden = { ...on('r'), testOnly: true };
assert.equal(summary(hidden, on('c')).kind, 'test'); assert.equal(summary(on('r'), on('c'), { testOnly: true }).kind, 'test');
assert.match(summary(hidden, on('c')).text, /not sent to Private research or Community/);
assert.equal(summary(on('r'), on('c'), { practice: true }).kind, 'practice');
assert.equal(summary(on('r'), on('c'), { sample: true }).kind, 'sample');
for (const result of [summary(hidden, off), summary(on('r'), off, { practice: true })]) assert.ok(!result.parts.some(part => / on$/.test(part)));

// 2. Loading and a failed lookup come from the real permission loader the Setup sheet mounts.
const statusSource = fs.readFileSync('site/components/personal-sharing-status.tsx', 'utf8');
const ast = ts.createSourceFile('status.tsx', statusSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX); let loadCode;
(function visit(node) { if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'load') loadCode = node.initializer.arguments[0].getText(ast); ts.forEachChild(node, visit); })(ast);
assert.ok(loadCode, 'permission loader found');
const sandbox = { sharingDeclined: () => sandbox.declined === true, version: { current: 0 }, requests: [], research: [], community: [], Error, Promise, personalSharingLabel: () => 'label' };
sandbox.fetch = url => new Promise(resolve => sandbox.requests.push({ url, resolve }));
sandbox.onResearchChange = value => sandbox.research.push(value); sandbox.onCommunityChange = value => sandbox.community.push(value);
for (const key of ['Status', 'Error']) sandbox['set' + key] = () => {};
vm.createContext(sandbox); vm.runInContext(ts.transpileModule('var load=' + loadCode, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, sandbox);
const json = (body, ok = true) => ({ ok, json: async () => body });
let pending = sandbox.load();
assert.equal(summary(sandbox.research.at(-1), sandbox.community.at(-1)).kind, 'checking', 'loading reads as checking');
sandbox.requests[0].resolve(json({ enabled: false, token: null })); sandbox.requests[1].resolve(json({ enabled: true, token: 'c' })); await pending;
assert.deepEqual([...summary(sandbox.research.at(-1), sandbox.community.at(-1)).parts], ['Private research off', 'Community on']);
pending = sandbox.load(); sandbox.requests[2].resolve(json({ enabled: true, token: 'r' })); sandbox.requests[3].resolve(json({ error: 'Unavailable' }, false)); await pending;
assert.equal(summary(sandbox.research.at(-1), sandbox.community.at(-1)).kind, 'unavailable', 'a failed lookup fails closed');
assert.deepEqual(targetsFor(sandbox.research.at(-1), sandbox.community.at(-1), versions), [], 'nothing is sent after a failed lookup');
sandbox.declined = true; { const from = sandbox.requests.length; pending = sandbox.load(); sandbox.requests[from].resolve(json({ error: 'Unavailable' }, false)); sandbox.requests[from + 1].resolve(json({ error: 'Unavailable' }, false)); await pending; } sandbox.declined = false;
assert.equal(sandbox.research.at(-1).state, 'ready', 'a failed lookup does not hold up someone who chose not to share');
assert.equal(sandbox.research.at(-1).testOnly, false, 'their test can start');
assert.deepEqual(targetsFor(sandbox.research.at(-1), sandbox.community.at(-1), versions), [], 'and still sends nothing');

// 3. Eligible destinations follow each permission; test accounts send nothing.
const ids = targets => targets.map(target => target.destination);
assert.deepEqual(ids(targetsFor(off, off, versions)), []);
assert.deepEqual(ids(targetsFor(on('r'), off, versions)), ['research']);
assert.deepEqual(ids(targetsFor(off, on('c'), versions)), ['community']);
assert.deepEqual(ids(targetsFor(on('r'), on('c'), versions)), ['research', 'community']);
assert.deepEqual(ids(targetsFor(hidden, on('c'), versions)), []);
assert.deepEqual(ids(targetsFor(checking, on('c'), versions)), ['community']);

// 4. One success and one failure, in both completion orders, through the real sender.
function harness() {
  const state = { outcome: null, requests: [] };
  state.fetch = (url, options) => new Promise(resolve => state.requests.push({ url, body: JSON.parse(options.body), method: options.method, resolve }));
  state.update = change => { state.outcome = change(state.outcome); };
  return state;
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
for (const order of [['research', 'community'], ['community', 'research']]) {
  const h = harness(); let n = 0;
  const done = send(1, targetsFor(on('r'), on('c'), versions), { targetAId: 'a', targetBId: 'b', result: 'a' }, h.fetch, h.update, () => `id-${++n}`);
  assert.match(text(h.outcome), /^Choice saved on this device\. Sending to Private research and Community…$/);
  await tick();
  assert.deepEqual(h.requests.map(r => [r.method, r.url, r.body.consentToken, r.body.noticeVersion, r.body.targetAId]), [
    ['POST', '/api/personal-research', 'r', 'research-notice', 'a'], ['POST', '/api/community-preferences/personal', 'c', 'community-notice', 'a']]);
  const byName = { research: h.requests[0], community: h.requests[1] };
  for (const name of order) { byName[name].resolve(name === 'research' ? json({ ok: true }) : json({ error: 'Rate limited' }, false)); await tick(); }
  await done;
  assert.equal(text(h.outcome), 'Choice saved on this device. Private research: saved · Community: not saved (Rate limited). No automatic retry.', `order ${order}`);
}
// A network failure (fetch rejects) is reported by name too, and the other result stays visible.
{
  const h = harness();
  h.fetch = url => url.includes('community') ? Promise.reject(new Error('offline')) : Promise.resolve(json({ ok: true }));
  await send(4, targetsFor(on('r'), on('c'), versions), {}, h.fetch, h.update, () => 'id');
  assert.match(text(h.outcome), /Private research: saved · Community: not saved \(offline\)/);
}
// Single-destination choices name only that destination.
{
  const h = harness(); const done = send(2, targetsFor(off, on('c'), versions), {}, h.fetch, h.update, () => 'id'); await tick();
  assert.deepEqual(h.requests.map(r => r.url), ['/api/community-preferences/personal']);
  h.requests[0].resolve(json({ ok: true })); await done; assert.equal(text(h.outcome), 'Choice saved on this device. Community: saved.');
}
// No eligible destination: no request, no outcome line.
{ const h = harness(); await send(3, targetsFor(off, off, versions), {}, h.fetch, h.update, () => 'id'); assert.equal(h.requests.length, 0); assert.equal(text(h.outcome), ''); }

// 5. Responses to an older choice, or from before a withdrawal, never overwrite current feedback.
{
  const h = harness();
  const first = send(10, targetsFor(on('r'), on('c'), versions), {}, h.fetch, h.update, () => 'id'); await tick();
  const second = send(11, targetsFor(on('r'), off, versions), {}, h.fetch, h.update, () => 'id'); await tick();
  h.requests[0].resolve(json({ error: 'late failure' }, false)); h.requests[1].resolve(json({ ok: true })); await first;
  assert.equal(text(h.outcome), 'Choice saved on this device. Sending to Private research…', 'choice 10 results ignored once choice 11 is current');
  h.requests[2].resolve(json({ ok: true })); await second; assert.equal(text(h.outcome), 'Choice saved on this device. Private research: saved.');
  assert.equal(settleSubmission(null, 11, 'research', { state: 'failed', reason: 'x' }), null, 'after a withdrawal clears the outcome, late responses add nothing');
}
// The session keeps the run beside its outcome: a late answer for an earlier run changes neither.
{
  const source = fs.readFileSync('site/components/use-personal-session.tsx', 'utf8'), tree = ts.createSourceFile('session.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX); let code;
  (function visit(node) { if (ts.isVariableDeclaration(node) && node.name.getText(tree) === 'report') code = node.initializer.getText(tree); ts.forEachChild(node, visit); })(tree); assert.ok(code, 'the session reports outcomes');
  const js = ts.transpileModule('(context,setSubmission)=>' + code, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, h = harness(); let kept = null;
  const report = context => vm.runInNewContext(js)(context, change => { kept = change(kept); });
  const first = send(20, targetsFor(on('r'), off, versions), {}, h.fetch, report('run A'), () => 'id'); await tick();
  const second = send(21, targetsFor(on('r'), off, versions), {}, h.fetch, report('run B'), () => 'id'); await tick();
  h.requests[1].resolve(json({ ok: true })); await second; const shown = kept; h.requests[0].resolve(json({ ok: true })); await first;
  assert.equal(kept, shown); assert.equal(kept.context, 'run B'); assert.equal(text(kept.outcome), 'Choice saved on this device. Private research: saved.');
}

// 6. The Listen screen and the session hook use these paths.
const listen = fs.readFileSync('site/components/listen/personal-listen.tsx', 'utf8'), hook = fs.readFileSync('site/components/use-personal-session.tsx', 'utf8');
assert.ok(listen.includes('personalSharingSummary(sharing, communitySharing, { testOnly: adminTesting, practice, localOnly })'));
assert.ok(!listen.includes('contribution.kind === "off" ? "off" : "on"'), 'the old two-state summary is gone');
assert.ok(listen.includes('<Row className="yy-sharing-row" label="Sharing" hint={contribution.text}>'), 'the start screen states what sharing currently does, from the first paint');
assert.equal((hook.match(/sendPersonalSubmissions\(/g) || []).length, 1); assert.ok(hook.includes('personalSubmissionTargets(sharing,communitySharing,'));
assert.ok(!/fetch\("\/api\/(personal-research|community-preferences\/personal)"/.test(hook), 'no second, direct submission path');
assert.ok(!/setResearchStatus\("(Research|Community) contribution saved/.test(hook), 'destinations no longer share one status message');
const consent = fs.readFileSync('site/components/consent-sheet.tsx', 'utf8');
const choices = fs.readFileSync('site/components/comparison-data-settings.tsx', 'utf8');
assert.match(hook, /Sharing future choices for private research and Community summaries is optional/);
assert.match(consent, /<DataChoicesEditor forceReview context=\{context\}/);
assert.match(choices, /<small>\{DATA_CHOICES\.personalResults\.hint\}<\/small>/);
assert.match(fs.readFileSync('site/lib/data-choices.ts', 'utf8'), /Votes stay private\. Reviewed group summaries may be public\./);
assert.match(choices, /onPersonalResearchChange\(event.target.checked\);props.onCommunityChange\(event.target.checked\)/);
console.log('PASS Personal sharing: summary for neither/private/community/both, loading, failed lookup, practice, private test and sample; per-destination outcomes in both completion orders; stale choice and withdrawal ignored; requests checked.');
