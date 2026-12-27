// The outlines a page loads one pack at a time are those of the stored recordings, for every address the players use.
// Stored data only; no recording is read.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const json = path => JSON.parse(readFileSync(`site/data/${path}`, 'utf8'));
execFileSync(process.execPath, ['scripts/prepare-song-outlines.mjs', '--check'], { stdio: 'inherit' });

const asked = [];
const load = (path, imports = {}, globals = {}) => {
  const source = readFileSync(path, 'utf8').replace(/\bimport\(/g, 'fileOf('), exports = {};
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  vm.runInNewContext(outputText, { exports, require: name => imports[name], atob, Float32Array, Uint8Array, ...globals });
  return exports;
};
const outlines = load('site/lib/song-outline.ts'), ids = load('site/lib/waveform-peaks.ts');
const { loadCuratedWaveform } = load('site/lib/load-curated-waveform.ts', { '@/lib/song-outline': outlines, '@/lib/waveform-peaks': ids }, {
  fileOf: async path => {
    const name = path.replace(/^(?:@|\.\.)\/data\//, '');
    if (name.startsWith('song-outlines/')) asked.push(name);
    return { default: json(name) };
  },
});

// What was stored, by recording, read the way the packs' own script does not: from the audio list.
const stored = { ...json('music-waveforms.json'), ...json('listening-pool-waveforms.json') }, levels = json('waveform-levels.json'), strokes = json('song-strokes.json');
const recordings = Object.keys(json('listening-pool-audio-manifest.json'));
assert.ok(recordings.length > 200);
assert.deepEqual(Object.keys(strokes).sort(), [...recordings].sort(), 'every packaged recording has its strokes, and nothing else does');
for (const id of recordings) {
  const old = stored[`/__local-listening-pool/${id}`] ?? stored[`/api/listening-audio/${id}`] ?? stored[Object.keys(stored).find(key => key.startsWith(`/music/shantae/${id.replace('shantae-', '')}.`))];
  assert.ok(old, id);
  const before = asked.length, got = await loadCuratedWaveform(`/api/listening-audio/${id}`);
  assert.deepEqual(got, outlines.decodeOutline(old, levels[id]), id);
  assert.equal(got.waveform.rmsL.length, got.waveform.minL.length, `${id} keeps its levels`);
  assert.equal(asked.length, before + 1, 'one pack for one song');
  assert.equal(await loadCuratedWaveform(id.startsWith('shantae-') ? `/music/shantae/${id.slice(8)}.flac` : `/__local-listening-pool/${id}`), got, 'the local address gives the same outline without another request');
  assert.equal(asked.length, before + 1);

  // The wheel: 48 strokes against the song's own peak.
  const { minL, maxL, minR, maxR } = got.waveform, bins = maxL.length;
  const peaks = Array.from({ length: 48 }, (_, i) => { let peak = 0; for (let k = Math.floor(i * bins / 48); k < Math.floor((i + 1) * bins / 48); k++) peak = Math.max(peak, maxL[k], -minL[k], maxR[k], -minR[k]); return peak; });
  const top = Math.max(.01, ...peaks);
  peaks.forEach((peak, i) => assert.ok(Math.abs(parseInt(strokes[id][i], 16) - peak / top * 15) <= .5001, `${id}, stroke ${i}`));
  assert.equal(strokes[id].length, 48);
}
const before = asked.length;
for (const url of ['', '/api/listening-audio/not-a-song', 'https://example.com/song.mp3', '/api/listening-audio/toString']) assert.equal(await loadCuratedWaveform(url), null, url);
assert.equal(asked.length, before, 'an address without an outline loads no pack');
console.log(`PASS: ${recordings.length} song outlines and wheels, one pack a song.`);
