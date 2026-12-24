import { eqCoefficients, type EqPreset } from "@/lib/blind-eq";
import { LOUDNESS_SHELF_HZ, LOW_CUT_HZ, LOW_CUT_Q, integratedLoudness } from "@/lib/loudness";

// Keep filter history across blocks, without building a fresh Web Audio graph per block.
function biquad({ feedforward: [b0,b1,b2], feedback: [,a1,a2] }: ReturnType<typeof eqCoefficients>) {
  let previousX = 0, olderX = 0, previousY = 0, olderY = 0;
  return (data: Float32Array) => {
    // Keep the hot loop in local registers. Only persist history at block boundaries.
    let x1 = previousX, x2 = olderX, y1 = previousY, y2 = olderY;
    for (let i = 0; i < data.length; i++) {
      const x = data[i];
      const y = b0*x + b1*x1 + b2*x2 - a1*y1 - a2*y2;
      data[i] = y;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
    }
    previousX = x1; olderX = x2; previousY = y1; olderY = y2;
  };
}

// Match connectLoudnessWeighting. Its shelf slope is one.
function weighting(rate: number) {
  const shelf = eqCoefficients({ type: "HSC", hz: Math.fround(LOUDNESS_SHELF_HZ), q: Math.SQRT1_2, gain: 4 }, rate);
  const omega = 2*Math.PI*Math.fround(LOW_CUT_HZ)/rate;
  const c = Math.cos(omega), alpha = Math.sin(omega)/(2*LOW_CUT_Q);
  const b = (1+c)/2/(1+alpha);
  return [biquad(shelf), biquad({ feedforward: [b,-2*b,b], feedback: [1,-2*c/(1+alpha),(1-alpha)/(1+alpha)] })];
}

function analyzer(preset: EqPreset, rate: number) {
  const channels = preset.channels.map(channel => ({
    gain: Math.fround(10**(channel.preampDb/20)),
    filters: channel.filters.map(filter => biquad(eqCoefficients(filter, rate))),
    weighting: weighting(rate),
  }));
  const hop = Math.round(rate*.1);
  const windows: number[] = [], powers: number[] = [];
  let peak = 0, total = 0, frames = 0;
  return (input: Float32Array[], last: boolean) => {
    const n = input[0].length;
    const energy = new Float64Array(Math.ceil(n/hop));
    for (const [ch, channel] of channels.entries()) {
      const data = input[ch] ?? input[0];
      for (let i=0; i<n; i++) data[i] *= channel.gain;
      for (const apply of channel.filters) apply(data);
      for (let i=0; i<n; i++) peak = Math.max(peak, Math.abs(data[i]));
      for (const apply of channel.weighting) apply(data);
      for (let at=0; at<n; at+=hop) {
        let sum = 0;
        const end = Math.min(n,at+hop);
        for (let i=at; i<end; i++) sum += data[i]*data[i];
        energy[at/hop] += sum;
      }
    }
    frames += n;
    for (let i=0; i<energy.length; i++) {
      total += energy[i];
      if ((i+1)*hop > n) break;
      powers.push(energy[i]/hop);
      const j = powers.length;
      if (j >= 4) windows.push((powers[j-4]+powers[j-3]+powers[j-2]+powers[j-1])/4);
    }
    if (!last) return null;
    if (!Number.isFinite(peak)) throw Error("Invalid EQ output");
    return { peak, loudness: integratedLoudness(windows.length ? windows : [total/frames]) };
  };
}

let processBlock: ReturnType<typeof analyzer>;
self.onmessage = ({ data }) => {
  if (data.preset) processBlock = analyzer(data.preset, data.rate);
  self.postMessage(processBlock(data.input, data.last));
};
