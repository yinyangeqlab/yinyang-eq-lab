// What reaches each ear when an EQ plays: every player runs on stand-in audio nodes that keep their connections, and the
// level at each ear is worked out through them. The filter formulas are written out here again, so a mistake in the site's
// own formulas or connections shows as a wrong level.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

const RATE = 48000, HZ = [30, 72, 105, 320, 900, 1650, 3000, 6400, 10200, 15000];
/** The left and right input play at different levels, so a swapped input shows too. */
const INPUT_DB = [0, -7];
const add = ([a, b], [c, d]) => [a + c, b + d], times = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
const over = ([a, b], [c, d]) => { const size = c * c + d * d; return [(a * c + b * d) / size, (b * c - a * d) / size]; };
const db = value => 20 * Math.log10(Math.hypot(...value)), turn = (hz, samples) => { const w = -2 * Math.PI * hz * samples / RATE; return [Math.cos(w), Math.sin(w)]; };
const sum = (terms, hz) => terms.reduce((total, value, n) => add(total, times([value, 0], turn(hz, n))), [0, 0]);
const rational = (b, a, hz) => over(sum(b, hz), sum(a, hz));
/** The Audio EQ Cookbook filters. `alpha` of a native shelf has no Q: its slope is fixed at 1. */
function cookbook(type, hz, gain, q, native = false) {
  const A = 10 ** (gain / 40), w = 2 * Math.PI * hz / RATE, cos = Math.cos(w), alpha = native && type !== 'PK' ? Math.sin(w) / 2 * Math.SQRT2 : Math.sin(w) / (2 * q);
  if (type === 'PK') return [[1 + alpha * A, -2 * cos, 1 - alpha * A], [1 + alpha / A, -2 * cos, 1 - alpha / A]];
  const s = type === 'LSC' ? 1 : -1, root = 2 * Math.sqrt(A) * alpha;
  return [[A * (A + 1 - s * (A - 1) * cos + root), s * 2 * A * (A - 1 - s * (A + 1) * cos), A * (A + 1 - s * (A - 1) * cos - root)],
    [A + 1 + s * (A - 1) * cos + root, s * -2 * (A - 1 + s * (A + 1) * cos), A + 1 + s * (A - 1) * cos - root]];
}
const filtersDb = (filters, hz) => filters.reduce((total, f) => total + db(rational(...cookbook(f.type, f.hz, f.gain, f.q, f.native), hz)), 0);

