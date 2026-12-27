// A finished Guided run may name only a target that is public now. The name of one that waits for review, was
// refused or never reached the site stays out of the research records.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { routeWorld } from '../../route-fixture.mjs';

const { outputFiles } = await build({
  stdin: { contents: "export * from './lib/guided-tuning'; export { guidedResearchRecord } from './lib/guided-research'; export { GUIDED_RESEARCH_NOTICE_VERSION } from './lib/guided-research-notice';", resolveDir: resolve('site') },
  bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'error', alias: { '@': resolve('site') },
});
const compiled = { exports: {} };
new Function('module', 'exports', 'require', outputFiles[0].text)(compiled, compiled.exports, createRequire(import.meta.url));
const guided = compiled.exports;

const { call, listener, record, stored, sql } = await routeWorld(['guided-research']);
const person = listener(), bands = [{ hz: 72, gain: 4 }, { hz: 1650, gain: -2.5 }, { hz: 10200, gain: 3 }, { hz: 300, gain: -1.2 }];
const target = status => record('targets', { id: randomUUID(), name: `Name of a target: ${status}`, creator: 'Fixture', points: '[]', status, created_at: 1 }).id;
function save(targetId) {
  const run = guided.guidedResearchRecord({
    protocol: guided.GUIDED_PROTOCOL, runId: randomUUID(), walk: [{ step: 0, bands }], bands, step: 0, stage: 'result', chosen: 'tuned',
    sound: { kind: 'file', name: 'fixture.wav', digest: 'b'.repeat(64) }, blind: { state: 'skipped', rounds: [] },
    tries: { method: guided.TRIES_METHOD, first: bands, again: bands, kept: 'again', how: 'close' },
    baseline: { mode: 'target', name: 'Fixture', targetId, sampleRate: 48000, filters: [], preamp: -3, target: [[20, 1], [20000, 0]], predicted: [[20, 1], [20000, 0]] },
  });
  return call('POST', '/api/guided-research', { as: person, body: { id: randomUUID(), noticeVersion: guided.GUIDED_RESEARCH_NOTICE_VERSION, acknowledged: true, record: run } });
}
const saved = await save(target('approved'));
assert.equal(saved.status, 201, saved.text);
assert.equal(sql.prepare('SELECT start_label FROM guided_tuning_sessions').get().start_label, 'Name of a target: approved');
for (const id of [target('pending'), target('rejected'), randomUUID()]) {
  const before = stored(), answer = await save(id);
  assert.equal(answer.status, 400, answer.text);
  assert.ok(!answer.text.includes('Name of a target'), 'The answer does not say the name either');
  assert.deepEqual(stored(), before);
}
console.log('PASS Guided runs name only public targets: pending, refused and unknown ones are not stored.');
process.exit(0);
