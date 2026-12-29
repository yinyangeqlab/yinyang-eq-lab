import type { Point } from "./curves";
import { curveAt } from "./guided-tuning";
import { presetFilterResponse, type PresetFilter } from "./peq-preset";
import { GAIN_LIMITS, RIM_DB } from "./tone-limits";

/** Bass, ear gain and treble, in dB. */
export type ToneGains = { bass: number; ear: number; treble: number };
export type ToneSpot = { x: number; y: number };
/** A real target on the wheel: the three gains that bring the starting sound closest to it, and what those three controls cannot reach. */
export type TonePin = { id: string; name: string; gains: ToneGains; miss: number };

export { RIM_DB };
/** How far Relaxed to energetic reaches. */
export const LIFT_DB = 3;
const LIMIT: ToneGains = GAIN_LIMITS;
// Like a color wheel, with three parts of the sound instead of three colors, a third of a turn apart: ear gain up, treble down and to the right,
// bass down and to the left. The place on the wheel is the balance between the three. How far all three move together is the third direction.
const AXES: Record<keyof ToneGains, ToneSpot> = { bass: { x: -Math.sqrt(3) / 2, y: .5 }, ear: { x: 0, y: -1 }, treble: { x: Math.sqrt(3) / 2, y: .5 } };
const KEYS = ["bass", "ear", "treble"] as const;
export const TONE_WORDS = ["Vocal", "Crisp", "Airy", "Fun", "Deep", "Warm"] as const; // clockwise from the top
/** How large each of the six words is drawn for a dot at this spot: larger toward the dot, smaller away from it, and all the same in the middle. */
export function toneWordScales({ x, y }: ToneSpot): number[] {
  return TONE_WORDS.map((_, index) => {
    const angle = index * Math.PI / 3, toward = Math.max(-1, Math.min(1, x * Math.sin(angle) - y * Math.cos(angle)));
    return 1 + toward * (toward > 0 ? .45 : .2);
  });
}
export const tenth = (value: number) => Math.round(value * 10) / 10 || 0;

export const toneLift = (gains: ToneGains) => (gains.bass + gains.ear + gains.treble) / 3;
/** Where a sound sits on the wheel. The edge is 1; gains set with the sliders can land past it. */
export function toneSpot(gains: ToneGains, rim = RIM_DB): ToneSpot {
  const lift = toneLift(gains), along = (axis: "x" | "y") => KEYS.reduce((sum, key) => sum + (gains[key] - lift) * AXES[key][axis], 0) * 2 / 3 / rim;
  return { x: along("x"), y: along("y") };
}

const distance = (a: ToneSpot, b: ToneSpot) => Math.hypot(a.x - b.x, a.y - b.y);
/** How close to a pin its own overall level starts to apply. */
const PULL = .3;
/**
 * The overall level the wheel gives at a spot. Two targets can have the same balance and differ in how much of everything they add, so a flat
 * wheel would pass beside a target. Near a pin the level eases to that target's own, which makes every pin a place the dot really reaches.
 */
export function levelAt(spot: ToneSpot, pins: readonly TonePin[]): number {
  const places = [{ spot: { x: 0, y: 0 }, level: 0 }, ...pins.map(pin => ({ spot: toneSpot(pin.gains), level: toneLift(pin.gains) })).filter(place => Math.hypot(place.spot.x, place.spot.y) <= 1)];
  let nearest = Infinity, total = 0, sum = 0;
  for (const place of places) {
    const away = distance(spot, place.spot);
    if (away < 1e-6) return place.level;
    nearest = Math.min(nearest, away); total += 1 / away ** 2; sum += place.level / away ** 2;
  }
  const fade = Math.max(0, 1 - nearest / PULL);
  return sum / total * fade * fade * (3 - 2 * fade);
}
/** The sound at a spot on the wheel. A spot outside is brought back to the edge. "mood" is the Relaxed to energetic setting, and "rim" what the edge is worth in dB. */
export function toneGainsAt({ x, y }: ToneSpot, mood: number, pins: readonly TonePin[] = [], rim = RIM_DB): ToneGains {
  const reach = Math.max(1, Math.hypot(x, y)), spot = { x: x / reach, y: y / reach }, level = levelAt(spot, pins) + mood;
  const gain = (key: keyof ToneGains) => tenth(Math.max(-LIMIT[key], Math.min(LIMIT[key], rim * (spot.x * AXES[key].x + spot.y * AXES[key].y) + level)));
  return { bass: gain("bass"), ear: gain("ear"), treble: gain("treble") };
}
export const sameTone = (a: ToneGains, b: ToneGains, within = .051) => KEYS.every(key => Math.abs(a[key] - b[key]) <= within);
/** The pin whose bass, ear gain and treble are nearest to these gains. */
export const nearestPin = (gains: ToneGains, pins: readonly TonePin[]) => pins.reduce<{ pin: TonePin; away: number } | null>((best, pin) => {
  const away = Math.max(...KEYS.map(key => Math.abs(pin.gains[key] - gains[key])));
  return !best || away < best.away ? { pin, away } : best;
}, null);
/** The same sound in plain words, such as "A little warm, energetic". */
export function toneWords(gains: ToneGains, mood = toneLift(gains), rim = RIM_DB) {
  const { x, y } = toneSpot(gains, rim), reach = Math.hypot(x, y), parts: string[] = [];
  if (reach >= .05) {
    // Each word has a sixth of the wheel. In the middle half of it the word stands alone; nearer to a neighbor, both are named.
    const turn = Math.atan2(x, -y) / (Math.PI / 3), near = Math.round(turn), off = turn - near, word = (index: number) => TONE_WORDS[(index + 6) % 6].toLowerCase();
    parts.push(`${reach < .3 ? "a little " : reach < .7 ? "" : "very "}${word(near)}${Math.abs(off) > .25 ? ` and ${word(near + Math.sign(off))}` : ""}`);
  }
  if (Math.abs(mood) >= .3) parts.push(mood > 0 ? "energetic" : "relaxed");
  const text = parts.join(", ");
  return text ? text[0].toUpperCase() + text.slice(1) : "No changes yet";
}

