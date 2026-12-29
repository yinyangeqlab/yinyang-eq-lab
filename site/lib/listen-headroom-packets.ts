import index from "../data/listen-packets.json";
import { flacPacketSize } from "./listen-headroom-flac";
import { listenResampler } from "./listen-headroom-resample";
import { listenScan, type ListenProgress, type ListenScan } from "./listen-headroom-stream";

type Entry = {
  codec: string; rate: number; start: number; tail?: number; samples: number; skip: number;
  discard?: number; cutsKiB: number[]; hashes: string; bytes: number; table?: number;
};
const step = 4 * 1024 * 1024;
const rates = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
export type PacketScan = Omit<ListenScan, "frames"> & { hash: string; frames48: number };
export class RecordingMismatch extends Error {}

function packets(row: Entry, first: Uint8Array) {
  const config: AudioDecoderConfig = { codec: row.codec, sampleRate: row.rate, numberOfChannels: 2 };
  switch (row.codec) {
    case "aac": {
      config.codec = "mp4a.40.2";
      config.description = Uint8Array.of(0x12, 0x10);
      const table = new DataView(first.slice(row.table as number, row.start).buffer);
      return { config, size: (i: number) => table.getUint32(i * 4) };
    }
    case "flac": {
      config.description = first.slice(8, 42);
      return { config, size: null };
    }
    case "pcm_s24le":
      return { config, size: (_i: number, _header: number, left: number) => Math.min(left, 4096 * 6) };
    case "mp3":
      return { config, size: (_i: number, header: number) =>
        Math.floor(144000 * rates[header >> 4] / row.rate) + ((header >> 1) & 1) };
    default: throw Error("Unknown codec.");
  }
}

