// API routes that no other suite opens: who may call them, that a refusal changes nothing, and what deletion, moderation,
// target removal and legacy review really do. The real handlers run over the real schema with made-up records.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { routeWorld } from '../../route-fixture.mjs';

const world = await routeWorld([
  'comparison-choices', 'companion/backups', 'community-preferences/reference', 'listening-audio/[id]', 'listening-waveform/[id]',
  'my-data/legacy', 'my-data/retrospective', 'my-data/yinyangeq-link',
  'owner-research/community-pilot', 'owner-research/embed-shootouts', 'owner-research/erasure', 'owner-research/legacy',
  'owner-research/moderation', 'owner-research/ranking-changes', 'owner-research/target-removals', 'owner-research/yinyangeq/devices',
  'public-profiles/yinyangeq', 'public-profiles/yinyangeq/files/[entry]/[key]', 'suggestions', 'targets/removal-request', 'targets',
]);
const { admin, call, count, own, record, stored } = world;
const NOW = Date.now(), LEGACY = Date.parse('2026-10-01T00:00:00Z');
const first = world.listener({ songs: true }), second = world.listener(), undecided = world.listener({ agreed: false });
const points = shift => JSON.stringify(Array.from({ length: 60 }, (_, index) => [Math.round(20 * 1000 ** (index / 59)), Math.sin(index / 9 + shift)]));

function target(person, status = 'approved', shift = 0) {
  const id = randomUUID();
  own('target', id, person);
  record('targets', { id, name: 'Fixture ' + id.slice(0, 4), creator: 'Fixture', points: points(shift), status, headphone_type: 'ie', created_at: NOW });
  return id;
}
const [, engineVersion] = readFileSync('site/lib/fitter-settings.ts', 'utf8').match(/JOINT_FITTER_VERSION = "([^"]+)"/);
const eqFit = { engine: 'joint', engineVersion, bands: 20, rms: 1, preamp: -3, sampleRate: 48000, method: 'joint', filterCount: 20 };
const protocol_version = 'joint-20-passage-level-v1';
const research_context = JSON.stringify({ protocolVersion: protocol_version, eqFits: [eqFit, eqFit], passageLevelMatch: { method: 'passage-lufs-v2', start: 0, end: 10, differenceLu: 0.01 } });
/** A saved blind vote with its run, as the site stores it. */
function vote(person, winner, loser, { owned = true, at = NOW } = {}) {
  const id = randomUUID(), run = randomUUID();
  const intervals = JSON.stringify([{ side: 0, start: 0, end: 9, rate: 1 }, { side: 1, start: 0, end: 9, rate: 1 }]);
  const shared = { voter_id: person.subject, test_mode: 'blind', headphone_type: 'ie', protocol_version };
  if (owned) for (const [kind, item] of [['trial', id], ['run', run], ['vote', id]]) own(kind, item, person);
  record('ranked_trials', { id, ...shared, target_versions: '[]', side_a: winner, side_b: loser, issued_at: at });
  record('listening_runs', { id: run, ...shared, trial_id: id, target_a_id: winner, target_b_id: loser, target_a_name: 'A', target_b_name: 'B', research_context, result: 'a', intervals, heard_a: 9, heard_b: 9, overlap_seconds: 9, created_at: at });
  record('votes', { id, ...shared, winner_id: winner, loser_id: loser, intervals, heard_a: 9, heard_b: 9, overlap_seconds: 9, eligible: 1, reason_tags: '[]', created_at: at });
  if (owned) for (const [record_kind, record_id] of [['trial', id], ['run', run], ['vote', id]]) record('comparison_records', { record_kind, record_id, comparison_id: id });
  return { id, run };
}

const a = target(first), b = target(second, 'approved', 1), pending = target(first, 'pending', 2);
const mine = vote(first, a, b), theirs = vote(second, a, b);
const id = randomUUID(), code = 'A'.repeat(43);

/** Refused, and nothing stored has changed. */
async function refused(status, method, path, options, why) {
  const before = stored(), answer = await call(method, path, options);
  assert.equal(answer.status, status, `${method} ${path} ${why}: ${answer.text.slice(0, 200)}`);
  assert.ok(answer.json?.error, `${method} ${path} ${why} says what is wrong`);
  assert.equal(stored(), before, `${method} ${path} ${why} changes nothing`);
  return answer;
}

