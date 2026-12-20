import type { Point } from "./curves";
import { validFitter, type FitterSettings } from "./fitter-settings";
import { presetFilterResponse, type PresetFilter } from "./peq-preset";

/** Runs tuned on the sound wheel screen. */
export const GUIDED_PROTOCOL = "guided-sound-wheel-1";
/** Runs tuned one band at a time, the method before the sound wheel screen. Saved runs keep this name until they are tuned again. */
export const GUIDED_BANDS_PROTOCOL = "guided-three-bands-1";
export type GuidedProtocol = typeof GUIDED_PROTOCOL | typeof GUIDED_BANDS_PROTOCOL;
export const DRAFT_KEY = "guided-tuning-three-bands-v1";
export const LEGACY_DRAFT_KEY = "guided-tuning-draft-v1";
export const BLIND_ROUNDS = 5;
export const GAIN_STEP = .5;
export const MAX_GAIN = 6;

export const REGIONS = [
  { key: "bass", name: "Bass", type: "LSC", low: 40, high: 250, hz: 105, q: Math.SQRT1_2, listen: "Listen for the weight of the kick drum or the lowest notes of a bass." },
  { key: "presence", name: "Presence", type: "PK", low: 600, high: 4000, hz: 2200, q: .9, listen: "Listen for how far forward voices and lead instruments sit." },
  { key: "treble", name: "Treble", type: "HSC", low: 4000, high: 12000, hz: 7000, q: Math.SQRT1_2, listen: "Listen to cymbals, string overtones and the edges of consonants." },
] as const;
export type Region = typeof REGIONS[number];
export type Band = { hz: number; gain: number };
export type Bands = [Band, Band, Band];
export type Answer = "unjudged" | "kept" | "skipped";
export type Answers = [Answer, Answer, Answer];
export const freshBands = (): Bands => REGIONS.map(({ hz }) => ({ hz, gain: 0 })) as Bands;
export const freshAnswers = (): Answers => ["unjudged", "unjudged", "unjudged"];
export const changeBand = (bands: Bands, index: number, band: Band): Bands => bands.map((old, i) => i === index ? { ...band } : old) as Bands;
export const bound = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
export const quantizeBand = (region: Region, hz: number, gain: number): Band => ({
  hz: bound(Math.round(hz), region.low, region.high),
  gain: bound(Math.round(gain / GAIN_STEP) * GAIN_STEP, -MAX_GAIN, MAX_GAIN) || 0,
});
export const positionHz = (region: Region, position: number) => Math.round(region.low * (region.high / region.low) ** bound(position, 0, 1));
export const hzPosition = (region: Region, hz: number) => Math.log(hz / region.low) / Math.log(region.high / region.low);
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
/** Each band is bounded by +6 dB. The two unity-slope shelves have disjoint corner ranges
 * and together can boost at most 6 dB (complementary shelves at the same corner sum to 6 dB).
 * The presence peak adds at most another 6. Keep one fixed trim for every audition. */
export const GUIDED_HEADROOM_DB = 12;

