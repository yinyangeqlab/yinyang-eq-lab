// Headphones, targets and files follow the listener between Graph Viewer and the EQ tools, in this tab only. Synthetic data only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ resolve(specifier, context, next) { return next(specifier.startsWith('@/') ? new URL(`../../../site/${specifier.slice(2)}.ts`, import.meta.url).href : /^\.\.?\//.test(specifier) && !/\.[a-z]+$/.test(specifier) ? `${specifier}.ts` : specifier, context); } });
const kept = new Map(), local = new Map();
const storage = map => ({ getItem: key => map.get(key) ?? null, setItem: (key, value) => { if (map.full) throw Error('Full'); map.set(key, value); }, removeItem: key => { map.delete(key); } });
globalThis.sessionStorage = storage(kept); globalThis.localStorage = storage(local);
globalThis.window = { localStorage };
const setup = await import('../../../site/lib/shared-setup.ts');
const { curveMeasurement, curveTarget, headphoneCurve, placeSetup } = await import('../../../site/lib/graph-setup.ts');
const { fileSide, pairedMeasurement, singleMeasurement } = await import('../../../site/lib/file-measurement.ts');
const { addCurves, MAX_CURVES, sideCurves } = await import('../../../site/lib/graph-list.ts');
const { packGraph, unpackGraph } = await import('../../../site/lib/graph-session.ts');
const { removeSavedMeasurement } = await import('../../../site/lib/saved-measurements.ts');
const { measurementChannelMatch } = await import('../../../site/lib/music-library-eq.ts');
const memory = await import('../../../site/lib/tab-memory.ts');
const grid = Array.from({ length: 200 }, (_, i) => 20 * 1000 ** (i / 199)), curve = level => grid.map(hz => [hz, level(hz)]);
const at1k = points => points.reduce((best, row) => Math.abs(row[0] - 1000) < Math.abs(best[0] - 1000) ? row : best)[1];
const headphone = (id, name = id) => ({ id, name, device: name, type: 'oe', rig: 'Synthetic', fit: '', notes: '', source: `fixture-${id}`, origin: 'saved', points: curve(hz => Math.log2(hz / 1000)), createdAt: 1 });
const target = (id, points = curve(() => 0)) => ({ id, name: `Target ${id}`, creator: 'Fixture', points });

// 1. The last choice reaches every other tool once, names where it came from, and never comes back to the tool that made it.
assert.equal(setup.currentSetup(), null); assert.equal(setup.newSetup('quick'), null);
setup.shareSetup('graph', { headphone: headphone('a') });
setup.shareSetup('graph', { target: target('t') });
for (const tool of ['quick', 'advanced', 'guided', 'finder', 'library']) {
  const found = setup.newSetup(tool);
  assert.deepEqual([found.headphone.id, found.target.id, found.from], ['a', 't', 'Graph Viewer'], tool);
  setup.setupSeen(tool); assert.equal(setup.newSetup(tool), null, `${tool} is told once`);
}
assert.equal(setup.newSetup('graph'), null);
setup.shareSetup('quick', { headphone: headphone('b') });
assert.deepEqual([setup.newSetup('graph').headphone.id, setup.newSetup('graph').target], ['b', undefined], 'only what is new');
assert.equal(setup.currentSetup().from, 'Quick AutoEQ and Graph Viewer');
assert.equal(setup.setupChanges(setup.currentSetup(), headphone('b'), '').from, 'Graph Viewer', 'only the tool that changed something is named');
setup.setupSeen('quick'); assert.equal(setup.newSetup('quick-result').target.id, 't', 'a finished Quick AutoEQ still offers what its form has taken');
assert.equal(setup.newSetup('quick-result').headphone, undefined, 'but not its own choice');
setup.setupSeen('quick-result'); assert.equal(setup.newSetup('quick-result'), null);
setup.shareSetup('advanced', { headphone: headphone('b') });
assert.equal(setup.newSetup('advanced'), null, 'choosing what is in use is not news');
assert.equal(setup.newSetup('finder').from, 'Quick AutoEQ');
setup.shareSetup('advanced', { headphone: null });
assert.equal(setup.currentSetup().headphone, undefined, 'headphones taken away are not carried');
assert.equal(setup.currentSetup().target.id, 't');

