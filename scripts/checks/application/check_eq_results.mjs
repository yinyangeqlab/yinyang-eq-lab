// The table of generated EQs, its graph and its downloads: a file is handed over even when its research copy fails, a Qudelix
// row says what its files hold and stays chosen while its answer is awaited, Mono names every line without color, and two EQs
// are heard at their own rate. Made-up curves only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';
import { all, mount, text } from './workflow-harness.mjs';

const settle = () => new Promise(done => setTimeout(done, 5));
const hz = Array.from({ length: 120 }, (_, i) => 20 * 1000 ** (i / 119));
const hill = (at, center, gain, width) => gain * Math.exp(-((Math.log2(at / center) / width) ** 2));

// 1. Downloads from the results of a shootout
{
  const fit = { method: 'joint', bands: 5, filters: [{ type: 'PK', hz: 100, gain: 2, q: 1 }], preamp: -2, sampleRate: 48000, rms: .5, peakBoost: 2 };
  const file = { filename: 'plain.txt', text: 'plain', mime: 'text/plain', saveAs: { filename: 'Named.txt', text: 'named', mime: 'text/plain' } };
  async function download({ agreed = true, admin = false, status = 200, save = true, target = 'made-up', list = true }) {
    const events = [];
    const page = mount('site/components/eq-run-exports.tsx', {
      props: { measurement: { id: 'm', name: 'Headphone', points: hz.map(at => [at, 0]), leftPoints: hz.map(at => [at, 1]), rightPoints: hz.map(at => [at, 0]), type: 'ie' }, target: { id: target, name: 'Target', points: hz.map(at => [at, 0]) } },
      globals: { process: { env: {} }, fetch: async (url, { body } = {}) => { if (!body) { if (!list) throw TypeError('offline'); return { ok: list !== 'busy', json: async () => list === 'busy' ? { error: 'Busy.' } : [{ id: 'made-up' }] }; } events.push(`${url} ${JSON.parse(body).contents}`); if (!status) throw TypeError('offline'); return { ok: status < 400, status, json: async () => ({ error: 'Exports are unavailable.' }) }; } },
      imports: {
        './use-consent-prompt': { sharingAgreed: async () => { events.push('agreed?'); return agreed; } },
        '@/lib/admin-test-store': { recordAdminTestIfNeeded: async () => { if (admin === 'unknown') throw Error('Could not verify this account.'); return admin; } },
        '@/lib/channel-match-export': { downloadLocalFile: (name, contents) => { if (!save) throw Error('No room.'); events.push(`saved ${name} ${contents}`); } },
        '@/lib/use-generated-eq-results': { sampleRateResultKeys: () => ['a', 'b'], useEqDeviceLimits: () => ({ limits: {} }), useEqSampleRate: () => ({ sampleRate: 48000 }), useGeneratedEqResults: () => ({ current: { variants: [fit], saved: true } }) },
      },
    });
    const match = () => page.find(node => node.props?.onDownload).props.channelMatch, first = match();
    page.find(node => node.props?.onDownload).props.onDownload(file, fit); await settle(); page.render();
    assert.ok(first && match() === first, 'A message leaves the left and right pair as it is, so nothing is worked out again');
    return [events, text(page.find(node => node.type === 'p' && node.props.role === 'status'))];
  }
  const saved = 'saved Named.txt named', sent = '/api/preference-exports plain', lost = 'Downloaded. The research copy was not saved.';
  assert.deepEqual(await download({}), [[saved, 'agreed?', sent], 'EQ downloaded.']);
  for (const status of [429, 503, 0]) assert.deepEqual(await download({ status }), [[saved, 'agreed?', sent], lost], `The file is there when the research copy answers ${status || 'nothing'}`);
  assert.deepEqual(await download({ admin: 'unknown' }), [[saved, 'agreed?'], lost], 'An account that cannot be checked sends nothing');
  assert.deepEqual(await download({ admin: true }), [[saved, 'agreed?'], 'EQ downloaded.'], 'An admin test sends nothing');
  assert.deepEqual(await download({ agreed: false }), [[saved, 'agreed?'], 'EQ downloaded on this device.'], 'Without an agreement nothing is sent');
  assert.deepEqual(await download({ target: 'my-private-one' }), [[saved, 'agreed?'], 'EQ downloaded on this device.'], 'A target that is not public is never sent');
  for (const list of [false, 'busy']) assert.deepEqual(await download({ list }), [[saved, 'agreed?'], 'EQ downloaded on this device.'], 'Without the list of public targets nothing is sent');
  assert.deepEqual(await download({ target: 'squig-made-up' }).then(([events]) => events[0]), saved);
  assert.deepEqual(await download({ save: false }), [[], 'No room.'], 'A file that was not handed over is not recorded');
}

