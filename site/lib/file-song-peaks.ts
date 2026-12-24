import { songPeakMeter, type SongPeaks } from "./song-peaks";

const known = new WeakMap<AudioBuffer, Promise<SongPeaks | undefined>>();

/** Measures a song the listener opened, once, in the background. The song stays on this device, and nothing about it is
 * kept. Without an answer the players use the level that fits any song. */
export function measureFilePeaks(buffer: AudioBuffer): Promise<SongPeaks | undefined> {
  let result = known.get(buffer);
  if (!result) known.set(buffer, result = measure(buffer).catch(() => undefined));
  return result;
}

function measure(buffer: AudioBuffer) {
  return new Promise<SongPeaks>((resolve, reject) => {
    const { size, step, before } = songPeakMeter(buffer.sampleRate), blocks = Math.max(1, Math.ceil(buffer.length / step));
    const worker = new Worker(new URL("./song-peaks.worker.ts", import.meta.url), { type: "module" });
    let block = 0;
    const stop = (error: unknown) => { worker.terminate(); reject(error); };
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
}
