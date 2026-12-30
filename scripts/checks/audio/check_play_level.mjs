// How loud the players go: the peak limit against rendered audio, equal loudness for A and B, the shared rule every player uses,
// the measured recordings
// and where each volume starts. Synthetic signals and EQs only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { runInNewContext } from 'node:vm';
registerHooks({
  resolve(specifier, context, next) { return next(specifier.startsWith('@/') ? new URL(`../../../site/${specifier.slice(2)}${specifier.endsWith('.json') ? '' : '.ts'}`, import.meta.url).href : /^\.\.?\//.test(specifier) && !/\.[a-z]+$/.test(specifier) ? `${specifier}.ts` : specifier, context); },
  load(url, context, next) { return url.endsWith('.json') ? { format: 'json', source: readFileSync(new URL(url)), shortCircuit: true } : next(url, context); },
});
const text = path => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');
const { FINE_BANDS, HEARD_BANDS, PEAK_RANGES, PLAY_CEILING_DB, START_VOLUME, packSongPeaks, peakLimitDb, songLoudnessChange, songPeakMeter, unpackSongPeaks } = await import('../../../site/lib/song-peaks.ts');
const { MATCHED_SONG_LUFS, ceilingGuard, librarySongGainDb, loudestGainDb, loudestSharedGainDb, matchedTrimsDb } = await import('../../../site/lib/play-level.ts');
const { filterResponse } = await import('../../../site/lib/eq-response.ts');
const { midrangeEqTrim, peqCoefficients } = await import('../../../site/lib/autoeq.ts');
const near = (a, b, message, by = 1e-9) => assert.ok(Math.abs(a - b) <= by, `${message}: ${a} is not ${b}`);
const db = value => 20 * Math.log10(value), rate = 48000;

// True-peak protection on a fixed pair. Compare every possible window against
// the faster scan, including a high point at the beginning or end of a file.
{
  const { bufferTruePeak, truePeak, LISTEN_TARGET_DBTP, measuredListenGain } = await import('../../../site/lib/listen-headroom.ts');
  function referencePeak(samples) {
    let max = 0;
    for (let tick = -24; tick <= 4 * samples.length + 24; tick++) {
      let value = 0;
      for (let i = 0; i < samples.length; i++) {
        const x = Math.PI * (tick / 4 - i);
        if (Math.abs(x) < 6 * Math.PI) value += samples[i] * (x ? Math.sin(x) / x : 1) * Math.cos(x / 12) ** 2;
      }
      max = Math.max(max, Math.abs(value));
    }
    return max;
  }
  const between = Float32Array.from({ length: 96 }, (_, i) => Math.sin((i + .5) * Math.PI / 2));
  for (const samples of [between, Float32Array.of(1), Float32Array.of(-1, -1, .2), Float32Array.of(.05, .2, .05, 1, 1),
    Float32Array.from({ length: 205 }, (_, i) => Math.sin(i ** 2) * (i % 7 === 3 ? 1 : .15)), new Float32Array(60)]) {
    near(truePeak(samples), referencePeak(samples), 'pruned and complete 4x peak reads agree', 1e-10);
  }
  assert.ok(truePeak(between) > .99 && Math.max(...between) < .71, 'a peak between samples counts');
  const right = new Float32Array(132000);
  right.set(between, 65536 - 48);
  right.set([-.7, -.7, .1], 131071);
  const stereo = { numberOfChannels: 2, getChannelData: i => i === 1 ? right : new Float32Array(right.length) };
  near(await bufferTruePeak(stereo), truePeak(right), 'a right-ear peak between slices is counted without false edges');
  await assert.rejects(bufferTruePeak(stereo, AbortSignal.abort()), { name: 'AbortError' });
  for (const bad of [[], [NaN], [-Infinity]]) assert.throws(() => truePeak(Float32Array.from(bad)), /invalid/);
  const hot = measuredListenGain([.2, 2], -1, -2);
  assert.ok(hot.gainDb < -2, 'an actual over can override the old fallback floor');
  near(db(hot.outputPeak), LISTEN_TARGET_DBTP, 'hotter side sets the common gain');
  assert.deepEqual(hot, measuredListenGain([2, .2], -1, -2, true), 'side order and optional boost do not change a cut');
  near(measuredListenGain([.25, .5], -1, -3).changeDb, 0, 'no upward adjustment by default');
  const up = measuredListenGain([.25, .5], -1, -3, true);
  near(up.gainDb, LISTEN_TARGET_DBTP - db(.5), 'raise the matched pair together to the new target');
  near(measuredListenGain([.1, .15], -12, -20, true).changeDb, 6, 'cap extra level for one pair');
  near(measuredListenGain([.1, .15], -12, -51, true).changeDb, 1, 'keep the existing fallback plus 40 dB cap');
  for (const peaks of [[0, 0], [1e-6, 1e-6], [0, .4]]) near(measuredListenGain(peaks, -8, -10, true).changeDb, 0, 'no boost for a missing or silent side');
  for (const bad of [[-1, 0], [NaN, .5], [.3, Infinity]]) assert.throws(() => measuredListenGain(bad, 0, -6), /invalid/);
  const { measureListenPair } = await import('../../../site/lib/listen-headroom-render.ts');
  await assert.rejects(measureListenPair({ signal: AbortSignal.abort() }), { name: 'AbortError' });
}

// A song with what makes peaks hard to predict: a kick, a bass line, chords, hits with a sharp start, and hiss.
let seed = 7; const random = () => (seed = seed * 16807 % 2147483647) / 2147483647 * 2 - 1;
function song(seconds, loud) {
  const left = new Float32Array(seconds * rate), right = new Float32Array(left.length), tau = 2 * Math.PI;
  for (let i = 0; i < left.length; i++) {
    const t = i / rate, beat = t % .5, half = (t + .25) % .5;
    const low = Math.sin(tau * (52 * beat + 9 * (1 - Math.exp(-30 * beat)))) * Math.exp(-7 * beat), bass = Math.sin(tau * [55, 65.4, 82.4, 49][Math.floor(t) % 4] * t);
    const chord = [220, 277.2, 329.6, 1318.5, 2637].reduce((sum, hz, k) => sum + Math.sin(tau * hz * t + k) / (k + 2), 0), hit = random() * Math.exp(-45 * half);
    left[i] = .5 * low + .22 * bass + .16 * chord + .3 * hit + .01 * random(); right[i] = .5 * low + .22 * bass - .1 * chord + .2 * hit + .01 * random();
  }
  const top = Math.max(...[left, right].map(side => side.reduce((max, value) => Math.max(max, Math.abs(value)), 0)));
  for (const side of [left, right]) for (let i = 0; i < side.length; i++) side[i] *= loud / top;
  return [left, right];
}
function measure([left, right], at = rate, fine = 1) {
  const meter = songPeakMeter(at, fine), block = side => (_, i) => side[i];
  for (let start = -meter.before; start < left.length; start += meter.step) meter.add(...[left, right].map(side => Float32Array.from({ length: meter.size }, (_, i) => block(side)(0, start + i) ?? 0)));
  return meter.result();
}
/** The sound after filters, run sample by sample the way the browser runs them. */
function through(side, coefficients) {
  let samples = Float64Array.from(side);
  for (const { b, a } of coefficients) {
    const out = new Float64Array(samples.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < samples.length; i++) { const x = samples[i], y = (b[0] * x + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2) / a[0]; x2 = x1; x1 = x; y2 = y1; y1 = y; out[i] = y; }
    samples = out;
  }
  return samples;
}
const run = (side, filters) => through(side, filters.map(filter => peqCoefficients(filter, rate)));
/** The real peak after the filters. */
const rendered = (sides, filters) => db(Math.max(...sides.map(side => run(side, filters).reduce((max, value) => Math.max(max, Math.abs(value)), 0))));
/** The real loudness after the filters: the two filters of ITU-R BS.1770 at 48 kHz, an eighth-order low-pass where hearing ends,
 * then the power of both ears. */
const EAR = [...[.5098, .6013, .9, 2.5629].map(q => { const w = 2 * Math.PI * 16300 / rate, c = Math.cos(w), wide = Math.sin(w) / (2 * q); return { b: [(1 - c) / 2, 1 - c, (1 - c) / 2], a: [1 + wide, -2 * c, 1 - wide] }; }), { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [1, -1.69065929318241, .73248077421585] }, { b: [1, -2, 1], a: [1, -1.99004745483398, .99007225036621] }];
const loudness = (sides, filters) => 10 * Math.log10(sides.reduce((sum, side) => sum + through(run(side, filters), EAR).reduce((total, value) => total + value * value, 0), 0) / sides[0].length);
const pk = (hz, gain, q = 1) => ({ type: 'PK', hz, gain, q }), low = (hz, gain, q = .7) => ({ type: 'LSC', hz, gain, q }), high = (hz, gain, q = .7) => ({ type: 'HSC', hz, gain, q });
const eqs = {
  none: [], bass: [low(105, 8)], cutBass: [low(200, -9)], treble: [high(6000, 7)], dark: [high(2000, -10)], quiet: [pk(60, -12, .4), pk(3000, -14, .3)],
  headphone: [low(105, 6.5), pk(180, -2.8, .6), pk(1500, 2.1, 1.4), pk(3300, -5.2, 2), pk(5600, 6.4, 4), high(10000, -3)],
  narrow: [pk(5200, 11, 6), pk(8100, -12, 7), pk(3000, 6, 5)], subBass: [pk(25, 12, .8), pk(400, -4, .5)],
};
const boost = filters => { const at = filterResponse(filters, rate); return Math.max(0, ...Array.from({ length: 400 }, (_, i) => at(10 * 2 ** (i / 36.5)))); };
const songs = [song(8, .98), song(8, .3)], peaks = songs.map(sides => measure(sides));
{
  const { listenPeakStream } = await import('../../../site/lib/listen-headroom-stream.ts');
  const { truePeak } = await import('../../../site/lib/listen-headroom.ts');
  const { listenProfileKey, CATALOG_VERSION } = await import('../../../site/lib/listen-headroom-catalog.ts');
  const { precomputedListenPair } = await import('../../../site/lib/listen-headroom-render.ts');
  const left = new Float32Array(100000), right = new Float32Array(left.length);
  left.set([.7, .7, -.2], 32767);
  right.set([.6, -.8, -.7, .2], 65535);
  right[right.length - 1] = .86;
  const fits = [{ filters: [], preamp: -1 }, { filters: eqs.headphone, preamp: -10 }];
  // Both chains share one unnormalized stereo correction. A late impulse on
  // the right puts the highest peak outside the original recording.
  const { listenScan } = await import('../../../site/lib/listen-headroom-stream.ts');
  const taps = [[[2, .2], [4096, .8]], [[0, .4], [8191, 2]]];
  const impulses = taps.map(row => {
    const data = new Float32Array(8192);
    for (const [at, value] of row) data[at] = value;
    return data;
  });
  const scan = listenScan({ frames: left.length, rate, chains: fits.map(fit => fit.filters), impulses });
  const corrected = [left, right].map((input, ch) => {
    const data = new Float32Array(input.length + 8191 + rate);
    for (const [at, value] of taps[ch]) for (let i = 0; i < input.length; i++) data[i + at] += value * input[i];
    return data;
  });
  for (let offset = 0; offset < left.length; offset += 16387) {
    const peaks = scan(left.slice(offset, offset + 16387), right.slice(offset, offset + 16387));
    if (offset + 16387 < left.length) assert.equal(peaks, null, 'no partial result');
    else fits.forEach(({ filters }, i) => near(peaks[i],
      Math.max(...corrected.map(input => truePeak(Float32Array.from(run(input, filters))))), 'FIR then IIR, including the last ear and filter tail', 2e-6));
  }
  assert.throws(() => scan(left, right), /Invalid block/);
  const reports = [];
  const probe = listenScan({ frames: 20 * rate, rate, chains: [[], []] },
    (through, peaks) => reports.push([through, ...peaks]));
  const files = new Float32Array(20 * rate);
  files[rate] = .25;
  files[14 * rate] = 2;
  for (let start = 0; start < files.length; start += 32768) {
    const part = files.slice(start, start + 32768);
    const result = probe(new Float32Array(part.length), part);
    if (result) assert.deepEqual(result, [2, 2]);
    if (reports.length) assert.ok(reports.at(-1)[0] <= start + part.length - 12);
  }
  assert.ok(reports.length >= 2 && reports[0][0] >= 8 * rate && reports[0][0] < 9 * rate);
  assert.equal(reports[0][1], .25, 'no guess about a peak outside the verified window');
  assert.ok(reports[1][0] - reports[0][0] < rate, 'do not hold back seconds of verified opening audio');
  assert.equal(reports.find(([through]) => through > 14 * rate)[2], 2, 'a later transient tightens both sides');

  // The silent meter listens to all four channels. Test real worklet logic
  // with peaks split over render quanta and a new graph after a source change.
  let Meter;
  const messages = [];
  const clock = {
    currentFrame: 0, sampleRate: rate,
    AudioWorkletProcessor: class { port = { postMessage(data) { messages.push(structuredClone(data)); } }; },
    registerProcessor(name, type) { assert.equal(name, 'listen-peak-meter'); Meter = type; },
  };
  runInNewContext(text('public/listen-peak-worklet.js'), clock);
  const meter = new Meter(), silence = new Float32Array(128);
  meter.port.onmessage({ data: 3 });
  for (let i = 0; i < left.length; i += 128) {
    meter.process([[left.slice(i, i + 128), silence], [silence, right.slice(i, i + 128)]]);
  }
  meter.process([[silence, silence], [silence, silence]]);
  assert.equal(messages.at(-1).epoch, 3);
  near(messages.at(-1).peaks[0], truePeak(left), 'live A left peak');
  near(messages.at(-1).peaks[1], truePeak(right), 'live B right peak');
  meter.port.onmessage({ data: 4 });
  meter.process([[silence, Float32Array.of(.1)], [silence, silence]]);
  assert.equal(messages.at(-1).epoch, 4);
  assert.ok(messages.at(-1).peaks[0] < .2 && messages.at(-1).peaks[1] === 0);
  const send = fields => meter.port.onmessage({ data: { epoch: 4, ...fields } });
  const quantum = (b = [silence, silence]) => {
    meter.process([[silence, silence], b]);
    clock.currentFrame += 128;
  };
  const tail = Math.ceil((8192 + rate) / 128);
  send({ begin: 1 });
  quantum(); quantum(); quantum();
  send({ end: 1 });
  const last = silence.slice(); last[0] = .75;
  quantum([silence, last]);
  for (let i = 1; i < tail - 1; i++) quantum();
  assert.ok(!messages.some(m => m.completed), 'the final decay has to be measured too');
  quantum();
  assert.equal(messages.at(-1).completed, 1);
  assert.equal(messages.at(-1).frames, 384, 'decay cannot substitute for missing music');
  assert.equal(messages.at(-1).peaks[1], .75);
  for (const id of [2, 3, 4, 5]) {
    send({ begin: id }); quantum();
    if (id === 2) clock.currentFrame += 128;
    if (id === 3) quantum([]);
    if (id === 5) quantum([silence, silence.slice().fill(NaN)]);
    quantum(); send({ end: id });
    if (id === 4) send({ cancel: id });
    for (let i = 0; i <= tail; i++) quantum();
  }
  assert.equal(messages.filter(m => m.completed).length, 1, 'a gap, missing side, cancellation or invalid sample invalidates the pass');
  meter.port.onmessage({ data: null });
  assert.equal(meter.process([]), false, 'the processor stops with its engine');
  const measured = fits.map(({ filters }) => {
    const stream = listenPeakStream(filters, rate);
    for (let i = 0; i < left.length; i += 8191) stream.append(left.subarray(i, i + 8191), right.subarray(i, i + 8191));
    const peak = stream.finish();
    assert.throws(() => stream.finish(), /finished/);
    const reference = Math.max(...[left, right].map(samples => {
      const padded = new Float32Array(samples.length + rate);
      padded.set(samples);
      return truePeak(Float32Array.from(run(padded, filters)));
    }));
    near(peak, reference, 'continuous tail and interpolation across stream boundaries', 2e-6);
    return Math.ceil(db(peak) * 100);
  });
  const sha256 = 'f'.repeat(64);
  const catalog = { version: CATALOG_VERSION, rate, profiles: fits.map(fit => listenProfileKey(fit.filters)), rows: { [sha256]: measured } };
  const args = { fits, catalog, rate, sha256, song: peaks[0], balance: null, dynamics: false, playbackRate: 1 };
  const base = precomputedListenPair(args);
  assert.ok(base.changeDb <= 0 && db(base.outputPeak) <= -2 + 1e-8);
  const up = precomputedListenPair({ ...args, allowBoost: true });
  const swapped = precomputedListenPair({ ...args, fits: [...fits].reverse(), allowBoost: true });
  near(up.gainDb, swapped.gainDb, 'swapping sides keeps the common gain');
  assert.deepEqual(up.peaks, [...swapped.peaks].reverse());
  const changed = structuredClone(fits);
  changed[1].filters[0].q += .00001;
  for (const invalid of [{ fits: changed }, { rate: 44100 }, { balance: {} }, { playbackRate: .9 }, { dynamics: true },
    { sha256: 'a'.repeat(64) }, { catalog: { ...catalog, version: 'stale' } }, { catalog: { ...catalog, rows: { [sha256]: [0, NaN] } } }]) {
    assert.equal(precomputedListenPair({ ...args, allowBoost: true, ...invalid }), undefined, 'a stale, partial or different profile never authorizes gain');
  }
}
{
  // A short tone can be much louder than the surrounding octave average predicts.
  const { truePeak } = await import('../../../site/lib/listen-headroom.ts');
  const tone = Float32Array.from({ length: 8 * rate }, (_, i) => {
    const t = i / rate, window = t >= 4 && t < 4.04 ? Math.sin(Math.PI * (t - 4) / .04) ** 2 : 0;
    return .18 * Math.sin(2 * Math.PI * 440 * t) + .74 * window * Math.sin(2 * Math.PI * 5200 * t);
  });
  const filters = [pk(5200, 6, 6)], measured = measure([tone, tone], rate, FINE_BANDS);
  const trims = matchedTrimsDb(measured, [[], filters], rate);
  const audible = db(truePeak(Float32Array.from(run(tone, filters)))) + trims[1];
  const old = PLAY_CEILING_DB - Math.max(db(measured.peak), trims[1] + peakLimitDb(measured, filterResponse(filters, rate)));
  assert.ok(audible + old > 2, 'the octave-only estimate reproduces the overload');
  const level = loudestSharedGainDb(measured, [{ filters: [], trimDb: trims[0] }, { filters, trimDb: trims[1] }], rate, -8 - trims[1]);
  assert.ok(audible + level <= PLAY_CEILING_DB, 'the narrow-boost precaution keeps the burst under the ceiling');
  const shelf = filterResponse(eqs.bass, rate);
  near(peakLimitDb(measured, shelf, { filters: eqs.bass, rate }), peakLimitDb(measured, shelf), 'a monotone shelf keeps its previous level');
}
near(db(peaks[0].peak), db(.98), 'the meter reads the song’s own peak', 1e-4);
near(peakLimitDb(peaks[0], () => 0), db(.98), 'without an EQ the limit is the song’s peak', .02);
near(peakLimitDb(peaks[0], () => -7), db(.98) - 7, 'one gain for everything moves the limit by that gain', .02);
let louder = 0;
for (const [name, filters] of Object.entries(eqs)) for (const [index, sides] of songs.entries()) {
  const real = rendered(sides, filters), safe = -boost(filters), gain = loudestGainDb(peaks[index], filters, rate, safe);
  assert.ok(gain === safe || real + gain <= -1, `${name}: ${(real + gain).toFixed(2)} dBFS stays clear of full scale`);
  assert.ok(gain >= safe, `${name}: never quieter than the level that fits any song`);
  louder += gain - safe;
}
assert.ok(louder / (songs.length * Object.keys(eqs).length) > 3, 'EQs play clearly louder than the level that fits any song');

// A and B are equally loud: each side takes back what its EQ does to this very song.
const names = Object.keys(eqs), trims = matchedTrimsDb(peaks[0], names.map(name => eqs[name]), rate), heardLevels = names.map((name, i) => loudness(songs[0], eqs[name]) + trims[i]);
const apart = levels => Math.max(...levels) - Math.min(...levels), byMids = apart(names.map(name => loudness(songs[0], eqs[name]) + midrangeEqTrim(eqs[name], rate)));
assert.ok(apart(heardLevels) < .15, `EQs that differ a lot in bass and treble end up within ${apart(heardLevels).toFixed(2)} dB`);
assert.ok(byMids > 3 && apart(heardLevels) < byMids / 20, `lining up the mids alone would leave ${byMids.toFixed(1)} dB between them`);
near(trims[names.indexOf('none')], 0, 'no EQ needs no trim');
near(songLoudnessChange(peaks[0], () => -4), -4, 'one gain for everything changes the loudness by that gain');
{
  // The stored copy of a song is rounded, and typical music stands in for a song that isn't measured.
  const stored = unpackSongPeaks(packSongPeaks(peaks[0]));
  matchedTrimsDb(stored, names.map(name => eqs[name]), rate).forEach((trim, i) => near(trim, trims[i], `${names[i]}: a stored song is matched as well as a measured one`, .1));
  const unknown = matchedTrimsDb(undefined, [eqs.bass, eqs.none], rate); assert.ok(unknown[0] < 0 && unknown[1] === 0, 'an unmeasured song still gets a louder EQ turned down');
  const silent = { ...peaks[0], heard: Array(HEARD_BANDS).fill(0) }; assert.deepEqual(matchedTrimsDb(silent, [eqs.bass, eqs.none], rate), unknown, 'silence is matched like typical music');
  // Few adults hear above 16 kHz, so a large boost there must not turn a side down.
  assert.equal(songLoudnessChange(peaks[0], hz => hz > 16300 ? 40 : 0), 0, 'boost above hearing does not count');
  // The gain that makes both louder comes after the match and is the same for A and B.
  const pair = [eqs.headphone, eqs.dark], matched = matchedTrimsDb(peaks[0], pair, rate), shared = loudestSharedGainDb(peaks[0], pair.map((filters, i) => ({ filters, trimDb: matched[i] })), rate, -30);
  near(loudness(songs[0], pair[0]) + matched[0] + shared, loudness(songs[0], pair[1]) + matched[1] + shared, 'full volume keeps A and B equally loud', .1);
}
{
  // A song measured on the device keeps finer bands: the 31 narrow filters of a shared shootout change a lot around one bass note.
  const bands = [20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000];
  const steep = [hz => 12 / (1 + (hz / 130) ** 4), hz => 12 * Math.exp(-((Math.log2(hz / 3000) / .6) ** 2))].map(shape => bands.map(hz => pk(hz, shape(hz), 4.318)).filter(({ hz }) => hz < rate * .49));
  const real = steep.map(filters => loudness(songs[0], filters)), left = song => { const [a, b] = matchedTrimsDb(song, steep, rate); return Math.abs(real[0] + a - real[1] - b); }, own = left(measure(songs[0], rate, FINE_BANDS));
  assert.ok(own < .1, `an own song is matched within ${own.toFixed(2)} dB through steep filters, ${left(peaks[0]).toFixed(2)} dB with the bands of a packaged song`);
  assert.match(text('site/lib/song-peaks.worker.ts'), /songPeakMeter\(data\.rate, FINE_BANDS\)/, 'songs measured on the device use the finer bands');
}
const engine = text('site/components/use-music-engine.tsx');
{
  const { listenHeadroomPlayer } = await import('../../../site/lib/listen-headroom-player.ts');
  const workers = [], targets = [];
  const audio = Object.assign(new EventTarget(), { paused: false, currentTime: 1, playbackRate: 1, duration: 40000 / rate });
  const node = { gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {},
    setTargetAtTime(x) { targets.push(db(x)); }, linearRampToValueAtTime(x) { targets.push(db(x)); } } };
  const oldWorker = globalThis.Worker;
  globalThis.Worker = class {
    constructor() { workers.push(this); }
    postMessage(message) { this.last = message; }
    terminate() { this.stopped = true; }
    reply(data) { this.onmessage({ data }); }
  };
  try {
    const player = listenHeadroomPlayer({ sampleRate: rate, currentTime: 0 }, audio, [], node);
    const input = { source: 1, chains: [eqs.bass, eqs.treble], trims: [0, 2], estimatedDb: -10, fallbackDb: -16,
      current: () => true, measuredSong: true, canRecover: true };
    const buffer = { numberOfChannels: 2, sampleRate: rate, length: 40000, copyFromChannel() {} };
    assert.equal(player.configure(input), -10);
    player.decoded(1, buffer);
    const first = workers[0];
    assert.equal(first.last.left.length, 32768);
    first.reply(null); assert.equal(first.last.left.length, 7232);
    first.reply([.3, .5]);
    player.beforePlay(1);
    assert.deepEqual(targets, [], 'an answer or A/B press during playback cannot turn it up');
    audio.paused = true;
    player.beforePlay(1); assert.deepEqual(targets, [], 'no recovery partway through a song');
    audio.currentTime = 0;
    player.beforePlay(2); assert.deepEqual(targets, [], 'another source cannot use the result');
    player.beforePlay(1); near(targets.at(-1), -4, 'a deliberate fresh start may recover at most six dB');
    audio.dispatchEvent(new Event('seeking'));
    near(targets.at(-1), -10, 'seeking retires recovery');
    player.configure({ ...input, chains: [eqs.dark, eqs.treble] });
    assert.equal(workers[1].last.start.chains.length, 1, 'an unchanged side is reused');
    player.configure({ ...input, impulses: [Float32Array.of(1), Float32Array.of(.9)] });
    assert.equal(workers[2].last.start.chains.length, 2, 'a changed correction invalidates both sides');
    assert.ok(workers[1].stopped);
    workers[1].reply([80]);
    near(targets.at(-1), -10, 'stale results cannot even attenuate a new pair');
    audio.paused = false;
    workers[2].reply(null); workers[2].reply([.1, 8]);
    near(targets.at(-1), -2 - db(8) - 2, 'a hot hidden side lowers the shared level immediately', 1e-5);
    player.clear();
    player.configure({ ...input, source: 2, measuredSong: false });
    const late = player.configure({ ...input, source: 2, estimatedDb: -2, trims: [2, 0] });
    assert.ok(late <= -12, 'late matching does not raise either effective side');
    player.dispose();
    assert.ok(workers.every(worker => worker.stopped));
  } finally {
    if (oldWorker === undefined) delete globalThis.Worker; else globalThis.Worker = oldWorker;
  }
}
{
  const { coversRecording, libraryPeakCache, libraryProfile, playedWholeStream } = await import('../../../site/lib/listen-headroom-library.ts');
  const { listenHeadroomPlayer } = await import('../../../site/lib/listen-headroom-player.ts');
  const url = 'https://example.test/song', library = { url, seconds: 8, sha256: 'a'.repeat(64) };
  const audio = Object.assign(new EventTarget(), { paused: true, currentTime: 0, volume: 1, playbackRate: 1, duration: 8,
    src: url, currentSrc: url, ended: true, played: { length: 1, start: () => 0, end: () => 8 } });
  assert.ok(playedWholeStream(audio));
  assert.ok(!playedWholeStream({ ...audio, played: { ...audio.played, length: 2 } }));
  assert.ok(!playedWholeStream({ ...audio, played: { ...audio.played, start: () => .001 } }));
  assert.ok(!playedWholeStream({ ...audio, loop: true }));
  const decodedFrames = 1955000, padded = 40.79746;
  for (const fs of [44100, 48000]) {
    const captured = Math.floor(decodedFrames * fs / rate);
    assert.ok(!coversRecording(captured, fs, padded), 'no padding allowance without a measured length');
    assert.ok(coversRecording(captured, fs, padded, decodedFrames));
    assert.ok(!coversRecording(captured - 1, fs, padded, decodedFrames), 'even a padded track must cover its decoded frames');
    assert.ok(!coversRecording(captured, fs, padded + 1, decodedFrames));
  }
  const cache = libraryPeakCache(), chains = [eqs.bass, eqs.treble];
  const options = { rate, chains, impulses: [Float32Array.of(1), Float32Array.of(.5)] };
  const profile = cache(library, options);
  profile.remember(audio, [.4, 0]);
  assert.equal(profile.lookup(audio), undefined, 'a silent branch cannot qualify a recording');
  profile.remember(audio, [.4, .8]);
  profile.remember(audio, [.5, .7]);
  assert.deepEqual(cache(library, { ...options, chains: chains.slice().reverse() }).lookup(audio), [.8, .5]);
  assert.equal(profile.lookup({ ...audio, currentSrc: url + '2' }), undefined);
  assert.equal(profile.lookup({ ...audio, duration: 8.1 }), undefined);
  assert.equal(cache({ ...library, sha256: 'b'.repeat(64) }, options).lookup(audio), undefined);
  assert.equal(cache(library, { ...options, rate: 44100 }).lookup(audio), undefined);
  assert.equal(cache(library, { ...options, chains: [[low(105, 8, .701)], eqs.treble] }).lookup(audio), undefined);
  options.impulses[1][0] += .001;
  assert.equal(cache(library, options).lookup(audio), undefined, 'channel correction must be identical');

  const previous = globalThis.AudioWorkletNode, oldWorker = globalThis.Worker, targets = [];
  let pass;
  const port = { postMessage(message) { if (message?.begin) pass = message; } };
  globalThis.AudioWorkletNode = class { port = port; };
  const context = { sampleRate: rate, state: 'running', currentTime: 1, audioWorklet: { async addModule() {} } };
  const preamp = { gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {},
    setTargetAtTime(x) { targets.push(db(x)); }, linearRampToValueAtTime(x) { targets.push(db(x)); } } };
  const player = listenHeadroomPlayer(context, audio, [], preamp);
  try {
    player.prepareMeter(); await Promise.resolve();
    const input = { chains, trims: [0, 2], estimatedDb: -10, fallbackDb: -16, current: () => true,
      measuredSong: true, canRecover: true };
    let source = 0;
    for (const issue of ['pause', 'seeking', 'waiting', 'ratechange', 'short', 'stale', 'complete']) {
      const recording = { ...library, sha256: (++source).toString(16).padStart(64, '0') };
      Object.assign(audio, { paused: true, currentTime: 0, ended: false });
      player.configure({ ...input, library: recording, source });
      player.beforePlay(source);
      const { epoch, begin } = pass;
      Object.assign(audio, { paused: false, currentTime: .012 });
      audio.dispatchEvent(new Event('waiting'));
      audio.dispatchEvent(new Event('playing'));
      Object.assign(audio, { paused: issue === 'pause', currentTime: 4 });
      audio.dispatchEvent(new Event(issue));
      Object.assign(audio, { paused: true, currentTime: 8, ended: true });
      audio.dispatchEvent(new Event('ended'));
      port.onmessage({ data: { epoch, completed: issue === 'stale' ? begin - 1 : begin,
        frames: (issue === 'short' ? 7 : 8) * rate, peaks: [.2, .5] } });
      assert.deepEqual(targets, [], 'an answer never raises the playing level');
      player.clear();
      Object.assign(audio, { currentTime: 0, ended: false });
      player.configure({ ...input, source: ++source, library: recording });
      player.beforePlay(source, false);
      assert.deepEqual(targets, [], 'automatic playback stays guarded');
      player.beforePlay(source);
      if (issue !== 'complete') assert.deepEqual(targets, [], issue + ' cannot authorize a boost');
    }
    near(targets.at(-1), -4, 'reselecting a fully measured song recovers gain');
    player.verifiedFile(source, 'f'.repeat(64));
    player.beforePlay(source);
    near(targets.at(-1), -10, 'contradictory file identity withdraws and blocks recovery');
    port.onmessage({ data: { epoch: pass.epoch, peaks: [.2, 4] } });
    near(targets.at(-1), -2 - db(4) - 2, 'a hotter hidden side overrides the cached peak', 1e-5);
    // Audio details may have decoded the file before the first Play. A
    // complete scan on its own cannot prove this is the catalog recording.
    let reply, copied, report;
    globalThis.Worker = class {
      postMessage(message) {
        copied = (message.start ? 0 : copied) + message.left.length;
        report = message.report;
        reply = data => this.onmessage({ data });
      }
      terminate() {}
    };
    player.clear();
    targets.length = 0;
    audio.duration = 30000 / rate;
    player.configure({ ...input, source: ++source, library: { ...library, seconds: audio.duration } });
    player.decoded(source, { numberOfChannels: 2, sampleRate: rate, length: 30000, copyFromChannel() {} });
    reply([.3, .4]);
    player.verifiedFile(source - 1, library.sha256);
    player.beforePlay(source);
    assert.deepEqual(targets, [], 'an old digest cannot authorize a fresh recording');
    player.verifiedFile(source, library.sha256);
    player.beforePlay(source);
    near(targets.at(-1), -4, 'a verified full decode can qualify before the first stream');
    for (const difference of [2, 1]) {
      player.clear();
      targets.length = 0;
      audio.duration = 40.79746;
      const recording = { ...library, seconds: audio.duration, sha256: (++source).toString(16).padStart(64, '0'),
        frames48: 1955000 + difference };
      player.configure({ ...input, library: recording, source });
      player.verifiedFile(source, recording.sha256);
      player.decoded(source, { numberOfChannels: 2, sampleRate: rate, length: 1955000, copyFromChannel() {} });
      assert.equal(report, difference === 1, 'only an aligned verified decode can offer expiring gain');
      for (let at = copied; at < 1955000; at += report ? 131072 : 32768) reply(null);
      assert.equal(copied, 1955000);
      reply([.3, .4]);
      player.beforePlay(source);
      if (difference === 1) near(targets.at(-1), -4, 'one frame across AAC container padding');
      else assert.deepEqual(targets, [], 'larger discrepancy remains guarded');
    }
    for (const issue of ['seek', 'replaced', 'mismatch', 'clean']) {
      player.clear(); targets.length = 0;
      const recording = { ...library, sha256: (++source).toString(16).padStart(64, '0'), frames48: 8 * rate };
      Object.assign(audio, { duration: 8, paused: true, currentTime: 0, ended: false });
      let done, closed = false;
      player.configure({ ...input, source, library: recording });
      player.bufferedPackets(source, { close() { closed = true; }, start(opts, complete) {
        assert.equal(opts.hash, recording.sha256);
        assert.equal(opts.frames48, 8 * rate);
        assert.equal(opts.chains, input.chains);
        done = complete;
      } });
      await new Promise(resolve => setImmediate(resolve));
      player.beforePlay(source);
      assert.equal(done, undefined, 'native playback has first priority');
      Object.assign(audio, { paused: false, currentTime: .2 });
      audio.dispatchEvent(new Event('playing'));
      assert.deepEqual(targets, []);
      if (issue === 'seek') audio.dispatchEvent(new Event('seeking'));
      if (issue === 'mismatch') player.verifiedFile(source, '');
      if (issue === 'replaced') { player.clear(); assert.ok(closed); }
      done([.5, 1.5]);
      if (issue !== 'clean') assert.deepEqual(targets, [], issue);
      else {
        near(targets.at(-1), -2 - db(1.5) - 2 - .5, 'include both trims and packet decoder margin', 1e-5);
        player.clear();
        Object.assign(audio, { paused: true, currentTime: 0 });
        player.configure({ ...input, source: ++source, library: recording });
        closed = false;
        player.bufferedPackets(source, { close() { closed = true; }, start: assert.fail });
        await new Promise(resolve => setImmediate(resolve));
        assert.ok(closed, 'a saved peak releases the pending ranges without a decoder');
      }
    }
    // Time-limited lookahead never supplies a reusable peak. Schedule the
    // fallback on the audio clock before the first rise leaves the main thread.
    for (const issue of ['pause', 'seeking', 'waiting', 'ratechange', 'replaced', 'wrong file', 'live high',
      'hidden high', 'expired', 'complete', 'automatic', 'early']) {
      player.clear(); targets.length = 0;
      const recording = { ...library, sha256: (++source).toString(16).padStart(64, '0'), seconds: 80, frames48: rate * 80 };
      Object.assign(audio, { duration: 80, paused: true, currentTime: 0, ended: false });
      const scheduled = [];
      Object.assign(preamp.gain, {
        value: 10 ** (-10 / 20),
        cancelScheduledValues(time) { scheduled.push(['cancel', time]); },
        setValueAtTime(value, time) { scheduled.push(['set', time, db(value)]); },
        linearRampToValueAtTime(value, time) { targets.push(db(value)); scheduled.push(['ramp', time, db(value)]); }
      });
      let report, finish;
      context.currentTime = 100;
      player.configure({ ...input, source, library: recording });
      player.bufferedPackets(source, { close() {}, start(_opts, complete, progress) { report = progress; finish = complete; } });
      player.beforePlay(source, issue !== 'automatic');
      Object.assign(audio, { paused: false, currentTime: .2 });
      audio.dispatchEvent(new Event('playing'));
      await new Promise(resolve => setImmediate(resolve));
      context.currentTime = 100.5;
      report(8 * rate - 1, [.35, .6]);
      report(22 * rate, [NaN, .6]);
      report(99 * rate, [.35, .6]);
      assert.equal(scheduled.length, 0, 'no short, invalid or oversized prefix');
      if (issue === 'early') {
        audio.currentTime = 1.5;
        report(9 * rate - 1, [.35, .6]);
        assert.equal(scheduled.length, 0, 'a single frame below 7.5 seconds of lead cannot unlock a rise');
        report(9 * rate, [.35, .6]);
        near(scheduled.at(-3)[2], -8, 'a fully checked early window can start a gradual two dB rise');
        near(scheduled.at(-3)[1], 102.5, 'two-second ramp');
        near(scheduled.at(-2)[1], 104.5, 'hold for at least two seconds');
        near(scheduled.at(-1)[1], 106, 'keep two seconds of verified audio after fading');
        continue;
      }
      report(16 * rate, [.35, .6]);
      if (issue === 'automatic') { assert.equal(scheduled.length, 0); continue; }
      near(scheduled.at(-3)[2], -8, 'early gain limited to two dB');
      near(scheduled.at(-1)[2], -10, 'automatic return to guarded level');
      assert.equal(scheduled.at(-1)[1], 114, 'two seconds clear of first unverified frame');
      assert.equal(scheduled.at(-2)[1], 112.5);
      preamp.gain.value = 10 ** (-8 / 20);
      report(15 * rate, [.35, .6]);
      assert.equal(scheduled.length, 5, 'old progress cannot extend coverage');
      assert.equal(libraryProfile(recording, { rate, chains }).lookup(audio), undefined, 'prefix never enters the cache');
      if (issue === 'expired') {
        context.currentTime = 113;
        audio.currentTime = 13;
        report(32 * rate, [.35, .6]);
        assert.equal(scheduled.length, 5, 'late progress cannot start repeated rises');
        continue;
      }
      audio.currentTime = 3; context.currentTime = 102.9;
      report(24 * rate, [.35, 1.5]);
      near(scheduled.at(-3)[2], -2 - db(1.5) - 2 - 1, 'the other EQ and its trim constrain the extension', 1e-5);
      near(scheduled.at(-1)[1], 121.9, 'prefer the faster of the media and graph clocks');
      if (issue === 'complete') {
        finish([.35, 1.5]);
        near(targets.at(-1), -2 - db(1.5) - 2 - .5, 'a full scan replaces expiring automation', 1e-5);
        assert.ok(libraryProfile(recording, { rate, chains }).lookup(audio));
        continue;
      }
      if (issue === 'wrong file') player.verifiedFile(source, '');
      else if (issue === 'replaced') player.clear();
      else if (issue === 'live high') port.onmessage({ data: { epoch: pass.epoch, peaks: [.35, 3] } });
      else if (issue === 'hidden high') report(36 * rate, [.35, 3]);
      else {
        if (issue === 'pause') audio.paused = true;
        audio.dispatchEvent(new Event(issue));
      }
      if (issue === 'live high' || issue === 'hidden high') {
        assert.ok(targets.at(-1) < -13, 'dangerous peak cuts below the original guard');
      } else {
        assert.equal(scheduled.at(-1)[0], 'set');
        near(scheduled.at(-1)[2], -10, issue + ' withdraws the window');
      }
      const size = scheduled.length;
      report(48 * rate, [.35, 1.5]);
      assert.equal(scheduled.length, size, 'retired or reduced lookahead cannot authorize another rise');
    }
    context.currentTime = 1;
    for (const interruption of ['pause', 'seeking', 'waiting', 'uninterrupted']) {
      player.clear(); targets.length = 0;
      const recording = { ...library, sha256: (++source).toString(16).padStart(64, '0') };
      Object.assign(audio, { duration: 8, paused: true, currentTime: 0 });
      let scans = 0;
      player.bufferedRecording(source, () => scans++);
      player.configure({ ...input, source, library: recording });
      player.beforePlay(source);
      Object.assign(audio, { paused: false, currentTime: .1 });
      audio.dispatchEvent(new Event('playing'));
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(scans, 1, 'a fast download waits for the cache, playback does not');
      assert.deepEqual(targets, [], 'no gain from an incomplete scan');
      player.verifiedFile(source, recording.sha256);
      player.decoded(source, { numberOfChannels: 2, sampleRate: rate, length: 8 * rate, copyFromChannel() {} });
      if (interruption === 'pause') audio.paused = true;
      audio.dispatchEvent(new Event(interruption));
      for (let at = copied; at < 8 * rate; at += 131072) reply(null);
      assert.equal(copied, 8 * rate);
      reply([.3, .4]);
      audio.dispatchEvent(new Event('playing'));
      if (interruption !== 'uninterrupted') assert.deepEqual(targets, [], interruption + ' blocks in-play gain');
      else {
        assert.equal(targets.length, 1, 'one rise on a clean stream');
        near(targets[0], -7, 'at most three dB during playback');
        audio.dispatchEvent(new Event('seeking'));
        near(targets.at(-1), -10, 'a seek withdraws a first-play rise');
      }
    }
    // Short library files retain their small worker. Only verified, fully
    // copied stereo blocks can extend the lead while the tail is pending.
    for (const verified of [false, true]) {
      player.clear(); targets.length = 0;
      const recording = { ...library, sha256: (++source).toString(16).padStart(64, '0'), seconds: 25, frames48: 25 * rate };
      Object.assign(audio, { duration: 25, paused: true, currentTime: 0 });
      player.configure({ ...input, source, library: recording });
      player.beforePlay(source);
      Object.assign(audio, { paused: false, currentTime: .1 });
      audio.dispatchEvent(new Event('playing'));
      if (verified) player.verifiedFile(source, recording.sha256);
      player.decoded(source, { numberOfChannels: 2, sampleRate: rate, length: 25 * rate, copyFromChannel() {} });
      assert.equal(report, verified);
      const step = verified ? 131072 : 32768;
      for (let at = step; at < 10 * rate; at += step) reply(null);
      reply({ through: copied + 1, prefix: [.3, .4] });
      assert.deepEqual(targets, []);
      reply({ through: 10 * rate, prefix: [.3, .4] });
      if (verified) near(targets[0], -8, 'use a verified stereo prefix while the rest is scanned');
      else assert.deepEqual(targets, []);
      assert.equal(libraryProfile(recording, { rate, chains }).lookup(audio), undefined);
    }
  } finally {
    player.dispose();
    if (oldWorker === undefined) delete globalThis.Worker; else globalThis.Worker = oldWorker;
    if (previous === undefined) delete globalThis.AudioWorkletNode; else globalThis.AudioWorkletNode = previous;
  }
}
// The optional mobile scan uses the same file, even when the browser probes
// the tail first. Repeats never advance the digest or fill a missing byte.
{
  const { packetRanges } = await import('../../../site/lib/listen-headroom-ranges.ts');
  const { listenResampler } = await import('../../../site/lib/listen-headroom-resample.ts');
  const { scanListenPackets } = await import('../../../site/lib/listen-headroom-packets.ts');
  const block = 4194304, total = block + 5, ranges = packetRanges(total);
  const put = (offset, ...bytes) => ranges.put({ offset, bytes: new Blob([Uint8Array.from(bytes)]), total });
  put(block + 2, 3, 4, 5);
  put(block + 2, 3, 4, 5);
  put(block - 2, 7, 8, 1, 2, 3);
  assert.equal(ranges.take(0, total), undefined);
  ranges.put({ offset: 0, bytes: new Blob([new Uint8Array(block - 2)]), total });
  assert.throws(() => ranges.take(0, total - 1));
  assert.deepEqual([...new Uint8Array(await ranges.take(0, total).slice(-2).arrayBuffer())], [7, 8]);
  put(0, 1, 2);
  assert.throws(() => ranges.take(0, total));
  assert.deepEqual([...new Uint8Array(await ranges.take(block, total).arrayBuffer())], [1, 2, 3, 4, 5]);
  assert.throws(() => put(total, 6));
  assert.throws(() => put(-1, 6));
  const slow = packetRanges(10, 5);
  const first = { offset: 0, total: 10, bytes: new Blob([new Uint8Array(5)]) };
  slow.put(first);
  slow.put(first);
  assert.throws(() => slow.put({ ...first, offset: 5 }), /Too many pending/, 'limit compressed backlog');
  slow.clear();
  assert.equal(slow.take(0, 10), undefined);
  const spans = packetRanges(10);
  spans.put({ offset: 5, total: 10, bytes: new Blob([Uint8Array.of(6, 7, 8, 9, 10)]) });
  spans.put({ offset: 0, total: 10, bytes: new Blob([Uint8Array.of(1, 2, 3, 4)]) });
  for (const invalid of [0, .5, -1, 11, NaN]) assert.throws(() => spans.take(0, 10, invalid));
  assert.equal(spans.take(0, 10, 6), undefined, 'a hole cannot satisfy a small verification read');
  spans.put({ offset: 3, total: 10, bytes: new Blob([Uint8Array.of(4, 5, 6)]) });
  assert.deepEqual([...new Uint8Array(await spans.take(0, 10, 7).arrayBuffer())], [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual([...new Uint8Array(await spans.take(7, 10, 3).arrayBuffer())], [8, 9, 10]);
  const catalog = JSON.parse(text('site/data/listen-packets.json'));
  const [key, row] = Object.entries(catalog).find(([, item]) => item.cutsKiB.length);
  const hash = Buffer.from(key, 'base64').toString('hex');
  const input = { hash, rate, frames48: Math.round(row.samples * 48000 / row.rate), chains: [[], []] };
  await assert.rejects(scanListenPackets(input, async () => new ArrayBuffer(1)), /Incomplete range/);
  await assert.rejects(scanListenPackets(input, async (offset, total, size) => {
    assert.equal(offset, 0);
    assert.equal(total, row.bytes);
    assert.equal(size, row.cutsKiB[0] * 1024);
    return new ArrayBuffer(size);
  }, assert.fail), /Recording mismatch/);
  await assert.rejects(scanListenPackets({ ...input, frames48: input.frames48 + 3 }, assert.fail), /Unknown recording/);
  for (const [source, target] of [[44100, 48000], [48000, 44100], [44100, 96000], [48000, 48000]]) {
    const size = 70007;
    const left = Float32Array.from({ length: size }, (_, i) => .7 * Math.sin(2 * Math.PI * 997 * i / source));
    const right = Float32Array.from(left, x => -.5 * x);
    function convert(chunk) {
      let offset = 0;
      const output = new Float32Array(Math.round(size * target / source));
      const stage = listenResampler(source, target, size, (l, r) => {
        output.set(l, offset);
        for (let i = 0; i < l.length; i++) assert.equal(r[i], -.5 * l[i]);
        offset += l.length;
      });
      assert.throws(() => stage.finish(), /Incomplete/);
      for (let i = 0; i < size; i += chunk) stage.push(left.subarray(i, i + chunk), right.subarray(i, i + chunk));
      stage.finish();
      assert.equal(offset, output.length);
      return output;
    }
    const samples = convert(32768);
    assert.deepEqual(samples, convert(1152), 'resampling is independent of packet boundaries');
    for (let i = 100; i < samples.length - 100; i += 31)
      near(samples[i], .7 * Math.sin(2 * Math.PI * 997 * i / target), 'resampler timing and gain', .00005);
  }
}
{
  const { collectRecording } = await import('../../../site/lib/listen-headroom-download.ts');
  const collect = collectRecording(8);
  const chunk = (offset, ...bytes) => ({ total: 6, offset, bytes: Uint8Array.from(bytes).buffer });
  assert.equal(collect(chunk(4, 5, 6)), undefined);
  assert.equal(collect(chunk(0, 1, 2, 3)), undefined);
  assert.equal(collect(chunk(0, 1, 2, 3)), undefined, 'repeated ranges cannot fill a gap');
  assert.deepEqual([...new Uint8Array(collect(chunk(2, 3, 4, 5)))], [1, 2, 3, 4, 5, 6]);
  assert.throws(() => collectRecording(5)(chunk(0, 1)), /Incomplete/);
  assert.throws(() => collect(chunk(5, 4, 5)), /Incomplete/);
  const listeners = {}, sent = [], origin = 'https://example.test', url = origin + '/api/listening-audio/test';
  const ctx = { self: { location: { origin }, addEventListener(type, listener) { listeners[type] = listener; } }, URL, Headers, Blob };
  let fetched = 0;
  const response = new Response(Uint8Array.of(4, 5), { status: 206, headers: {
    'Content-Type': 'audio/mpeg', 'Content-Length': '2', 'Content-Range': 'bytes 3-4/6' } });
  ctx.fetch = (request, options) => {
    fetched++;
    assert.equal(request.url, url);
    assert.equal(options.headers.get('Range'), 'bytes=3-4194306', 'keep the native 4 MiB range limit');
    return Promise.resolve(response);
  };
  runInNewContext(text('public/listen-stream.js'), ctx);
  const port = { postMessage(data) { sent.push(data); }, close() {} };
  listeners.message({ source: { id: 'page', url: origin + '/listen?mode=open' }, ports: [port], data: { url } });
  let copy, network;
  const ask = (clientId, target, destination) => listeners.fetch({ clientId,
    request: { method: 'GET', destination, url: target, headers: new Headers({ Range: 'bytes=3-' }) },
    waitUntil(p) { copy = p; }, respondWith(p) { network = p; } });
  ask('other', url, 'audio'); ask('page', origin + '/api/my-data', 'audio'); ask('page', url, 'document');
  assert.equal(fetched, 0, 'other clients, routes and requests remain untouched');
  ask('page', url, 'audio');
  assert.equal(await network, response, 'the native player gets the original response');
  await copy;
  assert.equal(sent.length, 1);
  assert.equal(sent[0].offset, 3); assert.equal(sent[0].total, 6);
  assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [4, 5]);
  port.onmessage(); ask('page', url, 'audio');
  assert.equal(fetched, 1, 'no second fetch and no interception after cancellation');

  // Hold the rest of the native response. The analysis side must be able
  // to start while the player continues reading the original, unchanged.
  let feed, notify;
  const early = new Promise(resolve => { notify = resolve; });
  const sliceSize = 64 * 1024, start = 3, size = sliceSize * 2;
  const payload = Uint8Array.from({ length: size }, (_, i) => i % 251);
  const stream = new Response(new ReadableStream({ start(controller) { feed = controller; } }), {
    status: 206, headers: { 'Content-Type': 'audio/flac', 'Content-Length': String(size),
      'Content-Range': 'bytes 3-' + (start + size - 1) + '/2000000' } });
  ctx.fetch = async () => { fetched++; return stream; };
  sent.length = 0;
  port.postMessage = data => { sent.push(data); notify(); };
  listeners.message({ source: { id: 'page', url: origin + '/listen' }, ports: [port], data: { url, packets: true } });
  ask('page', url, 'audio');
  assert.equal(await network, stream);
  const native = stream.arrayBuffer();
  feed.enqueue(payload.slice(0, 53));
  feed.enqueue(payload.slice(53, sliceSize));
  await early;
  assert.equal(sent.length, 1);
  assert.equal(sent[0].bytes.size, sliceSize - start);
  feed.enqueue(payload.slice(sliceSize));
  feed.close();
  await copy;
  assert.deepEqual(sent.map(p => p.offset), [start, sliceSize, 2 * sliceSize]);
  assert.deepEqual(new Uint8Array(await new Blob(sent.map(p => p.bytes)).arrayBuffer()), payload);
  assert.deepEqual(new Uint8Array(await native), payload);
  assert.equal(fetched, 2, 'one underlying media request per native request');
}
{
  const { libraryPeakCache } = await import('../../../site/lib/listen-headroom-library.ts');
  const { isSiteBrowserKey, SYNC_KEYS } = await import('../../../site/lib/browser-sync.mjs');
  const saved = new Map(), original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { value: {}, configurable: true });
  Object.defineProperty(window, 'localStorage', { value: {
    getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value)
  }, configurable: true });
  try {
    const url = 'https://example.test/track', song = { url, seconds: 42, sha256: 'b'.repeat(64) };
    const audio = { duration: 42, src: url, currentSrc: url };
    const options = { rate, chains: [eqs.bass, eqs.treble], impulses: [Float32Array.of(1), Float32Array.of(.9)] };
    async function reopen(change = {}, source = song) {
      const result = libraryPeakCache()(source, { ...options, ...change });
      await result.restore();
      return result;
    }
    const cold = await reopen();
    cold.remember(audio, [.346, .59]);
    await Promise.resolve();
    const [[key, raw]] = saved;
    assert.ok(isSiteBrowserKey(key) && !SYNC_KEYS.includes(key));
    assert.ok(!raw.includes(song.sha256) && !raw.includes('LSC') && !raw.includes(url));
    const warm = (await reopen({ chains: options.chains.slice().reverse() })).lookup(audio);
    assert.ok(warm[0] >= .59 && warm[1] >= .346 && db(warm[1] / .346) <= .01);
    assert.equal((await reopen({ rate: 44100 })).lookup(audio), undefined);
    assert.equal((await reopen({ chains: [eqs.bass, eqs.dark] })).lookup(audio), undefined);
    assert.equal((await reopen({ impulses: undefined })).lookup(audio), undefined);
    assert.equal((await reopen({}, { ...song, sha256: 'c'.repeat(64) })).lookup(audio), undefined);
    const damaged = JSON.parse(raw); damaged[0][2] -= 1000; saved.set(key, JSON.stringify(damaged));
    assert.equal((await reopen()).lookup(audio), undefined, 'a damaged peak cannot raise gain');
    saved.set(key, '{');
    assert.equal((await reopen()).lookup(audio), undefined);
    Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw Error('blocked'); } });
    const blocked = await reopen();
    blocked.remember(audio, [.5, .6]);
    assert.deepEqual(blocked.lookup(audio), [.5, .6], 'blocked storage still allows in-memory measurement');
  } finally {
    if (original) Object.defineProperty(globalThis, 'window', original); else delete globalThis.window;
  }
}
assert.match(engine, /const trims = requestedLoudness === "max" \? matchedTrimsDb\(songPeaks, fits\.map\(fit => fit\.filters\), current\.context\.sampleRate\)/, 'Compare matches A and B on the song');
assert.match(engine, /testMode === "open" \|\| personalOnly \? loudnessTarget : fixedReferenceProtocol \? "-16" : "max"/, 'a blind vote always uses it');
assert.match(text('site/lib/embed-audio.ts'), /matchedTrimsDb\(peaks, this\.sides\.map\(side => side\.filters\), this\.ctx\.sampleRate\)/, 'the embed matches its curves on the sound it plays');

