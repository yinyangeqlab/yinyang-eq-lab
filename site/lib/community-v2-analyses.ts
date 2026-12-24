// Registered private analyses for Community reference checks, method uniform-reference-fixed10-v2
// (docs/research/COMMUNITY_VALIDATION_PROTOCOL_V2_2026-12-04.md with Amendment 1; handoff 2026-12-11, phase 3).
// Pure and dependency-light so offline fixtures reproduce the owner report exactly. Private only: nothing here is
// public, and nothing here changes the method. Version 1 catalogs are never pooled with version 2.
import { BLOCK_ROUNDS, blockCounts, blockStatus as sharedBlockStatus, boundedInterval, communityEstimate, isScoreable, uncertaintyStates, type BlockStatus as SharedBlockStatus } from "@/lib/community-estimator";
import { COMMUNITY_METHOD } from "@/lib/community-method";
import { UNKNOWN_RIG } from "@/lib/reference-rig";

export type V2Result = "a" | "b" | "tie" | "skip" | null;
export type V2Trial = {
  id: string;
  pairIndex: number;
  probability: number;
  a: string;
  b: string;
  result: V2Result;
  ordinal?: number;
  answeredAt?: number | null;
  answeredAfterCutoff?: boolean
};
export type V2Block = { id: string; subject: string; createdAt: number; trials: V2Trial[] };
/** A curve's frozen labels. `type` null means no type label; `rig` is the rig-table name, UNKNOWN_RIG when unlabelled. */
export type V2Curve = { id: string; type: "ie" | "oe" | null; rig: string };
export type V2Catalog = {
  id: string;
  method: string;
  month: string;
  listenerType: "ie" | "oe";
  listenerRig: string;
  curves: V2Curve[];
  blocks: V2Block[]
};
export type CurveClass = "matching" | "unlabelled" | "other";
export type PairClass = "matched" | "mixed" | "both-other";
type Axis = "type" | "rig";

export const ROUNDS = BLOCK_ROUNDS;
export const ALPHA = 0.05;
/** Declared trigger (v2 plan): at least 50 complete blocks for the listener type, and an upper bound strictly below 0.30. */
export const TRIGGER_MIN_BLOCKS = 50;
export const TRIGGER_UPPER = 0.3;

/** Catalog period is "YYYY-MM · rig · unrestricted-targets-v2" (site/lib/community-reference.ts). */
export function parsePeriod(period: string) {
  const parts = period.split(" · ");
  return { month: parts[0] ?? "", rig: parts.slice(1, -1).join(" · ") || UNKNOWN_RIG };
}

export function curveClass(curve: V2Curve, catalog: Pick<V2Catalog, "listenerType" | "listenerRig">, axis: Axis): CurveClass {
  if (axis === "type") return curve.type === null ? "unlabelled" : curve.type === catalog.listenerType ? "matching" : "other";
  return curve.rig === UNKNOWN_RIG ? "unlabelled" : curve.rig === catalog.listenerRig ? "matching" : "other";
}

export function pairClass(a: CurveClass, b: CurveClass): PairClass {
  const others = Number(a === "other") + Number(b === "other");
  return others === 0 ? "matched" : others === 1 ? "mixed" : "both-other";
}

/** Exactly ten valid A/B/tie answers (the registered rule). A skip or a missing answer removes the whole block from scoring. */
export const scoreable = (block: V2Block) => isScoreable(block);
const scoreOfA = (result: V2Result) => (result === "tie" ? 0.5 : result === "a" ? 1 : 0);

function classes(catalog: V2Catalog, axis: Axis) {
  return new Map(catalog.curves.map(c => [c.id, curveClass(c, catalog, axis)]));
}
function requireOneBlockPerAccount(blocks: readonly V2Block[]) {
  if (new Set(blocks.map(b => b.subject)).size !== blocks.length) throw Error("Linked accounts must have one block per catalog");
}

/** Primary: the unchanged full-catalog estimand, with each curve's type and rig class shown beside it. */
export function primaryAnalysis(catalog: V2Catalog) {
  const estimate = communityEstimate(catalog.curves.map(c => c.id), catalog.blocks);
  const type = classes(catalog, "type"), rig = classes(catalog, "rig");
  return {
    ...estimate,
    rows: estimate.rows.map(row => ({
      ...row,
      typeClass: type.get(row.id)!,
      rigClass: catalog.listenerRig === UNKNOWN_RIG ? null : rig.get(row.id)!
    }))
  };
}

