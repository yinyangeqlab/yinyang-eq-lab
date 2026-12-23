import localWaveforms from "@/data/listening-pool-waveforms.json";
import encodedWaveforms from "@/data/music-waveforms.json";
import levels from "@/data/waveform-levels.json";
import { waveformRecordingId } from "@/lib/waveform-peaks";
import type { TrackAnalysis } from "@/lib/loudness";

type Waveform = Pick<TrackAnalysis, "waveform">;
const cache = new Map<string, Waveform>();

/** RMS and clipping for the built-in outline: 128 steps of left RMS, right RMS and clipping flags, spread over its bins. */
function outlineLevels(fileUrl: string, bins: number) {
  const id = waveformRecordingId(fileUrl), encoded = id && (levels as Record<string, string>)[id];
  if (!encoded) return {};
  const bytes = atob(encoded), steps = bytes.length / 3;
  const rmsL = new Float32Array(bins), rmsR = new Float32Array(bins), clip = new Uint8Array(bins);
  for (let i = 0; i < bins; i++) {
    const at = Math.max(0, Math.min(steps - 1, (i + .5) * steps / bins - .5)), step = Math.floor(at), next = Math.min(steps - 1, step + 1), part = at - step;
    const level = (channel: number) => (bytes.charCodeAt(step * 3 + channel) * (1 - part) + bytes.charCodeAt(next * 3 + channel) * part) / 255;
    rmsL[i] = level(0); rmsR[i] = level(1);
    clip[i] = bytes.charCodeAt(Math.min(steps - 1, Math.floor(i * steps / bins)) * 3 + 2);
  }
  return { rmsL, rmsR, clip };
}

export function curatedWaveform(fileUrl: string): Waveform | null {
  const cached = cache.get(fileUrl);
  if (cached) return cached;
  const encoded = (encodedWaveforms as Record<string, string>)[fileUrl] ?? (localWaveforms as Record<string,string>)[fileUrl.replace("/api/listening-audio/", "/__local-listening-pool/")];
  if (!encoded) return null;
  const bytes = atob(encoded);
  const bins = bytes.length / 4;
  if (!Number.isInteger(bins) || bins < 1) return null;
  const minL = new Float32Array(bins), maxL = new Float32Array(bins);
  const minR = new Float32Array(bins), maxR = new Float32Array(bins);
  const signed = (value: number) => (value > 127 ? value - 256 : value) / 127;
  for (let i = 0; i < bins; i++) {
    minL[i] = signed(bytes.charCodeAt(i * 4));
    maxL[i] = signed(bytes.charCodeAt(i * 4 + 1));
    minR[i] = signed(bytes.charCodeAt(i * 4 + 2));
    maxR[i] = signed(bytes.charCodeAt(i * 4 + 3));
  }
  const result = { waveform: { minL, maxL, minR, maxR, ...outlineLevels(fileUrl, bins) } };
  cache.set(fileUrl, result);
  return result;
}
