import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
const lib = name => import(load(`site/lib/${name}.ts`));
const settings = await lib('fitter-settings');
const { fitLouderEq, loudnessBelowClipping } = await lib('louder-fit');
const { LOUDER_GAIN_DB } = await lib('louder-mode');
const { createFitRunner } = await lib('autoeq-runner');
const { createAutoEqService } = await lib('autoeq-client');
const { collectEqCandidates } = await lib('eq-candidate-core');
const { fitsWithinBandLimit, recommendCandidates } = await lib('eq-recommendation');
const { buildPlatformEq, buildQuickQudelixExport } = await lib('platform-eq-export');
const { levelMatchedExportFit } = await lib('preference-finalize');
const { exportName } = await lib('export-label');
const { DEFAULT_NAMES } = await lib('export-name-settings');
const { headroomLimit } = await lib('headroom-mode');

const rate = 48_000;
const curve = shape => Array.from({ length: 300 }, (_, i) => 20 * 1000 ** (i / 299)).map(hz => [hz, shape(Math.log2(hz / 1000))]);
const bump = (octave, center, gain, width) => gain * Math.exp(-(((octave - center) / width) ** 2));
const flat = curve(() => 0);
const engine = () => { throw Error('The PEQdB engine is not part of this check.'); };
const website = createFitRunner(engine, { website: true, louder: fitLouderEq });
const request = { raw: flat, targets: [flat], kind: 'export', bands: 10, method: 'louder', sampleRate: rate };
const both = async (raw, target, bands) => {
  const [close, louder] = await Promise.all(['joint', 'louder'].map(async method => (await website({ ...request, raw, targets: [target], bands, method })).results[0]));
  const describe = fit => ({ fit, loud: loudnessBelowClipping(fit.filters, rate), rms: levelMatchedExportFit(raw, target, fit.filters, rate).rms });
  return { close: describe(close), louder: describe(louder) };
};

const cases = {
  'missing bass': [curve(o => -9 / (1 + Math.exp((o + 3.6) * 2)) + bump(o, 1.6, 3, .4) - bump(o, 2.6, 4, .3)), flat],
  'a dip at 4 kHz': [curve(o => -bump(o, 2, 9, .35) + bump(o, 3, 5, .3)), curve(o => 5 / (1 + Math.exp((o + 3) * 2)))],
  'a headphone that is too loud almost everywhere': [curve(o => 8 - bump(o, -.5, 8, .25) + bump(o, 1.7, 6, .6) + bump(o, -3.5, 5, 1)), flat],
};
for (const [name, [raw, target]] of Object.entries(cases)) for (const bands of [5, 10, 20]) {
  assert.equal(headroomLimit(raw, [target]), null);
  const { close, louder } = await both(raw, target, bands), label = `${name}, ${bands} bands`;
  assert.equal(louder.fit.filters.length, bands);
  assert.equal(louder.fit.method, 'louder');
  assert.equal(louder.fit.engine, 'joint');
  assert.equal(louder.fit.engineVersion, settings.louderFitterVersion('full'));
  assert.ok(louder.loud >= close.loud + LOUDER_GAIN_DB, `${label}: louder (${close.loud.toFixed(1)} to ${louder.loud.toFixed(1)} dB)`);
  assert.ok(louder.rms <= close.rms + .75, `${label}: the accuracy given up stays small (${close.rms.toFixed(2)} to ${louder.rms.toFixed(2)} dB)`);
  assert.ok(louder.rms < levelMatchedExportFit(raw, target, [], rate).rms, `${label}: still closer than no EQ`);
  // The gain has to be in the file, with the preamp the export writes.
  const played = ({ fit }) => buildPlatformEq({ destination: 'equalizerapo', model: '5k-plus', contents: 'main', fit, mainLimit: 30 }, 'x').loudness[0];
  assert.ok(played(louder) >= played(close) + LOUDER_GAIN_DB - .2, `${label}: the download plays louder`);
}

// With nothing to win back, Louder is the All-Band Fit itself, so it is never the quieter choice.
const gentle = curve(o => bump(o, 0, 1, 1));
const { close: same, louder: unchanged } = await both(gentle, flat, 10);
assert.deepEqual(unchanged.fit.filters, same.fit.filters);

