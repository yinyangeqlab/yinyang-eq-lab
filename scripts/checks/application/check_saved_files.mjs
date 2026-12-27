// The EQ files of My Collection, the Peak & Dip Finder and Guided: the real Download button is pressed on each page, and the
// file is read back with the site's own reader. It must hold every filter and the preamp of the EQ on the page.
import assert from 'node:assert/strict';
import { all, mount, text } from './workflow-harness.mjs';

const EQS = 'target-lab-library-eqs-v1';
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const kit = new Proxy({}, { get: (_, name) => String(name) });
const plain = filters => JSON.parse(JSON.stringify(filters)).map(f => [f.type ?? 'PK', f.hz, +f.gain.toFixed(4), +f.q.toFixed(4)].join(' '));
const probe = mount('site/components/export-name-editor.tsx', { props: { names: () => ['File.txt'] }, globals: { crypto } });
const { parseLibraryEq } = probe.load('site/lib/music-library-eq.ts'), files = probe.load('site/lib/channel-match-export.ts'), { DEFAULT_NAMES } = probe.load('site/lib/export-name-settings.ts');
/** The one file a page handed over, with the name that the page's file name choices show for it. */
function read(page, made, label) {
  assert.equal(made.length, 1, `${label}: one file`);
  const [name, contents] = made.splice(0)[0], editor = all(page.tree, node => node.type === '@/components/export-name-editor' || node.type?.name === 'ExportNameEditor')[0];
  assert.ok(editor, `${label} offers the file name choices`); assert.ok([...editor.props.names(DEFAULT_NAMES)].includes(name), `${label}: the choices show the name of the file, ${name}`);
  const eq = parseLibraryEq(contents, 'read back');
  // The reader lowers a preamp that would clip, so the number in the file is read here too.
  assert.equal(Number(/^Preamp: (\S+) dB$/m.exec(contents)?.[1]), eq.preamp, `${label}: the file itself holds the preamp`);
  return eq;
}
function same(eq, filters, preamp, label) {
  assert.deepEqual(plain(eq.filters), plain(filters), `${label}: every filter comes back`); assert.equal(eq.preamp, preamp, `${label}: the preamp comes back`);
}
const side = lift => Array.from({ length: 12 }, (_, i) => [20 * 1.8 ** i, 70 + lift * Math.sin(i)]);
const saved = { id: 'kept', name: 'Kept', source: 'Fixture', preamp: -6.5, filters: [{ type: 'LSC', hz: 105, gain: 4, q: .7 }, { type: 'PK', hz: 3000, gain: -3.5, q: 1.2 }, { type: 'HSC', hz: 9000, gain: 2.25, q: .8 }], rating: 0,
  channelMatch: { leftPoints: side(1), rightPoints: side(-2), channelMatchMode: 'auto' } };

// 1. My Collection.
{
  const made = [], library = probe.load('site/lib/music-library-eq.ts');
  const h = mount('site/components/saved-eq-collection.tsx', { props: { measurements: [], onUpdate() {} }, globals: { crypto }, imports: {
    '@/lib/channel-match-export': { ...files, downloadLocalFile: (...file) => made.push(file) },
    '@/lib/music-library-eq': { ...library, loadLibraryEqs: ready => { ready([saved]); return () => {}; }, readLibraryEqs: () => [saved] },
  } });
  h.render();
  all(h.tree, node => node.type === 'button' && /^(Download EQ|EQ TXT|Download TXT|Download)/.test(text(node).trim()))[0].props.onClick();
  same(read(h, made, 'My Collection'), saved.filters, saved.preamp, 'My Collection'); h.unmount();
}

// 2. The Finder: a saved EQ with one change on top. The file holds both; the saved copy also keeps the left and right correction.
{
  const made = [], disk = new Map([[EQS, JSON.stringify([saved])]]);
  const node = () => ({ connect(next) { return next ?? this; }, disconnect() {}, gain: {}, frequency: {}, Q: {} });
  const h = mount('site/app/ear-tuning/page.tsx', {
    audio: { pause() {}, addEventListener() {}, removeEventListener() {} },
    imports: { './guide': { default: 'ear-guide' }, './ranked-practice': { default: 'ranked-practice' }, './frequency-navigator': { default: 'frequency-navigator' }, './playback-keys': { useEarPlaybackKeys: () => () => {} }, '@/lib/music-catalog': { listeningPool: [] },
      '@/lib/channel-match-export': { ...files, downloadLocalFile: (...file) => made.push(file) } },
    globals: { crypto, AudioContext: class { createGain() { return node(); } }, fetch: async () => ({ ok: true, json: async () => [] }), localStorage: { getItem: key => disk.get(key) ?? null, setItem: (key, value) => disk.set(key, value), removeItem: key => disk.delete(key) } },
  });
  const step = async run => { run(); await flush(); h.render(); h.render(); };
  await step(() => {});
  await step(() => all(h.tree, n => n.type === 'input' && n.props.name === 'ear-base')[2].props.onChange());
  const about = 'You hear it with the EQ, but the graphs don’t show it. A copy you save keeps it. A TXT file can’t hold it.';
  assert.ok(!text(h.tree).includes(about));
  await step(() => h.find(n => n.type === 'label' && text(n).startsWith('Saved EQ')).props.children[1].props.onChange({ target: { value: 'kept' } }));
  assert.ok(text(h.tree).includes(about), 'The Finder says what happens to a left and right correction');
  const navigator = () => h.find(n => n.type === 'frequency-navigator' && n.props.onSeek).props;
  await step(() => navigator().onSeek(1500)); await step(() => all(h.tree, n => n.type === 'button' && text(n).trim().startsWith('Mark peak'))[0].props.onClick());
  const [change] = navigator().editor.bands, expected = [...saved.filters, { type: 'PK', hz: 1500, gain: change.gain, q: change.q }]; assert.ok(change.gain < 0);
  await step(() => h.button('Download EQ TXT').props.onClick());
  const eq = read(h, made, 'The Finder'); same(eq, expected, eq.preamp, 'The Finder');
  await step(() => h.find(n => n.type === 'button' && text(n).startsWith('Save EQ to')).props.onClick());
  const copy = JSON.parse(disk.get(EQS)).find(row => row.id !== 'kept'); assert.ok(copy, 'The Finder saves a copy');
  same(copy, expected, eq.preamp, 'The copy saved by the Finder'); assert.ok(eq.preamp <= 0 && eq.preamp >= saved.preamp - 6);
  assert.deepEqual([copy.channelMatch.leftPoints, copy.channelMatch.rightPoints], [saved.channelMatch.leftPoints, saved.channelMatch.rightPoints], 'and keeps the left and right correction'); h.unmount();
}

