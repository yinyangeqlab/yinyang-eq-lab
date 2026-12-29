// Records what the players send to the speakers, in a muted browser with made-up songs. On "Loudest", A and B are equally
// loud, each plays the target of its own side, no peak comes near full scale at full volume, the level does not move during
// playback, a song is loaded once, and the Jukebox does not collect the players of earlier songs in memory.
// listening-browser.mjs says how to start it. Names after the command run only the checks that contain them.
import assert from 'node:assert/strict';
import { SLOW, bassOverTreble, label, pause, press, record, recorded, run, songFile, started } from '../listening-browser.mjs';

const LIMIT_DB = .25, LOOP = 8;
/** The two filters of ITU-R BS.1770, for any rate. */
function weighted(samples, rate) {
  const filter = ([b0, b1, b2, a1, a2], x) => { const y = new Float64Array(x.length); for (const side of [0, 1]) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = side; i < x.length; i += 2) { const value = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = y[i] = value; } } return y; };
  const k = Math.tan(Math.PI * 1681.974450955533 / rate), q = k / .7071752369554196, high = 10 ** (3.999843853973347 / 20), middle = high ** .4996667741545416, a = 1 + q + k * k, l = Math.tan(Math.PI * 38.13547087602444 / rate), r = l / .5003270373238773, c = 1 + r + l * l;
  return filter([1, -2, 1, 2 * (l * l - 1) / c, (1 - r + l * l) / c], filter([(high + middle * q + k * k) / a, 2 * (k * k - high) / a, (high - middle * q + k * k) / a, 2 * (k * k - 1) / a, (1 - q + k * k) / a], samples));
}
/** Loudness in LUFS, without gating: both sides play the same seconds. The first half second only fills the filters. */
function loudness(samples, rate, settle = .5) { const y = weighted(samples, rate).subarray(2 * Math.round(settle * rate)); let sum = 0; for (const value of y) sum += value * value; return -.691 + 10 * Math.log10(sum / (y.length / 2) + 1e-20); }
/** The highest point between the samples too, in dB below full scale: three more points in each gap. */
function peakDb(samples) {
  const TAPS = 12, phases = [1, 2, 3].map(step => Array.from({ length: 2 * TAPS }, (_, i) => { const x = i - TAPS + 1 - step / 4; return Math.sin(Math.PI * x) / (Math.PI * x) * Math.cos(Math.PI * x / (2 * TAPS + 1)) ** 2; })); let peak = 0;
  for (const value of samples) { const size = Math.abs(value); if (size > peak) peak = size; } const near = peak * .7;
  for (let i = 2 * TAPS; i < samples.length - 2 * TAPS - 2; i++) if (Math.abs(samples[i]) > near) for (const phase of phases) { let sum = 0; for (let k = 0; k < phase.length; k++) sum += phase[k] * samples[i + 2 * (k - TAPS + 1)]; if (Math.abs(sum) > peak) peak = Math.abs(sum); }
  return 20 * Math.log10(peak + 1e-12);
}
const ready = page => page.waitForFunction(() => { const area = document.querySelector('.yy-play-area'); return area && !area.hidden && document.querySelector('.yy-tile:not(:disabled)'); }, null, SLOW);
const loud = async (page, name = /volume/i) => { const slider = page.locator('input[type=range]').and(page.getByLabel(name)).first(); await slider.focus(); await page.keyboard.press('End'); };
const playing = page => page.waitForFunction(() => { const audio = document.querySelector('.yy-deck audio'); return audio && !audio.paused && audio.currentTime > .2; }, null, SLOW);
/** The side of the target "Made Up Bass" has clearly more bass. The names on the page do not count here, only the ids of the pair. */
function rightSides(name, pair, parts, rate) {
  const [a, b] = parts.map(part => bassOverTreble(part, rate)); console.log(`      ${name}: bass over treble A ${a.toFixed(1)}, B ${b.toFixed(1)} dB for ${pair.join(' and ')}`);
  assert.deepEqual([...pair].sort(), ['check-bass', 'check-presence']); assert.ok((pair[0] === 'check-bass' ? a - b : b - a) > 6, `${name}: a side plays the EQ of the other target.`);
}
/** Hears one loop of the song on each side and compares them. */
async function compare(page, name, listen, { loop = LOOP, settled = 0, pair } = {}) {
  await record(page); for (const side of ['a', 'b']) { await listen(side); await pause(700 + (side === 'a' ? settled : 0)); await label(page, side); await pause(1000 * loop + 700); await label(page, ''); }
  const { rate, moments, cut } = await recorded(page), part = side => { const from = moments.find(moment => moment[3] === side)[0]; return cut(from - .5 + .1, from + .1 + loop); };
  const [a, b] = ['a', 'b'].map(part), [one, two] = [a, b].map(samples => loudness(samples, rate)), peak = Math.max(peakDb(a), peakDb(b));
  console.log(`      ${name}: A ${one.toFixed(2)}, B ${two.toFixed(2)} LUFS, apart ${(one - two).toFixed(2)} dB, highest peak ${peak.toFixed(1)} dBFS`);
  assert.ok(one > -50 && two > -50, 'Both sides are heard.'); assert.ok(Math.abs(one - two) <= LIMIT_DB, `${name}: A and B are ${(one - two).toFixed(2)} dB apart.`); assert.ok(peak < -1, `${name}: the peak reaches ${peak.toFixed(1)} dBFS.`);
  if (pair) rightSides(name, pair, [a, b], rate);
}
/** Plays a sound that is always equally loud, from the first Play on. */
async function steady(page, name, play) {
  await record(page); await play(); await playing(page); await pause(8000); const { rate, moments, cut } = await recorded(page), heard = moments.filter(moment => moment[1] !== null), from = heard[0][0] + .4, to = heard.at(-1)[0], levels = [];
  for (let at = from; at + .9 < to; at += .25) { const piece = cut(at, at + .9); if (piece.length >= .89 * rate) levels.push(loudness(piece, rate, .1)); }
  assert.ok(levels.length > 12, `${name}: only ${levels.length} moments were recorded.`); const moved = Math.max(...levels) - Math.min(...levels);
  console.log(`      ${name}: the level moves ${moved.toFixed(1)} dB in ${(to - from).toFixed(0)} s: ${levels.map(level => level.toFixed(1)).join(' ')}`); assert.ok(moved < 1, `${name}: the level moves ${moved.toFixed(1)} dB while the song plays.`);
}
/** How many objects of this type are left after a garbage collection. */
async function alive(tools, type) {
  for (let i = 0; i < 2; i++) await tools.send('HeapProfiler.collectGarbage'); const { result } = await tools.send('Runtime.evaluate', { expression: `${type}.prototype` }), { objects } = await tools.send('Runtime.queryObjects', { prototypeObjectId: result.objectId });
  return (await tools.send('Runtime.callFunctionOn', { objectId: objects.objectId, functionDeclaration: 'function () { return this.length; }', returnByValue: true })).result.value;
}
const tiles = page => async side => { await page.locator(`.yy-tile[data-tone=${side}]`).click(); await playing(page); };
/** Long enough that the song does not end during a recording on a busy computer. */
async function own(page, kind, source) { if (!await page.locator('dialog[open]').count()) await page.locator('.yy-song').first().click(); if (source) await page.getByRole('button', { name: source, exact: true }).click(); await page.locator('dialog[open] input[type=file]:not([webkitdirectory])').first().setInputFiles(songFile(kind, 48)); await pause(700); await page.keyboard.press('Escape'); }
async function personal(open, options) {
  const { page } = await open('/listen?mode=personal', { record: true, ...options }), start = page.locator('main').getByRole('button', { name: 'Start', exact: true }); await start.waitFor(SLOW); await page.locator('main').getByLabel('Music source').selectOption('upload');
  await page.waitForFunction(() => [...document.querySelectorAll('main button')].some(node => node.innerText.trim() === 'Start' && !node.disabled), null, SLOW); await start.click();
  const later = page.getByRole('button', { name: 'Not now', exact: true }); await Promise.race([later.waitFor(SLOW).then(() => later.click()), ready(page)]); await ready(page); return page;
}
/** Every song was asked for once, and not more of it than there is. */
const once = songs => { const sizes = new Map(); for (const { path, bytes } of songs) sizes.set(path, [...sizes.get(path) ?? [], bytes]); for (const [path, parts] of sizes) { const whole = parts.filter(part => part === 'all' || part[0] === 0); assert.equal(whole.length, 1, `${path} was loaded ${whole.length} times.`); } };

