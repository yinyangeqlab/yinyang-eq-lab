import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';

const urls = new Map();
function load(path) {
  path = resolve(path);
  if (urls.has(path)) return urls.get(path);
  let code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  code = code.replace(/from ["']([^"']+)["']/g, (_all, name) => {
    if (!name.startsWith('.') && !name.startsWith('@/')) return `from ${JSON.stringify(name)}`;
    const file = name.startsWith('@/') ? resolve('site', name.slice(2)) : resolve(path, '..', name);
    return `from ${JSON.stringify(load(file.endsWith('.ts') ? file : file + '.ts'))}`;
  });
  const url = 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
  urls.set(path, url);
  return url;
}
const { createFitRunner } = await import(load('site/lib/autoeq-runner.ts'));
const { hasFreeLevel } = await import(load('site/lib/fitter-settings.ts'));
const { levelMatchedExportFit } = await import(load('site/lib/preference-finalize.ts'));
const read = path => readFileSync(path, 'utf8');
const json = path => JSON.parse(read(path));
const median = values => {
  const sorted = values.toSorted((a, b) => a - b), middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

// Our own fitters never touch the PEQdB engine at five bands.
const fit = createFitRunner(() => { throw Error('The PEQdB engine is not part of this check.'); }, { website: true });
const curve = shape => Array.from({ length: 200 }, (_, i) => 20 * 1000 ** (i / 199)).map(hz => [hz, shape(Math.log2(hz / 1000))]);
const rounded = ({ type, hz, gain, q }) => [type, hz, gain, q].map(value => typeof value === 'number' ? value.toFixed(4) : value);
const bump = (octave, center, gain, width) => gain * Math.exp(-(((octave - center) / width) ** 2));
const pairs = [
  { raw: curve(o => bump(o, -3, 4, 1.2) + bump(o, 1.6, 7, .5) + bump(o, 3.1, -6, .4)), target: curve(o => o < -2 ? 6 : 0) },
  { raw: curve(o => 2 * Math.sin(o * 1.7) + bump(o, 2.6, -8, .3)), target: curve(o => bump(o, 1.5, 9, .9) - Math.max(0, o - 2.5) * 3) },
  { raw: curve(o => -1.5 * o), target: curve(() => 0) },
];
const versions = { joint: 'yinyang-joint-fit-five-band-v2', standard: 'yinyang-standard-five-band-v1', precise: 'yinyang-precise-five-band-v1' };
for (const { raw, target } of pairs) for (const sampleRate of [44_100, 48_000, 96_000]) {
  const error = {};
  for (const method of Object.keys(versions)) {
    const request = { raw, targets: [target], kind: 'export', bands: 5, method, sampleRate };
    const { results: [result] } = await fit(request);
    assert.equal(result.filters.length, 5, `${method} uses the five filters it is allowed`);
    assert.equal(result.engineVersion, versions[method]);
    assert.equal(result.engine, method === 'joint' ? 'joint' : 'legacy');
    assert.equal(result.fallbackReason, undefined);
    assert.ok(hasFreeLevel(result) && result.preamp <= -result.peakBoost, 'The preamp covers the largest boost');
    for (const { hz, gain, q } of result.filters) assert.ok(hz >= 20 && hz <= 20_000 && Math.abs(gain) <= 16 && q >= .35 && q <= 8, `${method} stays inside its limits`);
    if (method === 'standard') assert.deepEqual(result.filters.map(filter => filter.hz).toSorted((a, b) => a - b), [40, 159, 632, 2518, 10024], 'Preset centers never move');
    error[method] = levelMatchedExportFit(raw, target, result.filters).rms;
    // A louder target is the same shape, so it needs the same filters and gets the same score.
    const { results: [louder] } = await fit({ ...request, targets: [target.map(([hz, db]) => [hz, db + 12])] });
    assert.deepEqual(louder.filters.map(rounded), result.filters.map(rounded), `${method} leaves the overall level free`);
    assert.ok(Math.abs(louder.rms - result.rms) < 1e-6);
  }
  const before = levelMatchedExportFit(raw, target, []).rms;
  assert.ok(Object.values(error).every(value => value < before), 'Every five-band fit improves on no EQ');
  if (sampleRate === 48_000) assert.ok(error.joint < error.standard && error.precise < error.standard, 'Exports are fitted at 48 kHz, where movable filters follow these curves more closely than fixed centers');
}

// The page states who came first, so those statements must follow from the published scores.
const rankings = json('site/data/eq-fitter-rankings.json');
const measures = ['rms_20Hz_to_10kHz_db', 'rms_20Hz_to_20kHz_db', 'rms_10kHz_to_20kHz_db', 'rms_5kHz_to_10kHz_db', 'rms_20Hz_to_200Hz_db',
  'rms_30Hz_to_6kHz_db', 'p95_absolute_error_db', 'max_absolute_error_db'];
const narrow = 'rms_30Hz_to_6kHz_db', bass = 'rms_20Hz_to_200Hz_db';
// The CSV files keep the two fitters the site no longer offers. The page leaves them out.
const retired = ['YinYang Fixed Bands', 'YinYang Movable Bands'];
assert.ok(read('site/components/eq-fitter-rankings.tsx').includes(`const retired = ${JSON.stringify(retired).replace(',', ', ')};`));
const at = bands => rankings.scores.filter(row => row.budget === bands && !retired.includes(row.fitter));
const byScore = (bands, key) => at(bands).toSorted((a, b) => a.medians[key] - b.medians[key]);
const allBandWins = bands => measures.filter(key => byScore(bands, key)[0].fitter === `YinYang Joint Fit ${bands}`);
for (const bands of [20, 30]) assert.equal(allBandWins(bands).length, 8);
for (const bands of [5, 10, 15, 20, 30]) assert.deepEqual(allBandWins(bands).slice(0, 2), measures.slice(0, 2), 'All-Band Fit is closest up to 10 kHz and up to 20 kHz at every band limit');
for (const bands of [10, 15]) assert.deepEqual(allBandWins(bands), measures.filter(key => key !== narrow));
assert.deepEqual(allBandWins(5), measures.filter(key => key !== bass && key !== narrow));
for (const bands of [5, 10, 15, 20, 30]) assert.notEqual(byScore(bands, 'peak_combined_boost_db')[0].fitter, `YinYang Joint Fit ${bands}`, 'Other fits use less peak boost');
const [bassFirst, bassSecond] = byScore(5, bass);
assert.deepEqual([bassFirst.fitter, bassSecond.fitter], ['modernGraphTool Treble-safe', 'YinYang Joint Fit 5']);
assert.equal((bassSecond.medians[bass] - bassFirst.medians[bass]).toFixed(3), '0.007');
const narrowBest = byScore(5, narrow)[0].medians[narrow];
assert.equal(new Set(at(5).filter(row => row.medians[narrow] === narrowBest).map(row => row.tool)).size, 4);
assert.equal(at(5).length, 23);
for (const bands of [5, 10, 15, 20, 30]) for (const fitter of ['Loundess PEQ Squig AutoEQ', 'Loundess PEQ MEOW']) {
  assert.equal(at(bands).filter(row => row.fitter === fitter).length, 1, `${fitter} is ranked at ${bands} bands`);
}
assert.ok(rankings.scores.every(row => row.cases === rankings.fixtureCount), 'Every ranked median uses all seven pairs');

// Loudness is shown beside the scores and never ranks a fit. The page's statements about it follow from the same medians.
const loud = 'loudness_below_clipping_db', component = read('site/components/eq-fitter-rankings.tsx');
assert.ok(rankings.baseline.every(row => row.medians[loud] === 0), 'No EQ changes no loudness');
assert.ok(rankings.scores.every(row => row.medians[loud] < 0 && row.medians[loud] > -12), 'Making room for boosts always costs loudness');
assert.ok(!component.slice(component.indexOf('const metrics'), component.indexOf('] as const')).includes(loud));
const ours = at(10).find(row => row.fitter === 'YinYang Joint Fit 10').medians[loud];
assert.equal(Math.round(ours), -6);
const louderFit = 'YinYang All-Band Fit (louder)', loudest = rows => rows.toSorted((a, b) => b.medians[loud] - a.medians[loud]);
assert.ok(at(10).filter(row => row.fitter !== louderFit && Math.abs(row.medians[loud] - ours) <= 1).length >= at(10).length - 2);
for (const bands of [5, 10, 15, 20, 30]) assert.equal(loudest(at(bands))[0].fitter, louderFit, `Louder plays loudest at ${bands} bands`);
const louderTen = at(10).find(row => row.fitter === louderFit).medians, closeTen = at(10).find(row => row.fitter === 'YinYang Joint Fit 10').medians;
assert.deepEqual([Math.round(louderTen[loud]), louderTen[measures[1]].toFixed(2), closeTen[measures[1]].toFixed(2)], [-3, '0.68', '0.19']);
assert.equal(rankings.jointFit.louder, 'yinyang-louder-fit-v1');

// The share card and its description state the same 10-band result as the page.
const [closest] = byScore(10, measures[0]);
const card = read('site/lib/share-pages.mjs');
assert.ok(card.includes(`The four closest of ${at(10).length} fitter setups at 10 bands`) && card.includes(`first at ${closest.medians[measures[0]].toFixed(3)} dB`));
assert.ok(card.includes(`Compare how closely ${new Set(rankings.scores.map(row => row.tool)).size} AutoEQ tools match`));

const sample = json('site/data/eq-fitter-studio-sample.json');
const sampled = bands => sample.scores.filter(row => row.budget === bands && !retired.includes(row.fitter));
const sampleBest = (bands, key) => sampled(bands).toSorted((a, b) => a.medians[key] - b.medians[key])[0].fitter;
const others = sampled(10).filter(row => row.tool !== 'YinYang EQ');
assert.deepEqual([sample.pairs, others.length, new Set(others.map(row => row.tool)).size, sampled(5).length, sampled(10).length], [600, 11, 8, 15, 15]);
for (const key of measures) {
  assert.equal(sampleBest(5, key), 'YinYang Joint Fit 5');
  assert.equal(sampleBest(10, key), key === bass || key === narrow ? 'modernGraphTool Treble-safe' : 'YinYang Joint Fit 10');
}
for (const bands of [5, 10]) assert.equal(loudest(sampled(bands))[0].fitter, louderFit);
assert.deepEqual(loudest(sampled(10)).slice(0, 2).map(row => [row.fitter, row.medians[loud].toFixed(1)]), [[louderFit, '-4.3'], ['Tryptify Shelf ends', '-5.9']]);
const thirdQuietest = sampled(10).toSorted((a, b) => a.medians[loud] - b.medians[loud])[2];
assert.deepEqual([thirdQuietest.fitter, Math.round(thirdQuietest.medians[loud])], ['YinYang Joint Fit 10', -8]);
for (const bands of [5, 10]) assert.ok(sampled(bands).filter(row => row.medians.peak_combined_boost_db < sampled(bands).find(row => row.fitter === `YinYang Joint Fit ${bands}`).medians.peak_combined_boost_db).length > 3);

const android = json('site/data/squig-live-vs-meow.json');
const [head, ...rows] = read('public/eq-fitting/squig-live-vs-meow-scores.csv').trim().split(/\r?\n/).map(line => line.split(','));
assert.equal(rows.length, android.pairs * 5);
// Names can contain commas, so count the numeric columns from the end.
const column = name => head.indexOf(name) - head.length;
for (const [cap, { ranges }] of Object.entries(android.by_filter_cap)) {
  const capped = rows.filter(row => row.at(column('filter_cap')) === cap);
  assert.equal(capped.length, android.pairs);
  for (const [range, scores] of Object.entries(ranges)) for (const mode of ['squig', 'meow']) {
    assert.ok(Math.abs(median(capped.map(row => Number(row.at(column(`${mode}_${range}_rms_db`))))) - scores[`${mode}_median_rms_db`]) < 1e-9);
  }
  assert.ok(ranges['20hz_20khz'].meow_median_rms_db < ranges['20hz_20khz'].squig_median_rms_db && ranges['30hz_6khz'].squig_median_rms_db < ranges['30hz_6khz'].meow_median_rms_db);
}

const catalog = 'public/eq-fitting/catalog-v1/cases/';
const cases = Object.assign({}, ...readdirSync(catalog).map(name => json(catalog + name)));
assert.equal(Object.keys(cases).length, 20365);
const { entries, count: listed, tested } = json('public/eq-fitting/catalog-v1/index.json');
assert.deepEqual([listed, tested, new Set(entries.map(entry => entry.id)).size], [20365, 20365, 20365]);
assert.ok(entries.every(entry => cases[entry.id]), 'Every listed case has scores');
const studio = new Set(entries.filter(entry => entry.source.endsWith('PEQdB Studio')).map(entry => entry.id));
assert.equal(studio.size, 12760);
assert.ok(entries.every(({ id, rig, type, target }) => !studio.has(id) || (rig === null && target === (type === 'ie' ? 'Harman in-ear 2019' : 'Harman over-ear 2018'))), 'PEQdB Studio does not list rigs, so its cases use the target for the headphone type');
assert.equal(rows.filter(row => studio.has(row[0])).length, 12760 * 5);
for (const { fits, failures } of Object.values(cases)) for (const bands of [5, 10, 15, 20, 30]) {
  assert.deepEqual([...fits, ...failures].filter(row => row.bands === bands).map(row => row.method).sort(), ['joint', 'peqdb', 'peqdb-smoothed', 'precise', 'standard']);
}
const page = read('site/components/eq-fitting-guide.tsx');
const count = value => value.toLocaleString('en-US');
const direct = ({ fits }, method, bands) => fits.find(row => row.method === method && row.bands === bands && !row.fallbackReason);
const matched = (method, bands = 5) => Object.values(cases).map(row => [direct(row, 'joint', bands), direct(row, method, bands)]).filter(([joint, other]) => joint && other);
const lower = pairs => pairs.filter(([joint, other]) => joint.shapeRms < other.shapeRms).length;
for (const method of ['peqdb-smoothed', 'peqdb']) {
  assert.ok(page.includes(`${count(lower(matched(method)))} of ${count(matched(method).length)}`), `The page states the ${method} catalog result`);
}
for (const method of ['standard', 'precise']) assert.ok(lower(matched(method)) > matched(method).length / 2, 'The page says All-Band Fit usually came closer');
const saved = Object.values(cases).map(row => direct(row, 'joint', 5).shapeRms - direct(row, 'joint', 10).shapeRms);
assert.ok(page.includes(`Going from 5 to 10 bands reduced All-Band Fit’s error by a median of ${median(saved).toFixed(2)} dB`));
const smoothed = matched('peqdb-smoothed', 20), noLouder = smoothed.filter(([joint, other]) => joint.peakBoost <= other.peakBoost).length;
assert.equal(lower(smoothed), smoothed.length, 'The page says every matched pair at 20 bands');
assert.ok(page.includes(`At 20 bands that was ${20365 - smoothed.length} smoothed fits`) && page.includes(`<td>20</td><td>${count(smoothed.length)} of ${count(smoothed.length)}</td>`));
assert.ok(page.includes(`no more peak boost than smoothed YinYang-tuned PEQdB on ${count(noLouder)} measurements (${Math.round(100 * noLouder / smoothed.length)}%)`));
const extra = Object.values(cases).map(row => direct(row, 'joint', 20).shapeRms - direct(row, 'joint', 30).shapeRms), worth = extra.filter(value => value >= .15).length;
assert.ok(page.includes(`from 20 to 30 bands reduced it by a median of ${median(extra).toFixed(3)} dB, and by 0.15 dB or more in only ${count(worth)} of 20,365 cases (${(100 * worth / 20365).toFixed(1)}%)`));
const partial = new Set(entries.filter(entry => entry.state === 'partial').map(entry => entry.id));
assert.ok(Object.entries(cases).every(([id, { fits, failures }]) => partial.has(id) === (failures.length > 0 || fits.some(row => row.fallbackReason))), 'Cases with a fallback are labeled partial');
console.log('PASS five-band fits, published rankings, Android comparison and catalog coverage.');
