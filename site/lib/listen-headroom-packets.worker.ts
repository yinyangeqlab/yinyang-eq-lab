import { RecordingMismatch, scanListenPackets, type PacketScan } from "./listen-headroom-packets";

let supply: ((part: Blob) => void) | undefined;
async function read(offset: number, total: number, size: number) {
  const part = await new Promise<Blob>(resolve => {
    supply = resolve;
    self.postMessage({ offset, total, size });
  });
  supply = undefined;
  return part.arrayBuffer();
}

self.onmessage = ({ data }: MessageEvent<{ options?: PacketScan; part?: Blob }>) => {
  if (data.options) {
    const report = (through: number, peaks: number[]) => self.postMessage({ through, prefix: peaks });
    void scanListenPackets(data.options, read, report).then(peaks => self.postMessage({ peaks }),
      error => self.postMessage(error instanceof RecordingMismatch ? { mismatch: true } : null));
  } else if (data.part) supply?.(data.part);
};
