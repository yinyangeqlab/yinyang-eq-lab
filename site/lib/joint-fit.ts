import { at, fitGrid } from "./peqdb-engine";
import type { PeqFilter } from "./autoeq";
import type { FitBands } from "./fitter-settings";
import type { Point } from "./curves";

const DB = 10 / Math.LN10;
const LOG_GAIN = Math.LN10 / 40;
const PEAK_CAP = 6;
/** Headroom mode also counts boost outside 20 Hz to 20 kHz, which nobody hears but every export has to leave room for. */
const OUTSIDE_WEIGHT = 2;
const outsideFrequencies = (rate: number) => [
  1, 4, 8, 12, 16,
  ...[.1, .3, .5, .7, .9, .99].map(share => 20_000 + share * (rate / 2 - 20_000)),
];
type Outside = { grid: Float64Array; ceiling: number };
const weightsFor = (trebleWeight: number) => fitGrid.map(hz =>
  Math.sqrt((hz <= 10_000 ? 1.7 : 1) * (hz <= 200 ? 2.3 : 1) * (hz >= 5_000 && hz <= 10_000 ? trebleWeight : 1)));
const defaultWeights = weightsFor(1);
// With ten filters, emphasize the lower treble so broad corrections do not crowd it out.
const tenBandWeights = weightsFor(1.75);
// Five filters cannot follow everything, so bass and the range up to 10 kHz come before the top octave.
const fiveBandWeights = fitGrid.map(hz => Math.sqrt(hz <= 200 ? 7 : hz <= 10_000 ? 2.5 : 1));
const FIVE_BANDS = 5;
// Prefer smaller gains when two five-band fits are about as accurate. Many devices stop at ±12 dB.
const FIVE_BAND_GAIN_PENALTY = .3;
const PRESET_GAIN_PENALTY = 1;
const clamp = (x: number, low: number, high: number) => Math.max(low, Math.min(high, x));
type Kind = 0 | 1 | -1;
type Section = { center: number; gain: number; logQ: number; kind: Kind };
type Candidate = { sections: Section[]; cost: number };

function dot(a: Float64Array, b: Float64Array, length = a.length) {
  let total = 0;
  for (let k = 0; k < length; k++) total += a[k] * b[k];
  return total;
}
function mean(values: Float64Array) {
  return values.reduce((total, value) => total + value, 0) / values.length;
}

/** RBJ biquads in bilinear-warped frequencies, equivalent to playback's coefficients. */
function section(section: Section, grid: Float64Array, output: Float64Array, columns?: Float64Array[]) {
  const { center, gain, logQ, kind } = section;
  const a = Math.exp(LOG_GAIN * gain), invQ2 = Math.exp(-2 * logQ);
  const a2 = a * a, inverseA2 = 1 / a2;
  for (let i = 0; i < grid.length; i++) {
    const delta = grid[i] - center;
    if (kind === 0) {
      const r = 4 * Math.sinh(delta) ** 2 / invQ2;
      const n = r + a2, d = r + inverseA2;
      output[i] += DB * Math.log(n / d);
      if (columns) {
        const slope = DB * (1 / n - 1 / d);
        columns[0][i] = -slope * (4 / invQ2) * Math.sinh(2 * delta);
        columns[1][i] = .5 * (a2 / n + inverseA2 / d);
        columns[2][i] = 2 * r * slope;
      }
    } else {
      const r = Math.exp(2 * kind * delta);
      const p = a - r, u = 1 - a * r, shared = a * r * invQ2;
      const n = p * p + shared, d = u * u + shared;
      output[i] += gain / 2 + DB * Math.log(n / d);
      if (columns) {
        columns[0][i] = -2 * kind * r * DB * ((-2 * p + a * invQ2) / n - (-2 * a * u + a * invQ2) / d);
        columns[1][i] = .5 + DB * LOG_GAIN * a * ((2 * p + r * invQ2) / n - (-2 * r * u + r * invQ2) / d);
        columns[2][i] = -2 * shared * DB * (1 / n - 1 / d);
      }
    }
  }
}

