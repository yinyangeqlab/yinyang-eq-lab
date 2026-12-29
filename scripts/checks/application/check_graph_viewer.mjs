// Graph Viewer: aligned curves stay finite and inside the view, whatever their size. Synthetic curves only.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(specifier, context, next) { return next(specifier.startsWith('@/') ? new URL(`../../../site/${specifier.slice(2)}.ts`, import.meta.url).href : /^\.\.?\//.test(specifier) && !/\.[a-z]+$/.test(specifier) ? `${specifier}.ts` : specifier, context); } });
const g = await import('../../../site/lib/graph-view.ts');
const { parseCurve } = await import('../../../site/lib/curves.ts');
const c = await import('../../../site/lib/graph-color.ts');
const { fileSide, graphFileName, namesTarget, pairSides, readGraphFile } = await import('../../../site/lib/graph-files.ts');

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
// Curves keep their drawn distance when one that was moved becomes the baseline: each is moved by its own offset without the baseline's.
const reads = (offset, baseOffset) => g.levelText(g.placeCurve(curves.small, at1k, offset - baseOffset, curves.small).points, 1000, true);
assert.deepEqual([reads(10, 10), reads(0, 10), reads(60, -60)], ['0.0', '−10.0', '+120.0'], 'a moved baseline still reads 0');

// Levels and differences are rounded the same way, and nothing reads "-0.0".
const said = (db, relative) => g.levelText(curve(() => db), 1000, relative);
assert.deepEqual([-.01, .04, -3, 3].flatMap(db => [said(db, false), said(db, true)]), ['0.0', '0.0', '0.0', '0.0', '−3.0', '−3.0', '3.0', '+3.0']);