// 2. The Qudelix rows and the files their download makes
// The math runs outside the page's sandbox, where it is about ten times faster.
const require = createRequire(import.meta.url), loaded = new Map();
function lib(file) {
  if (file.endsWith('.json')) return require(path.resolve(file));
  if (!loaded.has(file)) {
    const own = { exports: {} }; loaded.set(file, own);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
    const find = id => { const base = id.startsWith('@/') ? `site/${id.slice(2)}` : path.join(path.dirname(file), id); return /\.(json|ts)$/.test(base) ? base : `${base}.ts`; };
    new Function('require', 'module', 'exports', code)(id => /^(@\/|\.)/.test(id) ? lib(find(id)) : require(id), own, own.exports);
  }
  return loaded.get(file).exports;
}
const math = Object.fromEntries(['platform-eq-export', 'channel-match-export', 'channel-match-ranking', 'preference-finalize', 'eq-response', 'eq-loudness'].map(name => [`@/lib/${name}`, lib(`site/lib/${name}.ts`)]));
const both = hz.map(at => hill(at, 60, 5, 2) + hill(at, 2600, 8, 1) - hill(at, 8000, 4, .5));
const apart = hz.map(at => hill(at, 150, 1.6, .9) - hill(at, 4200, 2.4, .5));
const measured = side => hz.map((at, i) => [at, both[i] + side * apart[i] / 2]);
const made = (method, count) => ({
  method, bands: count, priority: 'close', preamp: -7, sampleRate: 48000, rms: 0, peakBoost: 4, engineVersion: 'made-up',
  filters: [[60, -5, .5], [2600, -8, 1.1], [8000, 4, 2], ...Array.from({ length: count - 3 }, (_, i) => [200 * 1.3 ** (i % 17), i % 2 ? .3 : -.3, 2])].map(([center, gain, q]) => ({ type: 'PK', hz: center, gain, q })),
});
const plain = value => JSON.parse(JSON.stringify(value));
const observer = class { observe() {} disconnect() {} };
const fits = [made('joint', 5), made('joint', 10), made('joint', 20), made('standard', 10), made('precise', 10)];
const open = (match, siteTheme, variants = fits, props = {}, globals = {}, parts = []) => mount('site/components/eq-candidate-results.tsx', {
  globals: { ...globals, process: { env: {} }, ResizeObserver: observer, document: { documentElement: { dataset: { siteTheme } }, addEventListener() {}, removeEventListener() {} } },
  imports: { ...math, './platform-eq-export': math['@/lib/platform-eq-export'], './generated-eq-comparison': { default: 'comparison' } },
  open: ['EqResultsPlot', ...parts],
  props: Object.assign(props, {
    variants, raw: hz.map((at, i) => [at, both[i]]), target: hz.map(at => [at, 0]),
    limits: { mainBands: 30, channelBands: 10 }, comparisonContext: { headphones: 'Headphone', target: 'Target' }, exportBase: () => 'eq', onDownload() {}, onSave() {}, channelMatch: match,
  }),
});
const pair = { leftPoints: measured(1), rightPoints: measured(-1) };
const preset = { ...pair, channelMatchMode: 'custom', channelMatchPreset: { channels: [0, 1].map(side => ({ preampDb: -2, filters: [300, 3000, 7000].slice(side).map(center => ({ type: 'PK', hz: center, gain: side ? -1 : 1, q: 1 })) })) } };
const level = side => hz.map((at, i) => [at, both[i] + side]);
const louder = { leftPoints: level(1), rightPoints: level(-1) }, alike = { leftPoints: level(0), rightPoints: level(0) };
const uneven = { ...pair, leftLevelDb: 2, rightLevelDb: 0 };
const preamps = { ...pair, channelMatchMode: 'custom', channelMatchPreset: { channels: [{ preampDb: -3, filters: [] }, { preampDb: 0, filters: [] }] } };
const models = ['Qudelix 5K', 'Qudelix 5K Plus'], room30 = [made('joint', 30)];
/** The row of an EQ, and the download panel as the page opens it for the chosen row. */
const rowIn = (page, name) => all(page.tree, node => node.type === 'tr').find(node => all(node, part => part.type === 'span').some(part => text(part) === name));
const panelNode = page => page.find(node => node.props?.basename && node.props.limits);
async function panelOf(page, start) {
  const { props } = panelNode(page), panel = mount('site/components/eq-export-controls.tsx', { imports: math, props: { ...props, start: start ?? props.start } });
  await settle(); panel.render(); return panel;
}
for (const [name, match, says, variants, rows = models, matchPriority] of [
  ['left and right', pair], ['uploaded', preset], ['level only', louder, 'Level only'], ['uploaded preamps', preamps, 'Level only'],
  ['no room for filters', uneven, 'Level only', room30, ['Qudelix 5K Plus']], ['ears alike', alike, 'None'],
  // The least headroom means no left and right filters for this pair.
  ['least headroom', pair, 'None', undefined, models, 'lowestPeak'],
]) {
  const page = open(match, undefined, variants, { matchPriority });
  const rowOf = model => rowIn(page, model);
  // An uploaded match is ready at once. A match that has to be fitted first keeps the places of its rows.
  if (match.channelMatchMode !== 'custom') {
    for (const model of rows) { assert.match(text(rowOf(model)), /Working out…/, `${name}, ${model}: the row says it is not ready`); assert.ok(all(rowOf(model), node => node.type === 'input')[0].props.disabled); }
    assert.ok(!text(page.tree).includes('No generated fit works'), `${name}: nothing is ruled out before the answer`);
    await settle(); page.render();
  }
  assert.ok(!text(page.tree).includes('Working out…'), `${name}: every row is ready`);
  for (const model of [...rows, 'Best fit']) {
    const row = () => rowOf(model), software = model === 'Best fit' && { contents: 'both', destination: 'equalizerapo' };
    const cell = label => text(all(row(), node => node.props?.['data-label'] === label)[0]);
    row().props.onClick(); page.render();
    const panel = await panelOf(page, software || undefined);
    const loudness = text(all(panel.tree, node => node.type === 'div' && text(node).startsWith('Loudness change'))[0]);
    const [left, right = left] = [...loudness.matchAll(/([−+]?)([\d.]+)/g)].map(([, sign, size]) => (sign === '−' ? -1 : 1) * size);
    const shown = Number(cell('Loudness change').match(/^[−+]?[\d.]+/)[0].replace('−', '-')), ears = 10 * Math.log10((10 ** (left / 10) + 10 ** (right / 10)) / 2);
    assert.ok(Math.abs(shown - ears) <= .1001, `${name}, ${model}: the row says ${shown} dB, its files ${ears.toFixed(2)} dB`);
    const counts = text(panel.tree).match(/Left (\d+) · Right (\d+) filters/)?.slice(1).map(Number);
    if (says && !(software && name === 'no room for filters')) assert.equal(cell('Channel Match'), says, `${name}, ${model}`);
    else assert.equal(parseInt(cell('Channel Match')), Math.max(...counts), `${name}, ${model}: the row counts the filters of its files`);
    assert.equal(text(panel.find(node => node.type === 'button' && node.props.className === 'eq-main-action')), software ? 'Download for Equalizer APO' : `${says === 'None' ? 'Download' : 'Get both files'} for ${model}`, `${name}, ${model}: a match is in the download`);
    assert.equal(cell('Loudness change').includes('Main EQ only'), says !== 'None', `${name}, ${model}: the row also says the loudness without the match`);
    if (says === 'Level only' && !software) assert.deepEqual([counts, left !== right], [[0, 0], true], `${name}, ${model}: the files balance the level`);
  }
}

