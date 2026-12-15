// The offline validation-study simulation (scripts/research/simulate_validation_power.mjs), revision 3 after Codex's
// R2 review: one survival model with analytic cross-checks, calibrated marginal completion, arm R scored exactly as the
// registered pilot estimator, both arms aimed at the same estimand, random repeats without replacement, hashed seeds,
// missingness bounds checked by hand, size at the boundary in both directions, saved results reproducible from their
// seeds, and the study draft's tables equal to the ones generated from the saved results. Synthetic listeners only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as sim from '../../research/simulate_validation_power.mjs';
import { MARK, RESULTS, tables } from '../../research/simulation_tables.mjs';

const estimator = (() => { const exports = {}; vm.runInNewContext(ts.transpileModule(readFileSync('site/lib/community-estimator.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, require: n => { throw Error(n); } }); return exports; })();
const close = (a, b, tol, label) => assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} vs ${b} (tolerance ${tol})`);

// Seeds: hashed from every part, never from a name's length (R2 used seed + n*7919 + name.length*104729).
{
  assert.notEqual(sim.seedFor(1, 'difference3', 550, 0), sim.seedFor(1, 'difference5', 550, 0), 'Equal-length names get different streams');
  assert.notEqual(sim.seedFor(1, 'a', 550, 0), sim.seedFor(1, 'a', 550, 1), 'Each batch has its own stream');
  assert.equal(sim.seedFor(1, 'a', 550, 0), sim.seedFor(1, 'a', 550, 0));
  const cfg = sim.config(), hazard = { R: 0.02, V: 0.015 };
  const a = sim.study(cfg, 120, sim.rng(5), hazard), b = sim.study(cfg, 120, sim.rng(5), hazard), c = sim.study(cfg, 120, sim.rng(6), hazard);
  assert.deepEqual(a.diff, b.diff, 'Seeded runs are identical'); assert.notDeepEqual(a.diff, c.diff);
}
console.log('PASS seeds are hashed from scenario, enrolment and batch; equal-length names no longer share a stream; seeded studies repeat exactly.');

// One survival model, checked against closed forms (R2 used 1 - q - s in the truth and (1-q)(1-s) in sampling).
{
  const cfg = sim.config({ skip: 0.03 }), random = sim.rng(41), h = 0.05;
  const person = sim.listener(cfg, random), wR = sim.shape(cfg, 'R'), wV = sim.shape(cfg, 'V');
  close(sim.pScoreable(sim.survivalParts(cfg, person, 'R'), 1, h, wR), ((1 - h) * (1 - 0.03)) ** 10, 1e-12, 'R: ((1-q)(1-s))^10');
  assert.ok(Math.abs(((1 - h) * (1 - 0.03)) ** 10 - (1 - h - 0.03) ** 10) > 1e-3, 'The R2 form differs, so this check can tell them apart');
  const partsV = sim.survivalParts(cfg, person, 'V');
  close(sim.pScoreable(partsV, 1, h, wV), (1 - h) ** (partsV.last + 1) * (1 - 0.03) ** 24, 1e-12, 'V: survive to the last scored presentation, no skip on 24');
  assert.ok(partsV.last >= 23 && partsV.last <= 27);
  // The sampler agrees with the formula on a fixed listener.
  let kept = 0; const n = 40000, r2 = sim.rng(42);
  for (let k = 0; k < n; k++) kept += sim.block(cfg, person, 'R', r2, h).scoreable ? 1 : 0;
  close(kept / n, ((1 - h) * (1 - 0.03)) ** 10, 4 * Math.sqrt(0.25 / n), 'Sampled R scoreable rate');
  const early = sim.shape(sim.config({ dropoutShape: 'early' }), 'V'), late = sim.shape(sim.config({ dropoutShape: 'late' }), 'V');
  close(early.reduce((s, v) => s + v, 0) / early.length, 1, 1e-12, 'early shape has mean 1'); assert.ok(early[0] > early[27] && late[0] < late[27]);
}
console.log('PASS one survival model: P(scoreable) equals ((1-q)(1-s))^10 for R and (1-q)^(last+1)(1-s)^24 for V, the sampler agrees within Monte Carlo error, and the R2 form is distinguishable.');

// Calibration: marginal scoreable rates after selection equal the intended ones, and sampled studies achieve them.
{
  const cfg = sim.config(sim.PRIMARY['strong-shared-selection']), prep = sim.prepare(cfg, 7, 20000);
  close(prep.calibratedScoreable.R, 0.65, 1e-6, 'calibrated R'); close(prep.calibratedScoreable.V, 0.45, 1e-6, 'calibrated V');
  let R = 0, V = 0; const random = sim.rng(8), reps = 6, n = 800;
  for (let k = 0; k < reps; k++) { const s = sim.study(cfg, n, random, prep.hazard); R += s.counts.R.scoreable; V += s.counts.V.scoreable; }
  close(R / reps / n, 0.65, 4 * Math.sqrt(0.65 * 0.35 / (reps * n)) + 0.01, 'achieved R'); close(V / reps / n, 0.45, 4 * Math.sqrt(0.45 * 0.55 / (reps * n)) + 0.01, 'achieved V');
  // R2's strong scenario: nominal 35% / 55% non-completion achieved about 30% / 46%; R3 states marginal rates instead.
  assert.ok(prep.difference.scoreable[0] > 0.01, 'Shared selection leaves a complete-case difference (selection is not neutral)');
}
console.log('PASS calibration: the strong shared-selection scenario reaches 65% and 45% scoreable after selection, in the population and in sampled studies.');

// Arm R uses the registered estimator: recompute with communityEstimate on the same trials.
{
  const cfg = sim.config({ skip: 0 }), random = sim.rng(11), ids = ['c0', 'c1', 'c2', 'c3'], blocks = [], mine = [];
  for (let l = 0; blocks.length < 40; l++) {
    const b = sim.block(cfg, sim.listener(cfg, random), 'R', random, 0);
    const trials = b.trials.map(({ p, s }, n) => ({ id: `${l}-${n}`, pairIndex: p, probability: 1 / 6, a: ids[sim.PAIRS[p][0]], b: ids[sim.PAIRS[p][1]], result: s === 1 ? 'a' : s === 0 ? 'b' : 'tie' }));
    blocks.push({ id: 'b' + l, subject: 's' + l, createdAt: 0, trials }); mine.push(sim.blockVector('R', b.trials));
  }
  const registered = estimator.communityEstimate(ids, blocks).rows.map(r => r.score);
  [0, 1, 2, 3].forEach(i => close(mine.reduce((s, v) => s + v[i], 0) / mine.length, registered[i], 1e-12, `curve ${i}`));
}
console.log('PASS arm R is scored exactly as the registered pilot estimator (40 synthetic blocks recomputed with communityEstimate).');

// Same estimand, and the true difference is zero without a protocol shift.
{
  const cfg = sim.config({ skip: 0 }), prep = sim.prepare(cfg, 3, 20000), random = sim.rng(21);
  const sumR = [0, 0, 0, 0], sumV = [0, 0, 0, 0], n = 20000;
  for (let l = 0; l < n; l++) { sim.blockVector('R', sim.block(cfg, sim.listener(cfg, random), 'R', random, 0).trials).forEach((v, i) => sumR[i] += v / n); sim.blockVector('V', sim.block(cfg, sim.listener(cfg, random), 'V', random, 0).trials).forEach((v, i) => sumV[i] += v / n); }
  prep.truth.enrolledR.forEach((t, i) => { close(sumR[i], t, 0.01, `R curve ${i}`); close(sumV[i], prep.truth.enrolledV[i], 0.006, `V curve ${i}`); close(t, prep.truth.enrolledV[i], 1e-9, `truth ${i}`); });
  close(prep.truth.enrolledR.reduce((s, v) => s + v, 0), 2, 1e-9, 'scores sum to K/2');
}
console.log('PASS both arms estimate the same quantity: 20,000 synthetic listeners per arm match the exact truth, which is identical across arms with no protocol difference.');

// Repeats: four of the 24 presentations per listener, without replacement, each after its original, never scored.
{
  const cfg = sim.config(), random = sim.rng(51), chosen = new Map(), cells = new Set();
  for (let l = 0; l < 6000; l++) {
    const order = sim.listener(cfg, random).order, repeats = order.filter(x => x.repeat);
    assert.equal(order.length, 28); assert.equal(repeats.length, 4); assert.equal(new Set(repeats.map(x => x.key)).size, 4, 'without replacement');
    for (const r of repeats) { assert.ok(order.findIndex(x => !x.repeat && x.key === r.key) < order.indexOf(r), 'a repeat follows its original'); chosen.set(r.key, (chosen.get(r.key) ?? 0) + 1); cells.add(`${r.p}:${r.t}:${r.aOnA}`); }
  }
  assert.equal(chosen.size, 24, 'every presentation can be repeated'); assert.equal(cells.size, 24, 'both tracks and both sides, every pair (R2: always track 0, curve on A, first four pairs)');
  for (const [, c] of chosen) close(c / 6000, 4 / 24, 0.025, 'each presentation repeated with probability 1/6');
  const b = sim.block(cfg, sim.listener(cfg, sim.rng(52)), 'V', sim.rng(53), 0);
  assert.equal(b.trials.length, 24, 'only the 24 scored presentations enter the score'); assert.equal(b.repeats.length, 4);
}
console.log('PASS repeats: four of the 24 presentations per listener, without replacement, after their originals, covering every pair, track and side, never scored.');

// Missingness bounds by hand: observed answers kept, only missing outcomes bounded with the registered weights.
{
  const t = (p, s) => ({ p, t: 0, s }), R = [
    { trials: Array.from({ length: 10 }, () => t(0, 1)), scoreable: true },              // complete: curve 1 beats curve 2 ten times
    { trials: [t(0, 0), t(1, 1), ...Array.from({ length: 8 }, () => t(0, null))], scoreable: false }, // stopped after two answers
    { trials: Array.from({ length: 10 }, () => t(3, null)), scoreable: false },           // zero answers (2 vs 3, never reached)
  ], V = [{ trials: Array.from({ length: 24 }, (_, k) => t(Math.floor(k / 4), 0.5)), scoreable: true }];
  const m = sim.missingness({ R, V }, 0.1, 2);
  // Curve 1 in R: listener 1 contributes 10 * 0.2 = 2; listener 2: 0 + 0.2 observed, 8 * 0.2 missing; listener 3: none.
  close(m.worst.R.lower[0], (2 + 0.2) / 3, 1e-12, 'R curve 1 lower'); close(m.worst.R.upper[0], (2 + 0.2 + 1.6) / 3, 1e-12, 'R curve 1 upper');
  // Curve 2 in R: listener 1: 0; listener 2: 0.2 (it won the first trial) plus eight missing; listener 3: ten missing (pair 2 vs 3).
  close(m.worst.R.lower[1], 0.2 / 3, 1e-12, 'R curve 2 lower'); close(m.worst.R.upper[1], (0.2 + 1.6 + 2) / 3, 1e-12, 'R curve 2 upper');
  close(m.worst.V.lower[0], 0.5, 1e-12); close(m.worst.V.upper[0], 0.5, 1e-12, 'Nothing missing in V: bounds collapse to the estimate');
  assert.equal(m.worstPass, false);
  // With nothing missing anywhere, the tipping analysis is the complete-case test, whatever theta.
  const none = sim.missingness({ R: [R[0], R[0]], V: [V[0], V[0]] }, 0.1, 2);
  assert.equal(none.tipping, none.worstPass ? 0.5 : -1);
}
console.log('PASS missingness bounds match a hand calculation: observed answers kept, missing outcomes bounded with R weight 0.2 and V weight 1/12, zero-answer listeners included.');

// Analytic anchors used in the study draft.
close(sim.hoeffding(550), 0.1358, 5e-4, 'Hoeffding radius at 550 complete reference blocks (Codex: about 0.136)');
{ const [lo, hi] = sim.wilson(358, 400); close(lo, 0.861, 1e-3, 'Wilson lower for 358/400'); close(hi, 0.921, 1e-3, 'Wilson upper'); }
console.log('PASS analytic anchors: Hoeffding radius 0.136 at n = 550; Wilson interval 86.1–92.1% for 358/400.');

// Size at the boundary, both directions, and a true difference inside the margin.
{
  for (const target of [0.1, -0.1]) {
    const shift = sim.shiftFor(target, {}, 9, 6000), cfg = sim.config({ armShift: { curve: 0, logit: shift } }), prep = sim.prepare(cfg, 10, 8000);
    close(prep.difference.enrolled[0], target, 0.004, `boundary ${target}`);
    const random = sim.rng(31); let declared = 0; const reps = 60;
    for (let r = 0; r < reps; r++) declared += sim.study(cfg, 700, random, prep.hazard, [0.1]).equivalent[0.1] ? 1 : 0;
    assert.ok(declared / reps <= 0.12, `False equivalence at ${target}: ${declared}/${reps}`);
  }
}
console.log('PASS at a true difference of +0.10 and −0.10 on one curve, equivalence was declared in at most 12% of 60 simulated studies each (the full run reports the rate with its interval).');

// The saved results reproduce from their seeds, and the study draft's tables are generated from them.
{
  const json = JSON.parse(readFileSync(RESULTS, 'utf8'));
  assert.equal(json.revision, 3);
  // The smallest primary cell that settled in one batch of 400 studies, rerun from its recorded seed.
  const saved = json.results.filter(r => json.primary[r.scenario] && r.reps === 400).sort((x, y) => x.enrolledPerArm - y.enrolledPerArm)[0];
  const scenario = json.scenarios.find(s => s.key === saved.scenario);
  const prep = sim.prepare(sim.config(scenario.overrides), sim.seedFor(json.seed, 'prepare', saved.scenario));
  close(prep.hazard.R, scenario.hazard.R, 1e-4, 'saved hazard');
  const rerun = sim.runCell({ key: saved.scenario, overrides: scenario.overrides, enrolled: saved.enrolledPerArm, prep: { ...prep, intended: scenario.intendedScoreable }, seed: json.seed, maxReps: saved.reps, batch: 400 });
  assert.equal(rerun.reps, saved.reps);
  close(rerun.h1['0.1'].estimate, saved.h1['0.1'].estimate, 1e-9, 'H1 at delta 0.10 reproduces exactly'); close(rerun.h1['0.075'].estimate, saved.h1['0.075'].estimate, 1e-9, 'H1 at delta 0.075');
  const draft = readFileSync('docs/research/COMMUNITY_VALIDATION_STUDY_DRAFT_2026-12-11.md', 'utf8');
  const block = draft.slice(draft.indexOf(MARK.start) + MARK.start.length, draft.indexOf(MARK.end)).trim();
  assert.ok(draft.includes(MARK.start) && draft.includes(MARK.end), 'The draft marks its generated tables');
  assert.equal(block, tables(json).trim(), 'The draft tables equal the tables generated from the saved results');
}
console.log('PASS the saved results reproduce from their recorded seed (a primary cell, every one of its 400 studies), and the study draft tables are byte-identical to the tables generated from the saved JSON.');
