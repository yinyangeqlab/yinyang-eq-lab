import { PLAY_CEILING_DB } from "./song-peaks";

// Four samples per original frame, using a Hann-windowed sinc with six frames
// of support on either side. The fourth phase is the original sample itself.
const RADIUS = 6;
const phases = [.25, .5, .75].map(offset => Float64Array.from({ length: 2 * RADIUS }, (_, i) => {
  const x = Math.PI * (i + 1 - RADIUS - offset);
  return Math.sin(x) / x * (.5 + .5 * Math.cos(x / RADIUS));
}));
const maxWeight = Math.max(...phases.map(row => row.reduce((sum, weight) => sum + Math.abs(weight), 0)));

// Scan a range of candidate samples with access to the whole channel. Artificial
// silence at an internal slice boundary would create false peaks.
export function scanTruePeak(samples: Float32Array, start: number, end: number, previous: number) {
  if (start < 0 || end > samples.length || start >= end || previous < 0) throw Error("Cannot measure invalid audio.");
  let peak = previous;
  for (let i = start; i < end; i++) peak = Math.max(peak, Math.abs(samples[i]));
  if (!Number.isFinite(peak) || !samples.length) throw Error("Cannot measure invalid audio.");
  if (!peak) return 0;

  // A window cannot beat the current peak unless at least one sample
  // times the sum of absolute tap weights exceeds it. Visit each such window once.
  let next = start + 1 - RADIUS * 2;
  for (let i = start; i < end; i++) {
    if (Math.abs(samples[i]) * maxWeight <= peak) continue;
    next = Math.max(next, i + 1 - RADIUS * 2);
    for (; next <= i; next++) {
      const from = Math.max(0, -next), until = Math.min(RADIUS * 2, samples.length - next);
      let a = 0, b = 0, c = 0;
      for (let j = from; j < until; j++) {
        const value = samples[next + j];
        a += value * phases[0][j];
        b += value * phases[1][j];
        c += value * phases[2][j];
      }
      peak = Math.max(peak, Math.abs(a), Math.abs(b), Math.abs(c));
    }
  }
  return peak;
}

/** Linear peak of a complete channel, including intersample estimates and both edges against silence. */
export function truePeak(samples: Float32Array) {
  return scanTruePeak(samples, 0, samples.length, 0);
}

/** Yield to playback and input on long passages. Do not publish a partial peak on cancellation. */
export async function bufferTruePeak(buffer: AudioBuffer, signal?: AbortSignal) {
  let peak = 0, began = performance.now();
  const step = 65536;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let start = 0; start < samples.length; start += step) {
      signal?.throwIfAborted();
      peak = scanTruePeak(samples, start, Math.min(start + step, samples.length), peak);
      if (performance.now() - began >= 8) {
        await new Promise(resolve => setTimeout(resolve, 0));
        began = performance.now();
      }
    }
  }
  signal?.throwIfAborted();
  return peak;
}

// Leave an extra half decibel for the finite interpolation and numerical differences.
export const LISTEN_TARGET_DBTP = PLAY_CEILING_DB - .5;

/** Both peaks must include the original trims and any channel correction, before the common gain.
 * Both gains are net of the old channel allowance. Only a completely measured song can unlock a boost.
 * Even an unusually hot signal may require a cut below the old fallback level. */
export function measuredListenGain(peaks: readonly [number, number], previousDb: number, fallbackDb: number, allowBoost = false) {
  if (![previousDb, fallbackDb, ...peaks].every(Number.isFinite) || peaks.some(value => value < 0)) {
    throw Error("Cannot set a gain from invalid measurements.");
  }
  const peak = Math.max(...peaks);
  const limit = peak ? LISTEN_TARGET_DBTP - 20 * Math.log10(peak) : Infinity;
  const canRaise = allowBoost && Math.min(...peaks) >= 1e-4;
  const gainDb = Math.min(limit, fallbackDb + 40, previousDb + (canRaise ? 6 : 0));
  return { gainDb, changeDb: gainDb - previousDb, outputPeak: peak * 10 ** (gainDb / 20) };
}
