// Votes, rankings, targets and song suggestions through the real routes and the real schema: a repeated save counts once,
// the target list needs no votes, limits hold per listener, and no answer shows database text or an unapproved name.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { routeWorld } from '../../route-fixture.mjs';

const world = await routeWorld(['listening-runs', 'votes', 'targets', 'targets/removal-request', 'research', 'suggestions', 'community-preferences/personal']);
const { call, count, env, listener, own, record, sql } = world;
const NOW = Date.now(), DAY = 86_400_000, uuid = randomUUID;
const constant = (file, name) => readFileSync('site/lib/' + file, 'utf8').match(new RegExp(`${name}\\s*=\\s*"([^"]+)"`))[1];
const voteDataNoticeVersion = constant('vote-data-notice.ts', 'VOTE_DATA_NOTICE_VERSION');
const eqFit = { engine: 'joint', engineVersion: constant('fitter-settings.ts', 'JOINT_FITTER_VERSION'), bands: 20, rms: 1, preamp: -3, sampleRate: 48000, method: 'joint', filterCount: 20 };
const protocol = 'joint-20-passage-level-v1', passageLevelMatch = { method: 'passage-lufs-v2', start: 0, end: 10, differenceLu: 0.01 };
const intervals = [{ side: 0, start: 0, end: 9, rate: 1 }, { side: 1, start: 0, end: 9, rate: 1 }];
const curve = shift => Array.from({ length: 60 }, (_, index) => [Math.round(20 * 1000 ** (index / 59)), +(4 * Math.sin(index / 9 + shift)).toFixed(3)]);
const version = points => createHash('sha256').update(JSON.stringify(points)).digest('hex');
const ok = async (method, path, options, status = 200) => {
  const answer = await call(method, path, options);
  assert.equal(answer.status, status, `${method} ${path}: ${answer.text.slice(0, 200)}`);
  return answer.json;
};
const first = listener(), second = listener(), points = [curve(0), curve(1), curve(2)];
function target(person, shape, more = {}) {
  const row = { id: uuid(), name: 'Fixture ' + uuid().slice(0, 4), creator: 'Fixture', points: JSON.stringify(shape), status: 'approved', headphone_type: 'ie', created_at: NOW - 2 * DAY, ...more };
  if (person) own('target', row.id, person);
  return record('targets', row).id;
}
const [a, b, c] = points.map((shape, index) => target(index ? null : first, shape));

// A page that lost the first answer sends the same run again. It is stored once, and the vote still goes through.
function assigned(person) {
  const trial = uuid(), voterId = person.subject.slice(8), versions = [version(points[0]), version(points[1])];
  own('trial', trial, person);
  record('ranked_trials', { id: trial, voter_id: voterId, test_mode: 'blind', headphone_type: 'ie', protocol_version: protocol, target_versions: JSON.stringify(versions), side_a: a, side_b: b, issued_at: NOW - 60_000 });
  return { id: uuid(), voterId, trialId: trial, testMode: 'blind', headphoneType: 'ie', targetAId: a, targetBId: b, result: 'a', intervals, voteDataNoticeVersion,
    researchContext: { targetVersions: versions, eqFits: [eqFit, eqFit], passageLevelMatch } };
}
const runs = '/api/listening-runs', ranked = assigned(first);
const answer = await ok('POST', runs, { as: first, body: ranked }, 201);
const before = world.stored();
assert.deepEqual(await ok('POST', runs, { as: first, body: ranked }), answer, 'The same run again gets the same answer');
assert.deepEqual(await ok('POST', runs, { as: first, body: { ...ranked, id: uuid() } }), answer, 'Also under a new run ID, because a trial has one run');
for (const [change, why] of [[{ result: 'b' }, 'another choice'], [{ intervals: [...intervals, { side: 0, start: 20, end: 30, rate: 1 }] }, 'other playback'], [{ targetAId: b, targetBId: a }, 'the sides exchanged']])
  await ok('POST', runs, { as: first, body: { ...ranked, ...change } }, 409).catch(error => { throw Error(why, { cause: error }); });
