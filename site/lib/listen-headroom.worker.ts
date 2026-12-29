import { listenScan, type ListenScan } from "./listen-headroom-stream";

let scan: ReturnType<typeof listenScan>;
self.onmessage = ({ data }: MessageEvent<{ start?: ListenScan; left: Float32Array; right: Float32Array; report?: boolean }>) => {
  if (data.start) scan = listenScan(data.start, data.report
    ? (through, prefix) => self.postMessage({ through, prefix }) : undefined);
  self.postMessage(scan(data.left, data.right));
};
