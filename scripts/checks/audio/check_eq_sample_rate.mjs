// Exported EQs are fitted for the chosen sample rate, and 48 kHz results and files stay exactly as they were.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

const need = createRequire(import.meta.url), modules = new Map();
const stored = new Map();
const localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: key => stored.delete(key) };
const react = { useState: value => [value, () => {}], useEffect: () => {}, useRef: current => ({ current }), useCallback: fn => fn, useMemo: fn => fn() };
/** `CHECK_SITE` can point at another copy of the source, to confirm that the 48 kHz fingerprints below match it. */
const root = resolve(process.env.CHECK_SITE ?? 'site');
function load(path) {
  if (path.endsWith('.json')) return JSON.parse(readFileSync(path, 'utf8'));
  if (modules.has(path)) return modules.get(path).exports;
  const loaded = { exports: {} }; modules.set(path, loaded);
  const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const local = name => {
    if (name === 'react') return react;
    if (!name.startsWith('.') && !name.startsWith('@/')) return need(name);
    const file = name.startsWith('@/') ? resolve(root, name.slice(2)) : resolve(path, '..', name);
    return load(/\.(?:json|ts)$/.test(file) ? file : file + '.ts');
  };
  vm.runInThisContext(`(function (exports, require, module, localStorage) {${code}\n})`, { filename: path })(loaded.exports, local, loaded, localStorage);
  return loaded.exports;
}
const lib = name => load(resolve(root, 'lib', name + '.ts'));
const { createFitRunner } = lib('autoeq-runner');
const { finalizeVariant, levelMatchedExportFit } = lib('preference-finalize');
const { buildPlatformEq } = lib('platform-eq-export');
const { channelMatchIirPreset, channelMatchIirText, channelMatchWav, autoMatchFilename } = lib('channel-match-export');

const curve = shape => Array.from({ length: 200 }, (_, i) => 20 * 1000 ** (i / 199)).map(hz => [hz, shape(Math.log2(hz / 1000))]);
const bump = (octave, center, gain, width) => gain * Math.exp(-(((octave - center) / width) ** 2));
const raw = curve(o => bump(o, -3, 4, 1.2) + bump(o, 1.6, 7, .5) + bump(o, 3.1, -6, .4) + bump(o, 3.8, 5, .3));
const target = curve(o => o < -2 ? 6 : 0);
const match = { leftPoints: raw, rightPoints: raw.map(([hz, db]) => { const o = Math.log2(hz / 1000); return [hz, db + bump(o, 2.8, 3, .4) - bump(o, 0, 1.5, 1)]; }), leftLevelDb: 0, rightLevelDb: 0 };
const fingerprint = value => createHash('sha256').update(JSON.stringify(value, (_key, item) => typeof item === 'number' ? Number(item.toFixed(4)) : item)).digest('hex').slice(0, 16);

const engineRates = [];
let engineFails = false;
const fit = createFitRunner(async () => ({ fit: (_raw, _target, _smooth, bands, _steps, sampleRate) => {
  engineRates.push(sampleRate);
  if (engineFails) throw Error('The WASM optimizer returned a non-finite filter.');
  return { filters: Array.from({ length: bands }, (_, i) => ({ type: 'PK', hz: 100 * (i + 1), gain: 1, q: 1 })), offset: 0, fitMs: 0, memoryBytes: 0, objective: [] };
} }));
const request = (method, bands, sampleRate) => ({ raw, targets: [target], kind: 'export', method, bands, headphoneType: method === 'peqdb-standard' ? 'ie' : undefined, sampleRate });
// Only the website has Louder. The other fits keep the options their recorded results were made with.
const louder = createFitRunner(() => { throw Error('Louder needs no engine.'); }, { website: true, louder: lib('louder-fit').fitLouderEq });
const fitOne = async (...choice) => (await (choice[0] === 'louder' ? louder : fit)(request(...choice))).results[0];

