// Runs the real waveform component with a small stand-in for React and a canvas that keeps its pixels, on a made-up
// song. Each theme draws what its text and its color key say, Mono tells compress from expand by pattern, the dynamics
// handle follows the pointer, and a zoomed view and the arrow keys follow the playback clock when the player reports its
// position only once a second.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const WIDTH = 400, HEIGHT = 480, SCALE = HEIGHT * .21, LEFT = HEIGHT * .25;
let theme = 'dark', clipping = false, react;
/** Red, green and blue from 0 to 255 and the opacity of a color, as the component writes it. */
const rgb = color => color.startsWith('#')
  ? [...(color.length === 4 ? color.replace(/[^#]/g, digit => digit + digit) : color).matchAll(/[\da-f]{2}/gi)].map(([pair]) => parseInt(pair, 16)).concat(1)
  : color.match(/[\d.]+/g).map(Number);
const luminance = color => rgb(color).slice(0, 3).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
const contrast = (a, b) => { const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y); return (high + .05) / (low + .05); };

/** A canvas for boxes and for lines one pixel wide that run straight across or straight down. */
function canvas() {
  const pixels = new Uint8ClampedArray(WIDTH * HEIGHT * 3), pixel = (x, y) => [...pixels.subarray((y * WIDTH + x) * 3, (y * WIDTH + x) * 3 + 3)];
  let lines = [], dash = [];
  const dot = (x, y, color) => { if (x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT) for (let i = 0, at = (y * WIDTH + x) * 3; i < 3; i++, at++) pixels[at] = color[i] * color[3] + pixels[at] * (1 - color[3]); };
  const pen = {
    lineDashOffset: 0, clearRect() { pixels.fill(0); }, setLineDash(list) { dash = list; },
    fillRect(x, y, width, height) { const color = rgb(pen.fillStyle); for (let row = y; row < y + height; row++) for (let column = x; column < x + width; column++) dot(column, row, color); },
    beginPath() { lines = []; }, moveTo(x, y) { lines.push([x, y]); }, lineTo(x, y) { lines.at(-1).push(x, y); },
    stroke() {
      const color = rgb(pen.strokeStyle);
      for (const [x, from, toX, to] of lines) if (from === to && x !== toX) for (let column = x; column < toX; column++) dot(column, Math.floor(from), color);
        else for (let row = Math.ceil(from - .5); row + .5 < to; row++) if (!dash.length || (row + .5 - from + pen.lineDashOffset) % (dash[0] + dash[1]) < dash[0]) dot(Math.floor(x), row, color);
    },
  };
  const box = { left: 0, top: 0, right: WIDTH, bottom: HEIGHT, width: WIDTH, height: HEIGHT };
  return { style: {}, clientWidth: WIDTH, getBoundingClientRect: () => box, getContext: () => pen, focus() {}, pixel, isNeutral: () => pixels.every((value, i) => value === pixels[i - i % 3]) };
}

const timers = new Set(), frames = new Set(), nothing = () => {}, watcher = class { observe() {} disconnect() {} };
const world = vm.createContext({
  Event: class {}, ResizeObserver: watcher, IntersectionObserver: watcher, localStorage: { getItem: () => clipping ? 'on' : null }, document: { hidden: false, addEventListener: nothing, removeEventListener: nothing },
  window: { devicePixelRatio: 1, addEventListener: nothing, removeEventListener: nothing }, setTimeout: () => 0, clearTimeout: nothing, requestAnimationFrame: run => { frames.add(run); return run; }, cancelAnimationFrame: run => frames.delete(run),
  setInterval: run => { timers.add(run); return run; }, clearInterval: run => timers.delete(run),
  h: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }), Fragment: 'fragment',
});
const modules = new Map([
  ['react', new Proxy({}, { get: (_, name) => react[name] })], ['@/lib/graph-theme', { useSiteTheme: () => theme }], ['@/components/use-waveform-peaks', { useWaveformPeaks: () => ({}) }],
]);
function load(name) {
  if (name.endsWith('.css')) return {};
  if (!modules.has(name)) {
    const file = new URL(`../../../site/${name.replace('@/', '')}`, import.meta.url), exports = {}, path = name.startsWith('@/lib/') ? file.href + '.ts' : file.href + '.tsx';
    const code = ts.transpileModule(readFileSync(new URL(path), 'utf8'), { fileName: path, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, jsxFactory: 'h', jsxFragmentFactory: 'Fragment' } }).outputText;
    modules.set(name, exports); vm.runInContext(`(function(exports, require) {${code}\n})`, world)(exports, load);
  }
  return modules.get(name);
}
const TrackWaveform = load('@/components/track-waveform').default, { previewDynamics } = load('@/lib/dynamics-preview');

