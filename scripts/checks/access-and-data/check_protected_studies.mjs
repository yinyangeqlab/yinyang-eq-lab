// Protected studies: whose votes a sealed result reads, and that a removed listening run takes its vote out of the
// research summary and the sealed result as it does in the public rankings. The real routes run over the real schema.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { ARCHIVE_TARGETS } from '../../../site/lib/archive-targets.ts';
import { RETROSPECTIVE_NOTICE_VERSION } from '../../../site/lib/legacy-notice.ts';
import { routeWorld } from '../../route-fixture.mjs';

const library = await build({ entryPoints: ['site/lib/archive-v2.ts'], bundle: true, format: 'cjs', write: false, alias: { '@': resolve('site') }, logLevel: 'error' });
const compiled = { exports: {} };
new Function('module', library.outputFiles[0].text)(compiled);
const { ARCHIVE_V2_METHOD, ARCHIVE_V2_NOTICE, boundedHistogram, buildArchiveV2 } = compiled.exports;

// Every account weighs the same, whichever sign-in it uses. Any other id is refused.
const row = (subject_id, comparisons = 1, a_wins = 1) => ({ subject_id, comparisons, a_wins });
const accounts = kind => [row(kind + ':1', 3, 1), row(kind + ':2', 7, 7), row(kind + ':3', 2, 1)];
assert.deepEqual(boundedHistogram(accounts('invite')), { a: 183n, b: 117n });
assert.deepEqual(boundedHistogram(accounts('browser')), { a: 183n, b: 117n });
assert.deepEqual(boundedHistogram([...accounts('invite'), ...accounts('browser')]), { a: 366n, b: 234n });
const noise = scale => scale / 7n;
assert.deepEqual(buildArchiveV2(4, 'study', accounts('browser'), noise), buildArchiveV2(4, 'study', accounts('invite'), noise));
for (const id of ['owner', 'fixture', '', 'legacy:1', 'account:invite:1', 'xbrowser:1', 'Browser:1']) assert.throws(() => boundedHistogram([row(id)]), /Invalid bounded account input/, `"${id}" is refused`);
for (const broken of [[row('browser:1'), row('browser:1')], [row('browser:1', 0, 0)], [row('browser:1', 1, 2)], [row('browser:1', 1, -1)], [row('browser:1', 1.5, 1)]])
  assert.throws(() => boundedHistogram(broken), /Invalid bounded account input/);

const world = await routeWorld(['owner-research/archive', 'owner-research/moderation', 'research']);
const { admin, asHistory, call, count, env, record, sql } = world;
const DAY = 86_400_000, start = (Math.floor(Date.now() / DAY) - 40) * DAY;
const [a, b] = ARCHIVE_TARGETS.map(target => target.id).sort();
const points = shift => JSON.stringify(Array.from({ length: 60 }, (_, index) => [Math.round(20 * 1000 ** (index / 59)), Math.sin(index / 9 + shift)]));
for (const [index, id] of [a, b].entries()) if (!count('targets', 'id=?', id)) record('targets', { id, name: 'Fixture ' + index, creator: 'Fixture', points: points(index), status: 'approved', headphone_type: 'ie', created_at: 1 });

const [, engineVersion] = readFileSync('site/lib/fitter-settings.ts', 'utf8').match(/JOINT_FITTER_VERSION = "([^"]+)"/);
const eqFit = { engine: 'joint', engineVersion, bands: 20, rms: 1, preamp: -3, sampleRate: 48000, method: 'joint', filterCount: 20 };
const protocol_version = 'joint-20-passage-level-v1';
const research_context = JSON.stringify({ protocolVersion: protocol_version, eqFits: [eqFit, eqFit], passageLevelMatch: { method: 'passage-lufs-v2', start: 0, end: 10, differenceLu: 0.01 } });
const intervals = JSON.stringify([{ side: 0, start: 0, end: 9, rate: 1 }, { side: 1, start: 0, end: 9, rate: 1 }]);

