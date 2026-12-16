// Paints the homepage's night sky and its two coasts, once per size. The shader in night-scene.ts animates them.
//
// The peaks are drawn with brush strokes, far range first. Everything is seeded, so the same size always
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

type Peak = { x: number; h: number; w: number; lean: number; i: number };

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
// [place from the page edge (0) to the middle (1), height, half-width] for each peak, far range first.
const PEAKS: Record<"A" | "B", [number, number, number][][]> = {
  A: [
    [[.05, .62, .20], [.225, 1, .25], [.40, .60, .17], [.54, .34, .14], [.655, .16, .10]],
    [[-.03, .78, .23], [.125, .50, .17], [.29, .40, .17], [.44, .20, .13], [.555, .09, .09]],
    [[.02, .42, .24], [.205, .23, .18], [.36, .11, .14]],
    [[-.04, .21, .22], [.10, .10, .16], [.22, .04, .12]],
  ],
  B: [
    [[.0, .66, .19], [.14, .72, .16], [.285, .97, .22], [.45, .52, .16], [.58, .28, .13], [.68, .12, .09]],
    [[.05, .74, .22], [.23, .44, .17], [.375, .30, .15], [.50, .13, .11]],
    [[-.03, .47, .24], [.14, .27, .18], [.30, .13, .15]],
    [[.0, .18, .20], [.15, .09, .15], [.26, .035, .11]],
  ],
};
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

/** Paints one range per step, so the caller can let the page breathe in between. */
export function* paintNightScene({ width: W, horizon, rise, cx }: SceneLayout, scale: number): Generator<void, ScenePaint, void> {
  const tall = Math.ceil(horizon + rise * .16) + 2;
  const make = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(W * scale); canvas.height = Math.round(tall * scale);
    const context = canvas.getContext("2d");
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

  const [land, g] = make(), [lines, e] = make();
  e.fillStyle = "#000"; e.fillRect(0, 0, W, tall);
  const outlineStep = 12, tops = { A: [] as number[], B: [] as number[] };

  for (const name of SIDES) for (const [layer, peaks] of PEAKS[name].entries()) {
    yield;
    const [top, body, light, shade, mist] = TONES[name][layer];
    const [picture, q] = make();
    const r = dice(name === "A" ? 901 + layer * 77 : 5003 + layer * 131), seed = (name === "A" ? 0 : 40) + layer * 9;
    if (name === "B") { q.translate(W, 0); q.scale(-1, 1); }

    // Each summit gets four lower shoulders, so a range reads as broken rock and not as a row of cones.
    const big: Peak[] = peaks.map(([u, h, w], i) => ({ x: u * cx, h: h * rise, w: w * rise * (.92 + r() * .16), lean: (r() - .5) * .45, i }));
    const all = big.slice();
    for (const p of big) for (const [offset, k] of [[-.95, .60], [-.42, .86], [.50, .80], [1.05, .52]]) {
      const t = offset + (r() - .5) * .34;
      all.push({ x: p.x + t * p.w, h: p.h * (k + (r() - .5) * .16), w: p.w * (.46 + r() * .26), lean: (r() - .5) * .5, i: p.i });
    }
    // Steep walls, a rounded crown and a flared foot.
    const peakAt = (p: Peak, x: number) => {
      let k = (x - p.x) / p.w; k *= k > 0 ? 1 + p.lean : 1 - p.lean;
      const a = Math.abs(k);
      return p.h * Math.pow(Math.max(0, 1 - a / 2.15), 1.28 + .25 * Math.min(1, a));
    };
    const step = 1.5, n = Math.ceil(cx / step) + 2, crest: number[] = [], owner: Peak[] = [];
    for (let i = 0; i < n; i++) {
      const x = i * step, u = x / cx;
      let best = 0, id = all[0];
      for (const p of all) { const v = peakAt(p, x); if (v > best) { best = v; id = p; } }
      const end = clamp((.80 - u) / (W < 700 ? .42 : .10), 0, 1);
      best *= end * end * (3 - 2 * end);
      // Worn ledges and a broken edge, stronger on big peaks.
      const crag = 1 - Math.abs(rough(x / (31 * small) + seed * 2));
      best += Math.min(best, rise * .5) * (.13 * (crag - .72) + .065 * rough(x / (13 * small) + seed) + .030 * rough(x / (4.5 * small) + seed * 3));
      crest.push(Math.max(0, best)); owner.push(id);
    }
    const heightAt = (x: number) => {
      const f = Math.min(n - 2, Math.max(0, x / step)), i = Math.floor(f);
      return crest[i] + (crest[i + 1] - crest[i]) * (f - i);
    };
    const ownerAt = (x: number) => owner[clamp(Math.round(x / step), 0, n - 1)];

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

    // The line picture. Nearer rock hides what is behind it.
    e.save();
    if (name === "B") { e.translate(W, 0); e.scale(-1, 1); }
    e.globalCompositeOperation = "source-over"; e.fillStyle = "#000"; outline(e); e.fill();
    if (layer < 3) {
      e.globalCompositeOperation = "lighten";
      const draw = (points: Point[], strength: number, fade: "end" | "down") => {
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
      const flush = () => { if (run.length > 8) draw(run, [.80, .95, .80][layer], "end"); run = []; };
      for (let i = 0; i < n; i += 2) { if (line[i] > rise * .018) run.push([i * step, horizon - line[i] + 1.2 * small]); else flush(); }
      flush();
      // One more comes down the main ridge of each peak, exactly where its lit face meets its shadowed one.
      outline(e); e.clip();
      for (const { edge, height } of ridges) if (height > rise * .16) draw(edge, [.62, .72, .6][layer] * Math.min(1, .45 + height / rise), "down");
    }
    e.restore();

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
    q.fillStyle = pool; q.fillRect(0, 0, W, tall);
    g.drawImage(picture, 0, 0, W, tall);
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