// The file name choices beside a download show the name that its file gets.
{
  const got = [], page = open(preset), panel = mount('site/components/eq-export-controls.tsx', { globals: { crypto },
    imports: { ...math, '@/lib/channel-match-export': { ...math['@/lib/channel-match-export'], downloadLocalFile: name => got.push(name) } },
    props: { ...panelNode(page).props, start: { contents: 'both', destination: 'equalizerapo' }, onDownload: undefined, onRecordedDownload: file => got.push(file.saveAs.filename) } });
  await settle(); panel.render(); panel.find(node => node.type === 'button' && node.props.className === 'eq-main-action').props.onClick(); await settle();
  const choices = all(panel.tree, node => node.type?.name === 'ExportNameEditor')[0]; assert.ok(choices, 'The downloads offer the file name choices');
  assert.deepEqual([...choices.props.names(panel.load('site/lib/export-name-settings.ts').DEFAULT_NAMES)], got, 'and show the name of the file');
}

// The button for the combined Easy Effects file says the level and the name of that file, not those of the EQ alone.
{
  const got = [], page = open(preset), panel = mount('site/components/eq-export-controls.tsx', { globals: { crypto },
    imports: { ...math, '@/lib/channel-match-export': { ...math['@/lib/channel-match-export'], downloadLocalFile: name => got.push(name) } },
    props: { ...panelNode(page).props, start: { contents: 'main', destination: 'easy-effects-json' }, onDownload: undefined, onRecordedDownload: undefined } });
  const draw = async () => { await settle(); panel.render(); panel.render(); }, names = () => [...all(panel.tree, node => node.type?.name === 'ExportNameEditor')[0].props.names(panel.load('site/lib/export-name-settings.ts').DEFAULT_NAMES)];
  const levels = name => all(panel.tree, node => node.type === 'dl' && node.props['aria-label'] === name)[0], value = (list, label) => text(all(list, node => node.type === 'div' && text(node).startsWith(label))[0]).slice(label.length);
  const combined = () => levels('Levels of the EQ + Channel Match file'), download = () => levels('Levels of this download');
  await draw(); const beside = [value(combined(), 'Loudness change of EQ + Channel Match'), value(combined(), 'Its peak headroom')]; assert.notEqual(beside[0], value(download(), 'Loudness change'), 'The match changes the level');
  panel.button('Download EQ + Channel Match (JSON)').props.onClick(); await draw(); assert.equal(got.length, 1); assert.equal(names().length, 2); assert.equal(names()[1], got[0], 'The preview has the name of the combined file');
  all(panel.find(node => node.type === 'label' && text(node).startsWith('What to include')), node => node.type === 'select')[0].props.onChange({ target: { value: 'both' } }); await draw();
  assert.deepEqual([value(download(), 'Loudness change'), value(download(), 'Peak headroom')], beside, 'The levels are those of the same file chosen in the menu'); assert.equal(combined(), undefined); assert.equal(names().length, 1);
}

