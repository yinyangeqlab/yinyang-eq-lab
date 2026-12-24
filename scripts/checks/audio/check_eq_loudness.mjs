// The loudness change shown for every EQ: the music spectrum it uses, both ears, Channel Match, and how it reads. Synthetic EQs only.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(specifier, context, next) { return next(specifier.startsWith('@/') ? new URL(`../../../site/${specifier.slice(2)}.ts`, import.meta.url).href : /^\.\.?\//.test(specifier) && !/\.[a-z]+$/.test(specifier) ? `${specifier}.ts` : specifier, context); } });
const l = await import('../../../site/lib/eq-loudness.ts');
const { MUSIC_RECORDINGS, MUSIC_SPECTRUM } = await import('../../../site/lib/music-spectrum.ts');
const near = (a, b, message, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${message}: ${a} is not ${b}`);
const pk = (hz, gain, q = 1) => ({ type: 'PK', hz, gain, q });

// The spectrum is a set of shares, in order, over the audible range, with most of its weight where music has it.
near(MUSIC_SPECTRUM.reduce((sum, [, share]) => sum + share, 0), 1, 'the shares make a whole', 1e-3);
assert.ok(MUSIC_RECORDINGS > 100 && MUSIC_SPECTRUM.every(([hz, share], i) => share > 0 && hz < 20500 && (!i || hz > MUSIC_SPECTRUM[i - 1][0])));
const between = (from, to) => MUSIC_SPECTRUM.reduce((sum, [hz, share]) => hz >= from && hz < to ? sum + share : sum, 0);
assert.ok(between(60, 5000) > .7 && between(10000, 30000) < .08, 'no recording set leans on the top octave');

// A preamp counts in full. Where the gain sits decides how much it is heard, which the level at 1 kHz can't show.
near(l.eqLoudness([]), 0, 'no EQ changes nothing'); near(l.eqLoudness([{ preampDb: -6, filters: [] }]), -6, 'a preamp counts in full');
const bass = l.eqLoudness([{ preampDb: -6, filters: [pk(80, 6)] }]), top = l.eqLoudness([{ preampDb: -6, filters: [pk(15000, 6)] }]);
assert.ok(bass > -5 && bass < -3.5 && top > -6 && top < -5.7, `bass is heard, the top octave hardly: ${bass}, ${top}`);
near(l.eqLoudness([{ preampDb: -3, filters: [pk(200, 4)] }, { preampDb: 1, filters: [pk(3000, -5)] }]), l.eqLoudness([{ preampDb: -2, filters: [pk(200, 4), pk(3000, -5)] }]), 'stages add up');
// Every gain between two EQs gives a loudness between theirs.
for (let gain = -12, last = -Infinity; gain <= 12; gain++) { const now = l.eqLoudness([{ preampDb: 0, filters: [pk(500, gain)] }]); assert.ok(now > last); last = now; }

// Channel Match: a right side 2 dB quieter brings left down 1 and right up 1, and playback takes 1 dB off both to make room.
const flat = level => [[20, level], [20000, level]], quietRight = { leftPoints: flat(0), rightPoints: flat(0), leftLevelDb: 0, rightLevelDb: -2 };
const matched = l.savedEqLoudness({ filters: [pk(100, 3)], preamp: -4, channelMatch: quietRight }), alone = l.savedEqLoudness({ filters: [pk(100, 3)], preamp: -4 });
near(matched.main, alone.main, 'the Main EQ keeps its own figure'); assert.equal(alone.ears, undefined);
near(matched.ears[0], alone.main - 2, 'left', .01); near(matched.ears[1], alone.main, 'right', .01);
const custom = { channelMatchMode: 'custom', channelMatchPreset: { channels: [{ preampDb: -3, filters: [] }, { preampDb: -1, filters: [] }] } };
const { ears } = l.savedEqLoudness({ filters: [], preamp: 0, channelMatch: custom }); near(ears[0], -3, 'a match file, left', .01); near(ears[1], -1, 'a match file, right', .01);
assert.equal(l.savedEqLoudness({ filters: [], preamp: 0, channelMatch: { leftPoints: flat(0) } }).ears, undefined, 'one side alone is no match');
assert.equal(l.savedEqLoudness({ filters: [pk(23000, 3)], preamp: 0, sampleRate: 44100 }), null, 'a filter that cannot run has no figure');

// Both ears as one figure, and the wording every page shares. A line can't break inside a figure.
const whole = text => text.replaceAll(' ', '\u00a0');
near(l.bothEars([-4, -4]), -4, 'equal ears'); assert.ok(l.bothEars([0, -6]) > -3, 'the louder ear counts for more');
assert.deepEqual([-4.24, 1.96, .04, -.04, 0].map(l.signedDb), ['−4.2 dB', '+2.0 dB', '0.0 dB', '0.0 dB', '0.0 dB'].map(whole));
assert.equal(l.loudnessText([-4.21, -4.19]), whole('−4.2 dB')); assert.equal(l.loudnessText([-4, 1]), `${whole('L −4.0 dB')} · ${whole('R +1.0 dB')}`);
console.log(`PASS EQ loudness: ${MUSIC_SPECTRUM.length} bands from ${MUSIC_RECORDINGS} recordings, preamps, stages, Channel Match, both ears and wording`);
