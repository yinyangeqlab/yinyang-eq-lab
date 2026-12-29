/** Local source-file analysis. Values other than the waveform are estimates, not certified mastering measurements. */
export type TrackAnalysis = {
  /** rmsL/rmsR: average level per bin. clip: 1 = left, 2 = right clipped in that bin. Absent when only peaks were measured. */
  waveform: { minL: Float32Array; maxL: Float32Array; minR: Float32Array; maxR: Float32Array; rmsL?: Float32Array; rmsR?: Float32Array; clip?: Uint8Array };
  samplePeakDbfs: number;
  rmsDbfs: number;
  crestDb: number;
  stereoCorrelation: number;
  sideMidDb: number;
  channelBalanceDb: number;
  loudnessSpreadDb: number | null;
  clippedSamples: number;
  integratedLufs: number;
};

const db = (amplitude: number) => amplitude > 0 ? 20 * Math.log10(amplitude) : -Infinity;
const percentile = (sorted: number[], fraction: number) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * fraction))];

const fullScale = .9999;

/** Called for samples already at or above the full-scale threshold. */
function clipsAtFullScale(channel: Float32Array, index: number, magnitude: number) {
  if (magnitude > 1) return true;
  const before = Math.abs(channel[index - 1]) >= fullScale;
  const after = Math.abs(channel[index + 1]) >= fullScale;
  return (before && (after || Math.abs(channel[index - 2]) >= fullScale))
    || (after && Math.abs(channel[index + 2]) >= fullScale);
}

/** Overview of a decoded source or passage, with mono mirrored to both displayed channels. */
export function measureSourceWaveform(buffer: AudioBuffer, start = 0, end = buffer.length, maxBins = 2048): TrackAnalysis["waveform"] {
  const count = Math.max(1, Math.min(maxBins, end - start));
  const left = buffer.getChannelData(0), right = buffer.getChannelData(Math.min(1, buffer.numberOfChannels - 1));
  const minL = new Float32Array(count), maxL = new Float32Array(count);
  const minR = new Float32Array(count), maxR = new Float32Array(count);
  const rmsL = new Float32Array(count), rmsR = new Float32Array(count), clip = new Uint8Array(count);
  for (let bin = 0; bin < count; bin++) {
    const from = start + Math.floor(bin * (end - start) / count), to = start + Math.floor((bin + 1) * (end - start) / count);
    let loL = Infinity, hiL = -Infinity, loR = Infinity, hiR = -Infinity, energyL = 0, energyR = 0;
    for (let i = from; i < to; i++) {
      const l = left[i], r = right[i];
      loL = Math.min(loL, l); hiL = Math.max(hiL, l);
      loR = Math.min(loR, r); hiR = Math.max(hiR, r);
      energyL += l * l; energyR += r * r;
      const magnitudeL = Math.abs(l), magnitudeR = Math.abs(r);
      if (magnitudeL >= fullScale && clipsAtFullScale(left, i, magnitudeL)) clip[bin] |= 1;
      if (magnitudeR >= fullScale && clipsAtFullScale(right, i, magnitudeR)) clip[bin] |= 2;
    }
    minL[bin] = Number.isFinite(loL) ? loL : 0; maxL[bin] = Number.isFinite(hiL) ? hiL : 0;
    minR[bin] = Number.isFinite(loR) ? loR : 0; maxR[bin] = Number.isFinite(hiR) ? hiR : 0;
    if (to > from) { rmsL[bin] = Math.sqrt(energyL / (to - from)); rmsR[bin] = Math.sqrt(energyR / (to - from)); }
  }
  return { minL, maxL, minR, maxR, rmsL, rmsR, clip };
}

