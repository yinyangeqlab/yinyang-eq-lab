// Saved headphones and private targets survive a page that was opened before they arrived. The shipped handlers of Blind, Open
// and Personal run here against made-up browser storage; the real merge code of Sync decides what reaches another browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as rowsLib from '../../../site/lib/stored-rows.ts';
import { fileText } from '../../../site/lib/file-text.ts';
import { mergeAccountValues } from '../../../site/lib/account-sync.mjs';

const LIST = 'target-lab-measurements', TARGETS = 'target-lab-private-targets', FULL = Error('QuotaExceededError');
const read = path => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
const BLIND = read('site/components/use-blind-open-session.tsx'), PERSONAL = read('site/components/use-personal-session.tsx');
const points = Array.from({ length: 12 }, (_, i) => [20 * 2 ** i, i]);
const row = (id, more = {}) => ({ id, name: id, device: id, type: 'oe', rig: 'Test', points, createdAt: 1, ...more });
const ids = rows => rows.map(item => item?.id);

function browser(lists = {}) {
  const kept = new Map(Object.entries(lists).map(([key, value]) => [key, JSON.stringify(value)])), writes = [];
  const storage = { full: false, blocked: false,
    getItem(key) { if (storage.blocked) throw Error('blocked'); return kept.get(key) ?? null; },
    setItem(key, value) { if (storage.full || storage.blocked) throw FULL; kept.set(key, value); writes.push(key); }, removeItem: key => kept.delete(key) };
  return { storage, kept, writes, list: key => JSON.parse(kept.get(key) ?? '[]'), put: (key, value) => kept.set(key, JSON.stringify(value)) };
}
/** The named functions of a session, with its state in `state`: setX(value) changes state.x, as in the page. */
function session(source, names, kept, state) {
  const ast = ts.createSourceFile('session.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX), code = [];
  (function visit(node) {
    if (ts.isFunctionDeclaration(node) && names.includes(node.name?.text)) code.push(node.getText(ast));
    if (ts.isVariableDeclaration(node) && names.includes(node.name.getText(ast))) code.push(`const ${node.name.getText(ast)} = ${(node.initializer.expression?.getText(ast) === 'useCallback' ? node.initializer.arguments[0] : node.initializer).getText(ast)};`);
    ts.forEachChild(node, visit);
  })(ast);
  assert.equal(code.length, names.length, `Every handler is found: ${names}`);
  const context = { ...rowsLib, localStorage: kept.storage, MEASUREMENTS_KEY: LIST, PRIVATE_TARGETS_KEY: TARGETS, Error, JSON, tab: 'measurements', message: '', storageProblem: '', STORAGE_PROBLEM: 'full', measurementId: '', unsavedMeasurements: { current: [] },
    keep: () => true, clearCurrentPair() {}, parseMeasurement: value => { if (!value?.points) throw Error('damaged'); const known = { ...value }; delete known.otherAccount; return known; }, ...state };
  for (const key of ['measurements', 'localTargets', 'measurementId', 'message', 'storageProblem', 'removedLocalTarget', 'headphoneType', 'rankType', 'removalRequests', 'busy', 'error', 'heard', 'reviewVoteData'])
    context[`set${key[0].toUpperCase()}${key.slice(1)}`] = value => { context[key] = typeof value === 'function' ? value(context[key]) : value; };
  // This helper uses localStorage by default; here that is the made-up one.
  context.changeStoredRows = (name, change, storage = kept.storage) => rowsLib.changeStoredRows(name, change, storage);
  vm.createContext(context);
  vm.runInContext(ts.transpileModule(code.join('\n'), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return context;
}
const blind = (kept, state) => session(BLIND, ['savePrivate', 'saveMeasurements', 'addMeasurement', 'updateMeasurement', 'deleteMeasurement', 'setAutomaticMatchVisibility', 'removePrivateTarget', 'undoPrivateTargetRemoval', 'withdrawTarget', 'loadRemovals'], kept, { measurements: kept.list(LIST), localTargets: kept.list(TARGETS), window: { confirm: () => true }, ...state });
const personal = (kept, state) => session(PERSONAL, ['store', 'savedList', 'readable', 'saveMeasurements', 'deleteMeasurement', 'uploadMatchingPreset', 'importMeasurement', 'safely'], kept, { measurements: kept.list(LIST), measurement: kept.list(LIST)[0], player: { current: null }, emptyPair: [0, 0], playback: {}, choosePlayback() {}, selectMeasurement() {}, fileText, parseChannelMatchPreset: text => ({ channels: text }), importCatalogEntry: async entry => row(entry), ...state });

const passed = [];
const test = async (name, run) => { await run(); passed.push(name); };

await test('one change starts from the stored list and keeps the rest as it is', () => {
  const kept = browser({ [LIST]: [row('a', { extra: { deep: 1 } }), null, 'odd', row('b')] }), change = make => rowsLib.changeStoredRows(LIST, make, kept.storage);
  change(rows => rowsLib.patchRow(rows, 'a', { name: 'New', device: undefined }));
  const [first, ...rest] = kept.list(LIST); assert.equal(first.name, 'New'); assert.deepEqual(first.extra, { deep: 1 }); assert.equal('device' in first, false); assert.deepEqual(ids(rest), [undefined, undefined, 'b']);
  change(rows => rowsLib.removeRow(rows, 'b')); assert.deepEqual(kept.list(LIST).slice(1), [null, 'odd'], 'what this page cannot read is not thrown away');
  kept.writes.length = 0; change(rows => rowsLib.patchRow(rows, 'gone', { name: 'x' })); change(rows => rowsLib.removeRow(rows, 'gone')); assert.deepEqual(kept.writes, [], 'nothing changed, nothing written');
  assert.equal(ids(kept.list(LIST)).includes('gone'), false, 'a deleted row does not come back');
  for (const damaged of ['{', '{"a":1}', 'null']) { kept.kept.set(LIST, damaged); assert.deepEqual(rowsLib.storedRows(LIST, kept.storage), []); }
  kept.storage.blocked = true; assert.throws(() => rowsLib.storedRows(LIST, kept.storage));
});
await test('rows read again keep their objects unless they changed', () => {
  const shown = [row('a'), row('b')], again = structuredClone(shown);
  assert.equal(rowsLib.sameRows(shown, again), shown);
  const added = rowsLib.sameRows(shown, [...again, row('c')]); assert.equal(added[0], shown[0]); assert.equal(added.length, 3);
  const edited = rowsLib.sameRows(shown, [again[0], { ...again[1], name: 'x' }]); assert.equal(edited[0], shown[0]); assert.notEqual(edited[1], shown[1]);
  assert.deepEqual(rowsLib.usableRows([null, 'x', { id: 'a' }, row('b'), { id: 'c', name: 'c', points: 'x' }]), [row('b')]);
});

const LATE = row('late', { otherAccount: 'earlier' });
/** The page is open with a and b when Sync adds `late` to storage. */
const opened = (key = LIST) => { const kept = browser({ [key]: [row('a', { otherAccount: 'earlier' }), row('b')] }); return { kept, arrive: () => kept.put(key, [...kept.list(key), LATE]) }; };
for (const [name, page, act, want] of [
  ['Blind and Open, add', blind, h => h.addMeasurement(row('c')), ['a', 'b', 'late', 'c']],
  ['Blind and Open, edit', blind, h => h.updateMeasurement(row('a', { name: 'New' })), ['a', 'b', 'late']],
  ['Blind and Open, delete', blind, h => h.deleteMeasurement('b'), ['a', 'late']],
  ['Blind and Open, hide a match', blind, h => h.setAutomaticMatchVisibility(['a'], false), ['a', 'b', 'late']],
  ['Personal, add', personal, h => h.importMeasurement('c'), ['a', 'b', 'late', 'c']],
  ['Personal, delete', personal, h => h.deleteMeasurement('b'), ['a', 'late']],
  ['Personal, channel preset', personal, h => h.uploadMatchingPreset(new File(['x'], 'match.txt')), ['a', 'b', 'late']],
]) await test(`${name}: headphones that arrived meanwhile stay`, async () => {
  const { kept, arrive } = opened(), h = page(kept); arrive(); const account = { [LIST]: kept.kept.get(LIST) };
  await act(h); assert.equal(h.error ?? '', ''); const rows = kept.list(LIST); assert.deepEqual(ids(rows), want); assert.deepEqual(rows.find(item => item.id === 'late'), LATE); assert.equal(rows[0].otherAccount, 'earlier', 'unknown fields stay');
  assert.deepEqual([...ids(h.measurements)], want, 'the page shows them too');
  const { values, conflicts } = mergeAccountValues(account, { [LIST]: kept.kept.get(LIST) }, account); assert.deepEqual(conflicts, []); assert.deepEqual(ids(JSON.parse(values[LIST])).sort(), [...want].sort(), 'Sync passes on this change and no other deletion');
});
await test('an edit reaches its row', async () => {
  const one = opened(), h = blind(one.kept); h.updateMeasurement(row('a', { name: 'New', rig: undefined })); assert.equal(one.kept.list(LIST)[0].name, 'New'); assert.equal('rig' in one.kept.list(LIST)[0], false, 'a field that was cleared is gone');
  const two = opened(), p = personal(two.kept); await p.uploadMatchingPreset(new File(['x'], 'match.txt')); assert.deepEqual(two.kept.list(LIST)[0].channelMatchPreset, { channels: 'x' }); assert.equal(two.kept.list(LIST)[0].channelMatchFileName, 'match.txt');
});
await test('a deletion in another tab stays a deletion', () => {
  const { kept } = opened(), h = blind(kept); kept.put(LIST, [row('a')]); h.addMeasurement(row('c')); assert.deepEqual(ids(kept.list(LIST)), ['a', 'c']);
  const p = personal(browser({ [LIST]: [row('a'), row('b')] })); p.localStorage.setItem(LIST, JSON.stringify([row('a')])); p.deleteMeasurement('a'); assert.equal(p.localStorage.getItem(LIST), '[]');
});
await test('an edit of headphones that were removed meanwhile says so and does not bring them back', async () => {
  const gone = () => { const { kept } = opened(); return { kept, remove: () => kept.put(LIST, [row('b'), LATE]) }; }, change = row('a', { name: 'New' });
  const form = gone(), h = blind(form.kept, { measurementId: 'a' }); form.remove(); assert.throws(() => h.updateMeasurement(change), /removed in another tab .* not saved/, 'the form gets the error and keeps what was typed'); assert.deepEqual(form.kept.list(LIST), [row('b'), LATE]); assert.deepEqual([...ids(h.measurements)], ['b', 'late']);
  const test = gone(), t = blind(test.kept, { tab: 'shootout', measurementId: 'a' }); test.remove(); t.updateMeasurement(change); assert.equal(t.message, rowsLib.HEADPHONES_GONE); assert.deepEqual(ids(test.kept.list(LIST)), ['b', 'late']);
  const preset = gone(), switched = [], p = personal(preset.kept, { choosePlayback: next => switched.push(next) }); preset.remove(); await p.uploadMatchingPreset(new File(['x'], 'match.txt')); assert.equal(p.error, rowsLib.HEADPHONES_GONE); assert.deepEqual(ids(preset.kept.list(LIST)), ['b', 'late']); assert.deepEqual(switched, [], 'playback does not change to a preset that was not saved');
});
await test('private targets: remove, undo, withdraw and an owner’s removal change one row', async () => {
  const pending = row('b', { status: 'pending', visibility: 'public', submissionId: 's1', otherAccount: 'earlier' }), kept = browser({ [TARGETS]: [row('a', { otherAccount: 'earlier' }), pending] });
  const answers = [{ withdrawn: true }, { requests: [{ id: 'r', targetId: 's1', status: 'done' }] }], h = blind(kept, { fetch: async () => ({ ok: true, json: async () => answers.shift() }) }); kept.put(TARGETS, [...kept.list(TARGETS), LATE]);
  h.removePrivateTarget(h.localTargets[0]); assert.deepEqual(ids(kept.list(TARGETS)), ['b', 'late']);
  h.undoPrivateTargetRemoval(); assert.deepEqual(ids(kept.list(TARGETS)), ['b', 'late', 'a']); assert.equal(kept.list(TARGETS)[2].otherAccount, 'earlier');
  kept.put(TARGETS, [...kept.list(TARGETS), row('later')]);
  await h.withdrawTarget(pending); assert.deepEqual(ids(kept.list(TARGETS)), ['b', 'late', 'a', 'later']); let b = kept.list(TARGETS)[0]; assert.deepEqual([b.status, b.visibility, 'submissionId' in b, b.otherAccount], ['local', 'private', false, 'earlier']);
  kept.put(TARGETS, [pending, LATE]); await h.loadRemovals(); b = kept.list(TARGETS); assert.deepEqual(ids(b), ['b', 'late']); assert.equal(b[0].status, 'local'); assert.deepEqual([...ids(h.localTargets)], ['b', 'late']);
});
await test('a browser without room keeps new headphones on the page and saves them once there is room', () => {
  const kept = browser({ [LIST]: [row('a')] }), h = blind(kept, { tab: 'shootout' }); kept.storage.full = true; h.addMeasurement(row('c'));
  assert.deepEqual([...ids(h.measurements)], ['a', 'c']); assert.deepEqual(ids(kept.list(LIST)), ['a']); assert.equal(h.storageProblem, 'full');
  kept.storage.full = false; kept.put(LIST, [row('a'), LATE]); h.addMeasurement(row('d')); assert.deepEqual(ids(kept.list(LIST)), ['a', 'late', 'c', 'd']); assert.deepEqual([...ids(h.measurements)], ['a', 'late', 'c', 'd']);
  kept.storage.full = true; h.tab = 'measurements'; assert.throws(() => h.addMeasurement(row('e')), /not saved/); assert.deepEqual(ids(kept.list(LIST)), ['a', 'late', 'c', 'd']);
});
await test('no listening page writes either list itself', () => {
  for (const path of ['site/components/use-blind-open-session.tsx', 'site/components/use-personal-session.tsx', 'site/components/listen/personal-listen.tsx', 'site/components/listen/blind-open-listen.tsx'])
    assert.doesNotMatch(read(path), /(?:setItem|keep|store)\(\s*(?:"target-lab-(?:measurements|private-targets)"|MEASUREMENTS_KEY|PRIVATE_TARGETS_KEY)/, path);
  for (const event of ['storage', 'yinyang-data-changed']) assert.match(BLIND, new RegExp(`addEventListener\\("${event}", follow\\)`));
});
await test('without permission for song details no request names the song or its file', () => {
  const from = BLIND.indexOf('const played='), to = BLIND.indexOf(': played;', from), code = BLIND.slice(from, to + 9).replace('musicPanelRef.current?.finish()', 'heard'); assert.ok(from > 0 && to > from);
  const song = { songTitle: 'T', songArtist: 'A', songAlbum: 'B', recordingId: 'R', sha256: 'f', audioFormat: 'WAV', sampleRate: 1, bitrate: 1, duration: 1 }, rest = { songChoice: 'picked', ownDownvoteSkips: 2, normalizationStatus: 'n', loudnessTarget: 'max', heardA: 5 };
  const sent = consent => JSON.parse(JSON.stringify(vm.runInNewContext(`${code}; context`, { heard: { ...song, ...rest, consent } })));
  assert.deepEqual(sent(false), { ...rest, consent: false }); assert.deepEqual(sent(true), { ...song, ...rest, consent: true });
  const vote = BLIND.slice(to, BLIND.indexOf('async function upload(')); assert.deepEqual(vote.match(/played\?*\.\w+/g), ['played?.songTitle'], 'only the result in this browser reads the unshared title');
  assert.match(read('site/components/feedback-panel.tsx'), /heard = music\.current\?\.snapshot\(\), context = heard\?\.consent === true \? heard : null;/);
});
console.log(`Saved headphones and targets: ${passed.length} checks passed.`);
