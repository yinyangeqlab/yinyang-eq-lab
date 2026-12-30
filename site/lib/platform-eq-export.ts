import type { Point } from "./curves";
import type { EarSetup, Polarity } from "./ear-setup";
import type { ChannelMatch } from "./channel-balance";
import { filterResponse, interpolate } from "./eq-response";
import { channelMatchIirPreset, channelMatchIirRankings, safeChannelMatch } from "./channel-match-export";
import {
  CHANNEL_MATCH_MAX_RMS_TRADEOFF_DB, CHANNEL_MATCH_MIN_BOOST_SAVING_DB, CHANNEL_MATCH_MIN_IMPROVEMENT,
  rankAutomaticChannelMatches, type ChannelMatchPriority, type ChannelMatchRankings,
} from "./channel-match-ranking";
import { peqCoefficients, type PeqFilter } from "./autoeq";
import { eqLoudness, type EarLoudness } from "./eq-loudness";
import type { ChannelMatchPreset } from "./peq-preset";
import { fitSampleRate, isLouderFit, sampleRateNote, sampleRateSuffix } from "./fitter-settings";
import { exportEasyEffects, exportPeq, weightAt, type FinalizedVariant } from "./preference-finalize";

export const EXPORT_CONTENTS = {
  main: "Main EQ only",
  match: "Channel Match only",
  both: "Main EQ + Channel Match",
} as const;
export type ExportContents = keyof typeof EXPORT_CONTENTS;

export const EXPORT_DESTINATIONS = {
  txt: "EQ TXT",
  equalizerapo: "Equalizer APO (Windows)",
  peace: "Peace via Equalizer APO (Windows)",
  "easy-effects-json": "Easy Effects (Linux)",
  easyeffects: "Easy Effects APO TXT (Linux)",
  soundsource: "SoundSource (macOS)",
  apomac: "APOMac (macOS 15+)",
  qudelix: "Qudelix 5K and 5K Plus (YYEQ 5K)",
  "phone-eq": "YYEQ PhoneEQ (Android)",
} as const;
export type ExportDestination = keyof typeof EXPORT_DESTINATIONS;
export type QudelixModel = "5k" | "5k-plus";

type Stage = { preampDb: number; filters: PeqFilter[] };
type Stereo = [Stage, Stage];
type ExportSelection = {
  contents: ExportContents;
  destination: ExportDestination;
  model: QudelixModel;
  fit?: FinalizedVariant | Pick<FinalizedVariant, "filters" | "preamp" | "sampleRate">;
  match?: ChannelMatchPreset;
  mainLimit: number;
  /** How the headphones are worn and wired, for the formats that can hold it. */
  setup?: EarSetup;
  /** The rate Channel Match was fitted for when there is no Main EQ. Otherwise the Main EQ's own rate applies. */
  sampleRate?: number;
};
const selectionRate = ({ fit, sampleRate }: Pick<ExportSelection, "fit" | "sampleRate">) => fitSampleRate(fit ?? { sampleRate });
export type EqExportFile = {
  /** The listener's copy, with its name and notes. Without it the file is kept as it is. */
  saveAs?: Omit<EqExportFile, "saveAs">;
  filename: string;
  text: string;
  mime: "text/plain" | "application/json";
  label?: string;
};
type RecordedEqFormat = "txt" | "equalizerapo" | "easyeffects";

const QUDELIX_PLUS_BANDS = 30;
const QUDELIX_PLUS_MATCH_BANDS = 20;
const qudelixMatchLimit = (model: QudelixModel) => model === "5k" ? 10 : QUDELIX_PLUS_MATCH_BANDS;
export const qudelixChannelBudget = (model: QudelixModel, requested: number, mainCount = 0) =>
  Math.min(requested, qudelixMatchLimit(model), model === "5k" ? 10 : Math.max(0, QUDELIX_PLUS_BANDS - mainCount));

const RATES = [44100, 48000, 88200, 96000];
const MIN_MARGIN_DB = 0.5;
const MAIN_EQ_MARGIN_DB = 2;
const Q_SCALE = 1024;
const isStereoTxt = (destination: ExportDestination) =>
  destination === "txt" || destination === "easyeffects" || destination === "soundsource";

export function usesMain(contents: ExportContents) {
  return contents !== "match";
}

export function usesMatch(contents: ExportContents) {
  return contents !== "main";
}

export function supportsContents(destination: ExportDestination, contents: ExportContents) {
  return contents === "main" || !isStereoTxt(destination);
}

export function recordedEqFormat(destination: ExportDestination, contents: ExportContents): RecordedEqFormat | undefined {
  if (contents !== "main") return;
  if (destination === "txt" || destination === "equalizerapo" || destination === "easyeffects") return destination;
}

export function platformEqIssue({ contents, destination, model, fit, match, mainLimit }: ExportSelection) {
  const main = usesMain(contents) ? fit?.filters : undefined;
  const ears = usesMatch(contents) ? match?.channels : undefined;
  if (!supportsContents(destination, contents)) return "This format supports Main EQ only. Choose another format for Channel Match.";
  if (usesMain(contents) && !main) return "Generate and select a Main EQ first.";
  if (usesMatch(contents) && !ears) return "Add paired measurements or an uploaded Channel Match first.";
  const count = main?.length ?? 0;
  if (count > mainLimit) return "Select a fit within your " + mainLimit + "-band Main EQ limit.";
  const channelCount = Math.max(0, ...(ears?.map(channel => channel.filters.length) ?? []));
  if (destination === "qudelix") {
    const modelName = model === "5k" ? "Qudelix 5K" : "Qudelix 5K Plus";
    const matchLimit = qudelixMatchLimit(model);
    if (channelCount > matchLimit) return modelName + " supports up to " + matchLimit + " Channel Match filters per side.";
    const sharedLimit = model === "5k" ? 10 : QUDELIX_PLUS_BANDS - channelCount;
    if (count > sharedLimit) {
      return modelName + " can use up to " + sharedLimit + " Main EQ filters with this selection. Choose a smaller fit.";
    }
    const qLimit = model === "5k" ? 15 : 63;
    if ([...(main ?? []), ...(ears?.flatMap(channel => channel.filters) ?? [])].some(
      filter => filter.hz < 10 || filter.hz > 22000 || Math.abs(filter.gain) > 50 || filter.q < 10 / Q_SCALE || filter.q > qLimit
    )) return "A filter is outside this Qudelix model’s frequency, gain, or Q range.";
    const preamps = [...(main ? [fit!.preamp] : []), ...(ears?.map(channel => channel.preampDb) ?? [])];
    if (preamps.some(value => Math.abs(Math.round(value * 10)) > 240)) {
      return "A preamp is outside this Qudelix export’s −24 to +24 dB range.";
    }
  }
  if ((destination === "easy-effects-json" || destination === "soundsource") && Math.max(count, channelCount) > 32) {
    return "This format accepts up to 32 filters per EQ stage.";
  }
  if (destination === "easy-effects-json" && [...(main ?? []), ...(ears?.flatMap(channel => channel.filters) ?? [])]
    .some(filter => filter.hz < 10 || filter.hz > 24000 || Math.abs(filter.gain) > 36 || filter.q < 0 || filter.q > 100)) {
    return "A filter is outside the Easy Effects frequency, gain, or Q range.";
  }
}

