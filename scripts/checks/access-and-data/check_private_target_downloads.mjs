// A download is recorded for research only when its target is public. Every other download is answered normally and nothing is
// stored, so the file still arrives in a tab that runs an older page. Made-up data in memory.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { routeWorld } from '../../route-fixture.mjs';

const world = await routeWorld(['preference-exports']);
const curve = Array.from({ length: 40 }, (_, i) => [20 + i * 100, i % 5]);
const target = (name, status) => {
  const id = randomUUID();
  world.record('targets', { id, name, creator: 'Someone', points: JSON.stringify(curve), status, created_at: 1 });
  return id;
};
const listener = world.listener();
const variant = { bands: 10, method: 'joint', priority: 'close', preamp: -3, rms: .4, filters: [{ type: 'PK', hz: 100, gain: 3, q: 1 }] };
const send = (targetId, extra = {}) => world.call('POST', '/api/preference-exports', { as: listener, body: {
  targetId, targetName: 'Secret curve', targetCreator: 'Typed by the page', exportKind: 'original-target', format: 'csv',
  filename: 'original-target.csv', contents: 'hz,db', settings: { sampleRate: 48000 }, curve, ...extra,
} });
const stored = table => world.sql.prepare(`SELECT * FROM ${table}`).all();

for (const [label, id] of [
  ['private', randomUUID()], ['imported', 'imported:' + randomUUID()],
  ['waiting', target('Waiting curve', 'pending')], ['rejected', target('Rejected curve', 'rejected')],
]) for (const extra of [{}, { exportKind: 'preference-target', filename: 'preference-target.csv' }, { exportKind: 'eq', format: 'txt', filename: 'eq.txt', measurementName: 'Synthetic', variant }]) {
  const answer = await send(id, extra);
  assert.deepEqual([answer.status, answer.json], [200, { recorded: false }], `${label}, ${extra.exportKind ?? 'original-target'}`);
  assert.equal(stored('preference_exports').length, 0, `A ${label} target must not be stored.`);
  assert.ok(!stored('submission_owners').some(row => row.record_kind === 'export'));
}

assert.equal((await send(target('Public curve', 'approved'))).status, 201);
assert.equal((await send('flat')).status, 201);
assert.deepEqual(stored('preference_exports').map(row => [row.target_name, row.target_creator]), [['Public curve', 'Someone'], ['Flat reference', 'Reference']], 'Name and credit come from the database.');
console.log('PASS downloads: private, imported and unreviewed targets are never stored; public ones are, under their public name.');
