// Community reference checks from the first pair to the last through the real route and schema: a reply that got lost, the
// end of the month, a changed target, a block of other headphones, and passages whose five seconds add up to slightly less.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { routeWorld } from '../../route-fixture.mjs';

// The month is part of every block, so the clock starts in the middle of the next one.
const RealDate = Date, today = new RealDate();
let shift = RealDate.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 15) - RealDate.now();
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [RealDate.now() + shift])); }
  static now() { return RealDate.now() + shift; }
};
const setTime = time => { shift = time - RealDate.now(); };

const PATH = '/api/community-preferences/reference', SETUP = 'a'.repeat(64), OTHER = 'b'.repeat(64);
const [, notice] = readFileSync('site/lib/community-notice.ts', 'utf8').match(/COMMUNITY_NOTICE_VERSION = "([^"]+)"/);
const curve = shape => JSON.stringify(Array.from({ length: 60 }, (_, index) => [Math.round(20 * 1000 ** (index / 59)), Math.sin(index / 9 + shape)]));

async function fixture(curves = 3) {
  const world = await routeWorld(['community-preferences/reference', 'owner-research/community-pilot']);
  const author = world.listener();
  const targets = Array.from({ length: curves }, (_, index) => {
    const id = randomUUID();
    world.own('target', id, author);
    world.record('targets', { id, name: 'Fixture ' + index, creator: 'Fixture', points: curve(index), status: 'approved', headphone_type: 'ie', created_at: 1 });
    return id;
  });
  const listener = () => {
    const person = world.listener();
    // Sessions last a day. These people listen into the next month.
    world.sql.prepare('UPDATE privacy_sessions SET expires_at=? WHERE subject_id=?').run(Date.now() * 2, person.subject);
    world.record('community_personal_permissions', { subject_id: person.subject, enabled: 1, notice_version: notice, consent_token: randomUUID(), updated_at: 1 });
    return person;
  };
  const post = (person, body, status = 200) => world.call('POST', PATH, { as: person, body: { headphoneType: 'ie', rig: '711', setupFingerprint: SETUP, ...body } })
    .then(answer => { assert.equal(answer.status, status, answer.text.slice(0, 200)); return answer.json; });
  const start = (person, status) => post(person, { action: 'start' }, status);
  const heard = (from, to) => [0, 1].map(side => ({ side, start: from, end: to, rate: 1 }));
  const answer = (person, check, { result = 'a', status, setup = SETUP, intervals = heard(0, 6) } = {}) => {
    shift += 20_000;
    return post(person, { action: 'answer', id: check.assignment.id, setupFingerprint: setup, result, recordingId: check.assignment.recordingId, intervals: result === 'skip' ? [] : intervals }, status);
  };
  const finish = async (person, check) => { while (!check.complete) check = await answer(person, check); return check; };
  const read = async person => (await world.call('GET', PATH + '?type=ie&rig=711', { as: person }));
  const answers = () => world.sql.prepare('SELECT id,result,playback_json,answered_at FROM community_reference_assignments WHERE result IS NOT NULL ORDER BY id').all().map(row => ({ ...row }));
  return { ...world, targets, listener, start, answer, finish, read, answers, heard };
}

// A reply that got lost: the same answer again goes on with the next check, and the saved answer stays.
{
  const { listener, start, answer, answers, finish } = await fixture();
  const person = listener(), stranger = listener();
  const first = await start(person), second = await answer(person, first), saved = answers();
  assert.deepEqual(await answer(person, first), second, 'The same answer again returns the next check');
  assert.deepEqual(await answer(person, first, { result: 'b' }), second, 'Also after another choice');
  assert.deepEqual(answers(), saved, 'The first answer stays and counts once');
  await start(stranger);
  assert.match((await answer(stranger, first, { status: 409 })).error, /next reference/, "Another listener's check is not taken for one's own");
  assert.match((await answer(stranger, { assignment: { id: randomUUID() } }, { status: 409 })).error, /next reference/);
  let last = second;
  while (last.answered < 9) last = await answer(person, last);
  const done = await finish(person, last), all = answers();
  assert.equal(done.picks.length, 10);
  assert.deepEqual(await answer(person, last), done, 'A lost last reply still brings the picks');
  assert.deepEqual(answers(), all);
}

// The block names the headphones it was started with, so the page can stop before anybody listens with others.
{
  const { listener, start, answer, answers } = await fixture();
  const person = listener(), check = await answer(person, await start(person)), saved = answers();
  assert.equal(check.setupFingerprint, SETUP);
  assert.match((await answer(person, check, { setup: OTHER, status: 409 })).error, /headphone setup assigned/);
  assert.match((await answer(person, check, { setup: OTHER, result: 'skip', status: 409 })).error, /headphone setup assigned/);
  assert.deepEqual(answers(), saved);
}