await ok('POST', runs, { as: second, body: ranked }, 403);
assert.equal(world.stored(), before, 'A repeat changes nothing');
sql.prepare('UPDATE ranked_trials SET issued_at=? WHERE id=?').run(NOW - 3 * 3_600_000, ranked.trialId);
assert.deepEqual(await ok('POST', runs, { as: first, body: ranked }), answer, 'A late repeat is answered too');
sql.prepare('UPDATE ranked_trials SET issued_at=? WHERE id=?').run(NOW - 60_000, ranked.trialId);
const vote = { winnerId: a, loserId: b, voterId: ranked.voterId, trialId: ranked.trialId, testMode: 'blind', headphoneType: 'ie', heardA: 9, heardB: 9, intervals, voteDataNoticeVersion };
await ok('POST', '/api/votes', { as: first, body: vote });
await ok('POST', '/api/votes', { as: first, body: vote }, 409);
assert.equal((await ok('GET', '/api/research')).all.voteCount, 1, 'The choice counts once');

const free = { ...ranked, id: uuid(), trialId: undefined, matchedPassageRequired: false, rankFreeListening: true, intervals: [] };
assert.deepEqual(await ok('POST', runs, { as: first, body: free }, 201), { ok: true, countedInFreeListening: true });
assert.deepEqual(await ok('POST', runs, { as: first, body: free }), { ok: true, countedInFreeListening: true });
await ok('POST', runs, { as: first, body: { ...free, result: 'b' } }, 409);
await ok('POST', runs, { as: second, body: free }, 409);
const together = { ...free, id: uuid() };
assert.deepEqual((await Promise.all([1, 2].map(() => call('POST', runs, { as: first, body: together })))).map(reply => reply.status).sort(), [200, 201], 'Two at once are stored once');
assert.equal((await ok('GET', '/api/research')).freeListening.all.voteCount, 2);

// The list for tools: the rows of the full answer without the ranking, by name, and no vote is read.
const reads = [], prepare = env.DB.prepare;
env.DB.prepare = query => { reads.push(query); return prepare(query); };
const full = await ok('GET', '/api/targets');
reads.length = 0;
const list = await ok('GET', '/api/targets?view=list');
assert.ok(!reads.some(query => /votes|listening_runs|moderation_events/.test(query)), 'The list reads no votes');
const RANKING = ['rating', 'wins', 'losses', 'comparisonGroup', 'groupPlace'];
const plain = rows => rows.map(row => Object.fromEntries(Object.entries(row).filter(([key]) => !RANKING.includes(key)))).sort((x, y) => x.id.localeCompare(y.id));
assert.deepEqual(plain(list), plain(full));
assert.ok(list.every(row => RANKING.every(key => !(key in row))) && full.every(row => RANKING.every(key => key in row)));
assert.deepEqual(list.map(row => row.name), list.map(row => row.name).sort((x, y) => x.localeCompare(y)));

// Names nobody has approved yet stay with the owner.
const csv = shape => shape.map(point => point.join()).join('\n'), upload = (name, shape) => ({ name, creator: 'Fixture', csv: csv(shape) });
const flat = curve(0).map(([hz], index) => [hz, index % 7]);
target(second, flat, { name: 'Unreviewed name', status: 'pending' });
target(second, flat, { name: 'Withdrawn name', status: 'withdrawn' });
const near = await ok('POST', '/api/targets', { as: first, body: upload('Mine', flat) }, 201);
assert.deepEqual([near.matches, near.notice], [[], 'Similar to a target waiting for review.']);
const known = await ok('POST', '/api/targets', { as: first, body: upload('Other', points[1]) }, 201);
assert.deepEqual([known.matches.map(match => match.id), known.notice], [[b], undefined]);
assert.match(sql.prepare('SELECT review_reason FROM targets WHERE id=?').get(near.id).review_reason, /Unreviewed name/, 'The owner still sees all of them');
sql.prepare("UPDATE targets SET status='approved' WHERE id=?").run(near.id);
for (const path of ['/api/targets', '/api/targets?view=list', '/api/research']) assert.doesNotMatch((await call('GET', path)).text, /Unreviewed|Withdrawn|reviewReason/, path);
assert.match((await ok('POST', '/api/targets', { as: first, body: upload('Total shit', points[2]) }, 400)).error, /profanity/);

