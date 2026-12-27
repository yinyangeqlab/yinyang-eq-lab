// What the admin page says about Community answers after an exclusion, a withdrawal and a changed target.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { routeWorld } from '../../route-fixture.mjs';

const REFERENCE = '/api/community-preferences/reference', PERSONAL = '/api/community-preferences/personal', PILOT = '/api/owner-research/community-pilot';
const noticeVersion = readFileSync('site/lib/community-notice.ts', 'utf8').match(/COMMUNITY_NOTICE_VERSION\s*=\s*"([^"]+)"/)[1];
const RealDate = Date;
// The middle of next month, so that no case meets the end of one.
let shift = RealDate.UTC(new RealDate().getUTCFullYear(), new RealDate().getUTCMonth() + 1, 15) - RealDate.now();
const wait = milliseconds => { shift += milliseconds; };
function startTestClock() {
  globalThis.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [RealDate.now() + shift])); }
    static now() { return RealDate.now() + shift; }
  };
}
async function world(...names) {
  const w = await routeWorld(names), { call, own, record, sql } = w;
  return { ...w,
    listener() { const who = w.listener(); sql.prepare('UPDATE privacy_sessions SET expires_at=? WHERE subject_id=?').run(RealDate.now() * 2, who.subject); return who; },
    target(owner, n, reference_system = '') {
      const id = randomUUID(); own('target', id, owner);
      record('targets', { id, name: 'Fixture ' + n, creator: 'Fixture', status: 'approved', headphone_type: 'ie', created_at: 1, reference_system,
        points: JSON.stringify(Array.from({ length: 60 }, (_, i) => [Math.round(20 * 1000 ** (i / 59)), Math.sin(i / 9 + n)])) });
      return id;
    },
    async share(as, enabled) { const r = await call('PATCH', PERSONAL, { as, body: { enabled, acknowledged: true, noticeVersion } }); assert.equal(r.status, 200, r.text); return r.json.token; },
    async moderate(kind, id, excluded) { const r = await call('PATCH', PILOT, { as: w.admin, body: { kind, id, excluded, note: 'Fixture' } }); assert.equal(r.status, 200, r.text); },
    reference: (as, body) => call('POST', REFERENCE, { as, body: { headphoneType: 'ie', rig: '711', setupFingerprint: 'a'.repeat(64), ...body } }),
  };
}
const heard = (start, end) => [0, 1].map(side => ({ side, start, end, rate: 1 }));
const answer = (w, as, open, more = {}) => w.reference(as, { action: 'answer', id: open.assignment.id, result: 'a', recordingId: open.assignment.recordingId, intervals: heard(0, 6), ...more });
startTestClock();

