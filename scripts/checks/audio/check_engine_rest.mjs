// The player on Listen while the music is paused, and what it tells about long listening. A paused engine rests and wakes at
// the first press on anything that plays, with the right side from the first moment and without a click. Long lists of listening are shortened
// without inventing playback, a file is only taken for a known song when it names the artist too, songs that were skipped are
// not measured any further, and typed passage times keep the focus.
// listening-browser.mjs says how to start it. Names after the command run only the checks that contain them.
import assert from 'node:assert/strict';
import { intervalStats, parseIntervals, shortenIntervals } from '../../../site/lib/listening.ts';
import { matchSongSuggestion } from '../../../site/lib/song-match.ts';
import { SLOW, bassOverTreble, focused, pause, press, record, recorded, run, songFile } from '../listening-browser.mjs';

const REST = 5000;
const ready = page => page.waitForFunction(() => { const area = document.querySelector('.yy-play-area'); return area && !area.hidden && document.querySelector('.yy-tile:not(:disabled)'); }, null, SLOW);
const tile = (page, side) => page.locator(`.yy-tile[data-tone=${side}]`);
const passagesReady = page => page.locator('button:not(:disabled)', { hasText: /^Play both/ }).first().waitFor(SLOW);
const plays = page => page.waitForFunction(() => { const audio = document.querySelector('.yy-deck audio'); return audio && !audio.paused && audio.currentTime > .3; }, null, SLOW);
const ballotOpen = page => page.waitForFunction(() => { const vote = document.querySelector('.yy-ballot button'); return vote && !vote.disabled; }, null, SLOW);
/** Keeps the sound engines the page makes, so that a check can ask whether they run. */
const engines = () => { const Real = AudioContext, all = window.__engines = []; window.AudioContext = class extends Real { constructor(...rest) { super(...rest); all.push(this); } }; };
const state = page => page.evaluate(() => window.__engines.filter(engine => engine.state !== 'closed').map(engine => engine.state).join());
const rests = page => page.waitForFunction(() => window.__engines.some(engine => engine.state === 'suspended') && !window.__engines.some(engine => engine.state === 'running'), null, SLOW);
/** Opens a file. The first one is loaded by itself and closes the list, a later one has to be chosen there. */
async function own(page, file) {
  const name = file.name.replace('.wav', ''), dialog = page.locator('dialog[open]'), mine = dialog.getByRole('button', { name: 'My Music', exact: true });
  if (!await dialog.count()) await press(page, page.locator('.yy-song').first()); await pause(300); if (await mine.count()) await press(page, mine);
  await dialog.locator('input[type=file]:not([webkitdirectory])').first().setInputFiles(file);
  await page.waitForFunction(name => [...document.querySelectorAll('.yy-song, dialog[open] [data-jb-song]')].some(node => node.innerText.includes(name)), name, SLOW); await pause(300);
  if (!(await page.locator('.yy-song').first().innerText()).includes(name)) { await press(page, dialog.locator('[data-jb-song]', { hasText: name }).first()); await press(page, dialog.getByRole('button', { name: 'Use song', exact: true })); }
  await pause(300); if (await dialog.count()) await page.keyboard.press('Escape');
}
async function personal(open, options) {
  const { page } = await open('/listen?mode=personal', { init: engines, shapes: ['Bass', 'Presence', 'Warm', 'Deep'], ...options }), main = page.locator('main'), start = main.getByRole('button', { name: 'Start', exact: true });
  await start.waitFor(SLOW); await main.getByLabel('Music source').selectOption('upload');
  await page.waitForFunction(() => [...document.querySelectorAll('main button')].some(node => node.innerText.trim() === 'Start' && !node.disabled), null, SLOW); await start.click();
  const later = page.getByRole('button', { name: 'Not now', exact: true }); await Promise.race([later.waitFor(SLOW).then(() => later.click()), ready(page)]); await ready(page);
  const same = page.getByRole('switch', { name: /same passage/i }).or(page.getByLabel(/same passage/i)).first(); if (await same.getAttribute('aria-checked') !== 'true') await same.evaluate(node => node.click());
  return page;
}
/** The loudest hundredth of a second above 3 kHz, in dB against the peak of the tone, which has nothing there itself. */
function click(samples, rate) {
  const keep = Math.exp(-2 * Math.PI * 3000 / rate), block = Math.round(rate / 100); let high = Float64Array.from({ length: samples.length / 2 }, (_, i) => samples[2 * i]), peak = 0, most = 0; for (const value of high) peak = Math.max(peak, Math.abs(value));
  for (let pass = 0; pass < 4; pass++) { let last = 0, out = 0; high = high.map(value => { out = keep * (out + value - last); last = value; return out; }); }
  for (let at = 3 * block; at + block < high.length; at += block >> 1) most = Math.max(most, high.subarray(at, at + block).reduce((sum, value) => sum + value * value, 0) / block);
  return 10 * Math.log10(most + 1e-20) - 20 * Math.log10(peak);
}
const rows = (count, make) => Array.from({ length: count }, (_, index) => { const [side, start, end] = make(index); return { side, start, end, rate: 1 }; });

