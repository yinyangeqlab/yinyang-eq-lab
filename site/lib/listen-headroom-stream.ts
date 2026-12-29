import { peqCoefficients, type PeqFilter } from "./autoeq";
import { scanTruePeak } from "./listen-headroom";
import { transform } from "./song-peaks";

// Hold the two double-precision delay values across blocks. Round the output
// of each stage to float32, as when successive Web Audio nodes exchange samples.
function stage(filter: PeqFilter, rate: number) {
  const { a, b } = peqCoefficients(filter, rate);
  const [b0, b1, b2] = b.map(value => value / a[0]);
  const a1 = a[1] / a[0], a2 = a[2] / a[0];
  let delay1 = 0, delay2 = 0;
  return (samples: Float32Array) => {
    let p = delay1, q = delay2;
    for (let i = 0; i < samples.length; i++) {
      const x = samples[i], y = b0 * x + p;
      p = b1 * x - a1 * y + q;
      q = b2 * x - a2 * y;
      samples[i] = y;
    }
    delay1 = p;
    delay2 = q;
  };
}

/** Peak of one side before trim. Input already includes any channel correction.
 * Consume the complete decoded recording in order. The inputs can be reused for other sides. */
export function listenPeakStream(filters: readonly PeqFilter[], rate: number) {
  // Keep enough on either side of every candidate sample for all 12-tap interpolation phases.
  const edge = 12, block = 32768;
  const stages = [0, 1].map(() => filters.map(filter => stage(filter, rate)));
  const buffers = stages.map(() => new Float32Array(block + edge * 2));
  let peak = 0, filled = edge, frames = 0, covered = 0, finished = false;
  function flush() {
    for (let ch = 0; ch < 2; ch++) {
      const data = buffers[ch];
      peak = scanTruePeak(data, edge, edge + block, peak);
      data.copyWithin(0, block);
    }
    filled = edge * 2;
    covered += block;
  }
  function append(left: Float32Array, right: Float32Array = left) {
    if (finished || left.length !== right.length) throw Error("Invalid recording block.");
    for (let start = 0; start < left.length;) {
      const n = Math.min(left.length - start, buffers[0].length - filled);
      for (let ch = 0; ch < 2; ch++) {
        const part = buffers[ch].subarray(filled, filled + n);
        part.set((ch ? right : left).subarray(start, start + n));
        for (const apply of stages[ch]) apply(part);
      }
      filled += n;
      start += n;
      if (filled === buffers[0].length) flush();
    }
    frames += left.length;
  }
  return {
    append,
    // Only flushed blocks have both sides of every interpolation window.
    get covered() { return Math.max(0, covered - edge); },
    get peak() { return peak; },
    finish() {
      if (!frames || finished) throw Error("Missing or already finished recording.");
      // Include one second of decay and the last interpolation window.
      append(new Float32Array(rate));
      for (const data of buffers) data.fill(0, filled);
      flush();
      finished = true;
      return peak;
    }
  };
}

// Match the unnormalized Channel Match convolver before the two EQs. Overlap-add
// keeps the complete impulse response, including across short and final blocks.
function convolver(impulse: Float32Array) {
  const hop = 8192, size = hop * 2;
  if (!impulse.length || impulse.length > hop) throw Error("Unsupported channel correction.");
  const fft = transform(size), h = new Float64Array(size), k = new Float64Array(size);
  const re = new Float64Array(size), im = new Float64Array(size), tail = new Float64Array(hop);
  h.set(impulse);
  fft(h, k, false);
  return (data: Float32Array) => {
    for (let start = 0; start < data.length; start += hop) {
      const part = data.subarray(start, start + hop);
      re.set(part); re.fill(0, part.length); im.fill(0);
      fft(re, im, false);
      for (let i = 0; i < size; i++) {
        const a = re[i], b = im[i];
        re[i] = a * h[i] - b * k[i];
        im[i] = a * k[i] + b * h[i];
      }
      fft(re, im, true);
      for (let i = 0; i < hop; i++) re[i] += tail[i];
      for (let i = 0; i < part.length; i++) part[i] = re[i] / size;
      tail.set(re.subarray(part.length, part.length + hop));
    }
  };
}

/** Inputs are transferred copies owned by the worker. Both sides see exactly
 * the same corrected stereo recording. Never publish a prefix as a whole song. */
export type ListenScan = {
  rate: number;
  frames: number;
  chains: PeqFilter[][];
  impulses?: [Float32Array, Float32Array];
};
export type ListenProgress = (through: number, peaks: number[]) => void;
export function listenScan({ rate, frames, chains, impulses }: ListenScan, progress?: ListenProgress) {
  if (!Number.isInteger(frames) || frames <= 0 || !chains.length || chains.length > 2) throw Error("Invalid scan.");
  const correction = impulses?.map(convolver);
  const streams = chains.map(filters => listenPeakStream(filters, rate));
  // A first report is only a measurement. The player still requires
  // 7.5 seconds of verified lead beyond the faster playback clock.
  let received = 0, nextReport = 8 * rate;
  function processBlock(left: Float32Array, right: Float32Array) {
    correction?.[0](left);
    correction?.[1](right);
    for (const stream of streams) stream.append(left, right);
  }
  return (left: Float32Array, right: Float32Array) => {
    if (!left.length || left.length !== right.length || received + left.length > frames) throw Error("Invalid block.");
    processBlock(left, right);
    received += left.length;
    if (received !== frames) {
      if (progress && streams[0].covered >= nextReport) {
        const through = Math.min(...streams.map(stream => stream.covered));
        progress(through, streams.map(stream => stream.peak));
        // Near the start a few seconds of unreported coverage can make a
        // slow connection miss the handoff to the next verified section.
        nextReport = through + (through < 60 * rate ? .5 : 3) * rate;
      }
      return null;
    }
    if (impulses) {
      const tail = Math.max(impulses[0].length, impulses[1].length) - 1;
      processBlock(new Float32Array(tail), new Float32Array(tail));
    }
    return streams.map(stream => stream.finish());
  };
}
