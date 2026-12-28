import type { Point } from "./curves";
import { validFitter, type FitterSettings } from "./fitter-settings";
import { libraryEqPreamp } from "./music-library-eq";
import { presetFilterResponse, type PresetFilter } from "./peq-preset";
import { PLAY_CEILING_DB } from "./song-peaks";
import type { HeadphoneType } from "./target-type";
import { GAIN_LIMITS } from "./tone-limits";

/** Runs tuned step by step: the whole sound, each band, then each band again with the directions hidden. */
export const GUIDED_PROTOCOL = "guided-steps-3";
/** The same steps when every band stopped at 6 dB and the first wheel ended at 4 dB. */
export const GUIDED_NARROW_PROTOCOL = "guided-steps-2";
/** Before that, the steps ran over a fixed fifteen-second part of the song. Now the whole song plays unless the listener loops a part. */
export const GUIDED_PASSAGE_PROTOCOL = "guided-steps-1";
/** Runs that went through the steps, so they have both tries. */
export const isStepsRun = (protocol: unknown): boolean => protocol === GUIDED_PROTOCOL || protocol === GUIDED_NARROW_PROTOCOL || protocol === GUIDED_PASSAGE_PROTOCOL;
/** Runs tuned on one sound wheel screen, and before that one band at a time. Saved runs keep their name until they are tuned again. */
export const GUIDED_WHEEL_PROTOCOL = "guided-sound-wheel-1";
export const GUIDED_BANDS_PROTOCOL = "guided-three-bands-1";
export type GuidedProtocol = typeof GUIDED_PROTOCOL | typeof GUIDED_NARROW_PROTOCOL | typeof GUIDED_PASSAGE_PROTOCOL | typeof GUIDED_WHEEL_PROTOCOL | typeof GUIDED_BANDS_PROTOCOL;
export const DRAFT_KEY = "guided-tuning-three-bands-v1";
export const LEGACY_DRAFT_KEY = "guided-tuning-draft-v1";
export const BLIND_ROUNDS = 5;

/**
 * Two shelves and two bells. Across the control is where the change sits, and up is more of it. "turn" is the direction the band has on the
 * whole color wheel, so it keeps that color on its own step. "words" go clockwise from the top. "limit" is the most it goes up or down, the same as in Advanced Tuning. Mids came last, so earlier runs keep their order.
 */