// Above 12 kHz the curves depend more on how a headphone sits on the measuring rig than on taste, so those frequencies do not steer the fit.
const GRID = Array.from({ length: 72 }, (_, index) => 20 * 600 ** (index / 71));
const FIT_RATE = 48000;
/** Solves a small set of equations (at most four) by elimination. */
function solve(matrix: number[][]): number[] {
  const size = matrix.length;
  for (let column = 0; column < size; column++) {
    let pivot = column;
    for (let row = column + 1; row < size; row++) if (Math.abs(matrix[row][column]) > Math.abs(matrix[pivot][column])) pivot = row;
    [matrix[column], matrix[pivot]] = [matrix[pivot], matrix[column]];
    for (let row = 0; row < size; row++) if (row !== column) {
      const scale = matrix[row][column] / (matrix[column][column] || 1e-9);
      for (let cell = column; cell <= size; cell++) matrix[row][cell] -= scale * matrix[column][cell];
    }
  }
  return matrix.map((row, index) => row[size] / (row[index] || 1e-9));
}
/**
 * The bass, ear gain and treble that bring one curve closest to another, by least squares on an even musical scale from 20 Hz to 12 kHz.
 * Overall loudness is left out, because curves are drawn at different heights. "shapes" are the three filters the page is using now.
 */
export function tonePin(target: { id: string; name: string; points: readonly Point[] }, start: readonly Point[], shapes: Record<keyof ToneGains, PresetFilter>): TonePin | null {
  if (target.points.length < 2 || start.length < 2) return null;
  const want = GRID.map(hz => curveAt(target.points, hz) - curveAt(start, hz));
  const response = (gains: number[]) => GRID.map(hz => KEYS.reduce((sum, key, index) => sum + presetFilterResponse(hz, { ...shapes[key], gain: gains[index] }, FIT_RATE), 0));
  let gains = [0, 0, 0], left = want;
  for (let round = 0; round < 6; round++) {
    const now = response(gains);
    const slopes = [...gains.map((_, index) => response(gains.map((gain, other) => other === index ? gain + .05 : gain)).map((value, at) => (value - now[at]) / .05)), GRID.map(() => 1)];
    left = want.map((value, at) => value - now[at]);
    const step = solve(slopes.map(a => [...slopes.map(b => a.reduce((sum, value, at) => sum + value * b[at], 0)), a.reduce((sum, value, at) => sum + value * left[at], 0)]));
    gains = gains.map((gain, index) => Math.max(-LIMIT[KEYS[index]], Math.min(LIMIT[KEYS[index]], gain + step[index])));
  }
  if (!gains.every(Number.isFinite)) return null;
  const rounded = gains.map(tenth), final = response(rounded);
  left = want.map((value, at) => value - final[at]);
  const middle = left.reduce((sum, value) => sum + value, 0) / left.length;
  return { id: target.id, name: target.name, gains: { bass: rounded[0], ear: rounded[1], treble: rounded[2] }, miss: Math.sqrt(left.reduce((sum, value) => sum + (value - middle) ** 2, 0) / left.length) };
}

/** The targets the wheel marks, by kind of headphone. */
export const TONE_LANDMARKS = {
  yinyang: { id: "fefbaa8f-563f-4c1b-ace9-74b299afa2fe", label: "YinYang EQ" },
  diamond: { id: "f4024bf1-87f3-4702-abdd-633dbd947da7", label: "PEQdB Diamond" },
  harmanIe: { id: "2fb53ce2-3011-4021-aa26-f724771ff571", label: "Harman in-ear" },
  harmanOe: { id: "4b82f50a-5bf3-484a-ac85-8d4f30a17e0b", label: "Harman over-ear" },
} as const;
export type ToneLandmark = keyof typeof TONE_LANDMARKS;
export const toneLandmarks = (type: "ie" | "oe"): readonly ToneLandmark[] => ["yinyang", "diamond", type === "oe" ? "harmanOe" : "harmanIe"];

/** The keys that move a slider. Any other key pressed on it, such as Ctrl+Z, is not an edit. */
export const SLIDER_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);