// A little more loudness is not worth a lot of accuracy: here a refit would add 1.2 dB and move 0.5 dB further from the target.
const { close: exact, louder: sensible } = await both([0, 5, 1, 2, 7, 0, 0, 0, 2].map((db, i) => [Math.round(20 * 1000 ** (i / 8)), db]), flat, 5);
assert.ok(sensible.loud >= exact.loud + LOUDER_GAIN_DB && sensible.rms < exact.rms + .05);

// Headroom mode still limits the treble first, and the name says both.
const falling = curve(o => -5 * Math.exp(-(((o - 2) / .5) ** 2)) - 30 * Math.max(0, o - Math.log2(10)));
const { results: [limited] } = await website({ ...request, raw: falling });
assert.equal(limited.engineVersion, settings.louderFitterVersion('headroom'));
assert.ok(settings.isHeadroomFit(limited));
assert.equal(settings.fitterLabel({ ...limited, bands: 10 }), 'All-Band Fit (louder, headroom mode) · 10 bands');
assert.equal(settings.fitterLabel({ method: 'louder', bands: 10 }), 'All-Band Fit (louder) · 10 bands');

// Installed phone apps don't carry Louder, and their fitter refuses it instead of passing off another fit.
await assert.rejects(createFitRunner(engine)(request), /not available here/);
await assert.rejects(createFitRunner(engine, { website: true })(request), /not available here/);
assert.ok(!settings.FIT_METHODS.includes('louder'));
assert.doesNotMatch(readFileSync('site/lib/companion-fitter.js', 'utf8'), /louder/i);

// Votes compare targets with one standard fitter. Louder has its own versions, and they are refused.
const record = { method: 'louder', bands: 20, filterCount: 20, engine: 'joint', engineVersion: settings.louderFitterVersion('full'), rms: .5, preamp: -4, sampleRate: rate };
assert.throws(() => settings.cleanFitMetadata([record, record]));
assert.throws(() => settings.cleanFitMetadata([{ ...record, engineVersion: settings.JOINT_FITTER_VERSION }, { ...record, engineVersion: settings.JOINT_FITTER_VERSION }]));
assert.ok(settings.validExportFitter({ method: 'louder', bands: 10 }), 'A saved EQ remembers it was a Louder one');
assert.equal(new Set(['full', 'headroom'].flatMap(mode => [settings.louderFitterVersion(mode), settings.jointFitterVersion(20, mode)])).size, 4);

// Best fit and the other automatic picks stay with the close fits, whatever the order.
const [raw, target] = cases['missing bass'];
const variant = (fit, bands) => ({ ...fit, bands, priority: 'close' });
const pair = await both(raw, target, 10), close = variant(pair.close.fit, 10), louder = variant(pair.louder.fit, 10);
for (const fits of [[close, louder], [louder, close], [louder, { ...close, rms: louder.rms + 1 }]]) {
  assert.equal(fitsWithinBandLimit(fits, 20).best.method, 'joint');
  assert.equal(recommendCandidates(fits, { raw, target }).recommended.method, 'joint');
}
assert.equal(fitsWithinBandLimit([louder], 20).best.method, 'louder', 'Louder fits can still be ranked among themselves');
// A 20-band Louder fit is too large for a Qudelix 5K. Its stand-in is the 10-band Louder one, not the close fit.
const large = await both(raw, target, 20), ranked = [variant(large.close.fit, 20), close, variant(large.louder.fit, 20), louder];
const device = preferred => buildQuickQudelixExport({ preferred, ranked, model: '5k', limits: { mainBands: 10, channelBands: 0 }, target, basename: 'x' });
for (const [preferred, method] of [[ranked[0], 'joint'], [ranked[2], 'louder']]) {
  const { fit } = device(preferred);
  assert.deepEqual([fit.method, fit.bands], [method, 10]);
}

// The full website set, with Louder's longest search beside the one it starts from.
const lanes = { page: [], helper: [], second: [] };
const lane = name => async item => { lanes[name].push(`${item.method}:${item.bands}`); if (item.method === 'louder' && item.bands === 15) throw Error('Not this one.'); return [{ ...pair.close.fit, method: item.method, bands: item.bands }]; };
const set = await collectEqCandidates(lane('page'), raw, target, new AbortController().signal, undefined, 'oe', true, [lane('helper'), lane('second')], settings.WEB_FIT_METHODS, rate);
assert.deepEqual(lanes.helper, ['joint:30', 'louder:30']);
assert.deepEqual(lanes.second, ['joint:5', 'joint:10', 'louder:5', 'louder:10'], 'The searches that share nothing with the larger ones run on their own');
assert.equal(lanes.page[0], 'joint:20', 'The fit Quick AutoEQ usually suggests comes first');
assert.equal(set.length, settings.WEB_FIT_CANDIDATE_COUNT - 1, 'One failed Louder fit leaves the others');