// Admin routes answer only the admin sign-in. A listener's session or a wrong key is not enough.
const ADMIN = [
  ['POST', '/api/owner-research/erasure', { kind: 'vote', id: mine.id, confirmation: 'ERASE VERIFIED SUBMISSION' }],
  ['POST', '/api/owner-research/moderation', { kind: 'vote', id: mine.id, action: 'remove', reason: 'Fixture' }],
  ['GET', '/api/owner-research/legacy'],
  ['POST', '/api/owner-research/legacy', { requestId: id, action: 'reject', reason: 'Not verified here' }],
  ['GET', '/api/owner-research/target-removals'],
  ['POST', '/api/owner-research/target-removals', { id, action: 'done' }],
  ['GET', '/api/owner-research/community-pilot'],
  ['PATCH', '/api/owner-research/community-pilot', { kind: 'community', id, excluded: true, note: 'Fixture' }],
  ['GET', '/api/owner-research/embed-shootouts'],
  ['GET', '/api/owner-research/ranking-changes'],
  ['GET', '/api/owner-research/yinyangeq/devices'],
];
for (const [method, path, body] of ADMIN) {
  for (const [who, as] of [['signed out', {}], ['as a listener', first], ['with a wrong key', { bearer: 'x'.repeat(64) }]]) {
    const answer = await refused(403, method, path, { as, body }, who);
    assert.ok(answer.private, `${method} ${path} ${who} is not kept by a cache`);
  }
  if (method !== 'GET') await refused(403, method, path, { as: admin, body, origin: 'https://other.invalid' }, 'from another site');
}
const { OWNER_ANALYTICS_TOKEN } = world.env;
world.env.OWNER_ANALYTICS_TOKEN = '';
await refused(503, 'POST', '/api/owner-research/erasure', { as: { bearer: '' }, body: ADMIN[0][2] }, 'without a configured admin key');
world.env.OWNER_ANALYTICS_TOKEN = OWNER_ANALYTICS_TOKEN;

// Listener routes need a current session.
const LISTENER = [
  ['GET', '/api/my-data/legacy'],
  ['POST', '/api/my-data/legacy', { kind: 'vote', id: mine.id, message: 'A made-up explanation' }],
  ['DELETE', '/api/my-data/legacy', { id }],
  ['GET', '/api/my-data/retrospective'],
  ['PATCH', '/api/my-data/retrospective', { studyId: id, enabled: true }],
  ['POST', '/api/my-data/yinyangeq-link', { code, payload: {} }],
  ['GET', '/api/targets/removal-request'],
  ['POST', '/api/targets/removal-request', { id: a }],
  ['DELETE', '/api/targets/removal-request', { id }],
  ['POST', '/api/targets', { name: 'Fixture', creator: 'Fixture', csv: '20,0\n1000,0\n20000,0' }],
  ['DELETE', '/api/targets', { id: pending }],
  ['POST', '/api/suggestions', { title: 'Fixture', artist: 'Fixture' }],
  ['POST', '/api/comparison-choices', { comparisonId: id }],
  ['GET', '/api/companion/backups'],
  ['DELETE', '/api/companion/backups', { id }],
  ['GET', '/api/community-preferences/reference'],
  ['POST', '/api/community-preferences/reference', { action: 'start' }],
];
const expired = world.listener();
world.sql.prepare('UPDATE privacy_sessions SET expires_at=? WHERE subject_id=?').run(NOW - 1, expired.subject);
for (const [method, path, body] of LISTENER) {
  await refused(401, method, path, { body }, 'signed out');
  await refused(401, method, path, { as: expired, body }, 'with an expired session');
}
for (const [method, path, body] of LISTENER.filter(([method, path]) => method !== 'GET' && /my-data|companion|reference/.test(path)))
  await refused(403, method, path, { as: first, body, origin: 'https://other.invalid' }, 'from another site');
