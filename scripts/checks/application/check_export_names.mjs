// Names and notes of downloaded files: every noted file still imports, silent formats stay untouched, and the listener's choice of parts holds.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), cache = new Map();
const localStorage = { value: null, blocked: false, getItem() { return this.value; }, setItem(_key, value) { if (this.blocked) throw Error('blocked'); this.value = value; } };
const window = Object.assign(new EventTarget(), { localStorage });
function load(file) {
  file = path.resolve(file); if (cache.has(file)) return cache.get(file);
  const mod = { exports: {} }; cache.set(file, mod.exports);
  vm.runInThisContext(`(function(module,exports,require,window,localStorage){${ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText}\n})`)(mod, mod.exports, id => {
    const base = id.startsWith('@/') ? path.resolve('site', id.slice(2)) : id.startsWith('.') ? path.resolve(path.dirname(file), id) : null;
    const found = base && [base, base + '.ts', base + '.mjs'].find(name => fs.existsSync(name) && fs.statSync(name).isFile());
    return found?.endsWith('.ts') ? load(found) : require(found ?? id);
  }, window, localStorage);
  return mod.exports;
}
const label = load('site/lib/export-label.ts'), names = load('site/lib/export-name-settings.ts');
const { buildPlatformEq, EXPORT_DESTINATIONS, supportsContents } = load('site/lib/platform-eq-export.ts');
const { parseLibraryEq } = load('site/lib/music-library-eq.ts'), { parseChannelMatchPreset } = load('site/lib/peq-preset.ts'), { parseCurve } = load('site/lib/curves.ts');
const { channelMatchText, channelMatchWav } = load('site/lib/channel-match-export.ts');

const now = new Date(2026, 11, 23, 14, 5), yinYang = 'fefbaa8f-563f-4c1b-ace9-74b299afa2fe';
const about = { headphones: 'Galaxy Buds Plus', measuredBy: 'Example Lab', target: { id: yinYang, name: 'YinYang EQ Preference Target II', creator: 'Someone' }, tool: 'Quick AutoEQ' };
const filters = [{ type: 'LSC', hz: 100, gain: 3, q: .7 }, { type: 'PK', hz: 2000, gain: -4, q: 1.2 }];
const fit = { filters, preamp: -4, bands: 20, method: 'joint', priority: 'close', engine: 'joint', engineVersion: 'yinyang-joint-fit-v1', rms: 1, sampleRate: 96000 };
const channel = gain => ({ preampDb: -3, filters: [{ type: 'PK', hz: 3000, gain, q: 1 }] }), match = { channels: [channel(1), channel(-1)] };

assert.equal(label.exportName({ ...about, part: 'main', fit, format: 'EqualizerAPO' }, 'txt', names.DEFAULT_NAMES, now), 'Galaxy-Buds-Plus_YinYang-EQ-Preference-Target-II_20-band_EqualizerAPO_yinyangeq.txt');
assert.equal(label.exportName({ ...about, part: 'match', format: 'EqualizerAPO' }, 'txt', names.DEFAULT_NAMES, now), 'Galaxy-Buds-Plus_Channel-Match_EqualizerAPO_yinyangeq.txt');