function person(subject) {
  if (!subject) return world.listener();
  const session = 'session-' + subject;
  record('privacy_accounts', { subject_id: subject, submissions_enabled: 1, agreement_version: ARCHIVE_V2_NOTICE, agreed_at: 1 });
  record('privacy_sessions', { token_hash: session, subject_id: subject, expires_at: Date.now() + DAY });
  return { subject, session };
}
/** A saved blind vote for `a` with its run, from the first day of study period `period`. */
function vote(from, period) {
  const id = randomUUID(), run = randomUUID();
  const shared = { voter_id: from.subject, test_mode: 'blind', headphone_type: 'ie', protocol_version, intervals, heard_a: 9, heard_b: 9, overlap_seconds: 9, created_at: start + period * 2 * DAY + 5 };
  asHistory(() => {
    record('votes', { id, ...shared, winner_id: a, loser_id: b, eligible: 1, reason_tags: '[]' });
    record('listening_runs', { id: run, ...shared, trial_id: id, target_a_id: a, target_b_id: b, target_a_name: 'A', target_b_name: 'B', research_context, result: 'a' });
    for (const [record_kind, record_id] of [['vote', id], ['run', run]]) record('submission_owners', { record_kind, record_id, subject_id: from.subject, session_hash: from.session });
  });
  return { id, run };
}
function study(period) {
  const id = randomUUID(), start_at = start + period * 2 * DAY;
  asHistory(() => record('archive_studies', { id, target_a: a, target_b: b, mode: 'blind', headphone_type: 'ie', start_at, end_at: start_at + DAY, notice_version: ARCHIVE_V2_NOTICE, methodology: ARCHIVE_V2_METHOD, source_mode: 'prospective' }));
  return id;
}
async function moderate(action, kind, id) {
  const answer = await call('POST', '/api/owner-research/moderation', { as: admin, body: { kind, id, action, reason: 'Made-up reason' } });
  assert.equal(answer.status, 200, answer.text);
}

// The accounts that a seal reads never leave the server, so they are taken from the database's answer.
let read = [], afterRead = () => {};
const { batch } = env.DB;
env.DB.batch = async items => {
  const answers = await batch(items);
  if (items.length !== 3) return answers;
  read = answers[2].results.map(({ subject_id, comparisons, a_wins }) => [subject_id, comparisons, a_wins]).sort();
  afterRead();
  return answers;
};
const seal = studyId => call('POST', '/api/owner-research/archive', { as: admin, body: { action: 'seal', studyId, confirmation: 'SEAL PROTECTED RESULT' } });
const expected = rows => rows.map(([from, comparisons]) => [from.subject, comparisons, comparisons]).sort();
const summary = async () => (await call('GET', '/api/owner-research/archive', { as: admin })).json.planning.rows.reduce((total, item) => total + item.comparisons, 0);

const browser = person(), invited = person('invite:' + randomUUID()), owner = person('owner'), unknown = person('fixture'), withdrawn = person();
sql.prepare('UPDATE privacy_accounts SET submissions_enabled=0 WHERE subject_id=?').run(withdrawn.subject);
const studies = [0, 1, 2, 3, 4].map(study);

// Study 1: browser accounts and invited accounts count together, the shared admin, unknown and withdrawn ones do not.
for (const from of [browser, browser, invited, owner, unknown, withdrawn]) vote(from, 0);
const first = await seal(studies[0]);
assert.equal(first.status, 200, first.text);
assert.deepEqual(read, expected([[browser, 2], [invited, 1]]));
assert.deepEqual([first.json.release.sequence, first.json.release.epsilon], [0, { numerator: 100, denominator: '128' }]);
assert.ok(!first.text.includes(browser.subject) && !first.text.includes(invited.subject), 'the answer names no account');
const again = await seal(studies[0]);
assert.deepEqual([again.json.existing, again.json.release], [true, first.json.release], 'a sealed result is never drawn again');

// Study 2: only browser accounts. Study 3: only invited accounts. Neither stops the next one.
for (const [index, from] of [[1, browser], [2, invited]]) {
  vote(from, index);
  const answer = await seal(studies[index]);
  assert.equal(answer.status, 200, answer.text);
  assert.deepEqual(read, expected([[from, 1]]));
  assert.deepEqual([answer.json.release.sequence, answer.json.release.epsilon], [index, { numerator: 100, denominator: '512' }]);
}

// Study 4: a vote counts only while neither the vote nor its listening run is removed.
const kept = person(), twice = person(), runRemoved = person(), runRestored = person(), voteRemoved = person(), voteRestored = person();
const before = await summary();
const [, , second, gone, back, removed, restored] = [kept, twice, twice, runRemoved, runRestored, voteRemoved, voteRestored].map(from => vote(from, 3));
assert.equal(await summary(), before + 7);
await moderate('remove', 'run', gone.run);
assert.equal(await summary(), before + 6, 'removing a listening run takes its vote out of the summary');
await moderate('restore', 'run', gone.run);
assert.equal(await summary(), before + 7, 'restoring the run brings it back');
for (const [kind, id] of [['run', gone.run], ['run', back.run], ['run', second.run], ['vote', removed.id], ['vote', restored.id]]) await moderate('remove', kind, id);
await moderate('restore', 'run', back.run);
await moderate('restore', 'vote', restored.id);
assert.equal(await summary(), before + 4);

