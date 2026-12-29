import type { PacketScan } from "./listen-headroom-packets";
import type { ListenProgress } from "./listen-headroom-stream";

const step = 4 * 1024 * 1024;
type Part = { offset: number; total: number; bytes: Blob };
export type PacketSource = {
  start: (options: PacketScan, complete: (peaks: number[]) => void, progress: ListenProgress) => void;
  close: () => void;
};

// Keep unread compressed ranges as browser-managed Blobs. Never join the
// whole file. Discard each range as soon as the worker takes it, including
// late repeats from container probes. A hole stalls analysis only.
export function packetRanges(total: number, backlog = 100 * 1024 * 1024) {
  let next = 0;
  const parts: Part[] = [];
  return {
    put(part: Part) {
      const { offset, bytes } = part;
      if (!Number.isSafeInteger(total) || total <= 0 || total > 100 * 1024 * 1024 ||
          part.total !== total || !Number.isSafeInteger(offset) || offset < 0 || !(bytes instanceof Blob) ||
          !bytes.size || bytes.size > step || offset + bytes.size > total) throw Error("Invalid range.");
      const end = offset + bytes.size;
      if (end <= next || parts.some(p => p.offset <= offset && p.offset + p.bytes.size >= end)) return;
      // Never let a fast connection outrun a slow device without limit.
      // Up to 40 opening pieces, 16 half-MiB pieces, then 22 native ranges.
      if (parts.length >= 80 || parts.reduce((n, p) => n + p.bytes.size, bytes.size) > backlog)
        throw Error("Too many pending ranges.");
      parts.push(part);
      parts.sort((a, b) => a.offset - b.offset);
    },
    take(offset: number, length: number, size = Math.min(step, total - offset)) {
      if (length !== total || offset !== next || !Number.isSafeInteger(size) ||
          size <= 0 || size > step || offset + size > total) throw Error("Different recording.");
      const end = offset + size, spans: Blob[] = [];
      let at = next;
      for (const p of parts) {
        if (p.offset > at) return;
        const until = Math.min(end, p.offset + p.bytes.size);
        if (until <= at) continue;
        spans.push(p.bytes.slice(at - p.offset, until - p.offset));
        at = until;
        if (at === end) break;
      }
      if (at < end) return;
      next = end;
      for (let i = parts.length - 1; i >= 0; i--)
        if (parts[i].offset + parts[i].bytes.size <= end) parts.splice(i, 1);
      return new Blob(spans);
    },
    clear() { parts.length = 0; }
  };
}

export function observePackets(port: MessagePort, signal: AbortSignal, mobile: boolean, needed: () => boolean,
  queue: (source: PacketSource) => void, mismatch: () => void) {
  let worker: Worker | undefined, ranges: ReturnType<typeof packetRanges> | undefined;
  let pending: { offset: number; total: number; size: number } | undefined;
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    signal.removeEventListener("abort", close);
    port.onmessage = null;
    port.postMessage(null);
    port.close();
    worker?.terminate();
    ranges?.clear();
  }
  function deliver() {
    if (!pending || !worker || !ranges) return;
    const part = ranges.take(pending.offset, pending.total, pending.size);
    if (part) {
      pending = undefined;
      worker.postMessage({ part });
    }
  }
  function start(options: PacketScan, complete: (peaks: number[]) => void, progress: ListenProgress) {
    if (closed || !needed()) return close();
    try {
      worker = new Worker(new URL("./listen-headroom-packets.worker.ts", import.meta.url), { type: "module" });
      worker.onerror = worker.onmessageerror = close;
      worker.onmessage = ({ data }) => {
        try {
          if (closed || !needed() || !data) return close();
          if (data.mismatch) {
            close();
            mismatch();
          } else if (data.prefix) {
            progress(data.through, data.prefix);
          } else if (data.peaks) {
            close();
            complete(data.peaks);
          } else {
            pending = data;
            deliver();
          }
        } catch { close(); }
      };
      worker.postMessage({ options });
    } catch { close(); }
  }
  signal.addEventListener("abort", close, { once: true });
  port.onmessageerror = close;
  port.onmessage = ({ data }) => {
    try {
      if (closed || !needed()) return close();
      const first = !ranges;
      ranges ??= packetRanges(data.total, mobile ? 8 * step : undefined);
      ranges.put(data);
      if (first) queue({ start, close });
      deliver();
    } catch { close(); }
  };
}
