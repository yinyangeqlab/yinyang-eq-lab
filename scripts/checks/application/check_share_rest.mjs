// Around a shared shootout, in a real browser: an own song that opens late, sound that the system stops, a link that has ended,
// targets that do not load or are gone, and the lists and links of the person who shared it.
// listening-browser.mjs says how to start it. Names after the command run only the checks that contain them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SLOW, focused, mentions, pause, press, run, said, songFile, started } from '../listening-browser.mjs';
import { BAND_HZ, planRounds, summarize } from '../../../site/lib/embed-shootout.ts';

// The browser is started with this time zone: there the first hours of a UTC day belong to the day before.
process.env.TZ = 'America/New_York';
const ID = 'abcdefghjk', KEY = 'a'.repeat(43), LIST = 'yinyang-embed-shootouts-v1';
const curves = ['Hidden Bass', 'Hidden Treble'].map((name, index) => ({ id: `t${index}`, name, credit: 'Made up', license: 'MIT', licenseUrl: 'https://example.com', sourceUrl: 'https://example.com', changes: '', bands: BAND_HZ.map(hz => (index ? hz > 3500 : hz < 170) ? 8 : 0) }));
const config = signals => ({ id: ID, title: 'Two Curves', hz: BAND_HZ, bands: curves.map(curve => curve.bands), trims: [-3, -1], rounds: signals.map(signal => ({ a: 0, b: 1, signal })), runs: 0 });
const reveal = { reveal: curves, crowd: { runs: 1, targets: [0, 1].map(index => ({ index, score: 0, favorite: 0 })) } };
const button = (page, name) => page.getByRole('button', { name, exact: true });
const words = page => page.evaluate(() => document.querySelector('main').innerText.replace(/\s+/g, ' '));
const wide = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const focusOn = (page, name) => page.waitForFunction(text => { const node = document.activeElement; return node !== document.body && (node.getAttribute('aria-label') ?? node.innerText ?? '').includes(text); }, name, { timeout: 8000 }).catch(async () => assert.fail(`The focus is on "${await focused(page)}", not on "${name}".`));
/** Runs in the page: `__context` is its audio, `__loops` the length of every sound that was started, and each file opens after `__opens.shift()` ms. */
const watch = () => {
  window.__loops = []; window.__opens = [];
  const Context = window.AudioContext, start = AudioBufferSourceNode.prototype.start, decode = BaseAudioContext.prototype.decodeAudioData;
  window.AudioContext = class extends Context { constructor(...options) { super(...options); window.__context = this; } };
  AudioBufferSourceNode.prototype.start = function (...when) { if (!(this.context instanceof OfflineAudioContext)) window.__loops.push(Math.round(this.buffer.duration)); return start.apply(this, when); };
  BaseAudioContext.prototype.decodeAudioData = async function (data) { await new Promise(resolve => setTimeout(resolve, window.__opens.shift() ?? 0)); return decode.call(this, data); };
};
async function shared(open, signals, path = `/embed/${ID}`) {
  const result = await open(path, { init: watch, answers: { [`GET /api/embed-shootouts/${ID}`]: config(signals), [`POST /api/embed-shootouts/${ID}/votes`]: reveal } });
  await button(result.page, 'Start listening').waitFor(SLOW); return result;
}
const field = page => page.locator('.es-file input'), label = page => page.locator('.es-file span').innerText();
/** Chooses a file as a person does: the browser reports nothing if the field already holds it. */
async function choose(page, file) { const [chooser] = await Promise.all([page.waitForEvent('filechooser', SLOW), field(page).click(SLOW)]); await chooser.setFiles(file); }
const sideReady = page => page.waitForFunction(() => document.querySelector('.es-side-a[aria-pressed=true]') && document.querySelector('.es-card').getAttribute('aria-busy') !== 'true', null, SLOW);
const canVote = page => page.locator('[data-vote-choice=a]').isEnabled();
async function round(page) { await sideReady(page); for (const side of ['a', 'b']) { await press(page, page.locator(`.es-side-${side}`)); await pause(2600); } await page.waitForFunction(() => !document.querySelector('[data-vote-choice=a]').disabled, null, SLOW); await press(page, page.locator('[data-vote-choice=a]')); }