// The rule all players share.
assert.equal(loudestGainDb(undefined, eqs.bass, rate, -8), -8, 'a song without measurements plays at the safe level');
assert.equal(loudestGainDb({ peak: 0, below: Array(PEAK_RANGES - 1).fill(0), range: Array(PEAK_RANGES).fill(0), heard: Array(HEARD_BANDS).fill(0) }, [], rate, 0), 0, 'silence is not raised');
assert.equal(loudestGainDb(unpackSongPeaks(Array(PEAK_RANGES * 2 + HEARD_BANDS).fill(-90)), [], rate, 0), 40, 'an almost silent song is raised only so far');
near(loudestGainDb(peaks[1], [], rate, 0), PLAY_CEILING_DB - db(.3), 'a quiet song is raised to the ceiling', .02);
{
  const sides = [{ filters: eqs.headphone, trimDb: -3.2 }, { filters: eqs.dark, trimDb: 0 }], shared = loudestSharedGainDb(peaks[0], sides, rate, -30);
  const tops = sides.map(({ filters, trimDb }) => rendered(songs[0], filters) + trimDb + shared);
  assert.ok(Math.max(...tops) <= -1, `both sides fit under one gain: ${tops}`);
  near(shared, Math.min(...sides.map(({ filters, trimDb }) => loudestGainDb(peaks[0], filters, rate, -30) - trimDb)), 'the side with the higher peak sets it');
}
{
  // The library: matched songs meet at one level. If a version can't get there, all its versions stop at the level it can reach.
  const row = (lufs, index) => ({ lufs, peaks: peaks[index] }), rule = { filters: [], rate, safeDb: 0, eqChangeDb: 0 };
  const loudSong = row(-10, 0), quietSong = row(-30, 1), level = (song, versions, more) => song.lufs + librarySongGainDb({ song, versions, match: true, ...rule, ...more });
  near(level(loudSong, [loudSong]), MATCHED_SONG_LUFS, 'a loud song is brought down to the shared level');
  const reach = -30 + PLAY_CEILING_DB - db(.3); near(level(quietSong, [quietSong]), reach, 'a quiet song goes as far as its peaks allow', .02);
  near(level(loudSong, [loudSong, quietSong]), level(quietSong, [loudSong, quietSong]), 'versions of a song stay equally loud');
  const alone = song => librarySongGainDb({ song, versions: [loudSong, quietSong], match: false, ...rule });
  assert.equal(alone(loudSong), 0, 'without matching, a song near full scale plays as it is'); near(alone(quietSong), PLAY_CEILING_DB - db(.3), 'and a quiet one as loud as it can', .02);
  near(level(loudSong, [loudSong], { filters: eqs.dark, eqChangeDb: -3 }) - 3, MATCHED_SONG_LUFS, 'an EQ that lowers the song is made up for while the peaks allow');
  assert.equal(librarySongGainDb({ song: {}, versions: [], match: true, ...rule, safeDb: -6 }), -6, 'an unknown song plays at the safe level');
}

