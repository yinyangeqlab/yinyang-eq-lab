// The admin page's data routes and the activity heartbeat: what each request reads and sends, what the page says when
// the database fails, and how long a site notice may be. The real handlers run over the real schema with made-up records.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { routeWorld } from '../../route-fixture.mjs';

const world = await routeWorld(['activity', 'owner-research', 'owner-research/activity', 'owner-research/community-pilot', 'owner-research/guided',
  'owner-research/service-status', 'owner-research/target-removals']);
const { admin, asHistory, call, count, env, listener, own, record, sql } = world;
const NOW = Date.now(), DAY = 86_400_000;
sql.exec(readFileSync('site/db/service-status.sql', 'utf8'));

// A heartbeat only adds its own event. Opening a page and the admin view still remove what is older than 30 days.
const monitoring = readFileSync('site/lib/activity-monitoring.ts', 'utf8').match(/ACTIVITY_MONITORING_NOTICE_VERSION = "([^"]+)"/)[1];
const person = listener();
sql.prepare('UPDATE privacy_accounts SET activity_monitoring_enabled=1,activity_monitoring_version=? WHERE subject_id=?').run(monitoring, person.subject);
const old = () => record('activity_events', { id: randomUUID(), subject_id: person.subject, session_id: randomUUID(), event_type: 'page_view', route: '/privacy', created_at: NOW - 31 * DAY });
const expired = () => count('activity_events', 'created_at<?', NOW - 30 * DAY);
const queries = [], prepare = env.DB.prepare;
env.DB.prepare = query => { queries.push(query); return prepare(query); };
const send = async eventType => {
  queries.length = 0;
  const answer = await call('POST', '/api/activity', { as: person, body: { sessionId: randomUUID(), eventType, route: '/privacy' } });
  assert.equal(answer.status, 200, answer.text);
  return queries.filter(query => query.startsWith('DELETE FROM activity_events')).length;
};
old();
assert.equal(await send('heartbeat'), 0, 'a heartbeat does not search all events for old ones');
assert.equal(count('activity_events', "event_type='heartbeat'"), 1, 'the heartbeat is saved');
assert.equal(await send('page_view'), 1);
assert.equal(expired(), 0, 'opening a page removes events older than 30 days');
old();
const seen = await call('GET', '/api/owner-research/activity', { as: admin });
assert.equal(seen.status, 200);
assert.ok(seen.json.events.length && seen.json.events.every(event => event.created_at >= NOW - 30 * DAY), 'the admin view shows no event older than 30 days');
assert.equal(expired(), 0, 'the admin view removes them too');

// The list of exports leaves out the files. One file is read when it is opened.
const HEAVY = ['contents', 'settings', 'curve', 'filters'];
const file = { id: randomUUID(), target_id: 'fixture', target_name: 'Fixture target', target_creator: 'Fixture', export_kind: 'eq', format: 'txt', filename: 'fixture.txt',
  contents: 'Preamp: -3 dB\n'.repeat(2000), settings: '{"bands":20}', curve: '[[20,1],[20000,2]]', filters: '[{"type":"PK"}]', bands: 20, created_at: NOW };
asHistory(() => { record('preference_exports', file); own('export', file.id, person); });
const page = await call('GET', '/api/owner-research', { as: admin });
assert.equal(page.status, 200, page.text.slice(0, 200));
const [listed] = page.json.preferenceExports;
assert.equal(page.json.preferenceExports.length, 1);
assert.deepEqual(HEAVY.filter(key => key in listed), [], 'the list holds no file, settings, curve or filters');
assert.deepEqual([listed.id, listed.targetName, listed.filename, listed.bands, listed.accountId], [file.id, 'Fixture target', 'fixture.txt', 20, person.subject]);
assert.ok(page.text.length < file.contents.length);
const opened = await call('GET', '/api/owner-research?export=' + file.id, { as: admin });
assert.equal(opened.status, 200);
assert.deepEqual(opened.json, Object.fromEntries(HEAVY.map(key => [key, file[key]])));
assert.ok(opened.private);
assert.equal((await call('GET', '/api/owner-research?export=' + randomUUID(), { as: admin })).status, 404);
assert.equal((await call('GET', '/api/owner-research?export=', { as: admin })).status, 400);
for (const as of [{}, person]) assert.equal((await call('GET', '/api/owner-research?export=' + file.id, { as })).status, 403);

