// The graph keeps what a drag does not change. Kept and new answers must be the same as adding up every filter. Made-up curves only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const mod = { exports: {} }; cache.set(file, mod.exports);
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, { module: mod, exports: mod.exports, Float32Array, Float64Array, setTimeout, require: id => load(`site/lib/${id.replace(/^(\.|@\/lib)\//, '')}.ts`) });
  return mod.exports;
}
const { eqResponse, filterResponse, tuningResponsePlot } = load('site/lib/eq-response.ts'), { response } = load('site/lib/autoeq.ts');
const same = (a, b, message, limit = 1e-9) => { assert.equal(a.length, b.length, message); a.forEach(([hz, db], i) => assert.ok(hz === b[i][0] && Math.abs(db - b[i][1]) < limit, `${message}: ${hz} Hz ${db} and ${b[i]}`)); };
const total = (filters, hz, rate) => filters.reduce((sum, filter) => sum + response(hz, filter, rate), 0);

// Many low filters at a high rate have numerators far too small to multiply with each other.
for (const [count, rate] of [[36, 192000], [60, 48000], [60, 192000]]) for (const gain of [-20, 20, .1]) {
  const filters = Array.from({ length: count }, (_, i) => ({ type: ['PK', 'LSC', 'HSC'][i % 3], hz: 20 + i / 4, gain, q: .3 + i / 20 })), at = filterResponse(filters, rate);
  for (const hz of [20, 21.5, 30, 100, 1000, 20000]) assert.ok(Math.abs(at(hz) - total(filters, hz, rate)) < 1e-8, `${count} filters at ${rate} Hz, ${hz} Hz: ${at(hz)}`);
}

const curve = seed => Array.from({ length: 240 }, (_, i) => [20 * 1000 ** (i / 239), 6 * Math.sin(i / 17 + seed) + 2 * Math.cos(i / 5 * seed)]);
const raw = curve(1), coarse = curve(1.01), goal = curve(2), fit = Array.from({ length: 20 }, (_, i) => ({ type: 'PK', hz: 30 * 1.36 ** i, gain: i % 2 ? 3 : -4, q: 1 + i / 5 }));
const step = i => [{ type: 'LSC', hz: 105, gain: i / 4, q: .7 }, { type: 'PK', hz: 2800, gain: -i / 5, q: 1 }, { type: 'PK', hz: 1500, gain: -3, q: 12 }];
const plot = (measurement, target, base, added, rate, options, enabled = true) => tuningResponsePlot(measurement, target, base, added, rate, 'shootout', enabled, 75, { preampDb: -4, referenceRaw: coarse, ...options });
// A copied measurement has nothing kept for it, so it is worked out from the beginning.
const fresh = (target, base, added, rate, options, enabled) => plot(raw.map(point => [...point]), target, base, added, rate, options, enabled);
const compare = (a, b, message) => { for (const key of ['raw', 'after', 'target', 'base']) if (a[key] || b[key]) same(a[key], b[key], `${message}, ${key}`, 1e-12); };
for (const rate of [44100, 48000, 192000]) for (const alignPrediction of [false, true]) {
  const start = plot(raw, goal, fit, step(0), rate, { alignPrediction, draft: true });
  for (let i = 1; i < 8; i++) {
    const added = step(i), draft = plot(raw, goal, fit, added, rate, { alignPrediction, draft: true }), full = plot(raw, goal, fit, added, rate, { alignPrediction });
    assert.ok(draft.raw === start.raw && draft.target === start.target && draft.base === start.base, 'the curves without the edits stay the same arrays during a drag');
    compare(full, fresh(goal, fit, added, rate, { alignPrediction }), `step ${i} at ${rate} Hz`);
    const exact = new Map(full.after), known = new Set(full.after.map(([hz]) => hz));
    assert.ok(draft.after.length < full.after.length && draft.after.every(([hz, db]) => known.has(hz) && Math.abs(db - exact.get(hz)) < (alignPrediction ? .01 : 1e-9)), 'each step of a drag shows the exact response on fewer frequencies');
    assert.ok(added.every(filter => known.has(filter.hz)), 'the finished curve includes the center of every edited filter');
    if (!alignPrediction) full.after.forEach(([hz, db], at) => assert.ok(Math.abs(db - full.raw[at][1] + 4 - total([...fit, ...added], hz, rate)) < 1e-9, 'the prediction is the sum of all filters'));
  }
}
// Anything but the edits starts again.
const added = step(3);
compare(plot(raw, coarse, fit, added, 48000), fresh(coarse, fit, added, 48000), 'another target');
compare(plot(raw, goal, fit.slice(1), added, 48000), fresh(goal, fit.slice(1), added, 48000), 'another EQ');
compare(plot(raw, goal, fit.map((filter, i) => i ? filter : { ...filter, gain: 9 }), added, 48000), fresh(goal, fit.map((filter, i) => i ? filter : { ...filter, gain: 9 }), added, 48000), 'one filter changed');
compare(plot(raw, goal, fit, added, 48000, { referenceRaw: goal }), fresh(goal, fit, added, 48000, { referenceRaw: goal }), 'another level reference');
compare(plot(raw, undefined, [], added, 48000), fresh(undefined, [], added, 48000), 'no target');
compare(plot(raw, goal, fit, added, 48000, {}, false), fresh(goal, fit, added, 48000, {}, false), 'EQ off');
const match = { leftPoints: curve(1), rightPoints: curve(1.2) };
const matched = eqResponse(raw, goal, fit, added, 48000, 'shootout', true, { channelMatch: match }), plain = eqResponse(raw, goal, fit, added, 48000);
assert.deepEqual(matched.map(row => row.after), eqResponse(raw.map(point => [...point]), goal, fit, added, 48000, 'shootout', true, { channelMatch: match }).map(row => row.after), 'with Channel Match');
assert.ok(plain.length !== matched.length || plain.some((row, i) => Math.abs(row.after - matched[i].after) > 1e-6), 'Channel Match is not left out after a plot without it');
console.log('PASS kept EQ responses equal new ones, with many low filters, at 192 kHz and during a drag');
