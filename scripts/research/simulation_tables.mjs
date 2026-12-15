/**
 * Markdown tables for the validation study draft, generated from the saved simulation results
 * (docs/research/COMMUNITY_VALIDATION_POWER_SIMULATION_2026-12-11.json). The draft keeps them between
 * `<!-- simulation-tables:start -->` and `<!-- simulation-tables:end -->`, and
 * scripts/checks/research/check_validation_power_simulation.mjs checks that the two agree byte for byte.
 *
 * Usage: node scripts/research/simulation_tables.mjs [results.json]   (prints the block)
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const RESULTS = 'docs/research/COMMUNITY_VALIDATION_POWER_SIMULATION_2026-12-11.json';
const pct = v => (v === null || v === undefined ? '–' : `${(100 * v).toFixed(1)}%`);
const ci = r => `${pct(r.estimate)} (${pct(r.wilson95[0])}–${pct(r.wilson95[1])})`;
const num = (v, d = 3) => (v === null || v === undefined ? '–' : v.toFixed(d));
const verdict = { above: 'above', below: 'below', undetermined: 'not settled' };

export function tables(json) {
  const rows = json.results, conf = json.confirmation, out = [];
  const confirm = (s, n) => conf.find(r => r.scenario === s && r.enrolledPerArm === n);
  out.push(`Seed ${json.seed}, confirmation seed ${json.confirmSeed}. Percentages are Monte Carlo estimates with 95% Wilson intervals; "vs 90%" compares the interval with the criterion (above, below, or not settled at the replication cap). Unrounded values are in the JSON.`, '');
  out.push('**Table A. H1 power (δ = 0.10) by scenario and enrolment per arm**', '');
  out.push('| Scenario | Per arm | Studies | H1 passes (δ = 0.10) | vs 90% | Confirmation (independent seed) | H1 passes (δ = 0.075) | Scoreable R / V: intended → achieved |');
  out.push('|---|---:|---:|---|---|---|---|---|');
  for (const s of Object.keys(json.primary)) for (const r of rows.filter(x => x.scenario === s)) {
    const c = confirm(s, r.enrolledPerArm), comp = r.completion;
    out.push(`| ${s} | ${r.enrolledPerArm} | ${r.reps} | ${ci(r.h1['0.1'])} | ${verdict[r.criterion.verdict]} | ${c ? `${ci(c.h1['0.1'])}, ${verdict[c.verdict]}` : '–'} | ${ci(r.h1['0.075'])} | ${pct(comp.intended.R)} / ${pct(comp.intended.V)} → ${pct(comp.achieved.R)} / ${pct(comp.achieved.V)} |`);
  }
  out.push('', '**Table B. Sensitivity scenarios**', '');
  out.push('| Scenario | Per arm | Studies | H1 passes (δ = 0.10) | vs 90% | True R − V on curve 1 (scoreable) | Scoreable R / V achieved |');
  out.push('|---|---:|---:|---|---|---:|---|');
  for (const s of Object.keys(json.sensitivity)) for (const r of rows.filter(x => x.scenario === s)) out.push(`| ${s} | ${r.enrolledPerArm} | ${r.reps} | ${ci(r.h1['0.1'])} | ${verdict[r.criterion.verdict]} | ${num(r.difference.trueScoreable)} | ${pct(r.completion.achieved.R)} / ${pct(r.completion.achieved.V)} |`);
  out.push('', '**Table C. True protocol differences on curve 1 (within the margin), both directions**', '');
  out.push('| True R − V | Per arm | Studies | H1 passes (δ = 0.10) | vs 90% |');
  out.push('|---|---:|---:|---|---|');
  for (const r of rows.filter(x => x.scenario.startsWith('difference'))) out.push(`| ${r.scenario.replace('difference ', '')} | ${r.enrolledPerArm} | ${r.reps} | ${ci(r.h1['0.1'])} | ${verdict[r.criterion.verdict]} |`);
  out.push('', '**Table D. False equivalence at and beyond the margin** (criterion: at most 5%)', '');
  out.push('| True R − V | δ | Per arm | Studies | Equivalence declared | vs 5% | Confirmation (independent seed) |');
  out.push('|---|---:|---:|---:|---|---|---|');
  for (const r of rows.filter(x => x.kind === 'size')) {
    const d = String(Number(r.criterion.quantity.match(/delta=([0-9.]+)/)[1])), c = confirm(r.scenario, r.enrolledPerArm);
    out.push(`| ${r.scenario.replace('boundary ', '')} | ${d} | ${r.enrolledPerArm} | ${r.reps} | ${ci(r.h1[d])} | ${verdict[r.criterion.verdict]} | ${c ? ci(c.h1[d]) : '–'} |`);
  }
  out.push('', '**Table E. Missingness analyses and the joint gate (δ = 0.10)**', '');
  out.push('| Scenario | Per arm | Worst-case bounds pass | Width of worst-case R − V bounds, curve 1 | Tipping θ ≥ 0.05 | θ ≥ 0.10 | θ ≥ 0.20 | Joint: H1 and θ ≥ 0.05 | Joint: H1 and θ ≥ 0.10 | Available − complete case, curve 1 (mean ± sd) |');
  out.push('|---|---:|---|---:|---|---|---|---|---|---|');
  for (const r of rows.filter(x => x.missingness && (json.primary[x.scenario] || ['outcome-related-skips', 'early-dropout', 'fatigue-late-dropout'].includes(x.scenario)))) {
    const m = r.missingness;
    out.push(`| ${r.scenario} | ${r.enrolledPerArm} | ${pct(m.worstCasePass)} | ${num(m.worstCaseWidthCurve1.mean)} | ${pct(m.tippingAtLeast['0.05'])} | ${pct(m.tippingAtLeast['0.1'])} | ${pct(m.tippingAtLeast['0.2'])} | ${ci(m.jointPass['0.05'])} | ${ci(m.jointPass['0.1'])} | ${num(m.availableMinusComplete.mean)} ± ${num(m.availableMinusComplete.sd)} |`);
  }
  out.push('', '**Table F. Coverage of R by the registered Hoeffding interval and the exploratory 95% max-t interval** (H2 stays descriptive)', '');
  out.push('| Scenario | Per arm | Hoeffding: scoreable truth | Hoeffding: all enrolled | Hoeffding: pilot population | max-t: scoreable truth | max-t: all enrolled | max-t: pilot population |');
  out.push('|---|---:|---|---|---|---|---|---|');
  for (const r of rows.filter(x => x.kind === 'power' && (json.primary[x.scenario] || x.scenario === 'enrolment-selection') && [550, 850].includes(x.enrolledPerArm))) {
    const h = r.coverageR.registeredHoeffding, m = r.coverageR.exploratoryMaxT95;
    out.push(`| ${r.scenario} | ${r.enrolledPerArm} | ${pct(h.scoreable)} | ${pct(h.enrolled)} | ${pct(h.pilot)} | ${pct(m.scoreable)} | ${pct(m.enrolled)} | ${pct(m.pilot)} |`);
  }
  return out.join('\n');
}
export const MARK = { start: '<!-- simulation-tables:start -->', end: '<!-- simulation-tables:end -->' };

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) console.log(tables(JSON.parse(readFileSync(process.argv[2] ?? RESULTS, 'utf8'))));