function evaluate(sections: Section[], grid: Float64Array, desired: Float64Array, weights: number[], columns?: Float64Array[], outside?: Outside) {
  const response = new Float64Array(grid.length);
  sections.forEach((value, i) => section(value, grid, response, columns?.slice(i * 3, i * 3 + 3)));
  const residual = response.map((value, i) => value - desired[i]);
  const offset = mean(residual);
  const error = new Float64Array(grid.length * 2 + (outside?.grid.length ?? 0));
  const activePeaks: number[] = [];
  for (let i = 0; i < grid.length; i++) {
    error[i] = weights[i] * (residual[i] - offset);
    if (response[i] > PEAK_CAP) {
      error[grid.length + activePeaks.length] = 2 * (response[i] - PEAK_CAP);
      activePeaks.push(i);
    }
  }
  // Inactive peak penalties are zero. Keeping the active rows in frequency order preserves the sums.
  let rows = grid.length + activePeaks.length;
  if (outside) {
    const firstRow = rows;
    const beyond = new Float64Array(outside.grid.length);
    const slopes = columns?.map(() => new Float64Array(outside.grid.length));
    sections.forEach((value, i) => section(value, outside.grid, beyond, slopes?.slice(i * 3, i * 3 + 3)));
    // The fitted curve peaks near its highest in-band goal. Only boost above that costs extra headroom.
    const active = Array.from(beyond.keys()).filter(i => beyond[i] - offset > outside.ceiling);
    active.forEach((point, i) => { error[firstRow + i] = OUTSIDE_WEIGHT * (beyond[point] - offset - outside.ceiling); });
    columns?.forEach((column, k) => {
      const shift = mean(column.subarray(0, grid.length));
      active.forEach((point, i) => { column[firstRow + i] = OUTSIDE_WEIGHT * (slopes![k][point] - shift); });
    });
    rows += active.length;
  }
  if (columns) for (const column of columns) {
    const offset = mean(column.subarray(0, grid.length));
    for (let i = 0; i < activePeaks.length; i++) column[grid.length + i] = 2 * column[activePeaks[i]];
    for (let i = 0; i < grid.length; i++) column[i] = weights[i] * (column[i] - offset);
  }
  return { error, rows, cost: dot(error, error, rows) };
}

function dictionary(grid: Float64Array, weights: number[]) {
  const kinds: Kind[] = [0, 1, -1];
  const qs = [.45, .65, .9, 1.25, 1.8, 2.6, 3.8, 5.5, 8];
  return kinds.flatMap(kind => Array.from({ length: kind ? 49 : 145 }, (_, i) =>
    (kind ? qs.slice(0, 5) : qs).map(q => {
      const center = grid[0] + (grid.at(-1)! - grid[0]) * i / (kind ? 48 : 144);
      const definition = { center, kind, gain: 1, logQ: Math.log(q) };
      const response = new Float64Array(grid.length);
      section(definition, grid, response);
      const offset = mean(response);
      const basis = response.map((value, j) => weights[j] * (value - offset));
      return { definition, basis, power: dot(basis, basis) };
    })).flat());
}

function seed(initial: Section[], bands: number, grid: Float64Array, desired: Float64Array,
  shapes: ReturnType<typeof dictionary>, weights: number[], allowShelves: boolean) {
  const result = initial.slice();
  const used = new Set<number>();
  while (result.length < bands) {
    const { error } = evaluate(result, grid, desired, weights);
    let bestIndex = -1, bestGain = 0, best = -Infinity;
    const kinds = new Set(result.map(value => value.kind));
    for (const [i, { definition, basis, power }] of shapes.entries()) {
      if (used.has(i) || definition.kind && (!allowShelves || kinds.has(definition.kind))) continue;
      const projection = -dot(basis, error);
      const gain = clamp(projection / power, -16, 16);
      const improvement = 2 * projection * gain - power * gain * gain;
      if (improvement > best) { best = improvement; bestIndex = i; bestGain = gain; }
    }
    result.push({ ...shapes[bestIndex].definition, gain: bestGain });
    used.add(bestIndex);
  }
  return result;
}