{
  const w = await world('community-preferences/reference', 'community-preferences/personal', 'owner-research/community-pilot'), p = w.listener();
  const rigs = ['711', '5128', ''], classes = ['matching', 'other', 'unlabelled'], ids = rigs.map((rig, n) => w.target(p, n, rig));
  await w.share(p, true);
  let open = (await w.reference(p, { action: 'start' })).json;
  const block = open.block;
  while (!open.complete) { wait(20_000); const r = await answer(w, p, open); assert.equal(r.status, 200, r.text); open = r.json; }
  const catalog = w.sql.prepare('SELECT id FROM community_catalogs').get().id;
  const counted = async () => {
    const { analysis, v2 } = (await w.call('GET', `${PILOT}?catalog=${catalog}&v2Cutoff=${new Date().toISOString()}`, { as: w.admin })).json;
    for (const row of v2.catalogs[0]?.primary.rows ?? []) assert.equal(row.rigClass, classes[ids.indexOf(row.id)], 'the rig of each curve reaches the report');
    return [analysis.completeBlocks, v2.completion.scoreableBlocks ?? 0, v2.exclusions.moderatedBlocks];
  };
  assert.deepEqual(await counted(), [1, 1, 0]);
  // All on one day: exclude, let back in, and exclude again.
  await w.moderate('community-reference', block, true); assert.deepEqual(await counted(), [0, 0, 1]);
  await w.moderate('community-reference', block, false); assert.deepEqual(await counted(), [1, 1, 0], 'a block that was let back in counts');
  await w.moderate('community-reference', block, true); await w.moderate('community-reference', block, false);
  assert.equal(w.count('community_moderation'), 1);
  const missing = await w.call('PATCH', PILOT, { as: w.admin, body: { kind: 'community-reference', id: randomUUID(), excluded: true, note: 'Fixture' } });
  assert.equal(missing.status, 404, 'an unknown record is not reported as changed'); assert.equal(w.count('community_moderation'), 1);
  await w.share(p, false); await w.share(p, true);
  assert.deepEqual(await counted(), [0, 0, 0], 'answers given before a withdrawal stay out after a new agreement');
}
{
  const w = await world('community-preferences/personal', 'owner-research/community-pilot'), p = w.listener(), q = w.listener();
  const [a, b] = [0, 1].map(n => w.target(p, n)).sort(), tokens = new Map([[p, await w.share(p, true)], [q, await w.share(q, true)]]);
  const choose = async (as, targetAId, targetBId, result) => {
    const id = randomUUID(), r = await w.call('POST', PERSONAL, { as, body: { id, consentToken: tokens.get(as), noticeVersion, targetAId, targetBId, result, headphoneType: 'ie',
      setupFingerprint: 'a'.repeat(64), recordingId: '', intervals: [], matchedPassageRequired: false, phase: 'explore', roundNumber: 1, schedulerVersion: 'personal-v3',
      candidateIds: [a, b], excludedIds: [], musicMode: 'pool', loudnessTarget: '-16', channelMode: 'off' } });
    assert.equal(r.status, 201, r.text); return id;
  };
  const summary = async () => (await w.call('GET', PILOT, { as: w.admin })).json.adaptive.pairs.map(pair => [pair.accounts, pair.accountMean]);
  const tie = await choose(p, a, b, 'tie'); await choose(p, b, a, 'b');
  assert.deepEqual(await summary(), [[1, .75]], 'a tie and a win, with the pair shown both ways round');
  await choose(q, b, a, 'a'); assert.deepEqual(await summary(), [[2, .375]]);
  await w.moderate('community', tie, true); assert.deepEqual(await summary(), [[2, .5]]);
  await w.share(q, false); await w.share(q, true); assert.deepEqual(await summary(), [[1, 1]], 'withdrawn choices stay out');
  w.sql.prepare("UPDATE targets SET reference_system='5128' WHERE id=?").run(a);
  assert.deepEqual(await summary(), [], 'choices about an earlier version of a target stay out');
}
{
  const w = await world('community-preferences/reference', 'community-preferences/personal', 'owner-research/community-pilot'), p = w.listener();
  [0, 1, 2].forEach(n => w.target(p, n));
  const hidden = randomUUID();
  w.record('privacy_accounts', { subject_id: 'invite:layout-test-only' });
  w.asHistory(() => w.record('submission_owners', { record_kind: 'target', record_id: hidden, subject_id: 'invite:layout-test-only', session_hash: 'x' }));
  w.record('targets', { id: hidden, name: 'Test', creator: 'Fixture', points: '[[20,1],[20000,2]]', status: 'approved', headphone_type: 'ie', created_at: 1 });
  await w.share(p, true);
  const open = (await w.reference(p, { action: 'start' })).json;
  assert.equal(JSON.parse(w.sql.prepare('SELECT catalog_json FROM community_catalogs').get().catalog_json).length, 3, 'a target of the test account is never drawn');
  assert.match((await answer(w, p, open)).json.error, /elapsed/, 'more playback than time has passed');
  wait(900_000);
  assert.equal((await answer(w, p, open, { recordingId: 'other' })).status, 400, 'an answer for another song');
  assert.match((await answer(w, p, open, { intervals: heard(5000, 5006) })).json.error, /exceeds/, 'playback past the end of the song');
  assert.equal(w.count('community_reference_assignments', 'result IS NOT NULL'), 0);
  const block = w.sql.prepare('SELECT * FROM community_reference_blocks').get(), catalog = w.sql.prepare('SELECT * FROM community_catalogs').get();
  for (let i = 0; i < 24; i++) {
    const id = randomUUID();
    w.record('community_catalogs', { ...catalog, id, period: `2026-01 · r${i} · unrestricted-targets-v2` });
    w.asHistory(() => w.record('community_reference_blocks', { ...block, id: randomUUID(), catalog_id: id }));
    if (i < 22) continue;
    const { v2 } = (await w.call('GET', `${PILOT}?v2Cutoff=${new Date().toISOString()}`, { as: w.admin })).json;
    assert.equal(v2.status === 'analysis-limit', i === 23, `${i + 2} catalogs`);
  }
}
{
  // Older submissions without an account get a name only when one account alone has used that browser ID.
  const w = await world('owner-research'), p = w.listener(), q = w.listener(), browser = randomUUID(), shared = randomUUID();
  w.record('listener_nicknames', { subject_id: p.subject, nickname: 'Fixture' });
  const run = (voter_id, owner) => {
    const id = randomUUID(); if (owner) w.own('run', id, owner);
    w.asHistory(() => w.record('listening_runs', { id, voter_id, test_mode: 'open', headphone_type: 'ie', target_a_id: 'a', target_b_id: 'b', target_a_name: 'A', target_b_name: 'B', result: 'a', intervals: '[]', protocol_version: 'free-listening-v1', created_at: Date.now() }));
    return id;
  };
  run(browser, p); const old = [run(browser), run(browser)];
  run(shared, p); run(shared, q); const unclear = run(shared);
  const names = new Map((await w.call('GET', '/api/owner-research', { as: w.admin })).json.listeningRuns.map(row => [row.id, row.matchedNickname]));
  assert.deepEqual(old.map(id => names.get(id)), ['Fixture', 'Fixture']); assert.equal(names.get(unclear), null);
}
console.log('PASS Community admin: exclusions and their undoing on one day, withdrawals, changed targets, both side orders, refused answers, catalog limit, matched names.');
process.exit(0);
