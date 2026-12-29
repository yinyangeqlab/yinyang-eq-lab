// One continuous stereo conversion for the whole recording. The analysis worker
// has no AudioContext. Integer phase keeps 44.1/48 kHz aligned over long files.
export function listenResampler(source: number, target: number, frames: number,
  write: (left: Float32Array, right: Float32Array) => void) {
  if (![44100, 48000].includes(source) || ![44100, 48000, 88200, 96000].includes(target) ||
      !Number.isSafeInteger(frames) || frames <= 0) throw Error("Unsupported recording clock.");
  const count = Math.round(frames * target / source);
  const radius = 24, width = radius * 2, block = 32768;
  // Preserve the full source band when converting 44.1 to 48 kHz. Reserve
  // the anti-alias transition at the destination Nyquist when downsampling.
  const ratio = Math.min(1, .97 * target / source);
  const phases = new Map<number, Float64Array>();
  function kernel(phase: number) {
    const found = phases.get(phase);
    if (found) return found;
    const weights = new Float64Array(width);
    let sum = 0;
    for (let j = 0; j < width; j++) {
      const t = j - radius + 1 - phase / target;
      const x = Math.PI * t / radius, y = Math.PI * t * ratio;
      const window = .42 + .5 * Math.cos(x) + .08 * Math.cos(2 * x);
      sum += weights[j] = (y ? Math.sin(y) / y : 1) * window;
    }
    for (let j = 0; j < width; j++) weights[j] /= sum;
    phases.set(phase, weights);
    return weights;
  }
  const a = new Float32Array(block + width + radius), b = new Float32Array(block + width + radius);
  const left = new Float32Array(block), right = new Float32Array(block);
  let received = 0, emitted = 0, filled = 0;
  function flush() {
    if (filled) write(left.subarray(0, filled), right.subarray(0, filled));
    filled = 0;
  }
  return {
    count,
    push(l: Float32Array, r: Float32Array) {
      if (l.length !== r.length || received + l.length > frames || l.length > block) throw Error("Invalid audio block.");
      if (source === target) {
        // Combine short codec packets into large blocks for the FIR overlap-add.
        for (let i = 0; i < l.length;) {
          const n = Math.min(block - filled, l.length - i);
          left.set(l.subarray(i, i + n), filled);
          right.set(r.subarray(i, i + n), filled);
          i += n; filled += n;
          if (filled === block) flush();
        }
        received += l.length;
        emitted = received;
        return;
      }
      a.set(l, width);
      b.set(r, width);
      const base = received - width;
      received += l.length;
      if (received === frames) {
        a.fill(0, width + l.length, width + l.length + radius);
        b.fill(0, width + l.length, width + l.length + radius);
      }
      while (emitted < count) {
        const clock = emitted * source, pos = Math.floor(clock / target);
        if (pos + radius >= received && received < frames) break;
        const h = kernel(clock % target), start = pos - base - radius + 1;
        let x = 0, y = 0;
        for (let j = 0; j < width; j++) {
          x += a[start + j] * h[j];
          y += b[start + j] * h[j];
        }
        left[filled] = x;
        right[filled++] = y;
        emitted++;
        if (filled === block) flush();
      }
      a.copyWithin(0, l.length, width + l.length);
      b.copyWithin(0, l.length, width + l.length);
    },
    finish() {
      if (received !== frames || emitted !== count) throw Error("Incomplete audio.");
      flush();
    }
  };
}
