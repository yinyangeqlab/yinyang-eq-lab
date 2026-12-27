import { FINE_BANDS, songPeakMeter } from "./song-peaks";

let meter: ReturnType<typeof songPeakMeter>;
self.onmessage = ({ data }: MessageEvent<{ rate?: number; left: Float32Array; right: Float32Array; last: boolean }>) => {
  if (data.rate) meter = songPeakMeter(data.rate, FINE_BANDS);
  meter.add(data.left, data.right);
  self.postMessage(data.last ? meter.result() : null);
};
