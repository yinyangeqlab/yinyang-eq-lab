/**
 * The research record for one finished Guided tuning run. It is saved for listeners whose data agreement covers it
 * (guided-research-notice.ts); tuning, saving and downloading work the same without one. The record is built here and
 * checked again on the server, so both sides agree on exactly what can be sent.
 *
 * Never included: audio, audio fingerprints, file names, song tags, headphone measurements, private target curves, or the
 * full EQ of a run that started from a private target, because its filters follow that target.
 */
import type { PresetFilter } from "./peq-preset";
import { earSetupCode, isEarSetupCode, readEarSetup } from "./ear-setup";
import { BLIND_ROUNDS, REGIONS, TRIES_METHOD, finishedPreamp, frequencyGrid, guidedFilters, isStepsRun, portableFilters, responseAt, sameBands, triesAreClose, validBand, validWalk, type Answer, type Band, type Bands, type BlindRound, type GuidedDraft, type Tries } from "./guided-tuning";
import type { HeadphoneType } from "./target-type";

export const GUIDED_RESEARCH_PROTOCOL = "guided-research-2";
/** Records from before the step-by-step method. They stay readable; new shares use the current version. */
export const GUIDED_RESEARCH_PROTOCOL_1 = "guided-research-1";
/** Points in the shared adjustment curve, from 20 Hz to 20 kHz. */
export const GUIDED_RESEARCH_CURVE_POINTS = 61;

type CommonRecord = {
  tuningProtocol: string;
  /** Public targets are named; targets kept only in this browser are recorded as private, without a name or curve. */
  start: { mode: "stock" } | { mode: "target"; targetId: string; targetName: string } | { mode: "private-target" };
  passage: { kind: "noise" } | { kind: "track"; trackKey: string } | { kind: "own-audio" };
  chosen: "tuned" | "start";
  /** The guided bands' own response in dB, on a fixed log grid. */
  curve: [number, number][];
  blind: { state: "chosen" | "skipped"; rounds: BlindRound[]; differenceLu?: number } | { state: "unavailable" } | { state: "none" };
};
/** Three bands on one screen, with an optional second pass. */
export type GuidedResearchRecord1 = CommonRecord & {
  protocol: typeof GUIDED_RESEARCH_PROTOCOL_1; pass: 1 | 2;
  steps: { band: string; answer: "unjudged" | "kept" | "skipped"; hz: number; gain: number; firstPass?: Band }[];
};
/** Four bands, each tried twice. The second try hides and shuffles its directions. */
export type GuidedResearchRecord2 = CommonRecord & {
  protocol: typeof GUIDED_RESEARCH_PROTOCOL; headphoneType: HeadphoneType | "unstated"; songChanged: boolean;
  /** Swapped sides or inverted polarity, on records made since that could be set. */
  earSetup?: string;
  steps: { band: string; hz: number; gain: number }[];
  /** Runs saved by an earlier method have no tries. */
  tries: { state: "none" } | ({ state: "done" } & Tries);
  /** Every setting the listener confirmed, in order: the step, and all four bands right after it. */
  walk: Answer[];
  /** A catalog measurement is named. For the listener's own measurement, only that it was theirs. */
  headphones: { kind: "none" } | { kind: "own" } | { kind: "catalog"; name: string };
  /** The EQ on the result screen, as it is downloaded. Null when the run started from a private target. */
  eq: { filters: PresetFilter[]; preamp: number } | null;
};
export type GuidedResearchRecord = GuidedResearchRecord1 | GuidedResearchRecord2;

const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;
const plain = (bands: Bands) => bands.map(({ hz, gain }) => ({ hz, gain })) as Bands;