{
  // The compressor that guards the ceiling adds level by itself: 0.6 of what it takes off full scale (Web Audio API, DynamicsCompressorNode).
  const guard = ceilingGuard({ createDynamicsCompressor: () => Object.fromEntries(['threshold', 'knee', 'ratio', 'attack', 'release'].map(name => [name, { value: 0 }])) });
  const { threshold, knee, ratio } = guard.node; assert.deepEqual([threshold.value, knee.value], [PLAY_CEILING_DB, 0]);
  near(guard.addsDb, .6 * -(threshold.value + (0 - threshold.value) / ratio.value), 'its own gain is left out of the level');
  // A narrow boost on a note of the song passes the expected peak, so Advanced Tuning plays through the guard as well.
  const tuning = text('site/app/preference-tuning/editor.tsx');
  assert.match(tuning, /volumeGain\.connect\(guard\.node\)\.connect\(guardLevel\)\.connect\(earStage\(context, "polarity", context\.destination\)\.input\)/, 'nothing in Advanced Tuning reaches the speakers past the guard');
  assert.match(tuning, /guardLevel\.gain\.value = 10 \*\* \(-guard\.addsDb \/ 20\)/, 'a sound that fits keeps its level');
}

{
  // The site's loudness meter against the filters printed in ITU-R BS.1770, in both forms: Web Audio and the A/B EQs worker.
  const loud = await import('../../../site/lib/loudness.ts'), { earWeight } = await import('../../../site/lib/passage-loudness.ts'), { eqCoefficients } = await import('../../../site/lib/blind-eq.ts');
  const power = ({ feedforward: b, feedback: a }, hz, fs) => { const w = 2 * Math.PI * hz / fs, size = c => (c[0] + c[1] * Math.cos(w) + c[2] * Math.cos(2 * w)) ** 2 + (c[1] * Math.sin(w) + c[2] * Math.sin(2 * w)) ** 2; return size(b) / size(a); };
  const nodes = [], made = type => { const node = { type, frequency: {}, gain: {}, Q: {}, connect() {} }; nodes.push(node); return node; };
  loud.connectLoudnessWeighting({ createBiquadFilter: () => made() }, { connect() {} });
  const [shelf, cut] = nodes; assert.deepEqual([shelf.type, cut.type], ['highshelf', 'highpass']);
  // Web Audio's own formulas: a shelf has slope 1, and the Q of a high-pass is in dB.
  const lowCut = fs => { const w = 2 * Math.PI * cut.frequency.value / fs, c = Math.cos(w), wide = Math.sin(w) / (2 * 10 ** (cut.Q.value / 20)); return { feedforward: [(1 + c) / 2, -1 - c, (1 + c) / 2], feedback: [1 + wide, -2 * c, 1 - wide] }; };
  const tones = [20, 30, 40, 60, 100, 200, 500, 1000, 1500, 2000, 3000, 5000, 10000, 16000];
  for (const fs of [44100, 48000, 96000]) {
    const off = hz => 10 * Math.log10(power(eqCoefficients({ type: 'HSC', hz: shelf.frequency.value, q: Math.SQRT1_2, gain: shelf.gain.value }, fs), hz, fs) * power(lowCut(fs), hz, fs) / earWeight(hz, fs));
    // The same small offset everywhere never changes how two sides compare, so the shape is held more tightly than the level.
    near(off(1000), 0, `the meter's level at ${fs}`, .06); for (const hz of tones) near(off(hz), off(1000), `the meter follows the standard at ${hz} Hz, ${fs}`, .005);
  }
  const replies = []; globalThis.self = { postMessage: value => replies.push(value) }; await import('../../../site/app/eq-compare/levels.worker.ts');
  for (const hz of [30, 60, 1000, 1500, 5000]) {
    const tone = Float32Array.from({ length: 2 * rate }, (_, i) => .1 * Math.sin(2 * Math.PI * hz * i / rate));
    globalThis.self.onmessage({ data: { preset: { name: 'flat', channels: [0, 1].map(() => ({ preampDb: 0, filters: [] })) }, rate, input: [tone, tone.slice()], last: true } });
    near(replies.at(-1).loudness, -.691 + 10 * Math.log10(.01 * earWeight(hz, rate)), `the A/B EQs worker follows the standard at ${hz} Hz`, .06);
  }
  delete globalThis.self;
}

