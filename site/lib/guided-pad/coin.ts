/** The handle on the wheel and the square: a flat maple coin with a yin-yang carved into it, turned like the site's own mark. */
import { clamp, mix, smooth, type Light } from "./math";

const RELIEF = 256, PI = Math.PI;
/** The maple, its darker grain, and how much of the color under it the coin takes on. */
const MAPLE: Light = [.92, .67, .4], GRAIN: Light = [.6, .34, .15], TINT = .12;

/** The coin's surface as heights: a raised rim, and a groove for the ring, the S and the two dots. */
function carve() {
  const n = RELIEF, canvas = document.createElement("canvas"), c = canvas.getContext("2d", { willReadFrequently: true })!, F = .74;
  canvas.width = canvas.height = n;
  c.fillStyle = "rgb(165,165,165)"; c.fillRect(0, 0, n, n);
  c.translate(n / 2, n / 2); c.scale(n / 2, n / 2); c.lineCap = "round";
  c.strokeStyle = "rgb(235,235,235)"; c.lineWidth = .15; c.beginPath(); c.arc(0, 0, .925, 0, 2 * PI); c.stroke();
  c.strokeStyle = c.fillStyle = "rgb(20,20,20)"; c.lineWidth = .1; c.beginPath(); c.arc(0, 0, F, 0, 2 * PI); c.stroke();
  c.lineWidth = .125; c.beginPath(); c.arc(0, -F / 2, F / 2, -PI / 2, PI / 2); c.arc(0, F / 2, F / 2, -PI / 2, PI / 2, true); c.stroke();
  for (const y of [-F / 2, F / 2]) { c.beginPath(); c.arc(0, y, .12, 0, 2 * PI); c.fill(); }
  const d = c.getImageData(0, 0, n, n).data;
  let height = Float32Array.from({ length: n * n }, (_, i) => d[i * 4] / 255);
  // Softened, so the edges of the carving catch the light.
  for (let pass = 0; pass < 5; pass++) for (const step of [1, n]) {
    const soft = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) soft[i] = ((height[i - step] ?? height[i]) + height[i] * 2 + (height[i + step] ?? height[i])) / 4;
    height = soft;
  }
  return height;
}

/** The coin's own light, before the color under it: red, green, blue and gloss for every pixel. */
function light(n: number, picture: ImageData, height: Float32Array) {
  const lit = new Float32Array(n * n * 4), N = RELIEF;
  const speck = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const soft = (a: number, b: number) => {
    const i = Math.floor(a), j = Math.floor(b), e = smooth(0, 1, a - i), f = smooth(0, 1, b - j);
    return mix(mix(speck(i, j), speck(i + 1, j), e), mix(speck(i, j + 1), speck(i + 1, j + 1), e), f);
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const m = j * n + i, x = (i + .5) / n * 2 - 1, y = (j + .5) / n * 2 - 1, q = Math.hypot(x, y);
    picture.data[m * 4 + 3] = 255 * clamp((1 - q) * n / 2 + .5);
    const gx = clamp((i + .5) / n * N - .5, 5, N - 7), gy = clamp((j + .5) / n * N - .5, 5, N - 7), i0 = gx | 0, j0 = gy | 0, e = gx - i0, f = gy - j0;
    const at = (u: number, v: number) => { const o = (j0 + v) * N + i0 + u; return (height[o] * (1 - e) + height[o + 1] * e) * (1 - f) + (height[o + N] * (1 - e) + height[o + N + 1] * e) * f; };
    const high = at(0, 0), deep = smooth(.14, .58, high), worn = clamp((high - (at(-4, 0) + at(4, 0) + at(0, -4) + at(0, 4)) / 4) * 5, -.5, 1);
    const curve = .16 + .9 * smooth(.9, 1, q);
    let nx = (at(-1, 0) - at(1, 0)) * 7 + curve * x, ny = (at(0, -1) - at(0, 1)) * 7 + curve * y, nz = 1;
    const l = 1 / Math.hypot(nx, ny, nz); nx *= l; ny *= l; nz *= l;
    // Turned wood: long curved grain with fine pores, the carving darker as if burnt in, under a thin coat of oil. The light comes from the upper left.
    const across = x * 4.6 + .7 * Math.sin(y * 1.7 + .8) + 1.3 * soft(x * 1.7 + 3, y * .8 + 5), ring = across - Math.floor(across);
    const grain = smooth(0, .85, ring) * smooth(1, .9, ring), pores = soft(x * 34, y * 3.2), day = Math.max(0, -.5 * nx - .62 * ny + .605 * nz);
    const v = (.34 + 1.05 * day) * (1 + .3 * Math.max(0, worn)) * mix(.88, 1.08, pores);
    MAPLE.forEach((b, k) => { lit[m * 4 + k] = mix(GRAIN[k] * .22, mix(b, GRAIN[k], .62 * grain) * v, mix(.06, 1, deep)); });
    lit[m * 4 + 3] = .1 * Math.exp(-(((-.5 * nx - .62 * ny) * 2 * nz - .42) ** 2) / .03) * deep;
  }
  return lit;
}

let relief: Float32Array | undefined;
/** Returns a function that gives the coin at a radius, tinted by the color under it. It is lit once per size, and tinted again only when that color changes. */
export function createCoin() {
  const canvas = document.createElement("canvas"), c = canvas.getContext("2d")!;
  let picture: ImageData | undefined, lit: Float32Array | undefined, look = "";
  return (radius: number, hue: Light) => {
    // Twice the size it is shown at, so it stays crisp while it lifts.
    const n = 2 * Math.ceil(2 * radius) + 2, top = Math.max(...hue, .001), tint = hue.map(v => mix(1, v / top, TINT)), next = [n, ...tint.map(v => v.toFixed(3))].join();
    if (next === look) return canvas;
    look = next;
    if (!picture || !lit || canvas.width !== n) {
      canvas.width = canvas.height = n; picture = new ImageData(n, n);
      lit = light(n, picture, relief ??= carve());
    }
    for (let m = 0; m < n * n; m++) for (let k = 0; k < 3; k++) picture.data[m * 4 + k] = 255 * Math.sqrt(Math.min(1, tint[k] * lit[m * 4 + k] + lit[m * 4 + 3]));
    c.putImageData(picture, 0, 0);
    return canvas;
  };
}
