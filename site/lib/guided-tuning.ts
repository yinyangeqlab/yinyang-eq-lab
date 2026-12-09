/**
 * Guided Personal EQ tuning: the pure rules of the pilot. Five broad regions adjusted one at a time on top of a
 * starting sound, a second pass that refines them, and the curve and filters that result.
 * Nothing here touches the DOM, audio nodes, storage or the network.
 *
 * Everything numeric is a pilot value. Change GUIDED_PROTOCOL whenever a filter, limit, step or rule changes, so
 * results made under different rules are never mixed.
 */
import { presetFilterResponse, type PresetFilter } from "./peq-preset";
import type { Point } from "./curves";

export const GUIDED_PROTOCOL = "guided-tune-pilot-2";

export type RegionKey = "sub" | "bass" | "mids" | "ear" | "treble";
export type Region = {
  key: RegionKey; name: string; type: PresetFilter["type"]; hz: number; q: number; min: number; max: number;
  /** Where the graph puts the marker, and how it words the reach of the filter. */
  reach: string;
  /** One sentence on what to listen for. */
  listen: string;
};

/**
 * Shelves use Q = 1/√2, the value a native Web Audio shelf has, so the live sound, the graph and the exported
 * filters are the same curve. The regions overlap: the bass peak still adds about 2.7 dB at 50 Hz at full boost.
 * A marker shows where a region is strongest, not a territory.
 */
export const REGIONS: readonly Region[] = [
  { key: "sub", name: "Sub-bass", type: "LSC", hz: 50, q: Math.SQRT1_2, min: -6, max: 9, reach: "strongest below 50 Hz", listen: "The deepest rumble: the lowest notes of a synth bass, an organ pedal, a film score." },
  { key: "bass", name: "Bass", type: "PK", hz: 120, q: .8, min: -6, max: 9, reach: "strongest near 120 Hz", listen: "Weight and punch: kick drum and bass guitar." },
  { key: "mids", name: "Mids", type: "PK", hz: 600, q: .7, min: -4, max: 4, reach: "strongest near 600 Hz", listen: "The body of voices, piano and guitar: full, or thin." },
  { key: "ear", name: "Ear gain", type: "PK", hz: 3000, q: 1.2, min: -5, max: 5, reach: "strongest near 3 kHz", listen: "How forward voices and lead instruments sit: present, or shouty." },
  { key: "treble", name: "Treble", type: "HSC", hz: 7000, q: Math.SQRT1_2, min: -6, max: 6, reach: "strongest above 7 kHz", listen: "Cymbals, strings and “s” sounds: airy, or sharp." },
];
export const REGION_KEYS = REGIONS.map(region => region.key);
/**
 * Where each region's handle sits on the graph: at the centre of a peak, and most of an octave past a shelf's
 * corner, where the shelf has nearly reached its full level. The handle rides on the tuned curve there.
 */
export const HANDLE_HZ: Record<RegionKey, number> = { sub: 28, bass: 120, mids: 600, ear: 3000, treble: 12500 };
export const regionOf = (key: RegionKey) => REGIONS.find(region => region.key === key)!;

export const GAIN_STEP = .5;
/** Provisional: how far from the first answer the second pass starts. */
export const PASS_TWO_OFFSET_DB = 3;
/** Provisional: above this difference between two answers the page offers one more try. It is only an offer. */
export const RETRY_PROMPT_DB = 4;

export type Gains = Record<RegionKey, number>;
export const zeroGains = (): Gains => ({ sub: 0, bass: 0, mids: 0, ear: 0, treble: 0 });

const toStep = (value: number) => Math.round(value / GAIN_STEP) * GAIN_STEP || 0;
/** A gain on the 0.5 dB grid inside the region's limits. */
export function clampGain(key: RegionKey, value: number) {
  const { min, max } = regionOf(key);
  return Number.isFinite(value) ? Math.max(min, Math.min(max, toStep(value))) : 0;
}

export const regionFilter = (key: RegionKey, gain: number): PresetFilter => {
  const { type, hz, q } = regionOf(key);
  return { type, hz, q, gain };
};
/** The filters that are doing something. A region at 0 dB adds none. */
export const guidedFilters = (gains: Gains): PresetFilter[] =>
  REGIONS.filter(region => gains[region.key] !== 0).map(region => regionFilter(region.key, gains[region.key]));
