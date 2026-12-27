// The short fade around a pause in Personal, Blind and Open, with made-up clocks for the page and the sound: the song stops only
// when the fade is over on the clock of the sound, no fade begins in the past, and the sound comes back when the song arrives.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const { outputText } = ts.transpileModule(readFileSync('site/lib/pause-fade.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
/** `behind` is how many milliseconds the sound lags behind the page, `arrives` how long a started song stays silent. */
function player({ behind = 0, arrives = 0, hidden = false } = {}) {
  let now = 0, id = 0, playedAt = -Infinity; const timers = new Map(), events = [], listeners = {}, exports = {};
  const context = {
    state: 'running', baseLatency: .01, get currentTime() { return Math.max(0, now - behind) / 1000; },
    createAnalyser: () => ({ connect() {}, getFloatTimeDomainData(data) { data.fill(!audio.paused && now >= playedAt + arrives ? .5 : 1e-7); } }),
    createGain: () => ({ gain: { setValueAtTime: (value, at) => events.push([value, at, context.currentTime]), linearRampToValueAtTime: (value, at) => events.push([value, at, context.currentTime]) } }),
  };
  const audio = { paused: false, pause() { this.paused = true; }, play() { this.paused = false; playedAt = now; listeners.play?.(); }, addEventListener: (name, run) => { listeners[name] = run; }, removeEventListener: name => { delete listeners[name]; } };
  vm.runInNewContext(outputText, { exports, document: { hidden }, performance: { now: () => now }, Float32Array, Math, Promise, setTimeout: (run, ms) => { timers.set(++id, [now + ms, run]); return id; }, clearTimeout: key => timers.delete(key) });
  const pass = ms => { for (const end = now + ms; now < end;) { now++; for (const [key, [at, run]] of [...timers]) if (at <= now && timers.delete(key)) run(); } };
  pass(1000); return { audio, context, events, fade: exports.attachPauseFade(audio, context), pass, now: () => now };
}
/** Every step starts in the future, where the one before it ended, and at its value. */
const follows = events => events.forEach(([value, at, asked], i) => { assert.ok(at > asked, 'No step is in the past'); if (i) { assert.ok(at >= events[i - 1][1], 'The steps are in order'); if (i % 2 === 0) assert.equal(value, events[i - 1][0], 'A fade starts where the last one ended'); } });

for (const behind of [0, 60]) {
  const { audio, context, events, fade, pass } = player({ behind }); let done = false; void fade.pause().then(() => { done = true; });
  while (!audio.paused) { assert.ok(fade.active); pass(1); }
  assert.ok(context.currentTime >= events.at(-1)[1], 'The song stops after its fade'); await null; await null; assert.ok(done && !fade.active); assert.equal(events.at(-1)[0], 0); follows(events);
}
{ // A sound clock that stands still
  const { audio, context, fade, pass } = player(); Object.defineProperty(context, 'currentTime', { value: 1 }); void fade.pause(); pass(300); assert.ok(audio.paused, 'The song stops even so');
}
{ // The song arrives late
  const { audio, events, fade, pass } = player({ arrives: 80 }); void fade.pause(); pass(100); audio.play(); pass(70); assert.equal(events.length, 2, 'Nothing rises before the song arrives'); pass(20); assert.equal(events.at(-1)[0], 1); follows(events);
}
{ // A song that begins with silence
  const { audio, events, fade, pass } = player({ arrives: 5000 }); void fade.pause(); pass(100); audio.play(); pass(260); assert.equal(events.at(-1)[0], 1, 'The sound comes back in any case');
}
{ // Quick presses
  const { audio, events, fade, pass } = player({ arrives: 5 }); for (const wait of [40, 1, 7, 12, 25, 3]) { void fade.pause(); pass(wait); fade.end(); assert.ok(audio.paused); audio.play(); pass(wait); }
  pass(300); assert.equal(events.at(-1)[0], 1); assert.ok(!audio.paused); follows(events);
}
{ // Without a page to see or a running sound the song stops at once
  for (const { audio, events, fade } of [player({ hidden: true }), (() => { const made = player(); made.context.state = 'suspended'; return made; })()]) { void fade.pause(); assert.ok(audio.paused); assert.equal(events.length, 0); }
}
console.log('PASS pause fade: waits for the clock of the sound, never begins in the past, rises with the song, and never leaves it silent.');