/** `onDecoded` gets the decoded song, so a caller can measure more of it without decoding it again. */
export async function analyzeTrack(file: Blob, source?: Promise<AudioBuffer>, onDecoded?: (song: AudioBuffer) => void): Promise<TrackAnalysis> {
  const decoder = source ? null : new AudioContext();
  try {
    const decoded = await (source ?? decoder!.decodeAudioData(await file.arrayBuffer()));
    onDecoded?.(decoded);
    if (decoded.numberOfChannels !== 2) throw new Error("Stereo audio required.");
    const left = decoded.getChannelData(0), right = decoded.getChannelData(1);
    const count = Math.min(Math.ceil(decoded.length / 64), 1_048_576);
    const minL = new Float32Array(count), maxL = new Float32Array(count);
    const minR = new Float32Array(count), maxR = new Float32Array(count);
    const rmsL = new Float32Array(count), rmsR = new Float32Array(count), clip = new Uint8Array(count);
    const bucketSize = Math.max(1, Math.round(decoded.sampleRate / 10));
    const energyBuckets = new Float64Array(Math.ceil(decoded.length / bucketSize));
    let sumL = 0, sumR = 0, sumLR = 0, sumMid = 0, sumSide = 0, peak = 0, clippedSamples = 0;
    for (let bin = 0; bin < count; bin++) {
      const start = Math.floor(bin * decoded.length / count);
      const end = Math.floor((bin + 1) * decoded.length / count);
      let lowL = Infinity, highL = -Infinity, lowR = Infinity, highR = -Infinity, squareL = 0, squareR = 0;
      for (let i = start; i < end; i++) {
        const l = left[i], r = right[i];
        lowL = Math.min(lowL, l); highL = Math.max(highL, l);
        lowR = Math.min(lowR, r); highR = Math.max(highR, r);
        const ll = l * l, rr = r * r;
        sumL += ll; sumR += rr; sumLR += l * r;
        sumMid += (l + r) ** 2; sumSide += (l - r) ** 2;
        energyBuckets[Math.floor(i / bucketSize)] += ll + rr;
        const magnitudeL = Math.abs(l), magnitudeR = Math.abs(r);
        peak = Math.max(peak, magnitudeL, magnitudeR);
        squareL += ll; squareR += rr;
        if (magnitudeL >= fullScale) {
          clippedSamples++;
          if (clipsAtFullScale(left, i, magnitudeL)) clip[bin] |= 1;
        }
        if (magnitudeR >= fullScale) {
          clippedSamples++;
          if (clipsAtFullScale(right, i, magnitudeR)) clip[bin] |= 2;
        }
      }
      minL[bin] = lowL; maxL[bin] = highL;
      minR[bin] = lowR; maxR[bin] = highR;
      if (end > start) { rmsL[bin] = Math.sqrt(squareL / (end - start)); rmsR[bin] = Math.sqrt(squareR / (end - start)); }
      if (bin % 1024 === 1023) await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    const rms = Math.sqrt((sumL + sumR) / (2 * decoded.length));
    const windows: number[] = [];
    for (let i = 0; i + 30 <= energyBuckets.length; i += 10) {
      let energy = 0;
      for (let j = i; j < i + 30; j++) energy += energyBuckets[j];
      const level = db(Math.sqrt(energy / (2 * bucketSize * 30)));
      if (Number.isFinite(level) && level > -60) windows.push(level);
    }
    windows.sort((a, b) => a - b);
    const loudnessSpreadDb = windows.length >= 2 ? percentile(windows, .9) - percentile(windows, .1) : null;
    const integratedLufs = await estimateLufs(decoded);
    return {
      waveform: { minL, maxL, minR, maxR, rmsL, rmsR, clip },
      samplePeakDbfs: db(peak), rmsDbfs: db(rms), crestDb: db(peak) - db(rms),
      stereoCorrelation: sumL && sumR ? Math.max(-1, Math.min(1, sumLR / Math.sqrt(sumL * sumR))) : 0,
      sideMidDb: db(Math.sqrt(sumSide / decoded.length)) - db(Math.sqrt(sumMid / decoded.length)),
      channelBalanceDb: db(Math.sqrt(sumL / decoded.length)) - db(Math.sqrt(sumR / decoded.length)),
      loudnessSpreadDb, clippedSamples, integratedLufs,
    };
  } finally { await decoder?.close(); }
}

/** The two filters of ITU-R BS.1770, in Web Audio's terms. It names a shelf by its middle, 1499 Hz here, where the standard's own
 * formula says 1682 Hz, and it reads the Q of a low or high cut in dB. */
export const LOUDNESS_SHELF_HZ = 1681.974450955533 / 10 ** (4 / 80), LOW_CUT_HZ = 38.13547087602444, LOW_CUT_Q = .5003270373238773;
export function connectLoudnessWeighting(context: BaseAudioContext, source: AudioNode) {
  const shelf = context.createBiquadFilter(); shelf.type = "highshelf"; shelf.frequency.value = LOUDNESS_SHELF_HZ; shelf.gain.value = 4;
  const highpass = context.createBiquadFilter(); highpass.type = "highpass"; highpass.frequency.value = LOW_CUT_HZ; highpass.Q.value = 20 * Math.log10(LOW_CUT_Q);
  source.connect(shelf); shelf.connect(highpass);
  return highpass;
}

/** Weights a long song in parts, because a whole second copy of it can fill the memory of a phone. Each part starts a
 * second early, so that the filters have settled where it counts. */
export async function estimateLufs(decoded: AudioBuffer): Promise<number> {
  const rate = decoded.sampleRate, block = Math.round(rate * .4), hop = Math.round(rate * .1), part = hop * 300, lead = Math.round(rate);
  const energies: number[] = [];
  for (let at = 0; at + block <= decoded.length; at += part) {
    const from = Math.max(0, at - lead), to = Math.min(decoded.length, at + part - hop + block);
    const offline = new OfflineAudioContext(2, to - from, rate), source = offline.createBufferSource();
    if (to - from === decoded.length) source.buffer = decoded;
    else {
      const piece = offline.createBuffer(decoded.numberOfChannels, to - from, rate);
      for (let channel = 0; channel < decoded.numberOfChannels; channel++) piece.copyToChannel(decoded.getChannelData(channel).subarray(from, to), channel);
      source.buffer = piece;
    }
    connectLoudnessWeighting(offline, source).connect(offline.destination); source.start();
    const weighted = await offline.startRendering(), left = weighted.getChannelData(0), right = weighted.getChannelData(1);
    for (let start = at - from; start + block <= weighted.length; start += hop) {
      let energy = 0;
      for (let i = start; i < start + block; i++) energy += left[i] ** 2 + right[i] ** 2;
      energy /= block;
      if (energy > 0 && -.691 + 10 * Math.log10(energy) >= -70) energies.push(energy);
    }
  }
  return integratedLoudness(energies);
}

/** Mean-square stereo energies for overlapping 400 ms windows. */
export function integratedLoudness(windows: number[]) {
  const energies = windows.filter(power => power > 0 && -.691 + 10 * Math.log10(power) >= -70);
  if (!energies.length) throw new Error("Track is too quiet to measure loudness.");
  const mean = energies.reduce((a, b) => a + b, 0) / energies.length;
  const gate = -.691 + 10 * Math.log10(mean) - 10;
  const gated = energies.filter(value => -.691 + 10 * Math.log10(value) >= gate);
  return -.691 + 10 * Math.log10(gated.reduce((a, b) => a + b, 0) / gated.length);
}