// A run removed between reading and saving: nothing is released, and the next try leaves its vote out.
const late = person(), lateVote = vote(late, 3);
afterRead = () => record('moderation_events', { record_kind: 'run', record_id: lateVote.run, action: 'remove', reason: 'Made-up reason', actor: 'fixture', created_at: Date.now() });
assert.equal((await seal(studies[3])).status, 409);
assert.deepEqual(read, expected([[kept, 1], [twice, 1], [runRestored, 1], [voteRestored, 1], [late, 1]]));
assert.equal(count('archive_releases'), 3);
afterRead = () => {};
assert.equal((await seal(studies[3])).status, 200);
assert.deepEqual(read, expected([[kept, 1], [twice, 1], [runRestored, 1], [voteRestored, 1]]));

// Study 5: nobody voted. The public ranking leaves out the same removed votes as the summary, and the admin's own.
assert.equal((await seal(studies[4])).status, 200);
assert.deepEqual(read, []);
const ranked = (await call('GET', '/api/research')).json;
const official = (await call('GET', '/api/owner-research/archive', { as: admin })).json.planning.rows.reduce((total, item) => total + item.comparisons - item.sharedAdminGroups, 0);
assert.equal(ranked.all.voteCount, official, 'the summary and the public rankings count the same votes');

// A study that still runs cannot be sealed.
const running = randomUUID(), sealedBefore = count('archive_releases');
asHistory(() => record('archive_studies', { id: running, target_a: a, target_b: b, mode: 'blind', headphone_type: 'ie', start_at: start, end_at: Date.now() + DAY, notice_version: ARCHIVE_V2_NOTICE, methodology: ARCHIVE_V2_METHOD, source_mode: 'prospective' }));
assert.equal((await seal(running)).status, 400);

// Only votes made after the agreement count, and a withdrawal while sealing stops the release.
const study6 = study(5), early = person(), agreed = person();
vote(early, 5); vote(agreed, 5);
sql.prepare('UPDATE privacy_accounts SET agreed_at=? WHERE subject_id=?').run(Date.now(), early.subject);
const sharing = (from, enabled) => sql.prepare('UPDATE privacy_accounts SET submissions_enabled=? WHERE subject_id=?').run(enabled, from.subject);
afterRead = () => sharing(agreed, 0);
assert.equal((await seal(study6)).status, 409);
assert.deepEqual(read, expected([[agreed, 1]]));
assert.equal(count('archive_releases'), sealedBefore);
sharing(agreed, 1);
afterRead = () => {};
assert.equal((await seal(study6)).status, 200);

// An older study reads only listeners who gave their permission for it.
const older = randomUUID(), willing = person(), unwilling = person();
const reviewed = [[willing, vote(willing, 6), 1], [unwilling, vote(unwilling, 6), 0]];
asHistory(() => {
  record('archive_studies', { id: older, target_a: a, target_b: b, mode: 'blind', headphone_type: 'ie', start_at: start + 12 * DAY, end_at: start + 13 * DAY, notice_version: RETROSPECTIVE_NOTICE_VERSION, methodology: ARCHIVE_V2_METHOD, source_mode: 'retrospective', seal_after: 1 });
  for (const [{ subject }, { id }, enabled] of reviewed) {
    const request = randomUUID(), about = { record_kind: 'vote', record_id: id, subject_id: subject };
    record('legacy_review_requests', { id: request, ...about, message: 'Made-up reason', status: 'approved', created_at: 1 });
    record('legacy_record_verifications', { ...about, request_id: request });
    record('retrospective_permissions', { study_id: older, subject_id: subject, enabled, notice_version: RETROSPECTIVE_NOTICE_VERSION });
  }
});
const permission = enabled => sql.prepare('UPDATE retrospective_permissions SET enabled=? WHERE subject_id=?').run(enabled, willing.subject);
afterRead = () => permission(0);
assert.equal((await seal(older)).status, 409, 'a permission withdrawn while sealing');
assert.deepEqual(read, expected([[willing, 1]]));
assert.equal(count('archive_releases'), sealedBefore + 1);

console.log('Protected study checks passed: browser and invited accounts, refused ids, study order, removed and restored votes and runs, running studies, votes before the agreement, permissions, and changes while sealing. Synthetic records only.');