const HZ = [31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000], BANDS = [HZ.map(hz => +(12 / (1 + (hz / 130) ** 4)).toFixed(1)), HZ.map(hz => +(12 * Math.exp(-((Math.log2(hz / 3000) / .6) ** 2))).toFixed(1))];
async function shared(open, signal) {
  const { playbackTrims } = await import('../../../site/lib/embed-shootout.ts'), { page } = await open('/embed/abcdefghjk', { record: true, answers: { 'GET /api/embed-shootouts/abcdefghjk': { id: 'abcdefghjk', title: 'Two Curves', hz: HZ, bands: BANDS, trims: playbackTrims(BANDS), rounds: [0, 1, 2].map(() => ({ a: 0, b: 1, signal: signal === 'file' ? 'pad' : signal })), runs: 0 } } });
  await started(page); if (signal === 'file') { await page.locator('input[type=file]').setInputFiles(songFile('beat', 24)); await page.getByText('Using').waitFor(SLOW); }
  await page.getByRole('button', { name: 'Start listening' }).click(); await page.waitForFunction(() => document.querySelector('.es-side-a[aria-pressed=true]') && window.__record.context, null, SLOW); await loud(page); await pause(800); return page;
}
const filters = (type, hz, gain) => { const channel = { preampDb: -Math.max(0, gain), filters: [{ type, hz, gain, q: .7 }] }; return [channel, channel]; };