for (const path of ['/api/targets', '/api/suggestions', '/api/comparison-choices'])
  await refused(403, 'POST', path, { as: undecided, body: LISTENER.find(row => row[1] === path && row[0] === 'POST')[2] }, 'without the data agreement');

const ok = async (method, path, options, status = 200) => {
  const answer = await call(method, path, options);
  assert.equal(answer.status, status, `${method} ${path}: ${answer.text.slice(0, 200)}`);
  return answer.json;
};
const byAdmin = (path, body, status) => ok('POST', path, { as: admin, body }, status);
const wins = async name => (await ok('GET', '/api/targets')).find(row => row.id === name)?.wins;

// Moderation hides a vote from the ranking and brings it back. The history stays.
assert.equal(await wins(a), 2, 'Both votes count');
const moderate = (action, item, reason = 'Made-up reason') => ({ kind: 'vote', id: item, action, reason });
await byAdmin('/api/owner-research/moderation', moderate('remove', mine.id));
assert.equal(await wins(a), 1, 'A removed vote stops counting');
await byAdmin('/api/owner-research/moderation', moderate('restore', mine.id));
assert.equal(await wins(a), 2, 'A restored vote counts again');
assert.deepEqual(world.sql.prepare('SELECT action, actor FROM moderation_events ORDER BY sequence').all().map(row => ({ ...row })),
  ['remove', 'restore'].map(action => ({ action, actor: 'admin (shared credential)' })));
await refused(404, 'POST', '/api/owner-research/moderation', { as: admin, body: moderate('remove', id) }, 'for an unknown record');
for (const [body, why] of [[moderate('remove', mine.id, 'no'), 'without a reason'], [moderate('delete', mine.id), 'with an unknown action'], [{ ...moderate('remove', mine.id), kind: 'account' }, 'for an unknown kind']])
  await refused(400, 'POST', '/api/owner-research/moderation', { as: admin, body }, why);

// Erasure by the admin deletes one comparison with everything that belongs to it, and nothing else.
const erase = (item, more = {}) => ({ kind: 'vote', id: item, confirmation: 'ERASE VERIFIED SUBMISSION', ...more });
await refused(400, 'POST', '/api/owner-research/erasure', { as: admin, body: erase(mine.id, { confirmation: 'yes' }) }, 'without the confirmation');
await refused(400, 'POST', '/api/owner-research/erasure', { as: admin, body: erase(mine.id, { kind: 'account' }) }, 'for an unknown kind');
await refused(404, 'POST', '/api/owner-research/erasure', { as: admin, body: erase(id) }, 'for an unknown record');
await byAdmin('/api/owner-research/erasure', erase(mine.id));
for (const [table, column] of [['votes', 'id'], ['ranked_trials', 'id'], ['listening_runs', 'id'], ['submission_owners', 'record_id'], ['comparison_records', 'record_id'], ['moderation_events', 'record_id']])
  assert.equal(count(table, `${column} IN (?,?)`, mine.id, mine.run), 0, `Erasure leaves nothing of the comparison in ${table}`);
assert.equal(count('votes', 'id=?', theirs.id), 1, 'Another listener\'s vote stays');
assert.equal(count('submission_owners', 'subject_id=?', second.subject), 4, 'Another listener keeps every record');
assert.equal(await wins(a), 1, 'An erased vote stops counting');

// A listener withdraws only a target of their own that nobody has approved yet.
await refused(403, 'DELETE', '/api/targets', { as: second, body: { id: pending } }, 'for the target of another listener');
await refused(409, 'DELETE', '/api/targets', { as: first, body: { id: a } }, 'for an approved target');
await refused(400, 'DELETE', '/api/targets', { as: first, body: { id: 'x' } }, 'without a target');
assert.equal((await ok('DELETE', '/api/targets', { as: first, body: { id: pending } })).withdrawn, true);
assert.equal(count('targets', 'id=?', pending) + count('submission_owners', 'record_id=?', pending), 0, 'A withdrawn target leaves nothing behind');

