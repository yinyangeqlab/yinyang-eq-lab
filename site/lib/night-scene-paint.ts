import ridgeline from "@/components/mountains/ridges.json";

// The site's sky and mountains, painted once for each page size. The mountains are real terrain, rendered ahead of time by
// scripts/generate-mountains.mjs. Its pictures hold light, distance and shape; the color is added here for each theme.
export type SceneLayout = { width: number; height: number; horizon: number; cx: number; cy: number; radius: number; rise: number; look: number };
type Point = [number, number];
export type ScenePaint = {
  sky: HTMLCanvasElement;
  /** The land, and under it its reflection. */
  land: HTMLCanvasElement;
  /** Across the page: how high the skyline is, and its slope. */
  ridges: Float32Array;
  /** How far down the page the land reaches. */
  tall: number;
  skyline: Point[];
};
type Side = "a" | "b";

// Sizes in the rendered pictures: one unit, their width, and the rows above the waterline, of the land and of its reflection.
const UNIT = 600, WIDE = 2640, ABOVE = 684, HIGH = 900, MIRROR = 840;
// The skyline in 4000ths of a unit, from the outer edge to the middle.
const RIDGES: Record<Side, number[]> = ridgeline;

export type Mountains = Record<`${"coast" | "mirror"}-${Side}`, HTMLImageElement>;
let loading: Promise<Mountains> | null = null;
/** Side A stands on the left and side B, mirrored, on the right. */
export function loadMountains() {
  return loading ??= Promise.all(([
    ["coast-a", new URL("../components/mountains/coast-a.avif", import.meta.url)],
    ["coast-b", new URL("../components/mountains/coast-b.avif", import.meta.url)],
    ["mirror-a", new URL("../components/mountains/mirror-a.avif", import.meta.url)],
    ["mirror-b", new URL("../components/mountains/mirror-b.avif", import.meta.url)],
  ] as const).map(async ([name, url]) => {
    const image = new Image();
    image.src = url.href;
    await image.decode();
    return [name, image] as const;
  })).then(pictures => Object.fromEntries(pictures) as Mountains, error => { loading = null; throw error; });
}

// Some browsers hide canvas pixels from pages by returning noise. The land can't be colored there.
function canReadPixels() {
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = 4;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return false;
  context.fillStyle = "rgb(40 120 200)"; context.fillRect(0, 0, 4, 4);
  return context.getImageData(0, 0, 4, 4).data.every((value, i) => Math.abs(value - [40, 120, 200, 255][i % 4]) < 5);
}

