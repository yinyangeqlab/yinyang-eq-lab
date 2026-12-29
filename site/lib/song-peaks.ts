/** How high a song's peaks can get through any EQ, and how loud it sounds, worked out from a few numbers about the song.
 *
 * The song is split into ranges one octave wide that add up to the song again. An EQ is close to one gain per range, so
 * its output is a sum of those ranges, and a sum never peaks higher than its parts added up. The same output can be
 * written as a sum in several ways, and each gives a limit, so the lowest one counts. Nothing here needs the EQ to be
 * rendered, so a level can follow a control while it is dragged. */

import { earWeight } from "./passage-loudness";

/** The highest a song's peaks may reach in any player, in dB below full scale. It is the same margin a saved EQ keeps. */
export const PLAY_CEILING_DB = -1.5;
/** Music starts at the middle of the volume control, because full volume is as loud as the song can go. */
export const START_VOLUME = .5;

/** The middle of the lowest range. Each next range is one octave higher; the ends also hold everything beyond them. */
const LOWEST_HZ = 31.5;
export const PEAK_RANGES = 10;
/** Peaks as gains, 1 for full scale: the song, everything up to each range (all but the last), and each range alone.
 * `heard` is the song's power as the ear counts it, in sixths of an octave or finer from 20 Hz to 16 kHz, with 1 for the strongest. */
export type SongPeaks = { peak: number; below: readonly number[]; range: readonly number[]; heard: readonly number[]; truePeak48?: number; frames48?: number };
/** Sixths of an octave from 20 Hz to 16 kHz. Few adults hear above that, and headphone measurements are unreliable there, so an
 * EQ's boost near 20 kHz must not turn a side down. */
export const HEARD_BANDS = 58;
/** A song measured on the listener's device keeps this many times more bands. A bass note then counts with the EQ's gain at
 * that note, so A and B stay equally loud through steep EQs too. The packaged songs keep the smaller number. */
export const FINE_BANDS = 16;

/** How much of a frequency belongs to the ranges up to and including this one, from 0 to 1. */
function upTo(range: number, hz: number) {
  const step = Math.max(0, Math.min(1, Math.log2(Math.max(hz, 1) / LOWEST_HZ) - range));
  return Math.cos(step * Math.PI / 2) ** 2;
}

/** A Fourier transform of one fixed size, in place. `inverse` is not scaled. */
export function transform(size: number) {
  const swap = new Uint32Array(size), bits = Math.log2(size);
  for (let i = 1; i < size; i++) swap[i] = swap[i >> 1] >> 1 | (i & 1) << bits - 1;
  // Each stage keeps its own factors side by side, which is what makes the long ones quick.
  const stages: { half: number; cos: Float64Array; sin: Float64Array }[] = [];
  for (let half = 2; half < size; half *= 2) stages.push({ half, cos: Float64Array.from({ length: half }, (_, k) => Math.cos(Math.PI * k / half)), sin: Float64Array.from({ length: half }, (_, k) => Math.sin(Math.PI * k / half)) });
  return (re: Float64Array, im: Float64Array, inverse: boolean) => {
    for (let i = 0; i < size; i++) {
      const j = swap[i];
      if (j > i) { const a = re[i], b = im[i]; re[i] = re[j]; im[i] = im[j]; re[j] = a; im[j] = b; }
    }
    for (let i = 0; i < size; i += 2) {
      const r = re[i + 1], m = im[i + 1];
      re[i + 1] = re[i] - r; im[i + 1] = im[i] - m; re[i] += r; im[i] += m;
    }
    const sign = inverse ? 1 : -1;
    for (const { half, cos, sin } of stages) for (let from = 0; from < size; from += half * 2) for (let k = 0; k < half; k++) {
      const i = from + k, j = i + half, wr = cos[k], wi = sign * sin[k], a = re[j], b = im[j], r = a * wr - b * wi, m = a * wi + b * wr;
      re[j] = re[i] - r; im[j] = im[i] - m; re[i] += r; im[i] += m;
    }
  };
}

/** Measures a song block by block. Left and right go through together, as the two halves of one complex signal. `fine` splits
 * each loudness band into that many. */
