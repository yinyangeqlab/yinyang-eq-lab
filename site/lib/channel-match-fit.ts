// Experimental symmetric channel matcher. Positive gain is applied to L and its
// inverse to R, preserving the dB midpoint before common clipping protection.
import type { ChannelMatchPreset, PresetFilter } from "./peq-preset";

type PeakingFilter = Omit<PresetFilter, "type">;
type Fit = ReturnType<typeof assess>;

const tau = 2 * Math.PI;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const grid = Array.from({ length: 145 }, (_, i) => 20 * 1000 ** (i / 144));
const weight = grid.map(hz => hz < 100 ? 0.4 : hz > 10_000 ? 0.25 : 1);
const weightSum = weight.reduce((a, b) => a + b, 0);
type Tables = { rate: number; sin: number[]; angle: number[]; dictionary: { filter: PeakingFilter; basis: Float64Array; energy: number }[] };
const tables = new Map<number, Tables>();

function mean(values: Float64Array) {
  return values.reduce((sum, value, i) => sum + value * weight[i], 0) / weightSum;
}

function peakShape({ hz, q, gain }: PeakingFilter, { rate, sin, angle }: Tables) {
  const center = tau * hz / rate;
  const alpha = Math.sin(center) / (2 * q);
  const amplitude = 10 ** (gain / 20);
  return Float64Array.from(angle, (w, i) => {
    const x = (2 * Math.sin((w + center) / 2) * Math.sin((w - center) / 2)) ** 2;
    const y = (alpha * sin[i]) ** 2;
    return 10 * Math.log10((x + y * amplitude) / (x + y / amplitude));
  });
}

/** Filter shapes depend on the sample rate, so each rate keeps its own starting shapes. */
function tablesFor(rate: number) {
  const known = tables.get(rate);
  if (known) return known;
  const table: Tables = { rate, sin: grid.map(hz => Math.sin(tau * hz / rate)), angle: grid.map(hz => tau * hz / rate), dictionary: [] };
  for (let i = 0; i <= 48; i++) {
    for (const q of [0.15, 0.35, 0.7, 1.4, 2.8, 5.6, 10]) {
      const filter = { hz: 24 * (19000 / 24) ** (i / 48), q, gain: 1 };
      const shape = peakShape(filter, table);
      const center = mean(shape);
      const basis = shape.map(value => value - center);
      const energy = basis.reduce((total, value, index) => total + value ** 2 * weight[index], 0);
      table.dictionary.push({ filter, basis, energy });
    }
  }
  tables.set(rate, table);
  return table;
}

function assess(target: Float64Array, shape: Float64Array) {
  const difference = target.map((value, i) => value - shape[i]);
  const trim = mean(difference);
  const loss = difference.reduce((total, value, i) => total + weight[i] * (value - trim) ** 2, 0);
  return { loss, trim, difference };
}

function chooseNewFilter(difference: Float64Array, { dictionary }: Tables) {
  let winner = { ...dictionary[0].filter, gain: 0, improvement: -Infinity };
  for (const { filter, basis, energy } of dictionary) {
    let dot = 0;
    for (let i = 0; i < grid.length; i++) dot += weight[i] * basis[i] * difference[i];
    const gain = clamp(dot / energy, -12, 12);
    const improvement = 2 * gain * dot - energy * gain ** 2;
    if (improvement > winner.improvement) winner = { ...filter, gain, improvement };
  }
  return winner;
}

function refine(target: Float64Array, filters: PeakingFilter[], originalShape: Float64Array, originalFit: Fit, sweeps: number, table: Tables) {
  let shape = originalShape;
  let fit = originalFit;
  for (let step = 0; step < sweeps; step++) {
    const scale = 0.68 ** step;
    for (let i = filters.length - 1; i >= 0; i--) {
      // Trial filters use the exact peaking response. The trim is re-solved at
      // every trial so one band's job is never to compensate for a fixed trim.
      const from = filters[i];
      const old = peakShape(from, table);
      const remainder = shape.map((value, j) => value - old[j]);
      let best = from;
      for (const [key, min, max, delta] of [
        ['hz', 20, 20_000, 0.18 * scale],
        ['q', 0.1, 12, 0.5 * scale],
        ['gain', -12, 12, 1.25 * scale],
      ] as const) {
        const start = best[key];
        for (const direction of [-1, 1]) {
          const next = clamp(key === 'gain' ? start + direction * delta : start * Math.exp(direction * delta), min, max);
          if (next === start) continue;
          const candidate = { ...best, [key]: next };
          const test = peakShape(candidate, table).map((value, j) => value + remainder[j]);
          const score = assess(target, test);
          if (score.loss < fit.loss) {
            best = candidate;
            fit = score;
            shape = test;
          }
        }
      }
      filters[i] = best;
    }
  }
  return { shape, fit };
}

const rounded = (value: number, unit: number) => Math.sign(value) * Math.round(Math.abs(value) * unit) / unit;

function preset(filters: PeakingFilter[], trim: number, scale: number, trimScale: number): ChannelMatchPreset {
  const left = filters.map(filter => ({
    type: "PK" as const,
    hz: Math.round(filter.hz),
    q: rounded(filter.q, 1024),
    gain: rounded(scale * filter.gain, 10),
  })).filter(filter => filter.gain !== 0);
  const level = rounded(trim * trimScale, 20);
  return {
    channels: [
      { preampDb: level, filters: left },
      { preampDb: -level, filters: left.map(filter => ({ ...filter, gain: -filter.gain })) },
    ],
  };
}

export function fitMatchCandidates(readHalfDifference: (hz: number) => number, budgets: number[], rate = 48_000) {
  const table = tablesFor(rate);
  const target = Float64Array.from(grid, readHalfDifference);
  let shape: Float64Array = new Float64Array(grid.length);
  let fit = assess(target, shape);
  const filters: PeakingFilter[] = [];
  const result = new Map([[0, [preset([], fit.trim, 1, 1)]]]);
  const max = Math.max(...budgets);
  for (let count = 1; count <= max; count++) {
    const { hz, q, gain, improvement } = chooseNewFilter(fit.difference, table);
    if (improvement > 1e-6) {
      const filter = { hz, q, gain };
      const next = peakShape(filter, table).map((value, i) => value + shape[i]);
      const score = assess(target, next);
      if (score.loss < fit.loss) {
        filters.push(filter);
        ({ shape, fit } = refine(target, filters, next, score, budgets.includes(count) ? 4 : 2, table));
      }
    }
    if (budgets.includes(count)) {
      const best = preset(filters, fit.trim, 1, 1);
      // Scaling the shape and balance separately provides alternatives when a
      // lower peak matters more than the last fraction of a dB of agreement.
      const candidates = [best];
      for (const scale of [1, 0.92, 0.8, 0.65, 0.45]) {
        const trim = mean(target.map((value, i) => value - scale * shape[i]));
        for (const trimScale of [1, 0.85, 0.65]) {
          if (scale !== 1 || trimScale !== 1) candidates.push(preset(filters, trim, scale, trimScale));
        }
      }
      result.set(count, candidates);
    }
  }
  return result;
}
