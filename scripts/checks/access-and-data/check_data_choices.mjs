// Saving the data choices through the real /api/my-data: a name on the form never holds up someone who stops sharing,
// monitoring ends at once, and published ranked scores can be taken back alone. Also what this browser can list when
// one of its saved results is damaged.
import * as accountSync from '../../../site/lib/account-sync.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { ACTIVITY_MONITORING_NOTICE_VERSION } from '../../../site/lib/activity-monitoring.ts';
import { VOTE_DATA_NOTICE_VERSION } from '../../../site/lib/vote-data-notice.ts';
import { routeWorld } from '../../route-fixture.mjs';

const { call, count, listener, record, sql } = await routeWorld(['my-data', 'ear-practice']);
const NOW = Date.now();
const save = (as, body) => call('PATCH', '/api/my-data', { as, body: { submissionsEnabled: false, shareMusic: false, activityMonitoringEnabled: false, ...body } });
const agree = { submissionsEnabled: true, acknowledged: true, noticeVersion: VOTE_DATA_NOTICE_VERSION };
const account = person => ({ ...sql.prepare('SELECT * FROM privacy_accounts WHERE subject_id=?').get(person.subject) });
const username = person => sql.prepare('SELECT username FROM ear_practice_profiles WHERE subject_id=?').get(person.subject)?.username ?? null;
const nickname = person => sql.prepare('SELECT nickname FROM listener_nicknames WHERE subject_id=?').get(person.subject)?.nickname ?? null;
const named = name => ({ publicUsername: name, publicNameAcknowledged: true });

// Names that are not allowed: too short, and too close to the site's own.
for (const [body, notSaved] of [[named('ab'), ['public username']], [{ nickname: 'Yin Yang fan' }, ['nickname']], [{ ...named('ab'), nickname: 'Yin Yang fan' }, ['nickname', 'public username']]]) {
  const person = listener({ agreed: true });
  const answer = await save(person, body);
  assert.deepEqual([answer.status, answer.json.notSaved, account(person).submissions_enabled], [200, notSaved, 0], 'withdrawal goes through');
  assert.deepEqual([username(person), nickname(person)], [null, null]);
  // In any other save the listener has to correct the name first, and nothing is saved.
  const other = listener({ agreed: false });
  assert.equal((await save(other, { ...agree, ...body })).status, 400);
  assert.equal((await save(other, body)).status, 400);
  assert.equal(account(other).submissions_enabled, 0);
}
{
  const person = listener({ agreed: true });
  const answer = await save(person, { ...named('Quiet_One'), nickname: 'Quiet' });
  assert.deepEqual([answer.status, 'notSaved' in answer.json, username(person), nickname(person)], [200, false, 'Quiet_One', 'Quiet'], 'allowed names are saved with a withdrawal');
}

// A name that someone else has: the same, and the listener keeps the name they had.
{
  record('ear_practice_profiles', { subject_id: listener().subject, username: 'Taken_Name', public_credit: 1 });
  const person = listener({ agreed: true }), other = listener({ agreed: false });
  record('ear_practice_profiles', { subject_id: person.subject, username: 'Own_Name', public_credit: 1 });
  const answer = await save(person, { ...named('taken_name'), nickname: 'Quiet' });
  assert.deepEqual([answer.status, answer.json.notSaved, account(person).submissions_enabled, username(person), nickname(person)], [200, ['public username'], 0, 'Own_Name', 'Quiet']);
  const refused = await save(other, { ...agree, ...named('taken_name') });
  assert.deepEqual([refused.status, account(other).submissions_enabled], [400, 0]); assert.match(refused.json.error, /taken/);
}

