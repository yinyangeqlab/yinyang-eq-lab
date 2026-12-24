import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
import { createRequire, registerHooks } from 'node:module';
import { renderToStaticMarkup } from 'react-dom/server';
import { captureAccountValues } from '../../../site/lib/account-sync.mjs';
import * as presetLimits from '../../../site/lib/peq-preset.ts';

registerHooks({ resolve(specifier, context, next) { return next(/^\.\.?\//.test(specifier) && !/\.[a-z]+$/.test(specifier) ? `${specifier}.ts` : specifier, context); } });
const source = readFileSync(new URL('../../../site/lib/blind-eq.ts', import.meta.url), 'utf8');
const javascript = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText
  .replace('"./peq-preset"', JSON.stringify(new URL('../../../site/lib/peq-preset.ts', import.meta.url).href))
  .replace('"./song-peaks"', JSON.stringify(new URL('../../../site/lib/song-peaks.ts', import.meta.url).href));
const { parseEqPresetText: parse, validateEqPreset, loadSavedEqPair, eqCoefficients, comparisonGains, createBlindSession, recordBlindRound, revealBlindSession } = await import('data:text/javascript;base64,' + Buffer.from(javascript).toString('base64'));
let assertions = 0;
const check = (condition, message) => { assert.ok(condition, message); assertions++; };
const rejects = (operation, pattern) => { assert.throws(operation, pattern); assertions++; };

const txt = '# Synthetic preset\nPreamp: -6 dB\nFilter 1: ON PK Fc 1000 Hz Gain 4 dB Q 2\nFilter 2: ON LSC Fc 100 Hz Gain -2 dB Q 0.7\nFilter 3: ON HSC Fc 8000 Hz Gain 1 dB Q 0.6';
const mono = parse(txt, 'Synthetic one');
check(mono.channels.every(c => c.filters.length === 3 && c.preampDb === -6), 'APO and Peace TXT copied to both channels');
check(mono.channels[0].filters[0].q === 2, 'Q is read from the correct capture');
const broad = parse('Preamp: -8.5 dB\nFilter 1: ON PK Fc 18000 Hz Gain -1 dB Q 0.074123', 'Broad synthetic filter');
check(broad.channels.every(channel => channel.preampDb === -8.5 && channel.filters[0].q === 0.074123), 'Wide peak imports preserve Q and preamp in both channels');
check(parse('Filter 1: ON PK Fc 8000 Hz Gain 2 dB Q 0.01', 'Minimum Q').channels[0].filters[0].q === 0.01, 'Minimum supported Q can be imported');
mono.channels[0].filters[0].gain = 3;
check(mono.channels[1].filters[0].gain === 4, 'Left and Right do not share mutable filters');
const stereo = parse('CH: 0\nTYPE: PEQ\nPreamp: -2 dB\nFilter 1: ON PK Fc 70 Hz Gain 1 dB Q 1\nCH: 1\nTYPE: PEQ\nPreamp: -3 dB\nFilter 1: ON HSC Fc 4000 Hz Gain -2 dB Q 0.9', 'Synthetic two');
check(stereo.channels[0].filters[0].hz === 70 && stereo.channels[1].filters[0].type === 'HSC', 'Qudelix / PEQdB stereo channels remain distinct');
check(stereo.channels[0].preampDb === -2 && stereo.channels[1].preampDb === -3, 'Separate stereo preamps preserved');
const scoped = parse('\ufeffPreamp: -1 dB\r\nChannel: L\r\nPreamp: -2 dB\nFilter: ON PEQ Fc 200 Hz Gain +.5 dB Q .8 # inline comment\nChannel: R\nFilter 1: ON HS Fc 9000 Hz Gain -1 dB\nFilter 3: OFF NOT_SUPPORTED', 'Scoped');
check(scoped.channels[0].preampDb === -3 && scoped.channels[1].preampDb === -1, 'APO preamp directives sum only on selected channels');
check(scoped.channels[0].filters[0].gain === .5 && scoped.channels[1].filters[0].q === Math.SQRT1_2, 'BOM, CRLF, decimals, aliases, default shelf Q, disabled filters');
for (const text of ['GraphicEQ: 20 0; 100 2', 'Include: private.txt', 'Convolution: impulse.wav', 'Device: Speakers', 'Filter: ON PK Fc 100 Hz Gain 2 dB', 'Filter: ON LSC 12 dB Fc 100 Hz Gain 3 dB', 'Filter: ON LS 6dB Fc 100 Hz Gain 3 dB', 'Filter: ON PK Fc 100 Hz Gain 2 dB BW Oct 1', '[Frequencies]\nFrequency1=100', 'garbage', 'CH: 0\nPreamp: 0 dB', 'CH: 0\nChannel: R\nPreamp: 0 dB\nCH: 1\nPreamp: 0 dB']) rejects(() => parse(text, 'Bad'), /Unsupported|Q value|both CH|mix/);
for (const field of [{ hz: NaN }, { hz: 0 }, { hz: 24001 }, { gain: 31 }, { gain: Infinity }, { q: 0 }, { q: .009 }, { q: 21 }, { type: 'NO' }]) {
  const preset = structuredClone(mono); Object.assign(preset.channels[0].filters[0], field);
  rejects(() => validateEqPreset(preset), /Each filter/);
}
rejects(() => parse(txt.repeat(3000), 'Big'), /200 KB/);
rejects(() => parse('Preamp: 41 dB', 'Bad'), /Preamp/);
rejects(() => parse('Preamp: 30 dB\nPreamp: 30 dB', 'Bad'), /Preamp/);
rejects(() => parse(txt, ''), /name/);
rejects(() => parse(Array.from({ length: 41 }, () => 'Filter: ON PK Fc 100 Hz Gain 0 dB Q 1').join('\n'), 'Too many'), /40/);
check(parse('Preamp: 0 dB', 'Flat').channels.every(c => c.filters.length === 0), 'Flat reference supported');

const saved = [
  { id: 'c + %', name: 'Forty filters', preamp: -60, filters: Array.from({length:40}, () => ({ hz: 100, gain: -2, q: .7 })) },
  { id: 'second', name: 'Other pair', preamp: -11.6, filters: [{ type:'HSC', hz: 8000, gain: 1, q: .8 }], channelMatch: {} },
];
const pair = loadSavedEqPair('#saved-eq=c+%2B+%25&saved-eq=second', saved);
check(pair.presets[0].channels.every(channel => channel.filters.length === 40 && channel.preampDb === -60), 'Blind setup accepts the full Saved EQ limits');
check(pair.presets[1].channels.every(channel => channel.preampDb === -11.6 && channel.filters[0].type === 'HSC') && pair.includesChannelCorrection, 'Saved playback filters and preamp are preserved while channel correction is disclosed');
pair.presets[0].channels[0].filters[0].gain = 2;
check(saved[0].filters[0].gain === -2 && pair.presets[0].channels[1].filters[0].gain === -2, 'Session uses a detached copy of both saved chains');
rejects(() => loadSavedEqPair('#saved-eq=second&saved-eq=second', saved), /two different presets/);
rejects(() => loadSavedEqPair('#saved-eq=second&saved-eq=missing', saved), /unavailable/);


function response(filter, frequency, sampleRate = 48000) {
  const { feedforward: b, feedback: a } = eqCoefficients(filter, sampleRate), w = 2 * Math.PI * frequency / sampleRate;
  const real = coefficients => coefficients.reduce((sum, value, index) => sum + value * Math.cos(w * index), 0);
  const imaginary = coefficients => coefficients.reduce((sum, value, index) => sum - value * Math.sin(w * index), 0);
  return 10 * Math.log10((real(b) ** 2 + imaginary(b) ** 2) / (real(a) ** 2 + imaginary(a) ** 2));
}
for (const gain of [-12, 0, 8]) {
  check(Math.abs(response({ type: 'PK', hz: 1000, gain, q: 2 }, 1000) - gain) < 1e-8, 'Peaking center has requested gain');
  check(Math.abs(response({ type: 'LSC', hz: 1000, gain, q: .8 }, 1000) - gain / 2) < 1e-8, 'Low shelf center has half its asymptotic gain');
  check(Math.abs(response({ type: 'HSC', hz: 1000, gain, q: .8 }, 1000) - gain / 2) < 1e-8, 'High shelf center has half its asymptotic gain');
}
check(Math.abs(response({ type: 'LSC', hz: 100, gain: 6, q: .5 }, 200) - response({ type: 'LSC', hz: 100, gain: 6, q: 2 }, 200)) > .5, 'Shelf Q changes response');
rejects(() => eqCoefficients({ type: 'PK', hz: 24000, gain: 0, q: 1 }, 48000), /playback rate/);
for (const match of [true, false]) {
  const stats = [{ level: .2, peak: 2 }, { level: .1, peak: .8 }], gains = comparisonGains(stats, match);
  const ceiling = 10 ** (-1.5 / 20), highest = values => Math.max(...values.map((peak, index) => peak * gains[index]));
  check(Math.abs(highest(stats.map(stat => stat.peak)) - ceiling) < 1e-10, 'The higher peak reaches 1.5 dB below full scale, and no peak passes it');
  if (match) check(Math.abs(stats[0].level * gains[0] - stats[1].level * gains[1]) < 1e-12, 'Rendered levels match');
  else check(gains[0] === gains[1], 'Without matching, preamp level differences preserved');
}
{
  // Quiet passages are raised by one shared gain. A whole song counts at its own peaks, and one that isn't measured is never raised.
  const quiet = [{ level: .02, peak: .1 }, { level: .01, peak: .08 }], ratio = gains => gains[0] / gains[1];
  const passage = comparisonGains(quiet, true), song = comparisonGains(quiet, true, [.4, .3]), unknown = comparisonGains(quiet, true, null);
  check(passage[1] > 1 && song[1] < passage[1] && unknown[1] === 1, 'Raised by the passage, by the whole song, or not at all');
  check([passage, song, unknown].every(gains => Math.abs(ratio(gains) - .5) < 1e-12), 'The sides stay matched at every level');
  check(Math.abs(Math.max(.4 * song[0], .3 * song[1]) - 10 ** (-1.5 / 20)) < 1e-10, 'The whole song stays below the ceiling');
}
rejects(() => comparisonGains([{ level: 0, peak: 0 }, { level: .1, peak: .2 }], true), /silent/);
rejects(() => comparisonGains([{ level: NaN, peak: 0 }, { level: .1, peak: .2 }], true), /invalid/);

const round = { song: 'Synthetic song', artist: 'Fixture', start: 0, seconds: 15, choice: 'A', heard: [5, 5] };
for (const random of [() => 0, () => .99]) {
  let session = createBlindSession([mono, stereo], random), original = structuredClone(session);
  check(JSON.stringify(session.order) === (random() === 0 ? '[0,1]' : '[1,0]'), 'Both A/B assignments reachable');
  rejects(() => revealBlindSession(session), /at least one/);
  rejects(() => recordBlindRound(session, { ...round, heard: [5, 4.99] }), /five seconds/);
  session = recordBlindRound(session, round, () => random() === 0 ? .99 : 0);
  check(JSON.stringify(session.rounds[0].order) === JSON.stringify(original.order), "Each recorded song keeps its actual hidden assignment");
  check(JSON.stringify(session.order) !== JSON.stringify(original.order), "The next song can reverse A/B independently");
  session = recordBlindRound(session, { ...round, song: 'Second', choice: 'tie' });
  session = recordBlindRound(session, { ...round, song: 'Third', choice: 'skip', heard: [0, 0] });
  check(session.rounds.length === 3 && session.rounds.every(round => round.order.length === 2), 'Every song retains its own mapping');
  check(original.rounds.length === 0, 'Recording is immutable');
  session = revealBlindSession(session);
  check(Number.isFinite(Date.parse(session.revealedAt)), "Reveal time is captured before download");
  check(revealBlindSession(session).revealedAt === session.revealedAt, "Repeated reveal retains the original timestamp");
  rejects(() => recordBlindRound(session, round), /already revealed/);
}
const storage = new Map([['private-blind-eq-fixture', JSON.stringify({ presets: [mono, stereo], choices: [round] })]]);
check(!Object.keys(captureAccountValues({ getItem: key => storage.get(key) ?? null })).length, 'Private data is outside Account Sync allowlist');
for (const file of ['site/app/eq-compare/page.tsx', 'site/components/blind-eq-editor.tsx', 'site/lib/blind-eq.ts']) {
  const content = readFileSync(new URL('../../../' + file, import.meta.url), 'utf8');
  check(!/(?:localStorage|sessionStorage)\.(?:setItem|removeItem)|fetch\(/.test(content), `${file} never persists or sends presets/results`);
}
// Curve cards on Compare EQs (owner, 2026-12-12). The curve is the summed filter gain without the preamp, both
// sides share one scale, and nothing about an EQ reaches the card while listening blind.
{
  const curveSource = readFileSync(new URL('../../../site/lib/eq-curve.ts', import.meta.url), 'utf8');
  const curveCode = ts.transpileModule(curveSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText
    .replace('"./peq-preset"', JSON.stringify(new URL('../../../site/lib/peq-preset.ts', import.meta.url).href));
  const { eqCurvePoints, eqCurveSpan, eqCurveChannelsDiffer, eqCurveX } = await import('data:text/javascript;base64,' + Buffer.from(curveCode).toString('base64'));
  const one = (filters, preampDb = 0) => ({ name: 'Synthetic', channels: [{ preampDb, filters }, { preampDb, filters: filters.map(f => ({ ...f })) }] });
  const flat = one([]);
  check(eqCurvePoints(flat, 0).every(([, db]) => db === 0) && eqCurveSpan([flat, null]) === 12, 'An EQ without filters draws a flat line on the default ±12 dB scale');
  const peak = eqCurvePoints(one([{ type: 'PK', hz: 1000, gain: 4, q: 2 }], -6), 0);
  check(Math.abs(peak.find(([hz]) => hz === 1000)[1] - 4) < .01, 'The curve shows the filter gain and leaves out the preamp');
  check(peak[0][0] === 20 && peak.at(-1)[0] === 20000 && peak.every(([hz], i) => !i || hz > peak[i - 1][0]), 'The curve runs from 20 Hz to 20 kHz in order');
  const narrow = one([{ type: 'PK', hz: 6123, gain: -9, q: 20 }]);
  check(Math.abs(Math.min(...eqCurvePoints(narrow, 0).map(([, db]) => db)) + 9) < .01, 'A narrow cut keeps its full depth');
  check(eqCurveSpan([narrow]) === 12 && eqCurveSpan([one([{ type: 'LSC', hz: 100, gain: 13, q: .7 }]), narrow]) === 18, 'Both sides share one scale that grows in 6 dB steps');
  check(eqCurveSpan([one([{ type: 'PK', hz: 1000, gain: 24, q: 1 }, { type: 'PK', hz: 1000, gain: 24, q: 1 }])]) === 30, 'The scale stops at ±30 dB');
  check(!eqCurveChannelsDiffer(flat) && !eqCurveChannelsDiffer(narrow), 'Matching channels draw one line');
  check(eqCurveChannelsDiffer({ name: 'Stereo', channels: [{ preampDb: 0, filters: [{ type: 'PK', hz: 70, gain: 1, q: 1 }] }, { preampDb: 0, filters: [{ type: 'HSC', hz: 4000, gain: -2, q: .9 }] }] }), 'A preset with separate Left and Right filters draws both');
  check(eqCurveX(20) === 0 && Math.abs(eqCurveX(20000) - 1) < 1e-12 && Math.abs(eqCurveX(632.4555320336759) - .5) < 1e-9, 'Frequencies sit on a log axis');
  const comparePage = readFileSync(new URL('../../../site/app/eq-compare/page.tsx', import.meta.url), 'utf8');
  check(comparePage.includes('<EqCurve preset={blind ? undefined : slot?.preset} span={curveSpan} hidden={blind}/>')
    && comparePage.includes('const curveSpan = blind ? 12 : eqCurveSpan(slots.map(slot => slot?.preset));'), 'Listening blind passes no preset and no scale to the curve cards');
  const curveCard = readFileSync(new URL('../../../site/app/eq-compare/eq-curve.tsx', import.meta.url), 'utf8');
  check(curveCard.includes('aria-hidden="true"') && /state === "curve" && <>/.test(curveCard), 'The curve is decorative inside the Listen button and its scale labels appear only with a curve');
}
// Exercise the real import handler and initial form, including automatic opt-in
// to separate preamps only when an imported preset actually needs them.
const editorSource = readFileSync(new URL('../../../site/components/blind-eq-editor.tsx', import.meta.url), 'utf8');
const require = createRequire(import.meta.url), compiledModule = { exports: {} };
const editorCode = ts.transpileModule(editorSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
vm.runInNewContext(editorCode, { module: compiledModule, exports: compiledModule.exports, require: id => id === '@/lib/blind-eq' ? { MAX_BLIND_EQ_FILTERS: 40, MIN_BLIND_EQ_PREAMP: -60, MAX_BLIND_EQ_PREAMP: 40, parseEqPresetText: parse, validateEqPreset } : id === '@/lib/peq-preset' ? presetLimits : require(id) });
const markup = renderToStaticMarkup(require('react').createElement(compiledModule.exports.default, { title: 'Test preset', initialName: 'Synthetic', onChange() {} }));
check(markup.includes('Preamp (dB)') && !markup.includes('Left<!-- --> preamp'), 'One shared preamp field is the initial form');
const restored = renderToStaticMarkup(require('react').createElement(compiledModule.exports.default, { title: 'Restored preset', initialName: 'Unused default', initialPreset: stereo, onChange() {} }));
check(restored.includes(stereo.name) && restored.includes('review or edit the loaded preset') && /Left(?:<!-- -->)? preamp/.test(restored), 'New-session editor restores the saved stereo preset rather than displaying defaults');
check(restored.includes('value="' + stereo.channels[0].preampDb + '"') && restored.includes('value="' + stereo.channels[1].preampDb + '"'), 'Restored channel preamps match the preset used for playback');
const broadMarkup = renderToStaticMarkup(require('react').createElement(compiledModule.exports.default, { title: 'Restored preset', initialName: 'Unused default', initialPreset: broad, onChange() {} }));
check(broadMarkup.includes('min="0.01" max="20" step="any" value="0.074123"'), 'Restored editor preserves wide filter precision');
const ast = ts.createSourceFile('editor.tsx', editorSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX), handlers = new Map();
function visit(node) { if (ts.isFunctionDeclaration(node) && node.name) handlers.set(node.name.text, node.getText(ast)); ts.forEachChild(node, visit); }
visit(ast);
const handlerCode = ts.transpileModule(handlers.get('dirty') + '\n' + handlers.get('rename') + '\n' + handlers.get('upload'), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const state = { name: 'Synthetic import', initialPreset: stereo, validateEqPreset, setName: value => { state.name = value; }, parseEqPresetText: parse, onChange: preset => { state.preset = preset; }, setMessage() {}, setError() {}, setBusy() {}, setRows: value => { state.rows = value; }, setPreamps: value => { state.preamps = value; }, setSeparatePreamps: value => { state.separate = value; } };
const context = vm.createContext(state); vm.runInContext(handlerCode, context);
for (const [text, separate] of [[txt, false], ['CH: 0\nPreamp: -2 dB\nCH: 1\nPreamp: -3 dB', true]]) {
  state.file = { size: text.length, text: async () => text };
  await vm.runInContext('upload(file)', context);
  check(state.separate === separate, 'Import chooses shared versus independent preamps without changing values');
  check(state.preset.channels.every((channel, index) => String(channel.preampDb) === state.preamps[index]), 'Imported preamp values survive form population');
}
state.newName = 'Renamed imported EQ'; vm.runInContext('rename(newName)', context);
check(state.preset.name === state.newName && JSON.stringify(state.preset.channels) === JSON.stringify(stereo.channels), 'Renaming an applied preset keeps it ready and preserves every filter');
state.initialPreset = null; state.preset = null; vm.runInContext('rename("Unapplied draft")', context);
check(state.preset === null, 'Renaming a dirty draft cannot accidentally apply stale settings');
// Verify that the comparison enables shared navigation with the private shell mode.
const shellSource = readFileSync(new URL('../../../site/components/site-chrome.tsx', import.meta.url), 'utf8');
const shellModule = { exports: {} }; let shellPath = '/eq-compare';
const shellCode = ts.transpileModule(shellSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const element = require('react').createElement;
const helpButton = element('button', { 'aria-label': 'Ask for help' }, '?');
const helpPanel = element('section', { id: 'site-help-panel', hidden: true });
function shellRequire(id) {
  if (id === 'next/navigation') return { usePathname: () => shellPath };
  if (id === '@/lib/blind-eq') return { BLIND_EQ_COMPARE_PATH: '/eq-compare' };
  if (id === '@/components/site-help') return { default: ({ children }) => children(helpButton, helpPanel) };
  if (id === '@/components/site-topbar') return { default: ({ helpControl }) => element('header', null, helpControl) };
  if (id.startsWith('@/components/')) return {
    default: ({ children, helpControl, helpPanel, privateComparison }) => element('aside',
      { 'data-site-effect': id, 'data-private-comparison': privateComparison || undefined },
      helpControl && element('header', null, helpControl), helpPanel, children),
  };
  return require(id);
}
vm.runInNewContext(shellCode, { module: shellModule, exports: shellModule.exports, require: shellRequire });
const shellMarkup = () => renderToStaticMarkup(element(shellModule.exports.default, null, element('main', null, 'Private tool')));
const privateMarkup = shellMarkup();
// Site Help can be switched off in site-chrome.tsx (owner decision, December 2, 2026); check whichever state ships.
const helpVisible = /SITE_HELP_VISIBLE = true;/.test(shellSource);
if (helpVisible) {
  check(privateMarkup === '<aside data-site-effect="@/components/app-shell" data-private-comparison="true"><header><button aria-label="Ask for help">?</button></header><section id="site-help-panel" hidden=""></section><main>Private tool</main></aside>', 'Private EQ places one Help control in the header and its panel before the player, without tuning, privacy, service or footer effects');
} else {
  check(privateMarkup === '<aside data-site-effect="@/components/app-shell" data-private-comparison="true"><main>Private tool</main></aside>', 'Private EQ mounts no site help while it is switched off, and no tuning, privacy, service or footer effects');
}
shellPath = '/home'; check(shellMarkup().includes('data-site-effect'), 'Ordinary site routes retain the existing shell and privacy controls');
for (const route of ['/home', '/share-shootout']) {
  shellPath = route;
  const html = shellMarkup();
  if (helpVisible) {
    check(html.split('Ask for help').length === 2, `There is one Help launcher on ${route}`);
    check(html.indexOf('</header>') < html.indexOf('id="site-help-panel"') &&
      html.indexOf('id="site-help-panel"') < html.indexOf('<main>'), `Help expands between the header and page content on ${route}`);
  } else {
    check(!html.includes('Ask for help') && !html.includes('site-help-panel'), `Site Help is hidden on ${route}`);
  }
}
shellPath = '/embed/abc123';
check(shellMarkup() === '<main>Private tool</main>', 'Embeds omit the site header and Help');
console.log(`PASS ${assertions} blind EQ checks: TXT formats, strict validation, stereo routing, shelf math, RMS/headroom, private session lifecycle and Sync exclusion.`);
