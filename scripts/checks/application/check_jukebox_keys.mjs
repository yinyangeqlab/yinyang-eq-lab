// Uses the Jukebox by keyboard in a real browser: the arrow keys beside a page's own player, what a screen reader is told,
// where the focus is after a control reached its end or a song left the playlist, plus search, song names and dropped files.
// listening-browser.mjs says how to start it. Names after the command run only the checks that contain them.
import assert from 'node:assert/strict';
import { SLOW, focused, pause, press, run, said, songFile, started } from '../listening-browser.mjs';

const own = { name: 'own.wav', mimeType: 'audio/wav', buffer: songFile('steady', 60, 16000).buffer };
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).first();
const titles = page => page.locator('.jb .jb-title strong').innerText();
const search = async (page, text) => { await page.getByLabel('Search Jukebox').fill(text); await pause(150); return page.locator('.jb-stage [data-jb-song]').count(); };
/** The library in one of its four views, once the page can be used. */
async function library(open, { view = 'Jukebox', ...options } = {}) {
  const result = await open('/music-library', { storage: { 'yy-jukebox-view': view, 'yy-jukebox-details': 'off' }, ...options }), { page } = result;
  await started(page); await page.waitForFunction(name => document.querySelector(`.jb [aria-label="${name}"]`)?.getAttribute('aria-pressed') === 'true', view, SLOW);
  return result;
}
/** A song of the listener's own, whose waveform and dynamics can be used. */
async function withOwnSong(page) {
  await page.locator('.jb input[type=file]').setInputFiles(own); await page.locator('.jb-song strong', { hasText: 'own' }).waitFor(SLOW);
  await press(page, 'Play Jukebox'); await page.waitForFunction(() => document.querySelector('.jb-zoom')?.innerText.includes('×') && !document.querySelector('.jb [aria-label="Expand dynamics"]').disabled, null, SLOW);
}
/** Presses a control until it stops changing, then once more. */
async function toTheEnd(page, name, state, limit = 24) {
  const control = button(page, name); await control.focus(SLOW);
  for (let i = 0, before; i < limit && before !== (before = await state()); i++) { await page.keyboard.press('Enter'); await pause(60); }
  assert.equal(await focused(page), name, `${name} keeps the focus at its end.`);
  const end = await state(); await page.keyboard.press('Space'); await pause(100);
  assert.deepEqual([await focused(page), await state()], [name, end], `${name} does nothing more at its end.`);
  assert.equal(await control.getAttribute('aria-disabled'), 'true', `${name} says that it cannot be used.`);
}
const drop = (page, name, type) => page.evaluate(([name, type, bytes]) => {
  const data = new DataTransfer(); data.items.add(new File([Uint8Array.from(atob(bytes), letter => letter.charCodeAt(0))], name, { type }));
  const jukebox = document.querySelector('.jb'); for (const event of ['dragenter', 'dragover', 'drop']) jukebox.dispatchEvent(new DragEvent(event, { bubbles: true, cancelable: true, dataTransfer: data }));
}, [name, type, own.buffer.subarray(0, 64000).toString('base64')]);

