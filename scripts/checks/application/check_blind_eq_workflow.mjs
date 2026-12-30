import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as presetLimits from '../../../site/lib/peq-preset.ts';
let checks = 0;
const check = (value, message) => { assert.ok(value, message); checks++; };
// Drain the deferred level catalog import as well as decoding and passage preparation.
const flush = async () => { for (let i = 0; i < 32; i++) await Promise.resolve(); };
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const flat = name => ({ name, channels: [{ preampDb: 0, filters: [] }, { preampDb: 0, filters: [] }] });
const compile = path => ts.transpileModule(readFileSync(new URL('../../../' + path, import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const baseGlobals = { Error, URL, URLSearchParams, Blob, AbortController, structuredClone, crypto, console };
function load(path, require, globals = {}) { const mod = { exports: {} }; vm.runInNewContext(compile(path), { ...baseGlobals, ...globals, require, module: mod, exports: mod.exports }); return mod.exports; }
/** Changed by a check to swap the sides while a comparison is open. */
let earSetup = { swap: false, polarity: 'original' };
const songPeaks = load('site/lib/song-peaks.ts', id => { if (id === './passage-loudness') return load('site/lib/passage-loudness.ts', other => { throw Error(other); }); throw Error(id); });
const model = load('site/lib/blind-eq.ts', id => {
  if (id === './peq-preset') return presetLimits;
  if (id === './song-peaks') return songPeaks;
  throw Error(id);
});
const text = node => node == null || typeof node === 'boolean' ? '' : typeof node === 'string' || typeof node === 'number' ? String(node) : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);
function all(node, predicate, found = []) { if (node && typeof node === 'object') { if (!Array.isArray(node) && predicate(node)) found.push(node); for (const child of Array.isArray(node) ? node : [node.props?.children]) all(child, predicate, found); } return found; }
function mount(path, imports, globals, props) {
  const hooks = [], pending = [], focus = []; let cursor = 0, active = true, lateUpdates = 0, tree;
  const React = {
    useState(initial) { const i = cursor++; if (!hooks[i]) hooks[i] = { value: typeof initial === 'function' ? initial() : initial }; return [hooks[i].value, next => { if (!active) lateUpdates++; hooks[i].value = typeof next === 'function' ? next(hooks[i].value) : next; }]; },
    useRef(initial) { const i = cursor++; if (!hooks[i]) hooks[i] = { current: initial }; return hooks[i]; },
    useMemo(fn, deps) { const i = cursor++; if (!hooks[i] || deps.some((d, j) => !Object.is(d, hooks[i].deps[j]))) hooks[i] = { value: fn(), deps }; return hooks[i].value; },
    useEffect(fn, deps) { const i = cursor++; if (!hooks[i] || deps.some((d, j) => !Object.is(d, hooks[i].deps[j]))) { const previous = hooks[i]?.cleanup; hooks[i] = { deps }; pending.push(() => { previous?.(); hooks[i].cleanup = fn(); }); } },
  };
  const jsx = (type, props) => { const element = { type, props }; if (typeof type === 'string' && props?.ref) props.ref.current = { focus() { focus.push(text(element)); } }; return element; };
  const Component = load(path, id => id === 'react' ? React : id === 'react/jsx-runtime' ? { jsx, jsxs: jsx, Fragment: 'fragment' } : id in imports ? imports[id] : (() => { throw Error('Unexpected dependency ' + id); })(), globals).default;
  const render = () => { cursor = 0; tree = Component(props); while (pending.length) pending.shift()(); return tree; };
  render();
  return { render, focus, get tree() { return tree; }, get lateUpdates() { return lateUpdates; }, find(predicate) { const values = all(tree, predicate); assert.equal(values.length, 1, 'Expected one matching rendered element'); return values[0]; }, button(name) { return this.find(n => n.type === 'button' && text(n) === name); }, unmount() { active = false; for (const h of hooks) h?.cleanup?.(); } };
}
// The quick comparison uses the same decoded source for both sides, preserves its
// position and channel correction, and ignores superseded playback requests.
{
  const samples = new Float32Array(48000).fill(.15);
  samples.fill(1, 48, 51);
  const buffer = { duration: 1, length: samples.length, sampleRate: 48000, numberOfChannels: 1, getChannelData: () => samples };
  const measured = [], applied = [], starts = [], switches = [], loaded = [], pending = deferred();
  const eqs = [flat('A'), flat('B')], correction = { channelMatchMode: 'custom' };
  class Player {
    context = { sampleRate: 48000, decodeAudioData: () => pending.promise };
    playing = false; time = 0;
    resume() {}
    playTrack(...args) { this.playing = true; starts.push(args); }
    pause() { this.playing = false; }
    switch(side) { switches.push(side); }
    close() { this.pause(); }
  }
  const playbackEvents = new EventTarget();
  const { ComparisonAudio } = load('site/app/eq-compare/audio.ts', id => {
    if (id === '@/lib/blind-eq') return model;
    if (id === '@/lib/blind-eq-audio') return { BlindEqPlayer: Player };
    if (id === '@/lib/tuning-playback-owner') return { EQ_COMPARISON_PLAY_EVENT: "comparison-play" };
    if (id === '@/lib/loudness') return load('site/lib/loudness.ts', () => ({}));
    if (id === '@/lib/playback-loop') return load('site/lib/playback-loop.ts', () => ({}));
    if (id === './levels') return {
      measureComparison: async (...args) => { measured.push(args); return [{peak:.2,loudness:-20},{peak:.3,loudness:-18}]; },
      comparisonLevels: (_measured, target) => { applied.push(target); return { gains:[.7,.8], headroomDb:0 }; }
    };
    throw Error(id);
  }, { window: playbackEvents, document: { hidden: false }, Event });
  const audio = new ComparisonAudio({ file: new Blob(['tone']) }, (...args) => loaded.push(args));
  playbackEvents.addEventListener("comparison-play", event => {
    if (!audio.ownsPlaybackEvent(event)) audio.stop();
  });
  const a = audio.play(0, eqs, correction, -14), b = audio.play(1, eqs, correction, -14);
  pending.resolve(buffer);
  await Promise.all([a,b]);
  check(starts.length === 1 && audio.side === 1, 'Latest side wins while decoding');
  check(measured.length === 1 && measured[0][2] === correction && starts[0][5] === correction, 'Identical headphone correction reaches level matching and playback');
  check(starts[0][0] === buffer && starts[0][1] === eqs, 'Both EQs share the decoded recording');
  check(loaded.length === 1 && loaded[0][1].waveform.maxL[0] === samples[0] && loaded[0][1].waveform.maxR[0] === samples[0], 'Mono waveform represents both routed channels');
  const waveform = loaded[0][1].waveform;
  check(waveform.rmsL[0] === samples[0] && waveform.rmsR[0] === samples[0], 'Compare exposes the same source RMS on both mono channels');
  check(waveform.clip[0] === 0 && waveform.clip[2] === 3, 'Compare marks flattened source peaks for both mono channels');
  check(!audio.ownsPlaybackEvent(new Event("comparison-play")), "Other players still interrupt comparison playback");
  audio.player.time = .64;
  await audio.play(0, eqs, correction, -14);
  check(switches[0] === 0 && starts.length === 1 && audio.player.time === .64, 'Switching EQs preserves the playhead');
  await audio.play(0, eqs, correction, -14);
  check(audio.side === null, 'Pressing the playing side pauses');
  audio.invalidate(); await audio.play(1, eqs, undefined, "off");
  check(measured.length === 2 && applied.at(-1) === "off" && measured[1][2] === undefined, 'Settings invalidate old gains and correction');
  audio.close();
  const silent = new ComparisonAudio({ file: new Blob(['tone']) }, () => {});
  const count = starts.length;
  await silent.prepare(eqs, correction);
  check(starts.length === count && silent.side === null, 'Preparing during the reminder never starts playback');
  const analyses = measured.length;
  await silent.play(0, eqs, correction, -14);
  check(measured.length === analyses && starts.length === count + 1, 'Confirmation reuses prepared levels');
  silent.close();
}
{
  const { comparisonLevels } = load('site/app/eq-compare/levels.ts', id => id === '@/lib/song-peaks' ? songPeaks : {});
  for (const peak of [.1, .95]) {
    const meters = [{ loudness: -22, peak }, { loudness: -18, peak: peak / 2 }];
    const results = [-14, -16, -18].map(target => comparisonLevels(meters, target));
    for (const [index, result] of results.entries()) {
      const output = meters.map((side, i) => side.loudness + 20 * Math.log10(result.gains[i]));
      check(Math.abs(output[0]-output[1]) < 1e-9, 'Both filtered outputs share the same loudness');
      check(Math.abs(output[0] - result.lufs) < 1e-9 && Math.abs(output[0] - (results[0].lufs - 2*index)) < 1e-9 && result.lufs <= -14 - 2*index + 1e-9, 'Quieter targets are 2 and 4 dB lower, and the shown level is the real one');
      check(meters.every((side,i)=>side.peak*result.gains[i] <= 10**(-1.5/20) + 1e-10), 'Peak headroom is preserved for both sides');
    }
    const loudest = comparisonLevels(meters, 'max'), heard = meters.map((side, i) => side.loudness + 20 * Math.log10(loudest.gains[i])), top = Math.max(...meters.map((side, i) => side.peak * loudest.gains[i]));
    check(Math.abs(heard[0]-heard[1]) < 1e-9 && Math.abs(top - 10**(-1.5/20)) < 1e-10 && loudest.lufs >= results[0].lufs - 1e-9, 'Loudest keeps both sides equal and brings the higher peak to the ceiling');
    const off = comparisonLevels(meters, 'off');
    check(off.gains[0] === off.gains[1], 'Off preserves relative preset levels');
  }
}
const loopRules = load('site/lib/playback-loop.ts', id => { throw Error(id); });
function listenerFixture(options = {}) {
  const intervals = new Set(), events = new Map(), requests = [], evidence = [], volumes = [], players = [], renders = [];
  const decoded = { duration: 30, length: 1_440_000, numberOfChannels: 2 };
  const document = { visibilityState: 'visible', addEventListener(n, fn) { events.set(n, fn); }, removeEventListener(n) { events.delete(n); } };
  const window = { addEventListener: document.addEventListener, removeEventListener: document.removeEventListener, dispatchEvent() {}, setInterval(fn) { intervals.add(fn); return fn; }, clearInterval(fn) { intervals.delete(fn); } };
  class Player {
    playing = false; elapsed = 0; time = 0; playCalls = 0; closed = false; volume = .25; nextResume = options.resume;
    context = { decodeAudioData: async () => { this.decodeCalls = (this.decodeCalls || 0) + 1; return options.decode ? await options.decode.promise : decoded; } };
    constructor() { players.push(this); } setVolume(v) { this.volume = v; } resume() { const value = this.nextResume; this.nextResume = null; return value?.promise || Promise.resolve(); }
    play() { assert.ok(!this.closed); this.playCalls++; this.playing = true; } playTrack(track, presets, gains, side, loop) { this.play(); this.loop = loop; } seek(at) { this.time = at; } switch() {} pause() { this.playing = false; } restart() { this.pause(); this.time = 0; } async close() { this.closed = true; this.pause(); }
  }
  async function prepare(buffer, presets, at, seconds, match, signal, sharedMatch, freeListening, song) { renders.push({ at, signal, seconds, song }); if (options.hold) await options.hold.promise; if (options.failFrom !== undefined && at >= options.failFrom) throw Error('This passage is silent or too quiet to compare. Choose another passage.'); if (options.silent && at === 9) throw Error('This passage is silent or too quiet to compare. Choose another passage.'); return { buffers: [], seconds, gains: [1, 1] }; }
  const fetch = async (url, config) => { requests.push(config); if (options.fetch) return await options.fetch.promise; return { ok: !options.maintenance, status: options.maintenance ? 503 : 200, headers: { get: n => options.maintenance && n === 'X-YinYang-Service' ? 'owner-only-maintenance' : null }, arrayBuffer: async () => new ArrayBuffer(10) }; };
  const h = mount('site/components/blind-eq-listener.tsx', { '@/lib/tuning-playback-owner': { EQ_COMPARISON_PLAY_EVENT: 'comparison-play' }, './ear-setup': { default: 'ear-setup' }, '@/lib/use-ear-setup': { useEarSetup: () => earSetup }, './music-preview': { RecordingTitle: 'title' }, './loop-toggle': { default: 'loop-toggle' }, '@/lib/playback-loop': loopRules, './track-waveform': { default: 'waveform' }, '@/lib/loudness': { measureSourceWaveform: () => ({}) }, '@/lib/blind-eq-audio': { BlindEqPlayer: Player, prepareComparison: prepare }, '@/lib/file-song-peaks': { measureFilePeaks: async () => ({ measured: 'here' }) }, '@/lib/curated-song-peaks': { curatedSongPeaks: () => undefined }, '@/lib/song-peaks': songPeaks }, { document, window, fetch, Event }, { song: options.song || { id: 'synthetic', title: 'Synthetic', artist: 'Fixture', url: '/tone.wav' }, presets: [flat('one'), flat('two')], match: true, sourceCache:options.sourceCache, initialVolume: .07, onVolumeChange: v => volumes.push(v), onEvidence: value => evidence.push(value) });
  return Object.assign(h, { players, requests, evidence, volumes, renders, async prepare() { h.button('Get this song ready').props.onClick(); await flush(); h.render(); }, hide() { document.visibilityState = 'hidden'; events.get('visibilitychange')?.(); }, show() { document.visibilityState = 'visible'; }, tick(seconds = .2) { players[0].elapsed += seconds; for (const fn of intervals) fn(); h.render(); } });
}
{
  const h = listenerFixture({ silent: true }); await h.prepare();
  check(text(h.tree).includes('silent or too quiet') && all(h.tree, n => n.type === 'input' && n.props['aria-label'] === 'Section start').length === 1, 'A silent initial passage keeps the passage selector available');
  h.find(n => n.type === 'input' && n.props['aria-label'] === 'Section start').props.onChange({ target: { value: '0' } }); h.render(); h.button('Prepare this section').props.onClick(); await flush(); h.render();
  check(all(h.tree, n => n.type === 'button' && text(n) === 'Play A').length === 1 && h.renders.at(-1).at === 0, 'A non-silent passage can be prepared without skipping or discarding the session');
  check(h.players[0].volume === .07, 'The saved volume is applied before this song can play');
  h.button('Play A').props.onClick(); await flush(); h.render(); h.tick(); const heard = h.evidence.at(-1).heard[0]; check(h.players[0].playing && heard > 0, 'Playing at an audible volume earns listening time');
  const volume = () => h.find(n => n.type === 'input' && n.props['aria-label'] === 'Listening volume').props;
  check(volume()['aria-valuetext'] === '7%', 'The volume is read out as the percentage on the page');
  volume().onChange({ target: { value: '0' } }); h.tick();
  check(h.evidence.at(-1).heard[0] === heard && h.volumes.at(-1) === 0, 'Muting earns no listening time and reports the new session volume');
  h.hide(); h.tick(); check(!h.players[0].playing && h.evidence.at(-1).heard[0] === heard, 'Hidden tabs pause and earn no listening time'); h.unmount();
}
{
  const h = listenerFixture(); await h.prepare(); const before = h.renders.length;
  earSetup = { swap: false, polarity: 'both' }; h.render(); await flush(); check(h.renders.length === before, 'Polarity does not change how loud a sound is, so nothing is matched again');
  earSetup = { swap: true, polarity: 'both' }; h.render(); await flush(); h.render(); check(h.renders.length === before + 1 && h.renders.at(-1).at === h.renders.at(-2).at, 'Swapped sides are matched again on the same passage');
  h.unmount(); earSetup = { swap: false, polarity: 'original' };
}
for (const stage of ['resume', 'fetch', 'file', 'decode']) {
  const pending = deferred(); let bytesRead = 0;
  const options = stage === 'file' ? { song: { id: 'file', title: 'File', artist: 'Fixture', file: { size: 10, arrayBuffer: () => pending.promise } } } : { [stage]: pending };
  const h = listenerFixture(options); h.button('Get this song ready').props.onClick(); await flush(); h.unmount();
  if (stage === 'fetch') { check(h.requests[0].signal.aborted, 'Unmount actively aborts the outstanding recording fetch'); pending.resolve({ ok: true, headers: { get() {} }, arrayBuffer: async () => { bytesRead++; return new ArrayBuffer(10); } }); }
  else if (stage === 'file') pending.resolve(new ArrayBuffer(10)); else if (stage === 'decode') pending.resolve({ duration: 30, length: 1_440_000, numberOfChannels: 2 }); else pending.resolve();
  await flush(); check(h.renders.length === 0 && h.lateUpdates === 0 && h.players[0].closed, `No rendering/state updates survive unmount during ${stage}`);
  if (stage === 'resume') check(h.requests.length === 0, 'A late AudioContext resume cannot start a fetch after skip/unmount');
  if (stage === 'fetch') check(bytesRead === 0, 'A stale fetch response is not read or decoded after unmount');
}
for (const action of ['hide', 'unmount', 'loop']) {
  const h = listenerFixture(); await h.prepare(); const pending = deferred(); h.players[0].nextResume = pending; h.button('Play A').props.onClick();
  if (action === 'hide') h.hide();
  if (action === 'unmount') h.unmount();
  if (action === 'loop') { h.find(n => n.type === 'waveform').props.onLoopChange({ start: 10, end: 18 }); await flush(); h.render(); }
  pending.resolve(); await flush(); check(h.players[0].playCalls === 0 && h.lateUpdates === 0, 'Pending playback cannot start after ' + action); if (action !== 'unmount') h.unmount();
}
{
  const h = listenerFixture({ maintenance: true }); await h.prepare();
  const link = h.find(n => n.type === 'a' && n.props.href === '/admin-login');
  check(link.props.target === '_blank' && link.props.rel.includes('noopener') && text(h.tree).includes('without losing your session'), 'Expired maintenance access has a safe new-tab admin sign-in recovery path'); h.unmount();
}
// A loop is matched on its own part, keeps playing, and is removed without preparing anything again.
{
  const wave = h => h.find(n => n.type === 'waveform'), toggle = h => h.find(n => n.type === 'loop-toggle'), range = value => value && [value.start, value.end];
  const sourceCache = { current: null }, h = listenerFixture({ sourceCache }); await h.prepare(); const player = h.players[0], first = h.renders.length;
  check(wave(h).props.passage === null && typeof wave(h).props.onLoopChange === 'function' && !wave(h).props.displayOnly && wave(h).props.passageBounds.minimum === 5, 'The whole song plays until a part is looped, and a loop is long enough to match');
  h.button('Play A').props.onClick(); await flush(); h.render(); check(player.playing && player.loop === undefined, 'Playback starts without a loop');
  player.time = 2; wave(h).props.onLoopChange({ start: 10, end: 18 }); await flush(); h.render();
  check(h.renders.length === first + 1 && h.renders.at(-1).at === 10 && h.renders.at(-1).seconds === 8, 'Both EQs are matched on exactly the looped part');
  check(player.playing && player.time === 10 && assert.deepEqual(range(player.loop), [10, 18]) === undefined, 'Music outside the new loop moves to its start and keeps playing');
  player.time = 14; wave(h).props.onLoopChange({ start: 12, end: 20 }); await flush(); h.render(); check(player.time === 14, 'Music already inside the loop stays where it is');
  const matched = h.renders.length; toggle(h).props.onToggle(); await flush(); h.render();
  check(h.renders.length === matched && player.playing && player.loop === undefined && wave(h).props.passage === null, 'Turning Loop off plays on without another match');
  check(text(h.tree).includes('Levels are matched on 0:12 to 0:20'), 'Without a loop, the player still names the part its levels were matched on');
  player.time = 6; toggle(h).props.onToggle(); await flush(); h.render(); check(assert.deepEqual(range(player.loop), [6, 11]) === undefined && player.time === 6, 'Loop repeats five seconds from the playhead');
  h.unmount();
  const next = listenerFixture({ sourceCache }); await next.prepare(); check(sourceCache.current ? next.renders[0].at === 6 : true, 'The next pair keeps the loop'); next.unmount();
}
{
  const h = listenerFixture({ failFrom: 20 }); await h.prepare(); h.button('Play A').props.onClick(); await flush(); h.render();
  h.find(n => n.type === 'waveform').props.onLoopChange({ start: 22, end: 28 }); await flush(); h.render();
  check(h.find(n => n.type === 'waveform').props.passage === null && text(h.tree).includes('silent or too quiet') && all(h.tree, n => n.type === 'button' && text(n) === 'Play A').length === 1, 'A part too quiet to match is refused and the song can still play'); h.unmount();
}
// Matching a new loop takes a moment. Play, Pause and a second loop still count while it runs.
{
  const wave = h => h.find(n => n.type === 'waveform'), start = async (options = {}) => { const settings = { ...options }, h = listenerFixture(settings); await h.prepare(); return { h, settings, player: h.players[0] }; };
  const press = async (h, name) => { const button = h.button(name); if (!button.props.disabled) button.props.onClick(); await flush(); h.render(); };
  const matching = async ({ h, settings }, loop) => { settings.hold = deferred(); wave(h).props.onLoopChange(loop); await flush(); h.render(); };
  const matched = async ({ h, settings }) => { settings.hold.resolve(); settings.hold = null; await flush(); h.render(); };
  let t = await start(); await matching(t, { start: 10, end: 18 }); await press(t.h, 'Play A'); check(!t.player.playing, 'Nothing plays before the loop is matched');
  await matched(t); check(t.player.playing && t.player.loop?.start === 10, 'Play pressed while a loop is matched starts it once ready'); t.h.unmount();
  t = await start(); await press(t.h, 'Play A'); await matching(t, { start: 10, end: 18 }); await press(t.h, 'Pause'); await matched(t);
  check(!t.player.playing, 'Pause pressed while a loop is matched stays paused'); t.h.unmount();
  t = await start(); await press(t.h, 'Play A'); await matching(t, { start: 10, end: 18 }); const first = t.settings.hold; await matching(t, { start: 12, end: 20 }); first.resolve(); await matched(t);
  check(t.player.playing && t.player.loop?.start === 12, 'Choosing another part before the first is matched keeps the music playing'); t.h.unmount();
  t = await start({ failFrom: 20 }); await matching(t, { start: 10, end: 18 }); const earlier = t.settings.hold; await matching(t, { start: 22, end: 28 }); earlier.resolve(); await matched(t); await press(t.h, 'Play A');
  check(t.player.playing && wave(t.h).props.passage === null, 'The song still plays when a second part is too quiet to match'); t.h.unmount();
  t = await start(); await press(t.h, 'Play A'); await matching(t, { start: 10, end: 18 }); t.h.hide(); t.h.show(); await matched(t);
  check(!t.player.playing, 'A tab hidden while a loop is matched stays silent'); t.h.unmount();
}
// Exercise cancellation in the real DSP renderer, including between the two EQs.
{
  let instances = 0; const firstRender = deferred();
  class Buffer { constructor({ numberOfChannels, length, sampleRate }) { this.numberOfChannels = numberOfChannels; this.length = length; this.sampleRate = sampleRate; this.duration = length / sampleRate; this.data = Array.from({ length: numberOfChannels }, () => new Float32Array(length).fill(.1)); } getChannelData(c) { return this.data[c]; } copyToChannel(values, c) { this.data[c].set(values); } }
  const node = () => ({ gain: {}, connect() {}, start() {} });
  class Offline { constructor(channels, length, rate) { instances++; this.destination = {}; this.output = new Buffer({ numberOfChannels: channels, length, sampleRate: rate }); } createBufferSource() { return node(); } createChannelSplitter() { return node(); } createChannelMerger() { return node(); } createGain() { return node(); } async startRendering() { await firstRender.promise; return this.output; } }
  const headroom = load('site/lib/listen-headroom.ts', id => { if (id === './song-peaks') return songPeaks; throw Error(id); });
  const dsp = load('site/lib/blind-eq-audio.ts', id => id === './blind-eq' ? model : id === './ear-setup' ? { readEarSetup: () => ({ swap: false, polarity: 'original' }) } : id === './ear-setup-audio' ? { earStage: (_, __, to) => ({ input: to, dispose() {} }) } : id === './channel-balance' ? {channelBalance:()=>null} : id === './loudness' ? {estimateLufs:()=>assert.fail('A cancelled comparison is never measured')} : id === './song-peaks' ? songPeaks : id === './listen-headroom' ? headroom : id === './eq-response' ? {filterResponse:()=>()=>0} : (() => { throw Error(id); })(), { AudioBuffer: Buffer, OfflineAudioContext: Offline });
  const buffer = new Buffer({ numberOfChannels: 2, length: 48_000 * 6, sampleRate: 48_000 }), controller = new AbortController();
  const render = dsp.prepareComparison(buffer, [flat('one'), flat('two')], 0, 5, true, controller.signal); controller.abort(); firstRender.resolve();
  await assert.rejects(render, /cancelled/); check(instances === 1, 'Cancellation after the first offline render prevents rendering the second preset');
  await assert.rejects(dsp.prepareComparison(buffer, [flat('one'), flat('two')], 0, 5, true, controller.signal), /cancelled/); check(instances === 1, 'An already-cancelled preparation creates no new audio context');
}
console.log(`PASS ${checks} quick comparison and generated EQ listener checks.`);
