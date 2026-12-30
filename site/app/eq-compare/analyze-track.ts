import type { EqPreset } from "@/lib/blind-eq";

type Levels = { peak: number; loudness: number };

// One transferred five-second stereo block per worker. The original stays available for playback.
function measure(source: AudioBuffer, preset: EqPreset, signal: AbortSignal, swapped: boolean) {
  return new Promise<Levels>((resolve,reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL("./levels.worker.ts", import.meta.url), { type: "module" });
    let offset = 0;
    const size = 50 * Math.round(source.sampleRate*.1);
    function dispose() {
      worker.terminate();
      signal.removeEventListener("abort", cancel);
    }
    function cancel() { dispose(); reject(signal.reason ?? Error("Analysis cancelled")); }
    signal.addEventListener("abort", cancel, { once: true });
    worker.onerror = worker.onmessageerror = cancel;
    function send() {
      try {
        const length = Math.min(size, source.length-offset);
        const input = [0,1].map(ch => {
          const buffer = new Float32Array(length);
          source.copyFromChannel(buffer, Math.min(swapped ? 1 - ch : ch, source.numberOfChannels-1), offset);
          return buffer;
        });
        worker.postMessage({ preset: offset === 0 ? preset : undefined, rate: source.sampleRate, input,
          last: offset + length === source.length }, input.map(channel => channel.buffer));
        offset += length;
      } catch (error) { dispose(); reject(error); }
    }
    worker.onmessage = ({data}) => {
      if (data === null) return send();
      dispose();
      if (!Number.isFinite(data?.loudness) || !Number.isFinite(data?.peak)) return reject(Error("Invalid analysis"));
      resolve(data);
    };
    send();
  });
}

export async function analyzePair(source: AudioBuffer, presets: [EqPreset, EqPreset], signal: AbortSignal, swapped = false): Promise<[Levels, Levels]> {
  const job = new AbortController();
  const stop = () => job.abort();
  signal.throwIfAborted();
  signal.addEventListener("abort", stop);
  try {
    const a = measure(source, presets[0], job.signal, swapped);
    if (presets[0] === presets[1]) return [await a, await a];
    if (navigator.hardwareConcurrency < 4) return [await a, await measure(source, presets[1], job.signal, swapped)];
    return await Promise.all([a, measure(source, presets[1], job.signal, swapped)]);
  } finally { stop(); signal.removeEventListener("abort", stop); }
}
