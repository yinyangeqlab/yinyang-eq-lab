// Promises of the privacy page that no other check holds: what the server refuses to keep, what a public answer may
// say, and what stays after a deletion. The real routes run over the real schema with made-up listeners.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { EMBED_RETENTION_DAYS } from '../../../site/lib/embed-shootout.ts';
import { routeWorld } from '../../route-fixture.mjs';

const world = await routeWorld(['listening-runs', 'comparison-choices', 'research', 'targets', 'music-votes', 'suggestions', 'community-preferences', 'my-data', 'embed-shootouts', 'embed-shootouts/[id]/votes']);
const { call, count, own, record, sql } = world;
const constant = (file, name) => readFileSync('site/lib/' + file, 'utf8').match(new RegExp(`${name}\\s*=\\s*"([^"]+)"`))[1];
const notice = constant('vote-data-notice.ts', 'VOTE_DATA_NOTICE_VERSION');
const page = readFileSync('site/app/privacy/page.tsx', 'utf8').replace(/\s+/g, ' ');
const promises = text => assert.ok(page.includes(text), 'The privacy page still says: ' + text);
const played = [{ side: 0, start: 0, end: 9, rate: 1 }, { side: 1, start: 0, end: 9, rate: 1 }];

const alice = world.listener({ songs: true }), quiet = world.listener({ songs: false }), visitor = world.listener();
const browser = person => person.subject.slice('browser:'.length);
const curve = n => Array.from({ length: 60 }, (_, i) => [Math.round(20 * 1000 ** (i / 59)), +(4 * Math.sin(i / 9 + n)).toFixed(3)]);
const points = new Map();
const target = (n, status) => { const id = randomUUID(); points.set(id, curve(n)); own('target', id, alice); record('targets', { id, name: 'Curve ' + n, creator: 'Fixture', points: JSON.stringify(curve(n)), status, headphone_type: 'ie', created_at: 1 }); return id; };
const one = target(1, 'approved'), two = target(2, 'approved'), waiting = target(3, 'pending');
const version = id => createHash('sha256').update(JSON.stringify(points.get(id))).digest('hex');

/** One finished Open comparison, as the page sends it. */
async function openRun(person, a, b, extra = {}) {
  const id = randomUUID(), fit = { engine: 'joint', engineVersion: constant('fitter-settings.ts', 'JOINT_FITTER_VERSION'), method: 'joint', bands: 20, filterCount: 20, rms: 1, preamp: -3, sampleRate: 48000 };
  const reply = await call('POST', '/api/listening-runs', { as: person, body: { id, voterId: browser(person), testMode: 'open', headphoneType: 'ie', targetAId: a, targetBId: b, result: 'a', intervals: played, voteDataNoticeVersion: notice,
    shareSong: true, songTitle: 'Private title', songArtist: 'Private artist', recordingId: 'private-recording', ...extra,
    researchContext: { rig: '711', sha256: 'f'.repeat(64), recordingId: 'private-recording', targetVersions: [a, b].map(version), eqFits: [fit, fit] } } });
  return { id, status: reply.status, error: reply.json?.error };
}
const choice = (person, id, a, b) => call('POST', '/api/comparison-choices', { as: person, body: { comparisonId: id, participantId: browser(person), testMode: 'open', headphoneType: 'ie', targetAId: a, targetBId: b, result: 'a', shareSong: true, songTitle: 'Private title', songArtist: 'Private artist' } });
const publicAnswers = async () => (await Promise.all(['/api/research', '/api/targets', '/api/targets?view=list', '/api/music-votes', '/api/suggestions', '/api/community-preferences'].map(path => call('GET', path, { as: visitor }))))
  .map(reply => { assert.equal(reply.status, 200); return reply.text; });

{
  promises('Comparison results involving targets not approved for shared tests stay in your browser');
  const before = world.stored(), run = await openRun(alice, one, waiting), open = await choice(alice, run.id, one, waiting);
  assert.deepEqual([run.status, open.status], [400, 403]);
  assert.match(run.error, /^Private-target comparisons stay in this browser/);
  assert.equal(world.stored(), before, 'A comparison with a target that waits for approval stores nothing');
}

