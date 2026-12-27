// How loud the players go: the peak limit against rendered audio, equal loudness for A and B, the shared rule every player uses,
// the measured recordings
// and where each volume starts. Synthetic signals and EQs only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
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
  assert.match(tuning, /volumeGain\.connect\(guard\.node\)\.connect\(guardLevel\)\.connect\(context\.destination\)/, 'nothing in Advanced Tuning reaches the speakers past the guard');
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
assert.deepEqual(Object.keys(stored).sort(), Object.keys(manifest).sort(), 'run scripts/prepare-song-peaks.mjs after changing the recordings');
for (const [id, row] of Object.entries(stored)) {
  assert.ok(row.length === PEAK_RANGES * 2 + HEARD_BANDS && Math.max(...row.slice(PEAK_RANGES * 2)) === 0 && row.every(value => Number.isFinite(value) && value >= -120 && value < 12), id);
  const { peak, below, range } = unpackSongPeaks(row);
  assert.ok(peak > .05 && Math.max(...below) <= peak * 2 && below[0] === range[0], `${id}: the ranges fit the song`);
}
packSongPeaks(unpackSongPeaks(Object.values(stored)[0])).forEach((value, index) => { const kept = Object.values(stored)[0][index]; assert.ok(index < PEAK_RANGES * 2 ? value >= kept - 1e-9 && value <= kept + .1 + 1e-9 : value === kept, 'packing never makes a song look quieter'); });
const { curatedSongPeaks } = await import('../../../site/lib/curated-song-peaks.ts'), first = Object.keys(stored)[0];
assert.deepEqual(curatedSongPeaks(`/api/listening-audio/${first}`), unpackSongPeaks(stored[first])); assert.equal(curatedSongPeaks('blob:own-song'), undefined); assert.equal(curatedSongPeaks(undefined), undefined);

// Where volumes start. Full volume is now as loud as a song can go, so music starts in the middle, and test tones stay low.
assert.equal(START_VOLUME, .5);
for (const file of ['components/jukebox', 'components/use-music-engine', 'components/embed-shootout', 'app/eq-compare/page', 'app/preference-tuning/editor', 'app/preference-tuning/guided/guided-tuning'])
  assert.match(text(`site/${file}.tsx`), /\[volume, ?setVolume\] ?= ?useState\(START_VOLUME\)/, `${file} starts in the middle`);
assert.match(text('site/components/blind-eq-listener.tsx'), /initialVolume = START_VOLUME/); assert.match(text('site/components/generated-eq-comparison.tsx'), /useRef\(START_VOLUME\)|useState\(START_VOLUME\)/);
assert.match(text('site/app/ear-tuning/page.tsx'), /INITIAL_LISTENING_LEVEL = \.10;/);
console.log(`PASS play level: ${Object.keys(eqs).length} EQs on ${songs.length} synthetic songs stay clear of full scale, ${(louder / (songs.length * Object.keys(eqs).length)).toFixed(1)} dB louder on average than the safe level; ${Object.keys(stored).length} measured recordings`);