/** Solve the positive definite damped normal equations by Cholesky factorization. */
function step(normal: Float64Array, gradient: Float64Array, damping: number, locked: boolean[]) {
  const n = gradient.length, lower = new Float64Array(normal.length);
  const answer = new Float64Array(n);
  for (let row = 0; row < n; row++) {
    for (let col = 0; col <= row; col++) {
      let value = locked[row] || locked[col] ? Number(row === col) : normal[row * n + col];
      if (row === col && !locked[row]) value += damping * (value + .01);
      for (let k = 0; k < col; k++) value -= lower[row * n + k] * lower[col * n + k];
      lower[row * n + col] = row === col ? Math.sqrt(value) : value / lower[col * n + col];
    }
    let value = locked[row] ? 0 : -gradient[row];
    for (let k = 0; k < row; k++) value -= lower[row * n + k] * answer[k];
    answer[row] = value / lower[row * n + row];
  }
  for (let row = n - 1; row >= 0; row--) {
    let value = answer[row];
    for (let k = row + 1; k < n; k++) value -= lower[k * n + row] * answer[k];
    answer[row] = value / lower[row * n + row];
  }
  return answer;
}

function refine(initial: Section[], grid: Float64Array, desired: Float64Array, weights: number[],
  { iterations = 105, fixedCenters = false, gainPenalty = 0, outside }: { iterations?: number; fixedCenters?: boolean; gainPenalty?: number; outside?: Outside } = {}): Candidate {
  let sections = initial, damping = .01;
  const size = sections.length * 3;
  const low = sections.flatMap(() => [grid[0], -16, Math.log(.35)]);
  const high = sections.flatMap(({ kind }) => [grid.at(-1)!, 16, Math.log(kind ? 3 : 8)]);
  const columns = Array.from({ length: size }, () => new Float64Array(grid.length * 2 + (outside?.grid.length ?? 0)));
  const normal = new Float64Array(size * size);
  const penalized = (cost: number, values: Section[]) => cost + gainPenalty * values.reduce((total, { gain }) => total + gain * gain, 0);
  let current = evaluate(sections, grid, desired, weights, columns, outside);
  let currentCost = penalized(current.cost, sections);
  for (let iteration = 0; iteration < iterations; iteration++) {
    const gradient = Float64Array.from(columns, column => dot(column, current.error, current.rows));
    for (let i = 0; i < size; i++) for (let j = 0; j <= i; j++) normal[i * size + j] = dot(columns[i], columns[j], current.rows);
    if (gainPenalty) sections.forEach(({ gain }, i) => {
      gradient[i * 3 + 1] += gainPenalty * gain;
      normal[(i * 3 + 1) * size + i * 3 + 1] += gainPenalty;
    });
    const values = sections.flatMap(value => [value.center, value.gain, value.logQ]);
    const locked = values.map((value, i) => fixedCenters && i % 3 === 0 || value <= low[i] + 1e-9 && gradient[i] > 0 || value >= high[i] - 1e-9 && gradient[i] < 0);
    let accepted = false;
    for (let attempt = 0; attempt < 9; attempt++) {
      const delta = step(normal, gradient, damping, locked);
      const movement = Math.max(1, ...delta.map((value, i) => Math.abs(value) / (i % 3 === 1 ? 5 : .7)));
      const next = values.map((value, i) => clamp(value + delta[i] / movement, low[i], high[i]));
      const trial = sections.map((value, i) => ({ ...value, center: next[i * 3], gain: next[i * 3 + 1], logQ: next[i * 3 + 2] }));
      const trialCost = penalized(evaluate(trial, grid, desired, weights, undefined, outside).cost, trial);
      if (trialCost < currentCost) {
        const improvement = currentCost - trialCost;
        sections = trial;
        current = evaluate(sections, grid, desired, weights, columns, outside);
        currentCost = penalized(current.cost, sections);
        if (improvement < 1e-8 * Math.max(1, currentCost)) return { sections, cost: currentCost };
        damping = Math.max(1e-7, damping / 2.5);
        accepted = true;
        break;
      }
      damping *= 5;
    }
    if (!accepted) break;
  }
  return { sections, cost: currentCost };
}

let prepared: {
  rate: number;
  grid: Float64Array;
  shapes: Map<number[], ReturnType<typeof dictionary>>;
  continuation?: { desired: Float64Array; limited: boolean; candidates: Map<number, Candidate> };
} | undefined;