// The month ends during a check.
{
  const { listener, start, answer, answers, read } = await fixture(), now = new Date();
  const nextMonth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  setTime(nextMonth - 5 * 60_000);
  const person = listener(), first = await start(person), check = await answer(person, first), saved = answers();
  setTime(nextMonth + 60_000);
  for (const late of [check, first]) assert.equal((await answer(person, late, { status: 410 })).error, "This month's checks have closed. Start a new block.");
  assert.equal((await read(person)).json.block, null);
  const fresh = await start(person);
  assert.notEqual(fresh.block, check.block);
  assert.equal((await answer(person, check, { status: 410 })).error, "This month's checks have closed. Start a new block.");
  assert.deepEqual(answers(), saved, 'Late answers are not stored');
}

// One target of the frozen catalog changes: the analysis refuses the whole catalog, so no further check starts.
{
  const { listener, start, answer, finish, answers, read, sql, count, targets, call, admin } = await fixture(12);
  const finished = listener(), halfway = listener(), late = listener();
  const picks = await finish(finished, await start(finished));
  const check = await answer(halfway, await start(halfway)), saved = answers(), blocks = count('community_reference_blocks');
  const analysis = async () => (await call('GET', '/api/owner-research/community-pilot?catalog=' + sql.prepare('SELECT id FROM community_catalogs').get().id, { as: admin })).json.analysis;
  assert.notEqual((await analysis()).status, 'catalog-changed');
  const spare = targets.find(id => !check.assignment.pair.includes(id));
  const CLOSED = 'A reference target changed or became unavailable, so these checks are closed until the next month begins.';
  for (const [change, back] of [["status='removed'", "status='approved'"], [`points='${curve(99)}'`, `points='${curve(targets.indexOf(spare))}'`], ["reference_system='5128'", "reference_system='Unknown'"]]) {
    sql.exec(`UPDATE targets SET ${change} WHERE id='${spare}'`);
    assert.equal((await analysis()).status, 'catalog-changed', change);
    assert.equal((await start(late, 410)).error, CLOSED, change);
    assert.equal((await start(halfway, 410)).error, CLOSED, change);
    assert.equal((await answer(halfway, check, { status: 410 })).error, CLOSED, change);
    assert.equal((await read(halfway)).status, 410);
    assert.equal((await start(finished)).picks.length, picks.picks.length, 'A finished block still shows its picks');
    assert.deepEqual(answers(), saved);
    assert.equal(count('community_reference_blocks'), blocks, 'No block is stored for a check that cannot start');
    sql.exec(`UPDATE targets SET ${back} WHERE id='${spare}'`);
    assert.notEqual((await analysis()).status, 'catalog-changed');
  }
  sql.exec(`UPDATE targets SET name='Another name' WHERE id='${spare}'`);
  assert.equal((await answer(halfway, check)).answered, 2, 'A new name alone changes nothing');
  assert.equal((await start(late)).answered, 0);
  sql.exec(`UPDATE targets SET status='removed' WHERE id='${spare}'`);
  const now = new Date();
  setTime(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 1));
  assert.equal((await start(late)).answered, 0, 'The next month has a catalog of its own');
}

// A passage is stored as start and start + 5. The difference can be a hair below five seconds, which is five seconds.
{
  const { listener, start, answer, heard } = await fixture();
  const from = 14.89655172413793;
  assert.ok(from + 5 - from < 5, 'The example really adds up to less');
  // A few songs end before this passage does, so go on to a listener whose song is longer.
  let person, next;
  do {
    person = listener();
    next = await answer(person, await start(person), { intervals: heard(from, from + 5) }).catch(error => {
      if (!/exceeds the assigned recording/.test(error.message)) throw error;
    });
  } while (!next);
  assert.equal(next.answered, 1);
  assert.match((await answer(person, next, { intervals: heard(from, from + 4.999), status: 400 })).error, /five seconds/, '4.999 s is not enough');
}

// The page: what it does with these answers.
const page = readFileSync('site/app/community-preferences/page.tsx', 'utf8');
assert.ok(page.includes('if (r.status === 410) { setReference(null); setProgress(null); }'), 'A closed check leaves the page, so Start is offered');
assert.ok(page.includes('if (b.assignment && b.setupFingerprint !== setupKey.current) {'), 'A check of other headphones is not opened');
assert.ok(page.includes('if (reference?.complete && !unshared) { setReference(null); setProgress(null); }'), 'Other headphones do not keep the finished block of the first');
assert.match(page, /async function runStart\([^)]*\) \{[^}]*?return;\s*setUnshared\(null\);\s*setReference\(null\);/, 'Unshared picks are never shown as saved');

console.log('PASS community checks: lost reply, other headphones, end of the month, changed target, five seconds that add up to slightly less.');