const offered = ['One', 'Two', 'Three'].map((name, index) => ({ id: `t${index}`, name: `Made Up ${name}`, credit: 'Browser check', license: 'MIT' }));
const list = { targets: offered, min: 2, max: 4 }, entry = (id, title) => ({ id, key: KEY, title, created: 1.7e12 });
const create = (open, options = {}) => open('/share-shootout', { answers: { 'GET /api/embed-shootouts': list, 'POST /api/embed-shootouts': { id: ID, manageKey: KEY } }, ...options });
const entries = page => page.evaluate(name => JSON.parse(localStorage[name] ?? '[]').map(item => item.id), LIST);
/** The private results of runs that ended in these hours after the start of December 1, 2026 (UTC). */
async function results(open, hours, targets, options = {}) {
  const from = Date.UTC(2026, 11, 1) / 36e5, runs = hours.map(hour => ({ hour: from + hour, kind: 'iem', sighted: false, picks: planRounds(2).map(({ a, b }) => [a, b, 0, 0, 0]) }));
  const result = await open(`/s/${ID}/results#key=${KEY}`, { ...options, answers: { [`GET /api/embed-shootouts/${ID}/results`]: { id: ID, title: 'Made Up', createdAt: 1, expiresAt: Date.now() + 1e9, targets, summary: summarize(2, runs), runs, ownerShare: { enabled: false, at: null, notice: null, currentNotice: '' } } } });
  await result.page.getByRole('heading', { name: 'How the Targets Rank' }).waitFor(SLOW); return result;
}
async function saved(page, name) { const [file] = await Promise.all([page.waitForEvent('download', SLOW), press(page, name)]); return readFileSync(await file.path(), 'utf8'); }

