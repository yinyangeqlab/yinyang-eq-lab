/**
 * Offline, seeded simulation of the draft Community validation study and its full decision process
 * (docs/research/COMMUNITY_VALIDATION_STUDY_DRAFT_2026-12-11.md, sections 4 to 6). Revision 3, after Codex's R2 review.
 *
 * Synthetic listeners only. It reads no participant record and calls no service. Every number it prints comes from
 * the stated model, so it can show whether the planned design can answer its question under these assumptions, not
 * whether real listeners behave like this.
 *
 * Listener model: four curves (two distinct, one near-duplicate pair), correlated tastes (normal, bimodal or heavy
 * tailed), curve x track effects, a personal fit error (larger without a measurement), a side bias, more ties near
 * equal utility, optional fatigue (answers get noisier with position), per-trial skips that can depend on the
 * comparison (near ties, or an outcome against curve 1), and dropout whose hazard can depend on taste, separately in
 * each arm (differential selection) or equally (shared selection), and on position (flat, early or late).
 *
 * One survival model everywhere. At position n a listener stops with probability q_n = min(1, h * m * w_n), where m is
 * the listener's selection multiplier and w_n the position shape (mean 1); otherwise the trial is answered, or skipped
 * with its skip probability s. A block is scoreable when every scored trial is answered (no stop before the last scored
 * trial, no skip on a scored trial). P(scoreable | listener) = prod_n (1 - q_n) * prod_scored (1 - s), used for the
 * calibration, for the complete-case truth and (by sampling) for the simulated studies. The scenario states the
 * intended marginal scoreable rate of each arm; h is solved by bisection on a seeded calibration population so that the
 * population mean of P(scoreable) equals it, after selection. Achieved rates are reported beside the intended ones.
 *
 * Arm R is the live reference block: ten pairs drawn uniformly with replacement, fixed before the first answer, with
 * random side and track, scored with the registered pilot estimator (K/2) * s / 10 per trial, scoreable blocks only.
 * Arm V is the complete design: 6 pairs x 2 tracks x 2 sides = 24 scored presentations in random order, plus 4 of
 * those 24 repeated (drawn per listener without replacement, each placed at a random later position), never scored.
 * V is scoreable when the 24 scored presentations are answered; a missed repeat only loses that repeat. Both arms
 * estimate each curve's preference against a uniform mix of the others, averaged over the two tracks and both sides.
 *
 * H1 (agreement): the simultaneous 90% max-t interval of R - V among scoreable blocks lies inside +-delta for every curve.
 * Missingness (section 6): observed answers are kept; only missing assigned outcomes are bounded, with the R weights
 * (K/2)/10 per trial and the V weights 1/12 per presentation, over every randomized listener (zero answers included).
 * Reported: the worst-case bound gate, a tipping-point analysis (missing outcomes set to the arm's observed pair mean,
 * shifted adversarially by theta), available-case vs complete-case estimates, and the joint gate.
 *
 * Seeds: every random stream is derived by hashing (base seed, purpose, scenario key, enrolment, batch) with FNV-1a and
 * SplitMix32, never from a name's length. Confirmation runs use an independent base seed. Replication doubles near the
 * criterion until the 95% Wilson interval excludes it or a cap is reached.
 *
 * Usage: node scripts/research/simulate_validation_power.mjs [--seed 20261211] [--confirm-seed 4041] [--workers 6]
 *          [--quick] [--out FILE]
 */
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const K = 4;
export const PAIRS = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
export const T = { R: 10, V: 28 };
export const SCORED_V = 24, REPEATS_V = 4;
const W_R = (K / 2) / 10, W_V = 1 / 12;