/** Whether the 5K Plus can hold this Main EQ beside Channel Match. Without an uploaded preset, the listener's Channel Match limit is kept free. */
export function fitsQudelixPlus(fit: FinalizedVariant, limits: { mainBands: number; channelBands: number }, match?: ChannelMatch) {
  const uploaded = limits.channelBands && match?.channelMatchMode === "custom" ? match.channelMatchPreset : undefined;
  const matchBands = uploaded ? Math.max(...uploaded.channels.map(channel => channel.filters.length))
    : Math.min(QUDELIX_PLUS_MATCH_BANDS, limits.channelBands);
  return matchBands <= QUDELIX_PLUS_MATCH_BANDS && fit.filters.length + matchBands <= QUDELIX_PLUS_BANDS &&
    !platformEqIssue({ contents: "main", destination: "qudelix", model: "5k-plus", fit, mainLimit: limits.mainBands });
}

function numeric(value: number) {
  return value.toFixed(9).replace(/\.?0+$/, "");
}

function filterText(filters: PeqFilter[], first = 1, typeFor: (filter: PeqFilter) => string = filter => filter.type ?? "PK") {
  return filters.map((filter, index) =>
    "Filter " + (first + index) + ": ON " + typeFor(filter) + " Fc " + numeric(filter.hz) +
    " Hz Gain " + numeric(filter.gain) + " dB Q " + numeric(filter.q)
  );
}

function shortShelfType(filter: PeqFilter) {
  return filter.type === "LSC" ? "LS" : filter.type === "HSC" ? "HS" : "PK";
}

function preampText(value: number) {
  return "Preamp: " + numeric(value) + " dB";
}

function apoText(main?: Stage, ears?: Stereo) {
  const lines = [];
  let index = 1;
  if (main) {
    // A standalone main preset is also valid as a conventional stereo import.
    lines.push("Channel: L R", preampText(main.preampDb), ...filterText(main.filters, index));
    index += main.filters.length;
  }
  if (ears) {
    for (const [side, stage] of [["L", ears[0]], ["R", ears[1]]] as const) {
      if (lines.length) lines.push("");
      lines.push("Channel: " + side, preampText(stage.preampDb), ...filterText(stage.filters, index));
      index += stage.filters.length;
    }
  }
  return lines.join("\n") + "\n";
}

const INVERTED: Record<Polarity, string> = { original: "", left: "L=-1*L", right: "R=-1*R", both: "L=-1*L R=-1*R" };
/** The sides are swapped before the EQ and inverted after it, as this site plays them. */
function withEarSetup(text: string, destination: ExportDestination, setup?: EarSetup) {
  if (destination === "phone-eq") return setup?.swap ? "# Quve-ChannelSwap: true\n# Quve-SwapPosition: BEFORE_INDEPENDENT_EQ\n" + text : text;
  const inverted = INVERTED[setup?.polarity ?? "original"];
  return (setup?.swap ? "Channel: all\nCopy: L=R R=L\n" : "") + text + (inverted ? "\nChannel: all\nCopy: " + inverted + "\n" : "");
}
/** What a download does with the listener's setting. Undefined while nothing is changed. */
export function earSetupExportNote(destination: ExportDestination | "exact", { swap, polarity }: EarSetup) {
  const wanted = [swap && "the left and right swap", polarity !== "original" && "the inverted polarity"].filter(value => !!value) as string[];
  if (!wanted.length) return;
  if (destination === "equalizerapo") return `This file includes ${wanted.join(" and ")}.`;
  if (destination === "phone-eq") return [swap && "This file includes the left and right swap.", polarity !== "original" && "Set Polarity in PhoneEQ. This file can’t hold it."].filter(Boolean).join(" ");
  return `This file does not include ${wanted.join(" or ")}. Set ${wanted.length > 1 ? "them" : "it"} on your device.`;
}

function easyEffectsSharedGain(left: Stage, right: Stage) {
  return 20 * Math.log10((10 ** (left.preampDb / 20) + 10 ** (right.preampDb / 20)) / 2);
}

function easyEffectStage(left: Stage, right: Stage, split: boolean, makeupDb = 0) {
  const leftGain = 10 ** (left.preampDb / 20);
  const rightGain = 10 ** (right.preampDb / 20);
  const sharedDb = split ? easyEffectsSharedGain(left, right) : left.preampDb;
  const inputGain = Math.max(-36, Math.min(36, sharedDb));
  const outputGain = sharedDb - inputGain + makeupDb;
  if (Math.abs(outputGain) > 36) throw Error("The required Easy Effects gain exceeds the supported range.");
  const count = Math.max(1, left.filters.length, right.filters.length);
  const bands = (filters: PeqFilter[]) => Object.fromEntries(Array.from({ length: count }, (_, index) => {
    const filter = filters[index];
    const type = filter?.type === "LSC" ? "Lo-shelf" : filter?.type === "HSC" ? "Hi-shelf" : filter ? "Bell" : "Off";
    return ["band" + index, {
      type, mode: "APO (DR)", slope: "x1", solo: false, mute: false, width: 4,
      frequency: filter?.hz ?? 1000, gain: filter?.gain ?? 0, q: filter?.q ?? 1,
    }];
  }));
  return {
    bypass: false, mode: "IIR", decramp: "Off", "num-bands": count, "split-channels": split,
    "input-gain": inputGain, "output-gain": outputGain,
    // LSP Balance scales L by (1 − b/100) and R by (1 + b/100).
    balance: split ? 100 * (rightGain - leftGain) / (rightGain + leftGain) : 0,
    "pitch-left": 0, "pitch-right": 0, left: bands(left.filters), right: bands(right.filters),
  };
}

