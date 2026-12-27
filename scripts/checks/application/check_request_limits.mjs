// The shared limit on public submissions and the limit on activity events, through real routes and tables with a set clock.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { routeWorld } from '../../route-fixture.mjs';

const world = await routeWorld(['suggestions', 'activity']);
const { call, count, env, sql } = world, who = world.listener();
const MINUTE = 60_000, SECOND = 1000;
let now = (Math.floor(Date.now() / MINUTE) + 100) * MINUTE;
Date.now = () => now;
sql.prepare('UPDATE privacy_sessions SET expires_at=?').run(now + 1e10);

// A song without a title is refused with 400 after the limit has let it through, so every try is counted and nothing is stored.
const send = async (ip = '192.0.2.1') => await call('POST', '/api/suggestions', { as: who, counted: true, headers: { 'CF-Connecting-IP': ip }, body: {} });
async function many(times) { const seen = []; for (let i = 0; i < times; i++) seen.push((await send()).status); return seen; }
const wait = () => sql.prepare('SELECT (blocked_until-?)/1000 AS seconds FROM public_write_penalties').get(now).seconds;

const minute = await many(31);
assert.deepEqual([minute.slice(0, 30).every(status => status === 400), minute[30], wait()], [true, 429, 60], '30 submissions in a minute, then a wait of one minute');
assert.equal((await send('192.0.2.99')).status, 400, 'another visitor is not affected');
assert.equal((await send()).status, 429, 'the wait holds');
now += 61 * SECOND;
assert.equal((await send()).status, 400, 'submissions work again after the wait');
now += MINUTE;
assert.equal((await many(31))[30], 429, 'the counter starts again every minute');
now += 5 * SECOND;
assert.deepEqual([...new Set(await many(13))], [429]);
assert.equal(wait(), 900, 'ten more tries during the wait make it longer');
now += 70 * SECOND;
assert.equal((await send()).status, 429, 'the longer wait holds');

// Without a working limit nothing is accepted.
const song = { title: 'Fixture', artist: 'Fixture' }, later = '192.0.2.50', { prepare } = env.DB, { ABUSE_RATE_SECRET } = env;
const suggest = () => call('POST', '/api/suggestions', { as: who, counted: true, headers: { 'CF-Connecting-IP': later }, body: song });
env.DB.prepare = query => { if (/public_write_(limits|penalties)/.test(query)) throw Error('Unavailable'); return prepare(query); };
assert.equal((await suggest()).status, 503, 'the limit tables cannot be read');
env.DB.prepare = prepare;
env.ABUSE_RATE_SECRET = '';
assert.equal((await suggest()).status, 503, 'the site is not configured');
env.ABUSE_RATE_SECRET = ABUSE_RATE_SECRET;
assert.equal(count('suggestions'), 0);
assert.equal((await suggest()).status, 201, 'the same song is accepted once the limit works');

// Activity monitoring: at most 120 events in a minute, and only under the current agreement.
const [, monitoring] = readFileSync('site/lib/activity-monitoring.ts', 'utf8').match(/ACTIVITY_MONITORING_NOTICE_VERSION = "([^"]+)"/);
sql.prepare('UPDATE privacy_accounts SET activity_monitoring_enabled=1, activity_monitoring_version=?').run(monitoring);
const event = (body = {}) => call('POST', '/api/activity', { as: who, body: { sessionId: randomUUID(), eventType: 'page_view', route: '/', ...body } });
const events = () => count('activity_events');
assert.equal((await event({ sessionId: 'not-an-id' })).status, 400);
assert.equal(events(), 0);
for (let i = 0; i < 125; i++) assert.equal((await event()).status, 200);
assert.equal(events(), 120);
now += 2 * MINUTE;
await event();
assert.equal(events(), 121, 'recording goes on after the busy minute');
for (const column of ['agreement_version', 'activity_monitoring_version']) {
  const current = sql.prepare(`SELECT ${column} AS version FROM privacy_accounts`).get().version;
  env.DB.prepare = query => { if (/INSERT INTO activity_events/.test(query)) sql.exec(`UPDATE privacy_accounts SET ${column}='older'`); return prepare(query); };
  await event({ eventType: 'heartbeat' });
  env.DB.prepare = prepare;
  assert.equal(events(), 121, `${column} replaced between reading and saving: nothing is stored`);
  sql.prepare(`UPDATE privacy_accounts SET ${column}=?`).run(current);
}
await event();
assert.equal(events(), 122);
console.log('PASS request limits: 30 submissions a minute for each visitor, longer waits, no submission without a working limit, 120 activity events a minute, replaced agreements.');
process.exit(0);
