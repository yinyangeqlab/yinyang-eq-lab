// Paints the homepage's night sky and its two coasts, once per size. The shader in night-scene.ts animates them.
//
// Each skyline is an EQ curve: a bass shelf at the edge of the page, bells, and a treble roll-off towards the
// middle. The rock under it is drawn with brush strokes, far range first. Everything is seeded, so the same size always
// gives the same picture. A is the red coast on the left; B is the blue one, drawn mirrored on the right.

/** Where things stand, in CSS pixels from the top left of the artwork. */
export type SceneLayout = {
  width: number; height: number;
  /** The waterline. */
  horizon: number;
  /** Centre and radius of the yin-yang. */
  cx: number; cy: number; radius: number;
  /** Height of the tallest peak. */
  rise: number;
};

type Point = [number, number];
export type ScenePaint = {
  sky: HTMLCanvasElement;
  land: HTMLCanvasElement;
  /** The lines along the crests and ridges: red is the bright core, green its glow. */
  lines: HTMLCanvasElement;
  /** Height of all three pictures. The shore comes down a little past the waterline. */
  tall: number;
  /** The outline of the land from left to right, so the flying carpets can pass behind it. */
  skyline: Point[];
};

type Peak = { x: number; h: number; w: number; i: number };

const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const soft = (x: number) => {
  const i = Math.floor(x), f = x - i, k = f * f * (3 - 2 * f);
  return hash(i) + (hash(i + 1) - hash(i)) * k;
};
const rough = (x: number) => (soft(x) * .55 + soft(x * 2.1 + 7) * .28 + soft(x * 4.3 + 3) * .17) * 2 - 1;
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(",");

const SIDES = ["A", "B"] as const;
// One EQ curve for each range, far range first, measured from the page edge (0) to the middle (1). It rests at a level,
// [height, where the treble starts to fall, how far the fall takes]; the bass shelf adds [height, corner, width of its
// slope] and each bell [centre, gain, width]. The far red range is a listening target: raised bass, a dip, the ear's
// own broad peak near 3 kHz and a falling treble. The far blue one is a brighter tuning.
type Curve = { level: [number, number, number]; shelf: [number, number, number]; bells: [number, number, number][] };
const CURVES: Record<"A" | "B", Curve[]> = {
  A: [
    { level: [.36, .40, .42], shelf: [.30, .05, .17], bells: [[.385, .68, .105], [.225, -.07, .05], [.590, .16, .042], [.685, .07, .028]] },
    { level: [.27, .16, .50], shelf: [.12, .0, .10], bells: [[.135, .26, .062], [.235, -.07, .030], [.365, .17, .075], [.505, .06, .035]] },
    { level: [.10, .20, .36], shelf: [.22, .03, .17], bells: [[.270, .12, .060], [.400, .045, .040]] },
    { level: [.05, .10, .30], shelf: [.13, .05, .20], bells: [] },
  ],
  B: [
    { level: [.34, .36, .46], shelf: [.20, .0, .13], bells: [[.130, .14, .050], [.315, .70, .082], [.215, -.05, .030], [.480, .30, .062], [.635, .14, .040]] },
    { level: [.22, .14, .48], shelf: [.34, .03, .16], bells: [[.205, .14, .040], [.395, .24, .078], [.540, .05, .032]] },
    { level: [.12, .14, .36], shelf: [.12, .0, .10], bells: [[.105, .16, .058], [.320, .10, .060]] },
    { level: [.05, .08, .28], shelf: [.11, .07, .20], bells: [] },
  ],
};
const fall = (u: number, from: number, width: number) => { const t = clamp((u - from) / width, 0, 1); return 1 - t * t * (3 - 2 * t); };
const gainAt = ({ level, shelf, bells }: Curve, u: number) => Math.max(0, bells.reduce(
  (sum, [centre, gain, width]) => sum + gain / Math.pow(1 + ((u - centre) / width) ** 2, 1.3),
  level[0] * fall(u, level[1], level[2]) + shelf[0] * fall(u, shelf[1], shelf[2])));
