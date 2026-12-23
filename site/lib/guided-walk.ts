/** The steps of a Guided run: where each one begins, and what a place on the control sounds like. */
import type { Spot } from "./guided-pad/math";
import { MAX_GAIN, PLAN, REGIONS, bound, quantizeBand, type Band, type Bands } from "./guided-tuning";

/** What the middle of the control stands for on this step. In the hidden rounds its directions are also turned and mirrored at random. */
export type Place = { center: Spot; spin: number; flip: 1 | -1; /** The same round again, with more room past the edge the listener reached. */ more: boolean };

/** Decibels from the middle to the edge of the first step's wheel. */
const OVERALL_DB = 4;
/** The bands on the first step's wheel: bass down and left, ear gain up, treble down and right. Mids wait for their own step. */
const WHEEL = [0, 1, 2].map(band => { const turn = REGIONS[band].turn * Math.PI / 180; return { band, x: Math.sin(turn), y: Math.cos(turn) }; });
/** Decibels and share of the frequency scale from the middle to the edge of a hidden round. */
const HIDDEN_DB = 3, HIDDEN_REACH = .5;
/** Past this the listener is at the edge. */
const EDGE = .96;

/** A band's frequency as a place from −1 to 1 on its own scale, and back. */
export const hzToPlace = (band: number, hz: number) => 2 * Math.log(hz / REGIONS[band].low) / Math.log(REGIONS[band].high / REGIONS[band].low) - 1;
const placeToHz = (band: number, x: number) => REGIONS[band].low * (REGIONS[band].high / REGIONS[band].low) ** ((bound(x, -1, 1) + 1) / 2);

/** Where the tuning sits on the first step's wheel, with the edge at "rim" dB, and the level all three bands share. */
export function overallSpot(bands: Bands, rim = OVERALL_DB): { spot: Spot; level: number } {
  const level = WHEEL.reduce((sum, { band }) => sum + bands[band].gain, 0) / 3, along = (axis: "x" | "y") => WHEEL.reduce((sum, part) => sum + (bands[part.band].gain - level) * part[axis], 0) * 2 / 3 / rim;
  return { spot: [along("x"), along("y")], level };
}

/**
 * Begins a step a little away from the present sound, in a random direction, so the middle never gives the answer away.
 * "again" repeats the round from exactly the present sound, with the same hidden directions.
 */
export function enterStep(step: number, bands: Bands, random: () => number, again?: Place): Place {
  const now = PLAN[step], between = (low: number, high: number) => low + (high - low) * random();
  if (now.kind === "band") {
    const { hz, gain } = bands[now.band], x = hzToPlace(now.band, hz);
    if (again) return { ...again, center: [x, gain], more: true };
    const away = (random() < .5 ? -1 : 1) * between(.3, .5) * (now.pass === 2 ? HIDDEN_DB : MAX_GAIN), start = Math.abs(gain + away) < MAX_GAIN - .5 ? gain + away : gain - away;
    return { center: [x, start], spin: now.pass === 2 ? 2 * Math.PI * random() : 0, flip: now.pass === 2 && random() < .5 ? -1 : 1, more: false };
  }
  if (now.kind === "choose") return { center: [0, 0], spin: 0, flip: 1, more: false };
  const way = 2 * Math.PI * random(), far = between(.2, .4), { spot } = overallSpot(bands);
  return { center: [spot[0] + Math.sin(way) * far, spot[1] + Math.cos(way) * far], spin: 0, flip: 1, more: false };
}

/** A place on the control as [higher frequency, more gain], undoing the hidden turn and mirror. */
function unhide({ spin, flip }: Place, [x, y]: Spot): Spot {
  const c = Math.cos(spin), s = Math.sin(spin);
  return [(x * c + y * s) * flip, y * c - x * s];
}
/** From the middle to an edge that may be nearer on one side, so neither side has a dead zone. */
const toward = (amount: number, low: number, middle: number, high: number) => amount < 0 ? middle + amount * (middle - low) : middle + amount * (high - middle);

/** The tuning at a place on the control. The step's own bands change, and every other band stays as it is. */
export function bandsAt(step: number, place: Place, bands: Bands, at: Spot): Bands {
  const now = PLAN[step], next = bands.map(band => ({ ...band })) as Bands;
  if (now.kind === "overall") {
    const { level } = overallSpot(bands), x = place.center[0] + at[0], y = place.center[1] + at[1];
    for (const part of WHEEL) next[part.band] = quantizeBand(REGIONS[part.band], bands[part.band].hz, level + OVERALL_DB * (x * part.x + y * part.y));
  } else if (now.kind === "band") {
    const [where, much] = unhide(place, at), [x, gain] = place.center, hidden = now.pass === 2, far = hidden ? HIDDEN_REACH : 2, room = hidden ? HIDDEN_DB : 2 * MAX_GAIN;
    next[now.band] = quantizeBand(REGIONS[now.band], placeToHz(now.band, toward(where, Math.max(-1, x - far), x, Math.min(1, x + far))),
      toward(much, Math.max(-MAX_GAIN, gain - room), gain, Math.min(MAX_GAIN, gain + room)));
  }
  return next;
}
/** Whether a hidden round ended at its edge while the band could go further that way. The first pass already covers each band's full range. */
export function wantsMore(step: number, place: Place, bands: Bands, at: Spot) {
  const now = PLAN[step];
  if (now.kind !== "band" || now.pass !== 2 || Math.hypot(...at) <= EDGE) return false;
  const [where, much] = unhide(place, at), { hz, gain }: Band = bandsAt(step, place, bands, at)[now.band];
  return Math.abs(much) >= Math.abs(where) ? Math.abs(gain) < MAX_GAIN || Math.sign(gain) !== Math.sign(much) : Math.abs(hzToPlace(now.band, hz)) < .99 || Math.sign(hzToPlace(now.band, hz)) !== Math.sign(where);
}