// Stand-in audio nodes. A level that is set or moved over time counts as reached.
class Param {
  constructor(value) { this.value = value; }
  setValueAtTime(value) { this.value = value; return this; }
  linearRampToValueAtTime(value) { this.value = value; return this; }
  exponentialRampToValueAtTime(value) { this.value = value; return this; }
  setTargetAtTime(value) { this.value = value; return this; }
  cancelScheduledValues() { return this; }
}
class Node {
  inputs = [];
  constructor(act, fields = {}) { this.act = act; Object.assign(this, fields); }
  connect(to, output = 0, input = 0) { to.inputs.push({ from: this, output, input }); return to; }
  disconnect(to) { for (const node of Node.all) if (!to || node === to) node.inputs = node.inputs.filter(link => link.from !== this); }
  /** The channels at one input. Mono plays in both channels when it meets a stereo sound. */
  at(input, hz) {
    let mixed = [];
    for (const link of this.inputs.filter(row => row.input === input)) {
      let next = link.from.out(link.output, hz);
      if (!next.length) continue;
      const size = Math.max(mixed.length, next.length), wide = channels => channels.length === 1 && size === 2 ? [channels[0], channels[0]] : channels;
      if (!mixed.length) { mixed = next; continue; }
      mixed = wide(mixed); next = wide(next); mixed = mixed.map((value, i) => add(value, next[i]));
    }
    return mixed;
  }
  out(output, hz) { return this.act(output, hz, this); }
}
Node.all = [];
const make = (act, fields) => { const node = new Node(act, fields); Node.all.push(node); return node; };
/** A node that asks for two channels gives a mono sound to both. */
const taken = (node, hz) => { const value = node.at(0, hz); return value.length === 1 && node.channelCount === 2 && node.channelCountMode === 'explicit' ? [value[0], value[0]] : value; };
const each = level => (_, hz, node) => taken(node, hz).map(value => times(value, level(node, hz)));
class Buffer {
  constructor(channels, length, sampleRate) { this.numberOfChannels = channels; this.length = length; this.sampleRate = sampleRate; this.duration = length / sampleRate; this.data = Array.from({ length: channels }, () => new Float32Array(length)); }
  getChannelData(channel) { return this.data[channel]; }
  copyToChannel(data, channel, at = 0) { this.data[channel].set(data, at); }
}
class AudioContext {
  sampleRate = RATE; currentTime = 1; state = 'running'; destination = make(() => []); sources = [];
  createBuffer(...size) { return new Buffer(...size); }
  createGain() { return make(each(node => [node.gain.value, 0]), { gain: new Param(1) }); }
  createIIRFilter(b, a) { return make(each((_, hz) => rational([...b], [...a], hz))); }
  createBiquadFilter() {
    return make(each((node, hz) => rational(...cookbook({ peaking: 'PK', lowshelf: 'LSC', highshelf: 'HSC' }[node.type], node.frequency.value, node.gain.value, node.Q.value, true), hz)),
      { type: 'lowpass', frequency: new Param(350), gain: new Param(0), Q: new Param(1) });
  }
  createConvolver() { return make(each((node, hz) => { assert.equal(node.normalize, false, 'A match plays at its own level'); return sum([...node.buffer.getChannelData(0)], hz); }), { normalize: true, buffer: null }); }
  createDelay() { return make(each((node, hz) => turn(hz, node.delayTime.value * RATE)), { delayTime: new Param(0) }); }
  createAnalyser() { return make(each(() => [1, 0]), { getFloatTimeDomainData() {} }); }
  createPeriodicWave() { return {}; }
  createMediaElementSource(media) { return make(() => media.playing ? Array.from({ length: media.channels }, (_, i) => [10 ** (INPUT_DB[i] / 20), 0]) : []); }
  /** A tone is mono, and here it plays every frequency at once. */
  createOscillator() { const tone = make((_, __, node) => node.playing ? [[1, 0]] : [], { playing: false, frequency: new Param(440), setPeriodicWave() {}, start() { tone.playing = true; }, stop(at) { tone.ends = at; } }); this.tone = tone; return tone; }
  createChannelSplitter() { return make((output, hz, node) => { const value = node.at(0, hz)[output]; return value ? [value] : []; }); }
  createChannelMerger() { return make((_, hz, node) => [0, 1].map(input => node.at(input, hz)[0] ?? [0, 0])); }
  createBufferSource() {
    const source = make((_, __, node) => node.playing && node.buffer ? Array.from({ length: node.buffer.numberOfChannels }, (_, i) => [10 ** (((node.buffer.db ?? 0) + INPUT_DB[i]) / 20), 0]) : [],
      { buffer: null, playing: false, start() { source.playing = true; }, stop() { source.playing = false; source.onended?.(); } });
    this.sources.push(source); return source;
  }
  async resume() {} async close() { this.state = 'closed'; }
  addEventListener() {} removeEventListener() {}
}
// The listener's headphone sides: a stored setting and the event that says it changed.
const stored = new Map(), localStorage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) }, window = new EventTarget();
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const mod = { exports: {} }; cache.set(file, mod.exports);
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8').replaceAll('import.meta.url', '"file:///site/"'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } });
  vm.runInNewContext(outputText, { module: mod, exports: mod.exports, AudioContext, Float32Array, Float64Array, Uint8Array, Map, WeakMap, Error, Math, Number, localStorage, window, Event, setTimeout: run => run(), clearTimeout() {}, console,
    require(name) { const at = name.startsWith('@/') ? path.join('site', name.slice(2)) : path.join(path.dirname(file), name); return at.endsWith('.json') ? { default: JSON.parse(fs.readFileSync(at, 'utf8')) } : load(at + '.ts'); } });
  return mod.exports;
}
/** Each ear must get its own side, at the expected level, within `within` dB. `mono` is a song with one channel. */
function heard(label, end, expected, { within = .001, mono = false, input = INPUT_DB } = {}) {
  for (const hz of HZ) {
    const ears = end.at(0, hz); assert.equal(ears.length, 2, `${label}: both ears play`);
    ears.forEach((value, ear) => { const want = input[mono ? 0 : ear] + expected(ear, hz), got = db(value); assert.ok(Math.abs(got - want) <= within, `${label}: ${['left', 'right'][ear]} at ${hz} Hz plays ${got.toFixed(3)} dB, expected ${want.toFixed(3)}`); });
  }
}

