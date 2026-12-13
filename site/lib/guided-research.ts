/**
 * The optional research record for one Guided tuning session. The listener shares it with one button at the end;
 * tuning, saving and downloading work the same either way. The record is built here and checked again on the server,
 * so both sides agree on exactly what can be sent.
 *
 * Never included: audio, audio fingerprints, file names, song tags, headphone measurements or private target curves.
 */
import { BLIND_ROUNDS, REGIONS, frequencyGrid, guidedFilters, quantizeBand, responseAt, type Answer, type BlindRound, type GuidedDraft } from "./guided-tuning";

export const GUIDED_RESEARCH_PROTOCOL = "guided-research-1";
export const GUIDED_RESEARCH_NOTICE_VERSION = "guided-research-2026-12-11-v1";
export const GUIDED_RESEARCH_NOTICE = "Optional, for this session only: share it with private project research. It includes your starting target (or that you started from your headphones as they are), which kind of passage you tuned with, each band's choices and skips, your final band gains and the curve they make, and your blind-round choices. Your audio, file names, song tags and headphone measurement are not sent. Sharing needs your listening-data agreement, and the record is linked to your sign-in so you can delete it in My data. Tuning, saving and downloading work the same whether or not you share.";
/** Points in the shared adjustment curve, from 20 Hz to 20 kHz. */
export const GUIDED_RESEARCH_CURVE_POINTS = 61;

export type GuidedResearchRecord = {
  protocol: typeof GUIDED_RESEARCH_PROTOCOL;
  tuningProtocol: string;
  /** Public targets are named; targets kept only in this browser are recorded as private, without a name or curve. */
  start: { mode: "stock" } | { mode: "target"; targetId: string; targetName: string } | { mode: "private-target" };
  passage: { kind: "noise" } | { kind: "track"; trackKey: string } | { kind: "own-audio" };
  pass: 1 | 2;
  steps: { band: string; answer: Answer; hz: number; gain: number; firstPass?: { hz: number; gain: number } }[];
  chosen: "tuned" | "start";
  /** The guided bands' own response in dB, on a fixed log grid. */
  curve: [number, number][];
  blind: { state: "chosen" | "skipped"; rounds: BlindRound[]; differenceLu?: number } | { state: "unavailable" } | { state: "none" };
};

const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;

export function guidedResearchRecord(draft: GuidedDraft): GuidedResearchRecord {
  const { baseline, sound, bands, first, blind } = draft;
  const start: GuidedResearchRecord["start"] = baseline.mode === "stock" ? { mode: "stock" }
    : baseline.localOnly || !baseline.targetId ? { mode: "private-target" }
      : { mode: "target", targetId: baseline.targetId, targetName: baseline.name.slice(0, 120) };
  const passage: GuidedResearchRecord["passage"] = sound.kind === "noise" ? { kind: "noise" }
    : sound.kind === "track" && sound.trackKey ? { kind: "track", trackKey: sound.trackKey } : { kind: "own-audio" };
  const filters = guidedFilters(bands);
  return {
    protocol: GUIDED_RESEARCH_PROTOCOL, tuningProtocol: draft.protocol, start, passage, pass: draft.pass,
    steps: REGIONS.map((region, i) => ({ band: region.key, answer: draft.answers[i], hz: bands[i].hz, gain: bands[i].gain,
      ...(first ? { firstPass: { hz: first[i].hz, gain: first[i].gain } } : {}) })),
    chosen: draft.chosen ?? "tuned",
    curve: frequencyGrid(GUIDED_RESEARCH_CURVE_POINTS).map(hz => [round(hz, 1), round(responseAt(hz, filters, baseline.sampleRate), 2)]),
    blind: !blind ? { state: "none" } : blind.state === "unavailable" ? { state: "unavailable" }
      : { state: blind.state, rounds: blind.rounds.map(({ tunedSide, preferred }) => ({ tunedSide, preferred })),
        ...(blind.state === "chosen" ? { differenceLu: round(blind.differenceLu, 4) } : {}) },
  };
}