/** Combined change of the five regions at one frequency, in dB. */
export const guidedResponse = (hz: number, gains: Gains, sampleRate = 48000) =>
  guidedFilters(gains).reduce((sum, filter) => sum + presetFilterResponse(hz, filter, sampleRate), 0);

/** 20 Hz to 20 kHz on a logarithmic grid. */
export const frequencyGrid = (count = 241) => Array.from({ length: count }, (_, index) => 20 * 1000 ** (index / (count - 1)));

/**
 * Fixed headroom for a whole run, in dB (positive): the largest boost any allowed combination of the five regions
 * can reach at any frequency. Each region contributes its worst case at that frequency, so no setting exceeds it.
 * The starting sound and the tuned sound are both turned down by this amount, so a boost is a real boost.
 */
export function guidedHeadroomDb(sampleRate = 48000) {
  let worst = 0;
  for (const hz of [...frequencyGrid(481), ...REGIONS.map(region => region.hz)]) {
    let sum = 0;
    for (const region of REGIONS) sum += Math.max(0,
      presetFilterResponse(hz, regionFilter(region.key, region.max), sampleRate),
      presetFilterResponse(hz, regionFilter(region.key, region.min), sampleRate));
    worst = Math.max(worst, sum);
  }
  return Math.ceil(worst * 10) / 10;
}

/** Linear interpolation over log frequency, held flat beyond the ends. */
export function curveAt(points: readonly Point[], hz: number) {
  if (!points.length) return 0;
  if (hz <= points[0][0]) return points[0][1];
  const last = points[points.length - 1];
  if (hz >= last[0]) return last[1];
  let low = 0, high = points.length - 1;
  while (high - low > 1) { const middle = (low + high) >>> 1; if (points[middle][0] < hz) low = middle; else high = middle; }
  const [x0, y0] = points[low], [x1, y1] = points[high];
  return y0 + (y1 - y0) * Math.log(hz / x0) / Math.log(x1 / x0);
}

/** The starting target with the five regions applied. The target is set to 0 dB at 1 kHz first; the regions are then added, so the 1 kHz point can move. */
export function adjustedCurve(target: readonly Point[], gains: Gains): Point[] {
  const reference = curveAt(target, 1000);
  return frequencyGrid().map(hz => [hz, curveAt(target, hz) - reference + guidedResponse(hz, gains)]);
}

/* ── Second pass ── */

/**
 * Where a region starts in the second pass: PASS_TWO_OFFSET_DB away from the first answer, on a side picked at
 * random among the sides that fit inside the limits. If neither fits, the start is clipped to the nearer limit.
 * `random` returns a number in [0, 1).
 */
/** How far one region alone moves the curve at its handle, for a given setting. */
export const handleChange = (key: RegionKey, gain: number, sampleRate = 48000) => guidedResponse(HANDLE_HZ[key], { ...zeroGains(), [key]: gain }, sampleRate);
/** The allowed setting that puts a region's handle closest to a change of `changeDb` at that handle. */
export function gainForHandle(key: RegionKey, changeDb: number, sampleRate = 48000) {
  const region = regionOf(key);
  let best = 0, miss = Infinity;
  for (let gain = region.min; gain <= region.max; gain += GAIN_STEP) {
    const distance = Math.abs(handleChange(key, gain, sampleRate) - changeDb);
    if (distance < miss) { miss = distance; best = gain; }
  }
  return best;
}

export function secondPassStart(key: RegionKey, first: number, random: () => number = Math.random) {
  const { min, max } = regionOf(key);
  const sides = [-1, 1].filter(side => first + side * PASS_TWO_OFFSET_DB >= min && first + side * PASS_TWO_OFFSET_DB <= max);
  const side = sides.length ? sides[Math.min(sides.length - 1, Math.floor(random() * sides.length))] : (max - first >= first - min ? 1 : -1);
  const start = clampGain(key, first + side * PASS_TWO_OFFSET_DB);
  return { start, offset: start - first, clipped: !sides.length };
}

