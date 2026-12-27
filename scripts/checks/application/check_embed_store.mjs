// Shareable shootouts: who may open the private results, what a listener sees before voting, what is stored and what is refused.
// The real routes run over the real schema with made-up curves.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { EMBED_MAX_RUNS, EMBED_RETENTION_DAYS, newManageKey, newShootoutId, planRounds, summarize } from '../../../site/lib/embed-shootout.ts';
import { routeWorld } from '../../route-fixture.mjs';

const world = await routeWorld(['embed-shootouts', 'embed-shootouts/[id]', 'embed-shootouts/[id]/votes', 'embed-shootouts/[id]/results', 'owner-research/embed-shootouts']);
const { admin, call, count, record, sql, stored } = world, DAY = 86_400_000;
const curves = JSON.parse(readFileSync('site/data/curve-credits.json', 'utf8')).targets;
const open = curves.filter(curve => curve.license === 'MIT').slice(0, 3).map(curve => curve.id), closed = curves.find(curve => !['MIT', 'CC BY 4.0'].includes(curve.license)).id;
sql.exec('DELETE FROM targets');
for (const [index, id] of [...open, closed].entries()) record('targets', { id, name: 'Made-up curve ' + index, creator: 'Fixture', status: 'approved', headphone_type: 'ie', created_at: Date.now(),
  points: JSON.stringify(Array.from({ length: 60 }, (_, step) => [Math.round(20 * 1000 ** (step / 59)), Math.sin(step / 9 + index)])) });

const pair = open.slice(0, 2);
async function create(targetIds = pair, options) {
  const reply = await call('POST', '/api/embed-shootouts', { body: { title: 'Fixture', targetIds }, ...options });
  return { ...reply, path: '/api/embed-shootouts/' + reply.json.id, manager: { bearer: reply.json.manageKey } };
}
const picks = (winner = 'a') => ['noise', 'pad', 'beat'].map((signal, round) => ({ round, winner, flipped: false, signal }));
const vote = (shootout, body = {}, options) => call('POST', shootout.path + '/votes', { body: { picks: picks(), ...body }, ...options });
const runs = shootout => count('embed_shootout_runs', 'shootout_id=?', shootout.json.id);
async function refused(expected, message, request) {
  const before = stored(), reply = await request();
  assert.equal(reply.status, expected, message);
  assert.equal(stored(), before, message + ': nothing changed');
  return reply;
}

const shootout = await create(), other = await create();
assert.equal(shootout.status, 201);
assert.ok(!stored().includes(shootout.json.manageKey), 'Only a hash of the manage key is stored');
for (const [message, targetIds] of [['one target', open.slice(0, 1)], ['the same target twice', [open[0], open[0]]], ['a target without an open license', [open[0], closed]]])
  await refused(400, 'No shootout from ' + message, () => create(targetIds));

{
  const before = await call('GET', shootout.path);
  assert.equal(before.status, 200);
  assert.equal(before.json.bands.length, 2);
  for (const name of ['Made-up curve', ...pair]) assert.ok(!before.text.includes(name), 'The names stay hidden before a vote');
  await refused(400, 'An unfinished run', () => vote(shootout, { picks: picks().slice(1) }));
  const practice = await refused(201, 'A practice run', () => vote(shootout, { practice: true, run: randomUUID() }));
  assert.deepEqual([practice.json.reveal.map(target => target.id), practice.json.stored], [pair, false]);
  const after = await vote(shootout);
  assert.deepEqual([after.status, after.json.stored, after.json.crowd.runs, runs(shootout)], [201, true, 1, 1]);
  assert.deepEqual(after.json.reveal.map(target => target.name), ['Made-up curve 0', 'Made-up curve 1'], 'A vote reveals the names');
}

{
  // A reply can get lost. The page then sends the same run again, and it still counts once.
  const run = randomUUID(), first = await vote(shootout, { run }), again = await refused(201, 'The same run again', () => vote(shootout, { run }));
  assert.deepEqual(again.json, first.json, 'The second answer is the same as the first');
  assert.equal(runs(shootout), 2);
  await vote(shootout, { run: randomUUID() });
  for (const ignored of [undefined, null, 7, 'listener', run + '0', [run], { run }]) {
    assert.equal((await vote(shootout, { run: ignored })).status, 201);
    assert.equal((await vote(shootout, { run: ignored })).status, 201);
  }
  assert.equal(runs(shootout), 17, 'Another run counts, and so does every run without a valid ID');
  assert.deepEqual(sql.prepare('SELECT id FROM embed_shootout_runs').all().filter(row => !/^[0-9a-f-]{36}$/.test(row.id)), [], 'Nothing but a random ID is stored');
  assert.equal((await refused(201, 'A run ID of another shootout', () => vote(other, { run }))).json.stored, false);
}

