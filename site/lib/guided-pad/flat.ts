/** The color wheel and the square, drawn on a plain canvas, with the maple coin as their handle. In Mono the wheel is a plain disc with a dot. */
import { createCoin } from "./coin";
import { RAINBOW, REACH, colorAt, placeOf, toRound, type Pad, type PadLook } from "./look";
import { clamp, mix, smooth } from "./math";
import { TALL } from "./size";

/** How far the face reaches, as a share of half the frame. */
const FACE = { wheel: .7, square: .62 };

/** The rainbow at a strength from the middle (0) to the edge (1): even color nearly all the way in, blending into one soft light mix in the very middle, as light mixes rather than paint. */
const shades = (t: number) => RAINBOW.map(([L, C, h]) => [mix(.84, mix(.75, L, .62), smooth(0, .55, t)), C * 1.08 * smooth(-.10, .55, t), h] as const);

/** One smooth sheet of those shades. Neighboring colors melt into each other, so no line or edge shows. A square's shades follow its sides. */
function paintSheet(square: boolean, plain: boolean, turn: number) {
  const n = 360, far = 96, canvas = document.createElement("canvas"), c = canvas.getContext("2d")!;
  canvas.width = canvas.height = n;
  const d = c.createImageData(n, n), ease = Array.from({ length: 49 }, (_, i) => Math.exp(-(((i - 24) / 15) ** 2) / 2)), sum = ease.reduce((a, b) => a + b);
  // Every degree at every strength, softened over its neighbors.
  const table = Array.from({ length: far + 1 }, (_, j) => {
    const stops = shades(j / far), gray = mix(.68, .57, smooth(0, .7, j / far)) ** 3;
    const row = Array.from({ length: 360 }, (_, i) => plain ? [gray, gray, gray] : colorAt(i + turn, stops));
    return Array.from({ length: 361 }, (_, i) => [0, 1, 2].map(k => plain ? gray : ease.reduce((total, share, q) => total + share * row[(i + q - 24 + 360) % 360][k], 0) / sum));
  });
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let u = (x + .5) / n * 2 - 1, v = 1 - (y + .5) / n * 2;
    if (square) [u, v] = toRound([u, v]);
    const s = clamp(Math.hypot(u, v)) * far, a = (Math.atan2(u, v) * 180 / Math.PI + 360) % 360, j = Math.min(far - 1, s | 0), i = a | 0, f = s - j, g = a - i;
    // A touch of grain, less than one step of the screen's own shades, so no bands show.
    const o = (y * n + x) * 4, grain = Math.random() - .5;
    for (let k = 0; k < 3; k++) {
      const w = mix(mix(table[j][i][k], table[j][i + 1][k], g), mix(table[j + 1][i][k], table[j + 1][i + 1][k], g), f);
      d.data[o + k] = 255 * (w <= .0031308 ? w * 12.92 : 1.055 * w ** (1 / 2.4) - .055) + grain;
    }
    d.data[o + 3] = 255;
  }
  c.putImageData(d, 0, 0);
  return canvas;
}

/** The wheel's two shades in Mono: the disc has the text's, and the lines and the dot on it have the page's. Elsewhere there are none. */
const inkOf = ({ kind, theme, paper }: PadLook) => theme !== "mono" || kind !== "wheel" ? null : paper ? { disc: "#000", mark: "#fff" } : { disc: "#fff", mark: "#000" };