/**
 * Secondary A (and the A half of C): matched curves only. K_m counts Matching or Unlabelled curves. A block with
 * m ≥ 1 matched pairs contributes (K_m/2)·s/m per matched trial to each curve; zero-m blocks are counted, not scored.
 * Accounts that contribute are weighted equally, with the v1 simultaneous Hoeffding bound over the K_m curves.
 */
export function matchedAnalysis(catalog: V2Catalog, axis: Axis) {
  const cls = classes(catalog, axis);
  const ids = catalog.curves.filter(c => cls.get(c.id) !== "other").map(c => c.id);
  const k = ids.length, position = new Map(ids.map((id, i) => [id, i]));
  const complete = catalog.blocks.filter(scoreable);
  requireOneBlockPerAccount(complete);
  const vectors: number[][] = [];
  let zeroMatchedBlocks = 0, ties = 0;
  for (const block of complete) {
    const matched = block.trials.filter(t => pairClass(cls.get(t.a)!, cls.get(t.b)!) === "matched");
    if (!matched.length) { zeroMatchedBlocks++; continue; }
    const vector = ids.map(() => 0);
    for (const t of matched) {
      const s = scoreOfA(t.result);
      vector[position.get(t.a)!] += (k / 2) * s / matched.length;
      vector[position.get(t.b)!] += (k / 2) * (1 - s) / matched.length;
      if (t.result === "tie") ties++;
    }
    vectors.push(vector);
  }
  const n = vectors.length;
  const radius = n && k >= 2 ? (k / 2) * Math.sqrt(Math.log((2 * k) / ALPHA) / (2 * n)) : Infinity;
  const intervals = ids.map((_, i) => boundedInterval(n && k >= 2 ? vectors.reduce((sum, v) => sum + v[i], 0) / n : null, radius));
  const states = uncertaintyStates(intervals, radius);
  // Catalog-level state: the weakest row state, so an out-of-range row is never hidden behind a neutral summary.
  const order = [
    "insufficient-evidence",
    "out-of-range-estimate",
    "inconclusive",
    "comparison-indeterminate",
    "overlapping-uncertainty",
    "no-overlap"
  ];
  const state = k < 2 || n === 0 ? "insufficient-evidence" : order.find(s => states.includes(s as (typeof states)[number]))!;
  return {
    axis, matchedCurves: k, contributingAccounts: n, zeroMatchedBlocks, ties, state, radius: Number.isFinite(radius) ? radius : null,
    reason: k < 2 ? "Fewer than two Matching or Unlabelled curves." : n === 0 ? "No complete block has a matched pair." : null,
    rows: ids.map((id, i) => ({ id, class: cls.get(id)!, ...intervals[i], state: states[i] })),
  };
}

/**
 * Secondary B (and the B half of C): the share of mixed pairs won by the Other curve, for one listener type, pooled
 * over v2 months (and listener rigs) for this share only. Each linked account's share over its own mixed pairs is
 * averaged equally; ties count half and are reported separately. One-sided 95% upper bound mean + sqrt(ln(20)/(2n)).
 */
export function mixedShare(catalogs: readonly V2Catalog[], listenerType: "ie" | "oe", axis: Axis) {
  const perAccount = new Map<string, number[]>();
  let mixedPairs = 0, bothOtherPairs = 0, ties = 0;
  const used = catalogs.filter(c => c.listenerType === listenerType && (axis === "type" || c.listenerRig !== UNKNOWN_RIG));
  for (const catalog of used) {
    const cls = classes(catalog, axis);
    for (const block of catalog.blocks.filter(scoreable)) for (const t of block.trials) {
      const ca = cls.get(t.a)!, cb = cls.get(t.b)!, pc = pairClass(ca, cb);
      if (pc === "both-other") { bothOtherPairs++; continue; }
      if (pc !== "mixed") continue;
      mixedPairs++;
      if (t.result === "tie") ties++;
      const s = scoreOfA(t.result), other = ca === "other" ? s : 1 - s;
      perAccount.set(block.subject, [...(perAccount.get(block.subject) ?? []), other]);
    }
  }
  const shares = [...perAccount.values()].map(v => v.reduce((a, b) => a + b, 0) / v.length);
  const n = shares.length, mean = n ? shares.reduce((a, b) => a + b, 0) / n : null;
  return {
    axis,
    listenerType,
    catalogs: used.length,
    accounts: n,
    mixedPairs,
    ties,
    bothOtherPairs,
    otherShare: mean,
    upper95: mean === null ? null : mean + Math.sqrt(Math.log(20) / (2 * n)),
    state: n ? "estimated" : "insufficient-evidence"
  };
}