export const REGIONS = [
  { key: "bass", name: "Bass", limit: GAIN_LIMITS.bass, type: "LSC", low: 40, high: 250, hz: 105, q: Math.SQRT1_2, turn: 240, ask: "How much bass feels right?", listen: "Listen to the kick drum and the bass line.", words: ["More bass", "Punchier", "Less bass", "Deeper"] },
  { key: "presence", name: "Ear gain", limit: GAIN_LIMITS.ear, type: "PK", low: 600, high: 4000, hz: 2200, q: .9, turn: 0, ask: "How close should voices be?", listen: "Listen to where the singer stands.", words: ["Closer", "Clearer", "Further back", "Fuller"] },
  { key: "treble", name: "Treble", limit: GAIN_LIMITS.treble, type: "HSC", low: 4000, high: 12000, hz: 7000, q: Math.SQRT1_2, turn: 120, ask: "How much treble feels right?", listen: "Listen to cymbals and the edges of words.", words: ["More treble", "Airier", "Less treble", "Crisper"] },
  { key: "mids", name: "Mids", limit: GAIN_LIMITS.body, type: "PK", low: 200, high: 500, hz: 320, q: .9, turn: 300, ask: "How full should it sound?", listen: "Listen to guitars, piano and low voices.", words: ["Fuller", "Denser", "Leaner", "Warmer"] },
] as const;
/** The order the bands are tuned in. */
const BAND_ORDER = [0, 2, 1, 3];
export type Step = { kind: "overall" } | { kind: "band"; band: number; pass: 1 | 2 } | { kind: "choose" };
/** The whole sound, each band, each band again with its directions hidden, and a choice between the two tries when they differ. */
export const PLAN: readonly Step[] = [{ kind: "overall" }, ...([1, 2] as const).flatMap(pass => BAND_ORDER.map((band): Step => ({ kind: "band", band, pass }))), { kind: "choose" }];
/** The first step with hidden directions, and the choice at the end. */
export const HIDDEN_FROM = 1 + BAND_ORDER.length, CHOOSE_AT = PLAN.length - 1;
export type Region = typeof REGIONS[number];
export type Band = { hz: number; gain: number };
export type Bands = [Band, Band, Band, Band];
export const freshBands = (): Bands => REGIONS.map(({ hz }) => ({ hz, gain: 0 })) as Bands;
export const bound = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
/** A band as it is played, kept and exported: whole hertz and tenths of a decibel. */
export const quantizeBand = (region: Region, hz: number, gain: number): Band => ({
  hz: bound(Math.round(hz), region.low, region.high),
  gain: bound(Math.round(gain * 10) / 10, -region.limit, region.limit) || 0,
});
export const guidedFilters = (bands: Bands) => bands.flatMap((band, i): PresetFilter[] => band.gain === 0 ? [] : [{ ...band, type: REGIONS[i].type, q: REGIONS[i].q }]);
export const exactFilters = (baseline: Baseline, bands: Bands, chosen: "tuned" | "start" = "tuned"): PresetFilter[] => [...baseline.filters, ...(chosen === "tuned" ? guidedFilters(bands) : [])];
/** A flat PK is the portable representation of an identity chain for players that require at least one filter. */
export function portableFilters(baseline: Baseline, bands: Bands, chosen: "tuned" | "start") {
  const filters = exactFilters(baseline, bands, chosen);
  return filters.length ? filters : [{ type: "PK" as const, hz: 1000, gain: 0, q: 1 }];
}
export const frequencyGrid = (count = 241) => Array.from({ length: count }, (_, i) => 20 * 1000 ** (i / (count - 1)));
export const responseAt = (hz: number, filters: readonly PresetFilter[], rate: number) => filters.reduce((total, f) => total + presetFilterResponse(hz, f, rate), 0);
export function curveAt(points: readonly Point[], hz: number): number {
  if (!points.length) return 0;
  if (hz <= points[0][0]) return points[0][1];
  if (hz >= points[points.length - 1][0]) return points[points.length - 1][1];
  let low = 0, high = points.length - 1;
  while (high - low > 1) { const mid = (low + high) >>> 1; if (points[mid][0] < hz) low = mid; else high = mid; }
  const [a, left] = points[low], [b, right] = points[high];
  return left + (right - left) * Math.log(hz / a) / Math.log(b / a);
}
/**
 * The curves a finished run can hand over, all at the same frequencies, so they can be laid over each other or subtracted.
 * "picked" holds the points still in memory for a run that stored none, when they are the ones it was tuned on.
 */
export function resultCurves(baseline: Baseline, bands: Bands, picked: { raw?: Point[]; target?: Point[] } = {}) {
  const grid = frequencyGrid(), rate = baseline.sampleRate, tuning = guidedFilters(bands);
  const leveled = (points?: Point[]) => {
    if (!points?.length) return undefined;
    const sorted = [...points].sort((a, b) => a[0] - b[0]), level = curveAt(sorted, 1000);
    return grid.map((hz): Point => [hz, curveAt(sorted, hz) - level]);
  };
  // Stored curves are leveled already. The stored prediction is the headphones with the starting EQ, so taking that EQ away leaves the headphones.
  const raw = baseline.predicted ? grid.map((hz): Point => [hz, curveAt(baseline.predicted!, hz) - responseAt(hz, baseline.filters, rate)]) : leveled(picked.raw);
  const target = baseline.target ? grid.map((hz): Point => [hz, curveAt(baseline.target!, hz)]) : leveled(picked.target);
  return { raw, target, preference: target?.map(([hz, db]): Point => [hz, db + responseAt(hz, tuning, rate)]) };
}
/** Two columns, frequency and level. Curve importers skip the notes, which start with an asterisk. */
export const curveText = (points: readonly Point[], notes: readonly string[]) =>
  [...notes.map(note => "* " + note.replace(/\s+/g, " ")), ...points.map(([hz, db]) => hz.toFixed(3) + "\t" + db.toFixed(6))].join("\n") + "\n";