const results = shootout.path + '/results', share = { body: { ownerShare: true } };
{
  const { bearer } = shootout.manager, last = bearer.endsWith('A') ? 'B' : 'A';
  const wrong = { 'no key': {}, 'another key': { bearer: newManageKey() }, 'the key of another shootout': other.manager, 'one wrong letter': { bearer: bearer.slice(0, -1) + last }, 'a shortened key': { bearer: bearer.slice(0, -1) } };
  for (const [name, as] of Object.entries(wrong)) for (const [method, options] of [['GET'], ['PATCH', share], ['DELETE']]) {
    const reply = await refused(404, `${method} with ${name}`, () => call(method, results, { as, ...options }));
    assert.deepEqual([Object.keys(reply.json), reply.private], [['error'], true]);
  }
  await refused(404, 'The key for an unknown shootout', () => call('GET', `/api/embed-shootouts/${newShootoutId()}/results`, { as: shootout.manager }));

  const opened = await call('GET', results, { as: shootout.manager });
  assert.deepEqual([opened.status, opened.private, opened.json.runs.length, opened.json.ownerShare.enabled], [200, true, 17, false]);
  assert.ok(opened.json.runs.every(row => !('id' in row)), 'The results do not show run IDs');
  await refused(400, 'A choice that is not yes or no', () => call('PATCH', results, { as: shootout.manager, body: { ownerShare: 1 } }));
  assert.equal((await call('PATCH', results, { as: shootout.manager, ...share })).json.ownerShare.enabled, true);
  assert.deepEqual(sql.prepare('SELECT id FROM embed_shootouts WHERE owner_share=1').all().map(row => row.id), [shootout.json.id], 'Sharing changes this shootout only');
}

{
  const full = await create(), run = randomUUID(), filled = JSON.stringify([[0, 1, 0, 0, 0]]);
  sql.exec('BEGIN');
  for (let index = 1; index < EMBED_MAX_RUNS; index++) record('embed_shootout_runs', { id: randomUUID(), shootout_id: full.json.id, listener_kind: 'iem', picks: filled });
  sql.exec('COMMIT');
  assert.equal((await vote(full, { run })).status, 201, 'The last free place');
  for (const [message, body] of [['One run too many', { run: randomUUID() }], ['One run too many without an ID', {}]]) {
    const reply = await refused(201, message, () => vote(full, body));
    assert.deepEqual([reply.json.stored, reply.json.crowd.runs, reply.json.reveal.map(target => target.id)], [false, EMBED_MAX_RUNS, pair], message + ' still gets the reveal');
  }
  assert.equal((await refused(201, 'The last run sent again', () => vote(full, { run }))).json.stored, true);
}

{
  const old = await create(), expire = at => sql.prepare('UPDATE embed_shootouts SET expires_at=? WHERE id=?').run(at, old.json.id);
  const end = () => sql.prepare('SELECT expires_at FROM embed_shootouts WHERE id=?').get(old.json.id).expires_at;
  expire(Date.now() + DAY);
  assert.equal((await call('GET', old.path + '/results', { as: old.manager })).status, 200);
  assert.ok(end() > Date.now() + (EMBED_RETENTION_DAYS - 1) * DAY, 'Opening the results keeps the shootout for longer');
  assert.equal((await vote(old)).json.stored, true);
  const row = sql.prepare('SELECT * FROM embed_shootouts WHERE id=?').get(old.json.id), run = sql.prepare('SELECT * FROM embed_shootout_runs WHERE shootout_id=?').get(old.json.id);
  const asManager = (method, options) => () => call(method, old.path + '/results', { as: old.manager, ...options });
  const kept = [count('embed_shootouts') - 1, count('embed_shootout_runs') - 1];
  for (const [message, status, request] of [['Opening it', 404, () => call('GET', old.path)], ['A vote', 404, () => vote(old)], ['The results', 404, asManager('GET')],
    ['Sharing', 404, asManager('PATCH', share)], ['Deleting', 404, asManager('DELETE')], ['The next shootout', 201, () => create()]]) {
    if (!count('embed_shootouts', 'id=?', old.json.id)) { record('embed_shootouts', row); record('embed_shootout_runs', run); }
    expire(Date.now() - 1);
    assert.equal((await request()).status, status, message + ' after the end');
    assert.deepEqual([count('embed_shootouts', 'id=?', old.json.id), runs(old)], [0, 0], message + ' after the end removes the shootout and its runs');
  }
  assert.deepEqual([count('embed_shootouts') - 1, count('embed_shootout_runs')], kept, 'Shootouts that have not ended stay');
}