// What is wrong with an upload is said. A database fault is not.
assert.match((await ok('POST', '/api/targets', { as: first, body: { ...upload('Mine', flat), csv: '20,0' } }, 400)).error, /at least 10 frequency/);
assert.match((await ok('POST', '/api/targets', { as: first, body: { ...upload('Mine', flat), measurement: { type: 'x' } } }, 400)).error, /in ear or over ear/);
assert.match((await ok('POST', '/api/targets', { as: first, body: { ...upload('Mine', flat), submissionKind: 'x' } }, 400)).error, /device-specific/);
env.DB.prepare = query => { if (/"targets"|target_removal_requests/.test(query)) throw Error('no such table: targets'); return prepare(query); };
for (const [method, path, body] of [['POST', '/api/targets', upload('Mine', flat)], ['DELETE', '/api/targets', { id: a }], ['POST', '/api/targets/removal-request', { id: a }], ['DELETE', '/api/targets/removal-request', { id: uuid() }]]) {
  const { error } = await ok(method, path, { as: first, body }, 503);
  assert.match(error, /^Your (target|request) could not be \w+\. Try again\.$/);
}
env.DB.prepare = prepare;

// Suggestions are public at once: a note is screened like a name, a title only for slurs.
const suggest = (more, person = first, status = 201) => ok('POST', '/api/suggestions', { as: person, body: { title: 'Made-up title', artist: 'Fixture', ...more } }, status);
for (const title of ['Highway to Hell', 'Damn', 'Sunday Bloody Sunday']) await suggest({ title });
await suggest({ note: 'What a shit song' }, first, 400);
for (const field of ['title', 'artist', 'album']) for (const word of ['faggot', 'f_4_g', 'f4ggot']) await suggest({ [field]: word }, first, 400);
sql.prepare('DELETE FROM suggestions').run();
for (const artist of ['Van Dyke Parks', 'Coon-Sanders Nighthawks', 'Made-up band']) await suggest({ artist });

// One listener cannot fill the queue for everybody.
for (let made = 3; made < 10; made++) await suggest({ note: 'Listen to the bass' });
assert.match((await suggest({}, first, 429)).error, /10 songs/);
await suggest({}, second);
sql.prepare('UPDATE suggestions SET created_at=created_at-?').run(DAY);
await suggest({});
for (let made = 2; made < 10; made++) await ok('POST', '/api/targets', { as: first, body: upload('Mine ' + made, flat) }, 201);
assert.match((await ok('POST', '/api/targets', { as: first, body: upload('Mine again', flat) }, 429)).error, /10 targets/);
await ok('POST', '/api/targets', { as: second, body: upload('Theirs', flat) }, 201);

// D1 allows 100 values in one statement. A Personal pool may be larger.
const shared = '/api/community-preferences/personal', noticeVersion = constant('community-notice.ts', 'COMMUNITY_NOTICE_VERSION');
const { token } = await ok('PATCH', shared, { as: first, body: { enabled: true, acknowledged: true, noticeVersion } });
const pool = [a, b, c, ...Array.from({ length: 98 }, () => target(null, points[2]))];
env.DB.prepare = query => {
  const statement = prepare(query);
  return { ...statement, bind: (...values) => { assert.ok(values.length <= 100, `${values.length} values in one statement`); return statement.bind(...values); } };
};
const choice = candidateIds => ({ id: uuid(), consentToken: token, noticeVersion, targetAId: a, targetBId: b, result: 'a', headphoneType: 'ie', setupFingerprint: 'a'.repeat(64), recordingId: '', intervals: [],
  matchedPassageRequired: false, phase: 'explore', roundNumber: 1, schedulerVersion: 'personal-v3', candidateIds, excludedIds: [], loudnessTarget: '-16', channelMode: 'off', eqFits: [eqFit, eqFit] });