// --- Random numbers ------------------------------------------------------------------------------------------------
export function rng(seed) {
  let x = seed >>> 0;
  return () => { x = (x + 0x6D2B79F5) >>> 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** A 32-bit seed from any list of parts: FNV-1a over the JSON text, then a SplitMix32 finaliser. */
export function seedFor(...parts) {
  let h = 0x811c9dc5;
  for (const ch of JSON.stringify(parts)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  h = (h + 0x9e3779b9) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
export function normal(random) { let u = 0; while (u === 0) u = random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random()); }
const logistic = x => 1 / (1 + Math.exp(-x));
const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);

// --- Scenarios -----------------------------------------------------------------------------------------------------
/** Every field is an assumption, stated in the study draft. */
export const BASE = {
  mu: [0.6, 0, -0.3, -0.35],      // curve utilities (logit); curves 3 and 4 are near-duplicates
  tasteSd: 0.8,                   // spread of listener tastes
  tasteCorr: 0.5,                 // share of taste variance in one common factor
  tasteShape: 'normal',           // 'normal' | 'bimodal' | 'heavy' (t with 3 df), all with unit variance
  factor: [1, -1, 0.5, 0.5],      // common factor loadings (for example bass-leaning listeners)
  nearDupNoise: 0.15,             // independent taste difference between the near-duplicates
  trackEffect: [[0.15, -0.1, 0, 0], [-0.15, 0.1, 0, 0]], // curve x track interaction
  measuredShare: 0.6,             // listeners with an individual measurement (the rest use a database measurement)
  fitSd: [0.15, 0.35],            // fit error sd with / without an individual measurement
  sideMean: 0.1, sideSd: 0.2,     // display-side bias
  tieBase: 0.25, tieWidth: 0.3,   // P(tie) = tieBase * exp(-|utility difference| / tieWidth)
  fatigue: 0,                     // signal scaled by 1 - fatigue * n / 27 at position n (both arms)
  skip: 0.004,                    // base per-trial skip probability
  skipNearTie: 0,                 // skip multiplied by 1 + skipNearTie * P(tie) / tieBase
  skipOutcome: 0,                 // on pairs with curve 1, skip multiplied by exp(-skipOutcome * (u1 - u_other))
  scoreable: { R: 0.75, V: 0.60 },// intended marginal scoreable rates (calibrated after selection)
  dropoutShape: 'flat',           // 'flat' | 'early' | 'late' position weights for the stop hazard (mean 1)
  selection: { R: 0, V: 0 },      // stop hazard multiplier exp(sel * z - sel^2 / 2), z = taste for curve 1
  enrolSelection: 0,              // enrolment weight exp(e * z - e^2 / 2): the enrolled differ from the pilot population
  armShift: null,                 // { curve, logit } added in arm R only: a true protocol difference
};
/** Primary planning scenarios: run on the full enrolment grid. */
export const PRIMARY = {
  'reference': {},
  'shared-selection': { selection: { R: 0.5, V: 0.5 }, scoreable: { R: 0.70, V: 0.55 } },
  'strong-shared-selection': { selection: { R: 1.0, V: 1.0 }, scoreable: { R: 0.65, V: 0.45 } },
  'differential-selection': { selection: { R: 0, V: 1.0 }, scoreable: { R: 0.70, V: 0.50 } },
};
/** Sensitivity scenarios: run at two enrolments. */
export const SENSITIVITY = {
  'near-ties': { mu: [0.25, 0, -0.1, -0.12] },
  'correlated-more-ties': { tasteCorr: 0.8, tieBase: 0.4, tieWidth: 0.5 },
  'bimodal-tastes': { tasteShape: 'bimodal', tasteSd: 1.0 },
  'heavy-tailed-tastes': { tasteShape: 'heavy' },
  'large-track-and-fit': { trackEffect: [[0.4, -0.3, 0.1, 0], [-0.4, 0.3, -0.1, 0]], fitSd: [0.3, 0.6], measuredShare: 0.4 },
  'large-side-bias': { sideMean: 0.4, sideSd: 0.4 },
  'fatigue-late-dropout': { fatigue: 0.4, dropoutShape: 'late' },
  'early-dropout': { dropoutShape: 'early' },
  'outcome-related-skips': { skip: 0.01, skipNearTie: 2, skipOutcome: 1.0, selection: { R: 0.5, V: 0.5 }, scoreable: { R: 0.70, V: 0.50 } },
  'enrolment-selection': { enrolSelection: 0.7 },
};
export function config(overrides = {}) { return { ...BASE, ...overrides }; }

// --- Listeners -----------------------------------------------------------------------------------------------------
function tasteDraw(cfg, random) {
  if (cfg.tasteShape === 'bimodal') return (random() < 0.5 ? -0.9 : 0.9) + Math.sqrt(1 - 0.81) * normal(random);
  if (cfg.tasteShape === 'heavy') { const c = normal(random) ** 2 + normal(random) ** 2 + normal(random) ** 2; return normal(random) / Math.sqrt(c / 3) / Math.sqrt(3); }
  return normal(random);
}
/** The V presentation order: 24 scored in random order, 4 of them repeated (no replacement), each later in the list. */
function orderV(random) {
  const scored = [];
  for (let p = 0; p < 6; p++) for (let t = 0; t < 2; t++) for (const aOnA of [true, false]) scored.push({ p, t, aOnA, repeat: false, key: scored.length });
  for (let i = scored.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [scored[i], scored[j]] = [scored[j], scored[i]]; }
  const keys = scored.map(s => s.key);
  for (let i = keys.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [keys[i], keys[j]] = [keys[j], keys[i]]; }
  const order = scored.slice();
  for (const key of keys.slice(0, REPEATS_V)) {
    const at = order.findIndex(s => !s.repeat && s.key === key), original = order[at];
    const pos = at + 1 + Math.floor(random() * (order.length - at));
    order.splice(pos, 0, { ...original, repeat: true });
  }
  return order;
}
/** One synthetic listener from the pilot population. */
export function listener(cfg, random) {
  const f = tasteDraw(cfg, random), e = Array.from({ length: K }, () => tasteDraw(cfg, random));
  e[3] = e[2] + cfg.nearDupNoise * normal(random) / cfg.tasteSd;
  const measured = random() < cfg.measuredShare, fitSd = cfg.fitSd[measured ? 0 : 1];
  const z = Math.sqrt(cfg.tasteCorr) * f * cfg.factor[0] + Math.sqrt(1 - cfg.tasteCorr) * e[0];
  const u = cfg.mu.map((m, i) => m + cfg.tasteSd * (Math.sqrt(cfg.tasteCorr) * f * cfg.factor[i] + Math.sqrt(1 - cfg.tasteCorr) * e[i]) + fitSd * normal(random));
  const mult = arm => Math.exp(cfg.selection[arm] * z - cfg.selection[arm] ** 2 / 2);
  return { u, z, side: cfg.sideMean + cfg.sideSd * normal(random), measured, m: { R: mult('R'), V: mult('V') }, order: orderV(random) };
}
const ENROL_CAP = 4;
/** Relative enrolment weight in [0, 1] (capped tilt); 1 for everyone when enrolSelection is 0. */
export function enrolWeight(cfg, person) {
  if (!cfg.enrolSelection) return 1;
  const e = cfg.enrolSelection;
  return Math.min(Math.exp(e * person.z - e * e / 2), Math.exp(e * ENROL_CAP)) / Math.exp(e * ENROL_CAP);
}
/** An enrolled listener: pilot listeners accepted in proportion to their enrolment weight. */
export function enrolledListener(cfg, random) {
  for (;;) { const p = listener(cfg, random); if (!cfg.enrolSelection || random() < enrolWeight(cfg, p)) return p; }
}

// --- One comparison ------------------------------------------------------------------------------------------------
const gain = (cfg, n) => Math.max(0, 1 - cfg.fatigue * n / 27);
function diff(cfg, person, arm, i, j, t) {
  let ui = person.u[i] + cfg.trackEffect[t][i], uj = person.u[j] + cfg.trackEffect[t][j];
  if (arm === 'R' && cfg.armShift) { if (cfg.armShift.curve === i) ui += cfg.armShift.logit; if (cfg.armShift.curve === j) uj += cfg.armShift.logit; }
  return ui - uj;
}
/** P(tie), P(first curve of the pair wins | not a tie) and the skip probability, for one presentation at position n. */
function trialModel(cfg, person, arm, p, t, aOnA, n) {
  const [i, j] = PAIRS[p], d = diff(cfg, person, arm, i, j, t) * gain(cfg, n);
  const tie = cfg.tieBase * Math.exp(-Math.abs(d) / cfg.tieWidth), win = logistic(d + (aOnA ? person.side : -person.side));
  let skip = cfg.skip * (1 + cfg.skipNearTie * tie / cfg.tieBase);
  if (cfg.skipOutcome && (i === 0 || j === 0)) skip *= Math.exp(-cfg.skipOutcome * (i === 0 ? d : -d));
  return { tie, win, skip: Math.min(0.5, skip), expected: tie * 0.5 + (1 - tie) * win };
}
/** Position weights for the stop hazard, mean 1 over the arm's positions. */
export function shape(cfg, arm) {
  const n = T[arm], raw = Array.from({ length: n }, (_, k) => cfg.dropoutShape === 'early' ? n - k : cfg.dropoutShape === 'late' ? k + 1 : 1);
  const mean = raw.reduce((s, v) => s + v, 0) / n;
  return raw.map(v => v / mean);
}

// --- Exact per-listener quantities: survival and truth ------------------------------------------------------------
/**
 * The listener's own scoreable-probability ingredients for an arm: the positions that must survive and the product of
 * (1 - skip) over scored trials. R: all ten positions; pairs are uniform, so the expected skip is averaged per position.
 * V: positions up to the last scored presentation in this listener's own order.
 */
export function survivalParts(cfg, person, arm) {
  if (arm === 'R') {
    let noSkip = 1;
    for (let n = 0; n < T.R; n++) {
      let s = 0;
      for (let p = 0; p < 6; p++) for (let t = 0; t < 2; t++) for (const aOnA of [true, false]) s += trialModel(cfg, person, 'R', p, t, aOnA, n).skip / 24;
      noSkip *= 1 - s;
    }
    return { last: T.R - 1, noSkip };
  }
  let noSkip = 1, last = 0;
  person.order.forEach((x, n) => { if (!x.repeat) { last = n; noSkip *= 1 - trialModel(cfg, person, 'V', x.p, x.t, x.aOnA, n).skip; } });
  return { last, noSkip };
}
export function pScoreable(parts, m, h, w) {
  let s = parts.noSkip;
  for (let n = 0; n <= parts.last; n++) s *= 1 - Math.min(1, h * m * w[n]);
  return s;
}
/** The listener's expected score vector under an arm's protocol (its estimand), from the model's exact probabilities. */
export function listenerTruth(cfg, person, arm) {
  const out = Array(K).fill(0);
  if (arm === 'R') {
    const positions = cfg.fatigue ? T.R : 1;
    for (let n = 0; n < positions; n++) for (let p = 0; p < 6; p++) for (let t = 0; t < 2; t++) for (const aOnA of [true, false]) {
      const [i, j] = PAIRS[p], e = trialModel(cfg, person, 'R', p, t, aOnA, n).expected, w = (K / 2) / 24 / positions;
      out[i] += w * e; out[j] += w * (1 - e);
    }
    return out;
  }
  person.order.forEach((x, n) => { if (x.repeat) return; const [i, j] = PAIRS[x.p], e = trialModel(cfg, person, 'V', x.p, x.t, x.aOnA, n).expected; out[i] += W_V * e; out[j] += W_V * (1 - e); });
  return out;
}

/**
 * Scenario preparation on a seeded population: hazards calibrated to the intended marginal scoreable rates, and the
 * truths: pilot population (R protocol), all enrolled (each arm's protocol), and scoreable blocks only (complete case).
 */
export function prepare(cfg, seed, n = 60000) {
  const random = rng(seed), rows = [];
  const w = { R: shape(cfg, 'R'), V: shape(cfg, 'V') };
  for (let l = 0; l < n; l++) {
    const p = listener(cfg, random);
    rows.push({ enrol: enrolWeight(cfg, p), m: p.m, parts: { R: survivalParts(cfg, p, 'R'), V: survivalParts(cfg, p, 'V') }, truth: { R: listenerTruth(cfg, p, 'R'), V: listenerTruth(cfg, p, 'V') } });
  }
  const enrolTotal = rows.reduce((s, r) => s + r.enrol, 0);
  const marginal = (arm, h) => rows.reduce((s, r) => s + r.enrol * pScoreable(r.parts[arm], r.m[arm], h, w[arm]), 0) / enrolTotal;
  const hazard = {}, notes = [];
  for (const arm of ['R', 'V']) {
    let lo = 0, hi = 1;
    if (marginal(arm, 0) < cfg.scoreable[arm]) { hazard[arm] = 0; notes.push(`${arm}: skips alone give ${marginal(arm, 0).toFixed(4)}, below the intended ${cfg.scoreable[arm]}`); continue; }
    for (let k = 0; k < 50; k++) { const mid = (lo + hi) / 2; if (marginal(arm, mid) > cfg.scoreable[arm]) lo = mid; else hi = mid; }
    hazard[arm] = (lo + hi) / 2;
  }
  const mean = (arm, weight) => { const out = Array(K).fill(0); let total = 0; for (const r of rows) { const wt = weight(r); total += wt; for (let i = 0; i < K; i++) out[i] += wt * r.truth[arm][i]; } return out.map(v => v / total); };
  const keep = arm => r => r.enrol * pScoreable(r.parts[arm], r.m[arm], hazard[arm], w[arm]);
  const truth = {
    pilotR: mean('R', () => 1), pilotV: mean('V', () => 1),
    enrolledR: mean('R', r => r.enrol), enrolledV: mean('V', r => r.enrol),
    scoreableR: mean('R', keep('R')), scoreableV: mean('V', keep('V')),
  };
  return {
    hazard, notes, calibratedScoreable: { R: marginal('R', hazard.R), V: marginal('V', hazard.V) }, truth,
    difference: { enrolled: truth.enrolledR.map((v, i) => v - truth.enrolledV[i]), scoreable: truth.scoreableR.map((v, i) => v - truth.scoreableV[i]) },
  };
}

/** Arm-R logit shift on curve 1 that gives a true all-enrolled difference R - V of `target` on curve 1 (either sign). */
export function shiftFor(target, base = {}, seed = seedFor('shift', target), n = 20000) {
  const random = rng(seed), people = Array.from({ length: n }, () => listener(config(base), random));
  const at = logit => { const cfg = config({ ...base, armShift: { curve: 0, logit } }); let d = 0; for (const p of people) d += (listenerTruth(cfg, p, 'R')[0] - listenerTruth(cfg, p, 'V')[0]) / n; return d; };
  let lo = -4, hi = 4;
  for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (at(mid) < target) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

// --- One simulated block -------------------------------------------------------------------------------------------
/**
 * One listener's block in an arm. Returns every assigned scored trial with its outcome (oriented to the pair's first
 * curve; null if never answered or skipped), whether it is scoreable, the repeat results and the stop position.
 */
export function block(cfg, person, arm, random, hazard) {
  const w = shape(cfg, arm), trials = [], repeats = [];
  const plan = arm === 'R'
    ? Array.from({ length: T.R }, () => ({ p: Math.floor(random() * 6), t: random() < 0.5 ? 0 : 1, aOnA: random() < 0.5, repeat: false }))
    : person.order;
  let stopped = -1, skipped = 0;
  const answers = new Map();
  plan.forEach((x, n) => {
    let s = null;
    if (stopped < 0 && random() < Math.min(1, hazard * person.m[arm] * w[n])) stopped = n;
    if (stopped < 0) {
      const model = trialModel(cfg, person, arm, x.p, x.t, x.aOnA, n);
      if (random() < model.skip) { if (!x.repeat) skipped++; }
      else s = random() < model.tie ? 0.5 : random() < model.win ? 1 : 0; // oriented to the pair's first curve; `win` already includes the side
    }
    if (x.repeat) repeats.push({ first: answers.get(x.key) ?? null, again: s });
    else { trials.push({ p: x.p, t: x.t, s }); if (arm === 'V') answers.set(x.key, s); }
  });
  const scoreable = trials.every(x => x.s !== null);
  return { trials, scoreable, finished: stopped < 0, skipped, stopped, repeats };
}
/** The registered score vector of a block from its scored trials (R: (K/2) s / 10; V: s / 12 per presentation). */
export function blockVector(arm, trials) {
  const v = Array(K).fill(0), wt = arm === 'R' ? W_R : W_V;
  for (const { p, s } of trials) { const [i, j] = PAIRS[p]; v[i] += wt * s; v[j] += wt * (1 - s); }
  return v;
}

// --- Statistics ----------------------------------------------------------------------------------------------------
function meanCov(rows) {
  const n = rows.length, m = Array(K).fill(0), c = Array.from({ length: K }, () => Array(K).fill(0));
  for (const r of rows) for (let i = 0; i < K; i++) m[i] += r[i] / n;
  for (const r of rows) for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) c[i][j] += (r[i] - m[i]) * (r[j] - m[j]) / (n - 1);
  return { m, c };
}
function cholesky(a) {
  const n = a.length, l = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = a[i][j]; for (let k = 0; k < j; k++) s -= l[i][k] * l[j][k];
    l[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / l[j][j];
  }
  return l;
}
const DRAWS = (() => { const r = rng(7), out = []; for (let d = 0; d < 4000; d++) out.push(Array.from({ length: K }, () => normal(r))); return out; })();
/** Critical value for simultaneous intervals: the (1 - alpha) quantile of max |Z_i| for Z ~ N(0, correlation). */
export function maxT(cov, alpha) {
  const se = cov.map((r, i) => Math.sqrt(r[i])), corr = cov.map((r, i) => r.map((v, j) => v / (se[i] * se[j] || 1) + (i === j ? 1e-9 : 0)));
  const l = cholesky(corr), max = DRAWS.map(g => Math.max(...l.map(row => Math.abs(row.reduce((s, v, k) => s + v * g[k], 0))))).sort((a, b) => a - b);
  return { se, c: max[Math.ceil((1 - alpha) * max.length) - 1] };
}
/** The registered Hoeffding radius for n complete reference blocks (K curves, simultaneous level 1 - alpha). */
export const hoeffding = (n, alpha = 0.05) => (K / 2) * Math.sqrt(Math.log(2 * K / alpha) / (2 * n));
/** 95% Wilson interval for x successes in n. */
export function wilson(x, n, z = 1.959963984540054) {
  if (!n) return [0, 1];
  const p = x / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

export const THETAS = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5];
/**
 * Missingness analyses over every randomized listener of both arms. Observed outcomes are kept; each missing scored
 * outcome (stopped, skipped or never reached) is bounded in [0, 1] with its registered weight.
 * - worst: per-curve bounds of each arm's all-randomized mean, and whether R - V is inside +-delta at both extremes.
 * - tipping: the largest theta for which equivalence still holds when every missing outcome is set to the arm's observed
 *   mean for that pair and track, shifted by theta against agreement (R towards one curve, V away from it), in both
 *   directions for every curve. -1 when equivalence fails even at theta = 0. Uses the complete-case critical value.
 * - availableCase: each arm's estimate from all observed answers, pooled by pair (consistent only if missing at random).
 */
export function missingness(blocks, delta, crit) {
  const out = { worst: {}, availableCase: {}, cellMean: {} };
  for (const arm of ['R', 'V']) {
    const wt = arm === 'R' ? W_R : W_V, lower = Array(K).fill(0), upper = Array(K).fill(0), n = blocks[arm].length;
    const sum = Array.from({ length: 6 }, () => [0, 0]), count = Array.from({ length: 6 }, () => [0, 0]);
    for (const b of blocks[arm]) for (const { p, t, s } of b.trials) {
      const [i, j] = PAIRS[p];
      if (s === null) { upper[i] += wt / n; upper[j] += wt / n; }
      else { lower[i] += wt * s / n; lower[j] += wt * (1 - s) / n; upper[i] += wt * s / n; upper[j] += wt * (1 - s) / n; sum[p][t] += s; count[p][t]++; }
    }
    out.worst[arm] = { lower, upper };
    out.cellMean[arm] = sum.map((r, p) => r.map((v, t) => (count[p][t] ? v / count[p][t] : 0.5)));
    const pairMean = sum.map((r, p) => (count[p][0] + count[p][1] ? (r[0] + r[1]) / (count[p][0] + count[p][1]) : null));
    out.availableCase[arm] = Array.from({ length: K }, (_, i) => { const own = PAIRS.map((pr, p) => (pr[0] === i ? pairMean[p] : pr[1] === i && pairMean[p] !== null ? 1 - pairMean[p] : null)).filter((v, p) => PAIRS[p].includes(i)); return own.includes(null) ? null : own.reduce((s, v) => s + v, 0) / 3; });
  }
  const worstLow = Array.from({ length: K }, (_, i) => out.worst.R.lower[i] - out.worst.V.upper[i]), worstHigh = Array.from({ length: K }, (_, i) => out.worst.R.upper[i] - out.worst.V.lower[i]);
  out.worstPass = worstLow.every((v, i) => v >= -delta && worstHigh[i] <= delta);
  out.worstWidth = worstHigh[0] - worstLow[0];
  // Tipping point: one curve and direction at a time, per-listener adjusted values, then the equivalence test on that curve.
  // Per listener and curve: the observed contribution and the count of missing outcomes in each (pair, track) cell.
  const tallies = {};
  for (const arm of ['R', 'V']) {
    const wt = arm === 'R' ? W_R : W_V;
    tallies[arm] = Array.from({ length: K }, () => ({ obs: new Float64Array(blocks[arm].length), miss: Array.from({ length: 12 }, () => new Uint8Array(blocks[arm].length)) }));
    blocks[arm].forEach((b, l) => { for (const { p, t, s } of b.trials) { const [i, j] = PAIRS[p]; if (s === null) { tallies[arm][i].miss[p * 2 + t][l]++; tallies[arm][j].miss[p * 2 + t][l]++; } else { tallies[arm][i].obs[l] += wt * s; tallies[arm][j].obs[l] += wt * (1 - s); } } });
  }
  const adjusted = (arm, curve, theta, towards) => {
    const wt = arm === 'R' ? W_R : W_V, tally = tallies[arm][curve], n = tally.obs.length, cellValue = new Float64Array(12);
    for (let p = 0; p < 6; p++) for (let t = 0; t < 2; t++) {
      const [i, j] = PAIRS[p]; if (i !== curve && j !== curve) continue;
      const x = clamp01(out.cellMean[arm][p][t] + (i === curve ? 1 : -1) * towards * theta);
      cellValue[p * 2 + t] = wt * (i === curve ? x : 1 - x);
    }
    let sum = 0, sq = 0;
    for (let l = 0; l < n; l++) { let v = tally.obs[l]; for (let c = 0; c < 12; c++) { const k = tally.miss[c][l]; if (k) v += k * cellValue[c]; } sum += v; sq += v * v; }
    const m = sum / n;
    return { m, v: (sq - n * m * m) / (n - 1) / n };
  };
  const passes = theta => {
    for (let c = 0; c < K; c++) for (const dir of [1, -1]) {
      const r = adjusted('R', c, theta, dir), v = adjusted('V', c, theta, -dir), d = r.m - v.m, se = Math.sqrt(r.v + v.v);
      if (Math.abs(d) + crit * se > delta) return false;
    }
    return true;
  };
  out.tipping = -1;
  for (const theta of THETAS) { if (passes(theta)) out.tipping = theta; else break; }
  return out;
}

/** One simulated study with `enrolled` listeners per arm (1:1, fixed enrolment). */
export function study(cfg, enrolled, random, hazard, deltas = [0.075, 0.1]) {
  const blocks = { R: [], V: [] }, agree = [];
  for (const arm of ['R', 'V']) for (let l = 0; l < enrolled; l++) {
    const b = block(cfg, enrolledListener(cfg, random), arm, random, hazard[arm]);
    blocks[arm].push(b);
    if (arm === 'V') for (const r of b.repeats) if (r.first !== null && r.again !== null) agree.push(r.first === r.again ? 1 : 0);
  }
  const R = blocks.R.filter(b => b.scoreable).map(b => blockVector('R', b.trials)), V = blocks.V.filter(b => b.scoreable).map(b => blockVector('V', b.trials));
  const tally = arm => ({ scoreable: blocks[arm].filter(b => b.scoreable).length, finishedWithSkip: blocks[arm].filter(b => b.finished && !b.scoreable).length, stoppedAtZero: blocks[arm].filter(b => b.stopped === 0).length });
  const out = { counts: { R: tally('R'), V: tally('V') }, repeatOnlyLoss: blocks.V.filter(b => b.scoreable && b.repeats.some(r => r.again === null)).length, repeatAgreement: agree.length ? agree.reduce((s, v) => s + v, 0) / agree.length : null, repeatsAnswered: agree.length };
  if (R.length < 3 || V.length < 3) return { ...out, equivalent: Object.fromEntries(deltas.map(d => [d, false])), diff: null, meanR: null };
  const a = meanCov(R), b = meanCov(V), d = a.m.map((v, i) => v - b.m[i]);
  const cov = a.c.map((row, i) => row.map((v, j) => v / R.length + b.c[i][j] / V.length));
  const { se, c } = maxT(cov, 0.10);
  const equivalent = Object.fromEntries(deltas.map(x => [x, d.every((v, i) => Math.abs(v) + c * se[i] <= x)]));
  const m95 = maxT(a.c.map(r => r.map(v => v / R.length)), 0.05);
  return { ...out, diff: d, equivalent, meanR: a.m, maxT95: m95, hoeffding: hoeffding(R.length), crit: c, blocks };
}

// --- Cells and replication -----------------------------------------------------------------------------------------
/**
 * One cell: a scenario at one enrolment. Batches of `batch` studies, each with its own derived seed, until the 95%
 * Wilson interval of the target quantity excludes the criterion or `maxReps` is reached.
 * kind 'power': criterion 0.90 on P(H1 passes at delta). kind 'size': criterion 0.05 on P(equivalence declared).
 */
export function runCell({ key, overrides, enrolled, prep, seed, kind = 'power', delta = 0.1, deltas = [0.075, 0.1], batch = 400, maxReps = 3200, minReps = batch, missing = true, thetaRequired = [0, 0.05, 0.1] }) {
  const cfg = config(overrides), target = kind === 'power' ? 0.9 : 0.05;
  const acc = { reps: 0, pass: Object.fromEntries(deltas.map(d => [d, 0])), completers: { R: [], V: [] }, finishedWithSkip: { R: 0, V: 0 }, stoppedAtZero: { R: 0, V: 0 }, repeatOnlyLoss: 0, agreement: [], cover: { hoeffding: { scoreable: 0, enrolled: 0, pilot: 0 }, maxT95: { scoreable: 0, enrolled: 0, pilot: 0 } }, diff0: [], worstPass: 0, worstWidth: [], tipping: Object.fromEntries(THETAS.concat([-1]).map(t => [t, 0])), joint: Object.fromEntries(thetaRequired.map(t => [t, 0])), acMinusCc: [], ac0: [] };
  const truthR = { scoreable: prep.truth.scoreableR, enrolled: prep.truth.enrolledR, pilot: prep.truth.pilotR };
  for (let b = 0; acc.reps < maxReps; b++) {
    const random = rng(seedFor(seed, key, enrolled, b));
    for (let r = 0; r < batch; r++) {
      const s = study(cfg, enrolled, random, prep.hazard, deltas);
      acc.reps++;
      for (const d of deltas) acc.pass[d] += s.equivalent[d] ? 1 : 0;
      for (const arm of ['R', 'V']) { acc.completers[arm].push(s.counts[arm].scoreable); acc.finishedWithSkip[arm] += s.counts[arm].finishedWithSkip; acc.stoppedAtZero[arm] += s.counts[arm].stoppedAtZero; }
      acc.repeatOnlyLoss += s.repeatOnlyLoss; if (s.repeatAgreement !== null) acc.agreement.push(s.repeatAgreement);
      if (s.meanR) {
        acc.diff0.push(s.diff[0]);
        for (const [name, t] of Object.entries(truthR)) {
          acc.cover.hoeffding[name] += s.meanR.every((m, i) => Math.abs(m - t[i]) <= s.hoeffding) ? 1 : 0;
          acc.cover.maxT95[name] += s.meanR.every((m, i) => Math.abs(m - t[i]) <= s.maxT95.c * s.maxT95.se[i]) ? 1 : 0;
        }
      }
      if (missing && s.meanR) {
        const m = missingness(s.blocks, delta, s.crit);
        acc.worstPass += m.worstPass ? 1 : 0; acc.worstWidth.push(m.worstWidth); acc.tipping[m.tipping]++;
        for (const t of thetaRequired) acc.joint[t] += s.equivalent[delta] && m.tipping >= t ? 1 : 0;
        if (m.availableCase.R[0] !== null && m.availableCase.V[0] !== null) { const ac = m.availableCase.R[0] - m.availableCase.V[0]; acc.ac0.push(ac); acc.acMinusCc.push(ac - s.diff[0]); }
      } else if (missing) acc.tipping[-1]++;
    }
    const [lo, hi] = wilson(acc.pass[delta], acc.reps);
    if (acc.reps >= minReps && (lo > target || hi < target)) break;
  }
  return summarize(acc, { key, enrolled, kind, delta, target, prep });
}
const mean = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
const sd = a => { const m = mean(a); return a.length > 1 ? Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)) : null; };
const quantile = (a, q) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
function summarize(acc, { key, enrolled, kind, delta, target, prep }) {
  const reps = acc.reps, rate = x => ({ estimate: x / reps, wilson95: wilson(x, reps) });
  const main = rate(acc.pass[delta]), [lo, hi] = main.wilson95;
  const verdict = lo > target ? 'above' : hi < target ? 'below' : 'undetermined';
  return {
    scenario: key, enrolledPerArm: enrolled, kind, reps,
    h1: Object.fromEntries(Object.entries(acc.pass).map(([d, x]) => [d, rate(x)])),
    criterion: { quantity: kind === 'power' ? `P(H1 passes at delta=${delta})` : `P(equivalence declared at delta=${delta})`, target, verdict },
    completion: {
      intended: prep.intended, calibratedPopulation: prep.calibratedScoreable,
      achieved: { R: mean(acc.completers.R) / enrolled, V: mean(acc.completers.V) / enrolled },
      meanScoreable: { R: mean(acc.completers.R), V: mean(acc.completers.V) }, p05Scoreable: { R: quantile(acc.completers.R, 0.05), V: quantile(acc.completers.V, 0.05) },
      finishedWithSkipRate: { R: acc.finishedWithSkip.R / (reps * enrolled), V: acc.finishedWithSkip.V / (reps * enrolled) },
      zeroAnswersRate: { R: acc.stoppedAtZero.R / (reps * enrolled), V: acc.stoppedAtZero.V / (reps * enrolled) },
      vScoreableMissingARepeatRate: acc.repeatOnlyLoss / (reps * enrolled),
    },
    repeatAgreement: mean(acc.agreement),
    difference: { trueScoreable: prep.difference.scoreable[0], trueEnrolled: prep.difference.enrolled[0], meanEstimate: mean(acc.diff0), sdEstimate: sd(acc.diff0) },
    coverageR: { registeredHoeffding: Object.fromEntries(Object.entries(acc.cover.hoeffding).map(([k, v]) => [k, v / reps])), exploratoryMaxT95: Object.fromEntries(Object.entries(acc.cover.maxT95).map(([k, v]) => [k, v / reps])) },
    missingness: acc.worstWidth.length ? {
      worstCasePass: acc.worstPass / reps, worstCaseWidthCurve1: { mean: mean(acc.worstWidth), p05: quantile(acc.worstWidth, 0.05) },
      tippingAtLeast: Object.fromEntries(THETAS.map(t => [t, Object.entries(acc.tipping).filter(([k]) => Number(k) >= t).reduce((s, [, v]) => s + v, 0) / reps])),
      jointPass: Object.fromEntries(Object.entries(acc.joint).map(([t, x]) => [t, rate(x)])),
      availableMinusComplete: { mean: mean(acc.acMinusCc), sd: sd(acc.acMinusCc) }, availableCaseMean: mean(acc.ac0),
    } : null,
  };
}