const parts = node => node && typeof node === 'object' ? [node, ...node.children.flatMap(parts)] : [];
const text = node => node && typeof node === 'object' ? node.children.map(text).join('') : typeof node === 'string' || typeof node === 'number' ? String(node) : '';
function mount(props) {
  const hooks = []; let at = 0, changed = false, effects = [], tree, now = 0;
  const same = (a, b) => a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
  const hooked = {
    useState(first) { const cell = hooks[at++] ??= { value: first, set(next) { const value = typeof next === 'function' ? next(cell.value) : next; changed ||= !Object.is(value, cell.value); cell.value = value; } }; return [cell.value, cell.set]; },
    useRef: first => hooks[at++] ??= { current: first }, useSyncExternalStore: (_, read) => read(),
    useMemo(make, needs) { const cell = hooks[at++] ??= {}; if (!same(cell.needs, needs)) Object.assign(cell, { value: make(), needs }); return cell.value; },
    useEffect(run, needs) { const cell = hooks[at++] ??= {}; if (!same(cell.needs, needs)) effects.push(() => { cell.stop?.(); Object.assign(cell, { stop: run(), needs }); }); },
  };
  const all = () => parts(tree), find = test => all().find(node => test(node.props, node.type));
  const render = () => {
    do {
      react = hooked; at = 0; changed = false; effects = []; tree = TrackWaveform(props);
      for (const { type, props: { ref } } of all()) if (ref && !ref.current) ref.current = type === 'canvas' ? canvas() : { style: {} };
      for (const run of effects) run();
    } while (changed);
  };
  render();
  return { find, set(next) { Object.assign(props, next); render(); },
    /** One turn of every timer, then the next animation frame. */
    tick() { for (const run of [...timers]) run(); if (changed) render(); now += 50; for (const run of [...frames]) { frames.delete(run); run(now); } },
    unplayed: find((p, type) => type === 'canvas' && p.role).props.ref.current, played: find((p, type) => type === 'canvas' && !p.role).props.ref.current,
    head: () => text(find(p => p.className === 'waveform-head')), slider: () => find(p => p['aria-label'] === 'Track dynamic range').props.title };
}

// 100 columns each of silence, quiet, louder and loud music. The left side of the loud part clips in its first 10 columns,
// once more shortly after them, and again much later.
const level = x => [0, .1, .3, .95][Math.floor(x / 100)], levels = sign => Float32Array.from({ length: WIDTH }, (_, x) => sign * level(x));
const waveform = { minL: levels(-1), maxL: levels(1), minR: levels(-1), maxR: levels(1), rmsL: levels(.5), rmsR: levels(.5), clip: Uint8Array.from({ length: WIDTH }, (_, x) => x >= 300 && x < 310 || x === 318 || x === 360 ? 1 : 0) };
const DURATION = 80, song = { analysis: { waveform }, position: 0, duration: DURATION, dynamicRange: 0, dynamicSliderEnabled: true, onSeek: nothing, onDynamicRangeChange: nothing };
const EXPAND = .6, COMPRESS = -.9, output = amount => previewDynamics(waveform, amount, DURATION);
/** The pixels of the left channel above its middle in one column, from `inner` to `outer`, both as levels from 0 to 1. */
const rows = (canvas, x, inner, outer) => { const list = []; for (let y = Math.ceil(LEFT - outer * SCALE); y < Math.floor(LEFT - inner * SCALE); y++) list.push({ y, color: canvas.pixel(x, y) }); return list; };
const COLOR_WORD = /\b(red|blue|gr[ae]y|white|black)\b/i;

