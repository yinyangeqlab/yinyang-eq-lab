// Curve files as measurement tools and spreadsheets write them. Each format holds the same made-up curve and must read
// as that curve, wherever a file is opened, or say what to export instead. Left and right files must keep the headphone's name.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { all, mount, text } from './workflow-harness.mjs';
registerHooks({ resolve(specifier, context, next) { return next(specifier.startsWith('@/') ? new URL(`../../../site/${specifier.slice(2)}.ts`, import.meta.url).href : /^\.\.?\//.test(specifier) && !/\.[a-z]+$/.test(specifier) ? `${specifier}.ts` : specifier, context); } });
const { curveSideNote, parseCurve } = await import('../../../site/lib/curves.ts');
const { pairedMeasurement, sideLevels } = await import('../../../site/lib/file-measurement.ts');
const { pairSides, readGraphFile } = await import('../../../site/lib/graph-files.ts');
const { curveMeasurement } = await import('../../../site/lib/graph-setup.ts');
const { fileText } = await import('../../../site/lib/file-text.ts');
const { channelMatchIirPreset } = await import('../../../site/lib/channel-match-export.ts');

const grid = Array.from({ length: 240 }, (_, i) => 20 * 1000 ** (i / 239));
const curve = grid.map(hz => [hz, 71 + 6 * Math.sin(Math.log2(hz))]);
const point = value => value.toFixed(2), comma = value => point(value).replace('.', ',');
const rows = (write, points = curve) => points.map(([hz, db]) => write(hz, db)).join('\n');
const open = (name, text) => readGraphFile(`${name.replace(/\W+/g, ' ')}.txt`, new TextEncoder().encode(text));
/** Read by the reader itself and as an opened file: every row is there, at its own frequency and level. */
function readsAs(name, text, points = curve, by = 0.0051) {
  const opened = open(name, text);
  assert.equal(opened.kind, 'curve', name);
  for (const read of [parseCurve(text, false), opened.points]) {
    assert.equal(read.length, points.length, `${name}: every row is read`);
    read.forEach(([hz, db], i) => assert.ok(Math.abs(hz - points[i][0]) <= by && Math.abs(db - points[i][1]) <= by, `${name}: ${hz} Hz at ${db} dB is not ${points[i]}`));
  }
}

// 1. A tab, a semicolon or a space separates the columns, so a comma inside a number is its decimal point.
const decimalCommas = {
  'tabs': rows((hz, db) => `${comma(hz)}\t${comma(db)}`),
  'semicolons': rows((hz, db) => `${comma(hz)};${comma(db)}`),
  'semicolons and spaces': rows((hz, db) => `${comma(hz)} ; ${comma(db)}`),
  'one space': rows((hz, db) => `${comma(hz)} ${comma(db)}`),
  'aligned columns': rows((hz, db) => `  ${comma(hz).padStart(10)}   ${comma(db).padStart(8)}`),
  'a heading and a phase column': `Frequenz;Pegel;Phase\n${rows((hz, db) => `${comma(hz)};${comma(db)};-12,3`)}`,
  'a byte order mark and Windows line ends': `\uFEFF${rows((hz, db) => `${comma(hz)};${comma(db)}`)}`.replaceAll('\n', '\r\n'),
};
for (const [name, text] of Object.entries(decimalCommas)) readsAs(`Decimal commas with ${name}`, text);
// Spreadsheets drop the decimals of a round number, so a row can have a comma in one number only.
const round = curve.map(([hz, db], i) => i % 2 ? [Math.round(hz), db] : [hz, Math.round(db)]).filter(([hz], i, all) => !i || hz > all[i - 1][0]);
const short = value => String(+value.toFixed(2)).replace('.', ',');
for (const separator of ['\t', ';', ' ']) readsAs(`Round numbers with ${JSON.stringify(separator)}`, rows((hz, db) => short(hz) + separator + short(db), round), round);

// 2. Commas alone separate the columns, also next to a trailing semicolon, a unit or a comment. None of these is refused.
const whole = curve.map(([hz, db]) => [Math.round(hz), Math.round(db)]).filter(([hz], i, all) => !i || hz > all[i - 1][0]);
const columns = {
  'plain': [rows((hz, db) => `${point(hz)},${point(db)}`), curve],
  'comma and space': [rows((hz, db) => `${point(hz)}, ${point(db)}`), curve],
  'phase column': [`Frequency,SPL,Phase\n${rows((hz, db) => `${point(hz)},${point(db)},-12.3`)}`, curve],
  'whole numbers': [rows((hz, db) => `${hz},${db}`, whole), whole],
  'four whole columns with names': [`Frequency,SPL,Phase,Coherence\n${rows((hz, db) => `${hz},${db},0,1`, whole)}`, whole],
  'four whole columns with spaces': [rows((hz, db) => `${hz}, ${db}, 0, 1`, whole), whole],
  'four whole columns with names in another language': [`周波数,左,右,平均\n${rows((hz, db) => `${hz},${db},0,1`, whole)}`, whole],
  'four whole columns under a title': [`Frequency response, HD 600, left, right, average\nFrequency,Left,Right,Average\n${rows((hz, db) => `${hz},${db},0,1`, whole)}`, whole],
  'four whole columns with a comma at the end': [`Frequency,Left,Right,Average,\n${rows((hz, db) => `${hz},${db},0,1,`, whole)}`, whole],
  'four whole columns with names and units': [`Frequency,SPL,Phase,Coherence\nHz,dB,deg,\n${rows((hz, db) => `${hz},${db},0,1`, whole)}`, whole],
  'four whole columns with quoted names': [`"Frequency, Hz","SPL, dB","Phase, deg","Coherence"\n${rows((hz, db) => `${hz},${db},0,1`, whole)}`, whole],
  'a third column that is sometimes empty': [rows((hz, db) => `${hz},${db},${hz % 2 ? 5 : ''}`, whole), whole],
  'three whole columns': [rows((hz, db) => `${hz},${db},5`, whole), whole],
  'two more whole columns': [rows((hz, db) => `${point(hz)},${point(db)},0,1`), curve],
  'whole numbers and a semicolon': [rows((hz, db) => `${hz},${db};`, whole), whole],
  'whole numbers and a unit': [rows((hz, db) => `${hz},${db} dB`, whole), whole],
  'spaces around the comma': [rows((hz, db) => `${hz} , ${db}`, whole), whole],
};
for (const [name, [text, points]] of Object.entries(columns)) readsAs(`Comma columns, ${name}`, text, points);

// 2b. Nothing tells 20 Hz at 5 dB from 20.5 Hz at 71.3 dB in 20,5,71,3. A file that somebody opens is refused; a stored one reads as before.
const unclear = {
  'decimal commas': rows((hz, db) => `${comma(hz)},${comma(db)}`),
  'a space after the frequency': rows((hz, db) => `${comma(hz)}, ${comma(db)}`),
  'round numbers without decimals': rows((hz, db) => `${short(hz)},${short(db)}`),
  'levels below zero': rows((hz, db) => `${comma(hz)},${comma(db - 71)}`),
  'a phase column': rows((hz, db) => `${comma(hz)},${comma(db)},-12,3`),
  'names for two columns': `Frequency,SPL\n${rows((hz, db) => `${comma(hz)},${comma(db)}`)}`,
  'names for two columns under a longer title': `HD 600, left, right, average\nFrequency,SPL\n${rows((hz, db) => `${comma(hz)},${comma(db)}`)}`,
  'units': rows((hz, db) => `${comma(hz)} Hz,${comma(db)} dB`),
  'mostly round frequencies': rows((hz, db) => `${short(hz < 100 ? hz : Math.round(hz))},${comma(db)}`),
  'points for thousands': rows((hz, db) => `${comma(hz).replace(/(\d)(\d{3},)/, '$1.$2')},${comma(db)}`),
  'a date above': `2.10.2026 export\n${rows((hz, db) => `${comma(hz)},${comma(db)}`)}`,
  'a semicolon at the end': rows((hz, db) => `${comma(hz)},${comma(db)};`),
  'four whole columns without names': rows((hz, db) => `${hz},${db},0,1`, whole),
};
for (const [name, text] of Object.entries(unclear)) {
  assert.throws(() => open(name, text), /commas in this file could separate columns or mark decimals/, `Unclear commas, ${name}`);
  assert.ok(parseCurve(text, false).length >= 10, `${name}: a stored file opens as before`);
}

// 3. Decimal points with every other separator.
for (const separator of ['\t', ';', '; ', ' ', '   ']) readsAs(`Decimal points with ${JSON.stringify(separator)}`, rows((hz, db) => point(hz) + separator + point(db)));

// 3b. Signs for thousands, quotes, units in every row and old Mac line ends. The frequencies stand in order, which shows what the sign means.
const english = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), german = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const third = curve.map(([hz, db]) => [+hz.toFixed(3), +db.toFixed(3)]), comma3 = value => value.toFixed(3).replace('.', ',');
const kilo = hz => hz < 1000 ? `${point(hz)} Hz` : `${(hz / 1000).toFixed(5)} kHz`;
const written = {
  'thousands commas and tabs': [rows((hz, db) => `${english.format(hz)}\t${point(db)}`), curve],
  'thousands commas and whole numbers': [rows((hz, db) => `${hz.toLocaleString('en-US')};${db}`, whole), whole],
  'thousands points and decimal commas': [rows((hz, db) => `${german.format(hz)};${german.format(db)}`), curve],
  'thousands commas, highest frequency first': [rows((hz, db) => `${english.format(hz)}\t${point(db)}`, curve.toReversed()), curve],
  'quotes': [rows((hz, db) => `"${point(hz)}","${point(db)}"`), curve],
  'quotes and thousands commas': [`"Frequency (Hz)","SPL (dB)"\n${rows((hz, db) => `"${english.format(hz)}","${point(db)}"`)}`, curve],
  'quotes and decimal commas': [rows((hz, db) => `"${comma(hz)}","${comma(db)}"`), curve],
  'three decimals after a comma': [rows((hz, db) => `${comma3(hz)};${comma3(db)}`, third), third],
  'three decimals after a point': [rows((hz, db) => `${hz.toFixed(3)}\t${db.toFixed(3)}`, third), third],
  'units in every row': [rows((hz, db) => `${point(hz)} Hz\t${point(db)} dB`), curve],
  'units without a space and with decimal commas': [rows((hz, db) => `${comma(hz)}Hz;${comma(db)}dB`), curve],
  'Hz below and kHz above 1 kHz': [rows((hz, db) => `${kilo(hz)}, ${point(db)} dB`), curve],
  ...Object.fromEntries([' ', '\u00a0', '\u202f', "'", '’'].flatMap(sign => {
    const spaced = value => point(value).replace(/^(\d+)(\d{3}\.)/, `$1${sign}$2`);
    return [[`${JSON.stringify(sign)} for thousands and decimal commas`, [rows((hz, db) => `${spaced(hz)};${point(db)}`.replaceAll('.', ',')), curve]], [`${JSON.stringify(sign)} for thousands and tabs`, [rows((hz, db) => `${spaced(hz)}\t${point(db)}`), curve]]];
  })),
  'k for thousands': [rows((hz, db) => `${hz < 1000 ? point(hz) : `${(hz / 1000).toFixed(5)}k`}\t${point(db)}`), curve],
  'typographic minus signs': [rows((hz, db) => `${point(hz)}\t${point(db - 71).replace('-', '−')}`), curve.map(([hz, db]) => [hz, db - 71])],
  'exponents': [rows((hz, db) => `${hz.toExponential(6)} ${db.toExponential(6)}`), curve],
  'exponents and decimal commas': [rows((hz, db) => `${hz.toExponential(6)};${db.toExponential(6)}`.replaceAll('.', ',')), curve],
  'exponents in steps of three and decimal commas': [rows((hz, db) => `${(hz < 1000 ? hz : hz / 1000).toFixed(5)}E+0${hz < 1000 ? 0 : 3}\t${point(db)}E+00`.replaceAll('.', ',')), curve],
  'levels of 100 and more beside a right column': [rows((hz, db) => `${Math.round(hz)} ${Math.round(db) + 100} 5`, whole), whole.map(([hz, db]) => [hz, db + 100])],
  'old Mac line ends': [rows((hz, db) => `${point(hz)}\t${point(db)}`).replaceAll('\n', '\r'), curve],
};
for (const [name, [text, points]] of Object.entries(written)) readsAs(`Written with ${name}`, text, points);
const wideText = rows((hz, db) => `${comma(hz)};${comma(db)}`), wide = little => { const bytes = Buffer.from(`\uFEFF${wideText}`, 'utf16le'); return new Uint8Array(little ? bytes : bytes.swap16()); };
for (const little of [true, false]) assert.equal(await fileText(new Blob([wide(little)])), wideText, 'UTF-16 text is read');
await assert.rejects(fileText(new Blob([new Uint8Array([80, 75, 3, 4, 0, 0])])), /isn’t a text file/);
assert.equal(await fileText(new Blob([wideText, '\x1a'])), wideText, 'The end mark of old DOS files is left out');
await assert.rejects(fileText(new Blob([wideText, '\x1a', wideText])), /isn’t a text file/);
assert.throws(() => parseCurve('Frequency\tLevel'), /A row looks like this: 1000 72.5/);

// 4. The second column is the one that is read. Where the heading names a side for it and the other side for another column, a sentence says so.
const three = separator => rows((hz, db) => [point(hz), point(db), point(db - 3)].join(separator));
const headings = [
  ['Frequency (Hz),Left (dB),Right (dB)', ',', 'left'], ['Hz;R;L', ';', 'right'], ['"Frequency","L","R"', ',', 'left'], ['* Freq(Hz)\tRight SPL(dB)\tLeft SPL(dB)', '\t', 'right'],
  ['* Made on a Tuesday\n* Freq(Hz)  Left (dB)  Right (dB)', '  ', 'left'], ['Freq Lch Rch', ' ', 'left'], ['Frequency\tLeft\tRight\n(Hz)\t(dB)\t(dB)', '\t', 'left'],
  ['Frequency,Average,Left,Right', ',', null], ['* Freq(Hz) SPL(dB) Phase(degrees)', ' ', null], ['frequency,raw,error', ',', null], ['Hz,L-R,Average', ',', null], ['Hz,Model L7,Model R7', ',', null],
  ['Hz,Left,Left smoothed', ',', null], ['# Average of L, R', ',', null], ['', ',', null],
];
for (const [heading, separator, side] of headings) {
  const text = `${heading}\n${three(separator)}`, note = side ? `This file has left and right columns, and only the ${side} one is used.` : undefined;
  readsAs(`Heading ${heading}`, text);
  assert.equal(curveSideNote(text), note, heading);
  assert.equal(open('Heading', text).note, note, heading);
}

// 5. Sound pressure in pascal and frequencies in kHz are refused with what to do. A level that only names its reference, a flat curve and a few low rows are not.
const refused = (text, message) => { for (const read of [() => parseCurve(text), () => parseCurve(text, false), () => open('Refused', text)]) assert.throws(read, { message }); };
const pascal = 'This file is in pascal. Export it in dB.', kilohertz = 'This file seems to use kHz. Export it in Hz.';
for (const heading of ['Hz,Pa', 'Frequency (Hz),Sound pressure (Pa)', '* Freq(Hz),Pressure(mPa)', 'Hz,Pascal', 'Frequency\tPressure\n(Hz)\t(Pa)']) refused(`${heading}\n${rows((hz, db) => `${point(hz)},${(2e-5 * 10 ** (db / 20)).toFixed(6)}`)}`, pascal);
for (const heading of ['', 'kHz,dB\n', 'Frequency,SPL\n']) refused(heading + rows((hz, db) => `${(hz / 1000).toFixed(5)},${point(db)}`), kilohertz);
for (const heading of ['Hz,dB re 20 µPa', 'Frequency (Hz),SPL (dB re 20 uPa)', 'Hz,SPL re 20µPa', 'Hz,SPL re 20 micro Pa', 'Hz,Panasonic', 'Hz,PA7', '* Pa']) readsAs(`Heading ${heading}`, `${heading}\n${three(',')}`);
// A long gap in a heading must not keep a page or the server busy.
readsAs('A long gap in the heading', `Hz${' '.repeat(400_000)}dB\n${three(',')}`);
readsAs('A flat curve', rows(hz => `${point(hz)},0.00`), curve.map(([hz]) => [hz, 0]));
readsAs('Rows below 20 Hz', `${Array.from({ length: 60 }, (_, i) => `${point(5 + i / 4)},60.00`).join('\n')}\n${three(',')}`);

// 5b. A row without a level is left out and counted. It never takes the next column, and separators that only align the columns are not a gap.
const gap = i => i > 60 && i < 100, measured = curve.filter((_, i) => !gap(i)), without = '39 rows have no level and are skipped.';
for (const separator of [',', ';', '\t', ' ; ']) for (const heading of ['', `Frequency (Hz)${separator}SPL (dB)${separator}Phase (deg)\n`]) for (const empty of ['', 'NaN', '--']) {
  const file = heading + curve.map(([hz, db], i) => [point(hz), gap(i) ? empty : point(db), '-120'].join(separator)).join('\n');
  readsAs('A gap', file, measured); assert.equal(curveSideNote(file), without); assert.equal(open('Gap', file).note, without);
}
assert.equal(curveSideNote(curve.map(([hz, db], i) => `${point(hz)},${i === 9 ? '' : point(db)}`).join('\n')), '1 row has no level and is skipped.');
// Outside 20 Hz to 20 kHz such a row is not counted, and it is never a reason to refuse the file.
for (const [separator, last] of [['\t', '21000\tNaN'], [',', '21000,,5'], [',', '21000,NaN,NaN'], [' ', '10 -inf']]) {
  const file = `${rows((hz, db) => [point(hz), point(db), ...separator === ',' ? [5] : []].join(separator))}\n${last}`;
  readsAs(`A last row ${last}`, file); assert.equal(curveSideNote(file), undefined);
}
readsAs('Low rows first', `5 60\n10 NaN\n${three(' ')}`);
for (const format of [english, german]) {
  const file = [...curve, [21000, 70], [22000, 70]].map(([hz, db], i) => `${format.format(hz)}\t${gap(i) || i > 239 ? 'NaN' : format.format(db)}\t5`).join('\n');
  readsAs('Signs for thousands and rows without a level', file, measured); assert.equal(curveSideNote(file), without);
}
readsAs('Two tabs between the columns', rows((hz, db) => `${point(hz)}\t\t${point(db)}`));
readsAs('One or two tabs', rows((hz, db) => `${point(hz)}${hz < 1000 ? '\t\t' : '\t'}${point(db)}\t5`));
readsAs('Spaces around the columns', rows((hz, db) => `${point(hz).padStart(10)}  ${point(db).padStart(8)}   0.0`));

// 5c. The heading says which columns hold the frequency and the level. Another quantity is not read as a level, and a note is not a heading.
const numbered = (separator, heading) => heading + curve.map(([hz, db], i) => [i + 1, point(hz), point(db)].join(separator)).join('\n');
for (const [separator, heading] of [[';', 'No.;Frequency (Hz);SPL (dB)\n'], [',', '#,Hz,dB\n'], ['\t', 'Point\tFreq\tLevel\n']]) readsAs('Row numbers', numbered(separator, heading));
readsAs('Swapped columns', `SPL (dB),Frequency (Hz)\n${rows((hz, db) => `${point(db)},${point(hz)}`)}`);
readsAs('Phase before the level', `Frequency (Hz),Phase (deg),SPL (dB)\n${rows((hz, db) => `${point(hz)},${point(90 * Math.sin(hz))},${point(db)}`)}`);
for (const [separator, heading] of [['\t', 'Frequency\tPhase\tMagnitude\nHz\tdeg\tdB'], [',', 'Freq Hz,Phase deg,SPL dB'], [';', 'Frequency;Phase;SPL\nHz;degrees;dB']]) readsAs(heading, `${heading}\n${rows((hz, db) => [point(hz), point(90 * Math.sin(hz)), point(db)].join(separator))}`);
// Quoted cells keep their row when the level is missing, inside and outside 20 Hz to 20 kHz.
for (const [separator, write] of [[',', point], [';', comma], ['\t', point]]) for (const empty of ['NaN', '--', '-inf', '']) {
  const quotes = (hz, db) => [write(hz), db].map(cell => `"${cell}"`).join(separator), name = `quoted "${empty}" with ${JSON.stringify(separator)}`;
  readsAs(`${name} above 20 kHz`, `${rows((hz, db) => quotes(hz, write(db)))}\n${quotes(21000, empty)}`);
  const text = curve.map(([hz, db], i) => quotes(hz, gap(i) ? empty : write(db))).join('\n');
  readsAs(name, text, measured);
  assert.match(curveSideNote(text) ?? '', /no level and (is|are) skipped/, name);
}
for (const heading of ['Frequenz;Phase Grad;Pegel dB', 'Frequency Hz;Phase in deg;SPL dB', 'Freq (Hz);Min Phase deg;dB SPL']) readsAs(heading, `${heading}\n${rows((hz, db) => [point(hz), point(90 * Math.sin(hz)), point(db)].join(';'))}`);
readsAs('Phase, a gap and quotes', `"No.","Hz","dB","Phase"\n${curve.map(([hz, db], i) => `"${i}","${comma(hz)}",${gap(i) ? '' : `"${comma(db)}"`},"-120"`).join('\n')}`, measured);
for (const heading of ['Level by frequency', 'Hz,dB re 1 V,Pa', 'frequency,raw,error', '# HD 600 Hz', 'Hz,DT 990 250 Ohm', 'Hz,Sundara V']) readsAs(heading, `${heading}\n${three(heading.includes(',') ? ',' : ' ')}`);
const refusedOpened = (text, message) => { parseCurve(text, false); for (const read of [() => parseCurve(text, true, true), () => open('Refused', text)]) assert.throws(read, { message }); };
const columnsMessage = 'The first two columns of this file aren’t frequency and level. Export it with frequency in Hz and level in dB.';
for (const heading of ['Frequency (Hz),Impedance (Ohm)', 'Frequency (Hz),Level (V)', 'Hz,Phase', 'Frequency (Hz),THD (%)', 'Frequency,Impedance\nHz,Ohm', 'Hz,Phase deg', 'Frequency,Voltage V', 'Frequency,Level\nHz,V']) refusedOpened(`${heading}\n${rows(hz => `${point(hz)},0.50`)}`, columnsMessage);
refusedOpened(`Hz,Phase deg\n${three(',')}`, columnsMessage);
refusedOpened(numbered(',', ''), columnsMessage);
readsAs('Steps of 1 Hz', Array.from({ length: 500 }, (_, i) => `${i + 1},${(i + 1) / 10}`).join('\n'), Array.from({ length: 481 }, (_, i) => [i + 20, (i + 20) / 10]));

// 5d. A chosen file with rows of numbers that cannot be read is refused by its first such line. Notes, dates and stored files are not.
const cut = bad => rows((hz, db) => hz < 1000 ? `${point(hz)};${point(db)}` : bad(hz, db));
for (const bad of [(hz, db) => `${point(hz)};${point(db)}.5`, (hz, db) => `${(hz / 1000).toFixed(2).replace('.', 'k')};${point(db)}`]) {
  const file = cut(bad), line = file.split('\n')[136];
  assert.equal(parseCurve(file, false).length, 136, 'A stored file is read as far as it goes');
  assert.throws(() => parseCurve(file, true, true), { message: `Line 137 can’t be read: “${line}”. Every row should look like this: 1000 72.5` });
}
assert.throws(() => parseCurve([...curve, ...curve].map(([hz, db]) => `${english.format(hz)}\t${point(db)}`).join('\n'), true, true), /^Error: Line 137 can’t be read: “1,0/, 'Two lists in one file do not show what the sign for thousands means');
for (const note of ['200 points exported 2026-12-24', '24.12.2026 10.30', '1/24 octave']) assert.equal(parseCurve(`${rows((hz, db) => `${point(hz)},${point(db)}`)}\n${note}`, false, true).length, 240, note);

// 6. Left and right files of one headphone keep its name, also when the name itself has an L or an R in it.
const pairs = [
  ['EM6L-L', 'EM6L-R', 'EM6L'], ['Moondrop L7 L', 'Moondrop L7 R', 'Moondrop L7'], ['ATH-R70x (L)', 'ATH-R70x (R)', 'ATH-R70x'], ['HIFIMAN R10 left', 'HIFIMAN R10 right', 'HIFIMAN R10'],
  ['Moondrop - Aria L', 'Moondrop - Aria R', 'Moondrop - Aria'], ['WH-1000XM4 (left) ANC', 'WH-1000XM4 (right) ANC', 'WH-1000XM4 ANC'], ['L EM6L', 'R EM6L', 'EM6L'], ['EM6L new pads', 'EM6R new pads', 'EM6 new pads'],
  ['L Model', 'R Model', 'Model'], ['HD 600 Lch', 'HD 600 Rch', 'HD 600'], ['DT 770 Pro_L', 'DT 770 Pro_R', 'DT 770 Pro'],
];
for (const [left, right, name] of pairs) {
  const sides = [left, right].map(side => ({ name: side, points: curve }));
  assert.equal(pairedMeasurement({ ...sides[0], name: `${left}.csv` }, { ...sides[1], name: `${right}.csv` }, 'ie').name, name, `${left} and ${right} in an EQ tool`);
  assert.deepEqual(pairSides(sides).map(row => row.name), [name], `${left} and ${right} in Graph Viewer`);
  const measured = curveMeasurement({ id: 'made-up', kind: 'headphone', name, points: curve, channels: { left: curve, right: curve } }, 'ie');
  assert.equal(measured.name, name, `${name} from Graph Viewer to an EQ tool`);
}
assert.equal(pairedMeasurement({ name: 'left.txt', points: curve }, { name: 'right.txt', points: curve }, 'ie').name, 'left', 'Files named only after their side keep the first name');

// 7. Files set to different levels are matched in shape only, and the page says so. A real difference between the ears stays.
const up = by => curve.map(([hz, db]) => [hz, db + by]), pairOf = by => pairedMeasurement({ name: 'A L.txt', points: curve }, { name: 'A R.txt', points: up(by) }, 'ie');
for (const by of [0, 1, 6, 10, -10]) { const pair = pairOf(by); assert.ok(Math.abs(pair.rightLevelDb - pair.leftLevelDb - by) < 1e-9, `${by} dB between the ears is kept`); assert.equal(sideLevels(60, 60 + by).note, undefined); }
for (const by of [11, 75, -75]) {
  const [left, right] = channelMatchIirPreset(pairOf(by)).channels;
  assert.ok(left.preampDb === right.preampDb, `${by} dB between the files silences no ear`);
  assert.match(sideLevels(60, 60 + by).note, new RegExp(`^At 1 kHz the two files are ${Math.abs(by)} dB apart\\. .*the level is not used\\.`));
}

// 8. The form in My Collection, with files of its own for a saved headphone.
const own = curve.map(([hz, db]) => `${point(hz)},${point(db)}`).join('\n'), at = by => up(by).map(([hz, db]) => `${point(hz)},${point(db)}`).join('\n');
const catalog = { id: 'c1', name: 'Fixture', device: 'Fixture', type: 'ie', rig: '711', fit: '', notes: 'Imported from Example Lab.', source: 'https://example.com/a.csv', origin: 'imported', points: curve, createdAt: 1 };
const settled = async done => { for (let i = 0; i < 200 && !done(); i++) await new Promise(resolve => setTimeout(resolve, 5)); };
/** Edits a saved headphone in the form: the row that is saved, or the sentence shown instead, and what is said about the pair. */
async function edit(row, mode, fields) {
  let saved;
  const data = new Map([...['name', 'device', 'type', 'rig', 'fit', 'notes', 'source'].map(key => [key, row[key]]), ...['file', 'leftFile', 'rightFile', 'channelMatchFile'].map(key => [key, new File([], '')]), ...Object.entries(fields)]);
  let sent;
  /** The form's own fields, or the empty form that is filled for the research copy. */
  function TestFormData(form) { return form ? data : new Map(); }
  const fetch = async (_url, { body }) => { sent = body; return Response.json({ id: 'made-up' }); };
  const page = mount('site/components/measurement-manager.tsx', { globals: { File, crypto, fetch, FormData: TestFormData }, imports: { '@/lib/admin-test-store': { recordAdminTestIfNeeded: async () => false } }, props: { rows: [row], selectedId: '', editId: row.id, onUpdate: next => { saved = next; } } });
  const said = role => { page.render(); return all(page.tree, node => node.props?.role === role).map(text).join(' '); };
  all(page.tree, node => node.type === 'input' && node.props.name === 'responseMode')[['keep', 'paired', 'shared'].indexOf(mode)].props.onChange(); page.render();
  page.find(node => node.props?.name === 'rightFile').props.onPicked(); await settled(() => mode !== 'paired' || said('status'));
  const status = said('status');
  if (fields.rights) {
    const choices = '@/components/data-choices-editor';
    page.button('Review file contribution in data choices').props.onClick(); page.render();
    page.find(node => node.type === choices).props.fileConsent.onContribute(true); page.render();
    page.find(node => node.type === choices).props.onSaved(true); page.render();
  }
  page.find(node => node.type === 'form').props.onSubmit({ preventDefault() {}, currentTarget: { reset() {} } }); await settled(() => saved || said('alert'));
  return { saved, sent, status, error: said('alert') };
}
const file = (name, content) => new File([content], name);
{
  const { saved } = await edit(catalog, 'shared', { file: file('Own.csv', own) });
  assert.deepEqual([saved.origin, saved.notes, saved.source, saved.responseFileName], ['upload', '', '', 'Own.csv'], 'An own file takes the catalog’s name off');
}
{
  const { saved, sent } = await edit({ ...catalog, notes: 'Imported from Example Lab.\nFoam tips' }, 'shared', { file: file('Own.csv', own), rights: 'yes' });
  assert.deepEqual([saved.researchContributionId, sent.get('notes'), sent.get('source'), sent.get('file').name], ['made-up', 'Foam tips', '', 'Own.csv'], 'The research copy names no other source either');
}
assert.equal((await edit({ ...catalog, notes: 'Imported from Example Lab.\nFoam tips' }, 'shared', { file: file('Own.csv', own) })).saved.notes, 'Foam tips', 'The listener’s own note stays');
{
  const { saved } = await edit(catalog, 'keep', { device: 'My model' });
  assert.deepEqual([saved.origin, saved.notes, saved.source], ['upload', catalog.notes, catalog.source], 'A typed model is the listener’s own, with the curve still credited');
}
{
  const { saved } = await edit(catalog, 'keep', { fit: 'Foam tips', rig: 'KEMAR', notes: catalog.notes + ' Second pair' });
  assert.deepEqual([saved.origin, saved.source, saved.fit], ['imported', catalog.source, 'Foam tips'], 'Tips, rig and notes keep the origin');
}
const pair = { ...catalog, id: 'p1', origin: 'upload', notes: '', source: '', leftPoints: curve, rightPoints: curve, leftLevelDb: 75, rightLevelDb: 75 };
for (const [mode, fields] of [['shared', { file: file('Empty.csv', '') }], ['shared', { file: file('Mark.csv', '\uFEFF') }], ['paired', { leftFile: file('Empty L.csv', '') }], ['keep', { channelMatchFile: file('Empty.txt', '') }]]) {
  const { saved, error } = await edit(pair, mode, fields);
  assert.equal(saved, undefined, `An empty file changes nothing: ${Object.keys(fields)}`); assert.notEqual(error, '');
}
{
  const { saved, status } = await edit(pair, 'paired', { leftFile: file('New L.csv', at(-71)) });
  assert.equal(saved.leftLevelDb, saved.rightLevelDb, 'A side at 0 dB beside a saved one at 75 dB silences no ear'); assert.match(status, /dB apart\. .*the level is not used/);
}
{
  const { saved, status } = await edit(pair, 'paired', { leftFile: file('New L.csv', at(4)), rightFile: file('New R.csv', at(1)) });
  assert.ok(Math.abs(saved.leftLevelDb - saved.rightLevelDb - 3) < .02, '3 dB between the ears is kept'); assert.equal(status, '');
}
{
  const drop = mount('site/components/measurement-file-drop.tsx', { props: { name: 'leftFile', label: 'Left', disabled: false, onPicked() { assert.fail('Nothing is chosen'); } } });
  drop.find(node => node.type === 'label').props.onDrop({ preventDefault() {}, dataTransfer: { files: [file('L.csv', own), file('R.csv', own)] } }); drop.render();
  assert.match(text(drop.tree), /Drop one file here\. Left and Right each have their own box\./, 'Two files dropped on one box are answered');
}

{ // A file may be 600 KB of headings. Reading it must not take longer with every line.
  const text = 'Hz a\n'.repeat(120_000) + own, started = performance.now();
  parseCurve(text); assert.ok(performance.now() - started < 3000, 'Many headings are read quickly');
}

const formats = Object.keys(decimalCommas).length + 3 + Object.keys(columns).length + 5 + Object.keys(written).length + headings.length;
console.log(`PASS ${formats} curve file formats read as the same curve, in the reader and as an opened file; pascal, kHz, other quantities and unreadable rows are refused; ${pairs.length} left and right pairs keep their names; files at different levels silence no ear; the form in My Collection refuses empty files and names no source for an own file.`);
