import { type ChannelMatch } from "./channel-balance";
import { fitMatchCandidates } from "./channel-match-fit";
import { filterResponse, interpolate } from "./eq-response";
import type { ChannelMatchPreset, PresetFilter } from "./peq-preset";
import { finalizeVariant, peakBoost } from "./preference-finalize";
import type { Point } from "./curves";

export const CHANNEL_MATCH_PRIORITIES = {
  recommended: "Recommended",
  lowestRms: "Lowest RMS error",
  lowestPeak: "Lowest peak boost",
  lowestCombined: "Lowest combined score",
} as const;
export type ChannelMatchPriority = keyof typeof CHANNEL_MATCH_PRIORITIES;
export type ChannelMatchPresetScore = { preset: ChannelMatchPreset; rms: number; peak: number; combined: number; bands: number };
export type ChannelMatchRankings = {
  beforeRms: number;
  stackCandidates: ChannelMatchPresetScore[];
  refineStack: (closest: ChannelMatchPresetScore, ceiling: number) => ChannelMatchPresetScore[];
  attenuationReference?: () => ChannelMatchRankings;
  widebandGuard?: { match: ChannelMatch; reference: () => ChannelMatchRankings };
  /** The same match with its highs held to the room that the EQ beside it leaves. Nothing when they already fit. */
  heldHighs?: { match: ChannelMatch; beside: (mainGain: (hz: number) => number) => ChannelMatchRankings | undefined };
  choices: Record<ChannelMatchPriority, ChannelMatchPresetScore>;
};

export const CHANNEL_MATCH_WIDEBAND_REFERENCE_BANDS = 3;
export const CHANNEL_MATCH_MAX_RMS_TRADEOFF_DB = .05;
export const CHANNEL_MATCH_MIN_IMPROVEMENT = .95;
export const CHANNEL_MATCH_BOOST_WEIGHT = .25;
// Prefer measured channel accuracy unless a small compromise frees meaningful headroom.
export const CHANNEL_MATCH_MIN_BOOST_SAVING_DB = 1.5;
/** RMS error counts 100 Hz to here. Higher up, measurements depend most on how the headphone sat on the rig. */
export const CHANNEL_MATCH_RMS_TOP_HZ = 10_000;
const rmsGrid = Array.from({ length: 161 }, (_, i) => 100 * (CHANNEL_MATCH_RMS_TOP_HZ / 100) ** (i / 160));
const peakGrid = [0, ...Array.from({ length: 241 }, (_, i) => 20 * 1000 ** (i / 240))];
const byRms = (a: ChannelMatchPresetScore, b: ChannelMatchPresetScore) => a.rms - b.rms || a.peak - b.peak || a.bands - b.bands;
const byPeak = (a: ChannelMatchPresetScore, b: ChannelMatchPresetScore) => a.peak - b.peak || a.rms - b.rms || a.bands - b.bands;
const byCombined = (a: ChannelMatchPresetScore, b: ChannelMatchPresetScore) => a.combined - b.combined || byRms(a, b);
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const rms = (values: number[]) => Math.sqrt(mean(values.map(value => value ** 2)));

function stereo(filters: PresetFilter[], trim: number): ChannelMatchPreset {
  return { channels: [
    { preampDb: trim, filters },
    { preampDb: -trim, filters: filters.map(filter => ({ ...filter, gain: -filter.gain })) },
  ] };
}

function makeScorer(difference: number[], device: boolean, rate: number) {
  const responses = new Map<string, ReturnType<typeof filterResponse>>();
  return (preset: ChannelMatchPreset): ChannelMatchPresetScore => {
    const [left, right] = preset.channels;
    const round = (value: number, scale: number) => Math.round(value * scale) / scale;
    const leftTrim = device ? round(left.preampDb, 10) : left.preampDb;
    const rightTrim = device ? round(right.preampDb, 10) : right.preampDb;
    const trim = device ? (leftTrim - rightTrim) / 2 : round((leftTrim - rightTrim) / 2, 1000);
    const filters = (device ? left.filters.map(filter => ({
      ...filter, hz: Math.round(filter.hz), gain: round(filter.gain, 10), q: round(filter.q, 1024),
    })) : left.filters).filter(filter => filter.gain !== 0);
    const key = JSON.stringify(filters);
    let shape = responses.get(key);
    if (!shape) {
      shape = filterResponse(filters, rate);
      responses.set(key, shape);
    }
    const correction = (hz: number) => trim + shape(hz);
    const remaining = rms(rmsGrid.map((hz, i) => difference[i] - 2 * correction(hz)));
    // Mirrored peaking filters are reciprocal. A single shared attenuation
    // changes neither L/R error nor the amount of boost the correction needs.
    const peak = Math.max(...[...peakGrid, rate / 2].map(hz => Math.abs(correction(hz))),
      ...filters.map(filter => Math.abs(correction(filter.hz))));
    return { preset: stereo(filters, trim), rms: remaining, peak, combined: remaining + CHANNEL_MATCH_BOOST_WEIGHT * peak, bands: filters.length };
  };
}

