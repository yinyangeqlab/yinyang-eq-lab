import { analyzePair } from "./analyze-track";
import type { EqPreset } from "@/lib/blind-eq";
import { connectPreset } from "@/lib/blind-eq-audio";
import { channelBalance, type ChannelMatch } from "@/lib/channel-balance";
import { connectLoudnessWeighting, integratedLoudness } from "@/lib/loudness";
import type { LoopRange } from "@/lib/playback-loop";
import { PLAY_CEILING_DB } from "@/lib/song-peaks";
import { readEarSetup } from "@/lib/ear-setup";

/** Both EQs equally loud: as loud as the song allows, or at a level the listener chose. "off" keeps their own difference. */
export type LoudnessTarget = "max" | -14 | -16 | -18 | "off";
type Measured = { loudness: number; peak: number };
export function comparisonLevels(measured: [Measured, Measured], target: LoudnessTarget) {
  const gains: [number, number] = [1, 1];
  if (target !== "off") {
    // Reserve common headroom at the loudest numbered target. Each quieter setting
    // then brings both outputs down by the exact requested difference.
    measured.forEach((side, i) => { gains[i] = 10 ** ((-14 - side.loudness) / 20); });
  }
  const highestPeak = Math.max(...measured.map((side, i) => side.peak * gains[i]));
  // One gain for both sides, so raising them to the ceiling leaves the comparison as it is.
  const reach = 10 ** (PLAY_CEILING_DB / 20) / Math.max(1e-9, highestPeak);
  const scale = typeof target === "number" ? Math.min(1, reach) * 10 ** ((target + 14) / 20) : reach;
  return { gains: [gains[0] * scale, gains[1] * scale] as [number, number], lufs: target === "off" ? null : -14 + 20 * Math.log10(scale) };
}

/** A shorter part has too little sound for a steady loudness. */
const LEAST_MEASURED_SECONDS = 5;
/** The loop as it is heard, repeated until it is long enough to measure. */
function repeatedLoop(source: AudioBuffer, { start, end }: LoopRange) {
  const rate = source.sampleRate, from = Math.round(start * rate), to = Math.min(source.length, Math.round(end * rate));
  const passes = Math.max(1, Math.ceil(LEAST_MEASURED_SECONDS * rate / (to - from)));
  const heard = new AudioBuffer({ numberOfChannels: source.numberOfChannels, length: passes * (to - from), sampleRate: rate });
  for (let channel = 0; channel < source.numberOfChannels; channel++) {
    const part = source.getChannelData(channel).subarray(from, to);
    for (let pass = 0; pass < passes; pass++) heard.copyToChannel(part, channel, pass * part.length);
  }
  return heard;
}

/** Loudness from the loop alone, peaks from the whole song: a quiet part stays as quiet as it is in the song. */
export async function measureLoop(source: AudioBuffer, loop: LoopRange, song: [Measured, Measured], presets: [EqPreset, EqPreset], match: ChannelMatch | undefined, signal: AbortSignal) {
  const part = await measureComparison(repeatedLoop(source, loop), presets, match, signal)
    .catch(error => { signal.throwIfAborted(); throw Error("Couldn’t match both EQs in this loop. It may be too quiet. Try another part.", { cause: error }); });
  return part.map((side, i) => ({ loudness: side.loudness, peak: Math.max(side.peak, song[i].peak) })) as [Measured, Measured];
}

export async function measureComparison(source: AudioBuffer, presets: [EqPreset, EqPreset], match: ChannelMatch | undefined, signal: AbortSignal) {
  const rate = source.sampleRate, hop = Math.round(rate * .1);
  const balance = match ? channelBalance(match, rate) : null, swapped = readEarSetup().swap;
  // Keep the native convolution graph for channel correction and as a worker fallback.
  if (!balance && typeof Worker !== "undefined") {
    try { return await analyzePair(source, presets, signal, swapped); }
    catch { signal.throwIfAborted(); }
  }
  async function measure(preset: EqPreset): Promise<Measured> {
    const energies: number[] = [], windows: number[] = [];
    let peak = 0, shortPower = 0;
    // Measure the full filtered track, keeping at most 20 seconds of four-channel
    // scratch audio. Prior samples warm the filters before each chunk boundary.
    for (let at = 0; at < source.length; at += 200 * hop) {
      signal.throwIfAborted();
      const frames = Math.min(200 * hop, source.length - at);
      const lead = Math.min(at, rate);
      const offline = new OfflineAudioContext(4, lead + frames, rate);
      const input = offline.createBufferSource(); input.buffer = source;
      const output = connectPreset(offline, input, source.numberOfChannels, preset, balance, swapped);
      const raw = offline.createChannelSplitter(2), weighted = offline.createChannelSplitter(2);
      const channels = offline.createChannelMerger(4);
      output.connect(raw); connectLoudnessWeighting(offline, output).connect(weighted);
      for (const ch of [0, 1]) { raw.connect(channels, ch, ch); weighted.connect(channels, ch, ch + 2); }
      channels.connect(offline.destination); input.start(0, (at - lead) / rate);
      const result = await offline.startRendering();
      signal.throwIfAborted();
      const [l,r,kl,kr] = [0,1,2,3].map(ch => result.getChannelData(ch));
      for (let start = lead; start < result.length; start += hop) {
        let sum = 0;
        const end = Math.min(start + hop, result.length);
        for (let i = start; i < end; i++) {
          peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
          sum += kl[i] * kl[i] + kr[i] * kr[i];
        }
        shortPower += sum;
        if (end - start === hop) {
          energies.push(sum / hop);
          const n = energies.length;
          if (n >= 4) windows.push((energies[n-1] + energies[n-2] + energies[n-3] + energies[n-4]) / 4);
        }
      }
    }
    if (!Number.isFinite(peak)) throw Error("This EQ produced invalid audio.");
    return { loudness: integratedLoudness(windows.length ? windows : [shortPower / source.length]), peak };
  }
  const a = await measure(presets[0]);
  return [a, presets[0] === presets[1] ? a : await measure(presets[1])] as [Measured, Measured];
}