const { replaceEqStage } = load('site/lib/eq-playback.ts'), { connectPreset, BlindEqPlayer } = load('site/lib/blind-eq-audio.ts'), { GuidedTuner } = load('site/lib/guided-tuning-audio.ts'), { channelBalance } = load('site/lib/channel-balance.ts');
const eq = [{ type: 'LSC', hz: 105, gain: 5, q: .5 }, { type: 'PK', hz: 3000, gain: -4, q: 1.4 }, { type: 'HSC', hz: 9000, gain: 3, q: .9 }];
const presets = [{ channels: [{ preampDb: -5, filters: eq }, { preampDb: -3, filters: [{ type: 'PK', hz: 900, gain: -6, q: .8 }] }] }, { channels: [{ preampDb: -2, filters: [{ type: 'HSC', hz: 6000, gain: -5, q: .6 }] }, { preampDb: -8, filters: [{ type: 'LSC', hz: 200, gain: 7, q: .7 }] }] }];
const presetDb = (preset, ear, hz) => preset.channels[ear].preampDb + filtersDb(preset.channels[ear].filters, hz);
// Measured sides 6 dB apart meet in the middle: left up 3 dB, right down 3 dB. An uploaded match has its own filters for each ear.
const flat = level => [[20, level], [20000, level]], measured = { leftPoints: flat(70), rightPoints: flat(76) }, measuredDb = [3, -3];
const own = [{ preampDb: 1, filters: [{ type: 'PK', hz: 1650, gain: 4, q: .7 }] }, { preampDb: -2, filters: [{ type: 'PK', hz: 900, gain: -3, q: .7 }] }], uploaded = { channelMatchMode: 'custom', channelMatchPreset: { channels: own } };
const matches = [['a measured match', measured, ear => measuredDb[ear], 3], ['an uploaded match', uploaded, (ear, hz) => own[ear].preampDb + filtersDb(own[ear].filters, hz), 5]];
/** The match is a finite impulse, so its lowest frequencies are a little off. */
const MATCHED = { within: .06 };
const play = (context, channels = 2) => { const source = context.createBufferSource(); source.buffer = context.createBuffer(channels, 4800, RATE); source.start(); return source; };