/** A pooled share that cannot be computed because in-scope catalogs were left out for operational reasons. */
export function unavailableShare(listenerType: "ie" | "oe", axis: Axis, omittedCatalogs: number) {
  return {
    axis,
    listenerType,
    catalogs: null,
    accounts: null,
    mixedPairs: null,
    ties: null,
    bothOtherPairs: null,
    otherShare: null,
    upper95: null,
    state: "analysis-limit" as const,
    omittedCatalogs,
    reason: "Some catalogs of this listener type exceeded the online analysis limits. A pooled share over the remaining catalogs could reverse the result, so none is given. Use a reviewed offline analysis."
  };
}

/**
 * The declared trigger only flags an owner decision; it never changes the method. It returns a decision only with
 * complete coverage: when in-scope catalogs were omitted for operational reasons, `met` is null and the decision is
 * "unavailable", never "not met" or "met" from a partial set.
 */
export function filterTrigger(completeBlocks: number | null, upper95: number | null, axis: Axis, coverageComplete = true) {
  if (!coverageComplete || completeBlocks === null) return {
    axis,
    completeBlocks,
    upper95: null,
    met: null,
    decision: "unavailable" as const,
    note: "No decision: some catalogs of this listener type were not analysed (operational limit). Keep version 2 and use a reviewed offline analysis."
  };
  const met = completeBlocks >= TRIGGER_MIN_BLOCKS && upper95 !== null && upper95 < TRIGGER_UPPER;
  return {
    axis, completeBlocks, upper95, met, decision: met ? "met" as const : "not-met" as const,
    note: met
      ? "Candidate for an owner decision only. Any filter needs a new method version with its own catalogs, starting at a month boundary, never pooled with v2."
        + (axis === "rig" ? " A rig filter also needs a review of how consistently the free-text rig labels are used." : "")
      : "Trigger not met: keep version 2.",
  };
}

/** An answer with no recorded time cannot be placed before or after a cutoff. The scheduler always records one. */
const undated = (t: V2Trial) => t.result !== null && t.answeredAt == null;
export const hasUndatedAnswer = (block: V2Block) => block.trials.some(undated);
/** Blocks that existed at the cutoff but are withheld because an answer has no recorded time. */
export function undatedBlocks(catalogs: readonly V2Catalog[], cutoff: number) {
  return catalogs.reduce((n, c) => n + c.blocks.filter(b => b.createdAt <= cutoff && hasUndatedAnswer(b)).length, 0);
}
/**
 * Keep only what existed at the cutoff (inclusive): blocks created by then and answers recorded by then. An answer
 * recorded later reads as unanswered and is marked `answeredAfterCutoff`. A block with an undated answer is withheld
 * entirely (count with undatedBlocks): it is neither scored nor reported as unfinished, because its
 * state at the cutoff is unknown. The SQL layer applies the same rule to every report (site/lib/community-pilot.ts).
 */
export function atCutoff(catalogs: readonly V2Catalog[], cutoff: number): V2Catalog[] {
  return catalogs.map(c => ({
    ...c,
    blocks: c.blocks.filter(b => b.createdAt <= cutoff && !hasUndatedAnswer(b)).map(b => ({
      ...b,
      trials: b.trials.map(t => (t.answeredAt != null && t.answeredAt > cutoff
        ? { ...t, result: null, answeredAt: null, answeredAfterCutoff: true }
        : t))
    }))
  }));
}

const emptyByClass = () => ({ matched: 0, mixed: 0, "both-other": 0 } as Record<PairClass, number>);