function solverContext(raw: Point[], target: Point[], rate: number, bandLimit: FitBands, limitOutside = false) {
  if (!prepared || prepared.rate !== rate) {
    const grid = Float64Array.from(fitGrid, hz => Math.log(Math.tan(Math.PI * hz / rate)));
    prepared = { rate, grid, shapes: new Map() };
  }
  const { grid } = prepared;
  const weights = bandLimit === FIVE_BANDS ? fiveBandWeights : bandLimit === 10 ? tenBandWeights : defaultWeights;
  let shapes = prepared.shapes.get(weights);
  if (!shapes) {
    shapes = dictionary(grid, weights);
    prepared.shapes.set(weights, shapes);
  }
  const desired = Float64Array.from(fitGrid, hz => at(target, hz) - at(raw, hz));
  const outside = limitOutside ? {
    grid: Float64Array.from(outsideFrequencies(rate), hz => Math.log(Math.tan(Math.PI * hz / rate))),
    ceiling: Math.max(...desired),
  } : undefined;
  return { prepared, grid, weights, shapes, desired, outside };
}

function jointSolution(raw: Point[], target: Point[], rate: number, bandLimit: FitBands, limitOutside: boolean) {
  const context = solverContext(raw, target, rate, bandLimit, limitOutside);
  const { prepared, grid, weights, shapes, desired, outside } = context;
  if (bandLimit === FIVE_BANDS) return { best: fiveBandSolution(context), grid, desired, weights };
  let candidates: Map<number, Candidate> | undefined;
  if (weights === defaultWeights) {
    // The 15-, 20-, and 30-band fits run the same search through their shared band limits.
    const previous = prepared.continuation;
    if (!previous || previous.limited !== limitOutside || !desired.every((value, index) => value === previous.desired[index])) {
      prepared.continuation = { desired, limited: limitOutside, candidates: new Map() };
    }
    candidates = prepared.continuation!.candidates;
  }
  let best: Candidate = { sections: [], cost: Infinity };
  for (let bands = 10; bands <= bandLimit; bands += 5) {
    const cached = candidates?.get(bands);
    if (cached) best = cached;
    else {
      const layouts = [seed(best.sections, bands, grid, desired, shapes, weights, true), seed([], bands, grid, desired, shapes, weights, false)];
      if (best.sections.length) layouts.push(seed([], bands, grid, desired, shapes, weights, true));
      best = layouts.map(layout => refine(layout, grid, desired, weights, { outside })).reduce((a, b) => a.cost <= b.cost ? a : b);
      candidates?.set(bands, best);
    }
  }
  return { best, grid, desired, weights };
}

type SolverContext = ReturnType<typeof solverContext>;
const lowestCost = (candidates: Candidate[]) => candidates.reduce((a, b) => a.cost <= b.cost ? a : b);

/**
 * The most useful single filters to add next, spaced apart so each one is a different idea.
 * With a free overall level, a low shelf boost and the matching high shelf cut have the same shape.
 * Low shelves stay below 1 kHz and high shelves above it, so rounding never picks between the two.
 */
function nextFilters(sections: Section[], count: number, { prepared, grid, desired, weights, shapes }: SolverContext) {
  const { error } = evaluate(sections, grid, desired, weights);
  const middle = Math.log(Math.tan(Math.PI * 1000 / prepared.rate));
  const ranked = shapes.flatMap(({ definition, basis, power }) => {
    if (definition.kind && (definition.kind * (definition.center - middle) > 0 ||
      sections.filter(value => value.kind === definition.kind).length > 1)) return [];
    const projection = -dot(basis, error);
    const gain = clamp(projection / power, -16, 16);
    return [{ improvement: 2 * projection * gain - power * gain * gain, section: { ...definition, gain } }];
  }).sort((a, b) => b.improvement - a.improvement);
  const chosen: Section[] = [];
  for (const { section: next } of ranked) {
    if (chosen.every(value => value.kind !== next.kind || Math.abs(value.center - next.center) > .35)) chosen.push(next);
    if (chosen.length === count) break;
  }
  return chosen.map(next => [...sections, next]);
}