type Tone = { key: number[]; sky: number[]; haze: number[]; most: number };
// How direct light, light from the sky and distance are colored, by night and by day.
const TONES: Record<Side, [Tone, Tone]> = {
  a: [{ key: [1.46, 1.22, 1.21], sky: [.22, .27, .45], haze: [.135, .125, .205], most: .84 }, { key: [.92, .87, .85], sky: [.50, .54, .66], haze: [.90, .885, .915], most: .84 }],
  b: [{ key: [1.13, 1.26, 1.50], sky: [.18, .29, .49], haze: [.075, .145, .230], most: .84 }, { key: [.86, .88, .91], sky: [.44, .54, .71], haze: [.865, .91, .95], most: .84 }],
};
const NIGHT_SKY = [[0, "#040813"], [.4, "#071425"], [.75, "#0c2635"], [1, "#1d4655"]] as const;
const DAY_SKY = [[0, "#a9c8e4"], [.4, "#c8dcec"], [.75, "#e4edf2"], [1, "#fbf5ec"]] as const;
const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Paints in short steps, so the page can do other work in between. */
export function* paintNightScene({ width, horizon, rise, cx, look }: SceneLayout, scale: number, mountains: Mountains): Generator<void, ScenePaint, void> {
  const W = Math.round(width * scale) / scale, day = look === 1, phone = W < 700;
  if (!canReadPixels()) throw new Error("Decorative painting unavailable");
  // The range keeps its proportions: a wider page sees more of it. A narrow one sees it a little smaller and pushed
  // together, so the tall near mountain still fits on each side.
  const unit = Math.min(rise * (phone ? 1 : 1.16), cx / 1.75); const tall = Math.ceil(horizon + unit * .36) + 2;
  const natural = unit * WIDE / UNIT, stretch = Math.max(cx * 1.002 / natural, Math.min(1, Math.max(.72, cx / unit / 2.45))), span = natural * stretch;
  const make = (high: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const canvas = document.createElement("canvas"); canvas.width = Math.round(W * scale); canvas.height = Math.round(high * scale);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Decorative painting unavailable");
    context.scale(scale, scale); context.imageSmoothingQuality = "high";
    return [canvas, context];
  };

  const [sky, s] = make(tall), air = s.createLinearGradient(0, 0, 0, horizon);
  for (const [at, color] of day ? DAY_SKY : NIGHT_SKY) air.addColorStop(at, color);
  s.fillStyle = air; s.fillRect(0, 0, W, tall);
  const star = dice(71);
  // Many faint stars, a few bright ones, and none behind the headline or at the top edge, which deep water repeats.
  if (!day) for (let i = 0; i < W * .42; i++) {
    const x = star() * W, y = Math.pow(star(), 1.35) * horizon * .82, bright = Math.pow(star(), 5), warm = star();
    if (Math.abs(x - cx) < Math.min(W * .5, 290) && y < horizon * .50 || y < 5) continue;
    s.fillStyle = `rgba(${warm > .8 ? "255,226,196" : warm < .25 ? "188,210,255" : "232,238,250"},${(.14 + .74 * bright) * (1 - .8 * y / horizon)})`;
    s.beginPath(); s.arc(x, y, .38 + .82 * bright, 0, 7); s.fill();
  }
  yield;

  const [land, g] = make(tall * 2);
  // Light, distance and color together, in place.
  function* color(x0: number, y0: number, w: number, h: number, side: Side, mirrored: boolean) {
    const X = Math.round(x0 * scale), Y = Math.round(y0 * scale), cols = Math.min(land.width - X, Math.ceil(w * scale)), rows = Math.min(land.height - Y, Math.ceil(h * scale));
    if (cols <= 0 || rows <= 0) return;
    const picture = g.getImageData(X, Y, cols, rows), px = picture.data, { key, sky: above, haze, most } = TONES[side][day ? 1 : 0];
    const water = mirrored ? 0 : (horizon - y0) * scale, full = unit * 1.14 * scale;
    // The curve that turns light into a picture, ready-made.
    const film = new Float32Array(1024); for (let i = 0; i < 1024; i++) film[i] = 255 * 1.13 * (1 - Math.exp(-i / 1023 * 2.4 * 1.5));
    for (let y = 0, i = 0; y < rows; y++) {
      if (y % 64 === 63) yield;
      const height = Math.min(1, Math.max(0, (mirrored ? y : water - y) / full)), low = .20 + 1.05 * (1 - height) ** 2.6;
      for (let x = 0; x < cols; x++, i += 4) {
        if (!px[i + 3]) continue;
        const k = px[i] / 255, l = px[i + 1] / 255 * 1.12, d = px[i + 2] / 255 * 1.18, far = Math.min(.90, most * low * d * Math.sqrt(d) * 1.22);
        for (let c = 0; c < 3; c++) px[i + c] = film[Math.min(1023, (k * key[c] + l * above[c]) / 2.4 * 1023) | 0] * (1 - far) + haze[c] * 255 * far;
      }
    }
    g.putImageData(picture, X, Y);
  }
  const place = (name: "coast" | "mirror", side: Side, top: number, high: number) => {
    g.save();
    if (side === "b") { g.translate(W, 0); g.scale(-1, 1); }
    g.drawImage(mountains[`${name}-${side}`], cx - span, top, span, high);
    g.restore();
  };
  for (const side of ["a", "b"] as const) {
    const x0 = side === "a" ? 0 : cx, w = W / 2 + 1;
    const top = horizon - unit * ABOVE / UNIT, seen = Math.max(0, top);
    place("coast", side, top, unit * HIGH / UNIT); yield;
    yield* color(x0, seen, w, tall - seen, side, false); yield;
    g.save(); g.beginPath(); g.rect(0, tall, W, tall); g.clip(); place("mirror", side, tall, unit * MIRROR / UNIT); g.restore(); yield;
    yield* color(x0, tall, w, Math.min(tall, unit * MIRROR / UNIT), side, true); yield;
  }
  const lit = g.getImageData(0, 0, land.width, Math.round(tall * scale)).data;
  const N = 1024, ridges = new Float32Array(N * 2), heights = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const x = (i + .5) / N * W, line = RIDGES[x < cx ? "a" : "b"], k = Math.min(line.length - 1.001, Math.max(0, ((x < cx ? x : W - x) - (cx - span)) / span * line.length - .25)), f = Math.floor(k);
    heights[i] = ridges[i * 2] = (line[f] + (line[f + 1] - line[f]) * (k - f)) / 4000 * unit / rise;
  }
  for (let i = 0; i < N; i++) ridges[i * 2 + 1] = (heights[Math.min(N - 1, i + 8)] - heights[Math.max(0, i - 8)]) * rise / (16 * W / N);
  yield;
  const skyline: Point[] = [], stride = Math.max(1, Math.round(6 * scale));
  for (let x = 0; x < land.width; x += stride) { let y = 0; while (y < horizon * scale && lit[(y * land.width + x) * 4 + 3] < 128) y++; skyline.push([x / scale, y / scale]); }
  return { sky, land, ridges, tall, skyline };
}
