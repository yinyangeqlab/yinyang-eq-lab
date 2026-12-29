// The homepage sample, driven press by press with a made-up page, sound engine and clock: what is heard, what the buttons say
// and what a screen reader is told, also after a fast double press, a slow download or a press before the script was ready.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../', import.meta.url), { buildSync } = createRequire(new URL('package.json', root))('esbuild');
const code = buildSync({ stdin: { contents: "export { mountSample } from './audio.js'; export { liveLevels } from './live-levels.js';", resolveDir: fileURLToPath(new URL('site/components/first-listen/', root)) }, bundle: true, format: 'cjs', write: false, target: 'es2022' }).outputFiles[0].text;
const SECONDS = 20;

class Element {
  attributes = new Map(); names = new Set(); listeners = {}; dataset = {}; style = { setProperty(name, value) { this[name] = value; } };
  hidden = false; disabled = false; value = '0'; textContent = '';
  classList = { toggle: (name, on = !this.names.has(name)) => { if (on) this.names.add(name); else this.names.delete(name); }, contains: name => this.names.has(name) };
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  hasAttribute(name) { return this.attributes.has(name); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  removeAttribute(name) { this.attributes.delete(name); }
  toggleAttribute(name, on = !this.hasAttribute(name)) { if (on) this.setAttribute(name, ''); else this.removeAttribute(name); }
  addEventListener(type, run, { signal } = {}) { (this.listeners[type] ??= new Set()).add(run); signal?.addEventListener('abort', () => this.listeners[type].delete(run)); }
  removeEventListener(type, run) { this.listeners[type]?.delete(run); }
  fire(type, event) { for (const run of [...this.listeners[type] ?? []]) run({ type, target: this, isPrimary: true, button: 0, pointerId: 1, pointerType: 'mouse', preventDefault() {}, ...event }); }
  contains(node) { return node === this; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 200, height: 40 }; }
  focus() {} scrollIntoView() {} setPointerCapture() {} closest() { return null; }
}