// 2. A tool is only offered what it doesn't already have. A catalog measurement imported twice is the same headphones.
const imported = id => ({ ...headphone(id, 'Catalog'), origin: 'imported', source: 'https://example.test/a' });
assert.ok(setup.sameHeadphone(imported('x'), imported('y'))); assert.ok(!setup.sameHeadphone(headphone('x', 'Same'), headphone('y', 'Same')));
const both = { headphone: imported('x'), target: target('t'), from: 'Graph Viewer' };
assert.equal(setup.setupChanges(both, imported('y'), 't'), null);
assert.equal(setup.setupChanges(both, imported('y'), setup.importedTargetId(both.target.points)), null, 'a target file kept by Advanced Tuning is the same target');
assert.equal(setup.setupNames(setup.setupChanges(both, imported('y'), '')), 'Target t');
assert.equal(setup.setupNames(setup.setupChanges(both, null, '')), 'Catalog and Target t');

// 3. A headphone removed from this browser is not carried on.
local.set('target-lab-measurements', JSON.stringify([headphone('gone')])); setup.shareSetup('quick', { headphone: headphone('gone') });
assert.ok(removeSavedMeasurement('gone')); assert.equal(setup.currentSetup().headphone, undefined);

// 4. Broken or unknown kept data is ignored, and a full browser keeps nothing rather than something old.
for (const text of ['', '{', 'null', '[]', '{"turn":"1","seen":{}}', '{"turn":1,"seen":{},"headphone":{"row":{"id":1}}}', '{"turn":2,"seen":{},"target":{"row":{"id":"t","name":"T"}}}']) {
  kept.set(memory.SETUP_SESSION_KEY, text); assert.equal(setup.currentSetup(), null, text);
}
setup.shareSetup('quick', { target: target('t') }); kept.full = true; setup.shareSetup('quick', { target: target('u') }); kept.full = false;
assert.equal(setup.currentSetup(), null);

// 5. An opened file becomes the measurement the same file gives in Quick AutoEQ: both sides, their level difference and the channel match.
assert.deepEqual(['Model L', 'model_right', 'EM6L-R', 'Moondrop L7', 'Left'].map(name => fileSide(name)), [{ side: 'left', base: 'Model' }, { side: 'right', base: 'model' }, { side: 'right', base: 'EM6L' }, null, null]);
const left = curve(hz => 3 + 2 * Math.sin(Math.log(hz))), right = curve(hz => -1 + 2 * Math.cos(Math.log(hz)));
const direct = pairedMeasurement({ name: 'Model L.csv', points: left }, { name: 'Model R.csv', points: right }, 'ie', 'pair');
assert.equal(pairedMeasurement({ name: 'EM6L-L.txt', points: left }, { name: 'EM6L-R.txt', points: right }, 'ie').name, 'EM6L', 'only the side is taken off the name');
const [opened] = addCurves([], [{ id: 'pair', kind: 'headphone', name: 'Model', points: direct.points, opened: true, channels: sideCurves(left, right) }]);
const measured = curveMeasurement(opened, 'ie');
assert.deepEqual([measured.id, measured.name, measured.type, measured.origin, measured.rig], ['pair', 'Model', 'ie', 'upload', 'Rig unknown']);
assert.ok(Math.abs(measured.leftLevelDb - measured.rightLevelDb - (direct.leftLevelDb - direct.rightLevelDb)) < .05, 'the level difference is kept');
const worst = measured.points.reduce((most, [, db], i) => Math.max(most, Math.abs(db - direct.points[i][1])), 0);
assert.ok(worst < .1, `the average matches the same files in Quick AutoEQ (${worst})`);
assert.ok(measurementChannelMatch(measured), 'Channel Match works on it');
const [single] = addCurves([], [{ kind: 'headphone', name: 'Single', points: curve(() => 70), opened: true }]), one = curveMeasurement(single, 'oe');
assert.deepEqual([one.id, one.type, one.leftPoints, Math.round(at1k(one.points))], [single.id, 'oe', undefined, 0]);
assert.equal(singleMeasurement('Long.csv', curve(() => 0), 'ie').name, 'Long');
assert.equal(curveMeasurement({ ...single, averageOf: 3 }, 'ie'), null, 'an average stays on the graph');
assert.equal(curveMeasurement({ ...single, points: [[20, 0], [20000, 0]] }, 'ie'), null, 'a curve too short to fit is not passed on');