function easyEffectsJson(main: Stage | undefined, ears: Stereo | undefined, makeupDb: number) {
  const effects = [];
  if (main) effects.push(easyEffectStage(main, main, false, ears ? 0 : makeupDb));
  if (ears) effects.push(easyEffectStage(ears[0], ears[1], true, makeupDb));
  const order = effects.map((_, index) => "equalizer#" + index);
  const output = Object.fromEntries(effects.map((effect, index) => [order[index], effect]));
  return JSON.stringify({ output: { blocklist: [], plugins_order: order, ...output } }, null, 2) + "\n";
}

function quantize(stage: Stage): Stage {
  return {
    preampDb: Math.round(stage.preampDb * 10) / 10,
    filters: stage.filters.map(filter => ({
      ...filter, hz: Math.round(filter.hz), gain: Math.round(filter.gain * 10) / 10,
      q: Math.round(filter.q * Q_SCALE) / Q_SCALE,
    })),
  };
}

function qudelixText(stages: [Stage] | Stereo, slots: number, model: QudelixModel) {
  const lines = ["TYPE: PEQ"];
  for (const [side, stage] of stages.entries()) {
    if (stages.length === 2) lines.push("", model === "5k-plus" ? "CH: " + side : "Channel: " + (side === 0 ? "L" : "R"));
    lines.push("Preamp: " + stage.preampDb.toFixed(1) + " dB", ...filterText(stage.filters, 1, shortShelfType));
    for (let slot = stage.filters.length + 1; slot <= slots; slot++) {
      lines.push("Filter " + slot + ": OFF PK Fc 1000 Hz Gain 0.0 dB Q 1.000");
    }
  }
  return lines.join("\r\n") + "\r\n";
}

// Export tables and downloads repeatedly scan the same filters at the same rates.
// Cache only the zero-preamp response; preamps and the clipping reserve are applied separately.
const peakCache = new Map<string, number>();
const PEAK_CACHE_LIMIT = 256;
function peakDb(filters: PeqFilter[], rate: number) {
  const key = JSON.stringify([rate, filters.map(({type, hz, gain, q}) => [type ?? "PK", hz, gain, q])]);
  const cached = peakCache.get(key);
  if (cached !== undefined) return cached;
  const peak = scanPeakDb(filters, rate);
  if (Number.isFinite(peak)) {
    peakCache.set(key, peak);
    if (peakCache.size > PEAK_CACHE_LIMIT) peakCache.delete(peakCache.keys().next().value!);
  }
  return peak;
}

function scanPeakDb(filters: PeqFilter[], rate: number) {
  const coeffs = filters.filter(filter => filter.gain !== 0).map(filter => peqCoefficients(filter, rate));
  if (!coeffs.length) return 0;
  function level(hz: number) {
    const omega = 2 * Math.PI * hz / rate;
    const c1 = Math.cos(omega), s1 = Math.sin(omega), c2 = Math.cos(2 * omega), s2 = Math.sin(2 * omega);
    let db = 0;
    for (const { a, b } of coeffs) {
      const nr = b[0] + b[1] * c1 + b[2] * c2, ni = b[1] * s1 + b[2] * s2;
      const dr = a[0] + a[1] * c1 + a[2] * c2, di = a[1] * s1 + a[2] * s2;
      db += 10 * Math.log10((nr * nr + ni * ni) / (dr * dr + di * di));
    }
    return db;
  }
  const step = Math.log((rate / 2) / 0.1) / 4096;
  const frequency = (index: number) => 0.1 * Math.exp(step * index);
  const samples = Array.from({ length: 4097 }, (_, index) => level(frequency(index)));
  let peak = Math.max(level(0), level(rate / 2), ...samples, ...filters.map(filter => level(filter.hz)));
  for (let index = 1; index < samples.length - 1; index++) {
    if (samples[index] <= samples[index - 1] || samples[index] <= samples[index + 1]) continue;
    let low = index - 1, high = index + 1;
    for (let step = 0; step < 16; step++) {
      const a = low + (high - low) / 3, b = high - (high - low) / 3;
      if (level(frequency(a)) < level(frequency(b))) low = a;
      else high = b;
    }
    peak = Math.max(peak, level(frequency((low + high) / 2)));
  }
  return peak;
}

export function exportPeakDb(main?: Stage, ears?: Stereo) {
  return Math.max(...RATES.flatMap(rate => [0, 1].map(index => {
    const ear = ears?.[index];
    const filters = [...(main?.filters ?? []), ...(ear?.filters ?? [])];
    return peakDb(filters, rate) + (main?.preampDb ?? 0) + (ear?.preampDb ?? 0);
  })));
}