for (theme of ['dark', 'light', 'mono']) {
  clipping = false;
  const wave = mount({ ...song }), mono = theme === 'mono', rms = wave.find(p => p.title === 'Average level inside the peaks').children[0].props.style.background;
  const peak = wave.find(p => p.title === 'Outer shape of each channel').children[0].props.style.background;
  assert.ok(rms.startsWith('linear-gradient(') && rms.endsWith(peak), `${theme}: the RMS key is a band inside the peak color, as in the wave`);
  if (mono) assert.ok(/^var\(--yy-text\)$/.test(peak) && rms.includes('var(--yy-bg)') && !rms.includes('#'), 'Mono: the key follows the ground of the page');
  else assert.ok(contrast(peak, theme === 'light' ? '#f3f5f8' : '#0a0c11') >= 3, `${theme}: the key can be seen on the page`);

  // Expand: quiet music gets quieter, so the source sticks out around the output.
  wave.set({ dynamicRange: EXPAND });
  const quiet = 190, shrunk = output(EXPAND).maxL, ground = wave.unplayed.pixel(0, 0), source = rows(wave.unplayed, quiet, shrunk[quiet] + .02, level(quiet) - .01);
  assert.ok(shrunk[quiet] < level(quiet) / 2 && shrunk.every((value, x) => value <= waveform.maxL[x]), 'Expanding never makes a part louder');
  if (mono) {
    assert.ok(source.length > 1 && source.every(({ color }) => String(color) === '0,0,0'), 'Mono expand: nothing is drawn between the output and the outline of the source');
    assert.deepEqual([wave.unplayed, wave.played].map(layer => [-1, 1].map(side => String(layer.pixel(quiet, Math.round(LEFT + side * level(quiet) * SCALE) - (side < 0 ? 1 : 0))))), [['255,255,255', '255,255,255'], ['140,140,140', '140,140,140']], 'Mono expand: both edges of the source are marked, in the shade the wave does not have there');
  } else {
    assert.ok(source.length > 1 && source.every(({ color: [r, g, b] }) => String([r, g, b]) !== String(ground) && r <= g && r <= b && b - r < 40), `${theme} expand: the source is drawn in gray, not in the red of the output`);
    assert.ok([wave.played, wave.unplayed].map(layer => layer.pixel(350, LEFT + 4)).every(([r, g, b]) => r > g && r > b), `${theme} expand: the output is red`);
    assert.ok(wave.head().includes('Red: estimated output · gray: source') && !/blue/i.test(wave.head() + wave.slider()), `${theme} expand: the text names the colors that are drawn`);
  }
  const outside = layer => { let count = 0; for (let x = 0; x < WIDTH; x++) count += rows(layer, x, level(x) + .06, 1.1).filter(({ color }) => String(color) !== String(ground)).length; return count; };
  const expanded = outside(wave.unplayed), expandText = wave.head();
  assert.equal(expanded, 0, `${theme} expand: nothing reaches beyond the source`);

  // Compress: quiet music gets louder than the source.
  wave.set({ dynamicRange: COMPRESS });
  assert.ok(outside(wave.unplayed) > 1000, `${theme} compress: the output reaches beyond the source`);
  if (!mono) { assert.ok(wave.head().includes('Blue: estimated output · gray: source')); continue; }
  const louder = output(COMPRESS).maxL;
  for (const layer of [wave.unplayed, wave.played]) {
    const lit = x => rows(layer, x, level(x) + .1, louder[x] - .05).filter(({ color }) => String(color) !== '0,0,0').map(({ y }) => y);
    for (let x = 150; x < 190; x++) {
      const here = lit(x), next = lit(x + 1), all = rows(layer, x, level(x) + .1, louder[x] - .05).length;
      assert.ok(all > 8 && here.length > 0 && here.length < all / 2, 'Mono compress: what is louder than the source is hatched, not filled');
      assert.ok(here.every(y => !here.includes(y - 1)) && next.some(y => here.includes(y + 1)), 'Mono compress: the hatching runs diagonally');
    }
  }
  assert.notEqual(wave.head(), expandText, 'Mono: compress and expand are explained differently');
  assert.ok(/Hatched/.test(wave.head()) && !/Hatched/.test(expandText), 'Mono: only compress mentions the hatching');
  for (const words of [wave.head(), wave.slider(), expandText]) assert.ok(/Solid: estimated output, outline: source/.test(words) && !COLOR_WORD.test(words), 'Mono: the text names patterns, no colors');
  for (const layer of [wave.unplayed, wave.played]) assert.ok(layer.isNeutral(), 'Mono: no color is drawn');
  assert.deepEqual([wave.unplayed.pixel(350, LEFT + 4), wave.played.pixel(350, LEFT + 4), wave.played.pixel(0, 0)].map(String), ['140,140,140', '255,255,255', '0,0,0'], 'Mono: unplayed gray, played white, on black');
}