// Switching monitoring off deletes its entries and records the time, whichever way the form says it.
let events = 0;
const visited = person => record('activity_events', { id: 'visit-' + ++events, subject_id: person.subject, event_type: 'page_view', route: '/listen', test_active: 0, created_at: NOW });
for (const [name, body, on] of [
  ['the form', { ...agree }, 0], ['without a new agreement', { submissionsEnabled: true }, 0], ['with sharing off', {}, 0],
  ['still on', { ...agree, activityMonitoringEnabled: true, activityMonitoringAcknowledged: true, activityMonitoringNoticeVersion: ACTIVITY_MONITORING_NOTICE_VERSION }, 1],
]) for (const kept of [false, true]) {
  const person = listener({ agreed: true });
  sql.prepare('UPDATE privacy_accounts SET activity_monitoring_enabled=1,activity_monitoring_version=?,activity_monitoring_agreed_at=1 WHERE subject_id=?').run(ACTIVITY_MONITORING_NOTICE_VERSION, person.subject);
  if (kept) { sql.exec('DELETE FROM owner_public_profiles'); sql.prepare("INSERT INTO owner_public_profiles(slug,subject_id,invite_id,policy_at,created_at) VALUES('yinyangeq',?,'profile',1,1)").run(person.subject); }
  visited(person);
  assert.equal((await save(person, body)).status, 200, name);
  assert.equal(count('activity_events', 'subject_id=?', person.subject), on || kept ? 1 : 0, `${name}${kept ? ', protected history' : ''}`);
  const after = account(person);
  assert.deepEqual([after.activity_monitoring_enabled, after.activity_monitoring_withdrawn_at !== null], [on, !on], name);
}

// Ranked scores: My Data knows about them, and taking them back leaves the chosen public username.
{
  const [person, other] = [listener(), listener()];
  for (const one of [person, other]) {
    record('ear_practice_profiles', { subject_id: one.subject, username: one === person ? 'Quiet_Two' : 'Quiet_Three', public_credit: 1 });
    record('ear_practice_scores', { subject_id: one.subject, protocol: 'made-up', correct: 1, attempts: 2, consent_version: 'x', created_at: NOW });
  }
  const has = async one => (await call('GET', '/api/my-data', { as: one })).json.rankedScores;
  assert.deepEqual([await has(person), await has(listener())], [true, false]);
  assert.equal((await call('DELETE', '/api/ear-practice', { as: person })).status, 200);
  assert.deepEqual([await has(person), username(person), await has(other)], [false, 'Quiet_Two', true]);
}

// One damaged saved result must not hide the page that can delete it.
{
  const saved = new Map(), localStorage = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key) };
  const loaded = { exports: {} }, load = name => ({ '@/lib/account-sync.mjs': accountSync, '@/lib/account-sync-cache.mjs': {}, '@/lib/browser-sync.mjs': {} })[name];
  vm.runInNewContext(ts.transpileModule(readFileSync('site/lib/browser-data.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { ...loaded, require: load, localStorage });
  const read = value => { const { rows, unread } = loaded.exports.savedBrowserTrials(value); return [rows.map(row => row.id), unread].flat(); };
  assert.deepEqual(read(null), [false]);
  assert.deepEqual(read('[{"id":"x","createdAt":1}]'), ['x', false], 'an incomplete result can still be deleted');
  for (const damaged of ['{}', 'null', '3', '[null]', '[{"createdAt":1}]', '[{"id":7}]', '{']) assert.deepEqual(read(damaged), [true], damaged);
  assert.deepEqual(read('[null,{"id":"y"}]'), ['y', true]);
  saved.set('target-lab-trials', '[null,{"id":"y"},{"id":"z"}]');
  saved.set('target-lab-browser-reviews', '[null,{"recordId":"y"}]');
  loaded.exports.deleteBrowserTrial('y');
  assert.deepEqual([...saved.values()], ['[null,{"id":"z"}]', '[null]'], 'a result beside a damaged one can be deleted');
  // A result that waits for an answer in Sync is listed with the others and can be deleted here, with its review.
  saved.set('yinyang-sync-waiting-v1', '{"trials":[{"id":"w"},{"id":"v"}],"reviews":[{"recordId":"w"}]}');
  assert.deepEqual(loaded.exports.waitingBrowserTrials().map(row => row.id), ['w', 'v']);
  loaded.exports.deleteBrowserTrial('w');
  assert.equal(saved.get('yinyang-sync-waiting-v1'), '{"trials":[{"id":"v"}],"reviews":[]}');
  loaded.exports.deleteBrowserTrial('v');
  assert.equal(saved.has('yinyang-sync-waiting-v1'), false);
}
console.log('PASS data choices: withdrawal with a name that is not allowed, monitoring that ends at once, ranked scores taken back alone, and damaged saved results.');
