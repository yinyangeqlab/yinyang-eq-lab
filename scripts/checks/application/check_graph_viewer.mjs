// Graph Viewer: aligned curves stay finite and inside the view, whatever their size. Synthetic curves only.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(specifier, context, next) { return next(specifier.startsWith('@/') ? new URL(`../../../site/${specifier.slice(2)}.ts`, import.meta.url).href : /^\.\.?\//.test(specifier) && !/\.[a-z]+$/.test(specifier) ? `${specifier}.ts` : specifier, context); } });
const g = await import('../../../site/lib/graph-view.ts');
const { parseCurve } = await import('../../../site/lib/curves.ts');
const c = await import('../../../site/lib/graph-color.ts');
const { readGraphFile, graphFileName } = await import('../../../site/lib/graph-files.ts');

const grid = Array.from({ length: 300 }, (_, i) => 20 * 1000 ** (i / 299));
const curve = level => grid.map((hz, i) => [hz, level(hz, i)]);
const near = (a, b, message, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${message}: ${a} is not ${b}`);
const at1k = { kind: 'hz', hz: 1000 };
const inside = (placed, view) => placed.points.every(([hz, db]) => Number.isFinite(hz) && Number.isFinite(db) && db >= view.low && db <= view.high);
const curves = {
  flat: curve(() => 0), loud: curve(() => 1e6), wild: curve((_, i) => i % 2 ? 1e9 : -1e9), steep: curve(hz => 60 * Math.log2(hz / 1000)),
  huge: curve(() => Number.MAX_VALUE), swing: curve((_, i) => i % 2 ? Number.MAX_VALUE : -Number.MAX_VALUE), small: curve(hz => Math.sin(Math.log(hz)) * 2),
  notch: curve((_, i) => i === 150 ? -190 : 0), partial: curve(hz => hz / 1000).filter(([hz]) => hz > 200 && hz < 8000),
};
const aligns = [at1k, { kind: 'hz', hz: 20 }, { kind: 'hz', hz: 20000 }, { kind: 'hz', hz: NaN }, { kind: 'range', from: 250, to: 2500 }, { kind: 'range', from: 2500, to: 250 }, { kind: 'range', from: 1000, to: 1000 }, { kind: 'range', from: -5, to: Infinity }];

// 1. Every curve, alignment, baseline, offset and level: finite, within the limit, and fully inside every view that follows the curves.
let cases = 0;
const levels = [75, 0, 150, -1e9, NaN];
for (const align of aligns) for (const baseline of [undefined, ...Object.values(curves)]) for (const offset of [0, 60, -1e9, NaN]) for (const level of baseline ? [75] : levels) {
  const placed = Object.values(curves).map(points => g.placeCurve(points, align, offset, baseline, level));
  const centre = baseline ? 0 : Number.isNaN(level) ? 75 : Math.min(g.GRAPH_LEVEL_MAX_DB, Math.max(g.GRAPH_LEVEL_MIN_DB, level));
  for (const mode of ['auto', 'fit']) for (const across of ['full', 'fit', [900, 5000]]) {
    const x = g.graphRange(placed, across), view = g.graphView(placed, mode, centre, x);
    assert.ok(view.high - view.low >= (mode === 'fit' ? g.GRAPH_CLOSE_SPAN_DB : g.GRAPH_MIN_SPAN_DB) - 1e-9 && view.low >= g.GRAPH_VIEW_LOW_DB && view.high <= g.GRAPH_VIEW_HIGH_DB, 'the view itself is bounded');
    assert.ok(view.ticks.length >= 3 && view.ticks.length <= 11 && view.ticks.every(db => db >= view.low && db <= view.high), 'the scale stays readable');
    for (const row of placed) {
      assert.ok(row.points.length && row.points.every(([, db]) => Math.abs(db - centre) <= g.GRAPH_LIMIT_DB), 'no level passes the limit');
      if (across !== 'full' && across !== 'fit') assert.equal(g.outsideView(row, view, x), false);
      else assert.ok(inside(row, view), 'the view holds every point');
      cases++;
    }
  }
}

// 2. Alignment is exact, does not depend on recorded level, and keeps the shape.
for (const hz of [35, 440, 1000, 9000]) for (const name of ['flat', 'loud', 'small', 'steep']) {
  const placed = g.placeCurve(curves[name], { kind: 'hz', hz });
  if (!placed.limited) near(g.levelAt(placed.points, hz), 75, `${name} meets 75 dB at ${hz} Hz`);
}
const quiet = g.placeCurve(curves.small, at1k), loud = g.placeCurve(curves.small.map(([hz, db]) => [hz, db + 90]), at1k);
quiet.points.forEach(([, db], i) => near(db, loud.points[i][1], 'recorded level does not matter'));
const range = { kind: 'range', from: 250, to: 2500 };
near(g.alignmentLevel(g.placeCurve(curves.steep, range).points, range), 75, 'average alignment meets 75 dB', 1e-3);
near(g.levelAt(g.placeCurve(curves.flat, at1k, 3).points, 5000), 78, 'an offset moves the whole curve');

// 3. A baseline is flat against itself, and only the shared range is drawn.
assert.ok(g.placeCurve(curves.steep, at1k, 0, curves.steep).points.every(([, db]) => Math.abs(db) < 1e-9));
const partial = g.placeCurve(curves.flat, at1k, 0, curves.partial).points;
assert.ok(partial[0][0] > 200 && partial.at(-1)[0] < 8000, 'nothing is invented outside a measured range');

// 4. Broken data: infinities and gaps are dropped; a held curve is reported.
const broken = [[20, -Infinity], [100, 1], [100, 9], [50, NaN], [NaN, 3], [1000, 0], [5000, Infinity], [10000, 2], [96000, 4]];
assert.deepEqual(g.cleanCurve(broken), [[100, 1], [1000, 0], [10000, 2]]);
assert.deepEqual(g.placeCurve([], at1k), { points: [], limited: false });
assert.equal(g.placeCurve(curves.wild, at1k).limited, true); assert.equal(g.placeCurve(curves.notch, at1k).limited, false);
const file = parseCurve(['Hz dB', '20 -inf', '30 -Infinity', ...grid.map(hz => `${hz} ${hz > 5000 ? -150 : 3}`)].join('\n'));
assert.ok(inside(g.placeCurve(file, at1k), g.graphView([g.placeCurve(file, at1k)], 'auto', 75)), 'a file with infinite rows and a deep null stays in view');

// 5. EQs: the response is exact at its centre, and 40 stacked maximum filters stay bounded.
near(g.levelAt(g.eqResponsePoints([{ type: 'PK', hz: 3210, gain: 7, q: 20 }]), 3210), 7, 'a narrow filter keeps its height', 1e-6);
near(g.levelAt(g.withEq(curves.flat, g.eqResponsePoints([{ type: 'PK', hz: 3210, gain: 7, q: 20 }])), 3210), 7, 'and keeps it on a headphone', 1e-6);
const stacked = g.eqResponsePoints(Array.from({ length: 40 }, () => ({ type: 'PK', hz: 3000, gain: 30, q: 1 })));
const tall = g.placeCurve(g.withEq(curves.steep, stacked), at1k);
assert.ok(tall.limited && inside(tall, g.graphView([tall], 'auto', 75)));

// 6. Typed limits are kept, bounded and reported when a curve leaves them; an empty graph still has a scale.
for (const span of [[55, 95], [70, 80], [53.5, 91.2], [-200, 350]]) { const view = g.graphView([tall], span, 75); assert.deepEqual([view.low, view.high], span); assert.ok(view.ticks.length >= 3 && view.ticks.length <= 12 && view.ticks.every(db => db >= view.low && db <= view.high)); }
assert.ok(g.outsideView(tall, g.graphView([tall], [55, 95], 75)));
for (const span of [[-1e9, 1e9], [80, 80], [400, 500], [-900, -800]]) { const { low, high } = g.graphView([], span, 75); assert.ok(low >= g.GRAPH_VIEW_LOW_DB && high <= g.GRAPH_VIEW_HIGH_DB && high - low >= g.GRAPH_CLOSE_SPAN_DB, `${span} is bounded`); }
assert.deepEqual(g.graphView([], 'auto', 75), g.graphView([g.placeCurve(curves.flat, at1k)], 'auto', 75));
const gentle = g.placeCurve(curve(hz => 3 * Math.sin(Math.log(hz))), at1k), span = view => view.high - view.low;
assert.ok(span(g.graphView([gentle], 'fit', 75)) < span(g.graphView([gentle], 'auto', 75)), 'Fit dB goes closer than the automatic view');
const narrow = g.placeCurve(curves.partial, at1k), [from, to] = g.graphRange([narrow], 'fit');
near(from, narrow.points[0][0], 'Fit Hz starts at the first point'); near(to, narrow.points.at(-1)[0], 'and ends at the last');
assert.deepEqual([...g.graphRange([], 'fit')], [20, 20000]);
for (const across of [[1000, 1000], [20, 20], [20000, 20000], [19000, 30000], [NaN, NaN]]) { const [low, high] = g.graphRange([], across); assert.ok(low >= 20 && high <= 20000.001 && high / low >= g.GRAPH_MIN_RATIO - 1e-9, `${across} stays readable`); }
for (const across of [[20, 20000], [20, 40], [1100, 2200], [250, 2500], [9500, 20000], [333, 7777]]) for (const width of [260, 500, 900]) {
  const ticks = g.frequencyTicks(across, width), named = ticks.filter(tick => tick.label).map(tick => g.graphX(tick.hz, across) * width);
  assert.ok(ticks.length >= 3 && named.length >= 2 && ticks.every(({ hz }) => hz >= across[0] && hz <= across[1]), `${across} at ${width}px has a scale`);
  named.sort((a, b) => a - b).forEach((x, i) => assert.ok(!i || x - named[i - 1] >= 40, 'frequency labels do not collide'));
}
near(g.graphX(g.graphHzAt(.37, [100, 4000]), [100, 4000]), .37, 'a narrower axis reverses too');

// 7. Auto-align is the closest overall match: moving either curve only makes the difference larger.
const pair = [curves.small.map(([hz, db]) => [hz, db + 40]), curve(hz => 2 * Math.log2(hz / 1000))], auto = g.resolveAlign({ kind: 'auto' }, pair);
const [one, two] = pair.map(points => g.placeCurve(points, auto).points), rms = by => Math.sqrt(one.reduce((sum, [, db], i) => sum + (db - two[i][1] - by) ** 2, 0) / one.length);
assert.ok(rms(0) < rms(.2) && rms(0) < rms(-.2) && Math.abs(rms(0) - rms(one.reduce((sum, [, db], i) => sum + db - two[i][1], 0) / one.length)) < .01);
assert.deepEqual(g.resolveAlign({ kind: 'auto' }, [curves.flat, curves.partial]), { kind: 'range', from: curves.partial[0][0], to: curves.partial.at(-1)[0] });
assert.deepEqual(g.resolveAlign({ kind: 'auto' }, []), { kind: 'range', from: 20, to: 20000 }); assert.equal(g.resolveAlign(at1k, []), at1k);

// 8. Files: real exports open; programs, pages, scripts and anything else are refused.
const bytes = value => typeof value === 'string' ? new TextEncoder().encode(value) : Uint8Array.from(value);
const rows = grid.map(hz => `${hz.toFixed(2)},${(Math.sin(hz) * 3).toFixed(2)}`).join('\n'), wide = `Freq,dB\n${rows}`;
for (const [name, body] of [['a.csv', `frequency,raw,error\n${rows}`], ['rew.TXT', `* Measured by REW\n* 48 kHz\n${rows.replaceAll(',', ' ')}`], ['plain.txt', rows], ['bom.txt', `\ufeff${rows}`], ['crlf.csv', rows.replaceAll('\n', '\r\n')],
  ['old.txt', [...bytes('* 25 '), 0xb0, ...bytes(`C\n${rows}`)]], ['utf16.txt', [0xff, 0xfe, ...[...wide].flatMap(letter => [letter.charCodeAt(0), 0])]]]) assert.equal(readGraphFile(name, bytes(body)).kind, 'curve', name);
const eq = 'Preamp: -3 dB\nFilter 1: ON PK Fc 1000 Hz Gain 3 dB Q 1.41';
assert.equal(readGraphFile('My EQ.txt', bytes(eq)).preset.name, 'My EQ');
const refused = { 'virus.exe': rows, 'curve.txt.exe': rows, 'page.html': rows, 'run.js': rows, 'macro.xlsm': rows, 'image.svg': rows, 'none': rows, 'curve.csv ': rows,
  'program.txt': [0x4d, 0x5a, 0x90, 0, 3, 0, ...bytes(rows)], 'linux.csv': [0x7f, 0x45, 0x4c, 0x46, 2, ...bytes(rows)], 'archive.txt': [0x50, 0x4b, 3, 4, ...bytes(rows)], 'hidden.csv': [...bytes(rows), 0, 1],
  'page.txt': `<!DOCTYPE html><script>alert(1)</script>\n${rows}`, 'late.csv': `${rows}\n<script src=x></script>`, 'vector.txt': `<svg onload=alert(1)>\n${rows}`, 'shell.txt': `#!/bin/sh\nrm -rf /\n${rows}`, 'php.txt': `<?php system($_GET[0]); ?>\n${rows}`,
  'script.txt': `${rows}\npowershell -enc AAAA`, 'code.txt': Array.from({ length: 60 }, (_, i) => `let a${i} = ${i};`).join('\n') + `\n${rows}`, 'eq-script.txt': `${eq}\npowershell -enc AAAA`, 'eq-page.txt': `${eq}\n<script>alert(1)</script>`, 'graphic.txt': 'GraphicEQ: 20 0; 1000 3', 'empty.txt': '', 'words.txt': 'hello there', 'short.csv': '20,1\n30,2' };
