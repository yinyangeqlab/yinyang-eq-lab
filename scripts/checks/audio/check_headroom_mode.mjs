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
const { buildPlatformEq, exportPeakDb } = await import(load('site/lib/platform-eq-export.ts'));
const { levelMatchedExportFit } = await import(load('site/lib/preference-finalize.ts'));
const settings = await import(load('site/lib/fitter-settings.ts'));
const { at, fitGrid } = await import(load('site/lib/peqdb-engine.ts'));
const { response } = await import(load('site/lib/autoeq.ts'));
const { fitJointEq } = await import(load('site/lib/joint-fit.ts'));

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
const website = createFitRunner(engine, { website: true }), companion = createFitRunner(engine);
const request = { raw: falling(30), targets: [flat], kind: 'export', bands: 20, method: 'joint', sampleRate: 48000 };
const gain = fit => buildPlatformEq({ destination: 'equalizerapo', model: '5k-plus', contents: 'main', fit, mainLimit: 30 }, 'x').loudness[0];
for (const bands of [5, 10, 20]) {
  const { results: [quiet] } = await companion({ ...request, bands });
  const { results: [loud] } = await website({ ...request, bands });
  assert.equal(quiet.engineVersion, settings.jointFitterVersion(bands, 'original'), 'Installed companion apps keep the original fits');
  assert.equal(loud.engineVersion, settings.jointFitterVersion(bands, 'headroom'));
  assert.ok(settings.isHeadroomFit(loud) && !settings.isHeadroomFit(quiet));
  assert.equal(loud.filters.length, bands);
  assert.ok(gain(loud) > gain(quiet) + 6, `${bands} bands: headroom mode plays louder (${gain(quiet).toFixed(1)} to ${gain(loud).toFixed(1)} dB)`);
  const goal = scoringTarget([loud], request.raw, flat);
  assert.equal(goal.limit, limit);
  assert.ok(levelMatchedExportFit(request.raw, goal.points, loud.filters).rms < levelMatchedExportFit(request.raw, goal.points, quiet.filters).rms);

  // Full mode gives the original filters when they hide no boost, even right after a headroom fit used the solver.
  const ordinary = { ...request, bands, raw: falling(0) };
  const [before, after] = [await companion(ordinary), await website(ordinary)];
  assert.deepEqual(after.results.map(fit => fit.filters), before.results.map(fit => fit.filters));
  assert.equal(after.results[0].engineVersion, settings.jointFitterVersion(bands));
  assert.deepEqual(scoringTarget(after.results, ordinary.raw, flat), { points: flat, limit: null });
}
assert.equal(new Set([5, 10, 20].flatMap(bands => ['full', 'headroom', 'original'].map(mode => settings.jointFitterVersion(bands, mode)))).size, 9);
assert.equal(settings.ORIGINAL_JOINT_VERSION, 'yinyang-joint-fit-v1', 'Votes made before the change keep the version they were saved with');

// Fits are scored from 20 Hz to 20 kHz, so an original fit could keep boosting below that and need a much lower preamp.
const bassy = { ...request, raw: curve(o => -10 * Math.log10(1 + (35 / (1000 * 2 ** o)) ** 4)), targets: [curve(o => 5 / (1 + Math.exp((o + 3.2) * 2)))] };
const room = ({ filters }) => exportPeakDb({ preampDb: 0, filters });
const audible = ({ filters }) => Math.max(...fitGrid.map(hz => filters.reduce((sum, filter) => sum + response(hz, filter, 48000), 0)));
const error = ({ filters }) => levelMatchedExportFit(bassy.raw, bassy.targets[0], filters).rms;
for (const bands of [10, 20]) {
  const { results: [original] } = await companion({ ...bassy, bands }), { results: [current] } = await website({ ...bassy, bands });
  assert.ok(room(original) - audible(original) > 6, `${bands} bands: the original fit hides boost nobody hears`);
  assert.ok(room(current) - audible(current) < 1.5, `${bands} bands: the preamp only makes room for audible boost`);
  assert.ok(gain(current) > gain(original) + 6 && error(current) < error(original) + .01, `${bands} bands: louder, and as close to the target`);
  assert.equal(current.filters.length, bands);
  assert.equal(current.engineVersion, settings.jointFitterVersion(bands));
}