export function songPeakMeter(rate: number, fine = 1) {
  // `edge` samples on both sides of a block keep its edges out of the result, so blocks overlap by twice as much.
  const size = rate > 64000 ? 65536 : 32768, edge = size / 8, fft = new Map<number, ReturnType<typeof transform>>();
  const of = (n: number) => fft.get(n) ?? fft.set(n, transform(n)).get(n)!;
  // A range is rebuilt at the lowest rate that still holds it well, which makes the low ones almost free.
  const parts = [...Array(PEAK_RANGES).keys()].flatMap(range => {
    const top = LOWEST_HZ * 2 ** (range + 1), points = range === PEAK_RANGES - 1 ? size : Math.min(size, 2 ** Math.ceil(Math.log2(4 * top * size / rate)));
    const low = new Float64Array(points / 2 + 1), alone = new Float64Array(points / 2 + 1);
    for (let i = 0; i <= points / 2; i++) {
      const hz = i * rate / size, all = range === PEAK_RANGES - 1 ? 1 : upTo(range, hz);
      low[i] = all; alone[i] = all - (range ? upTo(range - 1, hz) : 0);
    }
    return [...range < PEAK_RANGES - 1 ? [{ range, points, mask: low, alone: false }] : [], ...range ? [{ range, points, mask: alone, alone: true }] : []];
  });
  const re = new Float64Array(size), im = new Float64Array(size), outRe = new Float64Array(size), outIm = new Float64Array(size);
  const peaks = { peak: 0, below: Array<number>(PEAK_RANGES - 1).fill(0), range: Array<number>(PEAK_RANGES).fill(0) }, power = Array<number>(HEARD_BANDS * fine).fill(0);
  const bins = [...Array(size / 2).keys()].slice(2).map(bin => ({ bin, band: Math.floor(6 * fine * Math.log2(bin * rate / size / 20)), weight: earWeight(bin * rate / size, rate) })).filter(({ band }) => band >= 0 && band < power.length);
  // For loudness a block fades in and out where it overlaps its neighbours, so together they count every moment once.
  const fade = Float64Array.from({ length: size }, (_, i) => Math.sin(Math.PI / 2 * Math.min(1, (Math.min(i, size - 1 - i) + .5) / (2 * edge))));
  return {
    /** Samples in one block, and how far apart two blocks start. The first one starts this far before the song. */
    size, step: size - 2 * edge, before: edge,
    /** One block of both channels. Missing samples count as silence. */
    add(left: Float32Array, right: Float32Array) {
      let loud = peaks.peak;
      for (let i = 0; i < size; i++) { re[i] = left[i] ?? 0; im[i] = right[i] ?? 0; }
      for (let i = edge; i < size - edge; i++) { const a = Math.abs(re[i]), b = Math.abs(im[i]); if (a > loud) loud = a; if (b > loud) loud = b; }
      peaks.peak = loud;
      for (let i = 0; i < size; i++) { outRe[i] = re[i] * fade[i]; outIm[i] = im[i] * fade[i]; }
      of(size)(outRe, outIm, false);
      for (const { bin, band, weight } of bins) power[band] += weight * (outRe[bin] ** 2 + outIm[bin] ** 2 + outRe[size - bin] ** 2 + outIm[size - bin] ** 2);
      of(size)(re, im, false);
      for (const { range, points, mask, alone } of parts) {
        const r = points === size ? outRe : outRe.subarray(0, points), m = points === size ? outIm : outIm.subarray(0, points), half = points / 2;
        for (let i = 0; i < half; i++) { r[i] = re[i] * mask[i]; m[i] = im[i] * mask[i]; }
        for (let i = 1; i <= half; i++) { r[points - i] = re[size - i] * mask[i]; m[points - i] = im[size - i] * mask[i]; }
        of(points)(r, m, true);
        const list = alone ? peaks.range : peaks.below, guard = points / 8;
        let high = list[range] * size;
        for (let i = guard; i < points - guard; i++) { const a = Math.abs(r[i]), b = Math.abs(m[i]); if (a > high) high = a; if (b > high) high = b; }
        list[range] = high / size;
      }
    },
    result(): SongPeaks {
      const most = Math.max(...power) || 1;
      return { ...peaks, range: [peaks.below[0], ...peaks.range.slice(1)], heard: power.map(value => value / most) };
    },
  };
}

/** The numbers in one list, in dB, for a data file. Peaks are rounded up, so the stored song is never lower than the real one. */
export const packSongPeaks = ({ peak, below, range, heard, truePeak48, frames48 }: SongPeaks) => [
  ...[peak, ...below, ...range].map(value => Math.ceil(200 * Math.log10(Math.max(1e-6, value))) / 10),
  ...heard.map(value => Math.round(10 * Math.log10(Math.max(1e-9, value)))),
  // Unfiltered 48 kHz true peak in dBTP, rounded up to 0.01 dB, then the
  // decoded frame count. Older measurements can lack one or both fields.
  ...truePeak48 === undefined ? [] : [Math.ceil(2000 * Math.log10(Math.max(1e-6, truePeak48))) / 100],
  ...truePeak48 === undefined || frames48 === undefined ? [] : [frames48],
];
export function unpackSongPeaks(row: readonly number[]): SongPeaks {
  const end = PEAK_RANGES * 2 + HEARD_BANDS;
  if (row.length < end || row.length > end + 2) throw Error("Unexpected song peak data.");
  if (row.length > end && !Number.isFinite(row[end])) throw Error("Invalid recording peak.");
  if (row.length > end + 1 && (!Number.isSafeInteger(row[end + 1]) || row[end + 1] <= 0)) throw Error("Invalid recording length.");
  const values = row.slice(0, PEAK_RANGES * 2).map(db => 10 ** (db / 20));
  return { peak: values[0], below: values.slice(1, PEAK_RANGES), range: values.slice(PEAK_RANGES), heard: row.slice(PEAK_RANGES * 2, end).map(db => 10 ** (db / 10)),
    ...row.length > end ? { truePeak48: 10 ** (row[end] / 20) } : {},
    ...row.length > end + 1 ? { frames48: row[end + 1] } : {} };
}