export type Baseline = {
  mode: "stock" | "target"; name: string; headphone?: string; measurementId?: string; targetId?: string;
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
export type GuidedDraft = {
  protocol: GuidedProtocol; baseline: Baseline; sound: Sound; bands: Bands; answers: Answers;
  index: number; pass: 1 | 2; stage: "tune" | "review" | "compare" | "result";
  /** First-pass settings stay available while refining. */
  first?: Bands; blind?: BlindOutcome; chosen?: "tuned" | "start"; savedId?: string;
  /** Random ID for this run. A research share uses it, so sharing again replaces the earlier record instead of adding one. */
  runId?: string;
  /** Set only after the listener shares this session for research: when, and a signature of what was sent. */
  shared?: { at: number; signature: string };
};
export const bandLabel = (band: Band) => [String(band.hz) + " Hz", (band.gain > 0 ? "+" : "") + band.gain.toFixed(1) + " dB"].join(" · ");
const validBandSet = (bands: Bands) => Array.isArray(bands) && bands.length === 3 && bands.every((b, i) => b && Number.isInteger(b.hz) && Number.isFinite(b.gain) &&
  b.hz === quantizeBand(REGIONS[i], b.hz, b.gain).hz && b.gain === quantizeBand(REGIONS[i], b.hz, b.gain).gain);
const validCurve = (points: Point[]) => Array.isArray(points) && points.length >= 2 && points.length <= 500 && points.every((p,i) =>
  Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && p[0] >= 20 && p[0] <= 20000 && (!i || p[0] > points[i-1][0]));
const validText = (s: unknown, max = 200) => typeof s === "string" && s.length > 0 && s.length <= max;
function validBaseline(b: Baseline) {
  if (!b || !validText(b.name) || !Number.isInteger(b.sampleRate) || b.sampleRate < 32000 || b.sampleRate > 384000 ||
    !Number.isFinite(b.preamp) || b.preamp > 0 || b.preamp - GUIDED_HEADROOM_DB < -60 || !Array.isArray(b.filters) || b.filters.length > 30) return false;
  if (b.fit && (!validFitter(b.fit) || !["legacy","peqdb","joint"].includes(b.fit.engine) || !validText(b.fit.engineVersion) || typeof b.fit.fallback !== "boolean")) return false;
  if (b.mode === "stock") return b.filters.length === 0 && b.preamp === 0 && !b.targetId && !b.measurementId && !b.target && !b.predicted && !b.fit;
  return b.mode === "target" && validText(b.headphone) && validText(b.measurementId) && validText(b.targetId) && b.filters.length > 0 &&
    b.filters.every(f => f && ["PK","LSC","HSC"].includes(f.type) && Number.isFinite(f.hz) && f.hz >= 20 && f.hz <= 20000 && f.hz < b.sampleRate / 2 &&
      Number.isFinite(f.gain) && Math.abs(f.gain) <= 24 && Number.isFinite(f.q) && f.q >= .01 && f.q <= 20) &&
    (b.localOnly ? !b.target && !b.predicted : !!b.target && !!b.predicted && validCurve(b.target) && validCurve(b.predicted));
}
function validBlind(b: BlindOutcome) {
  if (!b || typeof b !== "object") return false;
  if (b.state === "unavailable") return validText(b.reason, 500);
  return (b.state === "skipped" || b.state === "chosen") && Array.isArray(b.rounds) && b.rounds.length <= BLIND_ROUNDS &&
    b.rounds.every(r => r && ["A","B"].includes(r.tunedSide) && ["tuned","start","none"].includes(r.preferred)) &&
    (b.state !== "chosen" || (b.rounds.length === BLIND_ROUNDS && Number.isFinite(b.differenceLu) && b.differenceLu >= 0 && b.differenceLu <= .05));
}
export function parseDraft(text: string | null): GuidedDraft | null {
  if (!text || text.length > 100000) return null;
  try {
    const d: GuidedDraft = JSON.parse(text), s = d.sound;
    if ((d.protocol !== GUIDED_PROTOCOL && d.protocol !== GUIDED_BANDS_PROTOCOL) || !validBaseline(d.baseline) || !s || !(s.kind === "noise" ? Number.isInteger(s.seed) && s.seed > 0 && s.seed <= 0xffffffff :
      (s.kind === "file" || s.kind === "track") && validText(s.name, 255) && /^[a-f0-9]{64}$/.test(s.digest) && (s.kind !== "track" || validText(s.trackKey, 500)))) return null;
    if (!validBandSet(d.bands) || (d.first && !validBandSet(d.first)) || !Array.isArray(d.answers) || d.answers.length !== 3 ||
      !d.answers.every(a => ["unjudged","kept","skipped"].includes(a)) || !Number.isInteger(d.index) || d.index < 0 || d.index > 2 || (d.pass !== 1 && d.pass !== 2) ||
      (d.pass === 2 && !d.first) || !["tune","review","compare","result"].includes(d.stage) || (d.blind && !validBlind(d.blind)) ||
      (d.chosen !== undefined && d.chosen !== "start" && d.chosen !== "tuned") || (d.savedId && !validText(d.savedId)) ||
      (d.runId !== undefined && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(d.runId)) ||
      (d.shared !== undefined && (!d.runId || !d.shared || !Number.isSafeInteger(d.shared.at) || !validText(d.shared.signature, 20000)))) return null;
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
