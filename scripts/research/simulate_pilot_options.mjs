/**
 * Supplementary seeded run for the staged options in the validation study draft (section 11): what a smaller pilot
 * (option B, or stage 1 of option C) can and cannot estimate. It reuses the revision 3 model in
 * scripts/research/simulate_validation_power.mjs and reports, per enrolment per arm, H1 power at delta 0.10 (for
 * contrast only: a pilot makes no agreement claim), and the precision of the quantities a pilot is meant to estimate:
 * the scoreable rate of each arm, repeat agreement, and arm V's curve-1 score.
 *
 * Usage: node scripts/research/simulate_pilot_options.mjs [--seed 20261211] [--reps 400] [--out FILE]
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as sim from './simulate_validation_power.mjs';

export function pilotRun({ seed = 20261211, reps = 400, enrolments = [150, 200, 300], scenarios = ['reference', 'strong-shared-selection'] } = {}) {
  const out = [];
  for (const key of scenarios) {
    const cfg = sim.config(sim.PRIMARY[key]), prep = sim.prepare(cfg, sim.seedFor(seed, 'pilot-prepare', key));
    for (const n of enrolments) {
      const random = sim.rng(sim.seedFor(seed, 'pilot', key, n));
      let pass = 0; const rateR = [], rateV = [], agree = [], v1 = [];
      for (let r = 0; r < reps; r++) {
        const s = sim.study(cfg, n, random, prep.hazard, [0.1]);
        pass += s.equivalent[0.1] ? 1 : 0; rateR.push(s.counts.R.scoreable / n); rateV.push(s.counts.V.scoreable / n);
        if (s.repeatAgreement !== null) agree.push(s.repeatAgreement);
        if (s.meanR) v1.push(s.meanR[0] - s.diff[0]);
      }
      const sd = a => { const m = a.reduce((s, v) => s + v, 0) / a.length; return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); };
      const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
      out.push({ scenario: key, enrolledPerArm: n, reps, h1Delta010: { estimate: pass / reps, wilson95: sim.wilson(pass, reps) },
        sdScoreableRate: { R: sd(rateR), V: sd(rateV) }, meanScoreableRate: { R: mean(rateR), V: mean(rateV) },
        repeatAgreement: { mean: mean(agree), sd: sd(agree) }, curve1V: { mean: mean(v1), sd: sd(v1) }, hoeffdingRadiusAtMeanR: sim.hoeffding(mean(rateR) * n) });
    }
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const arg = n => { const i = process.argv.indexOf(n); return i < 0 ? undefined : process.argv[i + 1]; };
  const seed = Number(arg('--seed') ?? 20261211), reps = Number(arg('--reps') ?? 400);
  const text = JSON.stringify({ generated: 'scripts/research/simulate_pilot_options.mjs', seed, reps, results: pilotRun({ seed, reps }) }, null, 1);
  if (arg('--out')) writeFileSync(arg('--out'), text + '\n'); else console.log(text);
}
