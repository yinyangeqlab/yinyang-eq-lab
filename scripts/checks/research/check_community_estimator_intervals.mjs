// Uncertainty intervals for the primary and matched Community estimators (Codex review 2026-12-11, finding 5).
// Raw estimates and the registered radii are unchanged; intervals never have reversed endpoints, and the state
// labels describe computed overlap rather than assuming it. Pure synthetic fixtures.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function load(file, deps = {}) { const exports = {}; vm.runInNewContext(ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, require: n => { assert.ok(n in deps, n); return deps[n]; } }); return exports; }
const estimator = load('site/lib/community-estimator.ts'), method = load('site/lib/community-method.ts'), rig = load('site/lib/reference-rig.ts');
const v2 = load('site/lib/community-v2-analyses.ts', { '@/lib/community-estimator': estimator, '@/lib/community-method': method, '@/lib/reference-rig': rig });
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);

// The reproduction: four curves, 50 accounts each choosing A over B in all ten draws.
const ids = ['a', 'b', 'c', 'd'];
const blocks = Array.from({ length: 50 }, (_, i) => ({ id: 'blk' + i, subject: 's' + i, createdAt: 0, trials: Array.from({ length: 10 }, (_, j) => ({ id: i + '-' + j, pairIndex: 0, probability: 1 / 6, a: 'a', b: 'b', result: 'a' })) }));
const radius = 2 * Math.sqrt(Math.log(160) / 100);
const primary = estimator.communityEstimate(ids, blocks).rows[0];
const catalog = { id: 'c', method: method.COMMUNITY_METHOD, month: '2026-12', listenerType: 'ie', listenerRig: '711', curves: ids.map(id => ({ id, type: 'ie', rig: '711' })), blocks };
const matchedAll = v2.matchedAnalysis(catalog, 'type'), matched = matchedAll.rows[0];
for (const [name, row] of [['primary', primary], ['matched', matched]]) {
  close(row.score, 2, `${name}: the registered raw estimate is kept, not capped`);
  close(row.rawLower, 2 - radius, `${name}: raw lower endpoint`); close(row.rawUpper, 2 + radius, `${name}: raw upper endpoint`);
  assert.equal(row.emptyIntersection, true, `${name}: the raw interval misses [0, 1]`);
  assert.deepEqual([row.lower, row.upper], [null, null], `${name}: an empty intersection has no statistical bounds (r2 showed [0, 1]; r1 [1.5494, 1])`);
  assert.deepEqual([row.displayLower, row.displayUpper], [0, 1], `${name}: the [0, 1] fallback is for drawing only`);
  assert.equal(row.state, 'out-of-range-estimate', `${name}: flagged as out of range`);
}
assert.equal(matchedAll.state, 'out-of-range-estimate', 'The matched catalog state shows the out-of-range row (was overlapping-uncertainty)');
close(matchedAll.radius, radius, 'The matched radius is the registered one');
console.log('PASS reproduction: K = 4, 50 accounts all choosing A over B: raw estimate 2 kept, raw interval', (2 - radius).toFixed(4), 'to', (2 + radius).toFixed(4), ', empty (no bounds; drawn as [0, 1] only), out-of-range in both estimators.');

// The shared helper on its own.
const bi = estimator.boundedInterval;
{ const r = bi(1.2, 0.45); close(r.lower, 0.75, 'Partly out of range: the intersection is kept'); close(r.rawUpper, 1.65, 'raw upper'); assert.deepEqual([r.upper, r.emptyIntersection, r.displayUpper], [1, false, 1]); close(r.displayLower, 0.75, 'display follows a non-empty interval'); }
{ const r = bi(-0.6, 0.45); close(r.rawLower, -1.05, 'raw lower'); close(r.rawUpper, -0.15, 'raw upper'); assert.deepEqual([r.lower, r.upper, r.emptyIntersection, r.displayLower, r.displayUpper], [null, null, true, 0, 1], 'Wholly below 0: empty, drawn as [0, 1] only'); }
assert.deepEqual(JSON.parse(JSON.stringify(bi(null, 0.2))), { score: null, lower: 0, upper: 1, rawLower: null, rawUpper: null, emptyIntersection: false, displayLower: 0, displayUpper: 1 });
assert.deepEqual(JSON.parse(JSON.stringify(bi(0.5, Infinity))), { score: 0.5, lower: 0, upper: 1, rawLower: null, rawUpper: null, emptyIntersection: false, displayLower: 0, displayUpper: 1 }, 'No evidence radius: full range, no raw endpoints');

