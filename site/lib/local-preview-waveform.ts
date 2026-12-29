import { measureFilePeaks, stopMeasuring } from "./file-song-peaks";
import { measureSourceWaveform, type TrackAnalysis } from "./loudness";
import type { SongPeaks } from "./song-peaks";

type Preview = Pick<TrackAnalysis, "waveform">;
const previews = new WeakMap<File, Preview>(), songs = new WeakMap<File, SongPeaks>();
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
// A player that sets its level by the song passes `onPeaks`, and hears from it once the peaks are measured too.
let pending = Promise.resolve();
/** The song whose peaks are measured. The next song ends that if nobody waits for it any more. */
let measuring: { song: AudioBuffer; active: () => boolean } | undefined;
export function localPreviewWaveform(file: File, active: () => boolean, onPeaks?: (peaks: SongPeaks) => void) {
  const run = pending.then(async () => {
    if (measuring && !measuring.active()) { stopMeasuring(measuring.song); measuring = undefined; }
    if (!active()) return;
    const cached = previews.get(file), known = songs.get(file);
    if (known) onPeaks?.(known);
    if (cached && (known || !onPeaks)) return cached;
    const data = await file.arrayBuffer();
    if (!active()) return;
    const buffer = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(data);
    if (!active()) return;
    if (onPeaks && !known) {
      measuring = { song: buffer, active };
      void measureFilePeaks(buffer).then(peaks => {
        if (measuring?.song === buffer) measuring = undefined;
        if (!peaks) return;
        songs.set(file, peaks);
        if (active()) onPeaks(peaks);
      });
    }
    const result = cached ?? { waveform: measureSourceWaveform(buffer, 0, buffer.length, 16384) };
    previews.set(file, result);
    return result;
  });
  pending = run.then(() => {}, () => {});
  return run;
}
