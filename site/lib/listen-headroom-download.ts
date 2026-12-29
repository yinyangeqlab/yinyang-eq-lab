import { observePackets, type PacketSource } from "./listen-headroom-ranges";
import { listenMp3 } from "./listening-audio";

// Optional observer on the Listen route only. It never takes ownership of the
// player's URL, starts a media request, or postpones a user gesture.
const script = "/listen-stream.js";
const MiB = 1024 * 1024;
const maximum = 24 * MiB;
function supported() {
  return location.pathname === "/listen" && navigator.serviceWorker && globalThis.crypto?.subtle &&
    !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
}

export async function prepareListenStream() {
  try {
    if (!supported()) return;
    const sw = navigator.serviceWorker;
    if (sw.controller && sw.controller.scriptURL !== new URL(script, location.origin).href) return;
    const existing = await sw.getRegistration("/listen");
    if (existing && [existing.active, existing.waiting, existing.installing].some(worker =>
      worker && worker.scriptURL !== new URL(script, location.origin).href)) return;
    await sw.register(script, { scope: "/listen" });
  } catch { /* Unsupported or blocked. Native playback and the live meter still work. */ }
}

type Segment = { offset: number; total: number; bytes: ArrayBuffer };
export function collectRecording(limit: number) {
  let all: Uint8Array<ArrayBuffer> | undefined;
  // Browsers can request the metadata at the end of a container first, or
  // finish a later range before the previous one. Count overlaps only once.
  const ranges: [number, number][] = [];
  return ({ offset, total, bytes }: Segment) => {
    if (!(bytes instanceof ArrayBuffer) || !bytes.byteLength || !Number.isSafeInteger(total) ||
        !Number.isSafeInteger(offset) || offset < 0 || total > limit || ranges.length >= 64 ||
        offset + bytes.byteLength > total || all && total !== all.length) throw Error("Incomplete stream.");
    all ??= new Uint8Array(total);
    all.set(new Uint8Array(bytes), offset);
    ranges.push([offset, offset + bytes.byteLength]);
    ranges.sort((a, b) => a[0] - b[0]);
    for (let i = ranges.length - 1; i > 0; i--) {
      const prev = ranges[i - 1], next = ranges[i];
      if (prev[1] < next[0]) continue;
      prev[1] = Math.max(prev[1], next[1]);
      ranges.splice(i, 1);
    }
    if (ranges[0][0] === 0 && ranges[0][1] === total) return all.buffer;
  };
}

let decoding = false;

// This estimate selects a decoder only. Both paths check the actual bytes.
export function preferPacketScan(seconds: number, rate: number, bitrate: number, mobile: boolean) {
  return [44100, 48000, 88200, 96000].includes(rate) &&
    ((seconds + .25) * rate * 8 > (mobile ? 24 : 128) * MiB || seconds * bitrate / 8 > maximum);
}

export function observeListenStream(context: AudioContext, url: string, seconds: number, sha256: string, bitrate: number,
  signal: AbortSignal, needed: () => boolean, queue: (scan: () => void) => void,
  identify: (hash: string) => void, ready: (buffer: AudioBuffer) => void, packets: (source: PacketSource) => void) {
  try {
    if (!supported() || signal.aborted || !/^[a-f0-9]{64}$/.test(sha256)) return;
    const controller = navigator.serviceWorker.controller;
    if (!controller || controller.scriptURL !== new URL(script, location.origin).href) return;
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    const mobile = (memory ?? Infinity) <= 4 || navigator.maxTouchPoints > 0;
    const budget = (mobile ? 64 : 128) * MiB;
    const pcm = (seconds + .25) * context.sampleRate * 8;
    if (!(seconds > 0 && Number.isFinite(pcm))) return;
    const payload = listenMp3(sha256);
    if (typeof AudioDecoder !== "undefined" && preferPacketScan(seconds, context.sampleRate, bitrate, mobile || !!payload)) {
      const channel = new MessageChannel();
      observePackets(channel.port1, signal, mobile, needed, packets, () => identify(""));
      controller.postMessage({ url, packets: true }, [channel.port2]);
      return;
    }
    if (pcm > budget) return;
    const channel = new MessageChannel(), port = channel.port1;
    const collect = collectRecording(maximum);
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      signal.removeEventListener("abort", close);
      port.onmessage = null;
      port.postMessage(null);
      port.close();
    };
    signal.addEventListener("abort", close, { once: true });
    port.onmessage = event => {
      try {
        if (signal.aborted || !needed()) return close();
        const bytes = collect(event.data);
        if (!bytes) return;
        close();
        queue(() => { void scan(bytes).catch(() => {}); });
      } catch { close(); }
    };
    async function scan(bytes: ArrayBuffer) {
      if (decoding || signal.aborted || !needed()) return;
      const hash = await crypto.subtle.digest("SHA-256", bytes);
      if (signal.aborted || decoding || !needed() || context.state === "closed") return;
      const actual = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
      // The catalog and verified cache use the original recording identity.
      if (actual !== (payload?.sha256 ?? sha256)) { identify(""); return; }
      identify(sha256);
      decoding = true;
      try {
        const decoded = await context.decodeAudioData(bytes);
        if (!signal.aborted && needed() && decoded.numberOfChannels === 2 && decoded.length * 8 <= budget) ready(decoded);
      } finally { decoding = false; }
    }
    controller.postMessage({ url }, [channel.port2]);
  } catch { /* Optional, including when the scope is uncontrolled. */ }
}