// Two cutting shelves can leave an original fit below 0 dB everywhere. Rewriting one as the opposite shelf raises it and keeps the sound.
const spaced = levels => levels.map((db, i) => [Math.round(20 * 1000 ** (i / (levels.length - 1))), db]);
const sunk = { ...request, bands: 10, raw: spaced([0, 0, 1, 2, 2, 0, -2, -2, 0, -2, -11, 8, -5]) };
const { results: [low] } = await companion(sunk), { results: [raised] } = await website(sunk);
const total = ({ filters }, hz) => filters.reduce((sum, filter) => sum + response(hz, filter, 48000), 0);
const sweep = Array.from({ length: 400 }, (_, i) => 20000 ** (i / 399));
assert.ok(Math.max(...sweep.map(hz => total(low, hz))) < -5, 'The original fit turns every frequency down');
assert.ok(Math.max(...sweep.map(hz => total(raised, hz))) > 0);
const shelf = low.filters.findIndex((filter, i) => filter.type !== raised.filters[i].type), { type, gain: cut, ...place } = low.filters[shelf];
assert.deepEqual(raised.filters, low.filters.with(shelf, { type: type === 'LSC' ? 'HSC' : 'LSC', ...place, gain: -cut }), 'Only one shelf is rewritten');
for (const hz of sweep) assert.ok(Math.abs(total(raised, hz) - total(low, hz) + cut) < 1e-6, 'Every frequency rises by the same amount');
assert.ok(gain(raised) > gain(low) + 3 && Math.abs(raised.rms - low.rms) < 1e-9, 'The download plays louder, exactly as close to the target');
// Without that, a fit that only cuts what people hear can still boost below it, which takes the same room.
const edge = { ...request, raw: spaced([-13, -7, -2, -2, -6, 0, -1, 1, -5]) };
const { results: [wide] } = await companion(edge), { results: [held] } = await website(edge);
assert.ok(room(held) - audible(held) < 1.5 && gain(held) > gain(wide) + 5 && held.rms < wide.rms + .02);
// When trimming all of that boost would cost too much accuracy, part of it goes.
const costly = { ...request, bands: 10, raw: spaced([-13, -10, -5, 0, -2, 3, -4, -4, -4, -3, 1, -4, -2, 4, -13, -9, -15]) };
const { results: [untrimmed] } = await companion(costly), { results: [partly] } = await website(costly);
assert.ok(room(untrimmed) - audible(untrimmed) > 3 && room(partly) - audible(partly) > 1.5, 'Some of the boost stays');
assert.ok(gain(partly) > gain(untrimmed) + 1 && partly.rms < untrimmed.rms + .05);

// Votes: a headroom pair is valid and ranked, and its records stay apart from full mode's.
const record = fit => ({ method: fit.method, bands: 20, filterCount: 20, engine: fit.engine, engineVersion: fit.engineVersion, rms: fit.rms, preamp: fit.preamp, sampleRate: 48000 });
const { results: pair } = await website({ ...request, kind: 'shootout', targets: [flat, dark] });
assert.equal(pair[0].engineVersion, settings.HEADROOM_FITTER_VERSION);
assert.equal(pair[1].engineVersion, settings.HEADROOM_FITTER_VERSION, 'The side that did not need headroom mode uses it too');
assert.ok(settings.isJointFitPair(settings.cleanFitMetadata(pair.map(record))));
// A is the first target and B the second, both under the one treble limit of the pair.
const uplift = curve(o => 5 * Math.exp(-(((o - 2) / .5) ** 2))), sides = [flat, uplift], together = headroomLimit(falling(30), sides);
assert.ok(headroomLimit(falling(30), [uplift]) > together + .5 || headroomLimit(falling(30), [flat]) < together - .5, 'Each side alone would get another limit');
const { results: limitedPair } = await website({ ...request, kind: 'shootout', bands: 10, targets: sides });
sides.forEach((target, i) => assert.deepEqual(limitedPair[i].filters, fitJointEq(falling(30), limitedTarget(falling(30), target, together), 48000, 10, 'headroom'), `${'AB'[i]} is fitted to its own target under the shared limit`));
const plain = curve(o => 3 * Math.sin(o)), bass = curve(o => o < -2 ? 6 : 0), full = { ...request, raw: plain, bands: 10, kind: 'shootout' };
const { results: fullPair } = await website({ ...full, targets: [bass, flat] });
assert.notDeepEqual(fullPair[0].filters, fullPair[1].filters);
for (const [i, target] of [bass, flat].entries()) assert.deepEqual(fullPair[i].filters, (await website({ ...full, targets: [target] })).results[0].filters, `${'AB'[i]} belongs to its own target`);
// A comparison leaves 1 dB above the highest boost, a download half a dB.
const reserved = (fit, db) => assert.equal(fit.preamp, -Math.ceil((Math.max(0, fit.peakBoost) + db) * 10) / 10, `${db} dB stay free above the highest boost`);
for (const fit of [...limitedPair, ...fullPair]) reserved(fit, 1);
reserved((await website({ ...full, kind: 'export', targets: [bass] })).results[0], .5);
const cohort = settings.fitterCohort(JSON.stringify({ eqFits: pair.map(record) }));
assert.ok(settings.isJointCohort(cohort.key) && settings.isJointCohort(settings.JOINT_FITTER_COHORT) && settings.isJointCohort('joint:20:joint:yinyang-joint-fit-v1') && !settings.isJointCohort(settings.MAIN_FITTER_COHORT));
assert.notEqual(cohort.key, settings.JOINT_FITTER_COHORT);
assert.equal(cohort.label, 'All-Band Fit (headroom mode) · 20 bands');
const mixed = [record(pair[0]), { ...record(pair[1]), engineVersion: settings.JOINT_FITTER_VERSION }];
assert.throws(() => settings.cleanFitMetadata(mixed), /same fitter configuration/);
assert.equal(settings.isJointFitPair(mixed), false, 'A and B never mix modes');
const earlier = { ...record(pair[0]), engineVersion: settings.ORIGINAL_JOINT_VERSION };
assert.ok(settings.isJointFitPair(settings.cleanFitMetadata([earlier, earlier])), 'Votes saved with the original fitter still count');
console.log('PASS headroom mode: chosen from the curves, one mode per pair, louder exports, no hidden boost below 20 Hz, unchanged companion fits, separate vote records.');