// What is read out: the levels of the first curves, and steps of a twelfth of an octave that reach both ends.
const phones = Array.from({ length: 6 }, (_, i) => ({ name: `Phone ${i + 1}`, points: curve(() => 70 + i) }));
assert.equal(g.readOut(phones.slice(0, 2), 2000, false), 'Phone 1 70.0 dB; Phone 2 71.0 dB'); assert.match(g.readOut(phones, 2000, false), /; Phone 4 73\.0 dB; 2 more$/);
assert.equal(g.readOut([{ name: 'Part', points: curves.partial }], 100, false), 'Part no data');
for (const span of [[20, 20000], [30, 45], [1000, 2000], [950.5, 7777]]) {
  const [first, last] = g.readerSpan(span), stops = Array.from({ length: last - first + 1 }, (_, i) => g.readerHz(first + i, span));
  assert.deepEqual([stops[0], stops.at(-1)], span, 'the first and last steps are the ends'); assert.ok(stops.every((hz, i) => !i || hz >= stops[i - 1] && hz / stops[i - 1] < 1.0595), 'no step is longer than a twelfth of an octave');
  assert.deepEqual([g.readerStep(span[0], span), g.readerStep(span[1], span)], [first, last]); stops.slice(1, -1).forEach((hz, i) => { if (hz > span[0] && hz < span[1]) assert.equal(g.readerStep(hz, span), first + 1 + i); });
}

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
// The right side is solid like the left, so its shade has to differ from the left one's and still be readable.
for (const { name, dark, light } of c.GRAPH_COLORS) for (const [own, ground] of [[dark, '#090b10'], [light, '#f3f5f8']]) { const right = c.rightShade(own); assert.ok(c.contrast(own, right) >= 1.7 && c.contrast(right, ground) >= 3, `${name}: ${own} and ${right}, ${c.contrast(own, right)} and ${c.contrast(right, ground)}`); }
for (const own of ['#000000', '#ffffff', '#123456', '#1f1f1f', '#ff0000', '#0000ff', '#808080']) assert.ok(c.contrast(own, c.rightShade(own)) >= 1.6, `a chosen color too: ${own}`);
assert.equal(c.hexFor(0, true, true), c.rightShade(c.GRAPH_COLORS[0].light)); assert.equal(c.drawnColor(0, true), `light-dark(${c.rightShade(c.GRAPH_COLORS[0].light)}, ${c.rightShade(c.GRAPH_COLORS[0].dark)})`); assert.equal(c.drawnColor('#808080', true), c.rightShade('#808080'));
near(c.contrast('#000000', '#ffffff'), 21, 'contrast'); assert.equal(c.drawnColor('#123456'), '#123456'); assert.match(c.drawnColor(1), /^light-dark\(#94600a, #f2b84b\)$/); assert.equal(c.hexFor(12, false), c.GRAPH_COLORS[0].dark);

// 10. The list: order, columns, repeated names, and EQs that belong to a headphone.
const l = await import('../../../site/lib/graph-list.ts');
const { parseEqPresetText } = await import('../../../site/lib/blind-eq.ts');
const head = (name, extra = {}) => ({ kind: 'headphone', name, points: curves.small, ...extra }), goal = (name, extra = {}) => ({ kind: 'target', name, points: curves.flat, ...extra });
const bass = l.presetEq(parseEqPresetText('Preamp: -6 dB\nFilter 1: ON PK Fc 100 Hz Gain 6 dB Q 1', 'Bass'), 'eq:bass');
const sides = l.presetEq(parseEqPresetText('Channel: L\nFilter 1: ON PK Fc 3000 Hz Gain 8 dB Q 2\nChannel: R\nFilter 2: ON PK Fc 3000 Hz Gain 2 dB Q 2', 'Sides'), 'eq:sides');
let list = l.addCurves([], [goal('T1'), head('H1'), goal('T2'), head('H2'), head('H1')]);
const order = (rows, front = 'target') => l.stacked(rows, front).map(row => row.name).join(' ');
assert.equal(order(list), 'T1 T2 H1 H2 H1'); assert.equal(order(list, 'headphone'), 'H1 H2 H1 T1 T2', 'either column can be in front');
const [h1, h2, h3] = list.filter(row => row.kind === 'headphone');
assert.equal(order(l.moveCurve(list, h2.id, 0)), 'T1 T2 H2 H1 H1'); assert.equal(order(l.moveCurve(list, h1.id, 99)), 'T1 T2 H2 H1 H1'); assert.equal(order(l.moveCurve(list, h1.id, 1)), 'T1 T2 H2 H1 H1');
for (const id of [h1.id, h2.id, h3.id]) for (let to = -1; to < 5; to++) { const moved = l.moveCurve(list, id, to); assert.equal(moved.length, 5); assert.equal(moved.filter(row => row.kind === 'headphone').findIndex(row => row.id === id), Math.min(2, Math.max(0, to))); }
assert.equal(l.moveCurve(list, h2.id, 1), list, 'a curve that stays where it is changes nothing'); assert.notEqual(l.moveCurve(list, h2.id, 0), list);
assert.equal(l.curveNames(list).get(h3.id), 'H1 (2)'); assert.equal(l.curveNames(l.moveCurve(list, h3.id, 0)).get(h3.id), 'H1 (2)', 'reordering does not rename a curve');
assert.equal(order(l.moveCurve(list, h2.id, 0), 'headphone'), 'H2 H1 H1 T1 T2', 'moving a curve changes its own column and never which column is in front');
assert.equal(new Set(list.map(row => row.color)).size, 5);
assert.ok(list.every(row => row.visibility === 'full'), 'a new curve is fully shown');
assert.deepEqual(['full', 'faded', 'hidden'].map(now => l.NEXT_VISIBILITY[now].to), ['faded', 'hidden', 'full'], 'the eye goes from shown to faded to hidden and back');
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
assert.deepEqual([stereo.channel, l.shownSides(stereo), l.shownSides({ ...stereo, channel: 'both' }), l.mainSide({ ...stereo, channel: 'both' })], ['average', ['average'], ['left', 'right'], 'average']);
assert.deepEqual([l.hasSides(h1), l.shownChannel({ ...h1, channel: 'left' })], [false, 'average'], 'a single measurement has no sides to choose');
assert.ok(l.hasSides(twice.eqs.length && l.attachEq([h1], h1.id, sides)[0]), 'an EQ that treats the ears differently gives it two');
// Left and right keep their real difference in level, and meet the other curves half way between them.
const uneven = l.sideCurves(curves.small, curves.small, 3, 1), shown = ['left', 'right'].map(side => uneven[side]), together = shown.reduce((sum, points) => sum + g.alignmentLevel(points, at1k), 0) / 2;
const [leftLine, rightLine] = shown.map(points => g.placeCurve(points, at1k, 0, undefined, 75, together).points);
near(g.levelAt(leftLine, 1000), 76, 'left'); near(g.levelAt(rightLine, 1000), 74, 'right'); near(g.levelAt(uneven.average, 1000), g.levelAt(curves.small, 1000), 'their average');
assert.deepEqual(l.sideCurves(curves.flat, curves.partial).average.map(([hz]) => hz), curves.partial.map(([hz]) => hz), 'sides are averaged only where both were measured');
let alone = l.addCurves([], [goal('T')], [bass, sides]);
assert.equal(order(alone), 'T Bass Sides', 'without a headphone an EQ is drawn on its own'); assert.equal(order(alone, 'headphone'), 'Bass Sides T', 'in the headphone column');
assert.deepEqual(l.shownSides(alone.at(-1)), ['left', 'right'], 'with both of its sides');
alone = l.addCurves(alone, [head('H')]);
assert.equal(order(alone), 'T H'); assert.deepEqual(alone.find(row => row.kind === 'headphone').eqs.map(eq => eq.name), ['Bass', 'Sides'], 'and moves to the first headphone');
assert.equal(l.addCurves([], [], [bass]).length + l.addCurves(l.addCurves([], [], [bass]), [], [bass]).length, 2);
assert.equal(l.addCurves([], Array.from({ length: 30 }, (_, i) => goal(`T${i}`))).length, l.MAX_CURVES); assert.equal(l.addCurves(l.addCurves([], [goal('A', { source: 'a' })]), [goal('A', { source: 'a' })]).length, 1);
assert.equal(l.addCurves([], [goal('bad', { points: [[20, 1]] })]).length, 0);
// Levels: the preamp, the loudness change and what a saved Channel Match adds, for each ear.
const { savedEqLoudness } = await import('../../../site/lib/eq-loudness.ts');
const { savedEqToBlindPreset } = await import('../../../site/lib/blind-eq.ts');
const mine = { id: 'm', name: 'Mine', source: 'Upload', preamp: -5, filters: [{ type: 'PK', hz: 100, gain: 5, q: 1 }], channelMatch: { leftPoints: [[20, 0], [20000, 0]], rightPoints: [[20, 0], [20000, 0]], leftLevelDb: 0, rightLevelDb: -4 } };
const kept = l.savedEq(savedEqToBlindPreset(mine), mine, 'eq:m'), own = savedEqLoudness(mine);
assert.deepEqual([kept.preamp, kept.loudness, kept.mainLoudness], [[-5, -5], own.ears, own.main]);
near(g.levelAt(kept.points.right, 1000) - g.levelAt(kept.points.left, 1000), 4, 'the saved Channel Match is drawn', .01);
assert.deepEqual([bass.preamp, bass.mainLoudness], [[-6, -6], undefined]); assert.ok(sides.loudness[0] > sides.loudness[1]);

// Files opened together: left and right of one headphone become one row. Anything unclear stays apart.
const named = names => pairSides(names.map(name => ({ name }))).map(row => 'file' in row ? row.file.name : `${row.name}=${row.left.name}+${row.right.name}`);
assert.deepEqual(named(['HD 600 R', 'HD 600 L', 'Other']), ['HD 600=HD 600 L+HD 600 R', 'Other']);
assert.deepEqual(named(['ie200_left', 'IE200_Right']), ['ie200=ie200_left+IE200_Right']); assert.deepEqual(named(['ATH-R70x (L)', 'ATH-R70x (R)']), ['ATH-R70x=ATH-R70x (L)+ATH-R70x (R)']);
for (const apart of [['HD 600 L', 'HD 650 R'], ['A L', 'A L'], ['A L', 'A R', 'A R'], ['L', 'R'], ['Lcd-2', 'Red'], ['ATH-R70x', 'ATH-L70x']]) assert.deepEqual(named(apart), apart);
assert.equal(fileSide('Bright right-ear seal.v2')?.side, 'right');
const earFile = (name, by) => readGraphFile(name, bytes(curves.small.map(([hz, db]) => `${hz.toFixed(2)},${db + 90 + by}`).join('\n'))).points, ears = l.sideCurves(earFile('A L.csv', 1.5), earFile('A R.csv', 0));
near(g.levelAt(ears.left, 1000) - g.levelAt(ears.right, 1000), 1.5, 'files keep the difference in level between left and right', .01);
assert.deepEqual(['Harman_Target-Curve_yinyangeq', 'my target', 'TARGET 2', 'Retargeted IEM', 'targets'].map(namesTarget), [true, true, true, false, false]);
const { targetCurveFile } = await import('../../../site/lib/target-curve-file.ts');
for (const format of ['txt', 'csv']) { const file = targetCurveFile({ id: 't', name: 'Köln “2”', points: curves.small }, format), again = readGraphFile(file.filename, bytes(file.text)); assert.ok(namesTarget(again.name), 'a downloaded target opens as a target'); for (const hz of [30, 300, 8000]) near(g.levelAt(again.points, hz) - g.levelAt(again.points, 1000), g.levelAt(curves.small, hz) - g.levelAt(curves.small, 1000), 'with the same shape', .01); }
assert.equal(readGraphFile('flat.txt', bytes(targetCurveFile({ id: 'flat', name: 'Flat', points: [[20, 0], [20000, 0]] }, 'txt').text)).points.length, 12);

// 11. Fit EQ: gives what Quick AutoEQ gives, never corrects where nothing was measured, and its file opens again.
const f = await import('../../../site/lib/graph-fit.ts');
const { createFitRunner } = await import('../../../site/lib/autoeq-runner.ts');
const { fitLouderEq } = await import('../../../site/lib/louder-fit.ts');
const runner = createFitRunner(() => { throw Error('not used'); }, { website: true, louder: fitLouderEq });
const run = async request => (await runner(request)).results;
const bump = (hz, at, db, width) => db * Math.exp(-((Math.log2(hz / at) / width) ** 2));
const phone = curve(hz => 90 + bump(hz, 60, 5, 1.5) - bump(hz, 5000, 7, .5) + bump(hz, 8500, 6, .3)), aim = curve(hz => bump(hz, 40, 4, 1.2) + bump(hz, 3000, 9, 1));
const names = { headphones: 'Ünit & “X” / 2', goal: 'Target (rev. 2)', target: true };
for (const bands of [5, 20]) {
  const fit = await f.fitGraphEq({ headphone: phone, goal: aim, bands, names, run }), [same] = await run({ raw: phone, targets: [aim], kind: 'export', method: 'joint', bands, sampleRate: 48000 });
  assert.equal(fit.filters.length, bands); assert.ok(fit.after < fit.before / 2 && fit.after < (bands === 5 ? 2 : .6), `${bands} bands: ${fit.before} to ${fit.after}`);
  fit.filters.forEach((filter, i) => { near(filter.hz, same.filters[i].hz, 'the same filters as Quick AutoEQ', .5); near(filter.gain, same.filters[i].gain, 'and gains', .05); });
  assert.deepEqual([fit.covers, fit.limit], [null, null]);
  const file = f.graphFitFile(fit), again = readGraphFile(file.filename, bytes(file.text));
  assert.equal(file.filename, `Ünit-X-2_Target-rev-2_${bands}-band_Parametric-EQ_yinyangeq.txt`); assert.match(file.text, /^# Created on yinyangeq\.com with Graph Viewer\n/); assert.equal(again.kind, 'eq');
  const levels = f.graphFitLevels(fit), opened = l.presetEq(again.preset, 'x'); near(levels.preamp[0], opened.preamp[0], 'the preamp shown is the one in the file', 1e-6); near(levels.loudness[0], opened.loudness[0], 'and so is the loudness', .02);
  const side = f.graphFitFile({ ...fit, side: 'Left', target: false }); assert.match(side.filename, /_to-Target-rev-2_Left-side_/); assert.match(side.text, /# Fitted to the left side only\./); assert.doesNotMatch(side.text, /^# Target:/m); assert.equal(again.preset.channels[0].filters.length, bands); assert.ok(again.preset.channels[0].preampDb <= 0);
  const reopened = l.presetEq(again.preset, 'x').points.average, drawn = l.fitEq(fit, 'y').points.average;
  for (const hz of [25, 100, 1000, 4000, 12000]) near(g.levelAt(reopened, hz), g.levelAt(drawn, hz), `the file is the EQ drawn at ${hz} Hz`, .02);
}
// Louder goes on the same headphone beside the closest match, so its name, file and numbers must tell them apart.
const [closest, loudest] = await Promise.all([false, true].map(louder => f.fitGraphEq({ headphone: phone, goal: aim, bands: 10, louder, names, run })));
assert.equal(closest.louderBy, undefined); assert.ok(loudest.louderBy >= .5 && loudest.after < loudest.before);
near(loudest.louderBy, f.graphFitLevels(loudest).loudness[0] - f.graphFitLevels(closest).loudness[0], 'the gain is the difference between the two files', 1e-9);
assert.deepEqual([closest, loudest].map(fit => l.fitEq(fit, 'x').name), ['Target (rev. 2), 10 bands', 'Target (rev. 2), 10 bands, louder']);
assert.match(f.graphFitFile(loudest).filename, /_10-band-Louder_/);
assert.equal((await f.fitGraphEq({ headphone: aim, goal: aim, bands: 5, louder: true, names, run })).louderBy, 0, 'nothing to win back');
const part = f.fitCurves(phone.filter(([hz]) => hz > 200 && hz < 8000), aim);
assert.ok(part.covers[0] > 200 && part.covers[1] < 8000 && [part.raw, part.target].every(points => points[0][0] === part.covers[0] && points.at(-1)[0] === part.covers[1]), 'both curves end where the shorter one does');
assert.ok(f.fitCurves(curves.loud, aim).raw.every(([, db]) => db === 0), 'the recorded level does not matter');
assert.throws(() => f.fitCurves(curves.wild, aim), /too extreme/); assert.throws(() => f.fitCurves(phone.filter(([hz]) => hz > 1000 && hz < 4000), aim), /share enough/); assert.throws(() => f.fitCurves([], aim), /two curves/);
const dense = Array.from({ length: 30_000 }, (_, i) => [20 * 1000 ** (i / 29_999), Math.sin(i / 3000)]);
assert.ok(f.fitCurves(dense, aim).raw.length <= 20_000, 'very long files are thinned for the fitter');

{
// Headphones from an EQ tool or a search. The average is drawn from both sides, and Fit EQ still gets what Quick AutoEQ fits.
const { forFit, headphoneCurve, placedHeadphone, placeSetup } = await import('../../../site/lib/graph-setup.ts');
const { averageChannels } = await import('../../../site/lib/channel-balance.ts');
const narrowPeak = (by, from = 20, to = 20000) => curve(hz => by + bump(hz, 6100, 8, .06)).filter(([hz]) => hz >= from && hz <= to * 1.0001);
const measurement = (id, left, right = left, extra = {}) => ({ id, name: 'Pair', device: 'Pair', type: 'ie', rig: '', fit: '', notes: '', source: 'Pair.txt', origin: 'upload', createdAt: 0, points: averageChannels(left, right), leftPoints: left, rightPoints: right, ...extra });
const [whole, short] = [[20, 20000], [100, 10000]].map(([from, to]) => measurement(`m${from}`, narrowPeak(1, from, to), narrowPeak(-1, from, to))), [wide, limited] = [whole, short].map(row => l.addCurves([], [headphoneCurve(row)])[0]);
for (const entry of [wide, limited]) for (const [hz, db] of entry.channels.average) near(db, (g.levelAt(entry.channels.left, hz) + g.levelAt(entry.channels.right, hz)) / 2, 'the average lies between its sides', 1e-9);
assert.deepEqual([limited.channels.average[0][0], limited.channels.average.at(-1)[0]], [short.leftPoints[0][0], short.leftPoints.at(-1)[0]]); assert.equal(g.levelText(l.drawnPoints(limited), 15000, false), null, 'no level where nothing was measured');
const equal = l.presetEq(parseEqPresetText('Preamp: -4 dB\nFilter 1: ON PK Fc 100 Hz Gain 4 dB Q 1', 'E'), 'e'), [wideEq] = l.attachEq([wide], wide.id, equal);
assert.equal(l.ownPoints(forFit(wide)), whole.points, 'a full pair is fitted from the very points Quick AutoEQ takes'); assert.deepEqual(l.drawnPoints(forFit(wideEq)), g.withEq(whole.points, equal.points.average), 'also as the goal');
assert.deepEqual(f.fitCurves(l.ownPoints(forFit(wide)), aim), { raw: g.cleanCurve(whole.points), target: f.fitCurves(whole.points, aim).target, covers: null });
assert.equal(l.ownPoints(forFit(wide), 'left'), wide.channels.left); assert.deepEqual(f.fitCurves(l.ownPoints(forFit(limited)), aim).covers, [short.leftPoints[0][0], short.leftPoints.at(-1)[0]], 'a shorter pair is fitted only where both sides were measured, and Fit EQ says so');
assert.equal(headphoneCurve(measurement('apart', narrowPeak(0, 20, 300), narrowPeak(0, 3000, 20000))).channels, undefined, 'sides without a common range stay one line');
// One name can stand for two measurements. The same file, or one catalog headphone, is there once.
const single = (id, by, extra = {}) => ({ ...measurement(id, curves.flat), name: 'left ear', source: 'left ear.txt', points: curve(hz => bump(hz, 3000, by, 1)), leftPoints: undefined, rightPoints: undefined, ...extra });
let ears = placeSetup([], { headphone: single('a', 6), from: 'Quick AutoEQ' }).entries; const put = row => { const placed = placeSetup(ears, { headphone: row, from: 'Quick AutoEQ' }); ears = placed.entries; return [placed.added.length, placed.left.length, ears.length]; };
assert.deepEqual(put(single('b', -9)), [1, 0, 2], 'measured again under the same name'); assert.deepEqual(put(single('c', -9)), [0, 0, 2], 'the same file opened twice'); assert.deepEqual(put(single('b', 3)), [1, 0, 3], 'a saved headphone that got a new file');
assert.equal(placedHeadphone(ears, single('b', -9, { name: 'Renamed' })), ears[1]); assert.deepEqual([...l.curveNames(ears).values()], ['left ear', 'left ear (2)', 'left ear (3)']);
const catalog = (id, by) => single(id, by, { origin: 'imported', source: 'https://example.com/a.csv' }); assert.deepEqual([put(catalog('d', 1)), put(catalog('e', 1))], [[1, 0, 4], [0, 0, 4]]);
// Saving, the page's own list and the graph kept in the tab all round a headphone. It is still the same one, whichever way it comes back.
const { parseMeasurement } = await import('../../../site/lib/measurement.ts'), session = await import('../../../site/lib/graph-session.ts');
const uneven = [curve(hz => bump(hz, 950, 9, .05) + bump(hz, 6100, 8, .06)), curve(hz => 1.23456 * Math.sin(Math.log(hz) * 3))], own = measurement('own', ...uneven, { rig: 'Rig unknown', leftLevelDb: 71.23456, rightLevelDb: 70 });
const keptEntries = entries => session.unpackGraph(session.packGraph({ entries, align: at1k, level: 75, levels: 'auto', frequencies: 'full', baselineId: '', held: 1000, type: null, eqOn: '', front: 'target', checked: [] })).entries;
for (const row of [own, single('own', 7.77777, { rig: 'Rig unknown' })]) {
  const stored = parseMeasurement(JSON.parse(JSON.stringify(row))), shown = placeSetup([], { headphone: row, from: 'Quick AutoEQ' }).entries, later = keptEntries(shown), handed = later[0].measured;
  for (const entries of [shown, later, keptEntries(later), placeSetup([], { headphone: stored, from: 'Quick AutoEQ' }).entries]) for (const again of [row, stored, handed, parseMeasurement(handed), { ...stored, id: 'opened twice' }]) assert.equal(placedHeadphone(entries, again), entries[0], 'a rounded copy is the same headphone');
}
const [shownOwn] = placeSetup([], { headphone: own, from: 'Quick AutoEQ' }).entries, sidesChanged = [{ leftPoints: own.rightPoints, rightPoints: own.leftPoints, leftLevelDb: 70, rightLevelDb: 71.23456 }, { leftLevelDb: 70, rightLevelDb: 71.23456 }, { leftPoints: undefined, rightPoints: undefined }];
for (const change of sidesChanged) { const placed = placeSetup([shownOwn], { headphone: { ...own, ...change }, from: 'Quick AutoEQ' }); assert.deepEqual([placed.added.length, placed.entries.length, placed.headphoneId], [1, 2, placed.entries[1]?.id], 'sides that were mixed up and saved again are drawn as they are now'); }
// An EQ that waited on its own leaves the list when its headphone arrives, which is not a full graph.
const waited = placeSetup(l.addCurves([], [], [equal]), { headphone: whole, from: 'Quick AutoEQ' }); assert.deepEqual([waited.added, waited.left, waited.entries.map(entry => [entry.kind, entry.eqs.length])], [['Pair'], [], [['headphone', 1]]]);
}
{
// Averages: the mean shape in dB, whatever level each curve was recorded at, over the range they all cover.
const one = curve(hz => 90 + bump(hz, 100, 6, 1)), two = curve(hz => 40 - bump(hz, 100, 2, 1) + bump(hz, 5000, 4, .5)), mean = g.averageCurves([one, two], at1k);
for (const hz of [20, 100, 1000, 5000, 20000]) near(g.levelAt(mean, hz) - g.levelAt(mean, 1000), (g.levelAt(one, hz) - g.levelAt(one, 1000) + g.levelAt(two, hz) - g.levelAt(two, 1000)) / 2, `the average at ${hz} Hz`);
near(g.levelAt(mean, 1000), 75, 'it meets the others where they are aligned');
const louder = g.averageCurves([one.map(([hz, db]) => [hz, db + 30]), two], at1k); mean.forEach(([, db], i) => near(louder[i][1], db, 'a louder recording does not count for more'));
const cut = g.averageCurves([one, curves.partial], at1k); assert.deepEqual([cut[0][0], cut.at(-1)[0]], [curves.partial[0][0], curves.partial.at(-1)[0]], 'only where every curve has data');
assert.ok(g.averageCurves(Object.values(curves), at1k).every(([, db]) => Number.isFinite(db)), 'extreme curves average to finite levels');
assert.ok(g.averageCurves(Array.from({ length: 12 }, (_, i) => dense.map(([hz, db]) => [Math.min(20000, hz * (1 + i * 1e-6)), db])), at1k).length <= 4000, 'many long curves are thinned');
assert.deepEqual([g.averageCurves([], at1k), g.averageCurves([one, []], at1k), g.averageCurves([one.filter(([hz]) => hz < 100), one.filter(([hz]) => hz > 200)], at1k)], [[], [], []]);

const own = l.addCurves([], [
  { kind: 'headphone', name: 'Ünit “X”', points: one, by: 'A. Person' }, { kind: 'headphone', name: 'Pair', points: two, channels: l.sideCurves(one, two), channel: 'both' },
  { kind: 'target', name: 'Aim', points: aim, target: { id: 't', name: 'Aim', creator: 'Some Lab', points: aim } }, { kind: 'target', name: 'Opened', points: phone, opened: true },
]), ids = own.map(entry => entry.id), all = l.addAverages(own, ids, at1k);
assert.deepEqual(all.entries.filter(entry => entry.averageOf).map(entry => entry.name).sort(), ['Average of 2 headphones', 'Average of 2 targets'], 'headphones and targets are averaged apart'); assert.equal(all.problem, undefined);
for (const column of ['headphone', 'target']) { const top = all.entries.find(entry => entry.kind === column); assert.equal(top.name, `Average of 2 ${column}s`, 'an average starts at the top of its column'); assert.deepEqual(top.averageOf, own.filter(entry => entry.kind === column).map(entry => entry.name)); }
assert.deepEqual(own.map(entry => entry.id), ids, 'the curves themselves are left alone');
const twice = l.addAverages(all.entries, ids, at1k); assert.equal(twice.entries.length, all.entries.length); assert.match(twice.problem, /already on the graph/);
assert.match(l.addAverages(own, [ids[0], ids[2]], at1k).problem, /at least two headphones or two targets/, 'a headphone and its goal are not averaged together');
const fullGraph = l.addCurves([], Array.from({ length: l.MAX_CURVES }, (_, i) => ({ kind: 'headphone', name: `H${i}`, points: one }))); assert.match(l.addAverages(fullGraph, fullGraph.map(entry => entry.id), at1k).problem, /holds 12 curves/);
const equalized = l.attachEq(own, ids[0], l.presetEq(readGraphFile('a.txt', bytes('Preamp: -4 dB\nFilter 1: ON PK Fc 100 Hz Gain 4 dB Q 1')).preset, 'e')), mixed = l.addAverages(equalized, ids.slice(0, 2), at1k);
assert.equal(mixed.added[0], 'Average of 2 headphones, some with EQ'); assert.ok(g.levelAt(mixed.entries.find(entry => entry.averageOf).points, 100) - g.levelAt(all.entries.find(entry => entry.averageOf && entry.kind === 'headphone').points, 100) > 1.5, 'EQs that are on are part of the average');

// Downloads: each file opens again as what it was, and several come in one ZIP that other programs can read.
const d = await import('../../../site/lib/graph-download.ts'), { crc32 } = await import('node:zlib');
const day = new Date(2026, 0, 2, 3, 4, 6), names2 = l.curveNames(all.entries), zipped = d.graphDownload(all.entries.map(entry => ({ entry, title: names2.get(entry.id) })), day);
function unzip(data) {
  const view = new DataView(data.buffer), text = (at, size) => new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(at, at + size)), end = data.length - 22, files = [];
  assert.equal(view.getUint32(end, true), 0x06054b50);
  for (let i = 0, at = view.getUint32(end + 16, true); i < view.getUint16(end + 10, true); i++) {
    assert.equal(view.getUint32(at, true), 0x02014b50); const size = view.getUint32(at + 20, true), named = view.getUint16(at + 28, true), start = view.getUint32(at + 42, true), name = text(at + 46, named);
    assert.equal(view.getUint32(start, true), 0x04034b50); assert.equal(text(start + 30, named), name); const body = data.subarray(start + 30 + named, start + 30 + named + size);
    assert.equal(view.getUint32(at + 16, true), crc32(body), 'the checksum matches'); files.push({ name, text: text(start + 30 + named, size) }); at += 46 + named;
  }
  return files;
}
const files = unzip(zipped.contents); assert.deepEqual([zipped.count, zipped.mime, files.length, new Set(files.map(file => file.name)).size], [7, 'application/zip', 7, 7]); assert.match(zipped.filename, /\.zip$/);
const reopened = files.map(file => readGraphFile(file.name, bytes(file.text))); assert.ok(reopened.every(file => file.kind === 'curve'));
assert.equal(reopened.filter(file => namesTarget(file.name)).length, 3, 'targets open as targets'); assert.equal(pairSides(reopened).filter(row => 'left' in row).length, 1, 'left and right open as one headphone');
const sides = pairSides(reopened).find(row => 'left' in row); near(g.levelAt(sides.left.points, 1000) - g.levelAt(sides.right.points, 1000), g.levelAt(one, 1000) - g.levelAt(two, 1000), 'with their difference in level', 1e-3);
assert.match(files.find(file => file.name.startsWith('Ünit-X')).text, /measured by A\. Person/); assert.match(files.find(file => /Average-of-2-headphones/.test(file.name)).text, /The average of Ünit “X” and Pair\./);
const single = d.graphDownload([{ entry: equalized[0], title: 'Ünit “X”' }], day); assert.equal(single.count, 1); assert.match(single.filename, /_Response-with-EQ_.*\.txt$/); assert.match(single.contents, /With this EQ: a\. Its preamp is left out\./); assert.equal(d.graphDownload([]), null);
const { uniqueNames } = await import('../../../site/lib/zip.ts'); assert.deepEqual(uniqueNames(['a.txt', 'A.txt', 'a_2.txt', 'a.txt'].map(filename => ({ filename, text: '' }))).map(file => file.filename), ['a.txt', 'A_2.txt', 'a_2_2.txt', 'a_3.txt']);

// The saved picture: every curve is in the legend, and no text or line leaves the picture, however long the names are.
const pic = await import('../../../site/lib/graph-image.ts');
function pen() {
  const log = [], state = { font: '', textAlign: 'left' }, size = () => Number(/(\d+)px/.exec(state.font)[1]);
  return Object.assign(state, { log, measureText: text => ({ width: [...text].length * size() * .6 }), fillText(text, x, y) { log.push({ text, x: state.textAlign === 'right' ? x - [...text].length * size() * .6 : state.textAlign === 'center' ? x - [...text].length * size() * .3 : x, y, width: [...text].length * size() * .6, size: size() }); } },
    Object.fromEntries(['beginPath', 'moveTo', 'lineTo', 'closePath', 'stroke', 'fill', 'fillRect', 'strokeRect', 'rect', 'clip', 'save', 'restore', 'setLineDash', 'scale'].map(name => [name, (...args) => { log.push({ name, args }); }])));
}
const colors = { background: '#000', text: '#fff', dim: '#aaa', grid: '#333' }, stroke = { color: '#5ed3bd', weight: 2, dash: '12 5', sample: '11.5 5', mark: 7 };
const legend = (count, name) => Array.from({ length: count }, (_, i) => ({ rank: i + 1, name: `${name} ${i}`, details: ['Measured by someone with quite a long name', 'x'.repeat(90)], samples: i % 2 ? [{ line: stroke, label: 'L' }, { line: stroke, label: 'R' }] : [{ line: stroke }] }));
for (const groups of [[], [{ label: 'Headphones', rows: legend(1, 'One') }], [{ label: 'Headphones', rows: [] }, { label: 'Targets', rows: legend(5, 'A target with a name that needs more than one line to fit') }], [{ label: 'Headphones', rows: legend(9, 'W'.repeat(100)) }, { label: 'Targets', rows: legend(3, 'Aim') }]]) {
  const placed = g.placeCurve(one, at1k), picture = { curves: [{ points: placed.points, line: stroke, rank: 1 }], view: g.graphView([placed], 'auto', 75), range: g.FULL_RANGE, unit: 'dB', groups, caption: 'Aligned at 1.00 kHz to 75 dB. '.repeat(6), site: 'yinyangeq.com', colors, font: 'sans-serif' };
  const tool = pen(), layout = pic.pictureLayout(tool, picture); pic.drawPicture(tool, picture, layout);
  const words = tool.log.filter(row => row.text !== undefined), rows = groups.flatMap(group => group.rows);
  assert.ok(words.every(({ x, y, width }) => x >= 0 && x + width <= pic.PICTURE_WIDTH + 1e-6 && y > 0 && y < layout.height), 'all text is inside the picture');
  assert.ok(words.every(({ size }) => size * 375 / pic.PICTURE_WIDTH >= 7.5) && layout.blocks.every(({ row, name }) => name.every(part => words.some(({ text, size }) => text === part && size * 375 / pic.PICTURE_WIDTH >= 9)) && row.name), 'the text can still be read at the width of a phone');
  assert.equal(layout.blocks.length, rows.length); for (const row of rows) assert.ok(words.some(({ text }) => text === String(row.rank)));
  assert.equal(layout.blocks.map(({ name }) => name.join('')).join('').replace(/\s/g, ''), rows.map(row => row.name).join('').replace(/\s/g, ''), 'names are never cut short');
  for (const [i, block] of layout.blocks.entries()) { const next = layout.blocks[i + 1]; if (next?.x === block.x) assert.ok(next.y >= block.y + block.name.length * 30 + block.details.length * 25, 'rows do not overlap'); }
}
// Each row has its number at the end of its line, one for left and right together. The numbers never cover each other or leave the graph.
const area = { x: hz => 800 * g.graphX(hz), y: db => 300 - 3 * db, top: 20, bottom: 300 }, size = { width: 20, height: 16, gap: 6 };
const flat = (rank, db, to = 20000) => ({ rank, points: curve(() => db).filter(([hz]) => hz <= to * 1.0001) }), tag = curves => pic.lineTags(curves, g.FULL_RANGE, area, size);
assert.deepEqual(tag([flat(1, 60), flat(2, 20)]).map(({ rank, y }) => [rank, Math.round(y)]).sort(), [[1, 120], [2, 240]], 'a number with room stays at its line');
assert.deepEqual(tag([flat(1, 50), flat(1, 60)]).map(({ rank, y }) => [rank, Math.round(y)]), [[1, 135]]); assert.deepEqual(tag([{ rank: undefined, points: curves.flat }, { rank: 1, points: [] }]), []);
for (const many of [Array.from({ length: 12 }, (_, i) => flat(i + 1, 40)), Array.from({ length: 12 }, (_, i) => flat(i + 1, i % 2 ? 1e4 : -1e4)), Array.from({ length: 12 }, (_, i) => flat(i + 1, 40 + i, i < 6 ? 5000 : 20000))]) {
  const tags = tag(many); assert.deepEqual(tags.map(({ rank }) => rank).sort((a, b) => a - b), many.map(({ rank }) => rank), 'one number for each row');
  assert.ok(tags.every(({ y }) => y >= 28 - 1e-6 && y <= 292 + 1e-6), 'inside the graph'); assert.ok(tags.every((a, i) => tags.every((b, j) => i === j || Math.abs(a.x - b.x) >= size.width || Math.abs(a.y - b.y) >= size.height - 1e-6)), 'apart from each other');
}
assert.ok(tag(Array.from({ length: 30 }, (_, i) => flat(i + 1, 40))).every(({ y }) => y >= 20 && y <= 300), 'too many for the height still stay inside');
// In Mono, lines of one kind carry twelve different shapes, and every line that is in view shows its own.
const outlines = Array.from({ length: l.MAX_CURVES }, (_, i) => `${pic.isHollow(i)} ${pic.markShape(i, 0, 0, 10).map(spot => spot.map(Math.round))}`); assert.equal(new Set(outlines).size, l.MAX_CURVES);
for (let mark = 0; mark < l.MAX_CURVES; mark++) for (const width of [260, 900]) { assert.ok(pic.markPlaces(one, mark, width, g.FULL_RANGE).length >= Math.floor(width / 120)); assert.equal(pic.markPlaces(one, mark, width, [1000, 2000]).every(([hz]) => hz >= 1000 && hz <= 2000), true); }
assert.equal(pic.markPlaces(curves.flat.filter(([hz]) => hz > 900 && hz < 1000), 3, 260, g.FULL_RANGE).length, 1, 'a short line too'); assert.deepEqual(pic.markPlaces(curves.partial, 0, 260, [20, 100]), []);
}

{
// Left and right opened one after the other become one headphone, in place, and keep what was already set.
const file = (name, points, extra = {}) => ({ kind: 'headphone', name, points, opened: true, ...extra }), first = l.addCurves([], [goalRow(), file('IEM L', curves.small.map(([hz, db]) => [hz, db + 2]))]);
function goalRow() { return { kind: 'target', name: 'Goal', points: curves.flat, source: 'target:goal' }; }
const colored = first.map(entry => entry.name === 'IEM L' ? { ...entry, color: '#123456', offset: 3 } : entry), joined = l.addCurves(colored, [file('IEM R', curves.small)]), pair = joined[1];
assert.deepEqual([joined.length, pair.id, pair.name, pair.channel, pair.color, pair.offset], [2, colored[1].id, 'IEM', 'both', '#123456', 3]);
assert.notEqual(l.lineKey(pair), l.lineKey(colored[1]), 'an EQ or average made from one side is not taken for one of both'); assert.equal(l.lineKey(colored[1]), l.lineKey({ ...colored[1], offset: 9, color: 2, visibility: 'faded' }));
near(g.levelAt(pair.channels.left, 1000) - g.levelAt(pair.channels.right, 1000), 2, 'with left as left, whichever came first', 1e-9);
near(g.levelAt(l.addCurves(l.addCurves([], [file('IEM R', curves.small)]), [file('IEM L', curves.small.map(([hz, db]) => [hz, db + 2]))])[0].channels.left, 1000), g.levelAt(pair.channels.left, 1000), 'and the other way round', 1e-9);
for (const row of [file('IEM L', curves.small), file('Other R', curves.small), file('IEM R', curves.small, { kind: 'target' }), file('IEM R', curves.small, { opened: undefined })]) assert.equal(l.joinSide(first, row), null, 'anything else stays apart');
assert.equal(l.joinSide(joined, file('IEM L', curves.small)), null, 'a pair that is complete is left alone');
const twelve = l.addCurves(first, Array.from({ length: l.MAX_CURVES - 2 }, (_, i) => ({ kind: 'headphone', name: `H${i}`, points: curves.flat }))); assert.equal(twelve.length, l.MAX_CURVES); assert.ok(l.addCurves(twelve, [file('IEM R', curves.small)])[1].channels, 'the second side fits on a full graph');

// Undo: removed curves return to their places, and curves that stayed keep later changes.
const later = joined.filter(entry => entry.id !== pair.id).map(entry => ({ ...entry, visibility: 'faded' })), back = l.putBack(later, joined);
assert.deepEqual([back.map(entry => entry.id), back[0].visibility, back[1] === pair], [joined.map(entry => entry.id), 'faded', true]);
const four = l.addCurves([], [...['A', 'B', 'C', 'D'].map(name => ({ kind: 'headphone', name, points: curves.flat })), goalRow()]), [, b, , last] = four;
assert.equal(l.putBack([last, b, four[4]], four).map(entry => entry.name).join(' '), 'A D C B Goal', 'an order changed since stays, around the ones that are back');
assert.deepEqual([l.canCompare(four, b.id), l.canCompare([b], b.id), l.canCompare(four, 'gone')], [true, false, false]);

// The graph kept while other pages are open: what comes back draws the same lines, with the same choices.
const k = await import('../../../site/lib/graph-session.ts'), { GRAPH_SESSION_KEY, forgetTab } = await import('../../../site/lib/tab-memory.ts');
const { isSiteBrowserKey, SYNC_KEYS } = await import('../../../site/lib/browser-sync.mjs');
assert.ok(isSiteBrowserKey(GRAPH_SESSION_KEY), 'erasing browser data erases the graph'); assert.ok(!SYNC_KEYS.includes(GRAPH_SESSION_KEY), 'the graph is never synced');
const fitted = l.fitEq(await f.fitGraphEq({ headphone: phone, goal: aim, bands: 5, names, run }), 'fit:x'), ears2 = l.presetEq(parseEqPresetText('Channel: L\nFilter 1: ON PK Fc 3000 Hz Gain 8 dB Q 2\nChannel: R\nFilter 2: ON PK Fc 3000 Hz Gain 2 dB Q 2', 'Ears'), 'eq:ears');
const whole = l.attachEq(l.attachEq(joined, pair.id, ears2), pair.id, fitted), graph = { entries: whole, align: { kind: 'range', from: 250, to: 2500 }, level: 80, levels: [40, 90], frequencies: 'fit', baselineId: whole[0].id, held: 3000, type: 'ie', eqOn: pair.id, front: 'headphone', checked: [pair.id] };
const again = k.unpackGraph(k.packGraph(graph)); assert.ok(again);
const { entries: before, ...choices } = graph, { entries: after, ...kept } = again; assert.deepEqual(kept, choices);
for (const [i, entry] of after.entries()) {
  assert.deepEqual([entry.id, entry.name, entry.kind, entry.color, entry.offset, entry.eqId, entry.eqOn, l.hasSides(entry), l.shownSides(entry)], [before[i].id, before[i].name, before[i].kind, before[i].color, before[i].offset, before[i].eqId, before[i].eqOn, l.hasSides(before[i]), l.shownSides(before[i])]);
  for (const side of ['average', 'left', 'right']) for (const hz of [25, 400, 3000, 12000]) near(g.levelAt(l.drawnPoints(entry, side), hz), g.levelAt(l.drawnPoints(before[i], side), hz), `${entry.name}, ${side}, ${hz} Hz`, 1e-3);
}
const [plainEq, earsEq] = [after[1].eqs.find(eq => eq.fit), after[1].eqs.find(eq => !eq.fit)]; assert.ok(plainEq.points.left === plainEq.points.average && earsEq.points.left !== earsEq.points.average, 'an EQ alike for both ears still has one line');
assert.equal(f.graphFitFile(plainEq.fit).text.replace(/^#.*$/gm, ''), f.graphFitFile(fitted.fit).text.replace(/^#.*$/gm, ''), 'an EQ made here still downloads the same');
assert.deepEqual(k.unpackGraph(k.packGraph({ ...graph, entries: [], baselineId: '', eqOn: '', checked: [] })).entries, [], 'a cleared graph stays cleared');
const packed = JSON.parse(k.packGraph(graph)), bent = change => { const copy = structuredClone(packed), inner = JSON.parse(copy.graph); change(copy, inner); return JSON.stringify({ ...copy, graph: JSON.stringify(inner) }); };
assert.ok(k.unpackGraph(bent(() => {})));
for (const [what, change] of Object.entries({ 'a missing line': copy => { copy.lines.pop(); }, 'text for a number': copy => { copy.lines[0] = '20,x,30,1'; }, 'an odd line': copy => { copy.lines[0] += ',1'; }, 'an unknown kind': (_, graph) => { graph.entries[0].kind = 'script'; }, 'a color that is not one': (_, graph) => { graph.entries[1].color = 'red;x'; }, 'no EQ list': (_, graph) => { delete graph.entries[1].eqs; }, 'a broken view': (_, graph) => { graph.levels = [1]; }, 'a missing setting': (_, graph) => { delete graph.align; }, 'too many curves': (_, graph) => { graph.entries = Array(13).fill(graph.entries[0]); } })) assert.equal(k.unpackGraph(bent(change)), null, `${what} starts a new graph`);
for (const stored of [null, '', 'x', '{}', 'null', '[]']) assert.equal(k.unpackGraph(stored), null);
const biggest = { ...graph, entries: Array.from({ length: l.MAX_CURVES }, (_, i) => { const line = by => Array.from({ length: 2000 }, (_, n) => [20 * 1000 ** ((n + by) / 2000), Math.sin(n * (i + 2) + by) * 30]); return l.addCurves([], [{ kind: 'headphone', name: `Long ${i}`, points: line(0), channels: l.sideCurves(line(0), line(.5)) }])[0]; }) };
assert.ok(k.packGraph(biggest).length < 5_000_000, 'twelve of the longest pairs fit in a tab');

// Storage that is full, blocked or erased by another tab.
let store = {}, room = Infinity; const real = globalThis.sessionStorage;
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: key => store[key] ?? null, setItem: (key, value) => { if (value.length > room) throw Error('full'); store[key] = value; }, removeItem: key => { delete store[key]; } } });
assert.equal(k.loadGraph(), null); assert.equal(k.keepGraph(graph), true); assert.equal(k.loadGraph().entries.length, 2);
room = 10; assert.equal(k.keepGraph(graph), false); assert.equal(k.loadGraph(), null, 'an older graph does not come back in its place');
room = Infinity; k.keepGraph(graph); forgetTab(); assert.deepEqual(store, {}); k.keepGraph(graph); assert.deepEqual(store, {}, 'a page that is closing does not write an erased graph back');
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: real });
}