/** The two tries of every band, the second with its directions hidden and shuffled. One of them is kept as it is, never an average. */
export const TRIES_METHOD = "hidden-directions-1";
export type Tries = {
  method: typeof TRIES_METHOD; first: Bands; again: Bands; kept: "first" | "again";
  /** Whether the tries were close enough to keep the second, or the listener chose between them without knowing which was which. */
  how: "close" | "blind";
};
/** Tries this close, in dB, count as the same answer. */
export const CLOSE_DB = 1;
/** The most two settings of one band differ anywhere, in dB. */
export function bandGap(index: number, a: Band, b: Band) {
  const { type, q } = REGIONS[index];
  return Math.max(...frequencyGrid(61).map(hz => Math.abs(presetFilterResponse(hz, { ...a, type, q }, 48000) - presetFilterResponse(hz, { ...b, type, q }, 48000))));
}
export const triesAreClose = (first: Bands, again: Bands) => first.every((band, i) => bandGap(i, band, again[i]) <= CLOSE_DB);
export const sameBands = (a: readonly Band[], b: readonly Band[]) => a.length === b.length && a.every((band, i) => band.hz === b[i].hz && band.gain === b[i].gain);

/** The most all four bands can boost together. Each is highest where the others leave room for it, so their limits never
 * add up in one place: with every band at its limit, no choice of frequencies passes 16.9 dB. */
export const GUIDED_HEADROOM_DB = 17;
/** The highest level a song's peaks reach while tuning: the clipping margin of every saved EQ. */
export const GUIDED_CEILING_DB = PLAY_CEILING_DB;
/** How far below that ceiling the starting sound plays, so a boosted setting can match its loudness. 8 dB is enough for
 * nearly every tuning (98 to 100% of simulated settings on the library's songs, 92% when all four bands are set at random).
 * A setting that needs more plays a little quieter instead of clipping. */
export const GUIDED_ROOM_DB = 8;
/** The preamp of a finished EQ: only as low as its own highest boost needs, with the same clipping margin as every saved EQ. */
export const finishedPreamp = (filters: PresetFilter[]) => libraryEqPreamp(filters, 0);

export type Baseline = {
  mode: "stock" | "target"; name: string; headphone?: string; measurementId?: string; targetId?: string;
  /** Who measured the headphones, for a measurement taken from the catalog. */
  credit?: string;
  filters: PresetFilter[]; preamp: number; sampleRate: number;
  fit?: FitterSettings & { engine: "legacy" | "peqdb" | "joint"; engineVersion: string; fallback: boolean };
  /** Only stored for targets whose points can be kept here. */
  target?: Point[]; predicted?: Point[]; localOnly?: boolean;
};
export type Sound = { kind: "noise"; seed: number } | { kind: "file" | "track"; name: string; digest: string; trackKey?: string };
export type BlindRound = { tunedSide: "A" | "B"; preferred: "tuned" | "start" | "none" };
export type BlindOutcome = { state: "chosen"; rounds: BlindRound[]; differenceLu: number }
  | { state: "skipped"; rounds: BlindRound[] } | { state: "unavailable"; reason: string };