/** One visit to the homepage. `frame` is the time between two drawn frames in ms. `early` stands for a press on Play before the script was ready. */
function visit({ early = false, soundAllowed = true, frame = 16 } = {}) {
  let now = 1000, jobs = [];
  const found = new Map(), page = new Element(), html = new Element(), asked = [], contexts = [], said = [];
  const get = selector => { if (!found.has(selector)) found.set(selector, new Element()); return found.get(selector); };
  const sides = ['A', 'B'].map(side => Object.assign(new Element(), { dataset: { side }, disabled: true }));
  get('#sample').setAttribute('data-locked', ''); get('#seek').disabled = true; get('#sample-reveal').hidden = get('#sample-reveal-toggle').hidden = true;
  if (early) html.dataset.earlyPlay = '';
  // The browser moves the bar by itself: each animation runs with the page's clock.
  const bar = get('#sample .rail-bar'), moves = new Set(); let barWrites = 0; bar.firstElementChild = new Element(); bar.style.setProperty = () => { barWrites++; };
  bar.animate = bar.firstElementChild.animate = (_, { duration }) => { let from = now; const move = { duration, get currentTime() { return now - from; }, set currentTime(value) { from = now - value; }, cancel: () => moves.delete(move) }; moves.add(move); return move; };
  const status = get('#sample-status'); let words = ''; Object.defineProperty(status, 'textContent', { get: () => words, set: value => { if (value !== words && value) said.push(value); words = value; } });
  const later = (run, ms = 0) => { const job = { run, at: now + ms }; jobs.push(job); return job; }, drop = job => { jobs = jobs.filter(other => other !== job); };
  const settle = () => new Promise(resolve => setImmediate(resolve));
  /** Lets time go by, with every timer and drawn frame that falls into it. */
  async function pass(ms) {
    const end = now + ms; await settle();
    for (let job; (job = jobs.filter(({ at }) => at <= end).sort((a, b) => a.at - b.at)[0]);) { drop(job); now = Math.max(now, job.at); job.run(now); await settle(); }
    now = end;
  }
  const param = value => ({ value, setTargetAtTime(next) { this.value = next; }, setValueAtTime(next) { this.value = next; }, linearRampToValueAtTime(next) { this.value = next; }, cancelScheduledValues() {} });
  class AudioContext {
    sampleRate = 48000; destination = {}; state = 'suspended'; sources = []; from = 0; before = 0;
    constructor() { contexts.push(this); }
    get currentTime() { return this.before + (this.state === 'running' ? (now - this.from) / 1000 : 0); }
    resume() { if (!soundAllowed) return new Promise(() => {}); if (this.state === 'suspended') { this.state = 'running'; this.from = now; } return Promise.resolve(); }
    suspend() { if (this.state === 'running') { this.before = this.currentTime; this.state = 'suspended'; } return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
    createGain() { return { gain: param(1), connect(to) { this.to = to; }, disconnect() {} }; }
    createAnalyser() { return { fftSize: 2048, get frequencyBinCount() { return this.fftSize / 2; }, getByteFrequencyData: data => data.fill(90), connect() {}, disconnect() {} }; }
    decodeAudioData({ file }) { return Promise.resolve({ duration: SECONDS, file }); }
    createBufferSource() { const source = { stopAt: Infinity, connect(to) { this.gain ??= to; }, disconnect() {}, start: (at, offset) => { Object.assign(source, { at, offset }); this.sources.push(source); }, stop(at) { this.stopAt = at; } }; return source; }
  }
  const window = Object.assign(new Element(), { scrollBy() {} }), document = Object.assign(new Element(), { hidden: false, documentElement: html, body: page });
  const env = { window, document, AudioContext, AbortController, console, performance: { now: () => now }, setTimeout: later, clearTimeout: drop, requestAnimationFrame: run => later(run, frame), cancelAnimationFrame: drop, matchMedia: () => ({ matches: false, addEventListener() {} }),
    // A file arrives in parts. `answer` sends all of it at once, `part` a piece of it.
    Blob: class { constructor(parts) { this.parts = parts; } async arrayBuffer() { return { file: this.parts[0] }; } },
    fetch: (url, { signal } = {}) => new Promise((resolve, reject) => {
      const file = /\/(\w)\.flac/.exec(url)[1], parts = []; let wanted = null, open = false;
      const next = () => { if (wanted && parts.length) { wanted.resolve(parts.shift()); wanted = null; } };
      const body = { getReader: () => ({ read: () => new Promise((resolve, reject) => { wanted = { resolve, reject }; if (signal.aborted) reject(new DOMException('Aborted', 'AbortError')); next(); }) }) };
      const begin = () => { if (!open) resolve({ ok: true, status: 200, body }); open = true; }, request = { url, signal, part() { begin(); parts.push({ done: false, value: file }); next(); },
        answer(ok = true) { if (ok === 'lost') reject(TypeError('Failed to fetch')); else if (!ok) resolve({ ok, status: 503 }); else { request.part(); parts.push({ done: true }); next(); } } };
      asked.push(request); signal.addEventListener('abort', () => { const error = new DOMException('Aborted', 'AbortError'); reject(error); wanted?.reject(error); });
    }), module: { exports: {} } };
  vm.runInNewContext(code, Object.assign(env, { exports: env.module.exports, globalThis: undefined }));
  Object.assign(page, { querySelector: get, querySelectorAll: selector => selector === '[data-side]' ? sides : [] });
  const leave = env.module.exports.mountSample(page), transport = get('#transport'), seek = get('#seek');
  return {
    levels: env.module.exports.liveLevels, pass, asked, contexts, sides, transport, seek, moves, barWrites: () => barWrites, desk: get('#sample'), rail: get('#sample .rail'), loopMark: get('#sample .rail-loop'), leave, document, window, html,
    press: element => { if (!element.disabled) element.fire('click'); }, key: (key, more) => seek.fire('keydown', { key, metaKey: false, ctrlKey: false, altKey: false, ...more }),
    /** The files arrive, or fail. */
    async answer(ok) { for (const request of asked.splice(0)) request.answer(ok); await pass(20); },
    /** What a screen reader was told since the last look. */
    said: () => said.splice(0), status,
    /** What comes out of the speakers: the file and its position, or nothing. */
    heard() {
      const on = contexts.filter(({ state }) => state === 'running').flatMap(context => context.sources.filter(source => context.currentTime < source.stopAt && source.gain.gain.value > 0).map(source => {
        let at = source.offset + context.currentTime - source.at; const { loopStart = 0, loopEnd = SECONDS } = source; if (source.loop && at >= loopEnd) at = loopStart + (at - loopStart) % (loopEnd - loopStart);
        return { file: source.buffer.file, at: +at.toFixed(2) };
      }));
      assert.ok(on.length < 2, 'Two sounds are heard at once.'); return on[0] ?? null;
    },
  };
}
const label = home => home.transport.getAttribute('aria-label');
/** Play was pressed, the files have arrived and the sample plays. */
async function playing(options) { const home = visit(options); home.press(home.transport); await home.pass(50); await home.answer(); assert.equal(home.heard()?.file, 'a'); home.said(); return home; }

const checks = {
  async 'Play says that it loads, then plays sound A, and only then can a sound be chosen'() {
    const home = visit(); assert.equal(home.heard(), null); assert.ok(home.sides.every(side => side.disabled), 'Nobody picks a sound before hearing one.');
    home.press(home.transport); assert.match(home.said().join(), /Loading/); assert.equal(home.transport.getAttribute('aria-busy'), 'true'); await home.pass(400); assert.ok(home.desk.hasAttribute('data-loading'), 'A longer wait is shown.'); assert.ok(home.sides.every(side => !side.hasAttribute('data-sounding')), 'Nothing is marked as playing while it loads.');
    assert.deepEqual(home.asked.map(({ url }) => url.replace(/\?.*/, '')), ['/sample-assets/a.flac', '/sample-assets/b.flac'], 'Each file is asked for once.');
    await home.answer(); assert.equal(home.heard().file, 'a'); assert.match(label(home), /Pause/); assert.notEqual(home.transport.getAttribute('aria-busy'), 'true'); assert.ok(!home.desk.hasAttribute('data-loading'));
    assert.match(home.said().join(), /Playing sound A.*You can now switch/); assert.ok(home.sides.every(side => !side.disabled && side.getAttribute('aria-pressed') === 'false'), 'Playing is not choosing.');
  },
  async 'A fast double press starts the sample, and a later press stops it'() {
    const slow = visit(); slow.press(slow.transport); await slow.pass(120); slow.press(slow.transport); await slow.pass(200); await slow.answer(); assert.equal(slow.heard()?.file, 'a', 'The second press must not cancel the first.');
    await slow.pass(900); slow.press(slow.transport); assert.equal(label(slow), 'Play sample'); await slow.pass(60); assert.equal(slow.heard(), null);
    const loading = visit(); loading.press(loading.transport); await loading.pass(900); loading.press(loading.transport); await loading.answer(); assert.equal(loading.heard(), null, 'A press during a long wait cancels it.'); assert.equal(label(loading), 'Play sample');
  },
  async 'A press before the script was ready is not lost'() {
    const home = visit({ early: true }); await home.pass(30); await home.answer(); assert.equal(home.heard()?.file, 'a'); assert.ok(!('earlyPlay' in home.html.dataset), 'It counts once.');
    const refused = visit({ early: true, soundAllowed: false }); await refused.pass(30); await refused.answer(); await refused.pass(1500); assert.equal(refused.heard(), null); assert.equal(label(refused), 'Play sample'); assert.match(refused.status.textContent, /Press Play/, 'A browser that refuses the sound gets a new start.');
    assert.equal(visit().asked.length, 0, 'Without a press nothing is downloaded.');
  },
  async 'A sound chosen while the files load is the one that plays'() {
    const home = visit(); home.press(home.transport); await home.pass(50); home.press(home.sides[1]); await home.answer(); const { file } = home.heard(), text = home.said().join(' ');
    if (home.sides[1].getAttribute('aria-pressed') === 'true') { assert.equal(file, 'b'); assert.doesNotMatch(text, /You can now switch/, 'Nobody is asked for a choice already made.'); } else assert.equal(file, 'a', 'A press that could not count changes nothing.');
  },
  async 'Changing the sound keeps the place in the music'() {
    const home = await playing(); await home.pass(3000); const before = home.heard(); home.press(home.sides[1]); assert.deepEqual(home.heard(), { file: 'b', at: before.at }); assert.match(home.said().join(), /less bass, more treble/); assert.deepEqual(home.sides.map(side => side.getAttribute('aria-pressed')), ['false', 'true']);
    home.press(home.sides[0]); assert.deepEqual(home.heard(), before); assert.match(home.said().join(), /more bass, less treble/); assert.equal(home.contexts[0].sources.length, 2, 'Both sounds run side by side, so nothing starts again.');
  },
  async 'A failed download can be tried again'() {
    for (const failure of [false, 'lost']) {
      const home = visit(); home.press(home.transport); await home.pass(50); await home.answer(failure); assert.equal(home.heard(), null); assert.equal(label(home), 'Play sample'); assert.match(home.status.textContent, /try again/); assert.ok(!home.status.classList.contains('sr-only'), 'The reason is shown.');
      await home.pass(700); home.press(home.transport); assert.equal(home.asked.length, 2); await home.answer(); assert.equal(home.heard()?.file, 'a'); assert.ok(home.status.classList.contains('sr-only'));
    }
  },
  async 'A download that hangs ends by itself, and one that is slow does not'() {
    const home = visit(); home.press(home.transport); await home.pass(19000); assert.match(label(home), /Cancel|Loading/i); const [first] = home.asked; await home.pass(2000);
    assert.equal(label(home), 'Play sample'); assert.match(home.status.textContent, /try again/); assert.ok(first.signal.aborted, 'The connection is given up.');
    home.asked.splice(0); home.press(home.transport); await home.pass(50); assert.equal(home.asked.length, 2, 'Play asks again.'); await home.answer(); assert.equal(home.heard()?.file, 'a');
    const half = visit(); half.press(half.transport); await half.pass(50); half.asked.forEach(request => request.part()); await half.pass(21000); assert.match(half.status.textContent, /try again/, 'A file that stops halfway ends too.');
    const slow = visit(); slow.press(slow.transport); for (let i = 0; i < 6; i++) { await slow.pass(15000); slow.asked.forEach(request => request.part()); } await slow.answer(); assert.equal(slow.heard()?.file, 'a', 'Ninety seconds with data coming in are fine.');
    await slow.pass(60000); assert.ok(slow.heard(), 'The clock has stopped with the download.');
  },
  async 'Cancel ends the download, and the next press starts a new one'() {
    const home = visit(); home.press(home.transport); await home.pass(5000); const old = home.asked.splice(0); home.press(home.transport); await home.pass(50); assert.ok(old.every(({ signal }) => signal.aborted)); assert.equal(label(home), 'Play sample'); assert.doesNotMatch(home.status.textContent, /couldn/, 'Cancelling is no failure.');
    await home.pass(700); home.press(home.transport); await home.pass(50); assert.equal(home.asked.length, 2, 'It does not wait for the old one.'); await home.pass(16000); assert.ok(home.asked.every(({ signal }) => !signal.aborted), 'The old clock does not end the new download.'); await home.answer(); assert.equal(home.heard()?.file, 'a');
  },
  async 'The slider moves the music without telling the story again'() {
    const home = await playing(); await home.pass(2000); home.seek.value = '10'; home.seek.fire('input'); await home.pass(40); assert.ok(Math.abs(home.heard().at - 10) < .1); home.said();
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowLeft']) { home.key(key); await home.pass(40); } assert.ok(Math.abs(home.heard().at - 11.1) < .15); assert.ok(!home.said().some(text => /Loading/.test(text)), 'A step on the slider is not a new download.');
    assert.match(home.seek.getAttribute('aria-valuetext'), /^11 of 20 seconds$/);
    home.press(home.transport); await home.pass(100); home.key('ArrowRight'); await home.pass(100); assert.equal(home.heard(), null, 'A paused sample stays paused.');
  },
  async 'A part can be repeated by keyboard and by dragging, and both say so'() {
    const home = await playing(); home.seek.value = '4'; home.seek.fire('input'); await home.pass(30); home.key('['); home.said(); home.seek.value = '8'; home.seek.fire('input'); await home.pass(30); home.key(']');
    assert.match(home.said().join(), /Looping 4(\.\d)? to 8(\.\d)? seconds/); assert.equal(home.loopMark.hidden, false); await home.pass(9000); const { at } = home.heard(); assert.ok(at >= 3.9 && at <= 8.2, `Heard at ${at} s, outside the loop.`);
    home.key('Escape'); assert.match(home.said().join(), /Loop off/); assert.equal(home.loopMark.hidden, true); await home.pass(5000); assert.ok(home.heard().at > 8.2, 'Without the loop the music goes on.');
    home.rail.fire('pointerdown', { clientX: 20 }); home.rail.fire('pointermove', { clientX: 100 }); home.rail.fire('pointerup', { clientX: 100 }); await home.pass(30); assert.match(home.said().join(), /Looping 2 to 10 seconds/); await home.pass(20000); assert.ok(home.heard().at >= 1.9 && home.heard().at <= 10.1);
    home.rail.fire('pointerdown', { clientX: 150 }); home.rail.fire('pointerup', { clientX: 150 }); await home.pass(30); assert.equal(home.loopMark.hidden, true, 'A click ends the loop.'); assert.ok(Math.abs(home.heard().at - 15) < .1);
  },
  async 'The bar runs with the music without a new style in every frame'() {
    const home = await playing(), at = () => [...home.moves].map(move => move.currentTime % move.duration / 1000), near = (start = 0) => { assert.equal(home.moves.size, 2, 'The line and its dot move.'); for (const place of at()) assert.ok(Math.abs(start + place - home.heard().at) < .12, `The bar is at ${start + place} s, the music at ${home.heard().at} s.`); };
    near(); const before = home.barWrites(); await home.pass(4000); near(); assert.equal(home.barWrites(), before, 'Nothing is written while the music just plays.');
    home.key('ArrowRight'); near(); home.seek.value = '4'; home.seek.fire('input'); home.key('['); home.seek.value = '8'; home.seek.fire('input'); home.key(']'); await home.pass(9000); near(4); assert.ok([...home.moves].every(({ duration }) => duration === 4000), 'The bar repeats the same part.');
    home.contexts[0].suspend(); await home.pass(3000); home.contexts[0].resume(); await home.pass(30); near(4);
    home.press(home.transport); assert.equal(home.moves.size, 0, 'A paused bar stands still.');
  },
  async 'The sample starts over at its end'() {
    const home = await playing(); await home.pass(SECONDS * 1000 - 500); assert.ok(home.heard().at > SECONDS - 1); await home.pass(2000); const { file, at } = home.heard(); assert.equal(file, 'a'); assert.ok(at < 2.5, `Heard at ${at} s.`); assert.ok(Number(home.seek.value) < 2.5, 'The slider starts over too.');
  },
  async 'After Pause the artwork comes to rest, also on a fast screen'() {
    for (const hertz of [30, 60, 144, 240]) {
      const home = visit({ frame: 1000 / hertz }); home.press(home.transport); await home.pass(40); await home.answer(); await home.pass(1500); assert.ok(home.levels.left > .9, `${hertz} Hz: the side that plays is lit.`);
      home.press(home.transport); await home.pass(2500); const { left, right, kick } = home.levels; assert.ok(Math.max(left, right, kick) <= .004, `${hertz} Hz: still lit after Pause (${left.toFixed(4)}).`); assert.ok(left <= .002, `${hertz} Hz: ${left}`);
    }
  },
  async 'Arrows with Alt, Ctrl or Command belong to the browser'() {
    const home = await playing(); await home.pass(3000); home.press(home.transport); await home.pass(100); const before = home.seek.value;
    for (const more of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) { let kept = false; home.key('ArrowLeft', { ...more, preventDefault() { kept = true; } }); await home.pass(30); assert.equal(kept, false); assert.equal(home.seek.value, before); }
    home.key('ArrowLeft'); assert.ok(Math.abs(home.seek.value - before + 1) < .01, 'The plain arrow still moves one second.');
  },
  async 'The message of a failed download stays when the tab is hidden and shown again'() {
    const home = visit(); home.press(home.transport); await home.pass(40); await home.answer(false); const words = home.status.textContent; assert.match(words, /play/); home.said();
    for (const hidden of [true, false]) { home.document.hidden = hidden; home.document.fire('visibilitychange'); await home.pass(60); } assert.equal(home.status.textContent, words); assert.deepEqual(home.said(), []); assert.equal(home.status.classList.contains('sr-only'), false);
    home.press(home.transport); await home.pass(40); await home.answer(); await home.pass(60); assert.equal(home.heard()?.file, 'a', 'Play tries again.');
  },
  async 'A hidden tab and a closed page are silent'() {
    const home = await playing(); home.document.hidden = true; home.document.fire('visibilitychange'); await home.pass(60); assert.equal(home.heard(), null); assert.equal(label(home), 'Play sample');
    const left = await playing(); left.leave(); await left.pass(60); assert.equal(left.heard(), null); assert.equal(left.contexts[0].state, 'closed', 'The sound engine is given back.'); left.press(left.transport); await left.pass(60); assert.equal(left.contexts.length, 1); assert.equal(left.heard(), null);
    const loading = visit(); loading.press(loading.transport); await loading.pass(50); loading.leave(); await loading.answer(); await loading.pass(100); assert.equal(loading.heard(), null, 'Nothing starts after the page was left.');
  },
};
const failed = []; for (const [name, check] of Object.entries(checks)) try { await check(); } catch (error) { failed.push(`${name}\n  ${error.message}`); }
assert.equal(failed.length, 0, failed.join('\n'));
console.log(`PASS homepage sample: ${Object.keys(checks).length} visits, from the first press to leaving the page`);