/** How much louder a song gets through an EQ, in dB, counted the way the loudness standard does. `gainAt` gives the EQ's gain in dB. */
export function songLoudnessChange({ heard }: Pick<SongPeaks, "heard">, gainAt: (hz: number) => number) {
  let before = 0, after = 0;
  const perOctave = 6 * heard.length / HEARD_BANDS;
  // Two points in each wide band, so a steep filter counts for the part of the band it covers. A fine band needs one.
  const points = heard.length > HEARD_BANDS ? [.5] : [.25, .75];
  heard.forEach((power, band) => {
    if (power) for (const at of points) { before += power; after += power * 10 ** (gainAt(20 * 2 ** ((band + at) / perOctave)) / 10); }
  });
  return before > 0 && after > 0 ? 10 * Math.log10(after / before) : 0;
}

/** Points for reading an EQ, eight per octave up to 20 kHz, with each range's share of them. */
const GRID = Array.from({ length: PEAK_RANGES * 8 + 9 }, (_, i) => Math.min(20000, LOWEST_HZ * 2 ** ((i - 8) / 8)));
const SHARES = Array.from({ length: PEAK_RANGES }, (_, range) => GRID.map(hz => (range === PEAK_RANGES - 1 ? 1 : upTo(range, hz)) - (range ? upTo(range - 1, hz) : 0)));
/** The part of an EQ that one gain per range leaves out counts at this share of its size. Set on real recordings. */
const FINE_SHARE = .5;

/** Estimated peak in dBFS. With filter centers, also check for narrow boosts the octave averages can miss. */
export function peakLimitDb(song: SongPeaks, gainAt: (hz: number) => number, chain?: { filters: readonly { hz: number }[]; rate: number }) {
  const eq = GRID.map(hz => 10 ** (gainAt(hz) / 20)), { below, range } = song;
  // An intersample peak in the source can only increase the allowance. It cannot
  // authorize a boost through a different EQ, decoder or channel correction.
  const peak = Math.max(song.peak, song.truePeak48 ?? 0);
  const mean = (values: readonly number[], share: readonly number[]) => values.reduce((sum, value, i) => sum + value * share[i] ** 2, 0) / share.reduce((sum, part) => sum + part ** 2, 0);
  const gains = SHARES.map(share => mean(eq, share));
  const left = eq.map((value, i) => Math.abs(value - gains.reduce((sum, gain, r) => sum + gain * SHARES[r][i], 0)));
  const fine = FINE_SHARE * SHARES.reduce((sum, share, r) => sum + mean(left, share) * range[r], 0);
  let limit = Math.max(...eq) * peak;
  for (const flat of [0, ...gains]) {
    const rest = gains.map(gain => gain - flat);
    // The song at one gain, plus what the ranges up to `split` add step by step, plus the ranges above it one by one.
    for (let split = -1; split < PEAK_RANGES; split++) {
      let sum = flat * peak + fine;
      for (let r = 0; r < PEAK_RANGES; r++) sum += r <= split ? Math.abs(rest[r] - (r < split ? rest[r + 1] : 0)) * (below[r] ?? peak) : Math.abs(rest[r]) * range[r];
      if (sum < limit) limit = sum;
    }
  }
  const estimate = 20 * Math.log10(Math.max(1e-6, limit));
  if (!chain) return estimate;

  // A brief note can coincide with a sharp EQ peak between grid points. The
  // two adjacent ranges share that note. Allow their combined peak at the
  // center, plus half a dB of margin, and any remaining signal at the louder
  // shoulder half an octave away. Limit the extra cut to the local rise, so
  // smooth shelves and flat responses keep their previous level. This is a
  // precaution for streaming, not a substitute for measuring the actual output.
  let guarded = estimate;
  for (const { hz } of chain.filters) {
    const center = gainAt(hz);
    const shoulder = Math.max(gainAt(hz / Math.SQRT2), gainAt(Math.min(hz * Math.SQRT2, chain.rate / 2)));
    if (center <= shoulder) continue;
    const r = Math.max(0, Math.min(PEAK_RANGES - 2, Math.floor(Math.log2(hz / LOWEST_HZ))));
    const band = Math.min(peak, range[r] + range[r + 1]);
    const combined = band * 10 ** ((center + .5) / 20) + (peak - band) * 10 ** (shoulder / 20);
    guarded = Math.max(guarded, Math.min(estimate + (center - shoulder), 20 * Math.log10(combined)));
  }
  return guarded;
}