export function blindTally(rounds: readonly BlindRound[]) {
  const count = (choice: BlindRound["preferred"]) => rounds.filter(row => row.preferred === choice).length;
  return { tuned: count("tuned"), start: count("start"), none: count("none") };
}
/** One confirmed answer: the step in PLAN, and the whole tuning right after it. */
export type Answer = { step: number; bands: Bands };
/** Enough for every step and many repeats, small enough to keep in the browser and send. */
export const WALK_MAX = 60;
export const walkOn = (walk: readonly Answer[] = [], step: number, bands: Bands): Answer[] => [...walk, { step, bands }].slice(-WALK_MAX);
export type GuidedDraft = {
  protocol: GuidedProtocol; baseline: Baseline; sound: Sound; bands: Bands; stage: "tune" | "review" | "compare" | "result";
  /** Where the run is in PLAN while tuning. */
  step: number;
  /** The first try of every band, kept while the second is made. */
  first?: Bands;
  /** Every answer in the order it was given. A step done again is added, not replaced. */
  walk?: Answer[];
  /** Both finished tries. Earlier runs have none. */
  tries?: Tries;
  /** Set when the song changed after tuning began, so the tries were not all heard on one passage. */
  songChanged?: true;
  /** From the measurement, when there is one. */
  headphoneType?: HeadphoneType;
  blind?: BlindOutcome; chosen?: "tuned" | "start"; savedId?: string;
  /** Random ID for this result. Its research record uses it, so keeping the other sound replaces that record. A new result gets a new ID. */
  runId?: string;
  /** Set once this result is recorded for research: when, and a signature of what was sent. */
  shared?: { at: number; signature: string };
};
export const bandLabel = (band: Band) => [String(band.hz) + " Hz", (band.gain > 0 ? "+" : "") + band.gain.toFixed(1) + " dB"].join(" · ");
export const validBand = (b: Band, i: number) => !!b && Number.isInteger(b.hz) && Number.isFinite(b.gain) && b.hz === quantizeBand(REGIONS[i], b.hz, b.gain).hz && b.gain === quantizeBand(REGIONS[i], b.hz, b.gain).gain;
const validBandSet = (bands: readonly Band[], count: number = REGIONS.length) => Array.isArray(bands) && bands.length === count && bands.every(validBand);
const validCurve = (points: Point[]) => Array.isArray(points) && points.length >= 2 && points.length <= 500 && points.every((p,i) =>
  Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && p[0] >= 20 && p[0] <= 20000 && (!i || p[0] > points[i-1][0]));
const validText = (s: unknown, max = 200) => typeof s === "string" && s.length > 0 && s.length <= max;
function validBaseline(b: Baseline) {
  if (!b || !validText(b.name) || !Number.isInteger(b.sampleRate) || b.sampleRate < 32000 || b.sampleRate > 384000 ||
    !Number.isFinite(b.preamp) || b.preamp > 0 || b.preamp - GUIDED_HEADROOM_DB < -60 || !Array.isArray(b.filters) || b.filters.length > 30) return false;
  if (b.fit && (!validFitter(b.fit) || !["legacy","peqdb","joint"].includes(b.fit.engine) || !validText(b.fit.engineVersion) || typeof b.fit.fallback !== "boolean")) return false;
  if (b.mode === "stock") return b.filters.length === 0 && b.preamp === 0 && !b.targetId && !b.measurementId && !b.target && !b.predicted && !b.fit;
  return b.mode === "target" && validText(b.headphone) && (b.credit === undefined || validText(b.credit)) && validText(b.measurementId) && validText(b.targetId) && b.filters.length > 0 &&
    b.filters.every(f => f && ["PK","LSC","HSC"].includes(f.type) && Number.isFinite(f.hz) && f.hz >= 20 && f.hz <= 20000 && f.hz < b.sampleRate / 2 &&
      Number.isFinite(f.gain) && Math.abs(f.gain) <= 24 && Number.isFinite(f.q) && f.q >= .01 && f.q <= 20) &&
    (b.localOnly ? !b.target && !b.predicted : !!b.target && !!b.predicted && validCurve(b.target) && validCurve(b.predicted));
}
const validTries = (t: Tries, bands: Bands) => t.method === TRIES_METHOD && validBandSet(t.first) && validBandSet(t.again) && (t.kept === "first" || t.kept === "again") &&
  (t.how === "blind" || t.how === "close" && t.kept === "again" && triesAreClose(t.first, t.again)) && sameBands(t[t.kept], bands);