// 6. A saved headphone keeps its whole measurement on the graph, also after a reload.
const saved = { ...headphone('s'), leftPoints: left, rightPoints: right, leftLevelDb: 1, rightLevelDb: -1 };
const [shown] = addCurves([], [headphoneCurve(saved)]);
assert.equal(curveMeasurement(shown, 'ie'), saved); assert.ok(shown.channels);
const graph = { entries: [shown], align: { kind: 'auto' }, levels: 'auto', frequencies: 'full', level: 75, baselineId: '', held: 0, type: null, eqOn: shown.id, front: 'target', checked: [], goalId: 'g' };
const back = unpackGraph(packGraph(graph));
assert.deepEqual([back?.entries[0].measured.id, back?.goalId, back?.entries[0].measured.leftPoints.length], ['s', 'g', left.length]);

// 7. What an EQ tool chose lands on the graph once, reuses a curve that is there, and never pushes one off a full graph.
let placed = placeSetup([], { headphone: saved, target: target('t'), from: 'Quick AutoEQ' });
assert.deepEqual([placed.added, placed.left, placed.entries.length], [['s', 'Target t'], [], 2]);
const again = placeSetup(placed.entries, { headphone: saved, target: target('t'), from: 'Quick AutoEQ' });
assert.deepEqual([again.added, again.entries.length, again.headphoneId, again.targetId], [[], 2, placed.headphoneId, placed.targetId]);
const file = curveTarget({ id: 'file', kind: 'target', name: 'Mine', points: curve(() => 5) });
assert.deepEqual([file.id, file.privateCopy, Math.round(at1k(file.points))], ['tuning-file-file', true, 0]);
const own = addCurves([], [{ id: 'file', kind: 'target', name: 'Mine', points: curve(() => 5), opened: true }]);
assert.equal(placeSetup(own, { target: file, from: 'Advanced Tuning' }).entries.length, 1, 'the graph’s own file is not added twice');
assert.equal(placeSetup([], { target: target('source', [[20, 0]]), from: 'Advanced Tuning' }).targetId, undefined, 'a target still to be loaded waits');
const full = addCurves([], Array.from({ length: MAX_CURVES }, (_, i) => ({ kind: 'target', name: `T${i}`, points: curve(() => i) })));
placed = placeSetup(full, { headphone: saved, from: 'Quick AutoEQ' });
assert.deepEqual([placed.entries.length, placed.left, placed.headphoneId], [MAX_CURVES, ['s'], undefined]);

// 8. Listening tests keep their own headphones, and nothing here is synced, saved for later or recorded.
const read = path => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
for (const path of ['site/lib/shared-setup.ts', 'site/lib/graph-setup.ts', 'site/lib/tab-memory.ts']) assert.doesNotMatch(read(path), /localStorage\.|fetch\(|target-lab-active-measurement/, path);
const editor = read('site/app/preference-tuning/editor.tsx'), take = editor.slice(editor.indexOf('function takeSetup('), editor.indexOf('const lookForSetup'));
assert.ok(take.length > 200); assert.doesNotMatch(take, /target-lab-active-measurement/, 'carried headphones don’t become the ones listening tests use');
assert.doesNotMatch(take, /saveMeasurement|keepTarget|persistBrowserValue/, 'headphones and files from another tool aren’t saved until they are used');
for (const save of editor.split('saveLibraryEq({').slice(1).map((_, i) => editor.split('saveLibraryEq({')[i].slice(-120))) assert.match(save, /keepTabSetup\(\)/, 'an EQ is saved with its headphones');
for (const path of ['site/components/listen/personal-listen.tsx', 'site/components/use-blind-open-session.tsx']) assert.doesNotMatch(read(path), /shared-setup/, path);

// 9. Erasing this browser's data clears every page's kept work, and a page that is closing can't write it back.
for (const key of [memory.GRAPH_SESSION_KEY, memory.SETUP_SESSION_KEY, memory.COMPARE_SESSION_KEY, memory.FINDER_SESSION_KEY, memory.QUICK_SESSION_KEY, memory.REPLACED_SESSION_KEY, memory.DRAFT_SESSION_KEY]) { assert.match(key, /^yinyang-/); kept.set(key, 'x'); }
memory.forgetTab(); assert.equal(kept.size, 0);
setup.shareSetup('quick', { headphone: headphone('late') }); assert.equal(kept.size, 0);
console.log('Shared setup: choices, files, offers, limits and erasing passed.');
