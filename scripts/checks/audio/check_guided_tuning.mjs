// Guided tuning prototype: the pilot filter set, its limits and headroom, the second-pass rules, the local draft,
// and the rule that the saved EQ is the auditioned filter list. Synthetic inputs only; no network, no storage.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

const cache = new Map();
function load(file) {
  file = path.resolve(file); if (cache.has(file)) return cache.get(file);
  const mod = { exports: {} }; cache.set(file, mod.exports);
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, {
    module: mod, exports: mod.exports, Math, Number, Error, JSON, Array, Object, Float32Array, Float64Array,
    require(name) { const resolved = name.startsWith('@/') ? path.resolve('site', name.slice(2)) : path.resolve(path.dirname(file), name); return load(resolved.endsWith('.ts') ? resolved : resolved + '.ts'); },
  });
  return mod.exports;
}
const g = load('site/lib/guided-tuning.ts');
const { presetFilterResponse } = load('site/lib/peq-preset.ts');
const near = (actual, expected, tolerance, label) => assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} is not within ${tolerance} of ${expected}`);
const gains = values => ({ ...g.zeroGains(), ...values });

// The pilot set, exactly as approved in plan revision 2.
assert.deepEqual(JSON.parse(JSON.stringify(g.REGIONS.map(({ key, type, hz, q, min, max }) => [key, type, hz, Number(q.toFixed(4)), min, max]))), [
  ['sub', 'LSC', 50, .7071, -6, 9], ['bass', 'PK', 120, .8, -6, 9], ['mids', 'PK', 600, .7, -4, 4], ['ear', 'PK', 3000, 1.2, -5, 5], ['treble', 'HSC', 7000, .7071, -6, 6],
]);
assert.equal(g.GAIN_STEP, .5);
assert.equal(g.GUIDED_PROTOCOL, 'guided-tune-pilot-2');

// Known overlap: the regions are not separate territories.
near(g.guidedResponse(50, gains({ bass: 9 })), 2.69, .03, 'bass +9 dB at 50 Hz');
near(g.guidedResponse(120, gains({ bass: 9 })), 9, 1e-6, 'bass +9 dB at its centre');
near(g.guidedResponse(77, gains({ sub: 9, bass: -6 })), -2.4, .35, 'sub +9 with bass −6 near 77 Hz');
near(g.guidedResponse(1000, gains({ sub: 9, bass: 9, mids: 4, ear: 5, treble: 6 })), 3.25, .1, 'all five at maximum, at 1 kHz');
assert.equal(g.guidedResponse(1000, g.zeroGains()), 0);
assert.equal(g.guidedFilters(g.zeroGains()).length, 0, 'a region at 0 dB adds no filter');
assert.equal(g.guidedFilters(gains({ ear: -2 })).length, 1);

// A shelf with Q = 1/√2 is the native Web Audio shelf (RBJ slope S = 1), so sound, graph and export agree.
for (const [type, hz] of [['LSC', 50], ['HSC', 7000]]) for (const gain of [-6, 3.5, 9]) for (const at of [20, 50, 200, 3000, 12000]) {
  const A = 10 ** (gain / 40), w = 2 * Math.PI * hz / 48000, c = Math.cos(w), s = Math.sin(w);
  const alpha = s / 2 * Math.SQRT2, k = 2 * Math.sqrt(A) * alpha, sign = type === 'LSC' ? 1 : -1;
  const b = [A * ((A + 1) - sign * (A - 1) * c + k), sign * 2 * A * ((A - 1) - sign * (A + 1) * c), A * ((A + 1) - sign * (A - 1) * c - k)];
  const a = [(A + 1) + sign * (A - 1) * c + k, sign * -2 * ((A - 1) + sign * (A + 1) * c), (A + 1) + sign * (A - 1) * c - k];
  const x = 2 * Math.PI * at / 48000, mag = v => Math.hypot(v[0] + v[1] * Math.cos(x) + v[2] * Math.cos(2 * x), v[1] * Math.sin(x) + v[2] * Math.sin(2 * x));
  near(presetFilterResponse(at, { type, hz, gain, q: Math.SQRT1_2 }, 48000), 20 * Math.log10(mag(b) / mag(a)), 1e-9, `${type} ${gain} dB at ${at} Hz against the slope-1 shelf`);
}

// Fixed headroom covers every allowed setting at every frequency, at each common playback rate.
for (const rate of [44100, 48000, 96000]) {
  const headroom = g.guidedHeadroomDb(rate);
  let seed = 7; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tries = [gains({ sub: 9, bass: 9, mids: 4, ear: 5, treble: 6 }), gains({ sub: 9, bass: 9 }), gains({ sub: -6, bass: -6, mids: -4, ear: -5, treble: -6 })];
  for (let index = 0; index < 300; index++) tries.push(Object.fromEntries(g.REGIONS.map(r => [r.key, g.clampGain(r.key, r.min + random() * (r.max - r.min))])));
  for (const setting of tries) for (const hz of g.frequencyGrid(121)) assert.ok(g.guidedResponse(hz, setting, rate) <= headroom + 1e-9, `headroom ${headroom} dB is exceeded at ${hz} Hz, ${rate} Hz`);
  assert.ok(headroom >= 9.7 && headroom <= 13, `headroom ${headroom} dB is out of the expected range`);
}

// Gains stay on the 0.5 dB grid and inside each region's limits.
assert.equal(g.clampGain('mids', 9), 4); assert.equal(g.clampGain('mids', -9), -4);
assert.equal(g.clampGain('sub', 2.26), 2.5); assert.equal(g.clampGain('sub', NaN), 0);
assert.ok(Object.is(g.clampGain('ear', -.1), 0), 'no negative zero');

// Second pass: 3 dB from the first answer, on a random side that fits; clipped only when neither fits.
assert.deepEqual({ ...g.secondPassStart('bass', 0, () => 0) }, { start: -3, offset: -3, clipped: false });
assert.deepEqual({ ...g.secondPassStart('bass', 0, () => .99) }, { start: 3, offset: 3, clipped: false });
assert.equal(g.secondPassStart('bass', 9, () => .99).start, 6, 'only the lower side fits at the top limit');
assert.equal(g.secondPassStart('bass', -6, () => 0).start, -3, 'only the upper side fits at the bottom limit');
for (const region of g.REGIONS) for (let first = region.min; first <= region.max; first += .5) for (const roll of [0, .5, .99]) {
  const { start, clipped } = g.secondPassStart(region.key, first, () => roll);
  assert.ok(start >= region.min && start <= region.max && start !== first, `${region.key} ${first}: start ${start}`);
  if (!clipped) assert.equal(Math.abs(start - first), g.PASS_TWO_OFFSET_DB);
}
assert.equal(g.farApart(0, 4), false); assert.equal(g.farApart(-1, 3.5), true);
assert.equal(g.midpoint('bass', 1, 2), 1.5); assert.equal(g.midpoint('bass', 1, 1.5), 1.5);

// The adjusted curve is the target at 0 dB at 1 kHz plus the regions.
const target = [[20, 8], [1000, 2], [20000, -4]];
const flat = g.adjustedCurve(target, g.zeroGains());
assert.equal(flat.length, 241); near(g.curveAt(flat, 1000), 0, .01, 'target at 1 kHz'); near(flat[0][1], 6, 1e-9, 'target at 20 Hz');
const tuned = g.adjustedCurve(target, gains({ bass: 9 }));
near(g.curveAt(tuned, 120) - g.curveAt(flat, 120), 9, .05, 'curve change at 120 Hz');

// The saved EQ is the auditioned list: the fit, then the regions in use. An identical list differs by nothing;
// a level-only change is not a shape difference; a real change is reported where it is.
const fit = [{ type: 'PK', hz: 200, gain: -2, q: 1 }, { hz: 5000, gain: 3, q: 2 }];
const exact = g.exactFilters(fit, gains({ sub: 4, treble: -2 }));
assert.equal(exact.length, 4); assert.equal(JSON.stringify(exact[0]), JSON.stringify(fit[0])); assert.notEqual(exact[0], fit[0]);
assert.equal(JSON.stringify(exact.slice(2).map(f => [f.type, f.hz, f.gain])), JSON.stringify([['LSC', 50, 4], ['HSC', 7000, -2]]));
const same = g.shapeDifference(exact, exact); assert.equal(same.maxDb, 0); assert.equal(same.rmsDb, 0);
const moved = g.shapeDifference(exact, [...exact, { type: 'PK', hz: 1000, gain: 3, q: 1.4 }]);
assert.ok(moved.maxDb > 2 && moved.maxDb < 3 && moved.atHz > 900 && moved.atHz < 1100, `difference ${moved.maxDb} dB at ${moved.atHz} Hz`);
const text = g.exactEqText(exact, -5, 'Guided tuning');
assert.match(text, /^# Guided tuning\n# guided-tune-pilot-2\nPreamp: -5\.0 dB\nFilter 1: ON PK Fc 200 Hz Gain -2\.00 dB Q 1\.0000\n/);
assert.match(text, /Filter 3: ON LSC Fc 50 Hz Gain 4\.00 dB Q 0\.7071\n/);

// The local draft: accepted whole, or not at all. A skipped step is not an accepted zero.
const round = (tunedSide, preferred) => ({ tunedSide, preferred });
const fiveTuned = [round('A', 'tuned'), round('B', 'tuned'), round('B', 'tuned'), round('A', 'tuned'), round('A', 'tuned')];
const draft = { protocol: g.GUIDED_PROTOCOL, headphoneType: 'ie', raw: false, measurementId: 'm', targetId: 't', gains: gains({ bass: 2.5 }), step: 6,
  choices: [{ region: 'bass', first: 1, second: 4, kept: 2.5, which: 'between' }], blind: { state: 'chosen', rounds: fiveTuned, differenceLu: .01 },
  attempts: [{ region: 'sub', pass: 1, attempt: 1, start: 0, answer: null, state: 'skipped' }, { region: 'bass', pass: 1, attempt: 1, start: 0, answer: 2.5, state: 'accepted' }] };
const parsed = g.parseDraft(JSON.stringify(draft));
assert.equal(parsed.gains.bass, 2.5); assert.equal(parsed.choices[0].which, 'between'); assert.equal(parsed.blind.rounds.length, 5); assert.equal(parsed.attempts[0].state, 'skipped'); assert.equal(parsed.attempts[0].answer, null);
for (const broken of [{ protocol: 'other' }, { gains: gains({ bass: 2.3 }) }, { gains: gains({ mids: 9 }) }, { step: 12 }, { headphoneType: 'x' }, { attempts: [{ region: 'nope' }] },
  { choices: [{ region: 'bass', first: 1, second: 4, kept: 2.5, which: 'first' }] }, { choices: [{ region: 'bass', first: 1, second: 4, kept: 99, which: 'between' }] }])
  assert.equal(g.parseDraft(JSON.stringify({ ...draft, ...broken })), null, `a draft with ${JSON.stringify(broken)} is refused`);
// A draft made under the earlier rules is not carried over, and a malformed comparison record is dropped, not trusted.
assert.equal(g.parseDraft(JSON.stringify({ ...draft, protocol: 'guided-tune-pilot-1' })), null);
assert.equal(g.parseDraft(JSON.stringify({ ...draft, blind: { state: 'chosen', preferred: 'tuned', tunedSide: 'A' } })).blind, undefined);
assert.equal(g.parseDraft(JSON.stringify({ ...draft, blind: { state: 'chosen', rounds: fiveTuned.slice(0, 3), differenceLu: 0 } })).blind, undefined, 'a finished comparison has every round');
assert.equal(g.parseDraft(JSON.stringify({ ...draft, blind: { state: 'skipped', rounds: fiveTuned.slice(0, 2) } })).blind.rounds.length, 2, 'a comparison stopped early keeps the rounds that were done');
assert.equal(g.parseDraft(JSON.stringify({ ...draft, choices: undefined })).choices.length, 0);

// Which answer was kept, and what five blind rounds can and cannot show.
assert.equal(g.keptWhich(1, 4, 1), 'first'); assert.equal(g.keptWhich(1, 4, 4), 'second'); assert.equal(g.keptWhich(1, 4, 2.5), 'between');
assert.equal(g.BLIND_ROUNDS, 5);
assert.equal(JSON.stringify(g.blindTally([...fiveTuned.slice(0, 3), round('A', 'start'), round('B', 'none')])), JSON.stringify({ tuned: 3, start: 1, none: 1, total: 5 }));
near(g.blindChance(fiveTuned), 2 / 32, 1e-12, 'five of five');
near(g.blindChance(fiveTuned.map(row => ({ ...row, preferred: 'start' }))), 2 / 32, 1e-12, 'five of five the other way');
near(g.blindChance([...fiveTuned.slice(0, 4), round('A', 'start')]), 12 / 32, 1e-12, 'four of five');
near(g.blindChance([...fiveTuned.slice(0, 4), round('A', 'none')]), 2 / 16, 1e-12, 'four decided rounds, all one way');
assert.equal(g.blindChance([round('A', 'none')]), 1); assert.equal(g.blindChance([...fiveTuned.slice(0, 3), round('A', 'start'), round('B', 'start')]), 1);
assert.equal(g.parseDraft(null), null); assert.equal(g.parseDraft('{'), null);

// The prototype collects nothing and stays out of device Sync and the existing editor.
const screens = ['guided-tuning.tsx', 'guided-graph.tsx', 'page.tsx'].map(name => fs.readFileSync(`site/app/preference-tuning/guided/${name}`, 'utf8')).join('\n')
  + fs.readFileSync('site/lib/guided-tuning-audio.ts', 'utf8') + fs.readFileSync('site/lib/guided-tuning.ts', 'utf8');
assert.deepEqual([...screens.matchAll(/fetch\(([^)]*)\)/g)].map(match => match[1]), ['"/api/targets"', 'track.fileUrl'], 'the only requests are reading targets and reading the chosen track');
assert.doesNotMatch(screens, /method:\s*["'](POST|PUT|PATCH|DELETE)|sendBeacon|preference-exports|useConsentPrompt/);
assert.doesNotMatch(fs.readFileSync('site/lib/browser-sync.mjs', 'utf8'), /guided-tuning-draft/, 'the guided draft is not in device Sync');
// Nothing that identifies a side reaches the page before the choice: the two tiles are only "A" and "B".
const compare = screens.slice(screens.indexOf('function Compare('), screens.indexOf('function Result('));
assert.doesNotMatch(compare.slice(compare.indexOf('return <main')), /tunedSide|hiding|data-/, 'the comparison markup never names the tuned side');
assert.match(compare, /getRandomValues\(new Uint8Array\(BLIND_ROUNDS\)\)/, 'each round draws its own letter');
assert.match(compare, /disabled=\{!both\}/, 'the choice is locked until both sides are heard');
assert.match(compare, /setRounds\(done\); setHeardSides\(\[false, false\]\)/, 'every round has to be heard again before its choice unlocks');
// The graph is the control: each region's handle sits where the region does most of its work, drags in half-dB
// steps inside its limits, and can be moved from the keyboard. Nothing is hidden in either pass.
for (const region of g.REGIONS) {
  const hz = g.HANDLE_HZ[region.key];
  assert.ok(region.type === 'PK' ? hz === region.hz : region.type === 'LSC' ? hz < region.hz : hz > region.hz, `${region.key} handle is on the working side`);
  assert.ok(g.handleChange(region.key, region.max) >= .85 * region.max && g.handleChange(region.key, region.min) <= .85 * region.min, `${region.key} handle moves nearly the whole setting`);
  assert.equal(g.handleChange(region.key, 0), 0);
  for (let gain = region.min; gain <= region.max; gain += g.GAIN_STEP) assert.equal(g.gainForHandle(region.key, g.handleChange(region.key, gain)), gain, `${region.key} ${gain} dB round trip`);
  assert.equal(g.gainForHandle(region.key, 40), region.max); assert.equal(g.gainForHandle(region.key, -40), region.min);
  assert.equal(g.gainForHandle(region.key, g.handleChange(region.key, 1) + .1), 1, 'a drag lands on the nearest half-dB step');
}
const graph = fs.readFileSync('site/app/preference-tuning/guided/guided-graph.tsx', 'utf8');
assert.match(graph, /role="slider" tabIndex=\{0\}[^>]*aria-orientation="vertical"\s+aria-valuemin=\{region\.min\} aria-valuemax=\{region\.max\} aria-valuenow=/, 'the handle is a slider to assistive technology');
for (const key of ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']) assert.match(graph, new RegExp(`${key}: `), `${key} moves the handle`);
assert.match(graph, /event\.shiftKey && event\.key\.startsWith\("Arrow"\)/, 'Shift with an arrow takes the larger step');
assert.match(graph, /r=\{52\} className="gt-handle-reach"/, 'the handle can be grabbed with a finger at 320 px (52 of 640 units is 46 px across there)');
assert.match(screens, /Arrow keys move it 0\.5 dB, or 2 dB with Shift\./, 'the keyboard step is stated');
assert.match(graph, /setPointerCapture/); assert.match(graph, /role=\{onGain \? "group" : "img"\}/, 'the handle is reachable inside the drawing');
assert.match(graph, /<path d=\{path\(tuned\)\} className="gt-line-tuned"\/>/, 'the tuned curve is always drawn');
assert.doesNotMatch(graph + screens, /hideTuning|By ear/, 'neither pass hides the number or the curve');
assert.match(screens, /onGain=\{options \? undefined : setGain\}/, 'the handle is fixed while choosing which answer to keep');
const regionScreen = screens.slice(screens.indexOf('/* ── One region ── */'), screens.indexOf('/* ── Blind comparison ── */'));
assert.doesNotMatch(regionScreen, /type="range"/, 'no separate slider on a region step');
assert.match(regionScreen, /disabled=\{value === 0\} onClick=\{\(\) => setGain\(0\)\}>Reset</, 'a region can be put back to the starting sound');
assert.match(regionScreen, /<GainEntry name=\{region\.name\} min=\{region\.min\} max=\{region\.max\}/, 'the level can be typed');
assert.match(screens, /Math\.round\(Math\.max\(min, Math\.min\(max, typed\)\) \/ GAIN_STEP\) \* GAIN_STEP/, 'a typed level snaps to a half-dB step inside the limits');
assert.match(regionScreen, /aria-label=\{`Less \$\{region\.name\.toLowerCase\(\)\}`\}[\s\S]*aria-label=\{`More /, 'minus and plus stay for half-dB steps');
// Restraint: grouping is by heading, spacing and a hairline. The only card is the prompt to continue an earlier run.
assert.equal(screens.match(/<Surface/g).length, 1, 'one card in the whole flow');
assert.match(screens, /<Surface className="gt-card"><h2>Continue your last run\?<\/h2>/);

// The Tune menu lists the guided page right after Personal EQ tuning, and the page has its own share entry.
const nav = fs.readFileSync('site/lib/site-nav.ts', 'utf8');
assert.match(nav, /\{ label: "Personal EQ tuning", href: "\/preference-tuning" \},\s*\{ label: "Guided tuning", href: "\/preference-tuning\/guided" \},/, 'the Tune menu links to guided tuning');
assert.match(fs.readFileSync('site/lib/share-pages.mjs', 'utf8'), /path: "\/preference-tuning\/guided", slug: "private"/, 'the guided page keeps its neutral share card');
console.log('guided tuning: pilot filters, headroom, second pass, draft and exact-result checks passed');