await run({
  'long listening: at most the allowed rows, all of them heard': async () => {
    const lists = {
      'a loop of half a second': [...rows(250, i => [0, 2.3 + (i % 7) / 1000, 2.8]), ...rows(1, () => [1, 2.3, 8.3])],
      'switches while the song goes on': rows(260, i => [i % 2, i * .6, i * .6 + .6]),
      'a passage in small parts': rows(400, i => [i % 2, 10 + (i >> 1) % 25 * .2, 10.2 + (i >> 1) % 25 * .2]),
      'one side only': rows(400, i => [0, i, i + 1]),
    };
    for (const [name, list] of Object.entries(lists)) for (const limit of [200, 100]) {
      const short = shortenIntervals(list, limit), before = intervalStats(list), after = intervalStats(short);
      assert.equal(short.length, limit, name); assert.equal(parseIntervals(short).length, limit, `${name}: the server takes every row.`); assert.ok(short.every(row => list.includes(row)), `${name}: only rows that were heard.`);
      assert.deepEqual(short, list.filter(row => short.includes(row)), `${name}: the order stays.`); assert.equal(after.overlapSeconds, before.overlapSeconds, `${name}: what both sides heard in common stays.`);
      for (const side of ['heardA', 'heardB']) assert.ok(after[side] >= Math.min(5, before[side]) && after[side] <= before[side], `${name}: ${side} is ${after[side]} of ${before[side]} s.`);
    }
    const few = rows(200, i => [i % 2, i, i + 1]); assert.equal(shortenIntervals(few, 200), few, 'A list that fits is sent as it is.');
  },
  'a file is a known song only when it names the artist too': async () => {
    const songs = [{ title: 'Hello', artist: 'Adele' }, { title: 'Beyoncé Live', artist: 'Someone' }], match = name => matchSongSuggestion(name, songs)?.title ?? null;
    for (const name of ['Hello.mp3', '01 - Hello.flac', 'Lionel Richie - Hello.mp3', 'Adele.mp3', 'Hello World - Adele.mp3']) assert.equal(match(name), null, name);
    for (const name of ['Adele - Hello.mp3', '01 - Adele - Hello.flac', 'Hello – Adele.wav', 'adele_hello.mp3', 'Hello (Adele).mp3']) assert.equal(match(name), 'Hello', name);
    assert.equal(match('Someone - Beyonce Live.mp3'), 'Beyoncé Live'); assert.equal(matchSongSuggestion('Adele - Hello.mp3', [songs[0], { ...songs[0], album: '25' }]), null, 'Two suggestions with one name fill in nothing.');
    const own = [{ title: 'Black Sabbath', artist: 'Black Sabbath', album: 'Black Sabbath' }, { title: 'Thriller', artist: 'Michael Jackson', album: 'Thriller' }, { title: '1979', artist: 'The Smashing Pumpkins', album: 'Mellon Collie' }], named = name => matchSongSuggestion(name, own)?.title ?? null;
    for (const name of ['Black Sabbath.mp3', 'Black Sabbath - Paranoid.wav', 'Black Sabbath - Black Sabbath - Paranoid.mp3', 'Michael Jackson - Thriller - 06 - Billie Jean.mp3', 'Michael Jackson - Billie Jean - Thriller.wav', 'Billie Jean - Michael Jackson - Thriller.mp3', 'N.I.B. - Black Sabbath - Black Sabbath.mp3', 'Black Sabbath - Paranoid - Black Sabbath.mp3', 'The Smashing Pumpkins - Zero - 1979.mp3']) assert.equal(named(name), null, name);
    for (const name of ['Black Sabbath - Black Sabbath.mp3', 'Black Sabbath - Black Sabbath - 01 - Black Sabbath.mp3']) assert.equal(named(name), 'Black Sabbath', name);
    assert.equal(named('Michael Jackson - Thriller - Thriller.mp3'), 'Thriller'); assert.equal(named('04 - Thriller - Michael Jackson.mp3'), 'Thriller'); assert.equal(named('The Smashing Pumpkins - Mellon Collie - 05 - 1979.mp3'), '1979');
  },
  'Open: a paused engine rests, and every way to play wakes it on the right side': async open => {
    const { page } = await open('/listen?mode=open', { record: true, init: engines }); await ready(page); await own(page, songFile('beat', 90)); await press(page, tile(page, 'a')); await plays(page); await pause(1500);
    const stop = () => page.evaluate(() => document.querySelector('.yy-deck audio').pause()), hide = hidden => page.evaluate(value => { for (const [name, answer] of [['hidden', value], ['visibilityState', value ? 'hidden' : 'visible']]) Object.defineProperty(document, name, { configurable: true, get: () => answer }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
    await stop(); await pause(REST - 2500); assert.equal(await state(page), 'running', 'A short pause changes nothing.');
    const ways = { Play: () => press(page, page.locator('.yy-play')), 'Listen to B': () => press(page, tile(page, 'b')), 'Listen to A': () => press(page, tile(page, 'a')), 'key 2': () => page.keyboard.press('2'), 'key 1': () => page.keyboard.press('1'), Space: () => page.keyboard.press('Space'), 'a media key': () => page.evaluate(() => document.querySelector('.yy-deck audio').play()), 'Listen to B, after the page was hidden': () => press(page, tile(page, 'b')) }, heard = {};
    for (const [name, way] of Object.entries(ways)) {
      await stop(); await rests(page); if (name.includes('hidden')) { await hide(true); await pause(500); await hide(false); }
      await page.evaluate(() => document.activeElement?.blur()); await record(page); await way(); await page.waitForFunction(from => { const audio = document.querySelector('.yy-deck audio'); return !audio.paused && window.__record.moments.filter(moment => moment[1] !== null).length > 200 + from; }, 0, SLOW);
      const said = await page.locator('.yy-deck').innerText(); assert.doesNotMatch(said, /interrupted/i, name); const { rate, moments, cut } = await recorded(page), first = moments.find((moment, i) => i && moment[1] !== null && moments[i - 1][1] !== null && moment[1] > moments[i - 1][1])[0];
      // The song repeats every half second, so its first and a later half second differ only if the sound is not ready yet.
      const [early, late] = [first + .1, first + 1.1].map(from => bassOverTreble(cut(from, from + .5), rate)); console.log(`      ${name}: bass over treble ${early.toFixed(1)} dB at the start, ${late.toFixed(1)} dB later`);
      assert.ok(Math.abs(early - late) < 2, `${name}: the start sounds different.`); (heard[await page.locator('.yy-tile[aria-pressed=true]').getAttribute('data-tone')] ??= []).push(early);
    }
    assert.ok(Math.min(...heard.a) - Math.max(...heard.b) > 6, 'Every way plays the side that is shown.');
  },
  'Open: a start after a rest does not click': async open => {
    const { page } = await open('/listen?mode=open', { record: true, init: engines }); await ready(page); await own(page, songFile('tone', 60)); const toggle = () => press(page, page.locator('.yy-play')); await toggle(); await plays(page); await pause(1500);
    for (const rest of [false, true]) {
      await toggle(); if (rest) await rests(page); else await pause(1500); await record(page); await pause(100); await toggle(); await pause(1800);
      const { rate, moments, cut } = await recorded(page), from = moments.find((moment, i) => i && moment[1] !== null && moment[1] !== moments[i - 1][1])[0], level = click(cut(from - .3, from + 1), rate);
      console.log(`      start after a ${rest ? 'rest' : 'short pause'}: ${level.toFixed(0)} dB above 3 kHz`); assert.ok(level < -65, 'The start clicks.');
    }
  },
  'Personal: Play both after a rest counts in full': async open => {
    const page = await personal(open); await own(page, songFile('beat', 30)); await passagesReady(page); await rests(page);
    await press(page, /^Play both/); await ballotOpen(page); assert.doesNotMatch(await page.locator('.yy-deck').innerText(), /interrupted/i);
  },
  'Blind: a passage heard with A and B after a rest counts in full': async open => {
    const { page, server } = await open('/listen?mode=blind', { init: engines }); await ready(page); await passagesReady(page);
    for (const side of ['a', 'b']) { await rests(page); await press(page, tile(page, side)); await plays(page); await page.waitForFunction(() => document.querySelector('.yy-deck audio').paused, null, SLOW); }
    await ballotOpen(page); await press(page, 'Prefer A'); await page.waitForFunction(() => [...document.querySelectorAll('main button')].some(node => /^(Next pair|See results)$/.test(node.innerText.trim())), null, SLOW);
    const { intervals } = server.sent.find(row => row.call === 'POST /api/listening-runs').body, stats = intervalStats(parseIntervals(intervals)); assert.ok(stats.heardA >= 5 && stats.heardB >= 5 && stats.overlapSeconds >= 5, JSON.stringify(stats));
  },
  'Personal: a song that loads only after a rest counts when both sounds are heard': async open => {
    const { page, server } = await open('/listen?mode=personal', { init: engines, shapes: ['Bass', 'Presence', 'Warm', 'Deep'], server: { audio: 503 } }), start = page.locator('main').getByRole('button', { name: 'Start', exact: true }); await start.waitFor(SLOW);
    await page.waitForFunction(() => [...document.querySelectorAll('main button')].some(node => node.innerText.trim() === 'Start' && !node.disabled), null, SLOW); await start.click();
    const later = page.getByRole('button', { name: 'Not now', exact: true }); await Promise.race([later.waitFor(SLOW).then(() => later.click()), ready(page)]); await ready(page);
    const play = page.locator('.yy-deck button[aria-label^="Play"]').first(); await press(page, play); await page.waitForFunction(() => document.querySelector('.yy-deck audio')?.error, null, SLOW); await rests(page);
    server.audio = undefined; await press(page, play); await plays(page); await pause(2700); await press(page, tile(page, 'b')); await pause(2700); await ballotOpen(page);
  },
  'Personal: a song too short for the same passage says so': async open => {
    const page = await personal(open); await own(page, songFile('beat', 4)); await page.locator('.yy-deck').getByText('This song is shorter than five seconds.').first().waitFor(SLOW);
    await own(page, { ...songFile('beat', 12), name: 'longer.wav' }); await passagesReady(page); assert.equal(await page.getByText('This song is shorter than five seconds.').count(), 0);
  },
  'Personal: typed passage times keep the focus': async open => {
    const page = await personal(open); await own(page, songFile('beat', 30)); const [start, end, apply] = ['Segment start time', 'Segment end time', 'Apply segment times'].map(name => page.getByLabel(name, { exact: true }));
    await end.waitFor(SLOW); await end.fill('0:20.00'); await page.keyboard.press('Enter'); await pause(500); assert.equal(await focused(page), 'Segment end time'); assert.match(await end.inputValue(), /20\.00/);
    await start.fill('0:12.00'); await press(page, apply); await pause(500); assert.equal(await focused(page), 'Segment start time'); assert.match(await start.inputValue(), /12\.00/);
    await start.fill('0:13'); await press(page, 'Shuffle passage'); await pause(500); assert.notEqual(await start.inputValue(), '0:13', 'A passage that moved shows its own times.'); assert.equal(await apply.isDisabled(), true);
  },
  'Open: songs that were skipped are not measured any further': async open => {
    const init = () => { const Real = Worker, seen = window.__measuring = { live: 0, most: 0 }; window.Worker = class extends Real { constructor(url, ...rest) { super(url, ...rest); this.measures = /song-peaks/.test(String(url)); if (this.measures) seen.most = Math.max(seen.most, ++seen.live); } terminate() { if (this.measures) { this.measures = false; seen.live--; } super.terminate(); } }; };
    const { page } = await open('/listen?mode=open', { init }); await ready(page);
    for (let i = 1; i <= 4; i++) { await own(page, { ...songFile('beat', 100 + i, 44100), name: `song ${i}.wav` }); await page.waitForFunction(count => { const audio = document.querySelector('.yy-deck audio'); return Math.round(audio.duration) === count; }, 100 + i, SLOW); await pause(1500); }
    const seen = await page.evaluate(() => window.__measuring); console.log(`      measured at the same time: ${seen.most}`); assert.ok(seen.most <= 1, `${seen.most} songs were measured at the same time.`); await press(page, tile(page, 'a')); await plays(page);
  },
}, { atOnce: 3 });
