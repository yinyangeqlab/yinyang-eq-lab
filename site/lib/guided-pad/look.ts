/** What Guided tuning's control looks like: its colors, how far it reaches and where a position lands on it. */
import type { SiteTheme } from "@/lib/graph-theme";
import { clamp, mix, smooth, type Light, type Spot } from "./math";

export const PAD_KINDS = ["well", "wheel", "square"] as const;
export type PadKind = typeof PAD_KINDS[number];
export type PadLook = {
  kind: PadKind; theme: SiteTheme;
  /** Mono in black on white instead of white on black. */
  paper: boolean;
  /** The well's flowers and vines in their own colors instead of white porcelain. */
  color: boolean;
  /** Which way "up" points on the color wheel, in degrees clockwise. Each band keeps the color it has on the whole wheel. */
  turn: number;
  /** The hidden rounds and the final choice show no direction by color, word or shape. */
  hidden: boolean;
  /** How many directions the wheel marks with a thin line in Mono, which has no colors to show them. */
  spokes: number;
  /** How much of its frame the control fills. It is smaller where words need room beside it. */
  zoom: number;
};
/** What the drawing needs to know at any moment. The scene moves it, and the well and the flat pads draw it. */
export type Pad = {
  look: PadLook; at: Spot; still: boolean;
  /** The frame's width on the page, and in the canvas's own pixels. */
  width: number; pixels: number;
  ball: { x: number; y: number; zoom: number; hue: Light; lift: number };
};

/** How far the ball or coin can travel, as a share of half the frame. */
export const REACH: Record<PadKind, number> = { well: .44, wheel: .6, square: .55 };

/** A round position spread over a square, and back. Both ways are exact, so every corner can be reached and nothing changes when the control does. */
export function toSquare([u, v]: Spot): Spot {
  const a = 2 + u * u - v * v, b = 2 - u * u + v * v, q = 2 * Math.SQRT2, root = (w: number) => Math.sqrt(Math.max(0, w));
  return [(root(a + q * u) - root(a - q * u)) / 2, (root(b + q * v) - root(b - q * v)) / 2];
}
export const toRound = ([x, y]: Spot): Spot => [x * Math.sqrt(1 - y * y / 2), y * Math.sqrt(1 - x * x / 2)];
/** Where a position sits on this control, and the position for a place on it. Neither ever leaves the edge. */
export const placeOf = (kind: PadKind, at: Spot): Spot => kind === "square" ? toSquare(at) : at;
export function positionAt(kind: PadKind, x: number, y: number): Spot {
  if (kind === "square") return toRound([clamp(x, -1, 1), clamp(y, -1, 1)]);
  const far = Math.max(1, Math.hypot(x, y));
  return [x / far, y / far];
}

/** Lightness, strength and hue (OKLCH) at every sixth of the way round, clockwise from the top. */
export type Stops = readonly (readonly [number, number, number])[];
/** The color in a direction. Colors between two stops melt from one into the other. */
export function colorAt(degrees: number, stops: Stops): Light {
  const d = ((degrees % 360) + 360) % 360 / 60, i = Math.floor(d) % 6, rad = Math.PI / 180;
  const lab = ([L, C, h]: readonly [number, number, number]) => [L, C * Math.cos(h * rad), C * Math.sin(h * rad)];
  const p = lab(stops[i]), q = lab(stops[(i + 1) % 6]), [L, a, b] = p.map((v, k) => mix(v, q[k], d - Math.floor(d)));
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  return [clamp(4.0767416621 * l - 3.3077115913 * m + .2309699292 * s), clamp(-1.2684380046 * l + 2.6097574011 * m - .3413193965 * s),
    clamp(-.0041960863 * l - .7034186147 * m + 1.707614701 * s)];
}
/** The sound wheel's colors, clockwise from the top. flat.ts evens out their brightness, as --yy-tone-wheel does. */
export const RAINBOW: Stops = [[.78, .14, 65], [.85, .15, 115], [.82, .14, 160], [.78, .12, 205], [.66, .16, 255], [.66, .19, 345]];
/** The light's colors by direction: orange, yellow, green, cyan, blue and rose. */
const VIVID: Stops = [[.76, .165, 50], [.9, .17, 102], [.8, .19, 148], [.8, .13, 205], [.71, .155, 256], [.67, .21, 8]];
const PALE: Light = [1, .62, .22], WHITE: Light = [1, 1, 1];
/** The ball's color. Every direction has its own, and it deepens with distance. The middle is a pale gold, and so is every hidden round. */
export function ballColor({ theme, hidden, turn }: PadLook, [x, y]: Spot): Light {
  if (theme === "mono") return WHITE;
  if (hidden) return PALE;
  const d = (Math.atan2(x, y) * 180 / Math.PI + turn + 720) / 60, c = colorAt((Math.floor(d) + smooth(.22, .78, d % 1)) * 60, VIVID), k = smooth(.05, .3, Math.hypot(x, y));
  return [mix(PALE[0], c[0], k), mix(PALE[1], c[1], k), mix(PALE[2], c[2], k)];
}