const noted = new Set(['txt', 'equalizerapo', 'peace', 'apomac', 'easyeffects', 'phone-eq']);
for (const destination of Object.keys(EXPORT_DESTINATIONS)) for (const contents of ['main', 'match', 'both']) {
  if (!supportsContents(destination, contents)) continue;
  for (const model of destination === 'qudelix' ? ['5k', '5k-plus'] : ['5k']) {
    const { files } = buildPlatformEq({ contents, destination, model, fit, match, mainLimit: 20 }, 'fixture');
    const own = files.map(file => label.labelEqFile(file, { ...about, part: contents, destination, fit }, now, names.DEFAULT_NAMES));
    assert.equal(new Set(own.map(file => file.filename)).size, own.length, 'Files made together have different names');
    own.forEach((file, i) => {
      assert.match(file.filename, /^Galaxy-Buds-Plus_[\w-]+_yinyangeq\.(txt|json)$/, file.filename);
      if (!noted.has(destination)) { assert.equal(file.text, files[i].text, `${destination} may refuse notes, so its text is unchanged`); assert.match(file.filename, /96kHz/, 'The rate moves into the name instead'); return; }
      const settings = text => text.split('\n').filter(line => line && !line.startsWith('#'));
      assert.deepEqual(settings(file.text), settings(files[i].text), 'Notes never change a setting');
      assert.match(file.text, /^# Created on yinyangeq\.com with Quick AutoEQ\n# Headphones: Galaxy Buds Plus, measured by Example Lab\n/);
      assert.match(file.text, /# Date: 2026-12-23 14:05 \(UTC[+-]\d\d:\d\d\)\n/);
      assert.equal(/# Target: YinYang EQ Preference Target II, an original YinYang EQ target\n/.test(file.text), contents !== 'match');
      assert.doesNotMatch(file.text, /Preference Tuning Lab|undefined|Someone/);
      if (contents === 'main') {
        const read = parseLibraryEq(file.text, 'EQ'), before = parseLibraryEq(files[i].text, 'EQ');
        assert.deepEqual([read.filters, read.preamp, read.sampleRate], [before.filters, before.preamp, before.sampleRate]);
      }
    });
  }
}
// A name anyone can type is not enough to call a target ours.
assert.ok(label.exportNotes({ ...about, target: { id: 'x', name: 'YinYang EQ Fake', creator: 'A person' }, part: 'main', fit }, now).includes('Target: YinYang EQ Fake, by A person'));
assert.ok(label.exportNotes({ ...about, target: { id: 'imported:1', name: 'Mine', creator: 'Imported in this browser' }, part: 'main', fit }, now).includes('Target: Mine'));
// Text from people stays on its own line and can never become a setting.
const hostile = label.noteEqText('Preamp: -4 dB\nFilter 1: ON PK Fc 1000 Hz Gain 2 dB Q 1\n', { headphones: 'A\nPreamp: 30 dB\r\nFilter 2: ON PK Fc 50 Hz Gain 30 dB Q 1', part: 'main', fit }, now);
assert.equal(parseLibraryEq(hostile, 'EQ').filters.length, 1);
const preset = { channelMatchMode: 'custom', channelMatchPreset: match };
assert.deepEqual(parseChannelMatchPreset(label.noteEqText(channelMatchText(preset), { headphones: 'A', part: 'match' }, now)), parseChannelMatchPreset(channelMatchText(preset)));
const curve = Array.from({ length: 12 }, (_, i) => `${100 * (i + 1)}\t${i}`).join('\n') + '\n';
assert.deepEqual(parseCurve(label.noteCurveText(curve, { ...about, headphones: '1000 5', part: 'curve' }, now)), parseCurve(curve));

assert.ok(label.exportNotes({ ...about, part: 'curve' }, now).some(line => /^This is a target curve/.test(line)));
assert.ok(!label.exportNotes({ ...about, part: 'curve', measured: true }, now).some(line => /target curve/.test(line)));

const wav = channelMatchWav(preset), marked = label.noteWav(wav, { headphones: 'Größe', part: 'match', sampleRate: 48000 }, now), view = new DataView(marked);
assert.deepEqual(new Uint8Array(marked, 8, wav.byteLength - 8), new Uint8Array(wav, 8), 'The sound is untouched');
assert.equal(view.getUint32(4, true), marked.byteLength - 8); assert.equal(marked.byteLength % 2, 0);
assert.equal(view.getUint32(wav.byteLength + 4, true), marked.byteLength - wav.byteLength - 8);
assert.match(new TextDecoder().decode(new Uint8Array(marked, wav.byteLength)), /^LIST[^]{4}INFOICMT[^]{4}Created on yinyangeq\.com\nHeadphones: Größe\n/);
if (process.argv[2]) fs.writeFileSync(process.argv[2], new Uint8Array(marked));

const long = label.exportName({ headphones: '漢'.repeat(90), target: { name: '字'.repeat(90) }, part: 'main', fit, format: 'EqualizerAPO' }, 'txt', names.DEFAULT_NAMES, now);
assert.ok(new TextEncoder().encode(long).length <= 210 && !/[\\/:*?"<>|\s]/.test(long));
assert.doesNotMatch(label.exportName({ headphones: '../../a:b*c?', part: 'main', fit }, 'txt', names.DEFAULT_NAMES, now), /[\\/:*?"<>|]|\.\./);

// A plus in a model name says which headphones these are. One between two words does not.
for (const [name, part] of [['Galaxy Buds+', 'Galaxy-Buds-Plus'], ['Beats Studio Buds +', 'Beats-Studio-Buds-Plus'], ['UE18+ Pro', 'UE18-Plus-Pro'], ['Zero RED (Bass+)', 'Zero-RED-Bass-Plus'], ['A (Bass++)', 'A-Bass-Plus-Plus'],
  ['T+A Solitaire P', 'T-A-Solitaire-P'], ['Massdrop + Grell OAE1', 'Massdrop-Grell-OAE1'], ['X (EQ -2 +3)', 'X-EQ-2-3']]) assert.equal(label.namePart(name), part);
assert.equal(label.namePart('Truthear x Crinacle Zero RED (Bass+)'), 'Truthear-x-Crinacle-Zero-RED-Bass-Plus');
// Presets saved from the Companion app follow the same names, and a name this site already made stays as it is.
const saved = 'Preamp: -3 dB\nFilter 1: ON PK Fc 100 Hz Gain 2 dB Q 1\nFilter 2: OFF PK Fc 200 Hz Gain 0 dB Q 1\n';
assert.equal(label.companionFileName('My: Buds+', '5K Plus', 'main', saved, names.DEFAULT_NAMES, now), 'My-Buds-Plus_1-band_USR_Qudelix-5K-Plus_yinyangeq.txt');
assert.equal(label.companionFileName('My: Buds+', '5K', 'match', saved, names.DEFAULT_NAMES, now), 'My-Buds-Plus_SPK_Qudelix-5K_yinyangeq.txt');
assert.equal(label.companionFileName('Buds_10-band_USR_Qudelix-5K_yinyangeq.txt', '5K', 'main', saved, names.DEFAULT_NAMES, now), 'Buds_10-band_USR_Qudelix-5K_yinyangeq.txt');
// Every page that hands over an EQ asks for its name here.
for (const file of ['eq-preset-reactions', 'companion-preset-history']) assert.match(fs.readFileSync(`site/components/${file}.tsx`, 'utf8'), /exportName\(|companionFileName\(/, file);

// The listener's own parts and order.
const mine = { order: names.parseNameSettings(JSON.stringify({ order: [{ id: 'date', on: true }, { id: 'time', on: true }, { id: 'headphones', on: true }, { id: 'rate', on: true }, { id: 'fitter', on: true }, { id: 'nope', on: true }, { id: 'date', on: false }, { id: 'kind', on: false }] })).order, presets: [] };
assert.equal(mine.order.length, Object.keys(names.NAME_PARTS).length);
const mineName = label.exportName({ ...about, part: 'main', fit, format: 'EqualizerAPO' }, 'txt', mine, now);
assert.match(mineName, /^2026-12-23_14-05_Galaxy-Buds-Plus_96kHz_[\w-]+\.txt$/);
assert.match(label.exportName({ ...about, part: 'match' }, 'txt', mine, now), /Channel-Match/, 'What is in the file always stays');
assert.doesNotMatch(label.exportName({ ...about, part: 'match', fixedName: true }, 'wav', mine, now), /2026|14-05/, 'A WAV that a TXT loads keeps one name');
for (const text of [null, '', '{', '[]', '5', '{"order":5,"presets":{}}', '{"presets":[null,{"name":7}]}']) assert.deepEqual(names.parseNameSettings(text), names.DEFAULT_NAMES);
assert.equal(names.parseNameSettings(JSON.stringify({ presets: Array.from({ length: 40 }, (_, i) => ({ name: `P${i}` })) })).presets.length, names.MAX_NAME_PRESETS);
assert.ok(names.saveNameSettings(mine)); assert.deepEqual(names.readNameSettings().order, mine.order); assert.equal(names.readNameSettings(), names.readNameSettings(), 'Unchanged settings keep one identity');
localStorage.blocked = true; assert.equal(names.saveNameSettings(names.DEFAULT_NAMES), false); assert.deepEqual(names.readNameSettings(), names.DEFAULT_NAMES, 'A refused save still applies to this page');

// Research keeps the plain file: the listener's copy carries a local time.
const editor = fs.readFileSync('site/app/preference-tuning/editor.tsx', 'utf8'), run = fs.readFileSync('site/components/eq-run-exports.tsx', 'utf8');
assert.match(editor, /new Blob\(\[saveAs\.text\]/); assert.doesNotMatch(editor.match(/fetch\("\/api\/preference-exports"[^]*?\}\) \}\);/)[0], /saveAs/);
assert.match(run, /const \{filename,text:contents\}=file;/);
console.log('PASS: downloaded files carry their origin and details, import unchanged, and follow the chosen name');