/** Add one filter at a time, retuning the ones already placed. */
function sequentialSolution(context: SolverContext): Candidate {
  const { grid, desired, weights, outside } = context;
  let best: Candidate = { sections: [], cost: Infinity };
  while (best.sections.length < FIVE_BANDS) {
    best = lowestCost(nextFilters(best.sections, 3, context)
      .map(layout => refine(layout, grid, desired, weights, { gainPenalty: FIVE_BAND_GAIN_PENALTY, outside })));
  }
  return best;
}

/**
 * Five filters leave little room for a poor layout. Try several complete layouts, including the
 * sequential one, then replace each filter in turn while that lowers the error.
 */
function fiveBandSolution(context: SolverContext): Candidate {
  const { grid, desired, weights, shapes, outside } = context;
  const complete = (sections: Section[]) => {
    while (sections.length < FIVE_BANDS) sections = nextFilters(sections, 1, context)[0];
    return sections;
  };
  // Screen every layout briefly and finish only the most promising ones.
  const settle = (layouts: Section[][]) => lowestCost(layouts
    .map(layout => refine(layout, grid, desired, weights, { iterations: 12, gainPenalty: FIVE_BAND_GAIN_PENALTY, outside }))
    .sort((a, b) => a.cost - b.cost).slice(0, 3)
    .map(({ sections }) => refine(sections, grid, desired, weights, { gainPenalty: FIVE_BAND_GAIN_PENALTY, outside })));
  let best = settle([
    seed([], FIVE_BANDS, grid, desired, shapes, weights, false),
    ...nextFilters([], 8, context).map(complete),
    sequentialSolution(context).sections,
  ]);
  for (let round = 0; round < 6; round++) {
    const next = settle(best.sections.flatMap((_, index) => nextFilters(best.sections.filter((_, i) => i !== index), 6, context)));
    if (next.cost >= best.cost * (1 - 1e-4)) break;
    best = next;
  }
  return best;
}

const rounded = (filters: PeqFilter[]) => filters.map(filter =>
  ({ ...filter, hz: Math.round(filter.hz), gain: +filter.gain.toFixed(2), q: +filter.q.toFixed(2) }));

/** Sequential Fit at five bands. */
export function fitFiveBandSequential(raw: Point[], target: Point[], rate: number): PeqFilter[] {
  return rounded(toFilters(sequentialSolution(solverContext(raw, target, rate, FIVE_BANDS)), rate));
}

/** Preset Frequencies at five bands: evenly spaced centers stay put, while gain, width and end shelves adapt. */
export function fitFiveBandPresets(raw: Point[], target: Point[], rate: number): PeqFilter[] {
  const { grid, desired, weights } = solverContext(raw, target, rate, FIVE_BANDS);
  const centers = Array.from({ length: FIVE_BANDS }, (_, i) => Math.round(20 * 1000 ** ((i + .5) / FIVE_BANDS)));
  const layouts = ([0, 1] as const).flatMap(low => ([0, -1] as const).map(high => centers.map((hz, i): Section => ({
    center: Math.log(Math.tan(Math.PI * hz / rate)), kind: i === 0 ? low : i === FIVE_BANDS - 1 ? high : 0, gain: .01, logQ: Math.log(.7),
  }))));
  return rounded(toFilters(lowestCost(layouts.map(layout => refine(layout, grid, desired, weights, { fixedCenters: true, gainPenalty: PRESET_GAIN_PENALTY }))), rate));
}

function toFilters(candidate: Candidate, rate: number): PeqFilter[] {
  const names = { 0: "PK", 1: "LSC", [-1]: "HSC" } as const;
  return candidate.sections.map(value => ({
    type: names[value.kind],
    hz: clamp(rate / Math.PI * Math.atan(Math.exp(value.center)), 20, 20_000),
    gain: value.gain,
    q: Math.exp(value.logQ),
  })).sort((a, b) => a.hz - b.hz);
}

/** Headroom mode passes its limited target and sets limitOutside. Without it, results are the same as before that mode existed. */
export function fitJointEq(raw: Point[], target: Point[], rate: number, bandLimit: FitBands = 20, limitOutside = false): PeqFilter[] {
  return toFilters(jointSolution(raw, target, rate, bandLimit, limitOutside).best, rate);
}