{
  // A ranked vote says which version of the match it used. Votes matched with the first version still count.
  const { cleanPassageLevelMatch, PASSAGE_LEVEL_MATCH_METHOD } = await import('../../../site/lib/listening-protocol.ts'), match = { start: 1, end: 6, differenceLu: .01 };
  assert.equal(PASSAGE_LEVEL_MATCH_METHOD, 'passage-lufs-v2');
  for (const method of ['passage-lufs-v1', 'passage-lufs-v2']) assert.deepEqual(cleanPassageLevelMatch({ method, ...match }), { method, ...match });
  assert.equal(cleanPassageLevelMatch({ method: 'passage-lufs-v3', ...match }), null);
}

// The recordings measured ahead of time: every one the site plays, with numbers that belong to a real song.
const stored = JSON.parse(text('site/data/song-peaks.json')), manifest = JSON.parse(text('site/data/listening-pool-audio-manifest.json'));
const packets = JSON.parse(text('site/data/listen-packets.json'));
const { listenMp3, listenStreamUrl } = await import('../../../site/lib/listening-audio.ts');
const { preferPacketScan } = await import('../../../site/lib/listen-headroom-download.ts');
const sources = JSON.parse(text('site/data/listening-source-details.json')).recordings;
const packetKey = hash => Buffer.from(hash, 'hex').toString('base64');
assert.deepEqual(Object.keys(packets).sort(), Object.values(manifest).map(item => packetKey(item.sha256)).sort(),
  'run scripts/prepare-listen-packets.mjs after replacing the recordings');