function allocatePlatformEq(selection: ExportSelection) {
  const issue = platformEqIssue(selection);
  if (issue) throw Error(issue);
  const { destination, contents, fit, match } = selection;
  const hardware = destination === "qudelix";
  let main: Stage | undefined = usesMain(contents) ? { preampDb: fit!.preamp, filters: fit!.filters } : undefined;
  let ears: Stereo | undefined = usesMatch(contents) ? match!.channels : undefined;
  if (hardware) {
    if (main) main = quantize(main);
    if (ears) ears = [quantize(ears[0]), quantize(ears[1])];
  }
  // Check the numbers that the legacy text exporters actually write.
  if (main && (destination === "txt" || destination === "easyeffects")) {
    main = {
      preampDb: Number(main.preampDb.toFixed(1)),
      filters: main.filters.map(filter => ({ ...filter, gain: Number(filter.gain.toFixed(6)), q: Number(filter.q.toFixed(6)) })),
    };
  }
  const peakBefore = exportPeakDb(main, ears);
  const targetReserve = main ? MAIN_EQ_MARGIN_DB : MIN_MARGIN_DB;
  // Keep Qudelix exports that meet the minimum margin within their bank limits.
  const availableAttenuation = hardware
    ? (main ? main.preampDb + 24 : 0) + (ears ? Math.min(ears[0].preampDb, ears[1].preampDb) + 24 : 0)
    : Infinity;
  const reserve = Math.max(MIN_MARGIN_DB, Math.min(targetReserve, availableAttenuation - peakBefore));
  const levelChange = Math.floor((-reserve - peakBefore + 1e-8) * 10) / 10;
  const attenuationDb = Math.max(0, -levelChange);
  if (attenuationDb) {
    const fromMain = main ? Math.min(attenuationDb, hardware ? Math.max(0, main.preampDb + 24) : attenuationDb) : 0;
    if (main) main = { ...main, preampDb: main.preampDb - fromMain };
    const fromMatch = attenuationDb - fromMain;
    if (fromMatch > 1e-6) {
      if (!ears || hardware && ears.some(ear => ear.preampDb - fromMatch < -24 - 1e-6)) {
        throw Error("This Qudelix preset needs more headroom than its preamp range allows. Choose a lower-boost fit.");
      }
      ears = [{ ...ears[0], preampDb: ears[0].preampDb - fromMatch }, { ...ears[1], preampDb: ears[1].preampDb - fromMatch }];
    }
  }
  let recoveredDb = 0;
  if (main && levelChange > 0) {
    if (destination === "easy-effects-json") {
      const sharedGain = ears ? easyEffectsSharedGain(...ears) : main.preampDb;
      const outputGain = sharedGain - Math.max(-36, Math.min(36, sharedGain));
      recoveredDb = Math.min(levelChange, Math.max(0, 36 - outputGain));
    } else {
      // Formats with input gain only can recover attenuation without adding a positive preamp.
      const fromMain = Math.min(levelChange, Math.max(0, -main.preampDb));
      main = { ...main, preampDb: main.preampDb + fromMain };
      const fromMatch = ears ? Math.max(0, -Math.max(ears[0].preampDb, ears[1].preampDb)) : 0;
      const matchGain = Math.floor((Math.min(fromMatch, levelChange - fromMain) + 1e-8) * 10) / 10;
      if (ears && matchGain) {
        ears = [{ ...ears[0], preampDb: ears[0].preampDb + matchGain }, { ...ears[1], preampDb: ears[1].preampDb + matchGain }];
      }
      recoveredDb = fromMain + matchGain;
    }
  }
  const outputMakeupDb = destination === "easy-effects-json" ? recoveredDb : 0;
  const headroomDb = -peakBefore + attenuationDb - recoveredDb;
  const commonPreampDb = (main?.preampDb ?? 0) +
    (ears ? (ears[0].preampDb + ears[1].preampDb) / 2 : 0) + outputMakeupDb;
  return { main, ears, attenuationDb, recoveredDb, headroomDb, outputMakeupDb, commonPreampDb };
}

export function buildPlatformEq(selection: ExportSelection, basename: string) {
  const { destination, contents, fit, model } = selection;
  const rate = selectionRate(selection);
  const allocation = allocatePlatformEq(selection);
  const { main, attenuationDb, recoveredDb, headroomDb, outputMakeupDb } = allocation;
  let { ears } = allocation;
  const heard = ([0, 1] as const).map(index => eqLoudness([main, ears?.[index], { preampDb: outputMakeupDb, filters: [] }].filter(stage => !!stage), rate));
  const loudness: EarLoudness = [heard[0], heard[1]];
  const scope = contents === "main" ? "" : contents === "match" ? "-channel-match" : "-paired";
  const file = (suffix: string, text: string, mime: EqExportFile["mime"] = "text/plain", label?: string): EqExportFile =>
    ({ filename: basename + sampleRateSuffix(rate) + scope + suffix, text, mime, label });
  let files: EqExportFile[];
  switch (destination) {
    case "txt":
    case "easyeffects": {
      const variant = { ...fit!, preamp: main!.preampDb };
      files = !("bands" in variant) ? [file(destination === "txt" ? ".txt" : "-easyeffects.txt", sampleRateNote(rate) + apoText(main))] : destination === "txt" ? [file(".txt", exportPeq(variant))] : [file("-easyeffects.txt", exportEasyEffects(variant))];
      break;
    }
    case "equalizerapo":
      files = [file("-equalizerapo.txt", sampleRateNote(rate) + withEarSetup(apoText(main, ears), destination, selection.setup))];
      break;
    case "peace":
    case "apomac":
      files = [file("-equalizerapo.txt", sampleRateNote(rate) + apoText(main, ears))];
      break;
    case "phone-eq":
      files = [file("-phone-eq.txt", withEarSetup(apoText(main, ears), destination, selection.setup))];
      break;
    case "soundsource":
      files = [file("-soundsource.txt", [
        preampText(main!.preampDb),
        ...filterText(main!.filters, 1, shortShelfType),
      ].join("\n") + "\n")];
      break;
    case "easy-effects-json":
      files = [file("-easyeffects.json", easyEffectsJson(main, ears, outputMakeupDb), "application/json")];
      break;
    case "qudelix": {
      const modelSuffix = "-qudelix-" + model;
      const layered = !!ears;
      const mainSlots = model === "5k" || layered ? 10 : 30;
      const matchSlots = qudelixMatchLimit(model);
      files = [];
      if (main) {
        const overflow = main.filters.slice(mainSlots);
        if (ears && overflow.length) {
          ears = [
            { ...ears[0], filters: [...overflow, ...ears[0].filters] },
            { ...ears[1], filters: [...overflow, ...ears[1].filters] },
          ];
        }
        files.push(file(modelSuffix + "-usr.txt", qudelixText([{ ...main, filters: main.filters.slice(0, mainSlots) }], mainSlots, model),
          "text/plain", "Download Main EQ (USR)"));
      }
      if (ears) files.push(file(modelSuffix + "-spk.txt", qudelixText(ears, matchSlots, model),
        "text/plain", "Download Channel Match (SPK)"));
      break;
    }
  }
  return {
    files, attenuationDb, recoveredDb, mainPreampDb: main?.preampDb, loudness,
    headroomDb,
  };
}

export const MAX_STACKED_EXTRA_ATTENUATION_DB = 2;
/** Where easing the match above 10 kHz widens the left/right difference there, it has to play at least this much louder. */
export const MIN_EASED_HIGHS_GAIN_DB = 1;
/** And each dB it gains may cost no more than this in wideband left/right RMS. */
export const MAX_EASED_HIGHS_RMS_PER_DB = 0.2;
export const easedHighsNote = (db: number) => `Channel Match is eased above 10 kHz, so this plays ${db.toFixed(1)} dB louder.`;
const STACK_COMPARISON_EPSILON = 1e-8;

