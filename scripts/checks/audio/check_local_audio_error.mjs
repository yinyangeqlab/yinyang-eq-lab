// What the Jukebox does when a recording fails, and what waits for its waveform: the real component with a made-up song.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const read = path => readFileSync(new URL('../../../site/' + path, import.meta.url), 'utf8');
const compile = path => ts.transpileModule(read(path), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const jukebox = compile('components/jukebox.tsx'), playbackLoop = compile('lib/playback-loop.ts');
let checks = 0;
const check = (condition, message) => { assert.ok(condition, message); checks++; };
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const LIBRARY = { url: 'synthetic', title: 'Synthetic', artist: 'Fixture', genre: 'Folk', fileUrl: '/music/synthetic.mp3', duration: 200 };
const OWN = { name: 'own.wav', size: 1, lastModified: 1 };
/** Quiet, with its strongest part from 100 seconds on. */
const levels = Float32Array.from({ length: 96 }, (_, i) => i >= 48 && i < 56 ? 1 : .1), quiet = levels.map(value => -value);
const WAVE = { waveform: { minL: quiet, maxL: levels, minR: quiet, maxR: levels } };

/** `server` draws the player as it comes with the page, before its script runs, and `note` is what public/theme-init.js left for it. */
function fixture({ own = false, resume = () => Promise.resolve(), server = false, note } = {}) {
  const calls = [], timers = new Map(), waits = new Map(), clock = { now: 0 }, dataset = note === undefined ? {} : { earlyPlay: note }, listeners = new Map(), waves = []; let timerId = 0;
  /** One component with its own state. It is drawn again after every change, as React does. */
  function mount(type, props) {
    const hooks = []; let at = 0, effects = [], changed = false, draws = 0, live = true, tree;
    const slot = create => hooks[at++] ??= create(), same = (a, b) => a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
    const react = {
      useRef: value => slot(() => ({ current: value })), useId: () => slot(() => ({ id: 'id' + at })).id, useEffectEvent(fn) { const hook = slot(() => { const own = { call: (...args) => own.latest(...args) }; return own; }); hook.latest = fn; return hook.call; },
      useState(value) { const hook = slot(() => { const own = { value: typeof value === 'function' ? value() : value, set(next) { const to = typeof next === 'function' ? next(own.value) : next; if (!Object.is(to, own.value)) { own.value = to; changed = true; } } }; return own; }); return [hook.value, hook.set]; },
      useSyncExternalStore(subscribe, now, first) { const [value, set] = react.useState(server && first ? first() : now()); react.useEffect(() => set(now()), []); return value; },
      useMemo(fn, deps) { const hook = slot(() => ({})); if (!same(hook.deps, deps)) Object.assign(hook, { value: fn(), deps }); return hook.value; },
      useCallback(fn, deps) { return react.useMemo(() => fn, deps); },
      useEffect(fn, deps) { const hook = slot(() => ({})); if (!same(hook.deps, deps)) { hook.deps = deps; effects.push(() => { hook.end?.(); hook.end = fn(); }); } },
    };
    const self = {
      props, get tree() { return tree; }, get draws() { return draws; },
      draw() { do { changed = false; at = 0; React.now = react; tree = type(self.props); draws++; self.attach?.(tree); const run = effects; effects = []; run.forEach(effect => effect()); } while (changed && live); },
      settle() { if (changed && live) self.draw(); }, end() { live = false; for (const hook of hooks) hook.end?.(); },
    };
    return self;
  }
  const React = { now: null }, hook = name => (...args) => React.now[name](...args);
  const react = Object.fromEntries(['useRef', 'useId', 'useEffectEvent', 'useState', 'useMemo', 'useCallback', 'useEffect', 'useSyncExternalStore'].map(name => [name, hook(name)]));
  const jsx = (type, props) => ({ type, props }), part = new Proxy({}, { get: (_, name) => name === '__esModule' ? true : String(name) });
  const node = () => ({ connect: to => to, disconnect() {}, gain: { value: 1, setTargetAtTime() {} } });
  class AudioContext { state = 'running'; currentTime = 0; destination = node(); resume() { calls.push('resume'); return resume(this); } createMediaElementSource() { return node(); } createGain() { return Object.assign(node(), { context: this }); } }
  const heard = [], tell = (name, event) => { for (const [type, fn] of [...heard]) if (type === name) fn(event); player.settle(); };
  const globals = { document: { querySelectorAll: () => [], addEventListener: (name, fn) => heard.push([name, fn]), removeEventListener: (name, fn) => { const at = heard.findIndex(entry => entry[0] === name && entry[1] === fn); if (at >= 0) heard.splice(at, 1); }, activeElement: null, body: null, hidden: false, documentElement: { dataset } }, performance: { now: () => clock.now }, localStorage: { getItem: () => null, setItem() {} },
    URL: { createObjectURL: () => 'blob:own', revokeObjectURL() {} }, Event: class { constructor(type) { this.type = type; } }, DOMException, AudioContext, queueMicrotask,
    clearTimeout: id => waits.delete(id), clearInterval: id => timers.delete(id), requestAnimationFrame() {} };
  globals.window = { AudioContext, addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, setTimeout(fn, ms = 0) { waits.set(++timerId, { fn, at: clock.now + ms }); return timerId; }, setInterval(fn) { timers.set(++timerId, fn); return timerId; } };
  const load = (code, require) => { const loaded = { exports: {} }; vm.runInNewContext(code, { ...globals, module: loaded, exports: loaded.exports, require }); return loaded.exports; };
  const loops = load(playbackLoop, id => { throw Error('Unexpected dependency: ' + id); });
  const nothing = () => {}, imports = {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' }, 'lucide-react': part, './jukebox-button': part, './jukebox-icons': { shelfIcons: {}, viewIcons: {} }, './music-cover': part, './jukebox.css': {},
    './loop-toggle': { __esModule: true, default: 'loop' }, './ear-setup': { __esModule: true, default: 'ear-setup' }, '@/lib/ear-setup-audio': { earStage: (_, __, to) => ({ input: to, dispose: nothing }) }, './track-waveform': { __esModule: true, default: 'waveform' }, './use-song-votes': { useSongVotes: () => ({ byTrack: {}, mine: {}, ready: true }) },
    '@/lib/music-catalog': { listeningPool: [LIBRARY] }, '@/lib/music-preferences': { rankMusic: () => [], musicPlaces: () => [] }, '@/lib/search': { byTitle: (a, b) => a.localeCompare(b) }, '@/lib/music-display': { isAiMusic: () => false, musicDisplayTitle: title => title },
    '@/lib/tuning-playback-owner': {}, '@/lib/blind-eq-audio': {}, '@/lib/use-own-music': { useOwnMusic: () => ({ own: [], add: nothing }) }, '@/lib/song-peaks': { START_VOLUME: .5 }, '@/lib/close-dynamics': { closeWithDynamics: nothing },
    '@/lib/pause-fade': { attachPauseFade: song => ({ node: node(), output: node(), end: nothing, dispose: nothing, async pause() { song.pause(); } }) },
    '@/lib/local-preview-waveform': { canAnalyzePreview: () => false }, '@/lib/playback-loop': loops,
    '@/data/song-strokes.json': { __esModule: true, default: {} }, '@/lib/waveform-peaks': { waveformRecordingId: () => null },
    '@/lib/load-curated-waveform': { loadCuratedWaveform: url => new Promise((resolve, reject) => waves.push({ url, resolve, reject })) },
  };
  const Jukebox = load(jukebox, id => { if (!(id in imports)) throw Error('Unexpected dependency: ' + id); return imports[id]; }).default;
  const all = (tree, wanted) => !tree || typeof tree !== 'object' ? [] : Array.isArray(tree) ? tree.flatMap(child => all(child, wanted)) : [...wanted(tree) ? [tree] : [], ...all(tree.props?.children, wanted)];
  const text = tree => Array.isArray(tree) ? tree.map(text).join('') : tree && typeof tree === 'object' ? text(tree.props?.children) : typeof tree === 'boolean' ? '' : String(tree ?? '');
  const audio = { src: '', paused: true, currentTime: 0, duration: NaN, readyState: 0, error: null, seeking: false, volume: 1,
    addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: (type, fn) => { if (listeners.get(type) === fn) listeners.delete(type); }, removeAttribute: nothing,
    load() { calls.push('load'); Object.assign(this, { error: null, currentTime: 0, readyState: 0, duration: NaN }); }, pause() { if (!this.paused) { this.paused = true; on('onPause'); } },
    async play() { calls.push('play'); this.paused = false; on('onPlay'); } };
  const page = mount(Jukebox, own ? { selectedFile: OWN } : { selectedUrl: LIBRARY.url }); page.draw();
  const playerOf = () => all(page.tree, node => typeof node.type === 'function' && node.props?.onWave)[0];
  const player = mount(playerOf().type, playerOf().props); player.attach = tree => { for (const node of all(tree, node => node.type === 'audio')) node.props.ref.current = audio; }; player.draw();
  const settle = () => { page.settle(); player.props = playerOf().props; player.settle(); };
  const on = name => { all(player.tree, node => node.type === 'audio')[0].props[name]?.({ currentTarget: audio }); player.settle(); };
  return { audio, calls, waves, player, settle, on, dataset,
    /** Time goes by, and what waited for it happens. */
    async pass(ms) { clock.now += ms; for (const [id, { fn, at }] of [...waits]) if (at <= clock.now && waits.delete(id)) fn(); await flush(); settle(); },
    get early() { return !!all(player.tree, node => node.props?.className === 'jb-play')[0].props['data-early']; },
    find: name => all(player.tree, node => node.props?.['aria-label'] === name)[0], get notices() { return all(player.tree, node => node.props?.role === 'status').map(text); },
    get text() { return this.notices.filter(message => message !== 'Dynamics couldn’t load. The music plays without it.').join(''); }, get clock() { return text(all(player.tree, node => node.props?.className === 'jb-time')); }, get waveform() { return all(player.tree, node => node.type === 'waveform')[0].props; },
    get loop() { return all(player.tree, node => node.type === 'loop')[0].props; }, mode: name => all(player.tree, node => node.type === 'button' && text(node) === name)[0].props,
    /** Play or Pause. The answer arrives when the press is dealt with. */
    async press() { all(player.tree, node => node.props?.className === 'jb-play')[0].props.onClick(); await flush(); settle(); },
    /** Presses the song's cover, which plays it as a preview. */
    choose() { all(page.tree, node => node.props?.['data-jb-song'])[0].props.onClick(); page.settle(); player.props = playerOf().props; player.draw(); },
    ready(seconds = 200) { Object.assign(audio, { readyState: 4, duration: seconds }); on('onLoadedMetadata'); listeners.get('loadedmetadata')?.({}); player.settle(); },
    fail() { audio.error = { code: 2 }; audio.paused = true; on('onError'); }, /** The player looks at the song's position. */ tick() { for (const fn of [...timers.values()]) fn(); player.settle(); },
    /** Another player on the page starts, or the page is hidden. */ otherPlayer() { tell('play', { target: {} }); }, hide(stay = false) { globals.document.hidden = true; tell('visibilitychange', {}); globals.document.hidden = stay; },
    end() { player.end(); page.end(); } };
}

{
  let release; const resumed = new Promise(resolve => { release = resolve; }), h = fixture({ resume: () => resumed }), pressed = h.press();
  assert.deepEqual(h.calls, ['resume', 'play'], 'The sound and the song must both start inside the tap, before the sound has resumed');
  await pressed; await h.press(); release(); await flush(); check(h.audio.paused, 'A sound that resumes late cannot undo Pause'); h.end();
}
{
  const h = fixture(); h.ready(); await h.press(); h.audio.currentTime = 42.1; h.tick(); h.audio.currentTime = 42.9; h.tick();
  check(h.clock === '0:42 / 3:20', 'The clock follows the song'); h.fail();
  assert.ok(h.notices.includes('Dynamics couldn’t load. The music plays without it.'), 'The missing AudioWorklet is explained independently of playback errors');
  check(h.text === 'Playback interrupted. Wait a minute, then press Play to resume.', 'A library song that stops says what to do');
  check(h.find('Play Jukebox') && !h.find('Pause Jukebox'), 'The button offers Play after an error');
  h.tick(); await flush(); check(!h.calls.includes('load'), 'Nothing is loaded again before Play is pressed');
  h.audio.currentTime = 0; h.calls.length = 0; await h.press(); assert.deepEqual(h.calls, ['load', 'resume', 'play'], 'Play loads the song once more');
  check(h.text === '', 'The message goes when the song plays again'); h.tick(); check(h.clock === '0:42 / 3:20', 'The clock keeps its place while the song loads');
  h.ready(); check(h.audio.currentTime === 42.9, 'The song goes on where it stopped, not at the last full second');
  h.fail(); h.audio.currentTime = 0; await h.press(); h.ready(); check(h.audio.currentTime === 42.9, 'A second error keeps the place too'); h.end();
}
{
  const h = fixture({ own: true }); h.ready(); h.fail(); check(h.text === 'This recording could not load. Choose another track.', 'An own file has no connection to wait for');
  h.calls.length = 0; await h.press(); check(!h.calls.includes('load'), 'An own file is not loaded again'); h.end();
}
for (const [reason, message] of [[Error('refused'), 'Couldn’t start audio. Press Play or choose another recording.'], [new DOMException('stopped', 'AbortError'), '']]) {
  const h = fixture(); h.ready(); h.audio.play = () => Promise.reject(reason); await h.press(); check(h.text === message, 'A start that is refused is explained, one that was stopped is not'); h.end();
}
{
  const h = fixture(); let refuse; h.ready(); h.audio.play = () => new Promise((_, reject) => { refuse = reject; }); await h.press();
  h.player.tree.props.children[0].props.ref.current = null; refuse(Error('late')); await flush(); h.settle(); check(h.text === '', 'A late refusal says nothing about the next song'); h.end();
}
{
  const h = fixture(); h.ready(); await h.press(); h.tick(); const before = h.player.draws;
  for (let i = 1; i <= 40; i++) { h.audio.currentTime = i / 20; h.tick(); }
  check(h.clock === '0:02 / 3:20' && h.player.draws - before === 2, 'The player is drawn once a second, not at every look at the song'); h.end();
}
{
  const h = fixture(); h.ready(); check(h.waveform.analysis === null && h.waveform.placeholder === 'Loading waveform…', 'The player is there before the waveform');
  h.choose(); await flush(); h.settle(); check(!h.calls.includes('play'), 'Preview waits for the waveform');
  for (const wave of h.waves) wave.resolve(WAVE); await flush(); h.settle(); await flush();
  check(h.waves.length > 0 && h.waves.every(wave => wave.url === LIBRARY.fileUrl) && h.waveform.analysis === WAVE, 'The waveform of this song is shown');
  check(h.audio.currentTime === 100 && h.calls.includes('play'), 'Preview starts at the strongest part'); h.end();
}
{
  const h = fixture(); h.ready(); h.choose(); for (const wave of h.waves) wave.reject(Error('offline')); await flush(); h.settle(); await flush();
  check(h.audio.currentTime === 0 && h.calls.includes('play') && h.waveform.placeholder === 'Waveform unavailable', 'Without a waveform Preview starts at the beginning'); h.end();
}
{
  const h = fixture(); h.ready(); h.choose(); await h.press(); h.audio.currentTime = 3; for (const wave of h.waves) wave.resolve(WAVE); await flush(); h.settle(); await flush();
  check(h.audio.currentTime === 3 && !h.audio.paused, 'A song started with Play is not moved by a late waveform'); h.end();
}
{
  const h = fixture(); h.ready(); h.choose(); await h.press(); h.audio.currentTime = 3.1; h.tick(); h.audio.currentTime = 3.7; await h.press(); check(h.waveform.position === 3.7, 'After Pause the waveform tells the exact place');
  for (const wave of h.waves) wave.resolve(WAVE); await flush(); h.settle(); await flush(); check(h.audio.paused && h.audio.currentTime === 3.7, 'A late waveform does not start a song that was paused'); h.end();
}
for (const [name, act, expected] of [
  ['A place on the waveform', h => h.waveform.onSeek(10), { at: 10, plays: true, loops: false }],
  ['A loop', h => h.loop.onToggle(), { at: 0, plays: true, loops: true }],
  ['Autoplay', h => h.mode('Autoplay').onClick(), { at: 0, plays: true, loops: false }],
  ['Off', h => h.mode('Off').onClick(), { at: 0, plays: false, loops: false }],
]) {
  const h = fixture(); h.ready(); h.choose(); act(h); await flush(); h.settle();
  const now = () => ({ at: h.audio.currentTime, plays: !h.audio.paused, loops: !!h.loop.loop });
  assert.deepEqual(now(), expected, name + ' counts at once, before the waveform arrives'); checks++;
  for (const wave of h.waves) wave.resolve(WAVE); await flush(); h.settle(); await flush();
  assert.deepEqual(now(), expected, name + ' chosen before the waveform arrives is kept'); checks++;
  if (expected.plays) { h.audio.currentTime = 20; h.tick(); check(!h.audio.paused, name + ' is not stopped after 15 seconds as a preview is'); }
  await h.press(); const paused = h.audio.paused; h.waveform.onSeek(30); await flush(); check(h.audio.paused === paused, 'Later a place only moves the song'); h.end();
}
for (const [name, act] of [['Another player', h => h.otherPlayer()], ['A hidden page', h => h.hide()]]) {
  const h = fixture(); h.ready(); h.choose(); act(h); for (const wave of h.waves) wave.resolve(WAVE); await flush(); h.settle(); await flush();
  check(h.audio.paused && !h.calls.includes('play'), name + ' ends a preview that still waits for its waveform');
  await h.press(); check(!h.audio.paused, 'Play still works afterwards'); h.end();
}
for (const [name, act] of [['Another player', h => h.otherPlayer()], ['A hidden page', h => h.hide()], ['Play and Pause', async h => { await h.press(); await h.press(); }]]) {
  const h = fixture(); h.choose(); for (const wave of h.waves) wave.resolve(WAVE); await flush(); h.settle(); await act(h); h.calls.length = 0; h.ready(); await flush();
  check(h.audio.paused && !h.calls.includes('play') && h.audio.currentTime === 0, name + ' also ends a preview that waits for the song itself');
  h.choose(); await flush(); check(!h.audio.paused && h.audio.currentTime === 100, 'The next press on the cover plays the preview'); h.end();
}
{
  const h = fixture(); h.choose(); for (const wave of h.waves) wave.resolve(WAVE); await flush(); h.settle(); h.waveform.onSeek(10); h.ready(); await flush();
  check(h.audio.currentTime === 10 && !h.audio.paused, 'A place chosen before the song has loaded is kept'); h.end();
}
{
  const h = fixture(); h.mode('Off').onClick(); h.settle(); h.choose(); h.waveform.onSeek(10); h.ready(); await flush();
  check(h.audio.currentTime === 10 && h.audio.paused, 'With Off a place chosen early starts nothing'); h.end();
}
{
  const h = fixture({ server: true, note: '' }); h.player.draw(); check(!h.early, 'The mark is gone once the player runs'); await h.pass(0);
  check(!h.audio.paused && h.calls.filter(call => call === 'play').length === 1 && !('earlyPlay' in h.dataset), 'A press from before the player ran is carried out once');
  await h.pass(100); await h.press(); check(!h.audio.paused, 'The second half of a double click does not stop it'); await h.pass(600); await h.press(); check(h.audio.paused, 'A later press does'); h.end();
}
{
  const h = fixture({ server: true, note: '' }); await h.press(); await h.pass(0);
  check(!h.audio.paused && h.calls.filter(call => call === 'play').length === 1, 'A press that the player hears itself is not carried out again'); h.end();
}
for (const [name, options] of [['Without a press', { server: true }], ['A press on another page', { note: '' }]]) {
  const h = fixture(options); await h.pass(2000); check(!h.calls.length && !h.early, name + ' nothing plays'); h.end();
}
{
  // The page puts another player in place of the first one at once, for a link to a song.
  const h = fixture({ server: true, note: '' }); h.end(); const next = fixture({ note: h.dataset.earlyPlay }); await next.pass(0);
  check(!h.calls.includes('play') && !next.audio.paused, 'The song that a link names plays instead of the first one'); next.end();
}
{
  // The page's link asks for Song Suggestions, so the player goes without another one in its place.
  const h = fixture({ server: true, note: '' }); h.end(); await h.pass(0); check(!h.calls.includes('play') && !('earlyPlay' in h.dataset), 'The press ends with a player that is not replaced');
  const next = fixture({ note: h.dataset.earlyPlay }); await next.pass(2000); check(!next.calls.length, 'A player that is opened later starts nothing'); next.end();
}
{
  const h = fixture({ server: true, note: '' }); h.hide(true); await h.pass(0); check(!h.calls.length && !('earlyPlay' in h.dataset), 'A page that is hidden by then stays quiet'); h.end();
}
{
  const h = fixture({ server: true, note: '', resume: sound => { sound.state = 'suspended'; return new Promise(() => {}); } }); await h.pass(0); await h.pass(1000);
  check(h.audio.paused && h.text === 'Press Play to hear the song.', 'A browser that allows sound only while it handles a press asks for another'); h.end();
}
{
  const h = fixture(); h.ready(); h.waveform.onSeek(10); await flush(); check(h.audio.paused && h.audio.currentTime === 10, 'A place chosen before any song was asked to play starts nothing'); h.end();
}
{
  const h = fixture(); check(h.find('Jukebox volume').props['aria-valuetext'] === '50%', 'The volume is read as a percentage'); h.end();
}
console.log(`PASS ${checks} Jukebox checks: failed and refused playback, resuming in place, one drawing a second, a waveform that arrives late or never, and Play pressed before the page is ready. Made-up song and network only.`);