// One decoder, one resampler and one pair of EQ histories for the entire file.
// Never flush between ranges. MP3's bit reservoir and filter delay span packets.
export async function scanListenPackets(input: PacketScan, read: (offset: number, total: number, size: number) => Promise<ArrayBuffer>,
  progress?: ListenProgress) {
  if (!/^[a-f0-9]{64}$/.test(input.hash)) throw Error("Unknown recording.");
  const key = btoa(input.hash.replace(/../g, hex => String.fromCharCode(parseInt(hex, 16))));
  const row = (index as Record<string, Entry>)[key];
  if (!row || !Number.isSafeInteger(input.frames48) || Math.abs(row.samples * 48000 / row.rate - input.frames48) > 1)
    throw Error("Unknown recording.");
  const packetEnd = row.bytes - (row.tail ?? 0), ends = row.cutsKiB.map(n => n * 1024);
  if (!Number.isSafeInteger(packetEnd) || packetEnd <= row.start || packetEnd > row.bytes ||
      ends.some((end, i) => !Number.isSafeInteger(end) || end <= (ends[i - 1] ?? 0) || end >= row.bytes || end % step === 0))
    throw Error("Invalid packet index.");
  for (let at = step; at < row.bytes; at += step) ends.push(at);
  ends.sort((a, b) => a - b);
  ends.push(row.bytes);
  const hashes = atob(ends.length === 1 ? key : row.hashes);
  if (hashes.length !== 32 * ends.length) throw Error("Missing range hashes.");
  let peaks: number[] | null = null;
  const converter = listenResampler(row.rate, input.rate, row.samples, (l, r) => { peaks = scan(l, r); });
  // A decoder can batch or delay output. Only offer lookahead if its output
  // maps packet-for-packet to this verified, gap-free recording.
  const packetFrames = row.codec === "mp3" ? 1152 : row.codec === "aac" ? 1024 : 4096;
  let aligned = true, moreRanges = true;
  const scan = listenScan({ ...input, frames: converter.count }, (through, peaks) => {
    if (aligned && moreRanges) progress?.(through, peaks);
  });
  let decoded = 0, failure: unknown;
  const l = new Float32Array(32768), r = new Float32Array(32768);
  function output(data: AudioData) {
    try {
      if (failure) return;
      if (data.sampleRate !== row.rate || data.numberOfChannels !== 2) throw Error("Different sample format.");
      if (Math.abs(data.timestamp - decoded * 1e6 / row.rate) > 1 || data.numberOfFrames !== packetFrames) aligned = false;
      const start = Math.max(0, row.skip - decoded);
      const end = Math.min(data.numberOfFrames, row.skip + row.samples - decoded);
      decoded += data.numberOfFrames;
      if (end <= start) return;
      const opts = { format: "f32-planar" as const, frameOffset: start, frameCount: end - start };
      data.copyTo(l, { ...opts, planeIndex: 0 });
      data.copyTo(r, { ...opts, planeIndex: 1 });
      converter.push(l.subarray(0, end - start), r.subarray(0, end - start));
    } catch (error) { failure = error; }
    finally { data.close(); }
  }
  // These WAVs are signed, little-endian stereo with no codec delay.
  // Convert directly to float32. All 24 sample bits are representable.
  function pcm(bytes: Uint8Array) {
    if (bytes.length % 6) throw Error("Truncated stereo frame.");
    const count = bytes.length / 6;
    for (let i = 0, p = 0; i < count; i++, p += 6) {
      l[i] = (bytes[p] << 8 | bytes[p + 1] << 16 | bytes[p + 2] << 24) / 2147483648;
      r[i] = (bytes[p + 3] << 8 | bytes[p + 4] << 16 | bytes[p + 5] << 24) / 2147483648;
    }
    decoded += count;
    converter.push(l.subarray(0, count), r.subarray(0, count));
  }
  let decoder: AudioDecoder | undefined, layout: ReturnType<typeof packets> | undefined;
  let carry = new Uint8Array(0), at = row.start, n = 0;
  try {
    for (const [block, end] of ends.entries()) {
      const offset = ends[block - 1] ?? 0, length = end - offset;
      const bytes = await read(offset, row.bytes, length);
      if (bytes.byteLength !== length) throw Error("Incomplete range.");
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
      if (String.fromCharCode(...digest) !== hashes.slice(block * 32, (block + 1) * 32))
        throw new RecordingMismatch("Recording mismatch.");
      const part = new Uint8Array(bytes);
      moreRanges = end < row.bytes;
      if (!layout) {
        layout = packets(row, part);
        if (row.codec !== "pcm_s24le") {
          decoder = new AudioDecoder({ output, error: error => { failure = error; } });
          decoder.configure(layout.config);
        }
      }
      if (at >= offset + part.length || at === packetEnd) continue;
      const base = offset - carry.length;
      const data = carry.length ? new Uint8Array(carry.length + part.length) : part;
      if (carry.length) { data.set(carry); data.set(part, carry.length); }
      while (at < packetEnd && at + 3 <= base + data.length) {
        const p = at - base;
        const size = layout.size ? layout.size(n, data[p + 2], packetEnd - at)
          : flacPacketSize(data, p, n, packetEnd - at);
        if (!layout.size && !size) {
          if (data.length - p > 65536 + 7) throw Error("Missing FLAC boundary.");
          break;
        }
        if (!Number.isSafeInteger(size) || size <= 0 || size > 65536 || at + size > packetEnd) throw Error("Invalid packet.");
        if (p + size > data.length) break;
        if (failure) throw failure;
        const packet = data.subarray(p, p + size);
        if (decoder) decoder.decode(new EncodedAudioChunk({
          type: "key", timestamp: Math.round(n * packetFrames * 1e6 / row.rate), data: packet
        }));
        else pcm(packet);
        n++;
        at += size;
        // Limit work outstanding in the native decoder, including on slower phones.
        if (decoder && decoder.decodeQueueSize >= 32) {
          const current = decoder;
          await new Promise<void>(resolve => current.addEventListener("dequeue", () => resolve(), { once: true }));
        }
      }
      carry = at === packetEnd ? new Uint8Array(0) : data.slice(at - base);
    }
    if (at !== packetEnd) throw Error("Incomplete packet sequence.");
    await decoder?.flush();
    if (failure) throw failure;
    if (decoded !== row.skip + row.samples + (row.discard ?? 0)) throw Error("Decoded length mismatch: " + decoded);
    converter.finish();
    if (!peaks) throw Error("Missing peaks.");
    return peaks as number[];
  } finally {
    if (decoder && decoder.state !== "closed") decoder.close();
  }
}