// Observe the real meter and shared gain. Hold any full-file worker so a
// streaming check cannot accidentally pass because the song was decoded twice.
function watchHeadroom() {
  const Real = Worker, connect = AudioNode.prototype.connect, links = new WeakMap();
  window.Worker = class extends Real {
    postMessage(message, ...rest) {
      if (!message?.start?.chains) return super.postMessage(message, ...rest);
      this.addEventListener('message', event => { if (Array.isArray(event.data)) window.scanResult = event.data; });
      window.releaseScan = () => super.postMessage(message, ...rest);
    }
  };
  AudioNode.prototype.connect = function (to, ...args) {
    if (to instanceof AudioWorkletNode && to.numberOfInputs === 2 && to.numberOfOutputs === 0) {
      const trim = links.get(this), gate = links.get(trim);
      window.sharedLevel = links.get(gate).gain;
      to.port.addEventListener('message', event => {
        if (event.data.peaks?.every(value => value > 0)) window.meterReady = true;
        if (event.data.completed) window.completePass = event.data.completed;
      });
    } else links.set(this, to);
    return connect.call(this, to, ...args);
  };
}
await run({
  'Open, stream replay uses both EQs without a second download': async open => {
    const { page, server } = await open('/listen?mode=open', { seconds: 8.69843, sound: 'tone', init: watchHeadroom });
    await ready(page);
    await page.waitForFunction(() => window.sharedLevel, null, SLOW);
    const selected = () => /\/(?:shantae-2120905335|2120905335\.flac)$/.test(document.querySelector('.yy-deck audio').src);
    if (!await page.evaluate(selected)) {
      await page.locator('.yy-song').first().click();
      await page.getByLabel('Search Jukebox').fill('Stage Clear');
      await page.locator('.jb-title').getByText('Stage Clear', { exact: true }).waitFor(SLOW);
      await page.locator('.jb-deck').press('Enter');
      await pause(600);
      server.songs.length = 0; // Exclude the picker's metadata preview.
      await page.locator('.jb-use').click();
      await page.waitForFunction(selected, null, SLOW);
      await page.keyboard.press('Escape');
    }
    await ready(page);
    const play = page.locator('.yy-play'), gain = () => page.evaluate(() => 20 * Math.log10(window.sharedLevel.value));
    await press(page, play); await playing(page);
    await page.waitForFunction(() => window.meterReady, null, SLOW);
    await pause(600);
    const before = await gain();
    await page.waitForFunction(() => window.completePass, null, SLOW);
    assert.ok(await gain() <= before + .01, 'finishing the song cannot raise the preamp');
    assert.ok(await page.evaluate(() => !window.releaseScan), 'no full file scan needed');
    await press(page, play); await playing(page); await pause(600);
    const restart = await gain();
    assert.ok(restart > before + .1 && restart <= before + 6.01, 'a fresh replay can use the complete stream');
    await page.evaluate(() => { document.querySelector('.yy-deck audio').currentTime = 3; });
    await pause(350);
    assert.ok(await gain() <= before + .01, 'seeking withdraws the extra gain');
    assert.ok(server.songs.some(s => s.path.includes('2120905335')));
    once(server.songs);
  },
  'Open, background EQ scan never gates playback or raises a playing song': async open => {
    const { page } = await open('/listen?mode=open', { width: 375, height: 812, record: true, init: watchHeadroom });
    await ready(page); await own(page, 'beat', 'My Music'); await loud(page);
    const play = page.locator('.yy-play');
    await press(page, play); await playing(page);
    await page.waitForFunction(() => window.meterReady && window.releaseScan && window.sharedLevel, null, SLOW);
    await pause(900);
    const gain = () => page.evaluate(() => 20 * Math.log10(window.sharedLevel.value));
    const before = await gain();
    await page.evaluate(() => window.releaseScan());
    await page.waitForFunction(() => window.scanResult?.length === 2, null, SLOW);
    await pause(600);
    const after = await gain();
    assert.ok(after <= before + .01, 'a late scan raised the playing song');
    await page.locator('.yy-tile[data-tone=b]').click(); await pause(300);
    assert.ok(await gain() <= after + .01, 'switching sides raised the song');
    await press(page, play);
    await page.waitForFunction(() => document.querySelector('.yy-deck audio').paused, null, SLOW);
    await page.evaluate(() => { document.querySelector('.yy-deck audio').currentTime = 0; });
    await page.waitForFunction(() => !document.querySelector('.yy-deck audio').seeking, null, SLOW);
    await press(page, play); await playing(page); await pause(600);
    const restart = await gain();
    console.log('      Shared gain in dB, before scan, after scan, fresh Play:', [before, after, restart].map(n => n.toFixed(3)));
    assert.ok(restart > before + .1 && restart <= before + 6.01, 'only a fresh play may recover the available headroom');
    await compare(page, 'Open after recovery', tiles(page), { pair: await page.evaluate(() => JSON.parse(localStorage['target-lab-page-state']).pair) });
  },
  'Open, own song': async open => { const { page } = await open('/listen?mode=open', { record: true }); await ready(page); await own(page, 'beat', 'My Music'); await loud(page); await compare(page, 'Open', tiles(page), { settled: 5000, pair: await page.evaluate(() => JSON.parse(localStorage['target-lab-page-state']).pair) }); },
  'Open, a song that is measured late': async open => {
    // The measurement begins 16 s after the song was chosen. Open does not wait that long, says so, and matches A and B while the song goes on.
    const { page } = await open('/listen?mode=open', { record: true, init: `{ const Real = Worker; window.Worker = class extends Real { constructor(url, ...rest) { super(url, ...rest); this.held = /song-peaks/.test(String(url)); }
      postMessage(...message) { if (!this.held) return super.postMessage(...message); this.held = false; setTimeout(() => super.postMessage(...message), 16000); } }; }` });
    const says = text => page.waitForFunction(words => document.querySelector('.yy-deck').textContent.includes(words) || null, text, SLOW), late = 'A and B may not be equally loud';
    await ready(page); await own(page, 'beat', 'My Music'); await loud(page); await page.locator('.yy-play').click(); await says('Measuring your song'); await playing(page); await says(late);
    await page.waitForFunction(words => !document.querySelector('.yy-deck').textContent.includes(words), late, SLOW); assert.equal(await page.evaluate(() => document.querySelector('.yy-deck audio').paused), false, 'The song goes on.');
    await compare(page, 'Open, measured late', tiles(page), { settled: 2500, pair: await page.evaluate(() => JSON.parse(localStorage['target-lab-page-state']).pair) });
  },
  'Personal, own song': async open => { const page = await personal(open); await own(page, 'beat'); await loud(page); await compare(page, 'Personal', tiles(page), { settled: 5000, pair: await page.evaluate(() => JSON.parse(localStorage['target-lab-personal-shootouts-v1']).at(-1).pending) }); },
  'Open, level during playback': async open => { const { page } = await open('/listen?mode=open', { record: true }); await ready(page); await own(page, 'steady', 'My Music'); await steady(page, 'Open', () => page.locator('.yy-tile[data-tone=a]').click()); },
  'Personal, level during playback': async open => { const page = await personal(open); await own(page, 'steady'); await steady(page, 'Personal', () => page.locator('.yy-tile[data-tone=a]').click()); },
  'Blind, both passages': async open => {
    const { page, server } = await open('/listen?mode=blind', { record: true }); await ready(page); await loud(page); await record(page); await press(page, /^Play both/); await page.waitForFunction(() => { const vote = document.querySelector('.yy-ballot button'); return vote && !vote.disabled; }, null, SLOW);
    const { rate, moments, cut } = await recorded(page), heard = ['a', 'b'].map(side => moments.filter(moment => moment[2] === side && moment[1] !== null)), from = Math.max(...heard.map(part => part[0][1])) + .15, to = Math.min(...heard.map(part => part.at(-1)[1])) - .1; assert.ok(to - from > 3.5, 'Both passages are heard.');
    const parts = heard.map(part => { const shift = part.map(moment => moment[0] - moment[1]).sort((x, y) => x - y)[part.length >> 1]; return cut(from + shift, to + shift); }), [one, two] = parts.map(part => loudness(part, rate, .1)), peak = Math.max(...parts.map(peakDb));
    console.log(`      Blind: A ${one.toFixed(2)}, B ${two.toFixed(2)} LUFS, apart ${(one - two).toFixed(2)} dB, highest peak ${peak.toFixed(1)} dBFS`); assert.ok(Math.abs(one - two) <= LIMIT_DB); assert.ok(peak < -1);
    rightSides('Blind', ['check-bass', 'check-presence'], parts, rate);
    await press(page, 'Tie'); await page.getByRole('button', { name: 'Next pair' }).waitFor(SLOW); const sent = JSON.stringify(server.sent.find(row => row.call === 'POST /api/listening-runs')?.body), match = /"differenceLu":(-?[\d.e-]+)/.exec(sent); assert.ok(match && Math.abs(+match[1] - (one - two)) <= LIMIT_DB, 'The run records the match that was heard.');
  },
  'A/B EQs, own song': async open => {
    const slots = [['Bass', filters('LSC', 120, 9)], ['Treble', filters('PK', 3000, 8)]].map(([name, channels]) => ({ preset: { name, channels } }));
    const { page } = await open('/eq-compare', { record: true, init: `try { sessionStorage['yinyang-eq-compare-v1'] ??= ${JSON.stringify(JSON.stringify({ slots, device: { id: 'x', name: 'Test Headphones', detail: '' }, blind: false, trials: '3', target: 'max', useCorrection: true }))}; } catch {}` }); await started(page);
    await page.getByRole('button', { name: /^Choose song/ }).click(); await page.locator('dialog[open] input[type=file]:not([webkitdirectory])').first().setInputFiles(songFile('beat', 24)); await pause(500); await page.keyboard.press('Escape'); await loud(page);
    await compare(page, 'A/B EQs', async side => { await page.getByRole('button', { name: `Listen to ${side.toUpperCase()}` }).click(); const go = page.getByRole('button', { name: /ready to listen/i }); await pause(300); if (await go.isVisible()) await go.click(); await page.waitForFunction(name => document.querySelector(`.quick-deck[data-side="${name}"]`)?.dataset.playing === 'true', side.toUpperCase(), SLOW); });
  },
  'shared shootout, built-in sound': async open => { const page = await shared(open, 'beat'); await compare(page, 'Shared shootout, Beat & bass', side => page.locator('.es-side-' + side).click(), { loop: 9.6 }); },
  'shared shootout, own song': async open => { const page = await shared(open, 'file'); await compare(page, 'Shared shootout, own song', side => page.locator('.es-side-' + side).click()); },
  'Jukebox, two songs at full volume': async open => {
    const { page, server } = await open('/music-library', { record: true }); await started(page); await loud(page, 'Jukebox volume'); await record(page); await page.getByRole('button', { name: 'Play Jukebox', exact: true }).click(); await page.getByRole('button', { name: 'Pause Jukebox', exact: true }).waitFor(SLOW); await pause(4000);
    const { moments, cut, rate } = await recorded(page), sound = cut(moments[0][0], moments.at(-1)[0]), peak = peakDb(sound); console.log(`      Jukebox: ${loudness(sound, rate).toFixed(1)} LUFS, highest peak ${peak.toFixed(1)} dBFS`); assert.ok(peak > -60, 'The song is heard.'); assert.ok(peak < -1);
    await page.getByRole('button', { name: 'Next song', exact: true }).click(); await pause(2500); once(server.songs);
  },
  'Jukebox, six songs leave one sound engine in memory': async open => {
    const { page, context } = await open('/music-library'), tools = await context.newCDPSession(page); await started(page); await page.getByRole('button', { name: 'Play Jukebox', exact: true }).click(); await page.getByRole('button', { name: 'Pause Jukebox', exact: true }).waitFor(SLOW);
    for (let song = 0; song < 5; song++) { await page.getByRole('button', { name: 'Next song', exact: true }).click(); await pause(900); } await pause(600);
    const engines = await alive(tools, 'AudioContext'), effects = await alive(tools, 'AudioWorkletNode'); console.log(`      Jukebox: ${engines} sound engines and ${effects} effects in memory after six songs`); assert.ok(engines <= 2 && effects <= 2, 'The players of earlier songs stay in memory.');
  },
  'Open, three library songs, each loaded once': async open => {
    const { page, server } = await open('/listen?mode=open'), paused = () => page.evaluate(() => document.querySelector('.yy-deck audio').paused); await ready(page);
    for (let song = 0; song < 3; song++) {
      // The picker reads the start of the song that is already chosen, to show its length. That is not a second download.
      if (song) { const before = server.songs.length; await page.locator('.yy-song').first().click(); await page.getByRole('button', { name: 'Random song' }).first().waitFor(); await pause(1200); server.songs.splice(before); await page.getByRole('button', { name: 'Random song' }).first().click(); await pause(600); await page.keyboard.press('Escape'); await pause(300); }
      if (await paused()) await page.locator('.yy-tile[data-tone=a]').click(); await playing(page); await pause(1800);
    }
    assert.ok(new Set(server.songs.map(({ path }) => path)).size > 1, 'Another song was chosen.'); once(server.songs);
  },
}, { atOnce: 5 });
console.log('A and B are equally loud, peaks and levels stay in place, and songs are loaded once.');
