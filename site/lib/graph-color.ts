// Curve colors for the Graph Viewer: a set that stays readable on every theme, and the math behind the color wheel.
import { graphColor } from "./graph-theme";

/** Preset colors, each with a dark-theme and a light-theme shade. */
export const GRAPH_COLORS = [
  { name: "Teal", dark: "#5ed3bd", light: "#0b7765" }, { name: "Amber", dark: "#f2b84b", light: "#94600a" }, { name: "Violet", dark: "#b99af5", light: "#6b46b8" },
  { name: "Green", dark: "#8fcf5f", light: "#47761d" }, { name: "Pink", dark: "#f09ac0", light: "#a53872" }, { name: "Cream", dark: "#e8e3d5", light: "#4d4a42" },
  { name: "Orange", dark: "#ef9465", light: "#a34a1b" }, { name: "Sky", dark: "#7fd0ea", light: "#1f6c86" }, { name: "Yellow", dark: "#d4d05a", light: "#6d6a10" },
  { name: "Tan", dark: "#c9a58a", light: "#7a5338" }, { name: "Slate", dark: "#a9b6c4", light: "#566575" }, { name: "Magenta", dark: "#d18be0", light: "#85369a" },
] as const;

/** A preset's place in the list, or a listener's own color as #rrggbb. */
export type CurveColor = number | string;
export type Hsv = { hue: number; saturation: number; value: number };

const preset = (color: number) => GRAPH_COLORS[((color % GRAPH_COLORS.length) + GRAPH_COLORS.length) % GRAPH_COLORS.length];
/** The color for SVG and CSS. Presets follow the theme; a chosen color stays exactly as chosen. */
export const drawnColor = (color: CurveColor, right = false) => typeof color === "number" ? graphColor(hexFor(color, false, right), hexFor(color, true, right)) : hexFor(color, false, right);
export const hexFor = (color: CurveColor, light: boolean, right = false) => { const own = typeof color === "number" ? preset(color)[light ? "light" : "dark"] : color; return right ? rightShade(own) : own; };
export const colorName = (color: CurveColor) => typeof color === "number" ? preset(color).name : color.toUpperCase();

/** #rrggbb from 3 or 6 hex digits, with or without "#". Anything else is null, so no other text can reach a style. */
export function parseHex(text: string): string | null {
  const digits = /^\s*#?([0-9a-f]{3}|[0-9a-f]{6})\s*$/i.exec(text)?.[1].toLowerCase();
  if (!digits) return null;
  return `#${digits.length === 3 ? [...digits].map(digit => digit + digit).join("") : digits}`;
}

const channels = (hex: string) => [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16) / 255);

export function hexToHsv(hex: string): Hsv {
  const [red, green, blue] = channels(hex), value = Math.max(red, green, blue), spread = value - Math.min(red, green, blue);
  const turn = !spread ? 0 : value === red ? ((green - blue) / spread + 6) % 6 : value === green ? (blue - red) / spread + 2 : (red - green) / spread + 4;
  return { hue: turn * 60, saturation: value ? spread / value : 0, value };
}

export function hsvToHex({ hue, saturation, value }: Hsv): string {
  const part = (offset: number) => {
    const at = (offset + hue / 60) % 6;
    return Math.round(255 * (value - value * saturation * Math.max(0, Math.min(at, 4 - at, 1)))).toString(16).padStart(2, "0");
  };
  return `#${part(5)}${part(3)}${part(1)}`;
}

/** The right side of a headphone, beside its left: a darker shade of the same color, or a lighter one where the color is too dark for that to show. */
export function rightShade(hex: string): string {
  // A bright color keeps more of itself, to stay readable on a dark ground. A dark one needs a bigger step to look different.
  const kept = contrast(hex, "#000000") >= 7 ? .6 : .5, toward = (end: number) => `#${channels(hex).map(value => Math.round(255 * (value * kept + end * (1 - kept))).toString(16).padStart(2, "0")).join("")}`, darker = toward(0);
  return contrast(hex, darker) >= 1.6 ? darker : toward(1);
}

/** WCAG contrast between two colors, from 1 (the same) to 21. */
export function contrast(a: string, b: string): number {
  const [high, low] = [a, b].map(hex => {
    const [red, green, blue] = channels(hex).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    return .2126 * red + .7152 * green + .0722 * blue;
  }).sort((x, y) => y - x);
  return (high + .05) / (low + .05);
}