// --- Plan of the full run ------------------------------------------------------------------------------------------
export const PLAN = { enrolments: [400, 550, 700, 850, 1000], sensitivityEnrolments: [550, 850], differenceEnrolments: [550, 700, 850], differences: [-0.05, -0.03, 0.03, 0.05], boundaries: [-0.15, -0.12, -0.1, 0.1, 0.12, 0.15], boundary075: [-0.075, 0.075] };
function tasks(quick) {
  const plan = quick ? { ...PLAN, enrolments: [550], sensitivityEnrolments: [550], differenceEnrolments: [550], differences: [0.05], boundaries: [0.1], boundary075: [] } : PLAN;
  const scen = [], cells = [];
  for (const [k, o] of Object.entries(PRIMARY)) { scen.push({ key: k, overrides: o }); for (const n of plan.enrolments) cells.push({ key: k, enrolled: n }); }
  for (const [k, o] of Object.entries(quick ? { 'outcome-related-skips': SENSITIVITY['outcome-related-skips'] } : SENSITIVITY)) { scen.push({ key: k, overrides: o }); for (const n of plan.sensitivityEnrolments) cells.push({ key: k, enrolled: n }); }
  for (const d of plan.differences) { const k = `difference ${d > 0 ? '+' : ''}${d}`; scen.push({ key: k, target: d }); for (const n of plan.differenceEnrolments) cells.push({ key: k, enrolled: n }); }
  for (const d of plan.boundaries) { const k = `boundary ${d > 0 ? '+' : ''}${d}`; scen.push({ key: k, target: d }); for (const n of plan.differenceEnrolments) cells.push({ key: k, enrolled: n, kind: 'size', delta: 0.1, missing: false }); }
  for (const d of plan.boundary075) { const k = `boundary ${d > 0 ? '+' : ''}${d}`; scen.push({ key: k, target: d }); for (const n of plan.differenceEnrolments) cells.push({ key: k, enrolled: n, kind: 'size', delta: 0.075, deltas: [0.075], missing: false }); }
  if (quick) for (const c of cells) { c.batch = 40; c.maxReps = 40; }
  return { scen, cells };
}