// 48 kHz: recorded from the source before the sample rate could be chosen.
const base = {};
for (const [method, bands] of [['joint', 5], ['joint', 10], ['standard', 10], ['standard', 20], ['precise', 10], ['precise', 20]]) base[`${method}-${bands}`] = await fitOne(method, bands, 48_000);
const apo = { destination: 'equalizerapo', model: '5k', mainLimit: 32 };
const variant = { method: 'joint', bands: 10, ...base['joint-10'] };
const files = ['main', 'both'].flatMap(contents => ['equalizerapo', 'qudelix', 'phone-eq', 'peace'].flatMap(destination => {
  const mainLimit = 32, preset = contents === 'both' ? channelMatchIirPreset(match, 10) : undefined;
  return buildPlatformEq({ destination, model: '5k-plus', mainLimit, contents, fit: variant, match: preset }, 'eq').files;
}));
const original = { fits: fingerprint(Object.values(base).map(({ filters, preamp, rms, peakBoost }) => [filters, preamp, rms, peakBoost])),
  finalized: fingerprint([10, 20, 30].map(bands => finalizeVariant(raw, target, bands, 'precise', 'close'))),
  files: fingerprint(files), match: fingerprint([channelMatchIirText(match, 10), channelMatchIirText(match, 20)]), wav: createHash('sha256').update(new Uint8Array(channelMatchWav(match))).digest('hex').slice(0, 16) };
if (process.env.CHECK_SITE) { console.log(JSON.stringify(original)); process.exit(0); }
assert.deepEqual(original, { fits: 'caed9fe07babffd4', finalized: 'a35b2104ce43582a', files: '11a70a2b402e7740', match: '69736dd0deef88e6', wav: '99d8d26d6544fb19' }, '48 kHz fits and files are unchanged');
assert.ok(files.every(file => !/khz/i.test(file.filename) && !file.text.includes('Fitted for')), '48 kHz files keep their names and contents');

const { EQ_SAMPLE_RATES, DEFAULT_EQ_SAMPLE_RATE, FIT_BANDS, WEB_FIT_METHODS, fitSampleRate } = lib('fitter-settings');
assert.deepEqual([...EQ_SAMPLE_RATES], [44_100, 48_000, 96_000]);
assert.equal(DEFAULT_EQ_SAMPLE_RATE, 48_000);
for (const old of [undefined, {}, { sampleRate: undefined }, { sampleRate: 0 }, { sampleRate: NaN }, { sampleRate: '96000' }]) assert.equal(fitSampleRate(old), 48_000, 'An EQ without a usable rate was made for 48 kHz');

const error = (filters, rate) => levelMatchedExportFit(raw, target, filters, rate).rms;
for (const rate of EQ_SAMPLE_RATES) {
  for (const method of WEB_FIT_METHODS) for (const bands of FIT_BANDS) {
    // Louder takes far longest. joint-fit-exact compares its filters exactly, so two small fits at the other rates are enough here.
    if (method === 'louder' && (rate === 48_000 || bands > 10)) continue;
    const result = await fitOne(method, bands, rate);
    assert.equal(result.sampleRate, rate, `${method} ${bands} reports its rate`);
    assert.ok(result.filters.length >= 1 && result.filters.length <= bands && result.preamp <= -result.peakBoost);
    assert.ok(result.filters.every(({ hz }) => hz >= 20 && hz < rate / 2));
  }
  if (rate === 48_000) continue;
  for (const name of ['joint-10', 'precise-10', 'precise-20']) {
    const [method, bands] = name.split('-'), refitted = await fitOne(method, Number(bands), rate);
    assert.notDeepEqual(refitted.filters, base[name].filters, `${name} is fitted again, not relabeled`);
    // Preset and Sequential Fit take one pass, so only the closest fits are certain to gain from it.
    if (name !== 'precise-10') assert.ok(error(refitted.filters, rate) < error(base[name].filters, rate), `${name} at ${rate} Hz is closer than the 48 kHz filters played at that rate`);
  }
}
assert.ok(engineRates.length > 0 && EQ_SAMPLE_RATES.every(rate => engineRates.includes(rate)), 'The PEQdB engine is asked for the chosen rate');

// PEQdB can fail on a headphone at 96 kHz. The backup is fitted for the same rate and says why it was used.
engineFails = true;
const backup = await fitOne('peqdb-precise', 10, 96_000);
engineFails = false;
assert.equal(backup.engine, 'legacy');
assert.equal(backup.sampleRate, 96_000);
assert.ok(backup.fallbackReason);
assert.deepEqual(backup.filters, (await fitOne('precise', 10, 96_000)).filters);

// Listening tests keep one design, so their results stay comparable whatever the browser's rate is.
const listening = async sampleRate => (await fit({ ...request('precise', 10, sampleRate), kind: 'shootout' })).results[0].filters;
assert.deepEqual(await listening(96_000), await listening(48_000));