{
// Which curves found no room. A second side joins the first one, also on a full graph.
const row = (name, extra = {}) => ({ kind: 'headphone', name, points: curves.small, opened: true, ...extra }), many = Array.from({ length: l.MAX_CURVES - 1 }, (_, i) => row(`Model ${i + 1}`)), more = [row('Pair L'), row('Pair R'), row('Late'), row('Later')];
const { entries: placed, left } = l.placeCurves([], [...many, ...more]);
assert.deepEqual([placed.length, placed.at(-1).name, left.map(({ name }) => name)], [l.MAX_CURVES, 'Pair', ['Late', 'Later']]); assert.deepEqual(l.placeCurves(placed, []).left, []);

// The page itself: what it says after files are opened, and when the color picker closes.
const { all, mount, text } = await import('./workflow-harness.mjs');
const upload = (name, body = curves.small.map(([hz, db]) => `${hz.toFixed(3)},${db}`).join('\n')) => ({ name, size: body.length, arrayBuffer: async () => bytes(body).buffer });
const kit = Object.fromEntries(['Button', 'Segmented', 'Select', 'Switch'].map(name => [name, name]));
async function open() {
  const session = new Map(), page = mount('site/app/graph-viewer/page.tsx', {
    imports: { '@/components/kit': kit, '@/lib/tuning-target-options': { loadTuningTargets: async () => [], recommendedTuningTargets: () => [], tuningTargetOptions: () => [] } },
    globals: { crypto, structuredClone, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, sessionStorage: { getItem: key => session.get(key) ?? null, setItem: (key, value) => session.set(key, value), removeItem: key => session.delete(key) },
      document: { documentElement: { dataset: {} }, getElementById: () => null, querySelector: () => null, addEventListener() {}, removeEventListener() {} } },
  });
  const settle = async () => { for (let i = 0; i < 80; i++) await new Promise(setImmediate); page.render(); page.render(); };
  await settle();
  const rows = () => all(page.tree, node => node.type === 'li' && node.props['data-curve']), said = name => all(page.tree, node => node.props?.className === name).map(text);
  return { page, rows, message: () => all(page.tree, node => node.props?.className === 'graph-error').map(node => text(node.props.children[0])).join(), notes: () => said('graph-note').join('\n'),
    add: async files => { page.find(node => node.type === 'input' && node.props.type === 'file').props.onChange({ target: { files, value: '' } }); await settle(); } };
}
const models = count => Array.from({ length: count }, (_, i) => [upload(`Model ${i + 1} L.csv`), upload(`Model ${i + 1} R.csv`)]).flat(), singles = (count, from = 1) => Array.from({ length: count }, (_, i) => upload(`Phone ${from + i}.csv`));
for (const [first, then, count, message] of [
  [[], models(8), 8, ''], [[], models(13), 12, 'Added 24 of 26 files. Up to 24 can be opened at once.'], [singles(4), singles(20, 5), 12, 'Added 8 of 20 files. The graph holds 12 curves.'],
  [singles(12), singles(1, 13), 12, 'Added 0 of 1 file. The graph holds 12 curves.'], [singles(1), Array.from({ length: 25 }, (_, i) => upload(`EQ ${i}.txt`, eq)), 1, 'Added 24 of 25 files. Up to 24 can be opened at once.'],
  [[], [...models(12), upload('EQ.txt', eq)], 12, 'Added 24 of 25 files. Up to 24 can be opened at once.'], [singles(12), Array.from({ length: 25 }, (_, i) => upload(`EQ ${i}.txt`, eq)), 12, 'Added 24 of 25 files. Up to 24 can be opened at once.'],
  [[], singles(25), 12, 'Added 12 of 25 files. Up to 24 can be opened at once. The graph holds 12 curves.'], [[], [...singles(2), upload('odd.csv', 'words')], 2, 'odd: Add at least 10 frequency/gain rows between 20 Hz and 20 kHz. A row looks like this: 1000 72.5'],
]) { const view = await open(); if (first.length) await view.add(first); await view.add(then); assert.deepEqual([view.rows().length, view.message()], [count, message]); view.page.unmount(); }
{
  const view = await open(); await view.add([upload('Both.csv', `frequency,left,right\n${curves.small.map(([hz, db]) => `${hz.toFixed(3)},${db},${db + 3}`).join('\n')}`), ...singles(1)]);
  assert.deepEqual([view.rows().length, view.message()], [2, ''], 'a file with both sides is not refused'); assert.match(view.notes(), /^Both: This file has left and right columns, and only the left one is used\.$/m);
  const picker = () => all(view.page.tree, node => typeof node.type === 'function' && node.type.name === 'ColorPicker'), button = () => all(view.rows()[0], node => node.props?.['data-color-button'] !== undefined)[0];
  button().props.onClick(); view.page.render(); assert.equal(picker().length, 1);
  view.rows()[0].props.onKeyDown({ key: 'Escape' }); view.page.render(); assert.equal(picker().length, 0, 'Escape on the row closes the picker'); view.page.unmount();
}
// Both searches keep the focus in their field while a result is pressed, because Safari gives a pressed button none and the list would close.
{
  const pressed = on => { let held = false; mount('site/components/headphone-picker.tsx', { name: 'keepSearchFocus', imports: { '@/components/kit': kit }, props: { target: { closest: list => list.split(', ').includes(on) ? {} : null }, preventDefault() { held = true; } } }); return held; };
  assert.deepEqual(['button', 'summary', 'a', 'p'].map(pressed), [true, true, true, false]);
  const keepSearchFocus = () => {}, search = mount('site/app/graph-viewer/curve-search.tsx', { imports: { '@/components/headphone-picker': { keepSearchFocus } }, props: { label: 'Search', groups: [{ title: 'T', rows: [{ id: 'a', name: 'A', detail: '', added: false }] }], onPick() {} } });
  search.find(node => node.type === 'input').props.onFocus(); search.render(); assert.equal(search.find(node => node.props?.role === 'region').props.onMouseDown, keepSearchFocus); search.unmount();
  // Without a connection both say what to do, not what the browser calls it.
  const offline = async () => { throw new TypeError('Failed to fetch'); }, picker = mount('site/components/headphone-picker.tsx', { globals: { fetch: offline }, props: { rows: [], selectedId: '', headphoneType: null, onType() {}, onSelect() {}, onClear() {}, onImport: async () => {} } });
  picker.find(node => node.type === 'input').props.onFocus({ currentTarget: {} }); for (let i = 0; i < 10; i++) await new Promise(setImmediate); picker.render();
  const region = picker.find(node => node.props?.role === 'region'); assert.equal(region.props.onMouseDown.name, 'keepSearchFocus'); assert.match(text(region), /We couldn’t load the headphone list\. Try again/); assert.doesNotMatch(text(region), /Failed to fetch/); picker.unmount();
  const { importCatalogEntry } = await import('../../../site/lib/public-measurements.ts'), fetched = globalThis.fetch; globalThis.fetch = offline;
  try { await assert.rejects(importCatalogEntry({ path: 'x', name: 'S', source: 'S', type: 'ie', sha: '1', studio: { version: '1', row: 1, link: 'https://peqdb.com/studio/1' } }), /^Error: Couldn’t load this Studio measurement\. Check your connection and try again\.$/); } finally { globalThis.fetch = fetched; }
}
const closed = [], colorBox = mount('site/app/graph-viewer/color-picker.tsx', { globals: { document: { documentElement: { dataset: {} }, addEventListener() {}, removeEventListener() {} } }, imports: { '@/components/kit': kit }, props: { name: 'Phone', color: 0, onChange() {}, onClose: refocus => closed.push(refocus) } }).find(node => node.props?.role === 'dialog');
const inner = {}, blur = relatedTarget => { closed.length = 0; colorBox.props.onBlur({ currentTarget: { contains: node => node === inner }, relatedTarget }); return [...closed]; };
assert.deepEqual([blur(inner), blur(null), blur({ closest: () => ({}) }), blur({ closest: () => null })], [[], [], [], [false]], 'the picker closes when focus leaves it, and leaves the focus where it went');
}

near(g.graphX(g.graphHzAt(.37)), .37, 'the frequency axis reverses');
console.log(`PASS graph viewer: ${cases} placements stay finite and in view; alignment, limits, fits, gaps, stacked EQs, list order, headphone EQs, Fit EQ, averages, downloads, the saved picture, sides opened apart, what is said about opened files, the color picker, undo, the graph kept between pages and ${Object.keys(refused).length} refused files`);