// --- Worker pool ---------------------------------------------------------------------------------------------------
function pool(jobs, workers) {
  const self = fileURLToPath(import.meta.url), results = new Array(jobs.length);
  let next = 0, active = 0;
  return new Promise((done, fail) => {
    const launch = () => {
      if (next >= jobs.length) { if (!active) done(results); return; }
      const index = next++, child = fork(self, ['--job'], { serialization: 'advanced' });
      active++;
      child.on('message', m => { results[index] = m; child.kill(); active--; process.stderr.write(`done ${index + 1}/${jobs.length} ${jobs[index].label}\n`); launch(); });
      child.on('error', fail);
      child.on('exit', code => { if (results[index] === undefined && code) fail(new Error(`job ${jobs[index].label} exited ${code}`)); });
      child.send(jobs[index]);
    };
    for (let w = 0; w < Math.min(workers, jobs.length); w++) launch();
  });
}
function job(spec) {
  if (spec.type === 'prepare') {
    const overrides = spec.target === undefined ? spec.overrides : { armShift: { curve: 0, logit: shiftFor(spec.target) } };
    const prep = prepare(config(overrides), seedFor(spec.seed, 'prepare', spec.key));
    return { key: spec.key, overrides, prep: { ...prep, intended: config(overrides).scoreable } };
  }
  return runCell(spec);
}
if (process.argv.includes('--job')) process.on('message', spec => process.send(job(spec)));