{
  // A withdrawn target closes the listening page. The results stay open and keep the names of the other targets.
  const three = await create(open), rounds = planRounds(3).map(({ signal }, round) => ({ round, winner: 'tie', flipped: false, signal }));
  assert.equal((await vote(three, { picks: rounds })).json.stored, true);
  assert.equal((await call('PATCH', three.path + '/results', { as: three.manager, ...share })).status, 200);
  const views = async () => [await call('GET', three.path + '/results', { as: three.manager }), await call('GET', '/api/owner-research/embed-shootouts?id=' + three.json.id, { as: admin })];
  const status = (id, value) => sql.prepare('UPDATE targets SET status=? WHERE id=?').run(value, id);
  for (const gone of [[], [1], [0, 2], [0, 1, 2]]) {
    for (const index of gone) status(open[index], 'withdrawn');
    for (const view of await views()) {
      assert.deepEqual([view.status, view.json.runs.length, view.json.summary.targets.length], [200, 1, 3]);
      assert.deepEqual(view.json.targets.map(target => target.name), open.map((_, index) => gone.includes(index) ? `No longer available (target ${index + 1})` : 'Made-up curve ' + index));
      for (const index of gone) for (const hidden of ['Made-up curve ' + index, open[index]]) assert.ok(!view.text.includes(hidden), 'Nothing names a withdrawn target');
    }
    const closes = gone.length ? 404 : 200;
    assert.equal((await call('GET', three.path)).status, closes);
    if (closes === 404) await refused(404, 'A vote with a withdrawn target', () => vote(three, { picks: rounds }));
    for (const index of gone) status(open[index], 'approved');
  }
}

{
  // With three or four targets a pair is heard with one sound only, so a table by sound would name a best target that nobody preferred.
  const ties = targets => summarize(targets, [{ hour: 0, kind: 'iem', sighted: false, picks: planRounds(targets).map(({ a, b }, round) => [a, b, 2, 0, round % 3]) }]);
  assert.deepEqual([3, 4].map(targets => ties(targets).bySignal), [{}, {}]);
  assert.deepEqual(Object.values(ties(2).bySignal), Array(3).fill({ runs: 1, scores: [.5, .5] }), 'Two targets are compared on every sound');
}

{
  const kept = runs(other);
  assert.equal((await call('DELETE', results, { as: shootout.manager })).json.deleted, true);
  assert.deepEqual([count('embed_shootouts', 'id=?', shootout.json.id), runs(shootout)], [0, 0], 'The shootout and its runs are gone');
  assert.deepEqual([count('embed_shootouts', 'id=?', other.json.id), runs(other)], [1, kept], 'Another shootout stays');
  await refused(404, 'A deleted shootout', () => call('GET', shootout.path));
}

{
  const from = address => ({ counted: true, headers: { 'CF-Connecting-IP': address } });
  for (let index = 0; index < 6; index++) assert.equal((await create(pair, from('192.0.2.7'))).status, 201);
  const seventh = await refused(429, 'A seventh shootout within the hour', () => create(pair, from('192.0.2.7')));
  assert.equal(seventh.headers.get('Retry-After'), '3600');
  assert.equal((await create(pair, from('192.0.2.8'))).status, 201, 'Another address has its own limit');
  assert.ok(!JSON.stringify(sql.prepare('SELECT key FROM public_write_limits').all()).includes('192.0.2'), 'Addresses are not stored');
  sql.exec("UPDATE public_write_limits SET window_start=window_start-1 WHERE key LIKE 'embed-create:%'");
  assert.equal((await create(pair, from('192.0.2.7'))).status, 201, 'The next hour starts from zero');
}
console.log('PASS shareable shootouts: the manage key guards results, sharing and deletion, names stay hidden before a vote, a repeated run counts once, a full shootout still reveals the targets, an expired one is removed, a withdrawn target is not named, and practice and creation limit hold.');