export const validWalk = (walk: readonly Answer[]) => Array.isArray(walk) && walk.length <= WALK_MAX && walk.every(answer => !!answer && Number.isInteger(answer.step) && answer.step >= 0 && answer.step < PLAN.length && validBandSet(answer.bands));
function validBlind(b: BlindOutcome) {
  if (!b || typeof b !== "object") return false;
  if (b.state === "unavailable") return validText(b.reason, 500);
  return (b.state === "skipped" || b.state === "chosen") && Array.isArray(b.rounds) && b.rounds.length <= BLIND_ROUNDS &&
    b.rounds.every(r => r && ["A","B"].includes(r.tunedSide) && ["tuned","start","none"].includes(r.preferred)) &&
    (b.state !== "chosen" || (b.rounds.length === BLIND_ROUNDS && Number.isFinite(b.differenceLu) && b.differenceLu >= 0 && b.differenceLu <= .05));
}
/** A run saved by an earlier method: three bands on one screen. Its settings are kept, the mids start flat, and an unfinished run begins the steps from there. */
function upgradeDraft(d: GuidedDraft): GuidedDraft | null {
  const { bands, stage } = d as unknown as { bands: Band[]; stage: GuidedDraft["stage"] | "repeat" };
  // Upgraded and saved before.
  if (Array.isArray(bands) && bands.length === REGIONS.length) return d.step === 0 && !d.first && !d.tries ? d : null;
  if (!validBandSet(bands, 3)) return null;
  const { protocol, baseline, sound, headphoneType, blind, chosen, savedId, runId, shared } = d;
  return { protocol, baseline, sound, bands: [...bands, freshBands()[3]] as Bands, stage: stage === "repeat" ? "review" : stage, step: 0,
    ...Object.fromEntries(Object.entries({ headphoneType, blind, chosen, savedId, runId, shared }).filter(([, value]) => value !== undefined)) };
}
export function parseDraft(text: string | null): GuidedDraft | null {
  if (!text || text.length > 100000) return null;
  try {
    let d: GuidedDraft | null = JSON.parse(text);
    if (d?.protocol === GUIDED_WHEEL_PROTOCOL || d?.protocol === GUIDED_BANDS_PROTOCOL) d = upgradeDraft(d);
    else if (!isStepsRun(d?.protocol)) return null;
    const s = d?.sound;
    if (!d || !validBaseline(d.baseline) || !s || !(s.kind === "noise" ? Number.isInteger(s.seed) && s.seed > 0 && s.seed <= 0xffffffff :
      (s.kind === "file" || s.kind === "track") && validText(s.name, 255) && /^[a-f0-9]{64}$/.test(s.digest) && (s.kind !== "track" || validText(s.trackKey, 500)))) return null;
    if (!validBandSet(d.bands) || !Number.isInteger(d.step) || d.step < 0 || d.step >= PLAN.length || !["tune","review","compare","result"].includes(d.stage) ||
      (d.first !== undefined && !validBandSet(d.first)) || (d.stage === "tune" && d.step >= HIDDEN_FROM && !d.first) || (d.tries !== undefined && !validTries(d.tries, d.bands)) ||
      (d.songChanged !== undefined && d.songChanged !== true) || (d.walk !== undefined && !validWalk(d.walk)) ||
      (d.headphoneType !== undefined && d.headphoneType !== "ie" && d.headphoneType !== "oe") || (d.blind && !validBlind(d.blind)) ||
      (d.chosen !== undefined && d.chosen !== "start" && d.chosen !== "tuned") || (d.savedId && !validText(d.savedId)) ||
      (d.runId !== undefined && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(d.runId)) ||
      (d.shared !== undefined && (!d.runId || !d.shared || !Number.isSafeInteger(d.shared.at) || !validText(d.shared.signature, 40000)))) return null;
    return d;
  } catch { return null; }
}
export function legacyGains(text: string | null): Record<string, number> | null {
  if (!text || text.length > 20000) return null;
  try {
    const d = JSON.parse(text);
    if (d.protocol !== "guided-tune-pilot-2" || !d.gains) return null;
    const keys = ["sub","bass","mids","ear","treble"];
    return keys.every(k => Number.isFinite(d.gains[k]) && Math.abs(d.gains[k]) <= 9) ? Object.fromEntries(keys.map(k => [k, d.gains[k]])) : null;
  } catch { return null; }
}
export function exactEqText(filters: readonly PresetFilter[], preamp: number, name: string, protocol: GuidedProtocol = GUIDED_PROTOCOL) {
  const header = ["# " + name.replace(/[\r\n]/g, " "), "# " + protocol, "Preamp: " + preamp.toFixed(1) + " dB"];
  return header.concat(filters.map((f, i) => [
    "Filter " + (i + 1) + ": ON", f.type, "Fc", f.hz, "Hz Gain", f.gain, "dB Q", f.q,
  ].join(" "))).join("\n") + "\n";
}
