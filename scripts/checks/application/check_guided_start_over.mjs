// Guided Personal EQ: starting over or tuning again asks before it replaces a run worth keeping, can save the result first, and a
// tab never writes over a run that another tab has put in storage. A reopened result takes another song, and leaving stops a start.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { all, mount, text } from './workflow-harness.mjs';

const KEY = 'guided-tuning-three-bands-v1', EQS = 'target-lab-library-eqs-v1';
const names = new Proxy({}, { get: (_, name) => String(name) });
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const bands = gain => [[120, gain], [6000, 0], [2800, 0], [500, 0]].map(([hz, db]) => ({ hz, gain: db }));
const id = n => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;

/** The page on one browser's storage. A second page on the same `disk` is a second tab. */
async function open(disk, { save = () => {} } = {}) {
  const kept = [], starts = [], contexts = [];
  const localStorage = { getItem: key => disk.get(key) ?? null, setItem: (key, value) => disk.set(key, value), removeItem: key => disk.delete(key) };
  const h = mount('site/app/preference-tuning/guided/guided-tuning.tsx', {
    imports: {
      '@/components/kit': names, '@/components/music-cover': names, '@/components/jukebox': { firstJukeboxTrack: () => null }, '@/components/jukebox-button': names,
      '../tuning-baseline-picker': { default: 'baseline-picker', findSavedMeasurement: () => null }, './guided-graph': { default: 'guided-graph' }, './guided-pad': names,
      './guided-agreement': { useGuidedAgreement: () => ({ ask: async go => { starts.push(go); }, prompt: null, dialog: null }) }, './use-recorded-run': { useRecordedRun: () => {} },
      './guided-tune': { default: 'guided-tune', prepareWell() {} },
      '@/lib/music-library-eq': { libraryEqPreamp: () => -3, loadLibraryEqs: () => () => {}, LIBRARY_EQ_KEY: EQS,
        saveLibraryEq: eq => { save(); kept.push(eq); disk.set(EQS, JSON.stringify([eq])); } },
    },
    open: ['Result'],
    globals: { crypto, process, structuredClone, localStorage, requestAnimationFrame: () => 0, cancelAnimationFrame() {},
      AudioContext: class { constructor() { contexts.push(this); throw Error('No sound in this check.'); } } },
  });
  await flush(); h.render();
  const buttons = (node = h.tree) => all(node, n => n.type === 'Button'), sheet = () => all(h.tree, n => n.type === 'Sheet' && /Start a new tuning|Tune it again/.test(n.props.title))[0];
  return {
    h, kept, starts, contexts, sheet, offered: label => buttons().some(n => text(n).trim() === label && !n.props.disabled),
    async press(label, within) { const button = buttons(within).find(n => text(n).trim() === label); assert.ok(button, `${label} is offered`); button.props.onClick(); await flush(); h.render(); h.render(); },
    async answer(label) { const button = all(sheet().props.actions, n => n.type === 'Button').find(n => text(n) === label); assert.ok(button, `${label} is offered`); button.props.onClick(); await flush(); h.render(); h.render(); },
    answers: () => all(sheet().props.actions, n => n.type === 'Button').map(text),
    async storage() { for (const fn of h.events.get('storage') ?? []) fn({ key: KEY, storageArea: localStorage }); await flush(); h.render(); h.render(); },
  };
}
const { load } = mount('site/app/preference-tuning/guided/guided-agreement.tsx', { name: 'useGuidedAgreement' });
const { GUIDED_PROTOCOL, parseDraft, quantizeBand, REGIONS } = load('site/lib/guided-tuning.ts');
const run = (more = {}) => {
  const draft = { protocol: GUIDED_PROTOCOL, baseline: { mode: 'stock', name: 'Stock headphones', filters: [], preamp: 0, sampleRate: 48000 }, sound: { kind: 'noise', seed: 7 },
    bands: REGIONS.map((region, i) => ({ ...quantizeBand(region, bands(3)[i].hz, bands(3)[i].gain) })), stage: 'result', step: 0, runId: id(1), ...more };
  assert.ok(parseDraft(JSON.stringify(draft)), 'the made-up run is one the page accepts'); return JSON.stringify(draft);
};
const flat = REGIONS.map(({ hz }) => ({ hz, gain: 0 }));
const disk = (stored, eqs = []) => new Map([[EQS, JSON.stringify(eqs)], ...stored ? [[KEY, stored]] : []]);