/** The value halfway between two answers, on the 0.5 dB grid. */
export const midpoint = (key: RegionKey, a: number, b: number) => clampGain(key, (a + b) / 2);
export const farApart = (a: number, b: number) => Math.abs(a - b) > RETRY_PROMPT_DB;

/* ── Record of what happened, kept locally ── */

/** `accepted`: the listener pressed Next on this value. `skipped`: they chose not to judge the region; `answer` is null. */
export type Attempt = { region: RegionKey; pass: 1 | 2; attempt: number; start: number; answer: number | null; state: "accepted" | "skipped" };
/** Which of the two second-pass answers the listener kept after hearing both, and the value they kept. */
export type Choice = { region: RegionKey; first: number; second: number; kept: number; which: "first" | "second" | "between" };
export const keptWhich = (first: number, second: number, kept: number): Choice["which"] => kept === first ? "first" : kept === second ? "second" : "between";

/** Provisional: how many rounds the blind comparison runs. Each round hides the tuning behind a freshly drawn letter. */
export const BLIND_ROUNDS = 5;
/** One round: which letter hid the tuning, and what the listener preferred after hearing both sides. */
export type BlindRound = { tunedSide: "A" | "B"; preferred: "tuned" | "start" | "none" };
export type BlindOutcome =
  | { state: "chosen"; rounds: BlindRound[]; differenceLu: number }
  | { state: "skipped"; rounds: BlindRound[] } | { state: "unavailable"; reason: string };

export function blindTally(rounds: readonly BlindRound[]) {
  const count = (preferred: BlindRound["preferred"]) => rounds.filter(round => round.preferred === preferred).length;
  return { tuned: count("tuned"), start: count("start"), none: count("none"), total: rounds.length };
}
/**
 * The chance of a split at least this lopsided, either way, if every decided round were a coin flip.
 * Five rounds can only tell "all five the same way" (about 6%) from everything else, so this is a guide, not a test.
 */
export function blindChance(rounds: readonly BlindRound[]) {
  const { tuned, start } = blindTally(rounds), n = tuned + start, k = Math.max(tuned, start);
  if (!n) return 1;
  const choose = (total: number, pick: number) => { let value = 1; for (let index = 0; index < pick; index++) value = value * (total - index) / (index + 1); return value; };
  let tail = 0;
  for (let index = k; index <= n; index++) tail += choose(n, index);
  return Math.min(1, 2 * tail / 2 ** n);
}

export type GuidedDraft = {
  protocol: typeof GUIDED_PROTOCOL;
  headphoneType: "ie" | "oe"; raw: boolean; measurementId: string; targetId: string;
  gains: Gains; attempts: Attempt[]; choices: Choice[];
  /** Index into the steps: 0–4 first pass, 5–9 second pass, 10 comparison, 11 result. */
  step: number;
  blind?: BlindOutcome;
};
export const DRAFT_KEY = "guided-tuning-draft-v1";

const validRound = (round: BlindRound) => !!round && (round.tunedSide === "A" || round.tunedSide === "B") && ["tuned", "start", "none"].includes(round.preferred);
function cleanBlind(value: unknown): BlindOutcome | undefined {
  const blind = value as BlindOutcome | undefined;
  if (!blind || typeof blind !== "object") return undefined;
  if (blind.state === "unavailable") return typeof blind.reason === "string" ? { state: "unavailable", reason: blind.reason.slice(0, 200) } : undefined;
  if (!Array.isArray(blind.rounds) || blind.rounds.length > BLIND_ROUNDS || !blind.rounds.every(validRound)) return undefined;
  const rounds = blind.rounds.map(({ tunedSide, preferred }) => ({ tunedSide, preferred }));
  if (blind.state === "skipped") return { state: "skipped", rounds };
  return blind.state === "chosen" && rounds.length === BLIND_ROUNDS && Number.isFinite(blind.differenceLu) ? { state: "chosen", rounds, differenceLu: blind.differenceLu } : undefined;
}