// A generated set uses one rate for its filters, scores and labels.
const { collectEqCandidates } = lib('eq-candidate-core');
const set = await collectEqCandidates(async item => (await fit(item)).results, raw, target, new AbortController().signal, undefined, 'ie', true, undefined, ['precise'], 96_000);
assert.ok(set.length === 2 * FIT_BANDS.length && set.every(item => item.sampleRate === 96_000));

for (const rate of [44_100, 96_000]) {
  const label = `${rate / 1000} kHz`, sampled = { ...variant, ...(await fitOne('joint', 10, rate)) };
  const [text] = buildPlatformEq({ ...apo, contents: 'main', fit: sampled }, 'eq').files;
  assert.equal(text.filename, `eq-${rate / 1000}khz-equalizerapo.txt`);
  assert.ok(text.filename.match(/^[a-z0-9][a-z0-9._-]{0,100}\.(?:csv|txt)$/) && text.text.includes(`# Fitted for ${label}\n`));
  // Formats whose importers have not been confirmed to skip comments only carry the rate in the file name.
  for (const destination of ['qudelix', 'phone-eq', 'soundsource']) for (const file of buildPlatformEq({ ...apo, destination, contents: 'main', fit: sampled }, 'eq').files) {
    assert.ok(file.filename.includes(`-${rate / 1000}khz`) && !file.text.includes('Fitted for'), `${destination} records the rate in its name only`);
  }
  const filters = channel => channelMatchIirPreset(match, 10, undefined, false, channel).channels[0].filters;
  assert.notDeepEqual(filters(rate), filters(48_000), 'Channel Match is fitted for the same rate');
  assert.ok(channelMatchIirText(match, 10, undefined, rate).includes(`# Fitted for ${label}\n`));
  assert.equal(new DataView(channelMatchWav(match, rate)).getUint32(24, true), rate);
  assert.ok(autoMatchFilename('Model', false, 'wav', rate).endsWith(`${rate / 1000}k.wav`));

  const { safeLibraryEq, parseLibraryEq } = lib('music-library-eq');
  const saved = { id: 'a', name: 'EQ', source: 'Test', filters: sampled.filters, preamp: sampled.preamp };
  assert.equal(safeLibraryEq({ ...saved, sampleRate: rate }).sampleRate, rate);
  for (const old of [saved, { ...saved, sampleRate: 12 }, { ...saved, sampleRate: 'x' }]) assert.ok(!('sampleRate' in safeLibraryEq(old)), 'Older EQs stay as they are and read as 48 kHz');
  assert.equal(parseLibraryEq(text.text, 'EQ').sampleRate, rate, 'An exported TXT brings its rate back');
}
assert.equal(lib('music-library-eq').parseLibraryEq(files[0].text, 'EQ').sampleRate, undefined);

// The choice is remembered, and results generated before it existed still open.
const { readEqSampleRate, sampleRateResultKeys } = lib('use-generated-eq-results');
assert.equal(readEqSampleRate(), 48_000);
for (const [value, expected] of [['96000', 96_000], ['44100', 44_100], ['88200', 48_000], ['nonsense', 48_000]]) {
  stored.set('yinyang-eq-sample-rate-v1', value);
  assert.equal(readEqSampleRate(), expected);
}
assert.deepEqual(sampleRateResultKeys('key', 'older', 48_000), ['key', 'older']);
assert.ok(new Set([44_100, 48_000, 96_000].map(rate => sampleRateResultKeys('key', 'older', rate)[0])).size === 3);

// Every export screen offers the choice and records it with the file and the saved EQ.
const read = path => readFileSync(path, 'utf8');
const [editor, quick, shootout, field] = ['site/app/preference-tuning/editor.tsx', 'site/app/preference-tuning/quick-autoeq.tsx', 'site/components/eq-run-exports.tsx', 'site/components/eq-sample-rate-field.tsx'].map(read);
for (const page of [editor, quick, shootout]) assert.match(page, /<EqSampleRateField /);
for (const page of [editor, shootout]) assert.match(page, /sampleRate: ?variant\.sampleRate/);
assert.match(editor, /sampleRate: fitSampleRate\(variant\)/);
assert.match(shootout, /source:"shootout-results",sampleRate:fitSampleRate\(variant\)/);
assert.match(field, /Match the rate your EQ app or device runs at\. Keep 48 kHz if you’re not sure\./);
console.log('EQ sample-rate checks passed.');
