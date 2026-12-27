// A mono song with a left and right correction must reach both ears. A channel splitter gives a mono sound to its left output
// only, so the stage has to ask for two channels before it. Made-up audio nodes stand for the browser's.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../', import.meta.url), { buildSync } = createRequire(new URL('package.json', root))('esbuild');
const code = buildSync({ entryPoints: [fileURLToPath(new URL('site/lib/eq-playback.ts', root))], bundle: true, format: 'cjs', write: false }).outputFiles[0].text, loaded = { exports: {} };
new Function('module', 'exports', code)(loaded, loaded.exports);
const param = () => ({ value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} });
/** A node hands on as many channels as it gets, unless it was told how many it takes. */
const node = kind => ({ kind, to: [], gain: param(), channelCountMode: 'max', connect(next, output = 0, input = 0) { this.to.push([next, output, input]); }, disconnect() {} });
const context = { sampleRate: 48000, currentTime: 0, createGain: () => node('gain'), createIIRFilter: () => node('filter'), createChannelSplitter: () => node('splitter'), createChannelMerger: () => node('merger'), createConvolver: () => node('convolver'), createBuffer: () => ({ copyToChannel() {} }) };
const ears = (from, channels, heard = new Set()) => {
  const passed = from.channelCountMode === 'explicit' ? from.channelCount : channels;
  for (const [next, output, input] of from.to) {
    if (from.kind === 'splitter') { if (output < passed) ears(next, 1, heard); }
    else if (next.kind === 'merger') { heard.add(input); }
    else if (next.kind === 'end') { if (passed === 1) heard.add(0).add(1); else for (let ear = 0; ear < passed; ear++) heard.add(ear); }
    else ears(next, passed, heard);
  }
  return [...heard].sort();
};
const flat = [[20, 0], [20000, 0]], match = { leftPoints: flat, rightPoints: flat, leftLevelDb: 0, rightLevelDb: 2, channelMatchMode: 'auto', channelMatchPreset: null };
for (const correction of [undefined, match]) for (const filters of [[], [{ hz: 1000, gain: 3, q: 1 }]]) for (const channels of [1, 2]) {
  const source = node('source'); loaded.exports.replaceEqStage(context, source, node('end'), filters, undefined, correction);
  assert.deepEqual(ears(source, channels), [0, 1], `${channels === 1 ? 'Mono' : 'Stereo'}, ${filters.length} filters, ${correction ? 'with' : 'without'} a correction: both ears hear it.`);
}
console.log('Mono and stereo songs reach both ears, with and without a left and right correction.');