/** Where a block stands; the definitions are shared with the per-catalog primary result (community-estimator.ts). */
export type BlockStatus = SharedBlockStatus;
export const blockStatus = (block: V2Block): BlockStatus => sharedBlockStatus(block);

const rate = (count: number, of: number) => (of ? count / of : null);

/** Block and skip counts with their denominators, shared by the completion report and the recruitment splits. */
function tally(blocks: readonly V2Block[]) {
  const counts = blockCounts(blocks);
  let answers = 0, skipAnswers = 0, blocksWithSkip = 0, inFinished = 0, inIncomplete = 0;
  for (const block of blocks) {
    const skips = block.trials.filter(t => t.result === "skip").length;
    answers += block.trials.filter(t => t.result !== null).length;
    skipAnswers += skips;
    if (skips) blocksWithSkip++;
    if (blockStatus(block) === "incomplete") inIncomplete += skips; else inFinished += skips;
  }
  const assigned = blocks.length;
  return {
    ...counts,
    rates: {
      finished: rate(counts.finishedBlocks, assigned),
      scoreable: rate(counts.scoreableBlocks, assigned),
      incomplete: rate(counts.incompleteBlocks, assigned)
    },
    skips: {
      answers: skipAnswers,
      ofAnswers: answers,
      blocksWithSkip,
      ofAssignedBlocks: assigned,
      inFinishedBlocks: inFinished,
      inIncompleteBlocks: inIncomplete
    },
    reconciles: counts.scoreableBlocks + counts.finishedWithSkipBlocks + counts.incompleteBlocks + counts.malformedBlocks === assigned,
  };
}

/**
 * Completion and attrition at the cutoff, over the blocks still eligible (exclusions are reported separately).
 * Finished, scoreable and incomplete blocks each get a rate over assigned blocks; skips have explicit denominators.
 * All ten rows are assigned in advance, so only the first unanswered position is reported; later rows say nothing
 * about exposure or abandonment, and no stop rate is defined. The report describes where each unfinished block stood
 * at the cutoff and whether anything was answered since. It does not say whether the scheduler would resume a block:
 * the scheduler reads only the current month's catalog for a listener's rig and type (site/lib/community-reference.ts).
 */
export function completion(catalogs: readonly V2Catalog[]) {
  const skipsByType = emptyByClass(), skipsByRig = emptyByClass(), unchangedAt: Record<number, number> = {}, openAt: Record<number, number> = {};
  let rigUnknownSkips = 0, answeredSince = 0;
  for (const catalog of catalogs) {
    const type = classes(catalog, "type"), rig = classes(catalog, "rig");
    for (const block of catalog.blocks) {
      const ordered = [...block.trials].sort((x, y) => (x.ordinal ?? 0) - (y.ordinal ?? 0));
      for (const t of ordered) {
        if (t.result !== "skip") continue;
        skipsByType[pairClass(type.get(t.a)!, type.get(t.b)!)]++;
        if (catalog.listenerRig === UNKNOWN_RIG) rigUnknownSkips++;
        else skipsByRig[pairClass(rig.get(t.a)!, rig.get(t.b)!)]++;
      }
      const firstOpen = ordered.findIndex(t => t.result === null);
      if (firstOpen < 0) continue;
      openAt[firstOpen] = (openAt[firstOpen] ?? 0) + 1;
      // Descriptive only: was anything in this block answered after the cutoff?
      if (ordered.some(t => t.answeredAfterCutoff)) answeredSince++;
      else unchangedAt[firstOpen] = (unchangedAt[firstOpen] ?? 0) + 1;
    }
  }
  return {
    available: true as const,
    ...tally(catalogs.flatMap(c => c.blocks)),
    reconcileScope: "Over eligible blocks at the cutoff in the analysed catalogs only, after consent, moderation, recording, undated-answer and test-account exclusions, which are reported separately. Catalogs excluded by protocol or not examined are listed in catalogsNotScored and are not in these counts.",
    skipsByPairClass: { type: skipsByType, rig: skipsByRig, rigUnknownListener: rigUnknownSkips },
    openAtCutoffFirstPosition: openAt,
    unfinishedAtCutoffAnsweredSince: answeredSince,
    unchangedFirstOpenPositionSinceCutoff: unchangedAt,
    resumability: "openAtCutoffFirstPosition: where the first unanswered row was at the cutoff, for every unfinished block. unchangedFirstOpenPositionSinceCutoff: the same, for blocks with no answer recorded since the cutoff. Descriptive only: it does not say whether the scheduler would resume a block, because the scheduler reads only the current month's catalog for a listener's rig and type, and a block answered since the cutoff may still be open. Blocks with an undated answer are withheld and appear in neither.",
    stopRate: {
      available: false,
      reason: "No defensible definition of a stop is approved. Unanswered rows were assigned in advance and do not show exposure or abandonment."
    },
  };
}

