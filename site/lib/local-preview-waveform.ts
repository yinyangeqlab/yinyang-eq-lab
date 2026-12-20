import { measureSourceWaveform, type TrackAnalysis } from "./loudness";

type Preview = Pick<TrackAnalysis, "waveform">;
const previews = new WeakMap<File, Preview>();
// Compressed size alone can hide hours of audio. Only create an optional
// decoded preview if the file and estimated stereo PCM fit the budget.
export function canAnalyzePreview(file: File, seconds: number) {
  const memory = typeof navigator === "undefined" ? undefined : (navigator as Navigator & {deviceMemory?:number}).deviceMemory;
  const budget = memory && memory <= 4 ? 128 : 256;
  return file.size <= 100_000_000 && Number.isFinite(seconds) && seconds > 0
    && file.size + seconds * 44100 * 2 * 4 <= budget * 1024 * 1024;
}

// Avoid overlapping full decodes when someone quickly skips through files.
// A closed picker retains neither audio buffers nor a strong file reference.
let pending = Promise.resolve();
export function localPreviewWaveform(file: File, active: () => boolean) {
  const run = pending.then(async () => {
    if (!active()) return;
    const cached = previews.get(file);
    if (cached) return cached;
    const data = await file.arrayBuffer();
    if (!active()) return;
    const buffer = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(data);
    if (!active()) return;
    const result = { waveform: measureSourceWaveform(buffer) };
    previews.set(file, result);
    return result;
  });
  pending = run.then(() => {}, () => {});
  return run;
}