// Nothing to lose: a first visit, a run that has only begun, and a result that is saved already start at once.
for (const [name, stored] of [['a first visit', null], ['a run with no answers', run({ stage: 'tune', bands: flat })], ['a saved result', run({ savedId: id(9) })]]) {
  const page = await open(disk(stored, [{ id: id(9) }])); await page.press('Start now');
  assert.equal(page.sheet(), undefined, name); assert.equal(page.starts.length, 1, name); page.h.unmount();
}
// A result that is not saved, and a session with answers, bring the question. Nothing starts and nothing changes until it is answered.
for (const [stored, words, choices] of [
  [run(), /last result is not saved/, ['Go back', 'Start anyway', 'Save and start']], [run({ stage: 'tune' }), /last session is not finished/, ['Go back', 'Start anyway']],
  // Its EQ was deleted from My Collection since, so this result is not saved any more.
  [run({ savedId: id(9) }), /last result is not saved/, ['Go back', 'Start anyway', 'Save and start']],
  [run({ stage: 'review' }), /last session is not finished/, ['Go back', 'Start anyway']],
]) {
  const place = disk(stored), page = await open(place); await page.press('Start now');
  assert.match(text(page.sheet()), words); assert.deepEqual(page.answers(), choices); assert.equal(page.starts.length, 0);
  await page.answer('Go back'); assert.equal(page.sheet(), undefined); assert.equal(page.starts.length, 0); assert.equal(place.get(KEY), stored);
  await page.press('Start now'); await page.answer('Start anyway'); assert.equal(page.starts.length, 1); assert.equal(page.kept.length, 0); page.h.unmount();
}
// Save and start keeps the result first. If it cannot be saved, nothing starts and the reason is shown.
{
  const place = disk(run()), page = await open(place); await page.press('Start now'); await page.answer('Save and start');
  assert.equal(page.kept.length, 1); assert.equal(page.kept[0].source, 'Guided Personal EQ'); assert.equal(page.kept[0].filters.length, 1);
  assert.equal(JSON.parse(place.get(KEY)).savedId, page.kept[0].id); assert.equal(page.starts.length, 1); page.h.unmount();
  const full = await open(disk(run()), { save() { throw Error('My Collection is full.'); } }); await full.press('Start now'); await full.answer('Save and start');
  assert.match(text(full.sheet()), /My Collection is full\./); assert.equal(full.starts.length, 0); full.h.unmount();
}
// Another tab finished a run after this page opened: the question is about that run, which is the one that would be lost.
{
  const place = disk(null), page = await open(place); place.set(KEY, run({ runId: id(2) })); await page.press('Start now');
  assert.match(text(page.sheet()), /last result is not saved/); assert.equal(page.starts.length, 0); page.h.unmount();
}
// A result open here stays on the screen when another tab starts a tuning. This tab says so and no longer writes to storage.
{
  const place = disk(run()), page = await open(place); await page.press('Open saved result');
  const other = run({ runId: id(3), stage: 'tune' }); place.set(KEY, other); await page.storage();
  assert.match(text(page.h.tree), /Another tab has started a different tuning/);
  await page.press('Save to my collection'); assert.equal(page.kept.length, 1); assert.equal(place.get(KEY), other, "the other tab's run is untouched"); page.h.unmount();
}
// A result says Saved, and links to its EQ, only while that EQ is in My Collection.
for (const [eqs, there] of [[[{ id: id(9) }], true], [[], false]]) {
  const page = await open(disk(run({ savedId: id(9) }), eqs)); await page.press('Open saved result');
  assert.equal(page.offered('Save to my collection'), !there); assert.equal(/Fine-tune this saved EQ/.test(text(page.h.tree)), there);
  if (!there) { await page.press('Save to my collection'); assert.equal(page.kept.length, 1); assert.equal(page.offered('Save to my collection'), false); }
  page.h.unmount();
}
// An EQ saved on this result and deleted since: the result offers Save again and no longer says it was saved.
{
  const place = disk(run()), page = await open(place), noted = () => /Saved to My Collection\./.test(text(page.h.tree));
  await page.press('Open saved result'); await page.press('Save to my collection'); assert.equal(noted(), true); assert.equal(page.offered('Save to my collection'), false);
  place.set(EQS, '[]'); page.h.render(); assert.equal(page.offered('Save to my collection'), true); assert.equal(noted(), false);
  await page.press('Save to my collection'); assert.equal(noted(), true); page.h.unmount();
  const full = await open(disk(run()), { save() { throw Error('My Collection is full.'); } }); await full.press('Open saved result'); await full.press('Save to my collection');
  assert.match(text(full.h.tree), /My Collection is full\./); full.h.unmount();
}
// The harness never subscribes, so the listener runs here on its own. Account sync deletes in this tab and sends only yinyang-data-changed.
{
  const source = readFileSync(new URL('../../../site/app/preference-tuning/guided/guided-tuning.tsx', import.meta.url), 'utf8');
  const part = source.match(/const COLLECTION_EVENTS[^]*?\n}\n/)?.[0]; assert.ok(part, 'the collection listener is found');
  const window = new EventTarget(), { outputText } = ts.transpileModule(part, { compilerOptions: { target: ts.ScriptTarget.ES2022 } });
  let heard = 0; const stop = new Function('window', outputText + 'return watchCollection;')(window)(() => { heard++; });
  const send = () => { for (const name of ['library-eqs-changed', 'storage', 'yinyang-data-changed']) window.dispatchEvent(new Event(name)); };
  send(); assert.equal(heard, 3); stop(); send(); assert.equal(heard, 3);
}
// Tune it again asks the same question about an unsaved result, and not about a saved one.
{
  const place = disk(run()), page = await open(place); await page.press('Open saved result'); await page.press('Tune it again');
  assert.deepEqual(page.answers(), ['Go back', 'Tune again', 'Save and tune again']); await page.answer('Go back');
  assert.equal(page.sheet(), undefined); assert.match(text(page.h.tree), /Your EQ/); assert.equal(JSON.parse(place.get(KEY)).stage, 'result');
  await page.press('Tune it again'); await page.answer('Save and tune again');
  assert.equal(page.kept.length, 1); assert.equal(JSON.parse(place.get(KEY)).savedId, page.kept[0].id); assert.match(text(page.h.tree), /Continue this session/); page.h.unmount();
  const full = await open(disk(run()), { save() { throw Error('My Collection is full.'); } }); await full.press('Open saved result'); await full.press('Tune it again');
  await full.answer('Save and tune again'); assert.match(text(full.sheet()), /My Collection is full\./); await full.answer('Tune again'); assert.match(text(full.h.tree), /Continue this session/); full.h.unmount();
  const saved = await open(disk(run({ savedId: id(9) }), [{ id: id(9) }])); await saved.press('Open saved result'); await saved.press('Tune it again');
  assert.equal(saved.sheet(), undefined); assert.match(text(saved.h.tree), /Continue this session/); saved.h.unmount();
}
// Another song for a reopened result leads to the setup with that song. The result stays stored until the run goes on.
{
  const stored = run({ blind: { state: 'skipped', rounds: [] } }), place = disk(stored), page = await open(place); await page.press('Open saved result');
  const { listeningPool } = page.h.load('site/lib/music-catalog.ts'), song = listeningPool[3], picker = () => all(page.h.tree, n => n.type === 'MusicSheet')[0].props;
  picker().onPick(song); await flush(); page.h.render(); page.h.render();
  assert.match(text(page.h.tree), /Continue Your Last Session/); assert.equal(picker().selectedUrl, song.url); assert.equal(JSON.parse(place.get(KEY)).stage, 'result');
  await page.press('Continue tuning'); assert.equal(page.starts.length, 1);
  await page.press('Start a new tuning instead'); assert.match(text(page.h.tree), /Your Last Result/); page.h.unmount();
}
// A new tuning opens on Diamond. Without headphones it still starts, on the headphones as they are, and says so. A run from before keeps its own start.
{
  const { GUIDED_TARGET_ID } = load('site/lib/tuning-target-options.ts'), page = await open(disk(null)), picker = () => all(page.h.tree, n => n.type === 'baseline-picker')[0].props;
  assert.deepEqual(JSON.parse(JSON.stringify(picker().value)), { mode: 'target', measurement: null, target: null }); assert.equal(picker().restoreTargetId, GUIDED_TARGET_ID);
  assert.match(text(page.h.tree), /No headphones chosen yet/); assert.equal(page.offered('Start tuning'), true);
  picker().onChange({ mode: 'target', measurement: { id: 'm' }, target: null }); page.h.render();
  assert.equal(page.offered('Start tuning'), false, 'with headphones it waits for the target'); assert.doesNotMatch(text(page.h.tree), /No headphones chosen yet/);
  picker().onChange({ mode: 'target', measurement: { id: 'm' }, target: { id: GUIDED_TARGET_ID } }); page.h.render(); assert.equal(page.offered('Start tuning'), true);
  picker().onChange({ mode: 'stock' }); page.h.render(); assert.equal(page.offered('Start tuning'), true); assert.doesNotMatch(text(page.h.tree), /No headphones chosen yet/); page.h.unmount();
  const old = await open(disk(run({ stage: 'review' }))); await old.press('Continue this session');
  const kept = all(old.h.tree, n => n.type === 'baseline-picker')[0].props; assert.equal(kept.value.mode, 'stock'); assert.equal(kept.restoreTargetId, undefined); old.h.unmount();
}
// Leaving the page while the agreement is looked up starts nothing.
{
  const page = await open(disk(null)); await page.press('Start now'); assert.match(text(all(page.h.tree, n => n.props?.className === 'gt-quick')[0]), /Start now/);
  page.h.unmount(); page.starts[0](); await flush(); assert.equal(page.contexts.length, 0);
  const stays = await open(disk(null)); await stays.press('Start now'); stays.starts[0](); await flush(); assert.equal(stays.contexts.length, 1); stays.h.unmount();
}
console.log('PASS Guided asks before a new tuning replaces an unsaved result or an unfinished session, can save the result first, knows when its EQ was deleted, takes another song for a reopened result, and leaves the run of another tab alone.');