export type RecruitmentChange = { key: string; label: string; liveAt: string | null; source: string };
/**
 * Amendment 1 recruitment changes and when each went live. A null date is unknown and is never guessed.
 * The four in-app changes shipped together, so their before/after splits are the same and cannot be told apart.
 */
export const RECRUITMENT_CHANGES: readonly RecruitmentChange[] = [
  {
    key: "picks",
    label: "Picks at the end of a block",
    liveAt: "2026-12-09T12:04:02Z",
    source: "update250 deployment verification (cfdfa16)"
  },
  {
    key: "turn-on-button",
    label: "“Turn on Community sharing” button on the Community page",
    liveAt: "2026-12-09T12:04:02Z",
    source: "update250 deployment verification (cfdfa16)"
  },
  {
    key: "result-invite",
    label: "Invite after Blind and Personal results",
    liveAt: "2026-12-09T12:04:02Z",
    source: "update250 deployment verification (cfdfa16)"
  },
  {
    key: "page-copy",
    label: "Rewritten Community page copy",
    liveAt: "2026-12-09T12:04:02Z",
    source: "update250 deployment verification (cfdfa16)"
  },
];
export const OUTSIDE_RECRUITMENT_POSTS: readonly RecruitmentChange[] = [];

/** Descriptive before/after rates with denominators. Not causal: other things changed at the same time. */
export function recruitmentSplits(catalogs: readonly V2Catalog[], changes: readonly RecruitmentChange[] = [...RECRUITMENT_CHANGES, ...OUTSIDE_RECRUITMENT_POSTS]) {
  const blocks = catalogs.flatMap(c => c.blocks);
  const side = (list: V2Block[]) => {
    const t = tally(list);
    return {
      assignedBlocks: t.assignedBlocks,
        finishedBlocks: t.finishedBlocks,
        finishedRate: t.rates.finished,
        scoreableBlocks: t.scoreableBlocks,
        scoreableRate: t.rates.scoreable,
        incompleteBlocks: t.incompleteBlocks,
        incompleteRate: t.rates.incomplete,
      answers: t.skips.ofAnswers,
        skippedAnswers: t.skips.answers,
        skipRate: rate(t.skips.answers, t.skips.ofAnswers),
        blocksWithSkip: t.skips.blocksWithSkip,
        blockSkipRate: rate(t.skips.blocksWithSkip, t.assignedBlocks),
        stopRate: null,
    };
  };
  return {
    available: true as const,
    scope: "Analysed catalogs only; catalogs excluded by protocol are listed in catalogsNotScored and are not in these counts.",
    note: "Descriptive only. Finished counts every block with all ten rows answered, skips included; scoreable excludes blocks with a skip. Rates are over assigned eligible blocks; skip rates are over answers and over blocks. Changes that went live together cannot be separated, and month, catalog and audience changes coincide with them. No causal claim.",
    outsidePostsRecorded: OUTSIDE_RECRUITMENT_POSTS.length,
    changes: changes.map(change => {
      const at = change.liveAt ? Date.parse(change.liveAt) : NaN;
      if (!Number.isFinite(at)) return { ...change, dateUnknown: true, before: null, after: null };
      return {
        ...change,
        dateUnknown: false,
        before: side(blocks.filter(b => b.createdAt < at)),
        after: side(blocks.filter(b => b.createdAt >= at))
      };
    }),
  };
}

/** A catalog the report could not analyse online. Operational omissions block pooled decisions; protocol ones don't. */
export type OmittedCatalog = { listenerType: "ie" | "oe"; kind: "operational" | "protocol" };

