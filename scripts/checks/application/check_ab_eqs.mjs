// A/B EQs: every blind vote counts for the EQ that played, a session survives other pages without showing a name, both EQs are
// equally loud in a loop too, its results say when loudness was not matched, focus stays with the player, the curves are
// described in words, and pausing fades out.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { all, mount, text } from './workflow-harness.mjs';

let count = 0;
const check = (value, message) => { assert.ok(value, message); count++; };
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const names = new Proxy({}, { get: (_, name) => String(name) });
const eq = (name, gain) => ({ preset: { name, channels: [0, 1].map(() => ({ preampDb: 0, filters: [{ type: 'PK', hz: 105, gain, q: 1 }] })) } });
const KEY = 'yinyang-eq-compare-v1';

class ComparisonAudio {
  side = null; pending = null; lufs = null; loop = null; preparingLevels = false; played = [];
  player = { time: 0, context: { state: 'running' }, seek(at) { this.time = at; }, setVolume() {} };
  async prepare() {}
  async load() {}
  async play(side) { this.played.push(side); this.side = side; }
  stop() { this.side = this.pending = null; }
  invalidate() { this.stop(); }
  ownsPlaybackEvent() { return true; }
  close() { this.stop(); }
}
/** Every string on the page, in whatever prop it is handed on. The two pickers are left out: they get the EQs as data. */
function strings(value, seen = new Set()) {
  if (typeof value === 'string') return [value];
  if (!value || typeof value !== 'object' || seen.has(value) || value.type === 'picker' || value.type === 'song-picker') return [];
  seen.add(value);
  return Object.entries(value).flatMap(([key, part]) => key === 'ref' ? [] : strings(part, seen));
}
/** Opens the page in one browser tab. What the tab keeps stays in `tab` between two visits. */
async function open(tab, { hash = '', waveforms = async () => ({ waveform: 'drawn' }), imports = {}, globals = {}, Engine = ComparisonAudio } = {}) {
  const engines = [], focus = [], asked = [], frames = [];
  const h = mount('site/app/eq-compare/page.tsx', {
    imports: {
      '@/components/kit': names, '@/components/listen/listen-parts': names, '@/components/music-cover': names, './picker': { default: 'picker' }, './song-picker': { default: 'song-picker' },
      './audio': { ComparisonAudio: class extends Engine { constructor() { super(); engines.push(this); } }, original: eq('Original sound', 0).preset },
      '@/lib/comparison-focus': { focusComparisonPlayback: () => focus.push('player') },
      '@/lib/load-curated-waveform': { loadCuratedWaveform: async url => { asked.push(url); return waveforms(); } },
      ...imports,
    },
    host: { focus() { focus.push('heading'); } },
    globals: {
      crypto, process, structuredClone, history: { replaceState() {} }, location: { hash, pathname: '/eq-compare', search: '' },
      requestAnimationFrame: fn => frames.push(fn), cancelAnimationFrame() {},
      sessionStorage: { getItem: key => tab.get(key) ?? null, setItem: (key, value) => tab.set(key, value), removeItem: key => tab.delete(key) },
      ...globals,
    },
  });
  await flush(); h.render();
  const frame = () => h.find(n => n.type === 'ListenFrame'), panel = () => frame().props.panel;
  const page = {
    h, focus, asked, panel, frames, engines,
    press(label) { const [button] = all(panel(), n => n.type === 'Button' && text(n) === label); assert.ok(button, label); button.props.onClick(); h.render(); },
    async listen(letter) {
      h.find(n => n.props?.['aria-label'] === `Listen to ${letter}`).props.onClick(); h.render();
      const [reminder] = all(h.tree, n => n.type === '@/components/before-you-listen');
      if (reminder) { reminder.props.onReady(); h.render(); }
      await flush(); h.render();
      engines.at(-1).player.time += 1; for (const { fn } of h.timers) fn(); h.render();
    },
    ballot: () => all(h.tree, n => n.type === '@/components/listen/player-frame')[0].props.ballot,
    async vote(choice) { await page.listen('A'); await page.listen('B'); page.ballot().props.onVote(choice); h.render(); },
    session: () => JSON.parse(tab.get(KEY)).session,
    named: () => /House EQ|Other EQ/.test(strings(h.tree).join('\n')),
    player: () => all(h.tree, n => n.type === '@/components/listen/player-frame')[0].props,
    status: () => text(page.player().status),
  };
  return page;
}
const kept = more => new Map([[KEY, JSON.stringify({ slots: [eq('House EQ', 4), eq('Other EQ', -3)], device: { id: 'fixture', name: 'Fixture' }, blind: false, trials: '2', target: 'max', useCorrection: true, ...more })]]);