// 3. Guided: the tuning, or the starting sound.
{
  const guided = probe.load('site/lib/guided-tuning.ts'), base = { type: 'PK', hz: 520, gain: 1.8, q: 1.1 };
  const target = { mode: 'target', name: 'Test curve', headphone: 'Fixture', measurementId: 'second', targetId: 'target-b', sampleRate: 48000, fit: { method: 'joint', bands: 20, engine: 'joint', engineVersion: 'synthetic', fallback: false },
    filters: [base], preamp: -4, target: [[20, 3], [1000, 0], [20000, -2]], predicted: [[20, 2], [1000, 0], [20000, -1]] };
  const bands = [[72, 4], [10200, 3], [1650, -2.5], [300, -1.2]], region = hz => guided.REGIONS.findIndex(({ low, high }) => hz >= low && hz <= high);
  const tuned = guided.REGIONS.map((row, i) => guided.quantizeBand(row, [72, 1650, 10200, 300][i] ?? row.hz, [4, -2.5, 3, -1.2][i])); assert.ok(bands.every(([hz]) => region(hz) >= 0));
  const draft = { protocol: guided.GUIDED_PROTOCOL, baseline: target, sound: { kind: 'noise', seed: 7 }, bands: tuned, stage: 'result', step: 0, runId: '11111111-0000-4000-8000-000000000000' };
  assert.ok(guided.parseDraft(JSON.stringify(draft)));
  const made = [], disk = new Map([['guided-tuning-three-bands-v1', JSON.stringify(draft)], [EQS, '[]']]);
  const h = mount('site/app/preference-tuning/guided/guided-tuning.tsx', { open: ['Result'],
    imports: { '@/components/kit': kit, '@/components/music-cover': kit, '@/components/jukebox': { firstJukeboxTrack: () => null }, '@/components/jukebox-button': kit, '../tuning-baseline-picker': { default: 'baseline-picker', findSavedMeasurement: () => null }, './guided-graph': { default: 'guided-graph' }, './guided-pad': kit,
      './guided-agreement': { useGuidedAgreement: () => ({ ask: async () => {}, prompt: null, dialog: null }) }, './use-recorded-run': { useRecordedRun() {} }, './guided-tune': { default: 'guided-tune', prepareWell() {} }, '@/lib/channel-match-export': { ...files, downloadLocalFile: (...file) => made.push(file) } },
    globals: { crypto, process, structuredClone, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, localStorage: { getItem: key => disk.get(key) ?? null, setItem: (key, value) => disk.set(key, value), removeItem: key => disk.delete(key) },
      URL: class extends URL { static createObjectURL(blob) { made.push([null, blob]); return 'blob:fixture'; } static revokeObjectURL() {} },
      document: { querySelector: () => null, addEventListener() {}, removeEventListener() {}, body: { append() {} }, createElement: () => ({ click() { made.at(-1)[0] = this.download; }, remove() {} }) } } });
  const press = async label => { const button = all(h.tree, n => n.type === 'Button').find(n => text(n).trim() === label); assert.ok(button, `${label} is offered`); button.props.onClick(); await flush(); h.render(); h.render(); };
  await flush(); h.render(); if (!all(h.tree, n => n.type === 'Button' && text(n).trim() === 'Download EQ').length) await press('Open saved result');
  const heard = guided.REGIONS.map((row, i) => ({ type: row.type, hz: tuned[i].hz, gain: tuned[i].gain, q: row.q }));
  for (const [choice, filters] of [['Your tuning', [base, ...heard]], ['Starting sound', [base]]]) {
    await press(choice); await press('Download EQ'); if (made[0][1] instanceof Blob) made[0][1] = await made[0][1].text();
    const eq = read(h, made, `Guided, ${choice}`); assert.deepEqual(plain(eq.filters).sort(), plain(filters).sort(), `Guided, ${choice}: every filter comes back`);
    assert.ok(text(h.tree).includes(`Its preamp, ${eq.preamp.toFixed(1).replace('-', '−')} dB`) && eq.preamp < 0, 'and the preamp the page names');
    await press('Save to my collection'); const [copy] = JSON.parse(disk.get(EQS)); same(eq, copy.filters, copy.preamp, `Guided, ${choice}: file and saved copy`); disk.set(EQS, '[]');
  }
  h.unmount();
}
console.log('PASS the EQ files of My Collection, the Finder and Guided hold the EQ on the page and carry the chosen name');