const partialCoverage = (omitted: number) => ({
  available: false as const,
  omittedCatalogs: omitted,
  reason: "Some catalogs exceeded the online analysis limits, so pooled totals would describe an unknown subset. Use a reviewed offline analysis."
});

/**
 * The full private v2 report at a stated cutoff. `omitted` lists catalogs the caller could not analyse. Operational
 * omissions (analysis limits) withhold every pooled output they could change: the shares and triggers for their
 * listener type, and the pooled completion and recruitment figures. Per-catalog diagnostics stay, scoped to their
 * catalog. Protocol exclusions (a catalog whose targets changed) follow the registered rule and are only listed.
 */
export function v2Report(all: readonly V2Catalog[], cutoff: number, omitted: readonly OmittedCatalog[] = []) {
  const current = all.filter(c => c.method === COMMUNITY_METHOD);
  const v2 = atCutoff(current, cutoff);
  const rigKnown = v2.filter(c => c.listenerRig !== UNKNOWN_RIG);
  const operational = omitted.filter(o => o.kind === "operational");
  const types = (["ie", "oe"] as const).map(listenerType => {
    const ofType = v2.filter(c => c.listenerType === listenerType);
    const missing = operational.filter(o => o.listenerType === listenerType).length;
    const covered = missing === 0;
    const completeBlocks = ofType.reduce((n, c) => n + c.blocks.filter(scoreable).length, 0);
    const rigCompleteBlocks = ofType.filter(c => c.listenerRig !== UNKNOWN_RIG).reduce((n, c) => n + c.blocks.filter(scoreable).length, 0);
    const typeShare = covered ? mixedShare(v2, listenerType, "type") : unavailableShare(listenerType, "type", missing);
    const rigShare = covered ? mixedShare(v2, listenerType, "rig") : unavailableShare(listenerType, "rig", missing);
    return {
      listenerType,
      catalogs: ofType.length,
      omittedCatalogs: missing,
      completeBlocks: covered ? completeBlocks : null,
      mixedByType: typeShare,
      mixedByRig: rigShare,
      typeTrigger: filterTrigger(covered ? completeBlocks : null, typeShare.upper95, "type", covered),
      rigTrigger: filterTrigger(covered ? rigCompleteBlocks : null, rigShare.upper95, "rig", covered)
    };
  });
  return {
    publicReady: false, method: COMMUNITY_METHOD, cutoff: new Date(cutoff).toISOString(),
    cutoffScope: "Evidence assigned and answered by the cutoff (inclusive) that is still eligible today: later withdrawals, erasures, moderation and target or recording changes also apply to earlier cutoffs. A catalog is in scope only if it has such evidence. Answers recorded after the cutoff read as unanswered; an unfinished block is reported with where it stood at the cutoff and whether anything was answered since, never with whether the scheduler would resume it.",
    cutoffPolicy: "With or without a cutoff, a block with an answer that has no recorded time is withheld and counted (undatedBlocksWithheld). Without a cutoff (the default owner report) every recorded answer counts and nothing is reported as open at a past time.",
    coverage: {
      complete: operational.length === 0,
      operationalOmissions: operational.length,
      protocolExclusions: omitted.length - operational.length
    },
    excludedOtherMethodCatalogs: all.length - current.length,
    unknownListenerRigCatalogs: v2.length - rigKnown.length,
    undatedBlocksWithheld: undatedBlocks(current, cutoff),
    catalogs: v2.map(c => ({
      id: c.id,
      month: c.month,
      listenerType: c.listenerType,
      listenerRig: c.listenerRig,
      primary: primaryAnalysis(c),
      matchedByType: matchedAnalysis(c, "type"),
      matchedByRig: c.listenerRig === UNKNOWN_RIG ? null : matchedAnalysis(c, "rig")
    })),
    types,
    completion: operational.length ? partialCoverage(operational.length) : completion(v2),
    recruitment: operational.length ? partialCoverage(operational.length) : recruitmentSplits(v2),
    limits: "Complete-block analyses under independent-account, fixed-horizon and no-selective-completion assumptions. Rig labels are free text; matching labels does not verify calibration. Unknown listener rigs stay in the primary and type analyses and are left out of rig comparisons; an unlabelled curve is a different thing from an unknown listener rig.",
  };
}