const before = await publicAnswers(), kept = await openRun(alice, one, two), noSongs = await openRun(quiet, one, two);
{
  promises('Open Comparison results and checks where A and B use identical EQ are not shown publicly and do not affect public rankings');
  assert.deepEqual([kept.status, noSongs.status], [201, 201], kept.error ?? noSongs.error);
  assert.equal((await choice(alice, kept.id, one, two)).status, 201);
  assert.deepEqual(await publicAnswers(), before, 'An Open comparison changes no public answer');
}
{
  promises('It is optional and off by default');
  const saved = id => { const row = sql.prepare('SELECT * FROM listening_runs WHERE id=?').get(id); return JSON.stringify(row); };
  assert.match(saved(kept.id), /Private title/, 'With Song Details on, the song is stored, so the next line can tell');
  for (const word of ['Private title', 'Private artist', 'private-recording', 'ffff']) assert.ok(!saved(noSongs.id).includes(word), 'With Song Details off, the server keeps no ' + word);
}
{
  promises('Only you and authorised admins can see it.');
  record('listener_nicknames', { subject_id: alice.subject, nickname: 'Hidden Heron' });
  for (const answer of await publicAnswers()) for (const secret of ['Hidden Heron', browser(alice), browser(quiet), kept.id, noSongs.id, alice.session])
    assert.ok(!answer.includes(secret), 'A public answer names no person, browser or record');
}
{
  promises('These totals do not contain account, browser, submission or request identifiers');
  const reply = await call('DELETE', '/api/my-data', { as: alice, body: { scope: 'one', kind: 'run', id: kept.id, confirmation: 'DELETE' } });
  assert.equal(reply.status, 200, reply.text); assert.equal(count('listening_runs', 'id=?', kept.id), 0);
  const totals = sql.prepare('SELECT * FROM deletion_daily_totals').all();
  assert.ok(totals.some(row => row.record_kind === 'run' && row.deleted_count === 1), 'The deletion is counted');
  for (const row of totals) { assert.deepEqual(Object.keys(row).sort(), ['day', 'deleted_count', 'record_kind']); assert.match(row.day, /^\d{4}-\d\d-\d\d$/); }
  for (const table of ['personal_research_deletion_totals', 'community_personal_deletion_totals', 'guided_tuning_deletion_totals'])
    assert.deepEqual(sql.prepare(`SELECT name FROM pragma_table_info('${table}')`).all().map(column => column.name).filter(name => !['day', 'deleted_count'].includes(name)), [], table + ' holds a date and a count');
}
{
  promises('It stores no IP address, cookie, account, device information or exact time');
  promises(`${EMBED_RETENTION_DAYS} days after it was created`);
  sql.prepare('DELETE FROM targets WHERE id<>?').run(waiting);
  const open = JSON.parse(readFileSync('site/data/curve-credits.json', 'utf8')).targets.filter(item => item.license === 'MIT').slice(0, 2).map(item => item.id);
  for (const [n, id] of open.entries()) { sql.prepare('DELETE FROM targets WHERE id=?').run(id); record('targets', { id, name: 'Open ' + n, creator: 'Fixture', points: JSON.stringify(curve(n)), status: 'approved', headphone_type: 'ie', created_at: 1 }); }
  const headers = { 'cf-connecting-ip': '192.0.2.77', 'user-agent': 'Fixture phone' }, shootout = await call('POST', '/api/embed-shootouts', { headers, body: { title: 'Fixture', targetIds: open } });
  assert.equal(shootout.status, 201, shootout.text);
  const picks = ['noise', 'pad', 'beat'].map((signal, round) => ({ round, winner: 'a', flipped: false, signal }));
  assert.equal((await call('POST', `/api/embed-shootouts/${shootout.json.id}/votes`, { as: alice, headers, body: { picks } })).status, 201);
  const [run] = sql.prepare('SELECT * FROM embed_shootout_runs').all();
  assert.deepEqual(Object.keys(run).sort(), ['hour', 'id', 'listener_kind', 'picks', 'shootout_id', 'sighted'], 'A shared run has room for nothing else');
  assert.equal(run.hour, Math.floor(Date.now() / 3_600_000), 'It keeps the hour, not the time');
  for (const secret of ['192.0.2.77', 'Fixture phone', browser(alice), alice.session]) assert.ok(!JSON.stringify(run).includes(secret));
  assert.equal(count('submission_owners', 'record_id=?', run.id), 0, 'and is linked to no account');
}
console.log('PASS privacy promises: unapproved targets, Open results, song details, public answers, deletion totals and shared runs.');
