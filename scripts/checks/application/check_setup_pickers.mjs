// Choosing headphones and a target in Quick AutoEQ, Guided and A/B EQs: what was chosen stays when a file or a catalog
// headphone cannot be used, and removing saved headphones asks first and removes only those.
import assert from 'node:assert/strict';
import { all, mount, text } from './workflow-harness.mjs';

const KEY = 'target-lab-measurements', points = Array.from({ length: 24 }, (_, i) => [20 * 1.35 ** i, 70 + Math.sin(i)]);
const headphones = id => ({ id, name: `Phones ${id}`, device: id, type: 'oe', rig: 'Fixture', fit: '', notes: '', source: `${id}.txt`, origin: 'upload', points });
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
/** Browser storage with two saved headphones, as the page and as the window know it. */
function browser() {
  const store = new Map([[KEY, JSON.stringify([headphones('one'), headphones('two')])]]);
  const localStorage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: key => store.delete(key) };
  const window = { localStorage, addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, setTimeout() {}, clearTimeout() {} };
  return { ids: () => JSON.parse(store.get(KEY)).map(row => row.id).join(), globals: { localStorage, sessionStorage: localStorage, window, crypto, File, fetch: async () => ({ ok: true, json: async () => ({ entries: [] }) }) } };
}

// 1. The setup of Quick (one way of adding a measurement at a time) and of Guided.
const target = { id: 'house', name: 'House curve', creator: 'Fixture', points };
for (const pairedUpload of [true, false]) {
  const page = pairedUpload ? 'Quick' : 'Guided', { ids, globals } = browser(), seen = [];
  let answer; const catalog = () => new Promise((resolve, reject) => { answer = { resolve, reject }; });
  const props = { value: { mode: 'target', measurement: headphones('one'), target }, pairedUpload, onChange(next) { seen.push(next); props.value = next; } };
  const h = mount('site/app/preference-tuning/tuning-baseline-picker.tsx', { name: 'TargetSetup', props, globals, imports: {
    '@/lib/tuning-target-options': { loadTuningTargets: async () => [], tuningTargetOptions: () => [target, { ...target, id: 'other', name: 'Other curve' }] },
    '@/lib/use-autoeq-source-curves': { useAutoEqSourceCurves: () => ({ ready: true, resolve: row => row }) },
    '@/lib/public-measurements': { importCatalogEntry: catalog }, './target-picker': { default: 'target-picker', RecommendedStarts: 'starts' },
  } });
  const search = () => h.find(node => node.type === '@/components/headphone-picker').props, chosen = () => h.find(node => node.type === 'target-picker').props.selected?.id;
  const settle = async () => { await flush(); h.render(); h.render(); };
  await settle(); assert.equal(chosen(), 'house');

  const file = all(h.tree, node => node.type === 'input' && node.props.type === 'file').at(-1).props;
  const open = (name, content) => { file.onChange({ target: { files: [new File([content], name)], value: name } }); h.render(); };
  open('notes.txt', 'plain words');
  assert.equal(props.value.target, null, `${page}: nothing can start with the old target while a file is read`);
  await new Promise(done => setTimeout(done, 20)); await settle();
  assert.deepEqual([chosen(), props.value.target?.id], ['house', 'house'], `${page}: a file that cannot be read leaves the target`);
  assert.match(all(h.tree, node => node.props?.role === 'alert').map(text).join(), /rows|frequency/i, `${page}: and the page says why`);
  open('mine.txt', points.map(row => row.join(' ')).join('\n')); await new Promise(done => setTimeout(done, 20)); await settle();
  assert.match(props.value.target.id, /^tuning-file-/, `${page}: a good file replaces the target`);

  let failed = search().onImport({}); h.render();
  if (pairedUpload) assert.equal(props.value.measurement, null, 'Quick: nothing can start with the old headphones while others load');
  answer.reject(new Error('The curve is not available.')); await assert.rejects(failed, /not available/); h.render();
  assert.equal(props.value.measurement?.id, 'one', `${page}: headphones that cannot be loaded leave the ones chosen before`);
  failed = search().onImport({}); h.render(); search().onSelect('two'); h.render(); answer.reject(new Error('late')); await failed; h.render();
  assert.equal(props.value.measurement?.id, 'two', `${page}: a choice made meanwhile stays`);
  const loading = search().onImport({}); h.render(); answer.resolve({ ...headphones('new'), origin: 'imported' }); await loading; h.render();
  assert.equal(props.value.measurement?.id, 'new', `${page}: headphones that load replace them`);

  search().onDelete('one'); h.render();
  assert.equal(ids(), 'two', `${page}: only the removed headphones leave the browser`);
  assert.deepEqual([props.value.measurement.id, search().rows.some(row => row.id === 'one')], ['new', false]);
  search().onSelect('two'); h.render(); search().onDelete('two'); h.render();
  assert.deepEqual([ids(), props.value.measurement], ['', null], `${page}: removed headphones are not in use any more`);
  h.unmount();
}

// 2. The picker of A/B EQs asks first. Cancel keeps everything.
{
  const { ids, globals } = browser(), gone = [];
  const h = mount('site/app/eq-compare/picker.tsx', { globals, host: { showModal() {}, close() {}, querySelector: () => null },
    props: { picker: { kind: 'headphones' }, saved: [], devices: ['one', 'two'].map(id => ({ id, name: id, saved: true })), onDevice() {}, onRemoveDevice: device => gone.push(device.id), onEq() {}, onClose() {} },
    imports: { './audio': { original: { name: 'Original' } }, '@/components/peqdb-studio-search': { PeqdbStudioSearch: 'studio' } } });
  await flush(); h.render();
  const dialog = () => all(h.tree, node => node.type === 'dialog' && node.props.className === 'measurement-remove-dialog')[0];
  const ask = () => { h.find(node => node.props?.['aria-label'] === 'Remove one').props.onClick(); h.render(); return dialog(); };
  const press = label => { all(dialog(), node => node.type === 'button' && text(node) === label)[0].props.onClick(); h.render(); };
  assert.ok(h.find(node => node.props?.['aria-label'] === 'Edit one'), 'Saved headphones can be edited from the search');
  const asked = ask(); assert.equal(ids(), 'one,two', 'Asking removes nothing');
  press('Cancel'); asked.props.onClose(); h.render(); assert.deepEqual([ids(), gone.length], ['one,two', 0], 'Cancel keeps the headphones');
  ask(); press('Remove permanently'); assert.deepEqual([ids(), gone.join()], ['two', 'one'], 'Only the confirmed headphones are removed');
  h.unmount();
}
console.log('PASS chosen headphones and targets stay when others cannot be used, and removal asks first and removes only those');