/** A short label for My data: the starting sound only, never a file or song name. */
export function guidedResearchLabel(record: GuidedResearchRecord) {
  return record.start.mode === "stock" ? "Headphones as they are" : record.start.mode === "private-target" ? "Private target" : record.start.targetName;
}

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const onlyKeys = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).every(key => keys.includes(key));
const text = (value: unknown, max: number) => typeof value === "string" && value.trim().length > 0 && value.length <= max;
const finite = (value: unknown, low: number, high: number): value is number => typeof value === "number" && Number.isFinite(value) && value >= low && value <= high;
function validBand(value: unknown, i: number) {
  if (!isObject(value) || !onlyKeys(value, ["hz", "gain"]) || !finite(value.hz, 20, 20000) || !finite(value.gain, -24, 24)) return false;
  const q = quantizeBand(REGIONS[i], value.hz, value.gain);
  return q.hz === value.hz && q.gain === value.gain;
}

/** Returns the record exactly as stored, or null. Unknown fields anywhere make the whole record invalid. */
export function parseGuidedResearchRecord(value: unknown): GuidedResearchRecord | null {
  if (!isObject(value) || !onlyKeys(value, ["protocol", "tuningProtocol", "start", "passage", "pass", "steps", "chosen", "curve", "blind"])) return null;
  const { start, passage, steps, curve, blind } = value;
  if (value.protocol !== GUIDED_RESEARCH_PROTOCOL || !text(value.tuningProtocol, 60) || (value.pass !== 1 && value.pass !== 2) ||
    (value.chosen !== "tuned" && value.chosen !== "start")) return null;
  if (!isObject(start) || !(start.mode === "stock" && onlyKeys(start, ["mode"]) || start.mode === "private-target" && onlyKeys(start, ["mode"]) ||
    start.mode === "target" && onlyKeys(start, ["mode", "targetId", "targetName"]) && text(start.targetId, 120) && text(start.targetName, 120) && !String(start.targetId).startsWith("tuning-file-"))) return null;
  if (!isObject(passage) || !(passage.kind === "noise" && onlyKeys(passage, ["kind"]) || passage.kind === "own-audio" && onlyKeys(passage, ["kind"]) ||
    passage.kind === "track" && onlyKeys(passage, ["kind", "trackKey"]) && text(passage.trackKey, 500))) return null;
  if (!Array.isArray(steps) || steps.length !== REGIONS.length || !steps.every((step, i) => isObject(step) &&
    onlyKeys(step, ["band", "answer", "hz", "gain", "firstPass"]) && step.band === REGIONS[i].key && ["unjudged", "kept", "skipped"].includes(String(step.answer)) &&
    validBand({ hz: step.hz, gain: step.gain }, i) && (step.firstPass === undefined ? value.pass === 1 : value.pass === 2 && validBand(step.firstPass, i)))) return null;
  if (!Array.isArray(curve) || curve.length !== GUIDED_RESEARCH_CURVE_POINTS || !curve.every((point, i) => Array.isArray(point) && point.length === 2 &&
    finite(point[0], 19, 20001) && finite(point[1], -40, 40) && (!i || point[0] > (curve[i - 1] as number[])[0]))) return null;
  if (!isObject(blind)) return null;
  if (blind.state === "none" || blind.state === "unavailable") { if (!onlyKeys(blind, ["state"])) return null; }
  else if (blind.state === "chosen" || blind.state === "skipped") {
    if (!onlyKeys(blind, ["state", "rounds", "differenceLu"]) || !Array.isArray(blind.rounds) || blind.rounds.length > BLIND_ROUNDS ||
      !blind.rounds.every(row => isObject(row) && onlyKeys(row, ["tunedSide", "preferred"]) && (row.tunedSide === "A" || row.tunedSide === "B") &&
        ["tuned", "start", "none"].includes(String(row.preferred)))) return null;
    if (blind.state === "chosen" ? blind.rounds.length !== BLIND_ROUNDS || !finite(blind.differenceLu, 0, .05) : blind.differenceLu !== undefined) return null;
  } else return null;
  return value as unknown as GuidedResearchRecord;
}
