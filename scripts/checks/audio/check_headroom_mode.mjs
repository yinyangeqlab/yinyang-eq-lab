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
const { headroomLimit, limitedTarget, scoringTarget } = await import(load('site/lib/headroom-mode.ts'));
const { createFitRunner } = await import(load('site/lib/autoeq-runner.ts'));
const { buildPlatformEq } = await import(load('site/lib/platform-eq-export.ts'));
const { levelMatchedExportFit } = await import(load('site/lib/preference-finalize.ts'));
const settings = await import(load('site/lib/fitter-settings.ts'));
const { at } = await import(load('site/lib/peqdb-engine.ts'));

const curve = shape => Array.from({ length: 300 }, (_, i) => 20 * 1000 ** (i / 299)).map(hz => [hz, shape(Math.log2(hz / 1000))]);
const flat = curve(() => 0);
/** A measurement with a 5 dB dip at 4 kHz that falls `drop` dB from 10 to 20 kHz. */
const falling = drop => curve(o => -5 * Math.exp(-(((o - 2) / .5) ** 2)) - drop * Math.max(0, o - Math.log2(10)));

// The mode comes from the curves, before anything is fitted.
assert.equal(headroomLimit(flat, [flat]), null);
assert.equal(headroomLimit(falling(9), [flat]), null, 'Up to 10 dB of boost stays in full mode');
const limit = headroomLimit(falling(30), [flat]);
assert.ok(limit > 4 && limit < 5.5, 'The treble limit is the most needed below 10 kHz');
assert.equal(headroomLimit(falling(-30), [flat]), null, 'A treble cut never needs headroom mode');
const lifted = curve(o => 11 * Math.exp(-(((o - 2.5) / .6) ** 2)) + 1.5 * Math.max(0, o - Math.log2(10)));
assert.equal(headroomLimit(flat, [lifted]), null, 'Boost needed below 10 kHz does not choose headroom mode');
const nearly = curve(o => -10 * Math.exp(-(((o - 2) / .5) ** 2)) - 12 * Math.max(0, o - Math.log2(10)));
assert.equal(headroomLimit(nearly, [flat]), null, 'Full mode stays when the limit would save less than 3 dB');
const spike = flat.map(([hz], i) => [hz, i === 290 ? -40 : 0]);
assert.equal(headroomLimit(spike, [flat]), null, 'One narrow notch does not choose the mode');

// Both sides of a pair share one mode and one limit, whichever side needed it.
const dark = curve(o => -40 * Math.max(0, o - Math.log2(10)));
const shared = headroomLimit(falling(30), [flat, dark]);
assert.equal(headroomLimit(falling(30), [dark]), null);
assert.equal(shared, headroomLimit(falling(30), [dark, flat]));
assert.ok(shared >= limit);

const limited = limitedTarget(falling(30), flat, limit);
for (const hz of [20, 200, 1000, 5000, 9999]) assert.ok(Math.abs(at(limited, hz)) < 1e-9, 'Below 10 kHz the target is unchanged');
assert.ok(at(limited, 20000) - at(falling(30), 20000) <= limit + .3);
assert.ok(limited.every(([hz], i) => !i || hz > limited[i - 1][0]), 'Frequencies stay in order');

const engine = () => { throw Error('The PEQdB engine is not part of this check.'); };
const website = createFitRunner(engine, { headroomMode: true }), companion = createFitRunner(engine);
const request = { raw: falling(30), targets: [flat], kind: 'export', bands: 20, method: 'joint', sampleRate: 48000 };
const gain = fit => buildPlatformEq({ destination: 'equalizerapo', model: '5k-plus', contents: 'main', fit, mainLimit: 30 }, 'x').gainAt1kHz[0];
for (const bands of [5, 10, 20]) {
  const { results: [quiet] } = await companion({ ...request, bands });
  const { results: [loud] } = await website({ ...request, bands });
  assert.equal(quiet.engineVersion, settings.jointFitterVersion(bands), 'Installed companion apps keep full mode');
  assert.equal(loud.engineVersion, settings.jointFitterVersion(bands, true));
  assert.ok(settings.isHeadroomFit(loud) && !settings.isHeadroomFit(quiet));
  assert.equal(loud.filters.length, bands);
  assert.ok(gain(loud) > gain(quiet) + 6, `${bands} bands: headroom mode plays louder (${gain(quiet).toFixed(1)} to ${gain(loud).toFixed(1)} dB)`);
  const goal = scoringTarget([loud], request.raw, flat);
  assert.equal(goal.limit, limit);
  assert.ok(levelMatchedExportFit(request.raw, goal.points, loud.filters).rms < levelMatchedExportFit(request.raw, goal.points, quiet.filters).rms);

  // Full mode is exactly the fit from before headroom mode existed, even right after a headroom fit used the solver.
  const ordinary = { ...request, bands, raw: falling(9) };
  const [before, after] = [await companion(ordinary), await website(ordinary)];
  assert.deepEqual(after.results, before.results);
  assert.deepEqual(scoringTarget(after.results, ordinary.raw, flat), { points: flat, limit: null });
}
assert.equal(new Set([5, 10, 20].flatMap(bands => [false, true].map(mode => settings.jointFitterVersion(bands, mode)))).size, 6);

// Votes: a headroom pair is valid and ranked, and its records stay apart from full mode's.
const record = fit => ({ method: fit.method, bands: 20, filterCount: 20, engine: fit.engine, engineVersion: fit.engineVersion, rms: fit.rms, preamp: fit.preamp, sampleRate: 48000 });
const { results: pair } = await website({ ...request, kind: 'shootout', targets: [flat, dark] });
assert.equal(pair[0].engineVersion, settings.HEADROOM_FITTER_VERSION);
assert.equal(pair[1].engineVersion, settings.HEADROOM_FITTER_VERSION, 'The side that did not need headroom mode uses it too');
assert.ok(settings.isJointFitPair(settings.cleanFitMetadata(pair.map(record))));
const cohort = settings.fitterCohort(JSON.stringify({ eqFits: pair.map(record) }));
assert.ok(settings.isJointCohort(cohort.key) && settings.isJointCohort(settings.JOINT_FITTER_COHORT) && !settings.isJointCohort(settings.MAIN_FITTER_COHORT));
assert.notEqual(cohort.key, settings.JOINT_FITTER_COHORT);
assert.equal(cohort.label, 'All-Band Fit (headroom mode) · 20 bands');
const mixed = [record(pair[0]), { ...record(pair[1]), engineVersion: settings.JOINT_FITTER_VERSION }];
assert.throws(() => settings.cleanFitMetadata(mixed), /same fitter configuration/);
assert.equal(settings.isJointFitPair(mixed), false, 'A and B never mix modes');
console.log('PASS headroom mode: chosen from the curves, one mode per pair, louder exports, unchanged full mode and companion fits, separate vote records.');