await run({
  'Advanced Tuning: arrow keys and Space in the Jukebox leave the page\'s song alone': async open => {
    const { page } = await open('/preference-tuning', { storage: { 'yy-jukebox-details': 'off' } }); await started(page);
    await press(page, 'Music'); await press(page, 'Open Jukebox'); await page.locator('.jb input[type=file]').setInputFiles(own, SLOW); await page.locator('.jb-song strong', { hasText: 'own' }).waitFor(SLOW);
    await press(page, 'Play Jukebox'); await page.waitForFunction(() => document.querySelector('.jb audio').currentTime > .2, null, SLOW);
    await page.keyboard.press('Escape'); await page.getByText('Use this song?', { exact: true }).waitFor(SLOW);
    await page.waitForFunction(() => document.querySelector('.jb audio').paused, null, SLOW);
    await press(page, 'Keep browsing'); await page.keyboard.press('Escape');
    await press(page, page.getByRole('dialog', { name: 'Use this song?' }).getByRole('button', { name: 'Use song' })); await page.waitForFunction(() => [...document.querySelectorAll('audio')].some(node => !node.closest('.jb') && node.duration > 50), null, SLOW);
    assert.equal(await focused(page), 'Open Jukebox', 'The opener gets focus after choosing a song.');
    await press(page, 'Open Jukebox');
    const player = () => page.evaluate(() => { const node = [...document.querySelectorAll('audio')].find(node => !node.closest('.jb') && node.duration > 50); return { at: node.currentTime, paused: node.paused }; });
    const untouched = async what => assert.deepEqual(await player(), { at: 0, paused: true }, `${what} moved or started the page's song.`);
    await press(page, page.locator('.jb-tabs button').first(), 'Enter');
    const covers = page.locator('.jb-deck'), before = await titles(page); await covers.focus();
    await page.keyboard.press('Home'); const first = await titles(page); await page.keyboard.press('ArrowRight'); await pause(100);
    assert.notEqual(await titles(page), first, `ArrowRight on the covers does not move them (${before}).`); await untouched('An arrow key on the covers');
    await press(page, 'Player options'); await press(page, 'Off'); const front = await titles(page); await covers.focus(); await page.keyboard.press('Space'); await pause(300);
    assert.equal(await page.locator('.jb-song strong').innerText(), front, 'Space loads the cover in front.'); await untouched('Space on the covers');
    for (const [what, group] of [['letters', '.jb-letters'], ['folders', '.jb-tabs'], ['views', '.jb-switch[aria-label="Jukebox view"]'], ['cover sizes', '.jb-size']]) {
      if (what === 'cover sizes') await press(page, 'Large covers');
      await page.locator(`${group} button:not(:disabled)`).first().focus(); const from = await focused(page); await page.keyboard.press('ArrowRight'); await pause(200);
      assert.notEqual(await focused(page), from, `ArrowRight does not move in the ${what}.`); await untouched(`An arrow key in the ${what}`);
    }
    await press(page, page.locator('.jb-tabs button').first()); await page.locator('.jb-stage [data-jb-song]').first().focus(); const row = await focused(page); await page.keyboard.press('ArrowRight'); assert.notEqual(await focused(page), row, 'ArrowRight does not move in the list.'); await untouched('An arrow key in the list');
    await page.locator('.jb-use').focus(); await page.keyboard.press('ArrowRight'); await untouched('A key inside the music sheet');
    await page.keyboard.press('Escape'); await press(page, 'Discard preview');
    await page.locator('.jb').waitFor({ state: 'hidden', ...SLOW });
    await page.keyboard.press('ArrowRight'); await pause(100); assert.equal((await player()).at, .25, 'Elsewhere the arrow keys move the page\'s song.');
  },

  'Advanced Tuning: a narrow screen keeps views reachable and arrows leave the song alone': async open => {
    const { page } = await open('/preference-tuning', { width: 320, height: 600 });
    await started(page);
    const desk = page.locator('.pt-desk'), tabs = page.locator('.pt-stage-switch');
    const view = name => page.locator('button[data-tab="' + name + '"]');
    assert.ok(await tabs.evaluate(row => row.scrollWidth <= row.clientWidth &&
      new Set([...row.children].map(item => item.offsetTop)).size === 1), 'All four views fit on one line');
    await view('graph').press('ArrowRight');
    await page.locator('.pt-music-actions input[aria-label="Audio file"]').setInputFiles(own, SLOW);
    await page.waitForFunction(() => document.querySelector('#tuning-page audio').duration > 1, null, SLOW);
    await view('music').press('ArrowRight');
    await page.locator('[data-tab="sound"][aria-pressed="true"]').waitFor(SLOW);
    assert.equal(await page.locator('#tuning-page audio').evaluate(audio => audio.currentTime), 0);
    await view('sound').press('Home');
    await press(page, 'Controls');
    await page.waitForFunction(() => document.activeElement?.dataset.tab === 'wheel', null, SLOW);
    await page.keyboard.press('ArrowRight');
    await page.locator('[data-tab="sliders"][aria-pressed="true"]').waitFor(SLOW);
    await page.keyboard.press('End');
    await page.locator('.pt-filter-editors').waitFor(SLOW);
    assert.ok(await desk.evaluate(el => el.scrollTop > 0 && el.scrollWidth <= el.clientWidth));
    const nav = await tabs.boundingBox(), tools = await view('filters').boundingBox();
    assert.ok(nav.y >= (await desk.boundingBox()).y - 1 && nav.y + nav.height <= tools.y + 1);
    await press(page, 'Graph');
    assert.equal(await desk.evaluate(el => el.scrollTop), 0);
  },

  'Advanced Tuning: imported songs and genre survive closing the sheet and changing tabs': async open => {
    const { page } = await open('/preference-tuning', { width: 375, storage: { 'yy-jukebox-view': 'Text only' } });
    await started(page); await press(page, 'Music'); await press(page, 'Open Jukebox');
    const genre = page.getByLabel('Genre for this song'), mine = page.locator('.jb-tabs button', { hasText: 'Your Music' });
    await page.locator('.jb input[type=file]').setInputFiles([own, { ...own, name: 'another.wav' }], SLOW);
    await genre.selectOption('Vocals'); await press(page, 'Use song');
    for (const tab of ['Graph', 'Music']) {
      await press(page, tab); await press(page, 'Open Jukebox'); await press(page, mine);
      await page.locator('.jb-stage [data-jb-song]').nth(1).waitFor(SLOW);
      assert.equal(await genre.inputValue(), 'Vocals');
      assert.match(await page.locator('.jb-stage').innerText(), /another/);
      await page.keyboard.press('Escape'); await page.locator('.jb').waitFor({ state: 'hidden', ...SLOW });
    }
  },

  'covers: browsing says the song in front, and nothing is said before or while dragging': async open => {
    const { page } = await library(open), front = async () => (await page.locator('.jb-title').innerText()).split('\n')[0].trim();
    await pause(900); const names = async () => (await said(page)).filter(text => !/^\d+ songs?$/.test(text)); assert.deepEqual(await names(), [], 'Nothing is said when the page opens.');
    await press(page, 'Off'); const covers = page.locator('.jb-deck'); await covers.focus();
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'End', 'Home']) { await page.keyboard.press(key); await pause(150); const now = await names(); assert.ok(now.length === 1 && now[0].startsWith(await front()), `${key}: ${await front()} is said once, not ${JSON.stringify(now)}.`); }
    for (const name of ['Next cover', 'Previous cover']) { await press(page, name); await pause(150); const now = await names(); assert.ok(now.length === 1 && now[0].startsWith(await front()), `${name}: ${JSON.stringify(now)}`); }
    await button(page, 'C').focus(); await page.keyboard.press('Enter'); await pause(150); const letter = await names(); assert.ok(letter.length === 1 && letter[0].startsWith(await front()), `A letter: ${JSON.stringify(letter)}`);
    const box = await covers.boundingBox(), [x, y] = [box.x + box.width / 2, box.y + box.height / 2], before = await front();
    await page.mouse.move(x, y); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(x - i * 40, y); await page.mouse.up(); await pause(200);
    assert.notEqual(await front(), before, 'Dragging moves the covers.'); assert.deepEqual(await names(), [], 'Dragging says nothing.');
  },

  'a control that reached its end keeps the focus': async open => {
    const { page } = await library(open); await withOwnSong(page);
    const label = part => () => page.locator(`.jb-player button[aria-label^="${part}"]`).innerText(), zoom = () => page.locator('.jb-zoom span').innerText();
    await toTheEnd(page, 'Zoom in', zoom); await toTheEnd(page, 'Zoom out', zoom); assert.match(await zoom(), /1×/);
    await toTheEnd(page, 'Expand dynamics', label('Dynamics')); await toTheEnd(page, 'Compress dynamics', label('Dynamics')); assert.match(await label('Dynamics')(), /-100%/);
    await press(page, /^Dynamics -100%/); await pause(100); assert.equal(await focused(page), 'Dynamics 0%, reset to zero', 'The reset keeps the focus.');
    // Two songs are enough to reach both ends of the covers.
    await press(page, page.locator('.jb-tabs button').first()); await search(page, 'inertia'); assert.equal(await page.locator('.jb-stage [data-jb-song]').count(), 2);
    const count = () => page.locator('.jb-browse small').innerText(); await toTheEnd(page, 'Next cover', count); await toTheEnd(page, 'Previous cover', count);
    // Holding a button stops at the end too.
    await button(page, 'Expand dynamics').scrollIntoViewIfNeeded(); const box = await button(page, 'Expand dynamics').boundingBox(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await pause(420 + 14 * 130); await page.mouse.up(); assert.match(await label('Dynamics')(), /100%/);
  },

  'a control at its end does not react to the pointer': async open => {
    const { page } = await library(open), control = button(page, 'Previous cover'); await press(page, 'Off'); await page.locator('.jb-deck').focus(); await page.keyboard.press('Home');
    const look = () => control.evaluate(node => { const { filter, boxShadow, transform, backgroundColor, borderColor } = getComputedStyle(node); return { filter, boxShadow, transform, backgroundColor, borderColor }; });
    assert.equal(await control.getAttribute('aria-disabled'), 'true'); await page.mouse.move(0, 0); await control.scrollIntoViewIfNeeded(SLOW); await pause(400); const rest = await look();
    const point = async () => { const box = await control.boundingBox(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await pause(400); assert.ok(await control.evaluate(node => node.matches(':hover')), 'The pointer is on it.'); };
    await point(); assert.deepEqual(await look(), rest, 'Under the pointer.');
    await page.mouse.down(); await pause(400); assert.deepEqual(await look(), rest, 'While pressed.'); await page.mouse.up();
    await page.locator('.jb-deck').focus(); await page.keyboard.press('ArrowRight'); await point(); assert.notDeepEqual(await look(), rest, 'It reacts again when it can be used.');
  },

  'Music sheet in Mono: the focus is seen on "In use"': async open => {
    const { page } = await open('/ear-tuning', { theme: 'mono', storage: { 'yy-jukebox-view': 'Text only', 'yy-jukebox-details': 'off' } }); await started(page); await press(page, 'Music');
    const opener = page.locator('button.jb-launch').first(); await press(page, opener); await page.locator('.yy-sheet .jb-stage [data-jb-song]').first().waitFor(SLOW);
    await press(page, page.locator('.yy-sheet .jb-stage [data-jb-song]').first()); await press(page, page.locator('.yy-sheet .jb-use')); await page.locator('.yy-sheet .jb').waitFor({ state: 'hidden', ...SLOW });
    await press(page, opener); const use = page.locator('.yy-sheet .jb-use'); await use.filter({ hasText: 'In use' }).waitFor(SLOW);
    // Tab, because a ring is only drawn for the keyboard.
    await use.evaluate(node => { const all = [...node.closest('.yy-sheet').querySelectorAll('button:not(:disabled),input,select')].filter(other => other.tabIndex >= 0 && other.getClientRects().length); all[all.indexOf(node) - 1].focus(); });
    await page.keyboard.press('Tab'); await pause(300); assert.equal(await focused(page), 'In use');
    const ring = await use.evaluate(node => { const style = getComputedStyle(node), sample = node.parentElement.appendChild(document.createElement('i')); sample.style.color = 'var(--yy-accent)'; const accent = getComputedStyle(sample).color; sample.remove(); return { accent, color: style.outlineColor, width: style.outlineWidth, line: style.outlineStyle, ground: style.backgroundColor }; });
    assert.ok(ring.line === 'solid' && ring.width === '2px' && ring.color === ring.accent && ring.color !== ring.ground, `The ring cannot be seen: ${JSON.stringify(ring)}`);
    const box = await use.boundingBox(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await pause(400);
    assert.deepEqual(await use.evaluate(node => [node.matches(':hover'), getComputedStyle(node).backgroundColor, getComputedStyle(node).boxShadow]), [true, ring.ground, 'none'], 'It does not react to the pointer.');
  },

  'a vote keeps the focus on its thumb while it is saved': async open => {
    let votes = 0; const { page } = await library(open, { server: { 'music-votes': async (route, request) => { if (request.method() !== 'POST') return false; votes++; await pause(700); await route.fulfill({ json: { totals: { keep: 1, pass: 0 }, byTrack: {}, mine: { [request.postDataJSON().trackUrl]: 'keep' }, signedIn: true } }); return true; } } });
    await page.waitForFunction(() => !document.querySelector('.jb-rate [aria-label=Upvote]').disabled, null, SLOW);
    await press(page, 'Upvote'); await page.waitForFunction(() => document.querySelector('.jb-rate [aria-label=Upvote]').getAttribute('aria-disabled') === 'true', null, SLOW); await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('.jb-rate [aria-label=Upvote]').getAttribute('aria-disabled') === 'false', null, SLOW); await pause(300); assert.deepEqual([await focused(page), votes], ['Upvote', 1], 'One vote is sent, and the focus stays.');
  },

  'Personal playlist: a song taken out gives the focus to the next one': async open => {
    const { page } = await open('/listen?mode=personal', { storage: { 'yy-jukebox-view': 'Text only', 'yy-jukebox-details': 'off' } }); await started(page);
    await page.locator('main').getByLabel('Music source').first().selectOption('playlist'); const rows = page.locator('.jb-stage [data-jb-song]'); await rows.first().waitFor(SLOW);
    await press(page, 'Player options'); await press(page, 'Off');
    const names = []; for (let i = 0; i < 4; i++) { await press(page, rows.nth(i)); names.push(await rows.nth(i).getAttribute('data-jb-song')); }
    await press(page, page.locator('.jb-tabs button', { hasText: 'Playlist' })); assert.equal(await rows.count(), 4);
    const at = () => page.evaluate(() => document.activeElement.dataset.jbSong ?? document.activeElement.innerText.trim());
    const take = async (index, next, left) => { await rows.nth(index).focus(); await page.keyboard.press('Enter'); await pause(250); assert.equal(await rows.count(), left); assert.equal(await at(), next, `After song ${index + 1} of ${left + 1}.`); };
    await take(1, names[2], 3); await take(2, names[2], 2);
    // The front cover is a button as well.
    await press(page, 'Jukebox'); await page.locator('.jb-deck [data-center=true]').focus(); const front = await at(); await page.keyboard.press('Enter'); await pause(250); assert.equal(await at(), [names[0], names[2]].find(name => name !== front));
    await page.keyboard.press('Enter'); await pause(250); assert.match(await at(), /^Playlist/, 'An empty playlist gives the focus to its folder.');
  },

  'dropped files: MP4 and WebM are added, anything else is explained': async open => {
    const { page } = await library(open), count = () => page.locator('.jb-tabs button', { hasText: 'Your Music' }).locator('small').innerText(), status = () => page.locator('.jb [role=status]').allInnerTexts();
    for (const [at, name, type] of [[1, 'a.mp4', 'video/mp4'], [2, 'b.webm', 'video/webm'], [3, 'c.wav', '']]) { await drop(page, name, type); await page.waitForFunction(number => [...document.querySelectorAll('.jb-tabs button')].find(node => /Your Music/.test(node.innerText)).querySelector('small').innerText === number, String(at), SLOW).catch(() => assert.fail(`${name} is not added.`)); }
    await said(page); await drop(page, 'notes.txt', 'text/plain'); await pause(300); assert.equal(await count(), '3');
    assert.ok((await said(page)).some(text => /song file/i.test(text)) && (await status()).some(text => /song file/i.test(text)), 'A file that is no song is explained.');
    await drop(page, 'd.wav', 'audio/wav'); await pause(1200); assert.equal(await count(), '4'); assert.ok(!(await status()).some(text => /song file/i.test(text)), 'The message goes with the next song.');
    // Dropped words are no file: the page leaves them to the browser, which puts them into the search field.
    const taken = await page.evaluate(() => { const data = new DataTransfer(); data.setData('text/plain', 'piano'); return !document.querySelector('.jb input[type=search]').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })); });
    await pause(300); assert.equal(taken, false, 'Dropped words are left alone.'); assert.ok(!(await status()).some(text => /song file/i.test(text)), 'Dropped words show no message about files.');
  },

  'search: apostrophes and commas may be left out or typed differently': async open => {
    const { page } = await library(open, { view: 'Text only' });
    for (const words of [['that\u2019s on you', 'that\'s on you', 'thats on you'], ['999,999', '999999'], ['don\'t', 'don\u2019t', 'dont']]) {
      const counts = []; for (const text of words) counts.push(await search(page, text)); assert.ok(counts[0] > 0 && counts.every(count => count === counts[0]), `${words.join(' / ')}: ${counts.join(' / ')} songs.`);
    }
    assert.equal(await search(page, 'no such song'), 0);
  },

  'song names: words instead of catalog labels': async open => {
    const { page } = await library(open, { view: 'Small covers' }), text = (await page.locator('.jb-stage .jb-caption').allInnerTexts()).join('\n'), genres = (await page.locator('.jb-stage .jb-genre > span:first-child').allInnerTexts()).join('\n');
    assert.doesNotMatch(text, /released recording/i); assert.doesNotMatch(text, /· -(\n|$)/); assert.doesNotMatch(genres, /_|Soul-RB/);
    for (const kept of ['vocal mix', 'instrumental mix', 'mastered', 'Drum & Bass', 'Contemporary Classical']) assert.ok((text + genres).includes(kept), `${kept} is shown.`);
    assert.equal(await search(page, 'drum & bass') > 0, true, 'A genre is found the way it is shown.');
  },

  'a waveform nobody sees is not moved': async open => {
    const { page } = await open('/preference-tuning', { storage: { 'yy-jukebox-details': 'off' } }); await started(page);
    await press(page, 'Music'); await press(page, 'Open Jukebox'); await page.locator('.jb input[type=file]').setInputFiles(own, SLOW); await page.locator('.jb-song strong', { hasText: 'own' }).waitFor(SLOW); await press(page, 'Play Jukebox');
    await page.waitForFunction(() => document.querySelector('.jb audio').currentTime > .3, null, SLOW);
    const moves = () => page.evaluate(async () => { let count = 0; const watch = new MutationObserver(list => { count += list.length; }); watch.observe(document.querySelector('.jb .track-waveform'), { subtree: true, attributes: true, attributeFilter: ['style'] }); await new Promise(resolve => setTimeout(resolve, 1500)); watch.disconnect(); return count; });
    assert.ok(await moves() < 8, 'The hidden waveform rests.'); await press(page, 'Player options'); await pause(200); assert.ok(await moves() > 8, 'It moves when it is shown.');
  },
});