// Quick, Advanced, the Library and the music panel.
{
  const context = new AudioContext(), source = play(context), stage = replaceEqStage(context, source, context.destination, eq);
  heard('EQ', context.destination, (_, hz) => filtersDb(eq, hz));
  let last = stage;
  for (const [name, match, matchDb, boost] of matches) {
    last = replaceEqStage(context, source, context.destination, eq, last, match);
    assert.ok(Math.abs(last.boostDb - boost) < .01, `${name} asks for ${boost} dB of room, not ${last.boostDb}`);
    heard(`EQ with ${name}`, context.destination, (ear, hz) => filtersDb(eq, hz) + matchDb(ear, hz) - boost, MATCHED);
  }
  replaceEqStage(context, source, context.destination, [], last);
  heard('No EQ, after another one', context.destination, () => 0);
}
// A/B EQs and the comparisons of generated EQs.
for (const mono of [false, true]) {
  const name = mono ? 'A mono song' : 'A stereo song';
  for (const [label, match, matchDb, boost] of [['no match', undefined, () => 0, 0], ...matches]) {
    const context = new AudioContext();
    connectPreset(context, play(context, mono ? 1 : 2), mono ? 1 : 2, presets[0], channelBalance(match, RATE)).connect(context.destination);
    heard(`${name} through a preset with ${label}`, context.destination, (ear, hz) => presetDb(presets[0], ear, hz) + matchDb(ear, hz) - boost, { ...MATCHED, mono });
  }
  const context = new AudioContext(), player = new BlindEqPlayer(context), gains = [.5, .8], song = context.createBuffer(mono ? 1 : 2, RATE * 8, RATE); player.setVolume(1);
  const side = index => heard(`${name}, ${'AB'[index]}`, context.destination, (ear, hz) => presetDb(presets[index], ear, hz) + 20 * Math.log10(gains[index]), { mono });
  for (const first of [0, 1]) { player.playTrack(song, presets, gains, first); side(first); player.switch(1 - first); side(1 - first); player.switch(first); side(first); }
  player.setVolume(.5); heard(`${name} at half volume`, context.destination, (ear, hz) => presetDb(presets[1], ear, hz) + 20 * Math.log10(gains[1] * .5), { mono });
}
// Two passages prepared ahead play as they are, the chosen one first.
{
  const context = new AudioContext(), player = new BlindEqPlayer(context), buffers = [-4, -9].map(level => Object.assign(context.createBuffer(2, RATE * 5, RATE), { db: level })); player.setVolume(1);
  const side = index => heard(`Passage ${'AB'[index]}`, context.destination, () => [-4, -9][index]);
  for (const first of [0, 1]) { player.play({ buffers, seconds: 5 }, first); side(first); player.switch(1 - first); side(1 - first); }
}
// Guided: the starting EQ and the four bands, or the starting EQ alone. Its shelves are the browser's own, which have no Q.
{
  const tuner = new GuidedTuner(1, RATE), context = tuner.context, bands = [{ hz: 72, gain: 4 }, { hz: 1650, gain: -2.5 }, { hz: 10200, gain: 3 }, { hz: 300, gain: -1.2 }];
  const { REGIONS } = load('site/lib/guided-tuning.ts'), song = context.createBuffer(2, RATE * 6, RATE);
  for (let i = 0; i < song.length; i++) { const value = .2 * Math.sin(2 * Math.PI * 220 * i / RATE) + .1 * Math.sin(2 * Math.PI * 3100 * i / RATE); song.data[0][i] = value; song.data[1][i] = value * .45; }
  tuner.load(song); tuner.setBase(eq, -6);
  const bandDb = hz => filtersDb(REGIONS.map((region, i) => ({ type: region.type, q: region.q, hz: bands[i].hz, gain: bands[i].gain, native: true })), hz);
  for (const [sound, move] of [['tuned', bandDb], ['start', () => 0], ['tuned', bandDb]]) {
    tuner.setBands(bands, sound); if (!tuner.playing) assert.ok(await tuner.play());
    // A missing Q moves the first frequency by only 0.03 dB.
    heard(`Guided, ${sound}`, context.destination, (_, hz) => tuner.preampDb + tuner.matchDb + filtersDb(eq, hz) + move(hz), { within: .02 });
  }
  tuner.pause(); assert.equal(context.destination.at(0, 1000).length, 0, 'Guided: pause leaves nothing connected');
}
// The Peak & Dip Finder: a saved EQ with its left and right correction, on a stereo song, a mono song and a test tone.
// Without the EQ the sound has the same room and the same delay, so only the EQ and the correction differ.
{
  const { EarTuningAudio, EAR_TONE_AMPLITUDE, EAR_SWEEP_SECONDS } = load('site/lib/ear-tuning-audio.ts'), VOLUME = .5, PREAMP = -6, { peakLimitDb } = load('site/lib/song-peaks.ts');
  const measuredSong = { peak: .9, below: [.3, .4, .5, .6, .7, .75, .8, .85, .88], range: [.3, .25, .25, .2, .2, .2, .15, .15, .1, .05], heard: Array(58).fill(1) };
  for (const [signal, channels] of [['music', 2], ['music', 1], ['sine', 1]]) {
    const media = Object.assign(new EventTarget(), { channels, playing: false, async play() { media.playing = true; }, pause() { media.playing = false; } });
    const player = new EarTuningAudio(media, () => {}), out = player.context.destination, rows = [], level = 20 * Math.log10(.65 * VOLUME * (signal === 'music' ? 1 : EAR_TONE_AMPLITUDE)) + PREAMP;
    // One channel at the output plays in both ears.
    const end = { at(input, hz) { const ears = out.at(input, hz); return ears.length === 1 ? [ears[0], ears[0]] : ears; } };
    const change = [{ type: 'PK', hz: 2000, gain: -4, q: 2 }], bare = [], set = (match, side) => player.configure({ base: side === 'raw' ? bare : eq, preamp: PREAMP, adjustments: change, bypass: side !== 'adjusted', focus: false, match, matchOn: side !== 'raw' });
    for (const [name, match, matchDb, boost, first = 'adjusted'] of [['no correction', undefined, () => 0, 0], ...matches, ['no correction again', undefined, () => 0, 0], [...matches[0], 'raw']]) {
      player.stop(); media.playing = false; set(match, first); assert.ok(await player.play(signal, () => VOLUME));
      for (const side of [first, 'reference', 'raw', 'adjusted']) {
        set(match, side); const label = `Finder, ${signal} with ${channels} channel${channels > 1 ? 's' : ''}, ${name}, ${side}`;
        // The Finder's own changes run through the browser's filters.
        heard(label, end, (ear, hz) => level - boost + (side === 'raw' ? 0 : filtersDb(eq, hz) + matchDb(ear, hz)) + (side === 'adjusted' ? filtersDb([{ ...change[0], native: true }], hz) : 0), { ...MATCHED, mono: channels === 1, input: channels === 1 ? [0, 0] : INPUT_DB });
        if (side === 'raw' && boost) rows.push([name, end.at(0, 900)[0]]);
      }
      // With the song measured, the ear with the higher peak decides how loud both can play.
      if (signal === 'music') {
        player.setSong(measuredSong);
        for (const side of ['reference', 'raw']) {
          set(match, side); const gain = ear => hz => (side === 'raw' ? 0 : filtersDb(eq, hz) + (hz < 20 || hz > 20000 ? 0 : matchDb(ear, hz))) - boost;
          const loudest = Math.max(PREAMP, -1.5 - Math.max(...[0, 1].map(ear => peakLimitDb(measuredSong, gain(ear)))));
          heard(`Finder, a measured song with ${channels} channel${channels > 1 ? 's' : ''}, ${name}, ${side}`, end, (ear, hz) => 20 * Math.log10(VOLUME) + loudest + gain(ear)(hz), { ...MATCHED, mono: channels === 1, input: channels === 1 ? [0, 0] : INPUT_DB });
        }
        player.setSong(undefined);
      }
      player.stop(); assert.deepEqual([player.mediaIn.gain.value, player.toneLevel.gain.value], match ? [0, 0] : [player.mediaIn.gain.value, player.toneLevel.gain.value], `${name}: Stop also fades what is under way`);
      set(match, 'adjusted'); assert.ok(await player.play(signal, () => VOLUME)); assert.equal((signal === 'music' ? player.mediaIn : player.toneLevel).gain.value, 1, `${name}: and the next sound comes back`);
      if (signal === 'sine') {
        const delay = match ? 4096 / RATE : 0; player.stop(); await player.play('sine', () => VOLUME, { from: 100, to: 6400 });
        assert.ok(Math.abs(player.context.tone.ends - (1 + EAR_SWEEP_SECONDS + delay)) < 1e-9, `${name}: the sweep is heard to its end`);
        player.context.currentTime += 6 + delay; const heardAt = player.heardSweepPosition; player.context.currentTime = 1;
        assert.ok(Math.abs(heardAt - 800) < 1e-6, `${name}: the playhead shows the tone that is heard, not ${heardAt} Hz`);
      }
    }
    for (const [name, value] of rows) assert.ok(Math.abs(Math.atan2(value[1], value[0]) - Math.atan2(...turn(900, 4096).reverse())) < .01, `${name}: the sound without the EQ waits as long as the one with it`);
  }
}
// Headphones worn the other way around, or wired backwards: the music changes ears and the EQ of each earpiece stays on it.
{
  const { writeEarSetup } = load('site/lib/ear-setup.ts'), { earStage } = load('site/lib/ear-setup-audio.ts'), SIGNS = { original: [1, 1], left: [-1, 1], right: [1, -1], both: [-1, -1] };
  const settings = [false, true].flatMap(swap => Object.keys(SIGNS).map(polarity => ({ swap, polarity })));
  /** Which way each ear moves, where the sound itself has no turn of its own. */
  const signs = (label, end, polarity) => assert.deepEqual([...end.at(0, 1000)].map(value => Math.sign(value[0])), SIGNS[polarity], `${label}: polarity ${polarity}`);
  for (const channels of [2, 1]) {
    const mono = channels === 1, context = new AudioContext(), out = earStage(context, 'polarity', context.destination), swapped = context.createGain(), input = earStage(context, 'swap', swapped);
    play(context, channels).connect(input.input); replaceEqStage(context, swapped, out.input, []);
    // Every change is made while the sound plays, so each one also proves that the previous path is gone.
    for (const set of [...settings, ...settings.toReversed()]) {
      writeEarSetup(set); const label = `Stages, ${channels} channels, ${JSON.stringify(set)}`;
      if (mono && !set.swap && set.polarity === 'original') { assert.equal(context.destination.at(0, 1000).length, 1, `${label}: an unchanged sound passes as it is`); continue; }
      heard(label, context.destination, () => 0, { mono, input: set.swap && !mono ? INPUT_DB.toReversed() : INPUT_DB }); signs(label, context.destination, set.polarity);
    }
    out.dispose(); input.dispose(); writeEarSetup(settings[0]); assert.equal(context.destination.at(0, 1000).length, 0, 'A removed stage stays silent when the setting changes');
  }
  // A/B EQs: two EQs with a different left and right.
  {
    const context = new AudioContext(), player = new BlindEqPlayer(context), song = context.createBuffer(2, RATE * 8, RATE), gains = [.5, .8]; player.setVolume(1); player.playTrack(song, presets, gains, 0);
    for (const set of settings) for (const index of [0, 1]) {
      writeEarSetup(set); player.switch(index);
      heard(`${'AB'[index]}, ${JSON.stringify(set)}`, context.destination, (ear, hz) => presetDb(presets[index], ear, hz) + 20 * Math.log10(gains[index]), { input: set.swap ? INPUT_DB.toReversed() : INPUT_DB });
    }
    writeEarSetup(settings[0]); player.switch(0);
    const upright = HZ.map(hz => context.destination.at(0, hz)); writeEarSetup({ polarity: 'left' });
    HZ.forEach((hz, i) => { const [left, right] = context.destination.at(0, hz); assert.ok(Math.abs(left[0] + upright[i][0][0]) < 1e-9 && Math.abs(left[1] + upright[i][0][1]) < 1e-9, 'Only the left ear is inverted'); assert.deepEqual([...right], [...upright[i][1]]); });
  }
  // Guided uses one EQ for both ears.
  {
    writeEarSetup({ swap: true, polarity: 'right' });
    const tuner = new GuidedTuner(1, RATE), song = tuner.context.createBuffer(2, RATE * 6, RATE); song.data.forEach(row => row.fill(.1)); tuner.load(song); tuner.setBase(eq, -6); assert.ok(await tuner.play());
    const [left, right] = tuner.context.destination.at(0, 1000); assert.ok(Math.abs(db(left) - db(right) - (INPUT_DB[1] - INPUT_DB[0])) < .001, 'Guided: the sides are swapped');
    assert.ok(Math.abs(Math.atan2(left[1], left[0]) - Math.atan2(-right[1], -right[0])) < 1e-9, 'Guided: the right side is inverted'); tuner.pause();
  }
  writeEarSetup({ swap: false, polarity: 'original' });
}
console.log('PASS played sound: each ear gets its own EQ, match and level in Tuning, A/B EQs, prepared passages, Guided and the Peak & Dip Finder, also with the sides swapped or inverted');