// Removing an approved target: the listener asks, the owner decides, and only "done" takes it out of the ranking.
const removal = '/api/targets/removal-request', decisions = '/api/owner-research/target-removals';
const waiting = target(first, 'pending', 3);
await refused(403, 'POST', removal, { as: second, body: { id: a } }, 'for the target of another listener');
await refused(409, 'POST', removal, { as: first, body: { id: waiting } }, 'for a target that still waits for review');
const request = await ok('POST', removal, { as: first, body: { id: a, message: 'Please remove it' } }, 201);
assert.equal((await ok('POST', removal, { as: first, body: { id: a } })).id, request.id, 'Asking twice keeps one request');
assert.deepEqual((await ok('GET', removal, { as: second })).requests, [], 'A listener sees only their own requests');
assert.equal((await ok('GET', decisions, { as: admin })).requests[0].message, 'Please remove it');
await refused(403, 'DELETE', removal, { as: second, body: { id: request.id } }, 'for the request of another listener');
await ok('DELETE', removal, { as: first, body: { id: request.id } });
assert.equal(count('target_removal_requests'), 0, 'A cancelled request is gone');
const again = await ok('POST', removal, { as: first, body: { id: a } }, 201);
await refused(400, 'POST', decisions, { as: admin, body: { id: again.id, action: 'maybe' } }, 'without a decision');
await byAdmin(decisions, { id: again.id, action: 'declined', note: 'Not now' });
assert.equal(await wins(a), 1, 'A declined request leaves the target in the ranking');
await refused(409, 'POST', decisions, { as: admin, body: { id: again.id, action: 'done' } }, 'for an answered request');
await refused(409, 'DELETE', removal, { as: first, body: { id: again.id } }, 'for an answered request');
const last = await ok('POST', removal, { as: first, body: { id: a } }, 201);
await byAdmin(decisions, { id: last.id, action: 'done' });
assert.equal(await wins(a), undefined, 'The removed target leaves the ranking');
assert.equal(count('votes', 'id=?', theirs.id), 1, 'Its votes are kept');

// Legacy review: naming a record proves nothing. Ownership moves only after the admin confirms it.
const legacy = '/api/my-data/legacy', review = '/api/owner-research/legacy';
const old = world.asHistory(() => vote(second, b, waiting, { owned: false, at: LEGACY }));
const claim = { kind: 'vote', id: old.id, message: 'A made-up explanation' };
await refused(400, 'POST', legacy, { as: first, body: { ...claim, message: 'short' } }, 'without an explanation');
const asked = await ok('POST', legacy, { as: first, body: claim }, 201), unknown = await ok('POST', legacy, { as: first, body: { ...claim, id } }, 201);
assert.deepEqual(Object.keys(asked), Object.keys(unknown), 'The answer does not tell whether a record exists');
assert.equal((await ok('POST', legacy, { as: first, body: claim })).id, asked.id, 'Asking twice keeps one request');
assert.deepEqual((await ok('GET', legacy, { as: second })).requests, [], 'A listener sees only their own requests');
await ok('DELETE', legacy, { as: second, body: { id: asked.id } });
assert.equal((await ok('GET', legacy, { as: first })).requests.length, 2, 'Nobody withdraws the request of another listener');
await ok('DELETE', legacy, { as: first, body: { id: unknown.id } });
const queue = await ok('GET', review, { as: admin });
assert.equal(queue.pending, 1);
assert.deepEqual(queue.requests[0].preview.linkedRecords.map(row => row.kind).sort(), ['run', 'trial', 'vote']);
const approval = { requestId: asked.id, action: 'approve', reason: 'Checked with made-up evidence' };
await refused(400, 'POST', review, { as: admin, body: approval }, 'without the confirmation');
await ok('POST', review, { as: admin, body: { ...approval, confirmation: 'VERIFY SPECIFIC LEGACY OWNERSHIP', independentlyVerified: true } });
assert.equal(count('submission_owners', 'subject_id=? AND record_id IN (?,?)', first.subject, old.id, old.run), 3, 'The linked records now belong to the listener');
await refused(409, 'POST', review, { as: admin, body: { ...approval, action: 'reject' } }, 'for an answered request');

