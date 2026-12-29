// Meter only. Two stereo inputs before the A/B trims and gates, no outputs.
// The same four phases as listen-headroom.ts. No audio leaves this processor.
const phases = [.25, .5, .75].map(offset => Float64Array.from({ length: 12 }, (_, i) => {
  const x = Math.PI * (i - 5 - offset);
  return Math.sin(x) / x * (.5 + .5 * Math.cos(x / 6));
}));
const weight = Math.max(...phases.map(row => row.reduce((sum, tap) => sum + Math.abs(tap), 0)));

class ListenPeakMeter extends AudioWorkletProcessor {
  constructor() {
    super();
    this.history = Array.from({ length: 4 }, () => new Float32Array(24));
    this.position = new Uint8Array(4);
    this.remaining = new Uint8Array(4);
    this.peaks = [0, 0];
    this.epoch = 0;
    this.port.onmessage = ({ data }) => {
      if (data && typeof data === "object") {
        if (data.epoch !== this.epoch) return;
        if (data.begin) {
          this.pass = data.begin;
          this.start = this.next = currentFrame;
          this.finish = 0;
        } else if (data.end && data.end === this.pass) {
          // Include the Channel Match tail and the same second of IIR decay
          // as a decoded scan. Ignore a late end request for a different pass.
          this.elapsed = this.next - this.start;
          this.finish = this.next + 8192 + sampleRate;
        } else if (data.cancel === this.pass) this.pass = 0;
        return;
      }
      this.pass = 0;
      this.epoch = data;
      this.position.fill(0);
      this.remaining.fill(0);
      for (const channel of this.history) channel.fill(0);
      this.peaks.fill(0);
    };
  }
  process(inputs) {
    if (!this.epoch) return this.epoch === 0;
    if (this.pass) {
      const frames = inputs[0][0]?.length;
      if (!frames || currentFrame !== this.next || inputs[0].length !== 2 || inputs[1].length !== 2 ||
          inputs[0][1].length !== frames || inputs[1][0].length !== frames || inputs[1][1].length !== frames) this.pass = 0;
      else this.next += frames;
    }
    let changed = false;
    for (let side = 0; side < 2; side++) {
      let peak = this.peaks[side];
      for (let ear = 0; ear < inputs[side].length; ear++) {
        const channel = side * 2 + ear, samples = inputs[side][ear], window = this.history[channel];
        let at = this.position[channel], remaining = this.remaining[channel];
        for (let i = 0; i < samples.length; i++) {
          const value = samples[i], size = Math.abs(value);
          window[at] = window[at + 12] = value;
          if (++at === 12) at = 0;
          peak = Math.max(peak, size);
          // A window can beat the peak only if at least one sample is large enough.
          if (size * weight > peak) remaining = 12;
          if (!remaining) continue;
          remaining--;
          let a = 0, b = 0, c = 0;
          for (let j = 0; j < 12; j++) {
            const x = window[at + j];
            a += phases[0][j] * x;
            b += phases[1][j] * x;
            c += phases[2][j] * x;
          }
          peak = Math.max(peak, Math.abs(a), Math.abs(b), Math.abs(c));
        }
        this.position[channel] = at;
        this.remaining[channel] = remaining;
      }
      if (!Number.isFinite(peak)) {
        this.pass = 0;
        this.port.postMessage({ epoch: this.epoch, peaks: null });
        return true;
      }
      if (peak > this.peaks[side]) { this.peaks[side] = peak; changed = true; }
    }
    if (this.pass && this.finish && this.next >= this.finish) {
      this.port.postMessage({ epoch: this.epoch, peaks: this.peaks, completed: this.pass, frames: this.elapsed });
      this.pass = 0;
    } else if (changed) this.port.postMessage({ epoch: this.epoch, peaks: this.peaks });
    return true;
  }
}
registerProcessor("listen-peak-meter", ListenPeakMeter);