type StackSelection = Omit<ExportSelection, "match">;
type MatchScore = ChannelMatchRankings["choices"]["recommended"];
type StackedMatch = {
  candidate: MatchScore; capGainRecoveredDb?: number;
  /** How much louder the file plays because the match was eased above 10 kHz. */
  easedHighsDb?: number;
};
/** What the wideband guard measured on the way, when it ran. */
type GuardedMatch = StackedMatch & { widebandCeiling?: number };

function assessStackedMatch(selection: StackSelection, candidate: MatchScore) {
  try {
    const { commonPreampDb, headroomDb } = allocatePlatformEq({ ...selection, match: candidate.preset });
    return { candidate, commonPreampDb, headroomDb, gain: commonPreampDb + headroomDb };
  } catch {
    return undefined;
  }
}

type ExportableMatch = NonNullable<ReturnType<typeof assessStackedMatch>>;

function meetsStackedCap(result: ExportableMatch, reference: ExportableMatch) {
  const gainFloor = reference.commonPreampDb - MAX_STACKED_EXTRA_ATTENUATION_DB;
  const requiredReserve = Math.min(MAIN_EQ_MARGIN_DB, reference.headroomDb);
  return result.commonPreampDb >= gainFloor - STACK_COMPARISON_EPSILON &&
    result.headroomDb >= requiredReserve - STACK_COMPARISON_EPSILON;
}

/**
 * Keep the closest exportable match unless a nearby fit restores substantial
 * common gain after the same Main EQ, rounding, and clipping protection.
 */
function selectStackedWithAttenuationCap(rankings: ChannelMatchRankings, selection: StackSelection): StackedMatch {
  const byAccuracy = [...rankings.stackCandidates].sort((a, b) => a.rms - b.rms);
  const assess = (candidate: MatchScore) => assessStackedMatch(selection, candidate);
  let baselineIndex = 0;
  let closest;
  for (const candidate of byAccuracy) {
    closest = assess(candidate);
    if (closest) break;
    baselineIndex++;
  }
  if (!closest) return { candidate: rankings.choices.recommended };
  const baseline = closest;
  const bestRms = baseline.candidate.rms;
  // A percentage alone can forbid even a hundredth of a dB when the
  // channels already agree. Keep a small absolute tolerance in those cases.
  const maxLoss = Math.min(CHANNEL_MATCH_MAX_RMS_TRADEOFF_DB, Math.max(0.02,
    (1 - CHANNEL_MATCH_MIN_IMPROVEMENT) * Math.max(0, rankings.beforeRms - bestRms)));
  const refined = rankings.refineStack(baseline.candidate, bestRms + maxLoss);
  const seen = new Set<string>();
  let best = baseline;
  for (const candidate of [...byAccuracy.slice(baselineIndex + 1), ...refined]) {
    const loss = candidate.rms - bestRms;
    if (loss > maxLoss + 1e-9) continue;
    const key = JSON.stringify(candidate.preset);
    if (seen.has(key)) continue;
    seen.add(key);
    const result = assess(candidate);
    if (!result) continue;
    const saved = result.gain - baseline.gain;
    // Require an additional dB of saved gain for each 0.02 dB of RMS loss.
    if (loss > 1e-9 && saved + 1e-9 < CHANNEL_MATCH_MIN_BOOST_SAVING_DB + loss / 0.02) continue;
    if (result.gain > best.gain + 1e-9 ||
      (Math.abs(result.gain - best.gain) <= 1e-9 && candidate.rms < best.candidate.rms)) best = result;
  }
  const referenceRanking = rankings.attenuationReference?.();
  if (!referenceRanking) return { candidate: best.candidate };
  const reference = assess(referenceRanking.choices.recommended);
  // Without an exportable reference, there is no stacked preamp to compare.
  if (!reference) return { candidate: best.candidate };
  const gainFloor = reference.commonPreampDb - MAX_STACKED_EXTRA_ATTENUATION_DB;
  if (best.commonPreampDb >= gainFloor - STACK_COMPARISON_EPSILON) return { candidate: best.candidate };

  const maxRms = reference.candidate.rms;
  const alternatives = [
    ...Object.values(referenceRanking.choices), ...referenceRanking.stackCandidates,
    ...Object.values(rankings.choices), ...rankings.stackCandidates,
    ...referenceRanking.refineStack(reference.candidate, maxRms),
    ...rankings.refineStack(rankings.choices.lowestRms, maxRms),
    ...rankings.refineStack(best.candidate, maxRms),
  ];
  let capped = reference;
  const checked = new Set<string>();
  for (const candidate of alternatives) {
    if (candidate.rms > capped.candidate.rms + STACK_COMPARISON_EPSILON) continue;
    const key = JSON.stringify(candidate.preset);
    if (checked.has(key)) continue;
    checked.add(key);
    const result = assess(candidate);
    if (!result || !meetsStackedCap(result, reference)) continue;
    if (result.candidate.rms < capped.candidate.rms - STACK_COMPARISON_EPSILON ||
      result.commonPreampDb > capped.commonPreampDb) capped = result;
  }
  return { candidate: capped.candidate, capGainRecoveredDb: capped.commonPreampDb - best.commonPreampDb };
}

const WIDEBAND_RMS_EPSILON = 1e-6;