// Permission for a historical study needs the current notice.
const study = randomUUID();
record('archive_studies', { id: study, target_a: b, target_b: waiting, mode: 'blind', headphone_type: 'ie', start_at: LEGACY, end_at: NOW, notice_version: 'fixture', methodology: 'fixture', source_mode: 'retrospective', seal_after: NOW + 1e6 });
const studies = '/api/my-data/retrospective', { noticeVersion } = await ok('GET', studies, { as: first });
const consent = { studyId: study, enabled: true, acknowledged: true, noticeVersion };
await refused(409, 'PATCH', studies, { as: first, body: { ...consent, studyId: id } }, 'for an unknown study');
await refused(400, 'PATCH', studies, { as: first, body: { ...consent, noticeVersion: 'older' } }, 'with an older notice');
await refused(400, 'PATCH', studies, { as: undecided, body: consent }, 'without the data agreement');
await ok('PATCH', studies, { as: first, body: consent });
assert.equal((await ok('GET', studies, { as: first })).studies[0].opted_in, 1);
assert.equal((await ok('GET', studies, { as: second })).studies[0].opted_in, 0, 'One listener\'s permission is not another\'s');
await ok('PATCH', studies, { as: first, body: { studyId: study, enabled: false } });
assert.equal((await ok('GET', studies, { as: first })).studies[0].opted_in, 0, 'A permission can be taken back');

// An Open comparison needs the listener's own matching run. The song is kept only with permission.
const choices = '/api/comparison-choices';
function openRun(person) {
  const run = randomUUID();
  own('run', run, person);
  record('listening_runs', { id: run, voter_id: person.subject.slice(8), test_mode: 'open', headphone_type: 'ie', target_a_id: b, target_b_id: c, target_a_name: 'A', target_b_name: 'B', protocol_version: 'open-v1', research_context: '{}', result: 'b', intervals: '[]', heard_a: 9, heard_b: 9, overlap_seconds: 9, created_at: NOW });
  return { comparisonId: run, participantId: person.subject.slice(8), targetAId: b, targetBId: c, testMode: 'open', headphoneType: 'ie', result: 'b', shareSong: true, songTitle: 'Made-up song' };
}
const c = target(second, 'approved', 4), withSong = openRun(first), withoutSong = openRun(second);
await refused(409, 'POST', choices, { as: second, body: withSong }, 'for the run of another listener');
await refused(409, 'POST', choices, { as: first, body: { ...withSong, result: 'a' } }, 'with another result than the run');
await refused(403, 'POST', choices, { as: first, body: { ...withSong, targetBId: waiting } }, 'with a target that is not approved');
await ok('POST', choices, { as: first, body: withSong }, 201);
await ok('POST', choices, { as: second, body: withoutSong }, 201);
await refused(409, 'POST', choices, { as: first, body: withSong }, 'twice');
const song = item => world.sql.prepare('SELECT song_title FROM comparison_choices WHERE id=?').get(item.comparisonId).song_title;
assert.deepEqual([song(withSong), song(withoutSong)], ['Made-up song', null], 'Song details follow the listener\'s choice');

// Song suggestions are public, except the admin's own.
await refused(400, 'POST', '/api/suggestions', { as: first, body: { title: ' ', artist: 'Fixture' } }, 'without a title');
await ok('POST', '/api/suggestions', { as: first, body: { title: 'Made-up title', artist: 'Fixture', note: 'x'.repeat(400) } }, 201);
const [suggestion] = await ok('GET', '/api/suggestions');
assert.equal(suggestion.title, 'Made-up title');
assert.equal(suggestion.note.length, 240, 'Long notes are cut');

// A new target always waits for review and says which targets it resembles.
const curve = Array.from({ length: 30 }, (_, index) => `${Math.round(20 * 1000 ** (index / 29))},${index % 3}`).join('\n');
await refused(400, 'POST', '/api/targets', { as: first, body: { name: 'Mine', creator: 'Fixture', csv: curve, visibility: 'private' } }, 'when it is private');
const added = await ok('POST', '/api/targets', { as: first, body: { name: 'Mine', creator: 'Fixture', csv: curve, headphoneType: 'ie', status: 'approved' } }, 201);
assert.equal(added.status, 'pending');
assert.equal(await wins(added.id), undefined, 'A target that waits for review is not public');