const accuracyFirstPolicy = {
  maxRmsTradeoff: CHANNEL_MATCH_MAX_RMS_TRADEOFF_DB,
  minImprovement: CHANNEL_MATCH_MIN_IMPROVEMENT,
  minBoostSaving: CHANNEL_MATCH_MIN_BOOST_SAVING_DB,
};

// Reproduce the original guarded recommendation as the reference for the
// stacked attenuation cap, including its candidate refinement.
const attenuationReferencePolicy = { maxRmsTradeoff: .15, minImprovement: .8, minBoostSaving: .25 };

export function selectChannelMatchCandidates(candidates: ChannelMatchPresetScore[], off: ChannelMatchPresetScore,
  policy = accuracyFirstPolicy) {
  const includingOff = [off, ...candidates];
  const lowestRms = [...includingOff].sort(byRms)[0];
  const improvement = Math.max(0, off.rms - lowestRms.rms);
  const ceiling = lowestRms.rms + Math.min(policy.maxRmsTradeoff, (1 - policy.minImprovement) * improvement);
  const lowerBoost = includingOff.filter(fit => fit.rms <= ceiling + 1e-9).sort(byPeak)[0];
  const savesEnough = lowestRms.peak - lowerBoost.peak >= policy.minBoostSaving - 1e-9;
  return {
    ceiling,
    lowerBoost,
    choices: {
      recommended: savesEnough ? lowerBoost : lowestRms,
      lowestRms,
      lowestPeak: [...candidates].sort(byPeak)[0] ?? off,
      lowestCombined: [...includingOff].sort(byCombined)[0],
    },
  };
}

function lowerPeak(initial: ChannelMatchPresetScore, score: ReturnType<typeof makeScorer>,
  difference: number[], ceiling: number, fits: (candidate: ChannelMatchPresetScore) => boolean, rate: number) {
  let best = initial;
  for (let pass = 0; pass < 2; pass++) {
    const previous = best;
    const { filters, preampDb: trim } = previous.preset.channels[0];
    const indices = filters.map((filter, index) => ({ index, gain: Math.abs(filter.gain) }))
      .sort((a, b) => b.gain - a.gain).slice(0, 5);
    for (const { index } of indices) {
      for (const factor of [.55, .8]) {
        const trial = filters.map((filter, i) => i === index ? { ...filter, gain: filter.gain * factor } : filter);
        const first = score(stereo(trial, trim));
        const left = first.preset.channels[0];
        const response = filterResponse(left.filters, rate);
        const levelError = mean(rmsGrid.map((hz, i) => difference[i] - 2 * (left.preampDb + response(hz))));
        const retuned = score(stereo(trial, trim + levelError / 2));
        for (const candidate of [first, retuned]) {
          if (candidate.rms <= ceiling && fits(candidate) && byPeak(candidate, best) < 0) best = candidate;
        }
      }
    }
    if (best === previous) break;
  }
  return best;
}

function withHeadroom(candidate: ChannelMatchPresetScore, device: boolean): ChannelMatchPresetScore {
  if (candidate.peak === 0) return candidate;
  const [left, right] = candidate.preset.channels;
  // The platform allocator checks final headroom, including Main EQ when
  // present. Standalone TXT also needs its own common attenuation.
  const common = Math.ceil((device ? candidate.peak + .5
    : Math.max(left.preampDb + peakBoost(left.filters), right.preampDb + peakBoost(right.filters)) + 1.5) * 10) / 10;
  if (device) {
    const leftDb = Math.floor((left.preampDb - common) * 10 + 1e-8) / 10;
    const rightDb = +(leftDb - (left.preampDb - right.preampDb)).toFixed(1);
    return { ...candidate, preset: { channels: [{ ...left, preampDb: leftDb }, { ...right, preampDb: rightDb }] } };
  }
  return { ...candidate, preset: { channels: [left, right].map(channel => ({
    ...channel, preampDb: +(channel.preampDb - common).toFixed(3),
  })) as ChannelMatchPreset["channels"] } };
}