function selectGuardedMatch(rankings: ChannelMatchRankings, selection: StackSelection): GuardedMatch {
  const current = selectStackedWithAttenuationCap(rankings, selection);
  const guard = rankings.widebandGuard;
  if (!guard || selection.contents !== "both" || !selection.fit) return current;

  const shortRanking = guard.reference();
  const shortMatch = selectStackedWithAttenuationCap(shortRanking, selection).candidate;
  if (!assessStackedMatch(selection, shortMatch)) return current;
  const measureMatch = makeQuickMatchMeasurement(guard.match, selectionRate(selection), undefined, selection.destination === "qudelix");
  const ceiling = measureMatch(shortMatch.preset).mismatch;
  const currentWideband = measureMatch(current.candidate.preset).mismatch;
  if (currentWideband <= ceiling + WIDEBAND_RMS_EPSILON) return { ...current, widebandCeiling: ceiling };

  const capRanking = rankings.attenuationReference?.();
  const reference = capRanking && assessStackedMatch(selection, capRanking.choices.recommended);
  if (!capRanking || !reference) return current;

  const maxRefineRms = Math.max(shortMatch.rms, current.candidate.rms, reference.candidate.rms);
  const candidates = [
    current.candidate, shortMatch, reference.candidate,
    ...Object.values(rankings.choices), ...rankings.stackCandidates,
    ...Object.values(capRanking.choices), ...capRanking.stackCandidates,
    ...Object.values(shortRanking.choices), ...shortRanking.stackCandidates,
    ...rankings.refineStack(current.candidate, maxRefineRms),
    ...rankings.refineStack(rankings.choices.lowestRms, maxRefineRms),
    ...shortRanking.refineStack(shortMatch, maxRefineRms),
    ...capRanking.refineStack(reference.candidate, maxRefineRms),
  ];
  const seen = new Set<string>();
  const measured = [];
  for (const candidate of candidates) {
    const key = JSON.stringify(candidate.preset);
    if (seen.has(key)) continue;
    seen.add(key);
    measured.push({ candidate, wideband: measureMatch(candidate.preset).mismatch });
  }

  // Try candidates within the wideband ceiling in order of Channel Match RMS.
  // If none meet both limits, keep the cap and minimize wideband mismatch.
  measured.sort((a, b) => {
    const aPasses = a.wideband <= ceiling + WIDEBAND_RMS_EPSILON;
    const bPasses = b.wideband <= ceiling + WIDEBAND_RMS_EPSILON;
    if (aPasses !== bPasses) return aPasses ? -1 : 1;
    return aPasses
      ? a.candidate.rms - b.candidate.rms || a.wideband - b.wideband
      : a.wideband - b.wideband || a.candidate.rms - b.candidate.rms;
  });
  const requiredReserve = Math.min(MAIN_EQ_MARGIN_DB, reference.headroomDb);
  let uncappedGain: number | undefined;
  for (const { candidate } of measured) {
    const result = assessStackedMatch(selection, candidate);
    if (!result || result.headroomDb < requiredReserve - STACK_COMPARISON_EPSILON) continue;
    uncappedGain ??= result.commonPreampDb;
    if (!meetsStackedCap(result, reference)) continue;
    const recovered = result.commonPreampDb - uncappedGain;
    return { candidate, capGainRecoveredDb: recovered > STACK_COMPARISON_EPSILON ? recovered : undefined, widebandCeiling: ceiling };
  }
  return current;
}

/**
 * A large left/right difference above 10 kHz can be what sets the preamp, and then the whole EQ plays quieter for it.
 * Where the main EQ leaves too little room up there, use a match that stays inside it, as long as the match from
 * 100 Hz to 10 kHz is as good and the volume is worth what the highs lose.
 */
function selectStackedChannelMatch(rankings: ChannelMatchRankings, selection: StackSelection): StackedMatch {
  const { widebandCeiling = Infinity, ...current } = selectGuardedMatch(rankings, selection);
  const highs = rankings.heldHighs;
  if (!highs || selection.contents !== "both" || !selection.fit) return current;
  const now = assessStackedMatch(selection, current.candidate);
  const none = { preampDb: 0, filters: [] };
  const alone = assessStackedMatch(selection, { ...current.candidate, preset: { channels: [none, none] } });
  // Most matches cost less than this in all, so there is nothing to win.
  if (!now || !alone || alone.commonPreampDb - now.commonPreampDb < MIN_EASED_HIGHS_GAIN_DB) return current;

  const mainAtRates = RATES.map(rate => filterResponse(selection.fit!.filters, rate));
  const eased = highs.beside(hz => Math.max(...mainAtRates.map(gain => gain(hz))));
  if (!eased) return current;
  const measureMatch = makeQuickMatchMeasurement(highs.match, selectionRate(selection), undefined, selection.destination === "qudelix");
  const wideband = measureMatch(current.candidate.preset).mismatch;
  const requiredReserve = Math.min(MAIN_EQ_MARGIN_DB, now.headroomDb);
  let best = current, bestGain = STACK_COMPARISON_EPSILON;
  for (const candidate of new Set([eased.choices.lowestRms, eased.choices.recommended, ...eased.stackCandidates])) {
    if (candidate.rms > current.candidate.rms + CHANNEL_MATCH_MAX_RMS_TRADEOFF_DB) continue;
    const result = assessStackedMatch(selection, candidate);
    if (!result || result.headroomDb < requiredReserve - STACK_COMPARISON_EPSILON) continue;
    const gain = result.commonPreampDb - now.commonPreampDb;
    if (gain <= bestGain) continue;
    const { mismatch } = measureMatch(candidate.preset);
    const free = mismatch <= wideband + WIDEBAND_RMS_EPSILON && candidate.rms <= current.candidate.rms;
    if (!free && (gain < MIN_EASED_HIGHS_GAIN_DB - STACK_COMPARISON_EPSILON || mismatch - wideband > MAX_EASED_HIGHS_RMS_PER_DB * gain ||
      mismatch > widebandCeiling + WIDEBAND_RMS_EPSILON)) continue;
    best = { candidate, easedHighsDb: gain };
    bestGain = gain;
  }
  return best;
}

export function recommendStackedChannelMatch(rankings: ChannelMatchRankings, selection: Omit<ExportSelection, "match">) {
  return selectStackedChannelMatch(rankings, selection).candidate;
}

/** `beside` is the EQ in the same file. Recommended then weighs the headroom of both together. */
export type MatchRequest = {
  match: ChannelMatch; bands: number; rate: number; device?: boolean; priority?: ChannelMatchPriority; beside?: StackSelection;
};
export type MatchFit = { preset?: ChannelMatchPreset; easedHighsDb?: number; error?: string };

const keptRankings = new WeakMap<ChannelMatch, Map<string, ChannelMatchRankings>>();
/** The rankings are most of the work, and one set serves every EQ, format and priority. */
function rankingsFor(match: ChannelMatch, bands: number, rate: number, device = false) {
  const kept = keptRankings.get(match) ?? new Map<string, ChannelMatchRankings>(), key = `${bands} ${rate} ${device}`;
  let rankings = kept.get(key);
  if (!rankings) {
    // Beside 30 Main EQ filters a Qudelix has no room for a match, which can still balance the level.
    rankings = device ? rankAutomaticChannelMatches(safeChannelMatch(match), [bands], true, rate).get(bands)! : channelMatchIirRankings(match, bands, rate);
    keptRankings.set(match, kept.set(key, rankings));
  }
  return rankings;
}