let librarySong;
// A session in progress, left for another page and opened again.
{
  const tab = kept({ target: 'off' });
  let page = await open(tab);
  librarySong = JSON.parse(tab.get(KEY)).song;
  check(text(page.panel()).includes('Loudness matching is off, so the louder EQ has an advantage.'), 'Beside Begin session, the page says that loudness is not matched');
  page.press('Begin session');
  check(page.focus.at(-1) === 'player', 'Begin session hands focus to the player');
  check(page.ballot().props.locked && !page.named(), 'Names are hidden and voting waits for both sides');
  await page.vote('a');
  check(page.session().votes[0] + page.session().votes[1] === 1 && page.focus.join() === 'player,player', 'A vote is kept and hands focus back to the player');
  page.h.unmount();

  page = await open(tab);
  check(/Trial 2of 2/.test(text(page.panel())), 'The session goes on with the same trial');
  check(!page.named() && all(page.h.tree, n => n.props?.className === 'sr-only').length === 0, 'Coming back shows no name, and no curve in words');
  check(page.ballot().props.locked, 'The trial starts again: both sides must be heard');
  check(page.focus.length === 0, 'Opening the page moves no focus');
  await page.vote('tie');
  check(page.focus.at(-1) === 'heading' && all(page.panel(), n => n.type === 'h2')[0].props.tabIndex === -1, 'The last vote hands focus to the results');
  check(text(page.panel()).includes('Loudness matching was off, so the louder EQ had an advantage.') && page.named(), 'The results name the EQs and say that loudness was not matched');
  page.h.unmount();

  page = await open(tab);
  check(/^Results/.test(text(page.panel())) && text(page.panel()).includes('1 tied'), 'Finished results are still there later');
  page.h.unmount();
}
// Every vote counts for the EQ that played, whichever letter it had, and the letters are drawn again for each trial.
{
  let next = 0, draws = 0; const left = [];
  const tab = kept({ trials: '4' }), page = await open(tab, { globals: { crypto: { getRandomValues: bytes => { draws++; return bytes.fill(next); } },
    fetch: async (...request) => { left.push(request); return { ok: false, json: async () => null }; }, localStorage: { getItem: () => null, setItem: (...row) => left.push(row), removeItem() {} } } });
  const started = draws; next = 1; page.press('Begin session'); check(draws === started + 1, 'Begin session draws which EQ is A');
  const expected = [0, 0];
  for (const [choice, draw] of [['a', 0], ['b', 1], ['b', 1], ['a', 0]]) {
    const heard = {};
    for (const letter of ['A', 'B']) {
      await page.listen(letter); heard[letter.toLowerCase()] = page.engines.at(-1).played.at(-1);
      check(!page.named(), `No name reaches the page while ${letter} plays`);
    }
    check(heard.a !== heard.b, 'A and B play different EQs'); expected[heard[choice]]++;
    const before = draws, last = expected[0] + expected[1] === 4;
    next = draw; page.ballot().props.onVote(choice); page.h.render();
    check(assert.deepEqual(page.session().votes, expected) === undefined, `A vote for ${choice.toUpperCase()} counts for the EQ that played there`);
    check(last || draws === before + 1, 'A vote draws the letters again');
  }
  check(expected[0] !== expected[1] && new RegExp(`House EQ${expected[0]} of 4 preferred.*Other EQ${expected[1]} of 4 preferred`).test(text(page.panel())), 'The results give each EQ its own votes');
  check(!/House EQ|Other EQ|votes|session/.test(JSON.stringify(left)), 'EQs and votes stay in this tab: nothing is sent, and nothing outlives the tab');
  page.h.unmount();
}
// Matched loudness needs no note, and a kept session that cannot be true is left out.
{
  const session = { total: 2, votes: [1, 0], ties: 0, start: 0, matched: true };
  let page = await open(kept({ session, blind: true, song: librarySong })); await page.vote('b');
  check(!/advantage/.test(text(page.panel())), 'A matched session has no loudness note'); page.h.unmount();
  for (const broken of [{ votes: [1, 5] }, { votes: [-1, 0] }, { total: 0 }, { start: null }, { matched: undefined }, { votes: 'ab' }]) {
    page = await open(kept({ session: { ...session, ...broken }, song: librarySong }));
    check(!/Trial \d|Results/.test(text(page.panel())), `A damaged session is left out: ${JSON.stringify(broken)}`); page.h.unmount();
  }
  // Only a song of the listener's own has no address. It is gone after leaving, so its session cannot go on with another song.
  page = await open(kept({ session: { ...session, votes: [0, 0] }, song: 'gone' }));
  check(!/Trial \d/.test(text(page.panel())) && !page.named(), 'Without its song a session does not go on, and the names stay hidden'); page.h.unmount();
}
// A link with one saved EQ ends the kept session and puts the EQ on side A, whatever order the hidden names had.
{
  const saved = [{ id: 'one', name: 'Saved EQ', source: 'Fixture', filters: [{ type: 'PK', hz: 105, gain: 4, q: 1 }], preamp: -4 }];
  const session = { total: 2, votes: [1, 0], ties: 0, start: 0, matched: true };
  const page = await open(kept({ session, blind: true, song: librarySong }), { hash: '#saved-eq=one', globals: {
    crypto: { getRandomValues: bytes => bytes.fill(1) },
    localStorage: { getItem: key => key === 'target-lab-library-eqs-v1' ? JSON.stringify(saved) : null, setItem() {}, removeItem() {} },
  } });
  check(!page.named() && /Trial 2of 2/.test(text(page.panel())), 'The kept session is shown first');
  for (const fn of page.frames) fn();
  page.h.render();
  const cards = all(page.h.tree, n => n.props?.className === 'quick-preset').map(n => n.props['aria-label']);
  check(assert.deepEqual(cards, ['Load EQ on A, Saved EQ', 'Load EQ on B']) === undefined && !/Trial \d/.test(text(page.panel())), 'One saved EQ from a link stands on side A');
  page.h.unmount();
}
// The curves in words, outside the button that plays the side.
{
  const page = await open(kept()), words = all(page.h.tree, n => n.props?.className === 'sr-only').map(text);
  check(assert.deepEqual(words, ['House EQ: up to +4.0 dB at 105 Hz', 'Other EQ: down to −3.0 dB at 105 Hz']) === undefined, 'Each side names its strongest boost and cut');
  const { eqCurveText, eqCurvePeak } = page.h.load('site/lib/eq-curve.ts');
  const channel = (...filters) => ({ filters: filters.map(([hz, gain]) => ({ type: 'PK', hz, gain, q: 2 })) });
  check(eqCurveText({ channels: [channel(), channel()] }) === 'no boost or cut', 'An EQ without filters says so');
  check(eqCurveText({ channels: [channel([3150, 5]), channel([60, -2])] }) === 'left up to +5.0 dB at 3.15 kHz; right down to −2.0 dB at 60 Hz', 'Different sides are described apart');
  check(eqCurvePeak({ channels: [channel([1000, 24], [1000, 18]), channel()] }) > 41.9, 'A peak above the scale is found on either side');
  page.h.unmount();
}
// The page renders many times a second while a song plays, so the words are only worked out when an EQ changes, and never while blind.
{
  let worked = 0;
  const page = await open(kept(), { imports: { '@/lib/eq-curve': { eqCurveText: () => { worked++; return 'words'; }, eqCurveSpan: () => { worked++; return 12; } } } });
  worked = 0; for (let i = 0; i < 20; i++) page.h.render();
  check(worked === 0, 'Rendering again does not work out the words or the scale again');
  page.press('Listen blind'); page.h.render(); check(worked === 0, 'Nothing is worked out while the names are hidden');
  page.press('Reveal EQs');
  check(worked === 3 && all(page.h.tree, n => n.props?.className === 'sr-only').length === 2, 'Revealing the EQs brings both descriptions back');
  page.h.unmount();
}
// Moving in the song, or a new loop, while it is still loading: it plays from there once it has loaded.
{
  let loaded;
  class Loading extends ComparisonAudio { async play(side) { this.played.push(side); this.pending = side; const at = this.player.time; await new Promise(done => { loaded = done; }); if (this.pending !== side || this.player.time !== at) return; this.pending = null; this.side = side; } }
  const page = await open(kept(), { Engine: Loading }), wave = () => page.player().children.props;
  page.player().lead.props.children[0].props.onClick(); page.h.render(); all(page.h.tree, n => n.type === '@/components/before-you-listen')[0].props.onReady(); page.h.render();
  const engine = page.engines.at(-1); check(engine.pending === 0 && page.status() === 'Loading song…', 'Play waits for the song');
  wave().onSeek(12); page.h.render(); check(engine.pending === 0 && engine.player.time === 12, 'Moving in the song keeps Play waiting');
  wave().onLoopChange({ start: 10, end: 20 }); page.h.render(); check(engine.pending === 0 && engine.played.length === 3, 'So does a loop around the playhead, which is matched before it plays');
  loaded(); await flush(); page.h.render(); check(engine.side === 0 && engine.player.time === 12, 'It plays from the new place');
  check(page.status() === 'Both EQs will play equally loud in this loop.', 'The page says that the loop is matched');
  wave().onLoopChange(null); page.h.render(); loaded(); await flush(); page.h.render();
  check(engine.loop === null && page.status() === 'Both EQs will play equally loud.', 'Without a loop, both are matched on the song'); page.h.unmount();
}
// A message about a loop goes away with that loop, and a new song starts without one.
{
  class Quiet extends ComparisonAudio { async play(side, presets, match, target) { this.side = null; if (this.loop && target !== 'off') throw Error('Too quiet'); this.side = side; } }
  const page = await open(kept(), { Engine: Quiet }), wave = () => page.player().children.props, refuse = async () => { wave().onLoopChange({ start: 10, end: 20 }); page.h.render(); await page.listen('A'); assert.equal(page.status(), 'Too quiet'); };
  await refuse(); wave().onLoopChange({ start: 30, end: 40 }); page.h.render(); check(page.status() === 'Both EQs will play equally loud in this loop.', 'Another loop clears the message about the last one');
  await refuse(); wave().onLoopChange(null); page.h.render(); check(page.status() === 'Both EQs will play equally loud.', 'So does turning the loop off');
  await refuse(); all(page.h.find(n => n.type === 'ListenFrame').props.settings, n => n.props?.id === 'eq-match-levels')[0].props.onChange({ target: { value: 'off' } }); page.h.render();
  check(page.status() === 'Loudness matching is off.', 'And turning matching off');
  wave().onLoopChange({ start: 10, end: 20 }); page.h.render(); const before = page.engines.length;
  page.h.find(n => n.type === 'song-picker').props.onSong({ title: 'Own song', artist: 'Listener', duration: 6, file: new Blob(['song']) }); page.h.render();
  check(page.engines.length === before + 1 && page.engines.at(-1).loop === null && wave().passage === null, 'A song from the device starts without the loop of the last song'); page.h.unmount();
}
// Choosing with the keyboard: the dialog closes before the page removes it, so the focus goes back, and to Play when the button is gone.
{
  const page = await open(kept({ slots: [null, null] })), load = side => {
    all(page.h.tree, n => n.props?.className === 'quick-preset')[side].props.onClick(); page.h.render();
    page.h.find(n => n.type === 'picker').props.onEq(eq(side ? 'Other EQ' : 'House EQ', 4)); page.h.render();
  };
  load(0); check(!page.focus.length, 'After the first EQ, its button is still there');
  load(1); check(page.focus.join() === 'player' && !page.named(), 'The second EQ hides the names, and Play takes the focus'); page.h.unmount();

  const steps = [], saved = [{ id: 'one', name: 'Saved EQ', source: 'Fixture', filters: [], preamp: 0 }, { id: 'broken', name: 'Broken EQ', source: 'Fixture', filters: [{ hz: -1, gain: 0, q: 1 }], preamp: 0 }];
  const pick = (picker, name) => {
    steps.length = 0;
    const h = mount('site/app/eq-compare/picker.tsx', { host: { showModal() {}, close() { steps.push('closed'); }, querySelector: () => null }, globals: { structuredClone, fetch: async () => ({ ok: false }) },
      props: { picker, saved, devices: [{ id: 'fixture', name: 'Fixture', saved: true }, { id: 'older', name: 'Older' }], onDevice: value => steps.push(value.name), onEq: value => steps.push(value.preset.name), onRemoveDevice() {}, onClose() {} } });
    all(h.tree, n => n.type === 'button' && text(n).startsWith(name))[0].props.onClick(); h.render(); const said = text(h.tree); const done = steps.join(); h.unmount(); return { done, said };
  };
  check(pick({ kind: 'headphones' }, 'Fixture').done === 'closed,Fixture' && pick({ kind: 'headphones' }, 'Older').done === 'closed,Older', 'Choosing headphones closes the dialog first');
  check(pick({ kind: 'eq', side: 0 }, 'Original sound').done === 'closed,Original sound' && pick({ kind: 'eq', side: 1 }, 'Saved EQ').done === 'closed,Saved EQ', 'So does choosing an EQ');
  const broken = pick({ kind: 'eq', side: 0 }, 'Broken EQ'); check(broken.done === '' && broken.said.includes('Each filter needs'), 'An EQ that cannot be used leaves the dialog open and says why');
}
// The waveforms load after the page, and only for the song that is still chosen.
{
  const waves = page => all(page.h.tree, n => n.type === '@/components/listen/player-frame')[0].props.children.props;
  let page = await open(kept()); check(page.asked.length <= 1, 'One song asks for one waveform'); await flush(); page.h.render();
  check(waves(page).analysis?.waveform === 'drawn', 'The waveform is drawn once it has arrived'); page.h.unmount();
  page = await open(kept(), { waveforms: () => { throw Error('offline'); } }); await flush(); page.h.render();
  check(waves(page).analysis === null && !/Loading/.test(waves(page).placeholder), 'A waveform that cannot load does not say Loading for ever'); page.h.unmount();
}
// Both EQs are as loud as each other in the part that is heard: the whole song, or the loop. The real measuring runs on a made-up
// song that has no bass in its first 8 seconds and is silent at its end.
{
  class AudioBuffer {
    constructor({ numberOfChannels, length, sampleRate }) { Object.assign(this, { numberOfChannels, length, sampleRate, duration: length / sampleRate, data: Array.from({ length: numberOfChannels }, () => new Float32Array(length)) }); }
    getChannelData(channel) { return this.data[channel]; }
    copyToChannel(values, channel, at = 0) { this.data[channel].set(values, at); }
    copyFromChannel(values, channel, at = 0) { values.set(this.data[channel].subarray(at, at + values.length)); }
  }
  let measured = 0;
  const worker = {}, plays = [];
  class Worker { constructor() { measured++; } terminate() { this.ended = true; } postMessage(data) { queueMicrotask(() => { if (this.ended) return; worker.postMessage = result => this.onmessage({ data: result }); try { worker.onmessage({ data }); } catch (error) { this.onerror(error); } }); } }
  const rate = 48000, song = new AudioBuffer({ numberOfChannels: 2, length: 24 * rate, sampleRate: rate });
  for (let i = 0; i < 20 * rate; i++) {
    const t = i / rate, wave = hz => Math.sin(2 * Math.PI * hz * t), value = .1 * wave(330) + .1 * wave(3000) * (.5 + .5 * wave(2)) + (t < 8 ? 0 : .4 * wave(90));
    song.data[0][i] = song.data[1][i] = value;
  }
  class BlindEqPlayer { context = { sampleRate: rate, decodeAudioData: async () => song }; playing = false; time = 0; async resume() {} pause() { this.playing = false; } switch() {} async close() {} playTrack(...args) { this.playing = true; plays.push(args); } }
  const page = await open(kept(), { globals: { AudioBuffer, Worker, self: worker, navigator: { hardwareConcurrency: 2 }, document: { hidden: false, addEventListener() {}, removeEventListener() {} } }, imports: { '@/lib/blind-eq-audio': { BlindEqPlayer, EQ_COMPARISON_PLAY_EVENT: 'play', connectPreset() {} } } });
  page.h.load('site/app/eq-compare/levels.worker.ts');
  const { ComparisonAudio } = page.h.load('site/app/eq-compare/audio.ts'), { measureComparison, comparisonLevels } = page.h.load('site/app/eq-compare/levels.ts');
  const tilt = gain => ({ name: 'Tilt', channels: [0, 1].map(() => ({ preampDb: 0, filters: [{ type: 'PK', hz: 90, gain, q: 1 }, { type: 'PK', hz: 3000, gain: -gain, q: 1 }] })) });
  const presets = [tilt(4), tilt(-3)], signal = new AbortController().signal, ceiling = 10 ** (-1.5 / 20), db = value => 20 * Math.log10(value);
  /** How much louder A is than B in one part, heard over and over, at these gains. */
  const apart = async ([a, b], start, end) => {
    const from = Math.round(start * rate), frames = Math.round(end * rate) - from, part = new AudioBuffer({ numberOfChannels: 2, length: frames * Math.ceil(6 / (end - start)), sampleRate: rate });
    for (const side of [0, 1]) for (let i = 0; i < part.length; i++) part.data[side][i] = song.data[side][from + i % frames];
    const levels = await measureComparison(part, presets, undefined, signal); return levels[0].loudness + db(a) - levels[1].loudness - db(b);
  };
  const engine = new ComparisonAudio({ file: new Blob(['song']) }, () => {}), whole = await measureComparison(song, presets, undefined, signal), plain = comparisonLevels(whole, 'max').gains;
  const play = async (loop, target = 'max') => { engine.stop(); engine.loop = loop; await engine.play(0, presets, undefined, target); return plays.at(-1)[2]; };
  measured = 0;
  check(assert.deepEqual([...await play(null)], [...plain]) === undefined && Math.abs(await apart(plain, 0, 24)) < .1, 'Without a loop the levels are those of the song');
  const drift = Math.abs(await apart(plain, 1, 7)); check(drift > 2, `At the song's levels, A and B are ${drift.toFixed(1)} LU apart in a part without bass`);
  for (const [start, end] of [[1, 7], [7.6, 8.1], [9, 14], [5, 11.3]]) for (const target of ['max', -18]) {
    const gains = await play({ start, end }, target), difference = await apart(gains, start, end), top = Math.max(...whole.map((side, i) => side.peak * gains[i]));
    check(Math.abs(difference) < .1, `A and B are equally loud in the loop from ${start} to ${end} s (${difference.toFixed(3)} LU)`);
    check(top <= ceiling + 1e-9 && (target !== 'max' || Math.abs(top - ceiling) < .05), 'One gain for both keeps the highest peak 1.5 dB below full scale');
    check(plays.at(-1)[4].start === start && plays.at(-1)[4].end === end, 'The loop that was matched is the one that plays');
  }
  measured = 0;
  check(assert.deepEqual([...await play({ start: 1, end: 7 }, 'off')], [...comparisonLevels(whole, 'off').gains]) === undefined && measured === 0, 'With matching off, a loop changes no level');
  check(assert.deepEqual([...await play(null)], [...plain]) === undefined && measured === 0, 'Without the loop the levels of the song come back, and it is not measured again');
  await play({ start: 22, end: 30 }, 'off'); check(plays.at(-1)[4].start === 22 && plays.at(-1)[4].end === 24, 'A loop ends with the song');
  await play({ start: 30, end: 36 }, 'off'); check(plays.at(-1)[4].start === 23.5 && plays.at(-1)[4].end === 24, 'A loop past the end moves back into the song');
  engine.stop(); engine.loop = { start: 1, end: 7 }; const older = engine.play(0, presets, undefined, 'max').then(() => 'played', () => 'dropped'); await flush();
  const before = plays.length, gains = await play({ start: 9, end: 14 }); await older;
  check(plays.length === before + 1 && plays.at(-1)[4].start === 9 && Math.abs(await apart(gains, 9, 14)) < .1, 'A loop that changes while it is measured plays at the levels of the new one');
  await assert.rejects(play({ start: 21, end: 23 }), /too quiet/);
  check(plays.length === before + 1 && engine.pending === null, 'A silent loop is refused with a reason instead of playing at unmatched levels');
  engine.close(); page.h.unmount();
}
// Pausing fades both branches, never the listener's volume, and lets the source end before it is disconnected.
{
  const page = await open(kept()), { BlindEqPlayer } = page.h.load('site/lib/blind-eq-audio.ts'), made = [], sources = [];
  const node = () => { const own = { targets: [], gain: { value: 1, cancelScheduledValues() {}, setTargetAtTime: (value, at) => own.targets.push([value, at]) }, connect: next => next, disconnect() { own.gone = true; }, start() {}, stop(at) { own.stopped = at; } }; made.push(own); return own; };
  const context = { state: 'running', sampleRate: 48000, currentTime: 0, destination: {}, createGain: node, createChannelSplitter: node, createChannelMerger: node, createIIRFilter: node, createBufferSource() { const source = node(); sources.push(source); return source; } };
  const player = new BlindEqPlayer(context), master = made[0], flat = eq('Flat', 0).preset, start = () => player.playTrack({ duration: 60, numberOfChannels: 2 }, [flat, flat], [1, 1], 0);
  start(); context.currentTime = 5; player.pause();
  check(made.filter(own => own.targets.some(([value, at]) => value === 0 && at === 5)).length === 2 && !master.targets.length, 'Both branches fade and the volume stays');
  check(sources[0].stopped > 5 && sources[0].stopped <= 5.02 && !sources[0].gone, 'The source stops after the fade');
  sources[0].onended(); check(sources[0].gone && !player.playing && Math.abs(player.time - 4.98) < 1e-9, 'It is disconnected when it has ended, and the position is kept');
  start(); player.pause(); check(sources[1].gone && sources[1].onended === null, 'A sound that has not begun is cut at once');
  start(); context.currentTime = 6; context.state = 'suspended'; player.pause(); check(sources[2].gone, 'Without a running clock nothing waits for a fade');
  context.state = 'running'; start(); context.currentTime = 70; sources[3].onended(); check(sources[3].gone && player.time === 60 && !player.playing, 'A song that ends by itself is disconnected too');
  page.h.unmount();
}
{
  // Two different ears: both lines are solid, because only targets are dashed, and the note tells them apart.
  const preset = { name: 'Two ears', channels: [4, -3].map(gain => ({ preampDb: 0, filters: [{ type: 'PK', hz: 105, gain, q: 1 }] })) };
  const card = mount('site/app/eq-compare/eq-curve.tsx', { props: { preset, span: 6 } }), lines = all(card.tree, n => n.type === 'path');
  check(lines.length === 2 && lines[0].props.className !== lines[1].props.className && !lines.some(line => line.props.strokeDasharray), 'Each ear has its own line, and neither is dashed');
  check(text(card.tree).includes('Right thinner'), 'The card says which line is the right ear');
  const [right] = fs.readFileSync('site/app/eq-compare/quick-compare.css', 'utf8').match(/\.quick-curve-right \{[^}]*\}/);
  check(!/dash/.test(right) && /stroke: /.test(right) && /stroke-width: 1\.5/.test(right), 'The right ear is a thinner, solid line in its own shade');
  card.unmount();
}
console.log(`PASS ${count} A/B EQs checks: votes, kept sessions, hidden names, loudness notes, focus, curves in words, waveforms, loudness in a loop and fades.`);