const round = (v, d = 4) => (typeof v === 'number' ? Math.round(v * 10 ** d) / 10 ** d : v);
const roundAll = v => (Array.isArray(v) ? v.map(roundAll) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, roundAll(x)])) : round(v));

export async function main({ seed, confirmSeed, workers, quick }) {
  const { scen, cells } = tasks(quick);
  const prepared = await pool(scen.map(s => ({ ...s, type: 'prepare', seed, label: `prepare ${s.key}` })), workers);
  const byKey = Object.fromEntries(prepared.map(p => [p.key, p]));
  const cellJobs = cells.map(c => ({ ...c, overrides: byKey[c.key].overrides, prep: byKey[c.key].prep, seed, label: `${c.key} @ ${c.enrolled}` }));
  const results = await pool(cellJobs, workers);
  // Confirmation: an independent seed for every cell whose verdict decides a recommendation (primary scenarios at 550
  // and above, and every boundary cell), with a fixed number of studies and no missingness analyses.
  const confirmJobs = cellJobs.filter(c => (PRIMARY[c.key] && c.enrolled >= 550) || c.kind === 'size').map(c => ({ ...c, seed: confirmSeed, batch: quick ? 40 : 1600, maxReps: quick ? 40 : 1600, missing: false, label: `confirm ${c.label}` }));
  const confirmations = await pool(confirmJobs, workers);
  return {
    generated: 'scripts/research/simulate_validation_power.mjs', revision: 3, seed, confirmSeed, quick: !!quick,
    seeding: 'Every stream is rng(seedFor(seed, purpose or scenario, enrolment, batch)); seedFor is FNV-1a over the JSON of its parts with a SplitMix32 finaliser.',
    replication: 'Batches of 400 studies per cell, repeated until the 95% Wilson interval of the criterion quantity excludes the target or 3200 studies; confirmation cells use 1600 studies on the independent seed.',
    model: BASE, primary: PRIMARY, sensitivity: SENSITIVITY, plan: quick ? 'quick' : PLAN, thetas: THETAS,
    scenarios: prepared.map(p => roundAll({ key: p.key, overrides: p.overrides, hazard: p.prep.hazard, intendedScoreable: p.prep.intended, calibratedScoreable: p.prep.calibratedScoreable, notes: p.prep.notes, truth: p.prep.truth, trueDifferenceCurve1: { scoreable: p.prep.difference.scoreable[0], enrolled: p.prep.difference.enrolled[0] } })),
    results: results.map(roundAll),
    confirmation: confirmations.map(c => roundAll({ scenario: c.scenario, enrolledPerArm: c.enrolledPerArm, kind: c.kind, reps: c.reps, h1: c.h1, verdict: c.criterion.verdict })),
  };
}

if (!process.argv.includes('--job') && process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const arg = n => { const i = process.argv.indexOf(n); return i < 0 ? undefined : process.argv[i + 1]; };
  const out = await main({ seed: Number(arg('--seed') ?? 20261211), confirmSeed: Number(arg('--confirm-seed') ?? 4041), workers: Number(arg('--workers') ?? Math.max(1, Math.min(6, availableParallelism() - 2))), quick: process.argv.includes('--quick') });
  const text = JSON.stringify(out, null, 1);
  if (arg('--out')) writeFileSync(arg('--out'), text + '\n'); else console.log(text);
}