/** The left and right filters for a download, or the reason there are none. */
export function fitChannelMatch({ match, bands, rate, device, priority = "recommended", beside }: MatchRequest): MatchFit {
  try {
    if (match.channelMatchMode === "custom") return { preset: channelMatchIirPreset(match, bands, undefined, false, rate) };
    const rankings = rankingsFor(match, bands, rate, device);
    if (!beside) return { preset: rankings.choices[priority].preset };
    const { candidate, easedHighsDb } = matchBeside(rankings, beside, priority);
    return { preset: candidate.preset, easedHighsDb };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not prepare Channel Match." };
  }
}

type QuickMatchRms = { recommended: number; wideband: number };

type PairScore = { fit: FinalizedVariant; count: number; rms: number; mismatch: number; worstOctave: number };

// Prefer a clear improvement across a frequency region when the cost to
// the target fit is small. These are fit tolerances, not audibility thresholds.
const MAX_TARGET_TRADEOFF_DB = 0.02;
const MIN_OCTAVE_IMPROVEMENT_DB = 0.1;

const quickScoreGrid = Array.from({ length: 2001 }, (_, i) => 20 * 1000 ** (i / 2000));
const quickScoreOctavePoints = Math.round(Math.log(2) / Math.log(quickScoreGrid[1] / quickScoreGrid[0])) + 1;
const quickScoreWeights = quickScoreGrid.map(weightAt);
const quickScoreTotal = quickScoreWeights.reduce((sum, w) => sum + w, 0);

function makeQuickMatchMeasurement(match: ChannelMatch, rate: number, target?: Point[], roundForQudelix = true) {
  const goal = target?.length ? quickScoreGrid.map(interpolate(target)) : undefined;
  const base = [match.leftPoints!, match.rightPoints!].map((points, side) => {
    const level = (side ? match.rightLevelDb : match.leftLevelDb) ?? 0;
    const measured = interpolate(points);
    return quickScoreGrid.map((hz, i) => measured(hz) + level - (goal?.[i] ?? 0));
  });
  return (preset: ChannelMatchPreset) => {
    const channels = roundForQudelix ? preset.channels.map(quantize) : preset.channels;
    const [left, right] = channels.map((ear, index) => {
      const gain = filterResponse(ear.filters, rate);
      return quickScoreGrid.map((hz, i) => base[index][i] + ear.preampDb + gain(hz));
    });
    const center = left.map((db, i) => (db + right[i]) / 2);
    const squaredGap = left.map((db, i) => (db - right[i]) ** 2);
    const mismatch = Math.sqrt(squaredGap.reduce((sum, value, i) => sum + quickScoreWeights[i] * value, 0) / quickScoreTotal);
    let octaveSum = 0;
    let worstOctave = 0;
    for (let i = 0; i < squaredGap.length; i++) {
      octaveSum += squaredGap[i];
      if (i >= quickScoreOctavePoints) octaveSum -= squaredGap[i - quickScoreOctavePoints];
      if (i >= quickScoreOctavePoints - 1) worstOctave = Math.max(worstOctave, octaveSum);
    }
    return {
      center, mismatch, worstOctave: Math.sqrt(worstOctave / quickScoreOctavePoints),
      count: Math.max(...preset.channels.map(channel => channel.filters.length)),
    };
  };
}

/** Only Recommended weighs the EQ beside it. The other priorities are the listener's own choice and stay as they are. */
const matchBeside = (rankings: ChannelMatchRankings, selection: StackSelection, priority: ChannelMatchPriority): StackedMatch =>
  priority === "recommended" ? selectStackedChannelMatch(rankings, selection) : { candidate: rankings.choices[priority] };

/** Score each rounded Main EQ with the guarded match for its own remaining slots. */
function rankPlusPairs(fits: readonly FinalizedVariant[], match: ChannelMatch, target: Point[], mainLimit: number, channelLimit: number, priority: ChannelMatchPriority) {
  const candidates = fits.filter(fit => fit.filters.length && !platformEqIssue({
    destination: "qudelix", model: "5k-plus", contents: "main", mainLimit, fit,
  }));
  if (!candidates.length) return [];
  // A generated set is fitted for one rate, so its Channel Match and scores use that rate too.
  const rate = fitSampleRate(candidates[0]);
  const budgetFor = (fit: FinalizedVariant) => qudelixChannelBudget("5k-plus", channelLimit, fit.filters.length);
  const rankings = rankAutomaticChannelMatches(safeChannelMatch(match), [...new Set(candidates.map(budgetFor))], true, rate);
  const measureMatch = makeQuickMatchMeasurement(match, rate, target);
  function scoreFit(fit: FinalizedVariant, stats: ReturnType<typeof measureMatch>): PairScore {
    const { filters } = quantize({ filters: fit.filters, preampDb: fit.preamp });
    const gain = filterResponse(filters, rate);
    const combined = stats.center.map((db, i) => db + gain(quickScoreGrid[i]));
    const offset = combined.reduce((sum, db, i) => sum + quickScoreWeights[i] * db, 0) / quickScoreTotal;
    const error = combined.reduce((sum, db, i) => sum + quickScoreWeights[i] * (db - offset) ** 2, 0) / quickScoreTotal;
    return { fit, count: stats.count, rms: Math.sqrt(error + stats.mismatch ** 2 / 4), mismatch: stats.mismatch, worstOctave: stats.worstOctave };
  }
  const byBudget = new Map<number, ReturnType<typeof measureMatch>>();
  const scores = candidates.map(fit => {
    const budget = budgetFor(fit);
    const ranking = rankings.get(budget)!;
    let stats = byBudget.get(budget);
    if (!stats) {
      stats = measureMatch(ranking.choices[priority].preset);
      byBudget.set(budget, stats);
    }
    return {
      score: scoreFit(fit, stats),
      // Apply the headroom trade after slot allocation so cheap gains cannot
      // change which Main EQ budget qualifies for balance-first treatment.
      stack() {
        const { candidate, capGainRecoveredDb, easedHighsDb } = matchBeside(ranking, {
          destination: "qudelix", contents: "both", model: "5k-plus", fit, mainLimit,
        }, priority);
        const stats = measureMatch(candidate.preset);
        return {
          preset: candidate.preset, score: scoreFit(fit, stats), capGainRecoveredDb, easedHighsDb,
          matchRms: { recommended: candidate.rms, wideband: stats.mismatch },
        };
      },
    };
  });
  return scores.sort((a, b) => a.score.rms - b.score.rms || a.score.mismatch - b.score.mismatch || a.score.count - b.score.count);
}

