import { songPeakMeter, type SongPeaks } from "./song-peaks";

type Measurement = { peaks: Promise<SongPeaks | undefined>; stop: () => void };
const known = new WeakMap<AudioBuffer, Measurement>(), files = new WeakMap<File, SongPeaks>();
/** Files that are being measured, so that the next pair of a Personal shootout waits for the same measurement. */
const running = new WeakMap<File, Measurement>();

/** The peaks of a file that was measured since the page was opened, as after the first round of a Personal shootout. */
export const knownFilePeaks = (file: File) => files.get(file);

/** Measures a song the listener opened, once, in the background. The song stays on this device, and nothing about it is
 * kept. Without an answer the players use the level that fits any song. */
export function measureFilePeaks(buffer: AudioBuffer, file?: File): Promise<SongPeaks | undefined> {
  const before = file && (files.get(file) ?? running.get(file)?.peaks);
  if (before) return Promise.resolve(before);
  let measurement = known.get(buffer);
  if (!measurement) {
    const { peaks, stop } = measure(buffer);
    // A failure is not kept: the next call tries again, for example once the connection is back.
    measurement = { stop, peaks: peaks.catch(() => { known.delete(buffer); return undefined; }) };
    known.set(buffer, measurement);
  }
  if (file) {
    const mine = measurement;
    running.set(file, mine);
    void mine.peaks.then(peaks => { if (running.get(file) === mine) running.delete(file); if (peaks) files.set(file, peaks); });
  }
  return measurement.peaks;
}

/** Ends the measurement of a song that was left for another one. If it is chosen again, it is measured again. */
export function stopMeasuring(song: File | AudioBuffer) {
  const measurement = song instanceof File ? running.get(song) : known.get(song);
  if (song instanceof File) running.delete(song); else known.delete(song);
  measurement?.stop();
}

function measure(buffer: AudioBuffer) {
  let stop = (error: unknown) => { void error; };
  const peaks = new Promise<SongPeaks>((resolve, reject) => {
    const { size, step, before } = songPeakMeter(buffer.sampleRate), blocks = Math.max(1, Math.ceil(buffer.length / step));
    const worker = new Worker(new URL("./song-peaks.worker.ts", import.meta.url), { type: "module" });
    let block = 0;
    stop = error => { worker.terminate(); reject(error); };
    const send = () => {
      const at = block * step - before;
      const [left, right] = [0, 1].map(side => {
        const samples = new Float32Array(size), from = Math.max(0, at);
        if (from < buffer.length) buffer.copyFromChannel(samples.subarray(from - at), Math.min(side, buffer.numberOfChannels - 1), from);
        return samples;
      });
      worker.postMessage({ rate: block === 0 ? buffer.sampleRate : undefined, left, right, last: ++block === blocks }, [left.buffer, right.buffer]);
    };
    worker.onerror = worker.onmessageerror = () => stop(Error("The song could not be measured."));
    worker.onmessage = ({ data }: MessageEvent<SongPeaks | null>) => {
      if (!data) { try { send(); } catch (error) { stop(error); } return; }
      worker.terminate(); resolve(data);
    };
    send();
  });
  return { peaks, stop: () => stop(Error("Another song was chosen.")) };
}