// Summit, body, lit face, shaded face and mist of each range.
const TONES: Record<"A" | "B", [string, string, string, string, string][]> = {
  A: [
    ["#7a4555", "#5f3547", "#d08f8c", "#33233a", "#3d4356"],
    ["#6b2f40", "#522536", "#b9606a", "#25142a", "#373448"],
    ["#471f30", "#351827", "#8c4150", "#150b18", "#2a2334"],
    ["#26121e", "#1c0e18", "#5a2836", "#100810", "#1d1119"],
  ],
  B: [
    ["#456289", "#344c70", "#9dbdd8", "#1c2f50", "#34596e"],
    ["#2f4f80", "#253f68", "#6793c6", "#101f40", "#27465f"],
    ["#1c355e", "#15294a", "#43699f", "#081126", "#193046"],
    ["#0f1e38", "#0b172b", "#28466f", "#060c19", "#101d2d"],
  ],
};

/** Paints in slices of a few milliseconds, so the caller can let the page breathe in between. */
export function* paintNightScene({ width: W, horizon, rise, cx }: SceneLayout, scale: number): Generator<void, ScenePaint, void> {
  const tall = Math.ceil(horizon + rise * .16) + 2;
  const make = (wide = W): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(wide * scale); canvas.height = Math.round(tall * scale);
    // "willReadFrequently" keeps the canvas on the processor. Thousands of soft strokes kept a laptop's graphics chip
    // busy for over eight seconds; the processor needs less than one.
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Decorative painting unavailable");
    context.scale(scale, scale); context.lineCap = "round"; context.lineJoin = "round";
    return [canvas, context];
  };
  // Brush and stroke sizes on phones.
  const small = W < 700 ? .6 : 1;

  const [sky, s] = make();
  const night = s.createLinearGradient(0, 0, 0, horizon);
  for (const [at, color] of [[0, "#050a16"], [.4, "#081627"], [.75, "#0d2936"], [1, "#1b4650"]] as const) night.addColorStop(at, color);
  s.fillStyle = night; s.fillRect(0, 0, W, tall);
  const star = dice(71);
  for (let i = 0; i < 70; i++) {
    s.fillStyle = `rgba(225,232,245,${.12 + star() * .4})`;
    const x = star() * W, y = Math.pow(star(), 1.6) * horizon * .6, size = .5 + star() * .8;
    // None behind the headline.
    if (Math.abs(x - cx) < Math.min(W * .5, 270) && y < horizon * .48) continue;
    s.beginPath(); s.arc(x, y, size, 0, 7); s.fill();
  }

  yield;
  const [land, g] = make(), [lines, e] = make(), [picture, q] = make(cx + 2);
  e.fillStyle = "#000"; e.fillRect(0, 0, W, tall);
  const outlineStep = 12, tops = { A: [] as number[], B: [] as number[] };

  for (const name of SIDES) for (const [layer, curve] of CURVES[name].entries()) {
    yield;
    const [top, body, light, shade, mist] = TONES[name][layer];
    q.globalCompositeOperation = "source-over"; q.clearRect(0, 0, cx + 2, tall);
    const r = dice(name === "A" ? 901 + layer * 77 : 5003 + layer * 131), seed = (name === "A" ? 0 : 40) + layer * 9;

    // The curve itself, with just enough of a broken edge to be rock.
    const step = 1.5, n = Math.ceil(cx / step) + 2, crest: number[] = [];
    for (let i = 0; i < n; i++) {
      const x = i * step, u = x / cx, end = clamp((.82 - u) / .16, 0, 1);
      const height = gainAt(curve, u) * rise * end * end * (3 - 2 * end);
      crest.push(Math.max(0, height + Math.min(height, rise * .3) * (.022 * rough(x / (13 * small) + seed) + .016 * rough(x / (4.5 * small) + seed * 3))));
    }
    // Every bell is a summit, and so is the shelf. Lower shoulders between them break the rock up.
    const heightOf = (u: number) => crest[clamp(Math.round(u * cx / step), 0, n - 1)];
    const big: Peak[] = [[curve.shelf[1] + .02, 0, curve.shelf[2] * .42], ...curve.bells.filter(([, gain]) => gain > 0)].map(([u, , w], i) =>
      ({ x: u * cx, h: heightOf(u), w: clamp(w * cx * 1.5, rise * .14, rise * .34) * (.92 + r() * .16), i }));
    const all = big.slice();
    for (const p of big) for (const offset of [-.95, -.42, .50, 1.05]) {
      const x = p.x + (offset + (r() - .5) * .34) * p.w;
      if (x > 0 && x < cx) all.push({ x, h: heightOf(x / cx), w: p.w * (.46 + r() * .26), i: p.i });
    }
    const heightAt = (x: number) => {
      const f = Math.min(n - 2, Math.max(0, x / step)), i = Math.floor(f);
      return crest[i] + (crest[i + 1] - crest[i]) * (f - i);
    };
    const ownerAt = (x: number) => all.reduce((best, p) => Math.abs(x - p.x) / p.w < Math.abs(x - best.x) / best.w ? p : best);

    // The worn crest moves a summit a little: climb to the highest point near where it was planned.
    const summitOf = (p: Peak) => {
      const reach = Math.round(p.w * .16 / step);
      let summit = clamp(Math.round(p.x / step), 0, n - 1);
      for (let i = summit - reach; i <= summit + reach; i++) if (crest[i] > crest[summit]) summit = i;
      return summit;
    };

    for (let i = 0, x = 0; x <= cx; i++, x += outlineStep) tops[name][i] = Math.max(tops[name][i] ?? 0, heightAt(x));

    let last = n - 1; while (last > 0 && crest[last] <= .4) last--;
    const tip = last * step;
    // Nearer ranges come down past the waterline, towards the viewer.
    const shore = (x: number) => {
      const a = clamp((tip - x) / (tip * .85), 0, 1);
      return horizon + rise * [.0, .014, .045, .085][layer] * a * a * (3 - 2 * a) * (1 + .22 * rough(x / (22 * small) + seed));
    };
    const outline = (t: CanvasRenderingContext2D) => {
      t.beginPath(); t.moveTo(-9, horizon - crest[0]);
      for (let i = 0; i < n; i++) if (crest[i] > .4 || i < 9) t.lineTo(i * step, horizon - crest[i]);
      for (let i = last; i >= 0; i -= 3) t.lineTo(i * step, shore(i * step));
      t.lineTo(-9, shore(0)); t.closePath();
    };

    outline(q);
    const fill = q.createLinearGradient(0, horizon - Math.max(...crest), 0, horizon);
    fill.addColorStop(0, top); fill.addColorStop(.45, body); fill.addColorStop(1, mist);
    q.fillStyle = fill; q.fill(); q.globalCompositeOperation = "source-atop";
    const L = rgb(light), S = rgb(shade);
    const along = (t: CanvasRenderingContext2D, points: Point[]) => points.forEach(([x, y], j) => j ? t.lineTo(x, y) : t.moveTo(x, y));

    // Broad painted planes: a lit flank towards the yin-yang and a shaded one behind it.
    all.forEach((p, index) => {
      const main = index < big.length;
      for (let j = 0; j < (main ? 9 : 5); j++) {
        const k = (main ? -1.2 + j * .30 : -.8 + j * .4) + (r() - .5) * .2, x0 = p.x + k * p.w * .62, lit = k > -.05;
        const y0 = horizon - heightAt(x0) + (2 + r() * p.h * .10), length = p.h * (.30 + r() * .42), w = p.w * (.12 + r() * .16);
        q.fillStyle = `rgba(${lit ? L : S},${lit ? .16 + r() * .16 : .30 + r() * .20})`;
        q.beginPath(); q.moveTo(x0, y0);
        const out = k * p.w * .55;
        q.bezierCurveTo(x0 + w, y0 + length * .25, x0 + w * .7 + out * .5, y0 + length * .6, x0 + out + w * .5, y0 + length);
        q.bezierCurveTo(x0 + out * .6 - w * .2, y0 + length * .75, x0 - w * .35 + out * .2, y0 + length * .4, x0, y0);
        q.fill();
      }
    });

    // The main ridge of each peak: its lit face meets its shadowed one along a wandering edge.
    const ridges: { edge: Point[]; height: number }[] = [], shadows: (() => void)[] = [];
    for (const p of big) {
      const summit = summitOf(p);
      const x0 = summit * step, h0 = crest[summit];
      if (h0 < rise * .07) continue;
      const edge: Point[] = [[x0, horizon - h0]], m = 13;
      for (let j = 1, x = x0, sway = 0; j <= m; j++) {
        sway = sway * .35 + (r() - .5) * p.w * .20; x += p.w * .030 + sway;
        edge.push([x, horizon - h0 * (1 - j / m * .97)]);
      }
      const face = (out: number, color: string, from: number, to: number) => {
        const l = q.createLinearGradient(x0, horizon - h0, x0 + out * p.w * .55, horizon);
        l.addColorStop(0, `rgba(${color},${from})`); l.addColorStop(.6, `rgba(${color},${from * .72})`); l.addColorStop(1, `rgba(${color},${to})`);
        q.fillStyle = l; q.beginPath(); along(q, edge);
        for (let j = m; j >= 0; j--) q.lineTo(x0 + out * p.w * (.04 + 1.05 * Math.pow(j / m, .85)) + (r() - .5) * p.w * .09, horizon - h0 * (1.02 - j / m * .97));
        q.closePath(); q.fill();
      };
      face(-1, S, [.62, .74, .8, .6][layer], .10);
      ridges.push({ edge, height: h0 });
      shadows.push(() => {
        const l = q.createLinearGradient(x0, horizon - h0, x0 - p.w * .5, horizon);
        l.addColorStop(0, `rgba(${S},${[.46, .52, .5, .3][layer]})`); l.addColorStop(1, `rgba(${S},.06)`);
        q.fillStyle = l; q.beginPath(); along(q, edge);
        for (let j = m; j >= 0; j--) q.lineTo(x0 - p.w * (.03 + 1.0 * Math.pow(j / m, .85)), horizon - h0 * (1.02 - j / m * .97));
        q.closePath(); q.fill();
      });
      face(1, L, [.34, .34, .30, .16][layer], .02);
      // Smaller ribs repeat the same light across each face.
      for (let t = 0; t < 7; t++) {
        const k = r() * 1.5 - .75, y0 = h0 * (.86 - Math.abs(k) * .75 - r() * .14), x1 = x0 + k * p.w;
        if (y0 < h0 * .14 || y0 > heightAt(x1)) continue;
        const length = y0 * (.45 + r() * .4), b = p.w * (.05 + r() * .07), lean = k * p.w * .28;
        for (const [out, color, alpha] of [[-1, S, .46], [1, L, .22]] as const) {
          q.fillStyle = `rgba(${color},${alpha * (layer === 3 ? .6 : 1)})`;
          q.beginPath(); q.moveTo(x1, horizon - y0);
          q.quadraticCurveTo(x1 + lean * .3, horizon - y0 + length * .5, x1 + lean, horizon - y0 + length);
          q.lineTo(x1 + lean + out * b * 1.5, horizon - y0 + length * .92);
          q.quadraticCurveTo(x1 + lean * .4 + out * b, horizon - y0 + length * .42, x1, horizon - y0);
          q.fill();
        }
      }
    }

    // Dry-brush strokes run down the rock, gathered into folds.
    const strokes = Math.round(cx * rise / [62, 58, 75, 120][layer] / (small * small) * (W < 700 ? .5 : 1));
    for (let i = 0; i < strokes; i++) {
      if (i % 120 === 0) yield;
      const x = r() * cx, h = heightAt(x);
      if (h < rise * .035) continue;
      const v = Math.pow(r(), 1.25) * .86, y = horizon - h * (1 - v), p = ownerAt(x), k = (x - p.x) / p.w;
      const fold = rough(x / (15 * small) + k * 1.2 + v * 1.3 + seed * 5), tone = fold * .85 + clamp(k * 1.5, -1, 1) * .72 - .12;
      const alpha = Math.min(.5, Math.abs(tone) * .46) * Math.pow(1 - v, .8) * (layer === 0 ? .75 : 1);
      if (alpha < .015) continue;
      const length = (10 + r() * h * .20) * (.5 + .6 * Math.abs(tone)), flare = k * .26 + rough(x / 40 + v * 5) * .14;
      const w = (1 + r() * 3.6) * small * (1 + .4 * (layer > 0 ? 1 : 0)), hairs = 2 + Math.floor(r() * 3);
      q.strokeStyle = `rgba(${tone > 0 ? L : S},${alpha})`;
      for (let b = 0; b < hairs; b++) {
        const o = (b - (hairs - 1) / 2) * w * .9, start = r() * length * .25, end = length * (.65 + r() * .4);
        q.lineWidth = w * (.45 + r() * .6);
        q.beginPath(); q.moveTo(x + o, y + start);
        q.quadraticCurveTo(x + o + flare * end * .35, y + end * .5, x + o * .7 + flare * end, y + end);
        q.stroke();
      }
    }

    yield;
    // Rock spurs from every summit down to its foot, each with a lit and a shaded face.
    const r2 = dice(name === "A" ? 311 + layer * 53 : 7717 + layer * 59);
    if (layer < 3) all.forEach((p, index) => {
      const main = index < big.length, summit = summitOf(p);
      const sx = summit * step, sh = crest[summit];
      if (sh < rise * .09 || sx > cx) return;
      for (const direction of main ? [-.62, -.12, .46] : [r2() < .5 ? -.3 : .3]) {
        const points: Point[] = [[sx, horizon - sh]], drop = sh * (main ? .62 + r2() * .24 : .42 + r2() * .22), m = 9 + Math.floor(r2() * 4);
        for (let j = 1, x = sx, wander = 0; j <= m; j++) {
          wander = wander * .45 + (r2() - .5) * p.w * .085; x += direction * p.w * .80 / m * (.55 + j / m * .9) + wander;
          const y = horizon - sh + drop * j / m;
          if (horizon - y > heightAt(x) - 1) break;
          points.push([x, y]);
        }
        if (points.length < 4) continue;
        const face = (w: number, color: string, alpha: number) => {
          const l = q.createLinearGradient(0, points[0][1], 0, points[points.length - 1][1]);
          l.addColorStop(0, `rgba(${color},${alpha})`); l.addColorStop(1, `rgba(${color},0)`);
          q.fillStyle = l; q.beginPath(); along(q, points);
          for (let j = points.length - 1; j >= 0; j--) q.lineTo(points[j][0] + w * Math.min(1, j / 4) * (.75 + .5 * soft(j * 1.7 + sx)), points[j][1] + Math.abs(w) * .35);
          q.closePath(); q.fill();
        };
        const w = p.w * (main ? .15 : .10);
        face(w, L, .30); face(-w, S, .42); face(w * .4, L, .26); face(-w * .45, S, .34);
      }
    });

    yield;
    // The line picture. Nearer rock hides what is behind it.
    e.save();
    if (name === "B") { e.translate(W, 0); e.scale(-1, 1); }
    e.globalCompositeOperation = "source-over"; e.fillStyle = "#000"; outline(e); e.fill();
    if (layer < 3) {
      e.globalCompositeOperation = "lighten";
      const draw = function* (points: Point[], strength: number, fade: "end" | "down") {
        e.beginPath();
        points.forEach(([x, y], j) => {
          if (!j) { e.moveTo(x, y); return; }
          const [a, b] = points[j - 1];
          e.quadraticCurveTo(a, b, (a + x) / 2, (b + y) / 2);
        });
        const right = Math.max(...points.map(v => v[0])), ys = points.map(v => v[1]), y0 = Math.min(...ys), y1 = Math.max(...ys);
        const ink = (red: number, green: number) => {
          const l = fade === "end" ? e.createLinearGradient(right - cx * .17, 0, right, 0) : e.createLinearGradient(0, y0, 0, y1);
          l.addColorStop(0, `rgb(${red},${green},0)`);
          if (fade === "down") l.addColorStop(.55, `rgb(${red * .7 | 0},${green * .7 | 0},0)`);
          l.addColorStop(1, "rgb(0,0,0)");
          return l;
        };
        // Wide soft strokes under a fine bright one.
        for (let j = 0; j < 12; j++) {
          if (j % 4 === 3) yield;
          const f = 1 - j / 11;
          e.lineWidth = (2 + 30 * f * f) * small;
          e.strokeStyle = ink(0, Math.round(225 * strength * Math.pow(1 - f, 1.7) + 6 * strength)); e.stroke();
        }
        e.lineWidth = 1.35 * Math.max(.8, small);
        e.strokeStyle = ink(Math.round(255 * strength), Math.round(255 * strength)); e.stroke();
      };
      // One line runs along the crest itself, over every summit and saddle, just smooth enough to be one stroke.
      const reach = Math.max(2, Math.round(rise * .0045 / step));
      let line = crest;
      for (let pass = 0; pass < 3; pass++) {
        const sum = [0]; line.forEach((v, i) => sum.push(sum[i] + v));
        line = line.map((_, i) => { const a = Math.max(0, i - reach), b = Math.min(n - 1, i + reach); return (sum[b + 1] - sum[a]) / (b - a + 1); });
      }
      let run: Point[] = [];
      const flush = function* () { if (run.length > 8) yield* draw(run, [.80, .95, .80][layer], "end"); run = []; };
      for (let i = 0; i < n; i += 2) { if (line[i] > rise * .018) run.push([i * step, horizon - line[i] + 1.2 * small]); else yield* flush(); }
      yield* flush();
      // One more comes down the main ridge of each peak, exactly where its lit face meets its shadowed one.
      outline(e); e.clip();
      for (const { edge, height } of ridges) if (height > rise * .16) yield* draw(edge, [.62, .72, .6][layer] * Math.min(1, .45 + height / rise), "down");
    }
    e.restore();

    yield;
    // The shadowed faces once more over the brushwork, so each peak keeps one clear light side and one dark.
    shadows.forEach(shadow => shadow());
    // Scrub and small trees: dabs along crowns and ledges.
    if (layer > 0) for (let i = 0; i < cx / (2.6 * small); i++) {
      const x = r() * cx, h = heightAt(x), slope = Math.abs(heightAt(x + 4) - heightAt(x - 4)) / 8;
      if (h < 8 || slope > 1.1 || soft(x / 24 + seed) < .42) continue;
      for (let b = 0; b < 4; b++) {
        q.fillStyle = `rgba(${b > 2 ? L : S},${b > 2 ? .16 : .5})`;
        q.beginPath(); q.ellipse(x + (r() - .5) * 9 * small, horizon - h + (1 + r() * 7) * small, (1.6 + r() * 3.4) * small, (1.2 + r() * 2.2) * small, 0, 0, 7); q.fill();
      }
    }
    // Light caught along the edge that faces the yin-yang.
    q.lineWidth = 2.4 * small;
    for (let i = 1; i < n; i++) {
      const x = i * step, fall = (crest[i - 1] - crest[i]) / step;
      if (crest[i] < 6 || fall < .15) continue;
      q.strokeStyle = `rgba(${L},${Math.min(.55, fall * .28) * (.55 + .45 * soft(x / 9 + seed))})`;
      q.beginPath(); q.moveTo(x - step, horizon - crest[i - 1] + 1); q.lineTo(x, horizon - crest[i] + 1); q.stroke();
    }
    // Mist pools at the foot, and brushed bands of it drift in front of the range.
    const M = rgb(mist), pool = q.createLinearGradient(0, horizon - rise * [.50, .34, .18, .06][layer], 0, horizon);
    pool.addColorStop(0, `rgba(${M},0)`); pool.addColorStop(1, `rgba(${M},${[.96, .92, .8, .5][layer]})`);
    q.fillStyle = pool; q.fillRect(0, 0, cx + 2, tall);
    g.save();
    if (name === "B") { g.translate(W, 0); g.scale(-1, 1); }
    g.drawImage(picture, 0, 0, cx + 2, tall);
    g.restore();
    yield;
    g.globalCompositeOperation = "source-atop";
    if (layer < 3) for (let i = 0; i < 64; i++) {
      const u = Math.pow(r(), .85), x = u * cx * .80, y = horizon - rise * [.20, .12, .05][layer] * (1 - u * .75) * (.25 + r() * 1.1);
      const w = (40 + r() * 130) * small, alpha = .025 + r() * .05, X = name === "A" ? x : W - x;
      g.strokeStyle = `rgba(${M},${alpha * 1.7})`; g.lineWidth = (5 + r() * 15) * small;
      g.beginPath(); g.moveTo(X - w, y + 2); g.quadraticCurveTo(X, y - 8 * small, X + w, y + 3); g.stroke();
    }
    g.globalCompositeOperation = "source-over";
  }
  const skyline: Point[] = [
    ...tops.A.map((h, i): Point => [i * outlineStep, horizon - h]),
    ...tops.B.map((h, i): Point => [W - i * outlineStep, horizon - h]).reverse(),
  ];
  return { sky, land, lines, tall, skyline };
}
