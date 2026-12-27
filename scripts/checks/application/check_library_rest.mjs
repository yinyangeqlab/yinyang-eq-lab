// Uses the Music Library as a listener does, in a real browser: song ratings kept in this browser and shared ones, the
// listener's own songs beside versions and Song Suggestions, the suggestion form and the Listening EQ's targets.
// listening-browser.mjs says how to start it. Names after the command run only the checks that contain them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SLOW, focused, pause, press, run, songFile, started } from '../listening-browser.mjs';
import { readAudioFileTags } from '../../../site/lib/audio-file-tags.ts';

const songs = JSON.parse(readFileSync(new URL('../../../site/data/listening-pool-local.json', import.meta.url))).map(row => row.url);
const OWN = 'target-lab-music-shortlist-v1', DECLINED = 'yinyang-sharing-declined';
const kept = page => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? '{}'), OWN);
const rated = (from, to) => Object.fromEntries(songs.slice(from, to).map((url, index) => [url, index % 3 ? 'keep' : 'pass']));
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).first();
const offer = page => page.getByText(/not in the community ranking/);
/** Answers like the server, for one account. `refuse` is the number of the vote that is refused. */
function account(mine, state = {}) {
  let sent = 0;
  return Object.assign(state, { mine, rule: async (route, request) => {
    if (request.method() === 'POST') {
      if (++sent === state.refuse) { await route.fulfill({ status: 429, json: { error: 'Too many requests.' } }); return true; }
      const { trackUrl, choice } = request.postDataJSON(); if (choice) state.mine[trackUrl] = choice; else delete state.mine[trackUrl];
    }
    const byTrack = Object.fromEntries(Object.entries(state.mine).map(([url, choice]) => [url, { keep: +(choice === 'keep'), pass: +(choice === 'pass') }]));
    await route.fulfill({ json: { byTrack, mine: state.mine, totals: { keep: 0, pass: 0 }, signedIn: !state.signedOut, testOnly: false } }); return true;
  } });
}
const votesSent = server => server.sent.filter(row => row.call === 'POST /api/music-votes').length;
/** The Library with stored ratings, once the votes have arrived. */
async function library(open, listener, storage = {}, options = {}) {
  const result = await open('/music-library', { storage: { 'yy-jukebox-details': 'off', ...storage }, server: { 'music-votes': listener.rule }, ...options });
  await started(result.page); await result.page.waitForFunction(() => document.querySelector('.jb-rate button:not(:disabled)'), null, SLOW);
  return result;
}
const wav = (name, seconds = 1) => ({ ...songFile('steady', seconds, 16000), name });
const ownCount = page => page.locator('.jb-tabs button', { hasText: 'Your Music' }).locator('small').innerText();

// Files with nothing but their tags, built the way the formats describe them.
const le32 = value => { const out = Buffer.alloc(4); out.writeUInt32LE(value); return out; }, be32 = value => { const out = Buffer.alloc(4); out.writeUInt32BE(value); return out; };
const sized = text => Buffer.concat([le32(Buffer.byteLength(text)), Buffer.from(text)]), safe = value => Buffer.from([value >>> 21 & 127, value >>> 14 & 127, value >>> 7 & 127, value & 127]);
const id3 = frames => { const body = Buffer.concat(frames.map(([id, text]) => Buffer.concat([Buffer.from(id), safe(text.length + 1), Buffer.from([0, 0, 3]), Buffer.from(text)]))); return Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 4, 0, 0]), safe(body.length), body]); };
const comments = Buffer.concat([sized('maker'), le32(2), sized('TITLE=Song Name'), sized('ARTIST=Some Band')]), block = Buffer.concat([be32(0x84000000 + comments.length), comments]);
const oggPage = (first, data) => Buffer.concat([Buffer.from('OggS'), Buffer.from([0, first ? 2 : 0]), Buffer.alloc(8), le32(7), Buffer.alloc(8), Buffer.from([1, data.length]), data]);
const chunk = (name, data) => Buffer.concat([Buffer.from(name), le32(data.length), data, Buffer.alloc(data.length & 1)]);
const waveInfo = (title, encoding) => chunk('RIFF', Buffer.concat([Buffer.from('WAVE'), chunk('LIST', Buffer.concat([Buffer.from('INFO'), chunk('INAM', Buffer.from(title + '\0', encoding))]))]));
const loaded = page => page.locator('.jb-song strong').innerText();