// Guided sessions can be read a page at a time, newest first, with every session once, also when several have the same time.
const guided = Array.from({ length: 7 }, (_, index) => ({ id: `00000000-0000-4000-8000-00000000000${index}`, protocol: 'fixture', notice_version: 'fixture', start_label: 'Fixture', record: '{}', created_at: NOW, updated_at: NOW - Math.floor(index / 3) * 1000 }));
asHistory(() => { for (const row of guided) record('guided_tuning_sessions', row); });
const all = await call('GET', '/api/owner-research/guided', { as: admin });
assert.deepEqual(all.json.sessions.map(row => row.id), guided.map(row => row.id));
assert.equal(all.json.next, null);
const paged = [];
for (let cursor = '', pages = 1; ; pages++) {
  const { json, status } = await call('GET', '/api/owner-research/guided?limit=2' + cursor, { as: admin });
  assert.equal(status, 200);
  assert.ok(json.sessions.length <= 2);
  paged.push(...json.sessions.map(row => row.id));
  if (!json.next) { assert.equal(pages, 4); break; }
  cursor = `&beforeAt=${json.next.beforeAt}&beforeId=${json.next.beforeId}`;
}
assert.deepEqual(paged, guided.map(row => row.id));
for (const query of ['limit=0', 'limit=501', 'limit=x', 'beforeAt=5', 'limit=2&beforeAt=x&beforeId=' + guided[0].id])
  assert.equal((await call('GET', '/api/owner-research/guided?' + query, { as: admin })).status, 400, query);

// A notice that does not fit is refused with the number of characters to take out, and taking them out is enough.
const save = (message, lockedFeatures, extra = {}) => call('POST', '/api/owner-research/service-status', { as: admin,
  body: { active: true, message, lockedFeatures, pauseSubmissions: lockedFeatures.length > 0, durationMinutes: 60, ...extra } });
const LOCKS = ['shootouts', 'listeningPool', 'preferenceTuning', 'contributions'];
for (const locks of [[], LOCKS.slice(0, 1), LOCKS]) for (const [letter, length] of [['a', 500], ['"', 300], ['\n', 300], ['é', 480]]) {
  const message = 'Notice ' + letter.repeat(length).slice(0, 480) + ' end', refused = await save(message, locks);
  assert.equal(refused.status, 400, `${JSON.stringify(letter)} with ${locks.length} locks: ${refused.text}`);
  const [, over] = refused.json.error.match(/^Shorten the notice by (\d+) characters?\.$/);
  const shorter = [...message].slice(0, -over).join(''), saved = await save(shorter, locks);
  assert.equal(saved.status, 200, saved.text);
  assert.equal(saved.json.message, shorter.trim());
}
assert.equal((await save('😀'.repeat(240), LOCKS)).status, 200, 'an emoji counts as one character, as in the database');
let longest = 500;
while ((await save('a'.repeat(longest), ['shootouts'])).status !== 200) longest--;
assert.equal((await save('a'.repeat(longest + 1), ['shootouts'])).json.error, 'Shorten the notice by 1 character.');
assert.equal((await save('a'.repeat(500), LOCKS, { active: false })).status, 200, 'a long text never stops the notice from being cleared');
assert.equal(count('site_service_status'), 0);

// A database fault is answered in words, with the right status and never from a cache.
env.DB.prepare = () => { throw Error('Fixture fault'); };
for (const path of ['owner-research/target-removals', 'owner-research/community-pilot', 'owner-research/guided', 'owner-research/activity', 'owner-research/service-status', 'owner-research?export=' + file.id]) {
  const answer = await call('GET', '/api/' + path, { as: admin });
  assert.ok(answer.status >= 500, path);
  assert.ok(answer.json?.error && !answer.text.includes('Fixture fault'), path);
  assert.ok(answer.private, path);
}
for (const path of ['owner-research/target-removals', 'owner-research/community-pilot']) assert.equal((await call('GET', '/api/' + path, { as: admin })).status, 503);
console.log('Admin data: heartbeats, exports, Guided pages, notice length and database faults passed. Made-up records only.');
