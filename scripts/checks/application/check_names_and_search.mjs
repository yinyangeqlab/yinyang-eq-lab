// Names people give their targets, and the searches on Credits and Audio Fact Checks.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { searchReleases } from '../../../site/lib/release-search.ts';
import { audioFactCards } from '../../../site/lib/audio-fact-tools.mjs';
import { searchAudioFacts } from '../../../site/lib/audio-fact-search.mjs';
import { savedSectionSummary } from '../../../site/lib/saved-section-summary.ts';
import { replacedTargetId, targetDisplayName, trialDisplayLabels } from '../../../site/lib/target-labels.ts';
import { screenTargetName } from '../../../site/lib/target-name-policy.ts';
import { compareTargets } from '../../../site/lib/target-review.ts';

// A target keeps the name its author chose. Only results saved without an ID still use the lab's old endings.
for (const name of ['Harman target MKII', 'Warm target MKI', 'Bass target MKII v2']) assert.equal(targetDisplayName('someone-elses-id', name), name);
assert.equal(targetDisplayName(replacedTargetId, 'x target MKII'), 'YinYang EQ Preference Target II (original)');
assert.equal(targetDisplayName('', 'Lab target MKI'), 'YinYang EQ Preference Target I');
const trial = trialDisplayLabels({ pair: ['a', 'b'], pairNames: ['Warm target MKI', 'B'], winnerId: 'a', winnerName: 'Warm target MKI', loserName: 'B' });
assert.deepEqual([trial.pairNames[0], trial.winnerName], ['Warm target MKI', 'Warm target MKI']);

// Same name: spelling and spaces may differ, signs and letters of any script may not.
const curve = slope => Array.from({ length: 40 }, (_, i) => [20 * 1000 ** (i / 39), slope * i]);
const sameName = (a, b) => compareTargets(a, curve(0), [{ id: 'x', name: b, points: curve(1) }]).some(match => match.kind === 'same name');
for (const [a, b] of [['My Target', 'my-target'], ['Bass −2', 'bass -2'], ['Ｈａｒｍａｎ', 'harman'], ['IEF (2025)', 'ief 2025']]) assert.ok(sameName(a, b), `${a} and ${b}`);
for (const [a, b] of [['Bass +2', 'Bass -2'], ['ハーマン風', '低音強化'], ['!!!', '???']]) assert.ok(!sameName(a, b), `${a} and ${b}`);

// Model numbers are not insults. Disguised words stay blocked, and nicknames, which nobody reviews, are read more strictly.
const blocked = (name, options) => screenTargetName(name, options).blocked;
for (const name of ['FiiO FA9 warm', 'QDC 4SS', 'AKG K 455', 'Target +4 @ 5.5 kHz', 'user_455', 'Bass 7175']) assert.ok(!blocked(name), name);
for (const name of ['f4g', 'sh1t', '5hit', 'b1tch', '@ss', 'a$$', 'f4gg0t', 'n1gg3r', 'f.u.c.k', 'fuck1', 'a55hole']) assert.ok(blocked(name), name);
assert.ok(blocked('n1994', { strict: true }) && !blocked('user_455', { strict: true }));
// Separated letters with digits between them. Numbers alone stay numbers, and a target name with one letter beside a number has a review.
for (const name of ['n_1_g_g_e_r', 'n-1-g-g-a', 'f_4_g', 'k 1 k 3']) assert.ok(blocked(name) && blocked(name, { strict: true }), name);
for (const name of ['s_h_1_t', 'r-4-p-e', 'a_5_5']) assert.ok(blocked(name, { strict: true }), name);
for (const name of ['4_5_5', 'k_7_1', 'user_4_5_5']) assert.ok(!blocked(name, { strict: true }), name);
for (const name of ['Type A 5.5', 'Class A 5 5']) assert.ok(!blocked(name), name);
const catalog = JSON.parse(readFileSync('site/data/peqdb-studio-catalog.json', 'utf8'));
const names = new Set();
(function collect(value) { if (typeof value === 'string') names.add(value); else if (value && typeof value === 'object') Object.values(value).forEach(collect); })(catalog);
const misread = [...names].filter(name => screenTargetName(name).flags.some(flag => flag.form === 'disguised'));
assert.ok(names.size > 4000); assert.deepEqual(misread, [], 'no catalog name is refused for its numbers');

// The fact list stays while a question is being typed.
const question = 'how does a seal';
for (let length = 1; length <= question.length; length++) assert.ok(searchAudioFacts(audioFactCards, question.slice(0, length)).length, `"${question.slice(0, length)}" finds nothing`);
assert.equal(searchAudioFacts(audioFactCards, question).length, 1);
assert.equal(searchAudioFacts(audioFactCards, 'nonexistent xylophone').length, 0);

// Release history: "update 7" is one update, a number alone is also a coupler, a standard or a limit.
const notes = [[286, 'Louder playback', ['Follows BS.1770']], [191, 'Guides', ['The 711 coupler', 'Fixed in update286']], [28, 'Limit 2860', []]].map(([update, title, changes]) => ({ update, title, changes, date: '2026-12-01' }));
const found = query => searchReleases(notes, query).map(entry => entry.update);
for (const [query, updates] of [['', [286, 191, 28]], ['update 286', [286]], ['Update286', [286]], ['286', [286, 191]], ['711', [191]], ['1770', [286]], ['711 coupler', [191]], ['99', []], ['update 99', []], ['louder bs', [286]]]) assert.deepEqual(found(query), updates, query);

// Saved copies: a vote names its song, settings are not counted as entries.
assert.deepEqual(savedSectionSummary('{"https://example.org/a/My%20Song.mp3":"keep"}').entries, ['My Song.mp3: keep']);
assert.deepEqual(savedSectionSummary('{"settings":{},"selected":"abc"}', 'personal-tuning-v1'), { description: 'Settings for this section.', entries: [] });
console.log(`PASS names and search: own target names kept, same-name check, name filter over ${names.size} catalog texts, fact search letter by letter, release search, saved copies.`);