export function guidedResearchRecord(draft: GuidedDraft): GuidedResearchRecord2 {
  const { baseline, sound, bands, tries, blind } = draft;
  const start: CommonRecord["start"] = baseline.mode === "stock" ? { mode: "stock" }
    : baseline.localOnly || !baseline.targetId ? { mode: "private-target" }
      : { mode: "target", targetId: baseline.targetId, targetName: baseline.name.slice(0, 120) };
  const passage: CommonRecord["passage"] = sound.kind === "noise" ? { kind: "noise" }
    : sound.kind === "track" && sound.trackKey ? { kind: "track", trackKey: sound.trackKey } : { kind: "own-audio" };
  const filters = guidedFilters(bands), finished = portableFilters(baseline, bands, draft.chosen ?? "tuned");
  return {
    protocol: GUIDED_RESEARCH_PROTOCOL, tuningProtocol: draft.protocol, start, passage, songChanged: !!draft.songChanged, earSetup: earSetupCode(readEarSetup()), headphoneType: draft.headphoneType ?? "unstated",
    steps: REGIONS.map((region, i) => ({ band: region.key, hz: bands[i].hz, gain: bands[i].gain })),
    tries: tries ? { state: "done", method: tries.method, first: plain(tries.first), again: plain(tries.again), kept: tries.kept, how: tries.how } : { state: "none" },
    walk: (draft.walk ?? []).map(({ step, bands: after }) => ({ step, bands: plain(after) })),
    headphones: baseline.mode === "stock" ? { kind: "none" } : baseline.credit && baseline.headphone ? { kind: "catalog", name: baseline.headphone.slice(0, 200) } : { kind: "own" },
    eq: start.mode === "private-target" ? null : { filters: finished.map(({ type, hz, gain, q }) => ({ type, hz, gain, q })), preamp: finishedPreamp(finished) },
    chosen: draft.chosen ?? "tuned",
    curve: frequencyGrid(GUIDED_RESEARCH_CURVE_POINTS).map(hz => [round(hz, 1), round(responseAt(hz, filters, baseline.sampleRate), 2)]),
    blind: !blind ? { state: "none" } : blind.state === "unavailable" ? { state: "unavailable" }
      : { state: blind.state, rounds: blind.rounds.map(({ tunedSide, preferred }) => ({ tunedSide, preferred })),
        ...(blind.state === "chosen" ? { differenceLu: round(blind.differenceLu, 4) } : {}) },
  };
}

/** A short label for My Data: the starting sound only, never a file or song name. */
export function guidedResearchLabel(record: GuidedResearchRecord) {
  return record.start.mode === "stock" ? "Headphones as they are" : record.start.mode === "private-target" ? "Private target" : record.start.targetName;
}

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const onlyKeys = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).every(key => keys.includes(key));
const text = (value: unknown, max: number) => typeof value === "string" && value.trim().length > 0 && value.length <= max;
const finite = (value: unknown, low: number, high: number): value is number => typeof value === "number" && Number.isFinite(value) && value >= low && value <= high;
const isBand = (value: unknown, i: number): value is Band => isObject(value) && onlyKeys(value, ["hz", "gain"]) && validBand(value as Band, i);
const isBands = (value: unknown): value is Bands => Array.isArray(value) && value.length === REGIONS.length && value.every(isBand);
/** Version 1 had the first three bands, each with an answer, and the first pass when there were two. */
const validSteps1 = (steps: unknown, pass: unknown) => Array.isArray(steps) && steps.length === 3 && steps.every((step, i) => isObject(step) &&
  onlyKeys(step, ["band", "answer", "hz", "gain", "firstPass"]) && step.band === REGIONS[i].key && ["unjudged", "kept", "skipped"].includes(String(step.answer)) &&
  isBand({ hz: step.hz, gain: step.gain }, i) && (step.firstPass === undefined ? pass === 1 : pass === 2 && isBand(step.firstPass, i)));