/** A stored draft, or null when it is missing, from other rules, or malformed. */
export function parseDraft(text: string | null): GuidedDraft | null {
  if (!text || text.length > 20_000) return null;
  try {
    const value = JSON.parse(text) as GuidedDraft;
    if (!value || value.protocol !== GUIDED_PROTOCOL || (value.headphoneType !== "ie" && value.headphoneType !== "oe")) return null;
    if (typeof value.raw !== "boolean" || typeof value.measurementId !== "string" || typeof value.targetId !== "string") return null;
    if (!Number.isInteger(value.step) || value.step < 0 || value.step > 11 || !Array.isArray(value.attempts) || value.attempts.length > 60) return null;
    const gains = zeroGains();
    for (const key of REGION_KEYS) {
      const gain = value.gains?.[key];
      if (typeof gain !== "number" || clampGain(key, gain) !== gain) return null;
      gains[key] = gain;
    }
    const attempts = value.attempts.filter(row => row && REGION_KEYS.includes(row.region) && (row.pass === 1 || row.pass === 2) &&
      Number.isInteger(row.attempt) && typeof row.start === "number" && (row.answer === null || typeof row.answer === "number") && (row.state === "accepted" || row.state === "skipped"));
    if (attempts.length !== value.attempts.length) return null;
    const choices = Array.isArray(value.choices) ? value.choices.filter(row => row && REGION_KEYS.includes(row.region) && [row.first, row.second, row.kept].every(gain => typeof gain === "number" && clampGain(row.region, gain) === gain) &&
      row.which === keptWhich(row.first, row.second, row.kept)) : [];
    if (choices.length !== (value.choices?.length ?? 0) || choices.length > REGIONS.length) return null;
    return { protocol: GUIDED_PROTOCOL, headphoneType: value.headphoneType, raw: value.raw, measurementId: value.measurementId.slice(0, 80), targetId: value.targetId.slice(0, 120), gains, attempts, choices, step: value.step, blind: cleanBlind(value.blind) };
  } catch { return null; }
}

/* ── The exact result, and how far a refit is from it ── */

export type ChainFilter = { type?: PresetFilter["type"]; hz: number; gain: number; q: number };
const chainResponse = (hz: number, filters: readonly ChainFilter[], sampleRate: number) =>
  filters.reduce((sum, filter) => sum + presetFilterResponse(hz, { ...filter, type: filter.type ?? "PK" }, sampleRate), 0);

/** The sound that was auditioned, as one filter list: the headphone fit followed by the regions in use. */
export const exactFilters = (fit: readonly ChainFilter[], gains: Gains): ChainFilter[] => [...fit.map(filter => ({ ...filter })), ...guidedFilters(gains)];

/**
 * How closely another filter set reproduces the auditioned one, from 20 Hz to 20 kHz. Overall level is removed
 * first (the mean difference), because a preamp is not part of the shape. Returns the largest and the RMS
 * difference in dB, and the frequency of the largest.
 */
export function shapeDifference(auditioned: readonly ChainFilter[], other: readonly ChainFilter[], sampleRate = 48000) {
  const grid = frequencyGrid();
  const delta = grid.map(hz => chainResponse(hz, other, sampleRate) - chainResponse(hz, auditioned, sampleRate));
  const mean = delta.reduce((sum, value) => sum + value, 0) / delta.length;
  let max = 0, atHz = grid[0], squares = 0;
  delta.forEach((value, index) => { const off = Math.abs(value - mean); squares += off * off; if (off > max) { max = off; atHz = grid[index]; } });
  return { maxDb: max, rmsDb: Math.sqrt(squares / delta.length), atHz };
}

/** Parametric EQ text for the exact filters, in the layout Equalizer APO and the site's own importer read. */
export function exactEqText(filters: readonly ChainFilter[], preampDb: number, note: string) {
  return `# ${note}\n# ${GUIDED_PROTOCOL}\nPreamp: ${preampDb.toFixed(1)} dB\n${filters.map((filter, index) =>
    `Filter ${index + 1}: ON ${filter.type ?? "PK"} Fc ${Number(filter.hz.toFixed(2))} Hz Gain ${filter.gain.toFixed(2)} dB Q ${filter.q.toFixed(4)}`).join("\n")}\n`;
}