export function createFlat(canvas: HTMLCanvasElement, pad: Pad) {
  const pen = canvas.getContext("2d")!, coin = createCoin(), art = document.createElement("canvas");
  let sheet: HTMLCanvasElement | undefined, sheetIs = "", artIs = "", coinWas: [number, number, number, number] | undefined;

  /** The finished pad without its coin. It is painted once and kept until its size, theme or step changes. Returns whether it was painted again. */
  function paintPad(W: number, H: number, z: number) {
    const { theme, paper, hidden, kind, spokes } = pad.look, square = kind === "square", plain = hidden || theme === "mono", light = theme === "light" || paper, turn = plain ? 0 : pad.look.turn, ink = inkOf(pad.look);
    const next = [square, W, z.toFixed(2), theme, paper, plain, turn, ink && spokes].join();
    if (next === artIs) return false;
    artIs = next; art.width = W; art.height = H;
    if (ink) {
      const c = art.getContext("2d")!, out = FACE.wheel * z;
      c.translate(W / 2, H / 2); c.fillStyle = ink.disc; c.beginPath(); c.arc(0, 0, out, 0, 2 * Math.PI); c.fill();
      c.strokeStyle = ink.mark; c.lineWidth = 1.25 * W / pad.width; c.beginPath();
      for (let i = 0; i < spokes; i++) { const a = i * 2 * Math.PI / spokes, x = Math.sin(a) * out, y = -Math.cos(a) * out; c.moveTo(.24 * x, .24 * y); c.lineTo(x, y); }
      c.stroke();
      return true;
    }
    const shades = [square, plain, turn].join();
    if (!sheet || shades !== sheetIs) { sheetIs = shades; sheet = paintSheet(square, plain, turn); }
    const c = art.getContext("2d")!, out = (square ? FACE.square : FACE.wheel) * z;
    const shape = (r: number) => { c.beginPath(); if (square) c.roundRect(-r, -r, 2 * r, 2 * r, .1 * z * r / out); else c.arc(0, 0, r, 0, 2 * Math.PI); };
    c.translate(W / 2, H / 2);
    const [blur, right, down] = square ? [.09, .02, .035] : [.07, .015, .028];
    c.save(); c.shadowColor = light ? `rgba(30,38,60,${square ? .32 : .42})` : "rgba(0,0,0,.7)"; c.shadowBlur = blur * z; c.shadowOffsetX = right * z; c.shadowOffsetY = down * z;
    shape(out - 1); c.fillStyle = "#5d6575"; c.fill(); c.restore();
    // The face: even color with a soft light middle, inside one thin line. The hidden rounds show it in gray.
    c.save(); shape(out); c.clip(); c.imageSmoothingQuality = "high"; c.drawImage(sheet, -out, -out, 2 * out, 2 * out); c.restore();
    shape(out); c.lineWidth = 1.25 * W / pad.width; c.strokeStyle = light ? "rgba(24,30,46,.55)" : "rgba(235,240,250,.6)"; c.stroke();
    return true;
  }

  /** Only the small patch around the coin is drawn again as it moves, so dragging stays light on a large screen. */
  function draw() {
    const W = pad.pixels, H = Math.round(W * TALL), z = pad.ball.zoom * W / 2, { kind } = pad.look;
    if (kind === "well") return;
    let whole = !coinWas;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; whole = true; }
    whole = paintPad(W, H, z) || whole;
    const [px, py, pw, ph] = whole || !coinWas ? [0, 0, W, H] : coinWas;
    pen.clearRect(px, py, pw, ph); pen.drawImage(art, px, py, pw, ph, px, py, pw, ph);
    const [sx, sy] = placeOf(kind, pad.at), x = W / 2 + sx * REACH[kind] * z, y = H / 2 - sy * REACH[kind] * z;
    // The coin, on a thin dark edge so it stands out on every shade. It always lies flat. Lifted, it is a little larger and its shadow falls further away.
    const r0 = Math.max(13 * W / pad.width, .068 * z), up = pad.ball.lift, r = r0 * (1 + .15 * up), room = Math.ceil(4.2 * r0);
    const ink = inkOf(pad.look);
    if (ink) {
      // The ring around the dot is as bright as the disc, so it only shows where the dot passes the disc's edge.
      const dot = (radius: number, color: string) => { pen.fillStyle = color; pen.beginPath(); pen.arc(x, y, radius, 0, 2 * Math.PI); pen.fill(); };
      dot(r + 2 * W / pad.width, ink.disc); dot(r, ink.mark);
    } else {
      pen.save(); pen.shadowColor = `rgba(0,0,0,${.7 - .2 * up})`; pen.shadowBlur = r0 * (.45 + .8 * up); pen.shadowOffsetX = r0 * (.05 + .16 * up); pen.shadowOffsetY = r0 * (.14 + .55 * up);
      pen.fillStyle = "rgb(8,11,20)"; pen.beginPath(); pen.arc(x, y, r * 1.085, 0, 2 * Math.PI); pen.fill(); pen.restore();
      pen.imageSmoothingQuality = "high"; pen.drawImage(coin(r0 * 1.15, pad.ball.hue), x - r, y - r, 2 * r, 2 * r);
    }
    const left = Math.max(0, Math.floor(x) - room), top = Math.max(0, Math.floor(y) - room);
    coinWas = [left, top, Math.max(1, Math.min(W, Math.ceil(x) + room) - left), Math.max(1, Math.min(H, Math.ceil(y) + room) - top)];
  }
  return { draw };
}