/** The real worker file on the check's own thread. A job waits until `answer` is called. */
function workshop() {
  const code = ts.transpileModule(fs.readFileSync('site/lib/qudelix.worker.ts', 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const started = [], jobs = [];
  class Worker {
    constructor() { started.push(this); this.self = { postMessage: data => this.onmessage({ data: structuredClone(data) }) }; new Function('self', 'require', 'exports', code)(this.self, () => math['@/lib/platform-eq-export'], {}); }
    postMessage(job) { jobs.push({ worker: this, job: structuredClone(job) }); }
    terminate() { this.stopped = true; }
  }
  /** Runs every job, and those that follow from the answers. Returns the ones that ran. */
  async function answer(...pages) {
    const ran = [];
    for (await settle(); jobs.length; await settle()) for (const { worker, job } of jobs.splice(0)) if (!worker.stopped) { worker.self.onmessage({ data: job }); ran.push(job); }
    for (const page of pages) { page.render(); page.render(); }
    return ran;
  }
  return { Worker, started, jobs, answer };
}

// Advanced Tuning starts with the format chosen last. Only a choice made in a menu is remembered.
{
  const KEY = 'yinyang-export-format-v1', disk = new Map(), localStorage = { getItem: key => disk.get(key) ?? null, setItem: (key, value) => disk.set(key, value), removeItem: key => disk.delete(key) };
  const page = open(preset), base = { ...panelNode(page).props, start: undefined, exact: undefined };
  const controls = more => { const panel = mount('site/components/eq-export-controls.tsx', { globals: { crypto, localStorage }, imports: math, props: { ...base, ...more } }); return {
    panel, pick(label, value) { all(panel.find(node => node.type === 'label' && text(node).startsWith(label)), node => node.type === 'select')[0].props.onChange({ target: { value } }); panel.render(); panel.render(); },
    get now() { return [all(panel.find(node => node.type === 'label' && text(node).startsWith('Format')), node => node.type === 'select')[0].props.value, text(panel.find(node => node.props?.className === 'eq-main-action'))]; } }; };
  const exact = { onDownload() {}, help: '' };
  assert.deepEqual(controls().now, ['txt', 'Download EQ TXT']); assert.deepEqual(controls({ exact }).now, ['exact', 'Download'], 'The first visit starts with the tuning as it plays');
  const one = controls(); one.pick('Format', 'soundsource'); assert.deepEqual(one.now, ['soundsource', 'Download for SoundSource']); const kept = disk.get(KEY);
  one.pick('What to include', 'both'); assert.deepEqual(one.now, ['equalizerapo', 'Download for Equalizer APO'], 'SoundSource has no left and right, so the page switches'); assert.equal(disk.get(KEY), kept, 'and that switch is not remembered');
  assert.deepEqual(controls({ exact }).now, ['soundsource', 'Download for SoundSource']); assert.deepEqual(controls({ fit: undefined }).now, ['equalizerapo', 'Download Channel Match for Equalizer APO']);
  const two = controls({ exact }); two.pick('Format', 'qudelix'); two.pick('Qudelix model', '5k-plus'); assert.deepEqual(controls({ exact }).now, ['qudelix', 'Download for Qudelix 5K Plus'], 'The model is remembered too');
  assert.deepEqual(controls({ start: { contents: 'main', destination: 'qudelix', model: '5k' } }).now, ['qudelix', 'Download for Qudelix 5K'], 'A row made for one device keeps that device');
  const list = open(preset, undefined, fits, {}, { localStorage }); list.render(); assert.match(text(panelNode(list).props.title), /Qudelix 5K Plus$/, 'The list opens on the row of the Qudelix chosen last'); assert.deepEqual(plain(panelNode(list).props.start), { contents: 'both', destination: 'qudelix', model: '5k-plus' });
  two.pick('Format', 'exact'); assert.deepEqual(controls({ exact }).now, ['exact', 'Download']); assert.match(panelNode(open(preset, undefined, fits, {}, { localStorage })).props.title, /Best fit$/); assert.deepEqual(controls().now, ['qudelix', 'Download for Qudelix 5K Plus'], 'Where there is no exact tuning, the app stays');
}

// A chosen Qudelix row keeps its place and its panel while the page draws again or its answer is worked out again.
{
  const { Worker, jobs, answer } = workshop();
  const listen = props => {
    const page = open(props.channelMatch, undefined, fits, props, { Worker }), draw = () => { page.render(); page.render(); };
    return { page, draw, change: more => { Object.assign(props, more); draw(); }, pick: name => { rowIn(page, name).props.onClick(); draw(); },
      look() { const { waiting, title, start, limits } = panelNode(page).props, [on] = all(page.tree, node => node.type === 'input' && node.props.checked); return structuredClone({ on: on.props.id.split('-').slice(3).join('-'), waiting, title, start, limits }); },
      answer: () => answer(page) };
  };
  const held = listen({ channelMatch: pair }); await held.answer(); held.pick('Qudelix 5K Plus');
  const chosen = held.look(); assert.deepEqual([chosen.on, chosen.waiting, chosen.title, chosen.start], ['5k-plus', false, 'Download · Qudelix 5K Plus', { contents: 'both', destination: 'qudelix', model: '5k-plus' }]);
  held.draw(); await settle(); assert.deepEqual([held.look(), jobs.length], [chosen, 0], 'Drawing the page again starts nothing');
  held.change({ matchPriority: 'lowestPeak' }); await settle(); assert.deepEqual([jobs.length, held.look().on, held.look().waiting, held.look().title, held.look().start], [3, '5k-plus', true, chosen.title, chosen.start], 'The chosen row stays while its answer is awaited');
  const panel = mount('site/components/eq-export-controls.tsx', { imports: math, props: panelNode(held.page).props });
  for (const label of ['Get both files for Qudelix 5K Plus', 'Keep a copy in My Collection']) assert.equal(panel.button(label).props.disabled, true, `${label} waits for the answer`);
  await held.answer(); assert.deepEqual([held.look().on, held.look().waiting, held.look().title], ['5k-plus', false, chosen.title]);

  const later = listen({ channelMatch: undefined }); await later.answer(); later.pick('Qudelix 5K'); assert.equal(later.look().start.contents, 'main');
  later.change({ channelMatch: pair, availableMatch: pair }); assert.deepEqual([later.look().on, later.look().waiting, later.look().start], ['5k', true, { contents: 'both', destination: 'qudelix', model: '5k' }], 'A match that is added opens the Qudelix files, not a text file');
  await later.answer(); assert.deepEqual([later.look().on, later.look().waiting, later.look().start.contents], ['5k', false, 'both']);
}

// One left/right pair is fitted once. Another EQ, format or priority only chooses again, or asks for nothing at all.
{
  const ranking = lib('site/lib/channel-match-ranking.ts'), rank = ranking.rankAutomaticChannelMatches; let fittings = 0;
  ranking.rankAutomaticChannelMatches = (...input) => { fittings++; return rank(...input); };
  const { Worker, started, jobs, answer } = workshop(), own = { leftPoints: measured(1.2), rightPoints: measured(-1.2) };
  const props = { basename: 'eq', title: 'EQ', fit: fits[0], match: own, limits: { mainBands: 30, channelBands: 10 }, start: { contents: 'both', destination: 'equalizerapo' } };
  const panel = mount('site/components/eq-export-controls.tsx', { imports: math, props, globals: { Worker } });
  const ready = () => !panel.find(node => node.props?.className === 'eq-main-action').props.disabled;
  const show = more => { Object.assign(props, more); panel.render(); panel.render(); };
  const pick = (label, value) => { all(panel.find(node => node.type === 'label' && text(node).startsWith(label)), node => node.type === 'select')[0].props.onChange({ target: { value } }); show(); };
  await answer(panel); assert.deepEqual([started.length, fittings, ready()], [1, 1, true]);
  for (const change of [() => pick('Format', 'easy-effects-json'), () => show({ fit: fits[2] }), () => show({ matchPriority: 'lowestPeak' })]) {
    change(); assert.ok(!ready(), 'No file is offered before its own match'); assert.equal((await answer(panel)).length, 1); assert.ok(ready());
  }
  assert.deepEqual([started.length, fittings], [1, 1], 'The same worker chooses from the same fit');
  for (const change of [() => pick('Format', 'phone-eq'), () => show({ fit: fits[1] }), () => pick('What to include', 'match'), () => { show({ matchPriority: 'recommended', fit: fits[0] }); pick('What to include', 'both'); pick('Format', 'equalizerapo'); }]) {
    change(); assert.ok(ready(), 'A match that does not depend on the change stays'); assert.equal((await answer(panel)).length, 0);
  }
  // Only the last of several quick changes is worked out after the one that runs.
  show({ limits: { mainBands: 30, channelBands: 9 } }); await settle(); for (const channelBands of [8, 7, 6]) show({ limits: { mainBands: 30, channelBands } });
  assert.deepEqual((await answer(panel)).map(job => job.request.bands), [9, 6]); assert.ok(ready());
  // Another pair gets a new worker. If that one fails, the page does the work and does not try it again for this pair.
  show({ match: { ...own, leftLevelDb: 1 } }); await settle(); assert.deepEqual([started.length, started[0].stopped], [2, true]);
  jobs.splice(0); started[1].onerror(); await answer(panel); assert.ok(ready() && started[1].stopped);
  show({ fit: fits[2] }); assert.equal((await answer(panel)).length, 0); assert.ok(ready()); assert.equal(started.length, 2);
  show({ match: own, limits: { mainBands: 30, channelBands: 5 } }); await answer(panel); assert.ok(ready() && !started[2].stopped);
  panel.unmount(); await settle(); assert.ok(started[2].stopped, 'Nothing stays behind when the panel is left');

  // The results and the download beside them share an answer.
  const again = { ...own }, page = open(again, undefined, fits, { matchPriority: 'lowestRms' }, { Worker }, ['EqExportControls']);
  await answer(page);
  const choose = all(page.find(node => node.type === 'label' && text(node).startsWith('What to include')), node => node.type === 'select')[0].props.onChange;
  for (const value of ['match', 'both']) { choose({ target: { value } }); page.render(); page.render(); assert.equal((await answer(page)).length, 0, `${value}: the results already have this match`); }
  page.unmount(); ranking.rankAutomaticChannelMatches = rank;
}

// 3. Two EQs side by side are heard at the rate they were made for
{
  const dialog = { showModal() {}, close() {}, querySelector: () => ({ focus() {} }) };
  for (const [rate, allowed, asked] of [[96000, true, [96000]], [44100, true, [44100]], [48000, true, [undefined]], [96000, false, []]]) {
    const contexts = [], AudioContext = class { constructor(options) { if (options && !allowed) throw Error('Not supported'); contexts.push(this); this.asked = options?.sampleRate; this.state = 'suspended'; } async close() { this.state = 'closed'; } };
    const page = mount('site/components/generated-eq-comparison.tsx', {
      host: dialog, globals: { process: { env: {} }, AudioContext, HTMLElement: class {}, document: { body: {}, activeElement: null } }, imports: { 'react-dom': { createPortal: node => node }, './blind-eq-listener': { default: 'listener' } },
      props: { quick: true, variants: [made('joint', 10), made('standard', 10)].map(fit => ({ ...fit, sampleRate: rate })), signature: 's', context: { headphones: 'Headphone', target: 'Target' }, onClose() {}, onChoose() {} },
    });
    const { listeningPool } = page.load('site/lib/music-catalog.ts'), jukebox = () => page.find(node => node.props?.onPick).props;
    for (const { url } of listeningPool.slice(0, 2)) { jukebox().onPick({ id: url }); page.render(); }
    assert.deepEqual(contexts.map(context => context.asked), asked, `${rate} Hz: one sound for every song`);
    assert.equal(page.find(node => node.type === 'listener').props.context, contexts[0]);
    assert.equal(text(page.tree).includes('This browser can’t play at 96 kHz'), !allowed, 'A browser that refuses the rate still plays, and the page says so');
    const match = () => page.find(node => node.type === 'input' && node.props.type === 'checkbox');
    const listener = () => page.find(node => node.type === 'listener').props;
    const presets = listener().presets;
    assert.equal(listener().match, true);
    for (const checked of [false, true]) {
      match().props.onChange({ target: { checked } });
      page.render();
      assert.equal(listener().match, checked);
      assert.deepEqual(listener().presets, presets, 'Changing levels leaves the exported preamps and filters intact');
    }
    page.unmount(); assert.ok(contexts.every(context => context.state === 'closed'));
  }
}

// 4. A blind ranking is saved without its curves, and one that was saved earlier still opens
{
  const { createGeneratedComparison, generatedSignature, recordGeneratedComparison, restoreGeneratedComparison, savedGeneratedComparison } = lib('site/lib/generated-eq-comparison.ts');
  const signature = generatedSignature({ raw: hz.map((at, i) => [at, both[i]]), target: hz.map(at => [at, 0]), channelMatch: pair }, fits), key = 'yinyang-generated-eq-comparisons-v1:made-up';
  let run = createGeneratedComparison(signature, [0, 1, 2, 3, 4], fits, () => .4, 48000);
  for (let i = 0; i < 12; i++) run = recordGeneratedComparison(run, ['a', 'b', 'tie', 'skip'][i % 4], `file:${i}`, { heard: [3, 4], start: 0, seconds: 15 }, () => .4);
  const saved = savedGeneratedComparison(run, key);
  assert.deepEqual(restoreGeneratedComparison(saved, signature, fits, key), run, 'Every choice, the order and the open pair come back');
  assert.deepEqual(restoreGeneratedComparison(JSON.stringify(run), signature, fits, key), run, 'So does a ranking saved with its curves');
  assert.equal(restoreGeneratedComparison(saved, `${signature} `, fits, 'another key'), null, 'Another set does not open it');
  assert.ok(saved.length * 5 < JSON.stringify(run).length, 'The curves are not stored');
}

// 5. Deleting a file name preset by keyboard keeps the focus in the form
{
  const page = mount('site/components/export-name-choices.tsx', { props: { names: () => ['File.txt'] } }), focused = [];
  const watch = () => { for (const [type, name] of [['select', 'menu'], ['input', 'name']]) for (const node of all(page.tree, node => node.type === type && node.props.ref)) node.props.ref.current.focus = () => focused.push(name); };
  const save = name => {
    page.find(node => node.type === 'input' && node.props.placeholder === 'Preset name').props.onChange({ target: { value: name } }); page.render();
    page.find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); page.render();
  };
  const remove = name => { watch(); page.button(`Delete ${name}`).props.onClick(); page.render(); };
  const date = page.find(node => node.type === 'label' && text(node) === 'Date');
  all(date, node => node.type === 'input')[0].props.onChange({ target: { checked: true } }); page.render();
  save('One'); save('Two'); remove('One'); remove('Two');
  assert.deepEqual(focused, ['menu', 'name'], 'To the menu while a preset is left, then to the name field');
}

// 6. The graph in Mono
{
  const showAll = page => { all(page.tree, node => node.type === 'button' && text(node) === 'Show all')[0].props.onClick(); page.render(); return all(page.tree, node => node.props?.['data-eq-curve']); };
  const dark = open(undefined), mono = open(undefined, 'mono');
  assert.equal(new Set(showAll(dark).map(line => line.props.stroke)).size, 5, 'Every fit keeps its color in Dark');
  assert.equal(all(dark.tree, node => node.props?.className === 'eq-curve-number').length, 0);
  const lines = showAll(mono); assert.equal(lines.length, 5);
  assert.equal(new Set(lines.map(line => line.props.stroke)).size, 3, 'The other fits differ by shade');
  assert.deepEqual(lines.filter(line => line.props.strokeWidth === 4).map(line => line.props.stroke), ['var(--yy-text)'], 'The chosen fit is thick, in full ink');
  for (const page of [dark, mono]) {
    const dashed = all(page.tree, node => node.type === 'path' && node.props.strokeDasharray), fits = all(page.tree, node => node.props?.['data-eq-curve']);
    assert.ok(dashed.length && !fits.some(line => line.props.strokeDasharray), 'Only the target is dotted');
  }
  assert.doesNotMatch(fs.readFileSync('site/components/eq-candidate-results.css', 'utf8'), /dasharray|repeating-linear/, 'No pattern comes from the styles');
  assert.deepEqual(all(mono.tree, node => node.props?.className === 'eq-curve-number').map(text), ['1', '2', '3', '4', '5']);
  const svg = mono.find(node => node.type === 'svg'), end = 720 - 38 + 19, tags = all(svg, node => node.type === 'text' && node.props.x === end);
  assert.deepEqual(tags.map(text).sort(), ['1', '2', '3', '4', '5'], 'Every line ends in its number');
  tags.slice(1).forEach((tag, i) => assert.ok(tag.props.y - tags[i].props.y > 11.99, 'The numbers do not touch'));
}
console.log('PASS: downloads arrive first, Qudelix rows match their files and stay chosen, one pair is fitted once, Mono numbers every line, two EQs play at their own rate, and rankings are saved without their curves');
