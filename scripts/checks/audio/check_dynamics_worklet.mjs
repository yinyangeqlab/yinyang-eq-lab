// The sound processor behind the Dynamics slider: a mono song reaches both ears, and the slider goes back to zero without a click.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const rate = 48000; let Processor;
vm.runInNewContext(fs.readFileSync(new URL('../../../public/dynamic-range-worklet.js', import.meta.url), 'utf8'), { sampleRate: rate, AudioWorkletProcessor: class { port = { postMessage() {} }; }, registerProcessor(_name, value) { Processor = value; }, Float32Array, Math });

/** Sends a tone through one processor, with one or two input channels, and moves the slider while it sounds. */
function play(channels, moves, seconds) {
  const processor = new Processor(), blocks = Math.round(seconds * rate / 128), [left, right, source] = [0, 0, 0].map(() => new Float32Array(blocks * 128));
  for (let block = 0; block < blocks; block++) {
    for (const [at, amount] of moves) if (block === Math.round(at * rate / 128)) processor.port.onmessage({ data: { amount } });
    const tone = Float32Array.from({ length: 128 }, (_, i) => .1 * Math.sin(2 * Math.PI * 1000 * (block * 128 + i) / rate)), out = [new Float32Array(128), new Float32Array(128)];
    processor.process([channels === 1 ? [tone] : [tone, new Float32Array(128)]], [out]); source.set(tone, block * 128); left.set(out[0], block * 128); right.set(out[1], block * 128);
  }
  return { left, right, source };
}

for (const amount of [0, 1]) {
  const mono = play(1, [[0, amount]], 2);
  assert.ok(mono.right.some(x => x !== 0) && mono.left.every((x, i) => x === mono.right[i]), 'A mono song plays in both ears');
}
assert.ok(play(2, [[0, 1]], 1).right.every(x => x === 0), 'A stereo song with a silent side stays silent there');
for (const amount of [1, -1]) {
  const back = play(2, [[0, amount], [3, 0]], 6), gain = [];
  for (let i = 2 * rate; i < 6 * rate; i++) if (Math.abs(back.source[i]) > .05) gain.push([i, 20 * Math.log10(back.left[i] / back.source[i])]);
  assert.ok(Math.abs(gain[0][1]) > 1, 'The slider changes the level');
  assert.ok(gain.every(([i, db], n) => !n || Math.abs(db - gain[n - 1][1]) <= .05 * (i - gain[n - 1][0])), 'Moving the slider back to zero glides without a jump');
  assert.ok(back.left.slice(5 * rate).every((x, i) => x === back.source[i + 5 * rate]), 'After the glide the song passes unchanged again');
}
console.log('PASS dynamics processor: mono in both ears, and a slider that returns to zero without a click.');