await run({
  'ratings: one shared rating keeps the others, and Add them can be repeated after a refusal': async open => {
    const before = rated(5, 17), listener = account({}), { page, server } = await library(open, listener, { [OWN]: before });
    assert.match(await offer(page).innerText(), /12 ratings/);
    await press(page, 'Upvote'); await page.getByText('Rated. It counts in the community ranking.').waitFor(SLOW);
    assert.equal(votesSent(server), 1, 'Only the rating that was pressed is sent.'); assert.equal(Object.keys(listener.mine).length, 1);
    const after = await kept(page); assert.deepEqual(Object.fromEntries(Object.keys(before).map(url => [url, after[url]])), before); assert.match(await offer(page).innerText(), /12 ratings/);
    listener.refuse = 5; await press(page, 'Add them'); await page.getByText('3 ratings added. Too many requests.').waitFor(SLOW);
    assert.equal(Object.keys(await kept(page)).length, 13); assert.match(await offer(page).innerText(), /9 ratings/, 'The rest is offered again.');
    await page.reload(SLOW); await offer(page).waitFor(SLOW); assert.match(await offer(page).innerText(), /9 ratings/); assert.equal(votesSent(server), 5, 'A reload sends nothing.');
    await started(page); await press(page, 'Add them'); await page.getByText('Added 9 of your ratings to the community ranking.').waitFor(SLOW);
    assert.equal(await offer(page).count(), 0); assert.equal(Object.keys(listener.mine).length, 13); for (const url in before) assert.equal(listener.mine[url], before[url]);
  },
  'ratings: the offer also comes when the account has other ratings, and a rating taken back elsewhere stays away': async open => {
    const listener = account({ [songs[0]]: 'keep', [songs[1]]: 'pass' }), { page, server } = await library(open, listener, { [OWN]: rated(5, 8) });
    await offer(page).waitFor(SLOW); assert.match(await offer(page).innerText(), /3 ratings/); assert.deepEqual(await kept(page), rated(5, 8), 'Loading the votes adds nothing here.');
    await started(page); await press(page, 'Upvote'); await page.getByText('Rated. It counts').waitFor(SLOW); assert.equal(Object.keys(await kept(page)).length, 6, 'An accepted rating brings the others of the account.');
    delete listener.mine[songs[1]]; await page.reload(SLOW); await offer(page).waitFor(SLOW);
    assert.match(await offer(page).innerText(), /3 ratings/); assert.equal(songs[1] in await kept(page), false, 'It left this browser too.');
    await started(page); await press(page, 'Add them'); await page.getByText('Added 3 of your ratings').waitFor(SLOW); assert.equal(songs[1] in listener.mine, false); assert.equal(votesSent(server), 4);
  },
  'ratings: with sharing off nothing is sent or offered, and the rating is offered once sharing is on': async open => {
    const listener = account({ [songs[0]]: 'keep' }), choices = { submissionsEnabled: false, agreementVersion: '2026-10-18-v7' }, { page, server } = await library(open, listener, { [OWN]: { [songs[0]]: 'keep' }, [DECLINED]: '2026-10-18-v7' }, { answers: { 'GET /api/my-data?view=choices': () => choices } });
    await press(page, 'Downvote'); await page.getByText('Rated. Saved for you only.').waitFor(SLOW); assert.equal(votesSent(server), 0); assert.equal(await offer(page).count(), 0); assert.equal(Object.keys(await kept(page)).length, 2);
    choices.submissionsEnabled = true; await page.evaluate(key => localStorage.removeItem(key), DECLINED); await page.reload(SLOW); await offer(page).waitFor(SLOW);
    assert.match(await offer(page).innerText(), /1 rating that is/); assert.equal(votesSent(server), 0);
  },
  'ratings: one that was removed with sharing off stays away, also when this browser learns only after the votes that sharing is off': async open => {
    // The list then shows one rating again, not the account's two.
    const unrated = page => page.locator('.jb-filter option[value=unrated]').innerText().then(text => +/\d+/.exec(text)[0]);
    const { page: fresh } = await library(open, account({})), total = await unrated(fresh);
    const oneRated = page => page.waitForFunction(text => document.querySelector('.jb-filter option[value=unrated]')?.textContent === text, `Unrated (${total - 1})`, SLOW);
    for (const [late, notes] of [[true, null], [true, { [songs[0]]: 'keep', [songs[1]]: 'keep' }], [false, null]]) {
      const listener = account({ [songs[0]]: 'keep', [songs[1]]: 'keep' }), own = { [songs[1]]: 'keep' }, storage = { [OWN]: own, ...(notes ? { 'target-lab-music-account-votes-v1': notes } : {}) };
      let answer; const learned = new Promise(resolve => { answer = resolve; }), asked = { value: 0 }, choices = async route => { asked.value++; if (late) await learned; await route.fulfill({ json: { submissionsEnabled: false, agreementVersion: '2026-10-18-v7' } }); return true; };
      const { page, server } = await open('/music-library', { storage: { 'yy-jukebox-details': 'off', ...storage }, server: { 'music-votes': listener.rule, 'my-data': choices } });
      await started(page); await page.waitForFunction(() => document.querySelector('.jb-rate button:not(:disabled)'), null, SLOW);
      if (late) { assert.ok(asked.value); assert.equal(await page.evaluate(key => localStorage.getItem(key), DECLINED), null); assert.deepEqual(await kept(page), own, 'Before the answer.'); answer(); }
      await page.waitForFunction(key => localStorage.getItem(key), DECLINED, SLOW); await oneRated(page);
      await page.reload(SLOW); await started(page); await oneRated(page);
      assert.deepEqual(await kept(page), own, `late ${late}`); assert.equal(votesSent(server), 0); assert.equal(await offer(page).count(), 0);
    }
  },
  'own songs: a version keeps them and the focus, and a trip to Song Suggestions keeps the player and stops it': async open => {
    const { page } = await library(open, account({}));
    await page.locator('.jb input[type=file]').setInputFiles([wav('first.wav', 60), wav('second.wav', 60)]); await page.waitForFunction(() => /first/.test(document.querySelector('.jb-song strong').textContent), null, SLOW);
    await page.getByLabel('Jukebox volume').fill('0.2'); await press(page, 'Play Jukebox'); await button(page, 'Pause Jukebox').waitFor(SLOW);
    await press(page, 'Song Suggestions'); await page.getByLabel('Song title').waitFor(SLOW);
    assert.equal(await page.locator('.jb').isVisible(), false); assert.ok(await page.evaluate(() => [...document.querySelectorAll('audio')].every(node => node.paused)), 'The music stops.');
    await press(page, 'Jukebox'); await page.locator('.jb').waitFor(SLOW); await pause(1000);
    assert.deepEqual([await ownCount(page), await loaded(page), await page.getByLabel('Jukebox volume').inputValue()], ['2', 'first', '0.2']); assert.equal(await button(page, 'Play Jukebox').count(), 1, 'It stays quiet.');
    await press(page, page.locator('.jb-tabs button').first()); await page.getByLabel('Search Jukebox').fill('Vagabond'); await page.waitForFunction(() => /Vagabond/.test(document.querySelector('.jb-deck [data-center=true]')?.textContent), null, SLOW);
    await press(page, page.locator('.jb-deck [data-center=true]')); const versions = page.locator('.library-alternates button'); await versions.first().waitFor(SLOW);
    const other = page.locator('.library-alternates button[aria-pressed=false]'), name = await other.innerText(); await press(page, other);
    await page.waitForFunction(text => document.querySelector('.library-alternates [aria-pressed=true]')?.textContent === text, name, SLOW); await pause(300);
    assert.deepEqual([await ownCount(page), await focused(page)], ['2', name]);
  },
  'own songs: the pressed version looks different from the others in every theme': async open => {
    for (const theme of ['dark', 'light', 'mono']) {
      const { page } = await library(open, account({}), {}, { theme });
      await page.getByLabel('Search Jukebox').fill('Vagabond'); await page.waitForFunction(() => /Vagabond/.test(document.querySelector('.jb-deck [data-center=true]')?.textContent), null, SLOW); await press(page, page.locator('.jb-deck [data-center=true]'));
      await page.locator('.library-alternates button').first().waitFor(SLOW);
      const looks = await page.locator('.library-alternates button').evaluateAll(list => list.map(node => { const style = getComputedStyle(node); return [style.color, style.backgroundColor].join(); }));
      assert.equal(new Set(looks).size, 2, `${theme}: ${looks}`);
    }
  },
  'own songs: more than 20 at once and more than 40 in all are explained': async open => {
    const { page } = await library(open, account({})), choose = async (set, count) => { await page.locator('.jb input[type=file]').setInputFiles(Array.from({ length: count }, (_, index) => wav(`${set} ${String(index + 1).padStart(2, '0')}.wav`))); };
    await choose('a', 20); await page.waitForFunction(() => document.querySelector('.jb-tabs [aria-pressed=true] small')?.textContent === '20', null, SLOW); assert.equal(await page.getByText(/Added the first/).count(), 0);
    await choose('b', 30); await page.getByText('Added the first 20 of 30 songs. Add the others next.').waitFor(SLOW); assert.equal(await ownCount(page), '40');
    await choose('c', 3); await page.getByText('Your Music holds 40 songs, so 3 earlier songs were removed.').waitFor(SLOW); assert.equal(await ownCount(page), '40');
  },
  'own songs: the one that plays stays when older songs have to go': async open => {
    const { page } = await library(open, account({})), choose = async (set, count) => { await page.locator('.jb input[type=file]').setInputFiles(Array.from({ length: 20 }, (_, index) => wav(`${set} ${String(index + 1).padStart(2, '0')}.wav`, set === 'a' ? 30 : 1))); await page.waitForFunction(all => document.querySelector('.jb-tabs [aria-pressed=true] small')?.textContent === all, count, SLOW); };
    await choose('a', '20'); await page.waitForFunction(() => document.querySelector('.jb-song strong')?.textContent === 'a 01', null, SLOW); await press(page, 'Play Jukebox'); await button(page, 'Pause Jukebox').waitFor(SLOW);
    await choose('b', '40'); await choose('c', '40'); await page.getByText('Your Music holds 40 songs, so 20 earlier songs were removed.').waitFor(SLOW);
    assert.equal(await loaded(page), 'a 01'); assert.ok(await page.evaluate(() => [...document.querySelectorAll('audio')].some(node => !node.paused)), 'It plays on.');
  },
  'own songs: names are read from files with two artists, FLAC behind an ID3 tag or in Ogg, and older WAV text': async () => {
    const name = async (...parts) => { const { title, artist, genre } = await readAudioFileTags(new Blob(parts)); return [title, artist, genre].filter(Boolean).join(' | '); }, flac = Buffer.concat([Buffer.from('fLaC'), block]);
    assert.equal(await name(id3([['TIT2', 'Duet'], ['TPE1', 'Ana\0Ben'], ['TCON', '17\0Jazz']])), 'Duet | Ana, Ben | Jazz');
    assert.equal(await name(id3([['TIT2', 'Solo\0'], ['TPE1', 'Ana\0']])), 'Solo | Ana');
    assert.equal(await name(flac), 'Song Name | Some Band'); assert.equal(await name(id3([['TIT2', 'From the tag']]), flac), 'From the tag | Some Band');
    assert.equal(await name(oggPage(true, Buffer.from('\x7fFLAC\x01\0\0\x01fLaC', 'latin1')), oggPage(false, block)), 'Song Name | Some Band');
    for (const encoding of ['latin1', 'utf8']) assert.equal(await name(waveInfo('Für Elise', encoding)), 'Für Elise');
  },
  'Song Suggestions: the answer is beside the button, and an account that could not be checked is explained': async open => {
    const list = Array.from({ length: 60 }, (_, index) => ({ id: `s${index}`, title: `Song ${index}`, artist: 'Somebody', album: '', recordingId: '', note: '' }));
    for (const [width, height] of [[1280, 900], [375, 812]]) {
      const { page } = await open('/music-library?view=suggestions', { width, height, answers: { 'GET /api/suggestions': list }, server: { suggestions: async (route, request) => { if (request.method() !== 'POST') return false; await route.fulfill({ status: 429, json: { error: 'The suggestion queue is full. Please try later.' } }); return true; } } });
      await page.locator('.suggestion').first().waitFor(SLOW); await page.getByLabel('Song title').fill('A Song'); await page.getByLabel('Artist', { exact: true }).fill('Somebody'); await page.waitForFunction(() => !document.querySelector('.song-suggestions .primary').disabled, null, SLOW); await press(page, 'Suggest song');
      const message = page.locator('.song-suggestion-message'); await message.waitFor(SLOW); assert.match(await message.innerText(), /queue is full/);
      const gap = await page.evaluate(() => document.querySelector('.song-suggestion-message').getBoundingClientRect().top - document.querySelector('.song-suggestions .primary').getBoundingClientRect().bottom); assert.ok(gap >= 0 && gap < 40, `${width}: ${gap} px below the button.`);
    }
    const { page } = await open('/music-library?view=suggestions', { server: { 'music-votes': 503 } }); await page.getByText('Your account could not be checked. Reload the page to suggest a song.').waitFor(SLOW); assert.equal(await button(page, 'Suggest song').isDisabled(), true);
  },
  'Listening EQ: private targets are there when the shared ones are not': async open => {
    const mine = [{ id: 'mine', name: 'My Private Curve', creator: 'Me', points: [[20, 0], [1000, 1], [20000, 0]] }], { page } = await library(open, account({}), { 'target-lab-private-targets': mine }, { server: { targets: 503, 'music-votes': account({}).rule } });
    await press(page, /^Listening EQ/); await page.getByText(/^Shared targets are unavailable/).waitFor(SLOW); assert.match(await page.locator('#library-target').innerText(), /My Private Curve/);
  },
  'leaderboard: equal songs share a place, and the totals belong to the songs in the list': async open => {
    const byTrack = { [songs[0]]: { keep: 9, pass: 1 }, [songs[1]]: { keep: 2, pass: 0 }, [songs[2]]: { keep: 2, pass: 0 }, [songs[3]]: { keep: 0, pass: 1 }, [songs[4]]: { keep: 0, pass: 9 }, 'https://example.com/gone': { keep: 20, pass: 1 } };
    const { page } = await open('/shootout?tab=rankings&view=music', { answers: { 'GET /api/music-votes': { byTrack, mine: {}, totals: { keep: 33, pass: 12 }, signedIn: true, testOnly: false } } });
    await page.locator('.music-ranking-place').first().waitFor(SLOW); assert.deepEqual(await page.locator('.music-ranking-place').allInnerTexts(), ['1', '=2', '=2', '=4', '=4']); assert.equal(await page.locator('.music-ranking-total').innerText(), '13 upvotes · 11 downvotes');
  },
});
