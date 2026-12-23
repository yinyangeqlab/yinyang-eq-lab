/** How loud a passage will sound through an EQ, worked out from its spectrum, so the level can follow the EQ while it is being changed. */
import type { Point } from "./curves";

const SIZE = 8192, WINDOWS = 60;
/** The passage's power as the ear counts it, in twelfths of an octave: [frequency, power]. */
export type PassageEnergy = readonly Point[];

/** In-place FFT. The length is a power of two. */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let length = 2; length <= n; length <<= 1) {
    const a = -2 * Math.PI / length, half = length / 2, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += length) for (let k = 0, cr = 1, ci = 0; k < half; k++) {
      const p = i + k, q = p + half, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr;
      re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
      const next = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = next;
    }
  }
}
/** How strongly the loudness standard (ITU-R BS.1770) counts a frequency, as power. */
export function earWeight(hz: number, rate: number) {
  const w = 2 * Math.PI * hz / rate, c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
  const size = ([a, b, c]: number[]) => (a + b * c1 + c * c2) ** 2 + (b * s1 + c * s2) ** 2;
  let k = Math.tan(Math.PI * 1681.974450955533 / rate), q = .7071752369554196;
  const high = 10 ** (3.999843853973347 / 20), band = high ** .4996667741545416, a = 1 + k / q + k * k;
  const shelf = size([(high + band * k / q + k * k) / a, 2 * (k * k - high) / a, (high - band * k / q + k * k) / a]) / size([1, 2 * (k * k - 1) / a, (1 - k / q + k * k) / a]);
  k = Math.tan(Math.PI * 38.13547087602444 / rate); q = .5003270373238773;
  const d = 1 + k / q + k * k;
  return shelf * size([1, -2, 1]) / size([1, 2 * (k * k - 1) / d, (1 - k / q + k * k) / d]);
}
/** Measures a passage from 60 windows spread over it. */
export function passageEnergy(buffer: AudioBuffer, passage: { start: number; end: number }): PassageEnergy {
  const rate = buffer.sampleRate, from = Math.max(0, Math.floor(passage.start * rate)), to = Math.min(buffer.length, Math.ceil(passage.end * rate));
  const power = new Float64Array(SIZE / 2), hop = Math.max(SIZE / 2, Math.floor((to - from - SIZE) / WINDOWS));
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel);
    for (let at = from; at + SIZE <= to; at += hop) {
      const re = new Float64Array(SIZE), im = new Float64Array(SIZE);
      for (let i = 0; i < SIZE; i++) re[i] = data[at + i] * (.5 - .5 * Math.cos(2 * Math.PI * i / SIZE));
      fft(re, im);
      for (let i = 1; i < SIZE / 2; i++) power[i] += re[i] * re[i] + im[i] * im[i];
    }
  }
  const groups = new Map<number, { power: number; moment: number }>();
  for (let i = 2; i < SIZE / 2; i++) {
    const hz = i * rate / SIZE;
    if (hz > 20000) break;
    const key = Math.round(12 * Math.log2(hz)), group = groups.get(key) ?? { power: 0, moment: 0 }, heard = power[i] * earWeight(hz, rate);
    group.power += heard; group.moment += heard * hz; groups.set(key, group);
  }
  return [...groups.values()].filter(group => group.power > 0).map(({ power, moment }): Point => [moment / power, power]);
}
/** How much louder the passage gets through a response, in dB. The response gives a level in dB for each of the passage's frequencies. */
export function loudnessChange(energy: PassageEnergy, response: readonly number[]) {
  let before = 0, after = 0;
  energy.forEach(([, power], i) => { before += power; after += power * 10 ** (response[i] / 10); });
  return before > 0 && after > 0 ? 10 * Math.log10(after / before) : 0;
}