await run({
  'own song: Start waits until it is open, and each round is sent as what was played': async open => {
    const { page, server } = await shared(open, ['noise', 'beat']); await page.evaluate(() => { window.__opens = [2500]; }); await said(page);
    await field(page).setInputFiles(songFile('beat', 7, 16000)); await page.getByText('Opening your file…').waitFor(SLOW); await press(page, 'Start listening'); await pause(500);
    assert.equal(await page.locator('.es-switch').count(), 0, 'Nothing starts while the song is being opened.'); assert.equal(await focused(page), 'Start listening');
    await page.getByText('Using “beat.wav”').waitFor(SLOW); const told = await said(page); assert.ok(told.includes('Opening your file…') && told.includes('Your file is ready.'), `It is announced: ${told}`);
    await press(page, 'Start listening');
    for (let step = 0; step < 2; step++) { await sideReady(page); assert.equal(await page.locator('.es-source').innerText(), 'Your file'); assert.deepEqual(await mentions(page, ['Hidden Bass', 'Hidden Treble']), []); await round(page); }
    await page.locator('.es-reveal').waitFor(SLOW); assert.deepEqual(await page.evaluate(() => window.__loops), [7, 7]); assert.deepEqual(server.sent.find(row => /votes$/.test(row.call)).body.picks.map(pick => pick.signal), ['file', 'file']);
  },
  'own song: going back while it opens keeps the built-in sounds for the whole run': async open => {
    const { page, server } = await shared(open, ['noise', 'beat']); await page.evaluate(() => { window.__opens = [4000]; });
    await field(page).setInputFiles(songFile('beat', 7, 16000)); await press(page, 'Go back to the built-in sounds'); assert.equal(await label(page), 'Use my own audio instead (optional)'); await press(page, 'Start listening');
    // The rounds come in any order.
    const seen = []; for (let step = 0; step < 2; step++) { await sideReady(page); seen.push(await page.locator('.es-source').innerText()); await round(page); } await page.locator('.es-reveal').waitFor(SLOW);
    const loops = { 'Pink noise': 12, 'Beat & bass': 10 }; assert.deepEqual([...seen].sort(), Object.keys(loops).sort()); assert.deepEqual(await page.evaluate(() => window.__loops), seen.map(name => loops[name]), 'The late song is never played.');
    assert.deepEqual(server.sent.find(row => /votes$/.test(row.call)).body.picks.sort((a, b) => a.round - b.round).map(pick => pick.signal), ['noise', 'beat']);
  },
  'own song: the last choice wins, and the same file can be chosen again': async open => {
    const { page } = await shared(open, ['noise']), first = songFile('beat', 5, 16000), second = { ...songFile('beat', 3, 16000), name: 'second.wav' }; await page.evaluate(() => { window.__opens = [2500, 300]; });
    await choose(page, first); await pause(200); await choose(page, second); await page.getByText('Using “second.wav”').waitFor(SLOW); await pause(2800); assert.equal(await label(page), 'Using “second.wav”', 'An older file does not come back.');
    await press(page, 'Go back to the built-in sounds'); await choose(page, second); await page.getByText('Using “second.wav”').waitFor(SLOW);
    const broken = { name: 'broken.wav', mimeType: 'audio/wav', buffer: Buffer.from('nothing') };
    for (let time = 0; time < 2; time++) { await said(page); await choose(page, broken); await page.getByRole('alert').getByText('could not read that audio file').waitFor(SLOW); await pause(200); assert.ok((await said(page)).some(text => /could not read/.test(text)), 'Each failure is announced.'); assert.equal(await label(page), 'Use my own audio instead (optional)'); }
    await choose(page, second); await page.getByText('Using “second.wav”').waitFor(SLOW); await press(page, 'Start listening'); await sideReady(page); assert.deepEqual(await page.evaluate(() => window.__loops), [3]);
  },
  'sound that the system stops does not count as heard, and counts again when it is back': async open => {
    const { page } = await shared(open, ['noise']); await press(page, 'Start listening'); await sideReady(page);
    const state = side => page.locator(`.es-side-${side} .es-state`).innerText(); assert.equal(await state('a'), 'Playing');
    await page.evaluate(() => window.__context.suspend()); await pause(400); assert.equal(await state('a'), 'Selected'); await button(page, 'Play').waitFor(SLOW); await pause(2600);
    await press(page, page.locator('.es-side-b')); await pause(2600); assert.equal(await canVote(page), false, 'A was heard for a moment only.');
    await press(page, page.locator('.es-side-a')); await pause(1000); await page.evaluate(() => window.__context.suspend()); await pause(400); assert.equal(await state('a'), 'Selected');
    await page.evaluate(() => window.__context.resume()); await pause(400); assert.equal(await state('a'), 'Playing', 'The page says what is heard.'); await page.waitForFunction(() => !document.querySelector('[data-vote-choice=a]').disabled, null, SLOW);
    await press(page, 'Pause'); await pause(400); assert.equal(await state('a'), 'Selected'); await button(page, 'Play').waitFor(SLOW);
  },
  'a link that has ended offers a new shootout; other errors offer to reload': async open => {
    for (const [status, error, reload] of [[404, 'This shootout has ended or does not exist.', 0], [503, 'This shootout could not be loaded. Try again.', 1]]) {
      const { page } = await open(`/s/${ID}`, { server: { [`embed-shootouts/${ID}`]: async route => { await route.fulfill({ status, json: { error } }); return true; } } });
      await page.getByRole('alert').getByText(error).waitFor(SLOW); assert.equal(await button(page, 'Reload comparison').count(), reload); assert.equal(await page.getByRole('link', { name: 'Make a new shootout' }).count(), 1); assert.doesNotMatch(await words(page), /not yet sent/);
    }
  },
  'an error during a run warns that reloading clears the choices': async open => {
    const { page } = await shared(open, ['noise']); await page.context().route(/song-peaks\.worker/, route => route.abort()); await page.reload(SLOW); await press(page, 'Start listening');
    await page.getByText('could not be set equally loud').waitFor(SLOW); assert.match(await words(page), /clears any choices not yet sent/); assert.equal(await button(page, 'Reload comparison').count(), 1);
  },
  'create: targets that did not load can be loaded again': async open => {
    const { page, server } = await create(open, { server: { 'embed-shootouts': 503 } }); await button(page, 'Try again').waitFor(SLOW); assert.ok((await said(page)).some(text => /refused/.test(text)), 'The reason is announced.');
    await press(page, 'Try again'); await page.waitForFunction(() => window.__said.some(text => /refused/.test(text)), null, SLOW); assert.equal(await focused(page), 'Try again');
    server['embed-shootouts'] = undefined; await press(page, 'Try again'); await page.getByRole('checkbox', { name: 'Made Up One' }).waitFor(SLOW); await focusOn(page, 'Choose 2–4 targets'); assert.equal(await button(page, 'Try again').count(), 0);
    await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => document.activeElement.type), 'checkbox', 'The targets come next.');
  },
  'create: three copy buttons with their own names say what happened and keep the focus': async open => {
    const { page } = await create(open); await started(page); for (const name of ['One', 'Two']) { const box = page.getByRole('checkbox', { name: `Made Up ${name}` }); await box.waitFor(SLOW); await box.focus(); await page.keyboard.press('Space'); }
    await press(page, 'Create shootout'); await focusOn(page, 'Share It');
    // The browser refuses the clipboard, as inside a frame on another site.
    await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('Refused.'); }; window.__copied = []; document.execCommand = () => { window.__copied.push(document.activeElement.value); return !window.__refuse; }; });
    for (const name of ['Copy share link', 'Copy embed code', 'Copy private results link']) { await said(page); await press(page, name); await page.waitForFunction(() => window.__said.includes('Copied.'), null, SLOW); assert.equal(await focused(page), name); }
    const [link, code, own] = await page.evaluate(() => window.__copied); assert.match(link, /\/s\/abcdefghjk$/); assert.match(code, /^<iframe /); assert.match(own, /results#key=a{43}$/);
    await said(page); await press(page, 'Copy private results link'); await page.waitForFunction(() => window.__said.includes('Copied.'), null, SLOW); assert.equal(await page.locator('.em-copy-status').filter({ hasText: 'Copied.' }).count(), 1, 'Only the last one is marked.');
    await page.evaluate(() => { window.__refuse = true; }); await press(page, 'Copy share link'); await page.getByText('Select the field and copy it manually').waitFor(SLOW); assert.equal(await focused(page), 'Copy share link');
  },
  'create: a shootout can be taken off the list of this device and put back': async open => {
    const { page, server } = await create(open, { storage: { [LIST]: [entry('one1111111', 'First'), entry('two2222222', 'Second'), entry('three33333', 'Third')] } }), start = ['one1111111', 'two2222222', 'three33333'];
    await press(page, 'Remove “Second” from this list'); await focusOn(page, 'Undo'); assert.ok((await said(page)).some(text => /Removed “Second”/.test(text))); assert.deepEqual(await entries(page), [start[0], start[2]]);
    await press(page, 'Undo'); await focusOn(page, 'Second'); assert.deepEqual(await entries(page), start, 'It is back in its place.');
    for (const name of ['First', 'Second', 'Third']) await press(page, `Remove “${name}” from this list`); await focusOn(page, 'Undo'); assert.deepEqual(await entries(page), []); await press(page, 'Undo'); await focusOn(page, 'Third'); assert.deepEqual(await entries(page), [start[2]]);
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); }; }); await press(page, 'Remove “Third” from this list'); await page.getByText('This browser could not change the list.').waitFor(SLOW); assert.equal(await page.locator('.em-saved li').count(), 1);
    assert.deepEqual(server.sent.filter(row => /embed/.test(row.call)), [], 'The shootout itself is not changed.');
  },
  'create: a full list says that the next shootout replaces the last entry': async open => {
    for (const size of [49, 50]) { const { page } = await create(open, { storage: { [LIST]: Array.from({ length: size }, (_, index) => entry(`id${index}`, `Entry ${index}`)) } }); await page.locator('.em-saved li').first().waitFor(SLOW); assert.equal(await page.getByText('This list is full').count(), size === 50 ? 1 : 0); }
  },
  'create: a title in one long word does not move the page sideways': async open => {
    for (const title of ['x'.repeat(80), 'Headphone_Shootout_2026_Final', 'A Title of Usual Length for a Shootout']) for (const width of [320, 1280]) {
      const { page } = await create(open, { width, storage: { [LIST]: [entry(ID, title)] } }); await page.locator('.em-saved li').waitFor(SLOW); assert.ok(await wide(page) <= 0, `${title.slice(0, 30)} at ${width} px`); await press(page, /^Remove/); await focusOn(page, 'Undo'); assert.ok(await wide(page) <= 0, 'Nor does the line that says it was removed.'); await page.context().close();
    }
  },
  'results: a link that is refused may belong to a shootout that has ended': async open => {
    const { page } = await open(`/s/${ID}/results#key=${KEY}`, { server: { [`embed-shootouts/${ID}/results`]: async route => { await route.fulfill({ status: 404, json: { error: 'This results link is not valid.' } }); return true; } } });
    await page.getByRole('alert').getByText('The shootout may also have ended or been deleted.').waitFor(SLOW);
  },
  'results: without its targets a shootout shows numbers for names': async open => {
    for (const targets of [[], curves]) {
      const { page } = await results(open, [1, 30], targets), names = targets.length ? ['Hidden Bass', 'Hidden Treble'] : ['Target 1', 'Target 2'], text = await words(page);
      assert.match(text, /2 targets · created/); assert.equal(/no longer available/.test(text), !targets.length); for (const name of names) assert.ok(text.includes(name), name);
      const csv = await saved(page, 'Download spreadsheet (CSV)'), json = JSON.parse(await saved(page, 'Download full data (JSON)'));
      assert.deepEqual(await mentions(page, ['undefined']), []); assert.doesNotMatch(csv, /undefined/); assert.match(csv, new RegExp(`"${names[0]}","${names[1]}","${names[0]}"`)); assert.deepEqual(json.targets.map(target => target.name), names); assert.equal(json.runs.length, 2);
    }
  },
  'results: Activity names UTC days, with the days between': async open => {
    // Runs on December 6, 24 and 25.
    const { page } = await results(open, [5 * 24 + 1, 5 * 24 + 2, 23 * 24, 24 * 24 + 23], curves), bars = await page.locator('.em-spark i').evaluateAll(nodes => nodes.map(node => [node.title, node.offsetHeight]));
    assert.equal(bars.length, 20); assert.deepEqual([bars[0][0], bars[1][0], bars[18][0], bars[19][0]], ['Dec 6, 2026: 2', 'Dec 7, 2026: 0', 'Dec 24, 2026: 1', 'Dec 25, 2026: 1']); assert.ok(bars[0][1] > bars[18][1] && bars[18][1] > bars[1][1], 'The heights follow the numbers.');
    assert.equal(await page.locator('.em-spark').getAttribute('aria-label'), 'Completed runs per day. Dec 6, 2026: 2; Dec 24, 2026: 1; Dec 25, 2026: 1. No runs on the days between.'); assert.match(await words(page), /\(UTC\), Dec 6, 2026 to Dec 25, 2026\./);
    assert.equal(await page.evaluate(() => new Date(Date.UTC(2026, 11, 6, 1)).getDate()), 5, 'The browser is west of UTC.');
    const long = await results(open, [0, 100 * 24, 101 * 24], curves, { width: 320 }); assert.equal(await long.page.locator('.em-spark i').count(), 30); assert.match(await words(long.page), /Earlier runs are in the spreadsheet below/); assert.ok(await wide(long.page) <= 0);
  },
});
console.log('A shared shootout keeps its sounds, counts and names right when something goes wrong, and its maker can manage it.');