assert.deepEqual(Object.keys(stored).sort(), Object.keys(manifest).sort(), 'run scripts/prepare-song-peaks.mjs after changing the recordings');
const originalWidth = PEAK_RANGES * 2 + HEARD_BANDS;
for (const [id, row] of Object.entries(stored)) {
  assert.ok(row.length === originalWidth + 2 && Math.max(...row.slice(PEAK_RANGES * 2, originalWidth)) === 0 &&
    row.slice(0, originalWidth + 1).every(value => Number.isFinite(value) && value >= -120 && value < 12), id);
  const measured = unpackSongPeaks(row), original = unpackSongPeaks(row.slice(0, originalWidth));
  const { peak, below, range, truePeak48 } = measured;
  assert.ok(Number.isSafeInteger(measured.frames48) && measured.frames48 > 0);
  const entry = packets[packetKey(manifest[id].sha256)];
  assert.ok(Math.abs(measured.frames48 - entry.samples * 48000 / entry.rate) <= 1, id);
  const payload = listenMp3(manifest[id].sha256), url = '/api/listening-audio/' + id;
  assert.equal(listenStreamUrl(url, manifest[id].sha256), payload ? url + '?listen=mp3' : url);
  if (payload) {
    assert.equal(entry.codec, 'mp3');
    assert.match(payload.sha256, /^[a-f0-9]{64}$/);
    assert.ok(payload.offset > 0 && payload.sha256 !== manifest[id].sha256);
  }
  assert.equal(entry.bytes, manifest[id].bytes - (payload?.offset ?? 0));
  const cuts = entry.cutsKiB.map(n => n * 1024);
  if (entry.samples / entry.rate >= 10) assert.ok(cuts.length && cuts[0] < 4194304, id + ' has an early verification point');
  if (entry.codec === 'flac') assert.equal(entry.table, undefined, 'read verified FLAC boundaries on the device');
  const blocks = Math.ceil(entry.bytes / 4194304) + cuts.length;
  assert.equal(Buffer.from(entry.hashes, 'base64').length, blocks === 1 ? 0 : 32 * blocks);
  assert.ok(cuts.every((end, i) => end > (cuts[i - 1] ?? 0) && end < entry.bytes &&
    end % 4194304 !== 0 && end % (end <= 1048576 ? 65536 : end <= 4194304 ? 131072 : 524288) === 0), id);
  assert.ok(entry.start >= 0 && (entry.tail ?? 0) >= 0 && entry.start < entry.bytes - (entry.tail ?? 0) && entry.bytes <= 100 * 2 ** 20);
  for (const clock of [44100, 48000, 96000]) {
    const duration = entry.samples / entry.rate, bitrate = sources[id].bitrate;
    for (const mobile of [true, false]) {
      const fits = (duration + .25) * clock * 8 <= (mobile ? 24 : 128) * 2 ** 20 && entry.bytes <= 24 * 2 ** 20;
      assert.ok(fits || preferPacketScan(duration, clock, bitrate, mobile), id + ' must have a bounded path');
    }
  }
  assert.equal(unpackSongPeaks(row.slice(0, -1)).truePeak48, truePeak48, 'older peak measurements still load');
  assert.ok(peak > .05 && Math.max(...below) <= peak * 2 && below[0] === range[0], `${id}: the ranges fit the song`);
  assert.ok(db(truePeak48) >= db(peak) - .100001, 'allow for upward rounding of sample peaks');
  assert.deepEqual(measured.heard, original.heard, 'the extra values are outside the loudness bands');
  for (const filters of [[], eqs.narrow, eqs.headphone]) {
    assert.ok(loudestGainDb(measured, filters, rate, -12) <= loudestGainDb(original, filters, rate, -12) + 1e-9, 'source data alone cannot raise gain');
  }
  assert.ok(db(truePeak48) + loudestGainDb(measured, [], rate, 0) <= PLAY_CEILING_DB + 1e-8, 'a hot original can go below the fallback');
}
packSongPeaks(unpackSongPeaks(Object.values(stored)[0])).forEach((value, index) => { const kept = Object.values(stored)[0][index]; assert.ok(index < PEAK_RANGES * 2 || index === originalWidth ? value >= kept - 1e-9 && value <= kept + .1 + 1e-9 : value === kept, 'packing never makes a song look quieter'); });
assert.throws(() => unpackSongPeaks([...Object.values(stored)[0].slice(0, originalWidth), NaN]), /Invalid recording peak/);
assert.throws(() => unpackSongPeaks([...Object.values(stored)[0].slice(0, -1), 10.5]), /Invalid recording length/);
const { curatedSongPeaks } = await import('../../../site/lib/curated-song-peaks.ts'), first = Object.keys(stored)[0];
assert.deepEqual(curatedSongPeaks(`/api/listening-audio/${first}`), unpackSongPeaks(stored[first])); assert.equal(curatedSongPeaks('blob:own-song'), undefined); assert.equal(curatedSongPeaks(undefined), undefined);

// Where volumes start. Full volume is now as loud as a song can go, so music starts in the middle, and test tones stay low.
assert.equal(START_VOLUME, .5);
for (const file of ['components/jukebox', 'components/use-music-engine', 'components/embed-shootout', 'app/eq-compare/page', 'app/preference-tuning/editor', 'app/preference-tuning/guided/guided-tuning'])
  assert.match(text(`site/${file}.tsx`), /\[volume, ?setVolume\] ?= ?useState\(START_VOLUME\)/, `${file} starts in the middle`);
assert.match(text('site/components/blind-eq-listener.tsx'), /initialVolume = START_VOLUME/); assert.match(text('site/components/generated-eq-comparison.tsx'), /useRef\(START_VOLUME\)|useState\(START_VOLUME\)/);
assert.match(text('site/app/ear-tuning/page.tsx'), /INITIAL_LISTENING_LEVEL = \.10;/);
console.log(`PASS play level: ${Object.keys(eqs).length} EQs on ${songs.length} synthetic songs stay clear of full scale, ${(louder / (songs.length * Object.keys(eqs).length)).toFixed(1)} dB louder on average than the safe level; ${Object.keys(stored).length} measured recordings`);