function validSteps2(steps: unknown, tries: unknown, tuningProtocol: unknown) {
  if (!Array.isArray(steps) || steps.length !== REGIONS.length || !steps.every((step, i) => isObject(step) && onlyKeys(step, ["band", "hz", "gain"]) &&
    step.band === REGIONS[i].key && isBand({ hz: step.hz, gain: step.gain }, i)) || !isObject(tries)) return false;
  // Every finished run of the current method has both tries. Earlier methods have none.
  if (tries.state === "none") return onlyKeys(tries, ["state"]) && !isStepsRun(tuningProtocol);
  const { first, again, kept, how } = tries;
  return tries.state === "done" && isStepsRun(tuningProtocol) && onlyKeys(tries, ["state", "method", "first", "again", "kept", "how"]) && tries.method === TRIES_METHOD && isBands(first) && isBands(again) &&
    (how === "blind" && (kept === "first" || kept === "again") || how === "close" && kept === "again" && triesAreClose(first, again)) && sameBands(kept === "first" ? first : again, steps as Band[]);
}

/** The full EQ belongs to every start except a private target, whose record must not carry one. */
const validEq = (eq: unknown, start: unknown) => isObject(start) && start.mode === "private-target" ? eq === null : isObject(eq) && onlyKeys(eq, ["filters", "preamp"]) && finite(eq.preamp, -60, 0) &&
  Array.isArray(eq.filters) && eq.filters.length > 0 && eq.filters.length <= 30 + REGIONS.length && eq.filters.every(filter => isObject(filter) && onlyKeys(filter, ["type", "hz", "gain", "q"]) &&
    ["PK", "LSC", "HSC"].includes(String(filter.type)) && finite(filter.hz, 20, 20000) && finite(filter.gain, -24, 24) && finite(filter.q, .01, 20));
const validHeadphones = (value: unknown, start: unknown) => isObject(value) && isObject(start) && (start.mode === "stock" ? value.kind === "none" : value.kind === "own" || value.kind === "catalog") &&
  (value.kind === "catalog" ? onlyKeys(value, ["kind", "name"]) && text(value.name, 200) : onlyKeys(value, ["kind"]));
const validAnswers = (walk: unknown) => Array.isArray(walk) && walk.every(answer => isObject(answer) && onlyKeys(answer, ["step", "bands"]) && isBands(answer.bands)) && validWalk(walk as Answer[]);

/** Returns the record exactly as stored, or null. Unknown fields anywhere make the whole record invalid. */
export function parseGuidedResearchRecord(value: unknown): GuidedResearchRecord | null {
  if (!isObject(value)) return null;
  const earlier = value.protocol === GUIDED_RESEARCH_PROTOCOL_1;
  if (!onlyKeys(value, ["protocol", "tuningProtocol", "start", "passage", "steps", "chosen", "curve", "blind", ...(earlier ? ["pass"] : ["headphoneType", "songChanged", ...(value.earSetup === undefined ? [] : ["earSetup"]), "tries", "walk", "headphones", "eq"])])) return null;
  const { start, passage, steps, curve, blind } = value;
  if (!text(value.tuningProtocol, 60) || (value.chosen !== "tuned" && value.chosen !== "start")) return null;
  if (earlier ? !validSteps1(steps, value.pass)
    : value.protocol !== GUIDED_RESEARCH_PROTOCOL || !["ie", "oe", "unstated"].includes(String(value.headphoneType)) || typeof value.songChanged !== "boolean" || value.earSetup !== undefined && !isEarSetupCode(value.earSetup) || !validSteps2(steps, value.tries, value.tuningProtocol) ||
      !validAnswers(value.walk) || !validHeadphones(value.headphones, start) || !validEq(value.eq, start)) return null;
  if (!isObject(start) || !(start.mode === "stock" && onlyKeys(start, ["mode"]) || start.mode === "private-target" && onlyKeys(start, ["mode"]) ||
    start.mode === "target" && onlyKeys(start, ["mode", "targetId", "targetName"]) && text(start.targetId, 120) && text(start.targetName, 120) && !String(start.targetId).startsWith("tuning-file-"))) return null;
  if (!isObject(passage) || !(passage.kind === "noise" && onlyKeys(passage, ["kind"]) || passage.kind === "own-audio" && onlyKeys(passage, ["kind"]) ||
    passage.kind === "track" && onlyKeys(passage, ["kind", "trackKey"]) && text(passage.trackKey, 500))) return null;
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
