// The rules that keep a ranked blind test out of the rankings, and what stops a preset reaction.
// Every case runs the real route and schema, changes one thing, and must store nothing.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { routeWorld } from '../../route-fixture.mjs';

const constant = (file, name) => readFileSync('site/lib/' + file, 'utf8').match(new RegExp(`${name}\\s*=\\s*"([^"]+)"`))[1];
const notice = constant('vote-data-notice.ts', 'VOTE_DATA_NOTICE_VERSION');
const played = (a, b, c, d) => [{ side: 0, start: a, end: b, rate: 1 }, { side: 1, start: c, end: d, rate: 1 }];

{
  const w = await routeWorld(['listening-runs', 'votes', 'research']), who = w.listener(), SECOND = 1000;
  const fit = { engine: 'joint', engineVersion: constant('fitter-settings.ts', 'JOINT_FITTER_VERSION'), method: 'joint', bands: 20, filterCount: 20, rms: 1, preamp: -3, sampleRate: 48000 };
  const curves = [0, 1].map(n => Array.from({ length: 60 }, (_, i) => [Math.round(20 * 1000 ** (i / 59)), +(4 * Math.sin(i / 9 + n)).toFixed(3)]));
  const versions = curves.map(points => createHash('sha256').update(JSON.stringify(points)).digest('hex'));
  const ids = curves.map(points => { const id = randomUUID(); w.own('target', id, who); w.record('targets', { id, name: 'Fixture', creator: 'Fixture', points: JSON.stringify(points), status: 'approved', headphone_type: 'ie', created_at: 1 }); return id; });
  const totals = async () => { const { all } = (await w.call('GET', '/api/research')).json; return [all?.voteCount, all?.tieCount ?? all?.ties, all?.comparisonCount]; };
  /** Issues a ranked pair and sends its result. `trial` and `run` change one thing each. */
  async function send({ age = 60 * SECOND, trial = {}, run = {}, context = {}, counted = false, swap = false, versions: sent }, result = 'a') {
    const trialId = randomUUID(); w.own('trial', trialId, who);
    w.record('ranked_trials', { id: trialId, voter_id: who.subject.slice(8), test_mode: 'blind', headphone_type: 'ie', protocol_version: 'joint-20-passage-level-v1',
      target_versions: JSON.stringify(versions), side_a: ids[0], side_b: ids[1], issued_at: Date.now() - age, ...trial });
    const order = swap ? [1, 0] : [0, 1], before = w.stored();
    const body = { id: randomUUID(), voterId: who.subject.slice(8), trialId, testMode: 'blind', headphoneType: 'ie', targetAId: ids[order[0]], targetBId: ids[order[1]], result,
      intervals: played(0, 9, 0, 9), voteDataNoticeVersion: notice, songTitle: 'Fixture song', ...run,
      researchContext: { rig: '711', recordingId: 'fixture-song', targetVersions: sent ?? order.map(n => versions[n]), eqFits: [fit, fit], passageLevelMatch: { method: 'passage-lufs-v2', start: 0, end: 10, differenceLu: .01 }, ...context } };
    const response = await w.call('POST', '/api/listening-runs', { as: who, body, counted });
    return { status: response.status, error: response.json?.error ?? '', id: body.id, changed: w.stored() !== before };
  }
  const start = await totals(), valid = await send({}, 'tie');
  assert.equal(valid.status, 201, valid.error);
  assert.notDeepEqual(await totals(), start, 'a valid tie counts, so the cases below can tell');
  const saved = w.sql.prepare('SELECT * FROM listening_runs WHERE id=?').get(valid.id);
  assert.equal(saved.song_title, 'Fixture song', 'a blind test keeps which song was heard');
  assert.equal(JSON.parse(saved.research_context).rig, '711'); assert.equal(JSON.parse(saved.research_context).recordingId, 'fixture-song');
  // A hidden check plays one target on both sides. It is stored, and the public answer stays the same.
  const same = { trial: { side_b: ids[0], target_versions: JSON.stringify([versions[0], versions[0]]) }, run: { targetBId: ids[0] }, versions: [versions[0], versions[0]] };
  for (const result of ['a', 'tie']) {
    const before = (await w.call('GET', '/api/research')).text, check = await send(same, result);
    assert.equal(check.status, 201, check.error);
    assert.equal((await w.call('GET', '/api/research')).text, before, 'a check with the same EQ on both sides changes nothing in public: ' + result);
  }
  for (const [name, change, status, message] of [
    ['another browser', { run: { voterId: randomUUID() } }, 409, /does not match/],
    ['another mode', { run: { testMode: 'bring' } }, 409, /does not match/],
    ['swapped sides', { swap: true }, 409, /does not match/],
    ['another headphone category', { run: { headphoneType: 'oe' } }, 409, /category changed/],
    ['an old protocol', { trial: { protocol_version: 'matched-v0' } }, 409, /protocol was updated/],
    ['no passage in common', { run: { intervals: played(0, 5, 5, 10) } }, 400, /same passage/],
    ['more playback than time has passed', { age: 15 * SECOND }, 400, /exceed the elapsed/],
    ['an answer before ten seconds', { age: 9.3 * SECOND, run: { intervals: played(0, 5, 0, 5) } }, 400, /at least 5 seconds/],
    ['a pair from three hours ago', { age: 3 * 3600 * SECOND }, 410, /expired/],
    ['targets that changed since the pair was issued', { trial: { target_versions: '["old","older"]' } }, 409, /Target curves changed/],
  ]) for (const result of ['a', 'tie']) {
    const before = await totals(), refused = await send(change, result);
    assert.equal(refused.status, status, `${name}: ${refused.error}`); assert.match(refused.error, message, name);
    assert.ok(!w.count('listening_runs', 'id=?', refused.id), name + ' is not stored'); assert.deepEqual(await totals(), before, name + ' does not count');
  }
  // A vote after a valid run: refused when it comes hours later, when the owner excluded the run, or when a target lost its approval.
  const voteAfter = async change => {
    const run = await send({}); assert.equal(run.status, 201, run.error);
    const { trial_id: trialId } = w.sql.prepare('SELECT trial_id FROM listening_runs WHERE id=?').get(run.id);
    change(trialId, run.id); const before = await totals();
    const answer = await w.call('POST', '/api/votes', { as: who, body: { winnerId: ids[0], loserId: ids[1], voterId: who.subject.slice(8), trialId, testMode: 'blind', headphoneType: 'ie', heardA: 9, heardB: 9, intervals: played(0, 9, 0, 9), voteDataNoticeVersion: notice } });
    return { status: answer.status, stored: w.count('votes', 'id=?', trialId), counted: JSON.stringify(await totals()) !== JSON.stringify(before) };
  };
  assert.deepEqual(await voteAfter(() => {}), { status: 200, stored: 1, counted: true }, 'a vote in time counts');
  const refusedVote = status => ({ status, stored: 0, counted: false }), target = status => w.sql.prepare('UPDATE targets SET status=? WHERE id=?').run(status, ids[1]);
  assert.deepEqual(await voteAfter(id => w.sql.prepare('UPDATE ranked_trials SET issued_at=? WHERE id=?').run(Date.now() - 3 * 3600 * SECOND, id)), refusedVote(410), 'a vote three hours after its pair');
  assert.deepEqual(await voteAfter((_, id) => w.record('moderation_events', { record_kind: 'run', record_id: id, action: 'remove', reason: 'Fixture', actor: 'owner', created_at: 1 })), refusedVote(409), 'an excluded run');
  assert.deepEqual(await voteAfter(() => target('rejected')), refusedVote(403), 'a target that is no longer approved');
  target('approved');
  let sent = 0, limited;
  while ((limited = await send({ counted: true }, 'tie')).status === 201 && sent < 400) sent++;
  assert.equal(limited.status, 429, `the submission limit after ${sent} results`); assert.ok(!w.count('listening_runs', 'id=?', limited.id));
}
{
  const { approvedEqModels } = await import('../../../site/data/approved-eq-models.ts');
  const model = approvedEqModels.find(item => item.presets.some(preset => preset.preview)), preset = model.presets.find(item => item.preview);
  const w = await routeWorld(['eq-preset-reactions']), who = w.listener();
  const react = (choice, options) => w.call('POST', '/api/eq-preset-reactions', { as: who, body: { model: model.id, preset: preset.id, version: preset.preview.sha256, choice }, ...options });
  const rows = () => JSON.stringify(w.sql.prepare('SELECT * FROM eq_preset_reactions').all());
  assert.equal((await react('up')).status, 200); assert.equal(w.count('eq_preset_reactions'), 1);
  /** Changes the account after the route has read it and just before it writes. */
  async function during(choice, change, undo) {
    const prepare = w.env.DB.prepare, before = rows(); let changed = false;
    w.env.DB.prepare = query => { if (!changed && /^\s*(INSERT INTO|DELETE FROM) eq_preset_reactions/.test(query)) { changed = true; w.sql.exec(change); } return prepare(query); };
    const response = await react(choice);
    w.env.DB.prepare = prepare; w.sql.exec(undo);
    assert.ok(changed); assert.equal(rows(), before, 'nothing is written'); return response.status;
  }
  const expired = 'UPDATE privacy_sessions SET expires_at=1', valid = `UPDATE privacy_sessions SET expires_at=${Date.now() + 9e7}`;
  assert.equal(await during('down', expired, valid), 403);
  assert.equal(await during(null, expired, valid), 403, 'a removal that did not happen is not reported as done');
  assert.equal(await during('down', "UPDATE privacy_accounts SET agreement_version='old'", `UPDATE privacy_accounts SET agreement_version='${notice}'`), 403);
  let sent = 0, limited;
  while ((limited = await react(sent % 2 ? 'up' : 'down', { counted: true })).status === 200 && sent < 400) sent++;
  assert.equal(limited.status, 429, `the submission limit after ${sent} reactions`);
  w.sql.exec('DELETE FROM public_write_penalties');
  assert.equal((await react(null)).status, 200); assert.equal(w.count('eq_preset_reactions'), 0);
  assert.equal((await react(null)).status, 200, 'removing a reaction that is not there is fine');
}
console.log('PASS listening guards: ten rules of ranked blind tests, late and excluded votes, kept song details, submission limits, expired sessions and replaced agreements.');
process.exit(0);