for (theme of ['dark', 'mono']) {
  clipping = true;
  const wave = mount({ ...song }), mark = theme === 'mono' ? '255,255,255' : '255,77,94', top = Math.round(LEFT - SCALE) - 1, bottom = Math.round(LEFT + SCALE);
  const marked = (x, from = top, to = bottom) => { for (let y = from; y <= to; y++) if (String(wave.unplayed.pixel(x, y)) !== mark) return false; return true; };
  assert.ok([300, 305, 318, 360].every(x => marked(x, top, top) && marked(x, bottom, bottom)) && !marked(314, top, top), `${theme}: every clipped column has its marks at the edges`);
  assert.deepEqual([300, 305, 318, 360].map(x => marked(x)), theme === 'mono' ? [true, false, false, true] : [false, false, false, false], `${theme}: only Mono has a line across the channel, one for clipping that belongs together`);
}

// The heading above the waveform takes another line once the preview is shown, which moves the waveform under the pointer.
const area = { top: 100, height: 100 }, amounts = [], dragged = mount({ ...song, onDynamicRangeChange: amount => { amounts.push(Math.round(amount * 100)); area.top = amount ? 116 : 100; } });
const drag = (what, clientY) => dragged.find(p => p['aria-label'] === 'Track dynamic range').props[what]({ clientY, isPrimary: true, preventDefault: nothing, currentTarget: { parentElement: { getBoundingClientRect: () => ({ ...area }) }, setPointerCapture: nothing, hasPointerCapture: () => false } });
drag('onPointerDown', 150); for (const y of [153, 156, 159]) drag('onPointerMove', y);
drag('onPointerUp', 159); drag('onPointerMove', 180);
assert.deepEqual(amounts, [0, -10, -20, -30], 'The dynamics handle follows the pointer evenly while the waveform moves, and not after it is let go');

// The player reports 10 s while the clock has moved on.
theme = 'dark'; clipping = false;
let clock = 10, sought;
const zoomed = mount({ ...song, zoom: 8, playing: true, position: 10, getPlaybackPosition: () => clock, onSeek: seconds => { sought = seconds; clock = seconds; } });
const playhead = zoomed.find(p => p.className === 'waveform-playhead').props.ref.current, firstLabel = () => text(zoomed.find(p => p.className === 'waveform-ruler'));
const press = (key, shiftKey = false) => { const { props } = zoomed.find((p, type) => type === 'canvas' && p.role); props.onKeyDown({ key, shiftKey, preventDefault: nothing, stopPropagation: nothing }); props.onKeyUp({ key }); return +sought.toFixed(3); };
clock = 14.9; zoomed.tick(); const before = firstLabel();
assert.equal(playhead.style.visibility, 'visible');
clock = 15.2; zoomed.tick();
assert.equal(playhead.style.visibility, 'visible', 'A zoomed view turns its page when the clock leaves it');
assert.notEqual(firstLabel(), before, 'The time scale turns with it');
clock = 10.8; assert.equal(press('ArrowRight'), 11.05, 'The right arrow moves on from the playhead');
clock = 10.8; assert.equal(press('ArrowLeft'), 10.55, 'The left arrow moves back from the playhead');
clock = 10.8; assert.equal(press('ArrowRight', true), 11.8);
zoomed.set({ playing: false }); assert.equal(timers.size, 0, 'A paused player does not watch the clock');
console.log('PASS waveform component: colors, patterns, text and key agree in Dark, Light and Mono, clipping marks, an even drag of the dynamics handle, and page turns and arrow keys by the playback clock. Made-up song only.');