/**
 * The most a match may move each ear above 10 kHz without needing more headroom than the main EQ and the match below 10 kHz
 * already do. One ear gets the main EQ plus the match and the other gets it minus the match, so only the size counts.
 */
function highsWithinRoom(halfDifference: (hz: number) => number, mainGain: (hz: number) => number) {
  const main = peakGrid.map(hz => mainGain(hz));
  const used = Math.max(...main, ...peakGrid.map((hz, i) => hz >= 20 && hz <= CHANNEL_MATCH_RMS_TOP_HZ ? main[i] + Math.abs(halfDifference(hz)) : -Infinity));
  const held = (hz: number) => {
    const wanted = halfDifference(hz);
    return hz <= CHANNEL_MATCH_RMS_TOP_HZ ? wanted : Math.sign(wanted) * Math.min(Math.abs(wanted), Math.max(0, used - mainGain(hz)));
  };
  return peakGrid.some(hz => held(hz) !== halfDifference(hz)) ? held : undefined;
}

/**
 * Fit the available budgets together for one sample rate, retaining simpler candidates at larger limits.
 * `wanted` replaces the measured half difference as the goal.
 */
export function rankAutomaticChannelMatches(match: ChannelMatch, requested: number[], device = false, rate = 48_000, wanted?: (hz: number) => number) {
  const { leftPoints, rightPoints, leftLevelDb = 0, rightLevelDb = 0 } = match;
  if (!leftPoints || !rightPoints) throw new Error("AutoMatch needs paired Left and Right responses.");
  const left = interpolate(leftPoints), right = interpolate(rightPoints);
  const halfDifference = wanted ?? ((hz: number) => (right(hz) + rightLevelDb - left(hz) - leftLevelDb) / 2);
  if (Math.abs(halfDifference(1000)) >= 40) throw new Error("This match needs more level correction than the TXT format supports. Download the FIR WAV instead.");
  const budgets = [...new Set([...requested, ...[1, 3, 5, 10, 15, 20].filter(bands => bands < Math.max(...requested))])]
    .sort((a, b) => a - b);
  const difference = rmsGrid.map(hz => 2 * halfDifference(hz));
  const score = makeScorer(difference, device, rate);
  const off = score(stereo([], 0));
  const prototype = fitMatchCandidates(halfDifference, budgets, rate);
  const limit = device ? 24 : 40;
  const fits = (candidate: ChannelMatchPresetScore) =>
    Math.abs(candidate.preset.channels[0].preampDb) + candidate.peak + (device ? .65 : 1.5) <= limit;
  const correction: Point[] = Array.from({ length: 241 }, (_, i) => {
    const hz = 20 * 1000 ** (i / 240);
    return [hz, Math.max(-40, Math.min(40, halfDifference(hz)))];
  });
  const prototypeScores = new Map([...prototype].map(([budget, presets]) => [budget, presets.map(score).filter(fits)]));
  const legacyScores = new Map<number, ChannelMatchPresetScore>();
  for (const bands of requested) {
    if (!bands || off.rms <= 0 || legacyScores.has(bands)) continue;
    const legacy = finalizeVariant([[20, 0], [20000, 0]], correction, bands, "precise", "close", "1khz", rate);
    const previous = score(stereo(legacy.filters.map(filter => ({ ...filter, type: "PK" })), halfDifference(1000)));
    if (fits(previous)) legacyScores.set(bands, previous);
  }
  let reference: Map<number, ChannelMatchRankings> | undefined;
  let widebandReference: ChannelMatchRankings | undefined;
  function rankForPolicy(policy: typeof accuracyFirstPolicy): Map<number, ChannelMatchRankings> {
    const retained = [...prototypeScores.get(0)!];
    const results = new Map<number, ChannelMatchRankings>();
    for (const bands of budgets) {
      if (bands) retained.push(...prototypeScores.get(bands)!);
      if (!requested.includes(bands)) continue;
      const previous = legacyScores.get(bands);
      if (previous) retained.push(previous);
      const initial = selectChannelMatchCandidates(retained, off, policy);
      const refined = lowerPeak(initial.lowerBoost, score, difference, initial.ceiling, fits, rate);
      if (refined !== initial.lowerBoost) retained.push(refined);
      // Finalize only the four winners. For general TXT the more detailed
      // peak scan can occasionally disqualify a near-limit candidate.
      const finalized = new Map<ChannelMatchPresetScore, ChannelMatchPresetScore>();
      let choices = selectChannelMatchCandidates(retained, off, policy).choices;
      for (;;) {
        const invalid = new Set<ChannelMatchPresetScore>();
        for (const candidate of Object.values(choices)) {
          if (!finalized.has(candidate)) finalized.set(candidate, withHeadroom(candidate, device));
          if (finalized.get(candidate)!.preset.channels.some(channel => Math.abs(channel.preampDb) > limit)) invalid.add(candidate);
        }
        if (!invalid.size) break;
        for (let i = retained.length - 1; i >= 0; i--) if (invalid.has(retained[i])) retained.splice(i, 1);
        choices = selectChannelMatchCandidates(retained, off, policy).choices;
      }
      for (const key of Object.keys(choices) as ChannelMatchPriority[]) choices[key] = finalized.get(choices[key])!;
      const ceiling = choices.lowestRms.rms + policy.maxRmsTradeoff;
      const seen = new Set<string>();
      const stackCandidates = [off, ...retained].filter(candidate => candidate.rms <= ceiling + 1e-9)
        .map(candidate => finalized.get(candidate) ?? withHeadroom(candidate, device))
        .filter(candidate => {
          const key = JSON.stringify(candidate.preset);
          if (seen.has(key) || candidate.preset.channels.some(channel => Math.abs(channel.preampDb) > limit)) return false;
          seen.add(key);
          return true;
        });
      const withinBudget = [...retained];
      function refineStack(closest: ChannelMatchPresetScore, maxRms: number) {
        const [left, right] = closest.preset.channels;
        const trim = (left.preampDb - right.preampDb) / 2;
        const refinements: ChannelMatchPresetScore[] = [];
        // Start another search from a low-boost fit. This can find a different
        // filter shape from the single-filter reductions around the closest fit.
        const searchCeiling = closest.rms + Math.min(0.15, 0.2 * Math.max(0, off.rms - closest.rms));
        const lowBoostSeed = [off, ...withinBudget].filter(candidate => candidate.rms <= searchCeiling).sort(byPeak)[0];
        if (lowBoostSeed) {
          const lowBoost = lowerPeak(lowBoostSeed, score, difference, searchCeiling, fits, rate);
          if (lowBoost.rms <= maxRms + 1e-9) {
            const ready = withHeadroom(lowBoost, device);
            if (ready.preset.channels.every(channel => Math.abs(channel.preampDb) <= limit)) refinements.push(ready);
          }
        }
        for (const [index, filter] of left.filters.entries()) {
          if (Math.abs(filter.gain) < policy.minBoostSaving) continue;
          for (const ratio of [0.8, 0.55, 0.3, 0]) {
            const filters = left.filters.map((item, i) => i === index ? { ...item, gain: item.gain * ratio } : item);
            const shape = filterResponse(filters, rate);
            const correctedTrim = mean(rmsGrid.map((hz, i) => difference[i] / 2 - shape(hz)));
            for (const candidate of [score(stereo(filters, trim)), score(stereo(filters, correctedTrim))]) {
              if (candidate.rms > maxRms + 1e-9 || !fits(candidate)) continue;
              const ready = withHeadroom(candidate, device);
              const key = JSON.stringify(ready.preset);
              if (!seen.has(key) && ready.preset.channels.every(channel => Math.abs(channel.preampDb) <= limit)) {
                // Do not mutate the original pool. The same ranking can serve several Main EQs.
                refinements.push(ready);
              }
            }
          }
        }
        return refinements;
      }
      results.set(bands, {
        beforeRms: off.rms, stackCandidates, refineStack, choices,
        attenuationReference: policy === accuracyFirstPolicy ? () => {
          reference ??= rankForPolicy(attenuationReferencePolicy);
          return reference.get(bands)!;
        } : undefined,
        widebandGuard: policy === accuracyFirstPolicy && bands > CHANNEL_MATCH_WIDEBAND_REFERENCE_BANDS ? {
          match,
          reference: () => {
            // Fit this budget independently, just as Quick AutoEQ does when the
            // listener selects the three-band limit.
            widebandReference ??= rankAutomaticChannelMatches(match, [CHANNEL_MATCH_WIDEBAND_REFERENCE_BANDS], device, rate)
              .get(CHANNEL_MATCH_WIDEBAND_REFERENCE_BANDS)!;
            return widebandReference;
          },
        } : undefined,
        heldHighs: policy === accuracyFirstPolicy && !wanted ? {
          match,
          beside: mainGain => {
            const held = highsWithinRoom(halfDifference, mainGain);
            return held && rankAutomaticChannelMatches(match, [bands], device, rate, held).get(bands);
          },
        } : undefined,
      });
    }
    return results;
  }
  return rankForPolicy(accuracyFirstPolicy);
}