assert.equal(pool.length, 101);
await ok('POST', shared, { as: first, body: choice(pool) }, 201);
await ok('POST', shared, { as: first, body: choice([a, b, uuid()]) }, 403);
env.DB.prepare = prepare;
assert.equal(count('community_personal_choices'), 1);

// With 40 targets and 200 votes the public ranking answer stays below 750 KB. No page reads a list per fitter.
const crowd = Array.from({ length: 20 }, () => listener()), forty = sql.prepare("SELECT id FROM targets WHERE status='approved' LIMIT 40").all().map(row => row.id);
const standard = { method: 'standard', bands: 10, filterCount: 10, engine: 'legacy', engineVersion: 'yinyang-standard-close@listening-fitter-v1', sampleRate: 48000, rms: 0.3, preamp: -4 };
world.asHistory(() => {
  for (let made = 0; made < 200; made++) {
    const id = uuid(), run = uuid(), person = crowd[made % 20], winner = forty[made % 40], loser = forty[(made + 1 + made % 7) % 40];
    const heard = { voter_id: person.subject, test_mode: made % 3 ? 'blind' : 'bring', headphone_type: made % 2 ? 'ie' : 'oe', protocol_version: 'matched-passage-v2',
      intervals: JSON.stringify(intervals), heard_a: 9, heard_b: 9, overlap_seconds: 9, created_at: NOW };
    own('vote', id, person);
    own('run', run, person);
    record('listening_runs', { id: run, ...heard, trial_id: id, target_a_id: winner, target_b_id: loser, result: 'a', research_context: JSON.stringify({ eqFits: [standard, standard] }) });
    record('votes', { id, ...heard, winner_id: winner, loser_id: loser, eligible: 1, reason_tags: '[]' });
  }
});
const research = await call('GET', '/api/research');
assert.deepEqual([research.json.all.voteCount, research.json.allFitters.all.voteCount], [201, 201]);
assert.ok(!('fitterCohorts' in research.json));
assert.ok(research.text.length < 750_000, `${research.text.length} characters`);

// Own music: details of the song are left out of the vote when the listener turned them off after the run was saved.
const sharer = listener({ songs: true }), song = uuid(), heard = uuid(), voterId = sharer.subject.slice(8);
world.asHistory(() => {
  record('ranked_trials', { id: song, voter_id: voterId, test_mode: 'bring', side_a: a, side_b: b, issued_at: NOW - 60_000, protocol_version: protocol });
  record('listening_runs', { id: heard, voter_id: voterId, test_mode: 'bring', headphone_type: 'ie', protocol_version: protocol, intervals: JSON.stringify(intervals), heard_a: 9, heard_b: 9, overlap_seconds: 9, created_at: NOW - 1000,
    trial_id: song, target_a_id: a, target_b_id: b, target_a_name: 'A', target_b_name: 'B', result: 'a', song_title: 'Private title', song_artist: 'Private artist', song_album: 'Private album',
    research_context: JSON.stringify({ protocolVersion: protocol, eqFits: [eqFit, eqFit], passageLevelMatch, recordingId: 'private-recording', sha256: 'a'.repeat(64) }) });
  for (const [kind, id] of [['trial', song], ['run', heard]]) { own(kind, id, sharer); record('comparison_records', { record_kind: kind, record_id: id, comparison_id: song }); }
});
sql.prepare('UPDATE privacy_accounts SET share_music=0 WHERE subject_id=?').run(sharer.subject);
await ok('POST', '/api/votes', { as: sharer, body: { ...vote, voterId, trialId: song, testMode: 'bring' } });
assert.deepEqual(Object.values(sql.prepare('SELECT song_title, song_artist, song_album, recording_id, sha256 FROM votes WHERE id=?').get(song)), [null, null, null, null, null]);
console.log(`PASS votes and rankings: repeated saves count once, the target list reads no votes, per-listener limits, no unapproved names or database text, no song details after sharing them was turned off, 101 targets in a pool, ${Math.round(research.text.length / 1000)} KB for 200 votes.`);