/** Both Qudelix files share a single allocation, including room for channel correction on the 5K Plus. */
export function buildQuickQudelixExport({ preferred, ranked: generated, match, target, manual, limits, model, basename, priority = "recommended" }: {
  preferred: FinalizedVariant;
  target?: Point[];
  manual?: boolean;
  ranked: readonly FinalizedVariant[];
  match?: ChannelMatch;
  limits: { mainBands: number; channelBands: number };
  model: QudelixModel;
  basename: string;
  priority?: ChannelMatchPriority;
}): { fit?: FinalizedVariant; mainFile?: EqExportFile; matchFile?: EqExportFile; mainPreampDb?: number; loudness?: EarLoudness; score?: PairScore; matchRms?: QuickMatchRms; balancePreferred?: boolean; capGainRecoveredDb?: number; easedHighsDb?: number; issue?: string; matchIssue?: string } {
  let preset: ChannelMatchPreset | undefined;
  let matchIssue: string | undefined;
  const rate = fitSampleRate(preferred);
  // A smaller fit stands in when the chosen one has too many filters. It stays louder, or stays close.
  const ranked = generated.filter(fit => isLouderFit(fit) === isLouderFit(preferred));
  const canRankPair = model === "5k-plus" && match && match.channelMatchMode !== "custom" && !!target?.length;
  if (match && !limits.channelBands) matchIssue = "Set the Channel Match limit above zero in Advanced Tuning to export it.";
  if (match && limits.channelBands && !canRankPair && match.channelMatchMode === "custom") {
    try {
      preset = channelMatchIirPreset(match, qudelixChannelBudget(model, limits.channelBands), "recommended", true, rate);
    } catch (reason) {
      matchIssue = reason instanceof Error ? reason.message : "Could not prepare Channel Match.";
    }
  }
  const selection = {
    destination: "qudelix" as const,
    contents: preset ? "both" as const : "main" as const,
    model,
    match: preset,
    mainLimit: limits.mainBands,
  };
  if (canRankPair && limits.channelBands) {
    try {
      const scores = rankPlusPairs(manual ? [preferred] : ranked, match, target, limits.mainBands, limits.channelBands, priority);
      let bestTarget: { fit: FinalizedVariant; mainFile: EqExportFile; matchFile: EqExportFile; mainPreampDb?: number; loudness: EarLoudness; score: PairScore; matchRms: QuickMatchRms; capGainRecoveredDb?: number; easedHighsDb?: number } | undefined;
      let bestTargetScore: PairScore | undefined;
      for (const { score, stack } of scores) {
        if (bestTargetScore) {
          if (score.rms - bestTargetScore.rms > MAX_TARGET_TRADEOFF_DB) break;
          if (score.mismatch >= bestTargetScore.mismatch ||
            bestTargetScore.worstOctave - score.worstOctave < MIN_OCTAVE_IMPROVEMENT_DB) continue;
        }
        const { fit } = score;
        try {
          const { preset, score: stackedScore, matchRms, capGainRecoveredDb, easedHighsDb } = stack();
          const { files: [mainFile, matchFile], mainPreampDb, loudness } = buildPlatformEq({ ...selection, contents: "both", fit, match: preset }, `${basename}-${fit.bands}band-${fit.method}`);
          const result = { fit, mainFile, matchFile, mainPreampDb, loudness, score: stackedScore, matchRms, capGainRecoveredDb, easedHighsDb };
          if (bestTarget) return { ...result, balancePreferred: true };
          bestTarget = result;
          bestTargetScore = score;
        } catch (reason) {
          matchIssue ??= reason instanceof Error ? reason.message : "Could not prepare the Qudelix files.";
        }
      }
      if (bestTarget) return bestTarget;
    } catch (reason) {
      matchIssue = reason instanceof Error ? reason.message : "Could not prepare Channel Match.";
    }
  }
  if (match && limits.channelBands && !canRankPair && match.channelMatchMode !== "custom") {
    try {
      const compatible = [preferred, ...ranked].filter(fit => !platformEqIssue({ ...selection, fit }));
      const budget = qudelixChannelBudget(model, limits.channelBands);
      const safeMatch = safeChannelMatch(match);
      const rankings = rankAutomaticChannelMatches(safeMatch, [budget], true, rate).get(budget)!;
      const measureMatch = makeQuickMatchMeasurement(safeMatch, rate);
      for (const fit of compatible) {
        const stacked = { ...selection, contents: "both" as const, fit };
        try {
          const { candidate, capGainRecoveredDb, easedHighsDb } = matchBeside(rankings, stacked, priority);
          const { files: [mainFile, matchFile], mainPreampDb, loudness } = buildPlatformEq({ ...stacked, match: candidate.preset }, `${basename}-${fit.bands}band-${fit.method}`);
          const matchRms = { recommended: candidate.rms, wideband: measureMatch(candidate.preset).mismatch };
          return { fit, mainFile, matchFile, mainPreampDb, loudness, capGainRecoveredDb, easedHighsDb, matchRms };
        } catch (reason) {
          matchIssue ??= reason instanceof Error ? reason.message : "Could not prepare Channel Match.";
        }
      }
    } catch (reason) {
      matchIssue = reason instanceof Error ? reason.message : "Could not prepare Channel Match.";
    }
  }
  const fit = [preferred, ...ranked].find(candidate => !platformEqIssue({ ...selection, fit: candidate }));
  if (!fit) return { matchIssue, issue: platformEqIssue({ ...selection, fit: preferred }) ?? "No compatible Qudelix fit is available." };
  try {
    const { files: [mainFile, matchFile], mainPreampDb, loudness } = buildPlatformEq({ ...selection, fit }, `${basename}-${fit.bands}band-${fit.method}`);
    return { fit, mainFile, matchFile, mainPreampDb, loudness, matchIssue };
  } catch (reason) {
    return { matchIssue, issue: reason instanceof Error ? reason.message : "Could not prepare the Qudelix files." };
  }
}
