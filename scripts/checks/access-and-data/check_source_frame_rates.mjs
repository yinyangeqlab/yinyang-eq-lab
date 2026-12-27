import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { loadFrameRates, sourceBitrateAt } from '../../../site/lib/source-encoding.ts';

const { recordings } = JSON.parse(readFileSync('site/data/listening-source-details.json', 'utf8'));
const tables = 'site/data/source-frame-rates/';
const variable = Object.keys(recordings).filter(id => recordings[id].format === 'MP3' && recordings[id].mode !== 'CBR').sort();
assert.deepEqual(readdirSync(tables).sort(), variable.map(id => `${id}.json`), 'Every recording with a changing bitrate has one table, and no other has');
for (const [id, details] of Object.entries(recordings)) assert.ok(!('frameRates' in details), `${id}: the tables stay out of the file that every player loads`);
for (const id of variable) {
  const details = recordings[id], table = JSON.parse(readFileSync(`${tables}${id}.json`, 'utf8'));
  assert.equal(table.sourceSha256, details.sourceSha256, `${id}: the table belongs to this file`);
  const complete = { ...details, frameRates: table.frameRates }, length = details.samplesPerFrame / details.sampleRate;
  let sum = 0;
  for (let frame = 0; frame < details.frameCount; frame++) {
    const rate = sourceBitrateAt(complete, (frame + .5) * length - (details.encoderDelaySamples ?? 0) / details.sampleRate);
    assert.ok(rate, `${id}: frame ${frame} has a bitrate`);
    sum += rate;
  }
  assert.ok(Math.abs(sum / details.frameCount / details.bitrate - 1) < .01, `${id}: the frames add up to the average`);
}
assert.equal(typeof loadFrameRates, 'function');
console.log(`PASS bitrate tables of ${variable.length} recordings, each in its own file.`);