// Quick AutoEQ shows the suggested fit and its louder version while the rest are made. The finished set stays the same.
async function handedOver({ bands, workers = 1, failing = [] }) {
  const made = [], shown = [];
  const run = async item => {
    const name = `${item.method}:${item.bands}`;
    made.push(name);
    if (failing.includes(name)) throw Error('Not this one.');
    return [{ ...pair.close.fit, method: item.method, bands: item.bands }];
  };
  const names = fits => fits.map(fit => `${fit.method}:${fit.bands}`);
  const show = fits => shown.push({ made: made.length, fits: names(fits) });
  const all = await collectEqCandidates(run, raw, target, new AbortController().signal, undefined, 'oe', true, Array(workers - 1).fill(run), settings.WEB_FIT_METHODS, rate, settings.FIT_BANDS, { bands, show });
  return { made, shown, set: names(all) };
}
const usual = names => names.map(fit => `${fit.method}:${fit.bands}`);
const complete = usual(await collectEqCandidates(async item => [{ ...pair.close.fit, method: item.method, bands: item.bands }], raw, target, new AbortController().signal, undefined, 'oe', true, [], settings.WEB_FIT_METHODS, rate));
for (const bands of settings.FIT_BANDS) for (const workers of [1, 2, 3]) {
  const { made, shown, set } = await handedOver({ bands, workers });
  assert.deepEqual(set, complete, 'The finished set keeps its order');
  assert.equal(made.length, new Set(made).size, 'No fit is made twice');
  assert.deepEqual(shown.map(item => item.fits), [[`joint:${bands}`], [`joint:${bands}`, `louder:${bands}`]], 'The suggested fit comes first, then its louder version, and nothing else');
  if (workers === 1) assert.deepEqual(shown.map(item => item.made), [1, 2], 'Nothing else is made before them');
}
assert.deepEqual((await handedOver({ bands: 20, failing: ['louder:20'] })).shown, [{ made: 1, fits: ['joint:20'] }], 'Without a louder version the suggested fit still comes early');
assert.deepEqual((await handedOver({ bands: 20, failing: ['joint:20'] })).shown, [], 'Louder is never shown without the fit it starts from');

// The page accepts a worker's answer only when it is the fit that was asked for.
const service = answer => createAutoEqService(() => { const worker = { postMessage: ({ id, request }) => queueMicrotask(() => worker.onmessage({ data: { id, results: [answer(request)] } })), terminate() {} }; return worker; });
const asked = { ...request, raw, targets: [target] };
assert.deepEqual((await service(() => pair.louder.fit).fit(asked))[0].filters, pair.louder.fit.filters);
await assert.rejects(service(() => ({ ...pair.louder.fit, engineVersion: settings.jointFitterVersion(10) })).fit(asked), /Could not prepare/, 'A close fit is never shown as Louder');

const name = fit => exportName({ part: 'main', format: 'EqualizerAPO', headphones: 'HD 600', target: { name: 'Harman' }, fit }, 'txt', DEFAULT_NAMES);
assert.equal(name(louder), name(close).replace('10-band', '10-band-Louder'), 'Both files can be kept side by side');

const quick = readFileSync('site/app/preference-tuning/quick-autoeq.tsx', 'utf8'), editor = readFileSync('site/app/preference-tuning/editor.tsx', 'utf8');
assert.match(quick, /value: "close", label: "Closest match"[^\n]+value: "louder"/, 'Quick AutoEQ starts at the closest match and offers Louder beside it');
assert.match(editor, /if \(finalized\?\.variants\.some\(isLouderFit\)\) playBestFit/, 'EQs kept from before Louder are fitted again');
console.log('PASS Louder: at least 0.5 dB louder or unchanged, small accuracy cost, own name and version, never an automatic pick or a vote, not in installed phone apps.');