for (const [name, body] of Object.entries(refused)) assert.throws(() => readGraphFile(name, bytes(body)), Error, `${name} is refused`);
assert.throws(() => readGraphFile('large.txt', new Uint8Array(4_000_001)), /4 MB/);
assert.equal(graphFileName('a\u202egnp.\u0007exe.txt'), 'agnp.exe'); assert.equal(graphFileName('.txt'), 'Untitled');

// 9. Colors: the wheel reproduces every hex value it is given, and only real hex values are accepted.
for (let i = 0; i < 4096; i++) { const hex = `#${[i >> 8, i >> 4 & 15, i & 15].map(part => (part * 17).toString(16).padStart(2, '0')).join('')}`; assert.equal(c.hsvToHex(c.hexToHsv(hex)), hex); }
for (const { dark, light } of c.GRAPH_COLORS) { assert.equal(c.hsvToHex(c.hexToHsv(dark)), dark); assert.ok(c.contrast(dark, '#090b10') >= 4.5 && c.contrast(light, '#f3f5f8') >= 4.5, 'presets are readable on both themes'); }
assert.deepEqual(['5ED3BD', '#5ed3bd', ' #5Ed3bD ', '#abc', 'F00'].map(c.parseHex), ['#5ed3bd', '#5ed3bd', '#5ed3bd', '#aabbcc', '#ff0000']);
for (const text of ['', '#', '#12', '#1234', '#12345', '#1234567', 'red', '#ggg', 'url(x)', '#fff;}', 'rgb(1,2,3)', '#fff"onload=1']) assert.equal(c.parseHex(text), null, `${text} is not a color`);
near(c.contrast('#000000', '#ffffff'), 21, 'contrast'); assert.equal(c.drawnColor('#123456'), '#123456'); assert.match(c.drawnColor(1), /^light-dark\(#94600a, #f2b84b\)$/); assert.equal(c.hexFor(12, false), c.GRAPH_COLORS[0].dark);

// 10. The list: order, columns, repeated names, and EQs that belong to a headphone.
const l = await import('../../../site/lib/graph-list.ts');
const { parseEqPresetText } = await import('../../../site/lib/blind-eq.ts');
const head = (name, extra = {}) => ({ kind: 'headphone', name, points: curves.small, ...extra }), goal = (name, extra = {}) => ({ kind: 'target', name, points: curves.flat, ...extra });
const bass = l.presetEq(parseEqPresetText('Preamp: -6 dB\nFilter 1: ON PK Fc 100 Hz Gain 6 dB Q 1', 'Bass'), 'eq:bass');
const sides = l.presetEq(parseEqPresetText('Channel: L\nFilter 1: ON PK Fc 3000 Hz Gain 8 dB Q 2\nChannel: R\nFilter 2: ON PK Fc 3000 Hz Gain 2 dB Q 2', 'Sides'), 'eq:sides');
let list = l.addCurves([], [goal('T1'), head('H1'), goal('T2'), head('H2'), head('H1')]);
const order = (rows, kinds = ['target', 'headphone', 'eq']) => l.stacked(rows, kinds).map(row => row.name).join(' ');
assert.equal(order(list), 'T1 T2 H1 H2 H1'); assert.equal(order(list, ['headphone', 'target', 'eq']), 'H1 H2 H1 T1 T2', 'a column can be put in front');
const [h1, h2, h3] = list.filter(row => row.kind === 'headphone');
assert.equal(order(l.moveCurve(list, h2.id, 0)), 'T1 T2 H2 H1 H1'); assert.equal(order(l.moveCurve(list, h1.id, 99)), 'T1 T2 H2 H1 H1'); assert.equal(order(l.moveCurve(list, h1.id, 1)), 'T1 T2 H2 H1 H1');
for (const id of [h1.id, h2.id, h3.id]) for (let to = -1; to < 5; to++) { const moved = l.moveCurve(list, id, to); assert.equal(moved.length, 5); assert.equal(moved.filter(row => row.kind === 'headphone').findIndex(row => row.id === id), Math.min(2, Math.max(0, to))); }
assert.equal(l.curveNames(list).get(h3.id), 'H1 (2)'); assert.equal(l.curveNames(l.moveCurve(list, h3.id, 0)).get(h3.id), 'H1 (2)', 'reordering does not rename a curve');
assert.equal(new Set(list.map(row => row.color)).size, 5);
assert.equal(l.eqHeadphone(list).id, h3.id, 'an EQ goes on the headphone added last'); assert.equal(l.eqHeadphone(l.moveCurve(list, h3.id, 0)).id, h3.id); assert.equal(l.eqHeadphone(list, h1.id).id, h1.id);
list = l.addCurves(list, [], [bass], h1.id);
const withBass = list.find(row => row.id === h1.id);
assert.equal(list.length, 5, 'an EQ on a headphone is not another curve'); assert.ok(withBass.eqOn);
near(g.levelAt(l.drawnPoints(withBass), 100) - g.levelAt(l.ownPoints(withBass), 100), 6, 'the EQ changes its headphone', .01);
assert.equal(l.drawnPoints({ ...withBass, eqOn: false }), l.ownPoints(withBass), 'off shows the headphone as measured'); assert.equal(l.drawnPoints({ ...withBass, kind: 'target', eqOn: false }), withBass.points);
const twice = l.attachEq(l.attachEq(list, h1.id, sides), h1.id, { ...bass, id: 'again' }).find(row => row.id === h1.id);
assert.deepEqual([twice.eqs.length, twice.eqId], [2, bass.id], 'the same EQ is chosen again, not repeated');
const fewer = l.removeEq(twice, bass.id); assert.deepEqual([fewer.eqs.length, fewer.eqId, fewer.eqOn], [1, sides.id, true]);
const none = l.removeEq(fewer, sides.id); assert.deepEqual([none.eqs.length, none.eqId, none.eqOn], [0, undefined, false]); assert.equal(l.drawnPoints(none), none.points);
const [stereo] = l.addCurves([], [head('Pair', { channels: { average: curves.flat, left: curves.flat, right: curves.flat } })], [sides]);
for (const [channel, db] of [['left', 8], ['right', 2], ['average', 5]]) near(g.levelAt(l.drawnPoints({ ...stereo, channel }), 3000), db, `the ${channel} side gets its own EQ`, .01);
let alone = l.addCurves([], [goal('T')], [bass, sides]);
assert.equal(order(alone), 'T Bass Sides (Left) Sides (Right)', 'without a headphone an EQ is drawn on its own');
alone = l.addCurves(alone, [head('H')]);
assert.equal(order(alone), 'T H'); assert.deepEqual(alone.find(row => row.kind === 'headphone').eqs.map(eq => eq.name), ['Bass', 'Sides'], 'and moves to the first headphone');
assert.equal(l.addCurves([], [], [bass]).length + l.addCurves(l.addCurves([], [], [bass]), [], [bass]).length, 2);
assert.equal(l.addCurves([], Array.from({ length: 30 }, (_, i) => goal(`T${i}`))).length, l.MAX_CURVES); assert.equal(l.addCurves(l.addCurves([], [goal('A', { source: 'a' })]), [goal('A', { source: 'a' })]).length, 1);
assert.equal(l.addCurves([], [goal('bad', { points: [[20, 1]] })]).length, 0);

// 11. Fit EQ: gives what Quick AutoEQ gives, never corrects where nothing was measured, and its file opens again.
const f = await import('../../../site/lib/graph-fit.ts');
const { createFitRunner } = await import('../../../site/lib/autoeq-runner.ts');
const runner = createFitRunner(() => { throw Error('not used'); }, { headroomMode: true });
const run = async request => (await runner(request)).results;
const bump = (hz, at, db, width) => db * Math.exp(-((Math.log2(hz / at) / width) ** 2));
const phone = curve(hz => 90 + bump(hz, 60, 5, 1.5) - bump(hz, 5000, 7, .5) + bump(hz, 8500, 6, .3)), aim = curve(hz => bump(hz, 40, 4, 1.2) + bump(hz, 3000, 9, 1));
const names = { headphones: 'Ünit & “X” / 2', goal: 'Target (rev. 2)' };
for (const bands of [5, 20]) {
  const fit = await f.fitGraphEq({ headphone: phone, goal: aim, bands, names, run }), [same] = await run({ raw: phone, targets: [aim], kind: 'export', method: 'joint', bands, sampleRate: 48000 });
  assert.equal(fit.filters.length, bands); assert.ok(fit.after < fit.before / 2 && fit.after < (bands === 5 ? 2 : .6), `${bands} bands: ${fit.before} to ${fit.after}`);
  fit.filters.forEach((filter, i) => { near(filter.hz, same.filters[i].hz, 'the same filters as Quick AutoEQ', .5); near(filter.gain, same.filters[i].gain, 'and gains', .05); });
  assert.deepEqual([fit.covers, fit.limit], [null, null]);
  const file = f.graphFitFile(fit), again = readGraphFile(file.filename, bytes(file.text));
  assert.equal(file.filename, `Unit-X-2-to-Target-rev-2-${bands}-band-eq.txt`); assert.equal(again.kind, 'eq'); assert.equal(again.preset.channels[0].filters.length, bands); assert.ok(again.preset.channels[0].preampDb <= 0);
  const reopened = l.presetEq(again.preset, 'x').points.average, drawn = l.fitEq(fit, 'y').points.average;
  for (const hz of [25, 100, 1000, 4000, 12000]) near(g.levelAt(reopened, hz), g.levelAt(drawn, hz), `the file is the EQ drawn at ${hz} Hz`, .02);
}
const part = f.fitCurves(phone.filter(([hz]) => hz > 200 && hz < 8000), aim);
assert.ok(part.covers[0] > 200 && part.covers[1] < 8000 && [part.raw, part.target].every(points => points[0][0] === part.covers[0] && points.at(-1)[0] === part.covers[1]), 'both curves end where the shorter one does');
assert.ok(f.fitCurves(curves.loud, aim).raw.every(([, db]) => db === 0), 'the recorded level does not matter');
assert.throws(() => f.fitCurves(curves.wild, aim), /too extreme/); assert.throws(() => f.fitCurves(phone.filter(([hz]) => hz > 1000 && hz < 4000), aim), /share enough/); assert.throws(() => f.fitCurves([], aim), /two curves/);
const dense = Array.from({ length: 30_000 }, (_, i) => [20 * 1000 ** (i / 29_999), Math.sin(i / 3000)]);
assert.ok(f.fitCurves(dense, aim).raw.length <= 20_000, 'very long files are thinned for the fitter');

near(g.graphX(g.graphHzAt(.37)), .37, 'the frequency axis reverses');
console.log(`PASS graph viewer: ${cases} placements stay finite and in view; alignment, limits, fits, gaps, stacked EQs, list order, headphone EQs, Fit EQ and ${Object.keys(refused).length} refused files`);