// Companion backups: a listener's own, and only in the browser.
const saved = randomUUID(), backups = '/api/companion/backups';
record('companion_preset_history', { id: saved, subject_id: first.subject, model: '5K', name: 'Made-up preset', kind: 'main', main_name: 'Main', saved_at: NOW });
assert.deepEqual((await ok('GET', backups, { as: first })).rows.map(row => row.name), ['Made-up preset']);
assert.deepEqual((await ok('GET', backups, { as: second })).rows, []);
await refused(404, 'DELETE', backups, { as: second, body: { id: saved } }, 'for the backup of another listener');
await refused(403, 'GET', backups, { as: { ...first, ...admin } }, 'from the phone app');
await refused(400, 'GET', backups + '?offset=-1', { as: first }, 'with a wrong page');
await ok('DELETE', backups, { as: first, body: { id: saved } });
assert.equal(count('companion_preset_history'), 0);

// The Community reference needs its own permission. The private history link and the public profile need the YinYangEQ account.
await refused(403, 'GET', '/api/community-preferences/reference', { as: first }, 'without the Community permission');
await refused(400, 'POST', '/api/community-preferences/reference', { as: first, body: { action: 'delete' } }, 'with an unknown action');
await refused(409, 'POST', '/api/my-data/yinyangeq-link', { as: first, body: { code, payload: {} } }, 'before that account exists');
await refused(409, 'GET', '/api/owner-research/yinyangeq/devices', { as: admin }, 'before that account exists');
assert.deepEqual((await ok('GET', '/api/public-profiles/yinyangeq')).entries, []);
await refused(409, 'GET', '/api/public-profiles/yinyangeq/files/entry/key', {}, 'before that account exists');

// Admin reads that change nothing.
assert.deepEqual((await ok('GET', '/api/owner-research/embed-shootouts', { as: admin })).shootouts, []);
await refused(404, 'GET', '/api/owner-research/embed-shootouts?id=abcdefghjk', { as: admin }, 'for a shootout that is not shared');
assert.ok((await ok('GET', '/api/owner-research/ranking-changes', { as: admin })).rows.length, 'The removal left a ranking change');
assert.equal((await ok('GET', '/api/owner-research/community-pilot', { as: admin })).publicReady, false);
await refused(400, 'GET', '/api/owner-research/community-pilot?v2Cutoff=soon', { as: admin }, 'with a wrong date');
await refused(400, 'PATCH', '/api/owner-research/community-pilot', { as: admin, body: { kind: 'community', id, excluded: true, note: ' ' } }, 'without a reason');

// Recordings: exact parts, no body for HEAD, and names that are not in the list do not exist.
const file = new Uint8Array(1000).map((_, index) => index % 251);
world.env.ASSETS = { fetch: async part => {
  const [, from, to] = part.headers.get('Range').match(/bytes=(\d+)-(\d+)/).map(Number);
  return new Response(file.slice(from, to + 1), { status: 206, headers: { 'Content-Range': `bytes ${from}-${to}/${8388608}` } });
} };
const audio = '/api/listening-audio/library-001';
const partial = await call('GET', audio, { headers: { Range: 'bytes=10-19' } });
assert.equal(partial.status, 206);
assert.match(partial.headers.get('Content-Range'), /^bytes 10-19\/\d+$/);
assert.equal(partial.headers.get('Content-Length'), '10');
assert.ok(partial.private, 'Recordings are not kept by a shared cache');
assert.equal((await call('GET', audio, { headers: { Range: 'bytes=20-10' } })).status, 416);
const head = await call('HEAD', audio);
assert.deepEqual([head.status, head.text], [200, '']);
for (const name of ['library-999', 'constructor', '__proto__']) for (const route of ['audio', 'waveform'])
  assert.equal((await call('GET', `/api/listening-${route}/${name}`)).status, 404, `${name} is not a recording`);
delete world.env.ASSETS;
for (const route of ['audio', 'waveform']) assert.equal((await call('GET', `/api/listening-${route}/library-001`)).status, 503);
console.log(`${ADMIN.length + LISTENER.length} requests to ${world.names.length} API routes are refused without the right sign-in, and refusals change nothing.`);