// Overlap is computed, not assumed.
const states = estimator.uncertaintyStates;
assert.deepEqual(states([{ score: 0.9, lower: 0.8, upper: 1 }, { score: 0.1, lower: 0, upper: 0.2 }], 0.1), ['no-overlap', 'no-overlap']);
assert.deepEqual(states([{ score: 0.6, lower: 0.5, upper: 0.7 }, { score: 0.4, lower: 0.3, upper: 0.5 }], 0.1), ['overlapping-uncertainty', 'overlapping-uncertainty'], 'Touching endpoints overlap');
assert.deepEqual(states([{ score: 0.5, lower: 0, upper: 1 }, { score: 0.5, lower: 0, upper: 1 }], 0.5), ['inconclusive', 'inconclusive']);
// An empty interval never establishes overlap (r3, Codex R2): it is not comparable.
assert.deepEqual(states([{ score: 1.3, lower: null, upper: null, emptyIntersection: true }, { score: 0.9, lower: 0.8, upper: 1, emptyIntersection: false }, { score: 0.1, lower: 0, upper: 0.2, emptyIntersection: false }], 0.1), ['out-of-range-estimate', 'comparison-indeterminate', 'comparison-indeterminate']);
assert.deepEqual(states([{ score: 1.3, lower: null, upper: null, emptyIntersection: true }, { score: 0.6, lower: 0.5, upper: 0.7, emptyIntersection: false }, { score: 0.4, lower: 0.3, upper: 0.5, emptyIntersection: false }], 0.1), ['out-of-range-estimate', 'overlapping-uncertainty', 'overlapping-uncertainty'], 'Real overlap among comparable rows is still overlap');
// Two curves, 200 accounts all preferring a: a = 1 and b = 0 with radius sqrt(ln 80 / 400) ~ 0.105.
const two = Array.from({ length: 200 }, (_, i) => ({ id: 'x' + i, subject: 'x' + i, createdAt: 0, trials: Array.from({ length: 10 }, (_, j) => ({ id: i + '/' + j, pairIndex: 0, probability: 1, a: 'a', b: 'b', result: 'a' })) }));
assert.deepEqual(estimator.communityEstimate(['a', 'b'], two).rows.map(r => r.state), ['no-overlap', 'no-overlap'], 'Separated intervals are labelled as such, without an ordering claim');
console.log('PASS shared helper: partial and empty intersections, no evidence, computed overlap, touching endpoints, inconclusive radius.');

// Codex R2 reproduction: six curves, 500 blocks. A scores 1.32 (empty), B-E reach about 0.402, F starts at 0.738.
{
  const six = ['A', 'B', 'C', 'D', 'E', 'F'], pairs6 = []; for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) pairs6.push([six[a], six[b]]);
  const out = []; let n = 0;
  const add = (count, x, y, res) => { for (let i = 0; i < count; i++) { const k = n++; out.push({ id: 'x' + k, subject: 'x' + k, createdAt: 0, trials: Array.from({ length: 10 }, (_, j) => ({ id: k + ':' + j, pairIndex: pairs6.findIndex(p => p[0] === x && p[1] === y), probability: 1 / 15, a: x, b: y, result: res })) }); } };
  add(220, 'A', 'F', 'a'); for (const c of ['B', 'C', 'D', 'E']) add(30, c, 'F', 'a'); add(160, 'A', 'F', 'b');
  const cat6 = { ...catalog, curves: six.map(id => ({ id, type: 'ie', rig: '711' })), blocks: out };
  for (const [name, rows] of [['primary', estimator.communityEstimate(six, out).rows], ['matched', v2.matchedAnalysis(cat6, 'type').rows]]) {
    const by = Object.fromEntries(rows.map(r => [r.id, r]));
    close(by.A.score, 1.32, `${name}: raw A`); assert.equal(by.A.emptyIntersection, true); assert.equal(by.A.state, 'out-of-range-estimate');
    close(by.F.lower, 1 - 3 * Math.sqrt(Math.log(12 / 0.05) / 1000) + 0.96 - 1, `${name}: F lower`);
    assert.ok(by.B.upper < by.F.lower, `${name}: B-E end below F's lower bound`);
    assert.equal(by.F.state, 'comparison-indeterminate', `${name}: F is not overlapping because of A's fallback (was overlapping-uncertainty)`);
    for (const c of ['B', 'C', 'D', 'E']) assert.equal(by[c].state, 'overlapping-uncertainty', `${name}: ${c} genuinely overlaps the others`);
  }
  assert.equal(v2.matchedAnalysis(cat6, 'type').state, 'out-of-range-estimate');
}
console.log('PASS Codex six-curve case: A 1.32 empty; F (lower 0.738) is comparison-indeterminate in both estimators, not overlapping via a [0, 1] fallback; B-E overlap each other.');

// Property: seeded random synthetic data never yields reversed endpoints in either estimator.
function rng(seed) { let x = seed >>> 0; return () => { x = (x + 0x6D2B79F5) >>> 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pairs = []; for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) pairs.push([ids[a], ids[b]]);
let checked = 0, empties = 0;
for (let seed = 1; seed <= 300; seed++) {
  const random = rng(seed), n = 1 + Math.floor(random() * 60), lean = random();
  const sample = Array.from({ length: n }, (_, i) => ({ id: 'r' + i, subject: 'r' + i, createdAt: 0, trials: Array.from({ length: 10 }, (_, j) => { const p = Math.floor(random() * (random() < lean ? 1 : 6)); return { id: `${i}.${j}`, pairIndex: p, probability: 1 / 6, a: pairs[p][0], b: pairs[p][1], result: random() < lean ? 'a' : random() < 0.1 ? 'tie' : 'b' }; }) }));
  const rows = [...estimator.communityEstimate(ids, sample).rows, ...v2.matchedAnalysis({ ...catalog, blocks: sample }, 'type').rows];
  for (const row of rows) {
    if (row.emptyIntersection) assert.deepEqual([row.lower, row.upper], [null, null], `seed ${seed}: empty has no bounds`);
    else assert.ok(row.lower <= row.upper && row.lower >= 0 && row.upper <= 1, `seed ${seed}: ${row.lower} <= ${row.upper}`);
    assert.ok(row.displayLower <= row.displayUpper, `seed ${seed}: display fallback ordered`);
    if (row.score !== null && Number.isFinite(row.rawLower)) { assert.ok(row.rawLower <= row.score && row.score <= row.rawUpper); if (row.emptyIntersection) { empties++; assert.ok(row.score < 0 || row.score > 1); } }
    checked++;
  }
}
assert.ok(empties > 0, 'The property run includes empty intersections');
console.log(`PASS ${checked} seeded rows across both estimators: no reversed endpoints; ${empties} empty intersections, all from out-of-range estimates.`);
