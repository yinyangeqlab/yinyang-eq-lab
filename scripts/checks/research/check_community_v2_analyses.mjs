// Registered private v2 analyses (handoff 2026-12-11, phase 3) against hand-calculated synthetic fixtures.
// Every expected number below is worked out by hand in the comment beside it. No participant data.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function load(file, deps = {}) { const exports = {}; vm.runInNewContext(ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, require: n => { assert.ok(n in deps, n); return deps[n]; } }); return exports; }
const rig = load('site/lib/reference-rig.ts'), method = load('site/lib/community-method.ts'), estimator = load('site/lib/community-estimator.ts');
const v2 = load('site/lib/community-v2-analyses.ts', { '@/lib/community-estimator': estimator, '@/lib/community-method': method, '@/lib/reference-rig': rig });
const same = (a, b, msg) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, msg);
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-12, `${msg}: ${a} vs ${b}`);

// Curves for a 711 in-ear listener. Rig labels go through the real rig table: "IEC 711" is an alias of 711.
// m1: ie/711 (Matching, Matching) · m2: ie/unknown (Matching, Unlabelled) · u1: no type/"IEC 711" (Unlabelled, Matching) · o1: oe/5128 (Other, Other)
const curves = [{ id: 'm1', type: 'ie', rig: rig.referenceRig('711') }, { id: 'm2', type: 'ie', rig: rig.referenceRig('') }, { id: 'u1', type: null, rig: rig.referenceRig('IEC 711') }, { id: 'o1', type: 'oe', rig: rig.referenceRig('B&K 5128') }];
const ids = curves.map(c => c.id), pairs = []; for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) pairs.push([ids[a], ids[b]]);
const pairIndex = (a, b) => pairs.findIndex(p => p.includes(a) && p.includes(b));
let serial = 0;
const t = (a, b, result, extra = {}) => ({ id: 't' + serial++, pairIndex: pairIndex(a, b), probability: 1 / 6, a, b, result, ...extra });
const block = (subject, trials, createdAt = 1000) => ({ id: 'b-' + subject + '-' + serial++, subject, createdAt, trials: trials.map((x, i) => ({ ...x, ordinal: i, answeredAt: x.result === null ? null : createdAt + i + 1 })) });
const rep = (n, f) => Array.from({ length: n }, f);
const catalog = (id, month, listenerRig, blocks, extra = {}) => ({ id, method: method.COMMUNITY_METHOD, month, listenerType: 'ie', listenerRig, curves, blocks, ...extra });

// Classes, including the alias and the difference between an unlabelled curve and an unknown listener rig.
const cat = { listenerType: 'ie', listenerRig: '711' };
same(curves.map(c => v2.curveClass(c, cat, 'type')), ['matching', 'matching', 'unlabelled', 'other']);
same(curves.map(c => v2.curveClass(c, cat, 'rig')), ['matching', 'unlabelled', 'matching', 'other'], 'IEC 711 is the 711 rig; an empty label is unlabelled');
same([v2.pairClass('matching', 'unlabelled'), v2.pairClass('other', 'matching'), v2.pairClass('other', 'other')], ['matched', 'mixed', 'both-other']);
same(v2.parsePeriod('2026-12 · 711 · unrestricted-targets-v2'), { month: '2026-12', rig: '711' });
same(v2.parsePeriod('2026-12 · unknown · unrestricted-targets-v2'), { month: '2026-12', rig: 'unknown' });

// Account X: 9 × (m1 beats m2) and 1 × (m1 beats o1): Other wins 0/1.
// Account Y: 1 × (m2 ties u1) and 9 × (o1 beats u1): Other wins 9/9.
const X = block('x', [...rep(9, () => t('m1', 'm2', 'a')), t('m1', 'o1', 'a')]);
const Y = block('y', [t('m2', 'u1', 'tie'), ...rep(9, () => t('u1', 'o1', 'b'))]);
const dec = catalog('c-dec', '2026-12', '711', [X, Y]);

// Secondary A by type: K_m = 3 (m1, m2, u1). X has m = 9: m1 gets 9 × (3/2)·1/9 = 1.5. Y has m = 1: m2 and u1 get (3/2)·0.5 = 0.75 each.
// Averaged over the two accounts: m1 0.75, m2 0.375, u1 0.375 (sum 1.5 = K_m/2).
const aType = v2.matchedAnalysis(dec, 'type');
assert.equal(aType.matchedCurves, 3); assert.equal(aType.contributingAccounts, 2); assert.equal(aType.zeroMatchedBlocks, 0); assert.equal(aType.ties, 1);
close(aType.rows.find(r => r.id === 'm1').score, 0.75, 'm1'); close(aType.rows.find(r => r.id === 'm2').score, 0.375, 'm2'); close(aType.rows.find(r => r.id === 'u1').score, 0.375, 'u1');
assert.ok(!aType.rows.some(r => r.id === 'o1'), 'Other curves are not in the matched estimand');
const radius = 1.5 * Math.sqrt(Math.log(2 * 3 / 0.05) / (2 * 2)); close(aType.rows[0].upper, Math.min(1, 0.75 + radius), 'simultaneous bound');
assert.equal(aType.state, 'inconclusive');

// Secondary B by type: per-account shares 0/1 = 0 and 9/9 = 1, averaged equally: 50% (pooling trials would say 90%).
const bType = v2.mixedShare([dec], 'ie', 'type');
assert.equal(bType.accounts, 2); assert.equal(bType.mixedPairs, 10); close(bType.otherShare, 0.5, 'one account 9/9, another 0/1 -> 50%');
close(bType.upper95, 0.5 + Math.sqrt(Math.log(20) / 4), 'one-sided upper bound mean + sqrt(ln 20 / 2n)');
console.log('PASS hand-calculated A (0.75 / 0.375 / 0.375) and B (9/9 and 0/1 average to 50%), aliases and class rules.');

// Unequal activity across months: Y answers 10 more mixed pairs in January, all ties (Other 0.5 each).
// Y's share = (9·1 + 10·0.5) / 19 = 14/19. X's share = 0. Mean over the two accounts = 7/19. Months pool for B only.
const jan = catalog('c-jan', '2027-01', '711', [block('y', rep(10, () => t('u1', 'o1', 'tie')))]);
const pooled = v2.mixedShare([dec, jan], 'ie', 'type');
assert.equal(pooled.accounts, 2, 'Accounts, not blocks, are the units'); close(pooled.otherShare, 7 / 19, 'unequal activity across months'); assert.equal(pooled.ties, 10);
// Primary and A stay per catalog: January's single block gives its own A with m = 0 matched pairs.
const aJan = v2.matchedAnalysis(jan, 'type');
assert.equal(aJan.zeroMatchedBlocks, 1); assert.equal(aJan.contributingAccounts, 0); assert.equal(aJan.state, 'insufficient-evidence'); assert.ok(aJan.rows.every(r => r.score === null));

// Unknown listener rig: kept in primary and type analyses, left out of rig comparisons and counted.
const unknown = catalog('c-unknown', '2026-12', 'unknown', [block('z', rep(10, () => t('m1', 'o1', 'b')))]);
close(v2.mixedShare([dec, jan, unknown], 'ie', 'type').otherShare, (0 + 14 / 19 + 1) / 3, 'unknown-rig listeners stay in the type share');
close(v2.mixedShare([dec, jan, unknown], 'ie', 'rig').otherShare, 7 / 19, 'unknown-rig listeners are left out of the rig share');
// Rig A for December: rig classes m1 M, m2 U, u1 M (alias), o1 O. Same pair classes as type here, so the same numbers.
close(v2.matchedAnalysis(dec, 'rig').rows.find(r => r.id === 'm1').score, 0.75, 'rig A');
const report = v2.v2Report([dec, jan, unknown, { ...catalog('c-v1', '2026-11', '711', [block('v1', rep(10, () => t('m1', 'm2', 'a')))]), method: 'uniform-reference-fixed10-v1' }], 10 ** 13);
assert.equal(report.excludedOtherMethodCatalogs, 1, 'v1 is never pooled with v2'); assert.equal(report.catalogs.length, 3); assert.equal(report.unknownListenerRigCatalogs, 1);
assert.equal(report.catalogs.find(c => c.id === 'c-unknown').matchedByRig, null); assert.ok(report.catalogs.find(c => c.id === 'c-unknown').primary.rows.every(r => r.rigClass === null));
assert.equal(report.catalogs.find(c => c.id === 'c-dec').primary.rows.find(r => r.id === 'u1').typeClass, 'unlabelled', 'Primary keeps every curve and shows its class');
assert.equal(report.catalogs.find(c => c.id === 'c-dec').primary.rows.length, 4); assert.equal(report.publicReady, false);
assert.equal(report.types.find(x => x.listenerType === 'oe').mixedByType.state, 'insufficient-evidence', 'Empty group: insufficient evidence');
assert.equal(report.types.find(x => x.listenerType === 'oe').mixedByType.otherShare, null);
console.log('PASS unequal activity across months (7/19), zero-m blocks, unknown listener rigs vs unlabelled curves, v1 excluded, empty groups.');

// Skips, missing answers and resumption. S has one skip; R stopped after three answers; W is complete with a both-other pair... (none here: one Other curve).
serial = 1000;
const S = block('s', [...rep(9, () => t('m1', 'm2', 'a')), t('m1', 'o1', 'skip')]);
const R = block('r', [t('m1', 'o1', 'a'), t('m2', 'u1', 'b'), t('m1', 'm2', 'tie'), ...rep(7, () => t('m1', 'm2', null))]);
const withGaps = catalog('c-gaps', '2026-12', '711', [X, Y, S, R]);
const aGaps = v2.matchedAnalysis(withGaps, 'type');
assert.equal(aGaps.contributingAccounts, 2, 'A skip or a missing answer removes the whole block from scoring');
close(aGaps.rows.find(r => r.id === 'm1').score, 0.75, 'scores unchanged by excluded blocks');
assert.equal(v2.mixedShare([withGaps], 'ie', 'type').accounts, 2);
const done = v2.completion([withGaps]);
same([done.assignedBlocks, done.finishedBlocks, done.scoreableBlocks, done.finishedWithSkipBlocks, done.incompleteBlocks, done.malformedBlocks, done.reconciles], [4, 3, 2, 1, 1, 0, true], 'S finished with a skip: finished but not scoreable');
same(done.rates, { finished: 3 / 4, scoreable: 2 / 4, incomplete: 1 / 4 }, 'Rates over assigned eligible blocks');
same(done.skips, { answers: 1, ofAnswers: 33, blocksWithSkip: 1, ofAssignedBlocks: 4, inFinishedBlocks: 1, inIncompleteBlocks: 0 }, '10 + 10 + 10 (one skip) + 3 answers');
assert.equal(v2.blockStatus(block('m', [t('m1', 'm2', 'a')])), 'incomplete', 'r3: fewer than ten rows means rows are missing, so the block is unfinished (shared with the primary result)');
assert.equal(v2.blockStatus(block('m11', rep(11, () => t('m1', 'm2', 'a')))), 'malformed', 'More than ten rows with none open is counted, never scored');
assert.equal(v2.blockStatus(block('mx', rep(10, () => t('m1', 'm2', 'other')))), 'malformed', 'A result the answer route never writes is malformed, not a skip');
same(done.skipsByPairClass.type, { matched: 0, mixed: 1, 'both-other': 0 }, 'Explicit skips by pair class');
same(done.unchangedFirstOpenPositionSinceCutoff, { 3: 1 }, 'Only the first open position is reported');
assert.equal(done.stopRate.available, false, 'Stop rates stay unavailable');
// Cutoff: R's later answers do not exist before the cutoff; a block created after it is not assigned yet.
const late = block('late', rep(10, () => t('m1', 'm2', 'a')), 5000);
const cut = v2.completion(v2.atCutoff([catalog('c-cut', '2026-12', '711', [R, late])], R.createdAt + 2));
same([cut.assignedBlocks, cut.skips.ofAnswers, cut.incompleteBlocks], [1, 2, 1], 'At the cutoff R has two answers, and the later block is not counted');
same([cut.openAtCutoffFirstPosition, cut.unchangedFirstOpenPositionSinceCutoff, cut.unfinishedAtCutoffAnsweredSince], [{ 2: 1 }, {}, 1], 'r3: R was open at position 2 at the cutoff, but its third answer was recorded since, so it is not counted as unchanged');
// Zero denominators.
const empty = v2.completion([]); same([empty.assignedBlocks, empty.reconciles], [0, true]);
const noSplit = v2.recruitmentSplits([]); assert.ok(noSplit.changes.every(c => c.before.finishedRate === null && c.before.scoreableRate === null && c.after.skipRate === null && c.after.blockSkipRate === null), 'Empty denominators give no rate');
console.log('PASS skips and missing answers exclude whole blocks, reconciliation, skips by pair class, resumption position, cutoff, zero denominators, stop rate unavailable.');

// Recruitment changes: dated changes split before/after with denominators; an unknown date is flagged and never guessed.
const live = Date.parse('2026-12-09T12:04:02Z');
const before = block('before', rep(10, () => t('m1', 'm2', 'a')), live - 1), after = block('after', [...rep(9, () => t('m1', 'm2', 'a')), t('m1', 'm2', 'skip')], live);
const splits = v2.recruitmentSplits([catalog('c-r', '2026-12', '711', [before, after])], [...v2.RECRUITMENT_CHANGES, { key: 'post', label: 'Outside post', liveAt: null, source: 'not recorded' }]);
const picks = splits.changes.find(c => c.key === 'picks');
same([picks.before.assignedBlocks, picks.before.finishedRate, picks.before.scoreableRate, picks.after.assignedBlocks, picks.after.finishedRate, picks.after.scoreableRate, picks.after.answers, picks.after.skipRate, picks.after.blockSkipRate], [1, 1, 1, 1, 1, 0, 10, 0.1, 1], 'The block after the change finished with one skip: finished, not scoreable');
assert.equal(picks.after.stopRate, null); assert.equal(splits.changes.find(c => c.key === 'post').dateUnknown, true);
assert.match(splits.note, /No causal claim/); assert.ok(v2.RECRUITMENT_CHANGES.every(c => c.liveAt === '2026-12-09T12:04:02Z'), 'The four in-app changes share one release');
console.log('PASS recruitment changes: dated before/after rates with denominators, unknown dates flagged, no causal claims.');

// Declared trigger: >= 50 complete blocks and an upper bound strictly below 0.30. It only flags an owner decision.
assert.equal(v2.filterTrigger(50, 0.3, 'type').met, false, 'The bound must be strictly below 0.30');
assert.equal(v2.filterTrigger(50, 0.2999999, 'type').met, true);
assert.equal(v2.filterTrigger(49, 0, 'type').met, false); assert.equal(v2.filterTrigger(50, null, 'type').met, false);
assert.equal(v2.filterTrigger(50, 0.1, 'type', false).met, null, 'Partial coverage gives no decision'); assert.equal(v2.filterTrigger(50, 0.1, 'type', false).decision, 'unavailable');
assert.equal(v2.filterTrigger(50, 0.1, 'type').decision, 'met'); assert.equal(v2.filterTrigger(50, 0.3, 'type').decision, 'not-met');
assert.match(v2.filterTrigger(50, 0.1, 'rig').note, /rig labels/); assert.match(v2.filterTrigger(50, 0.1, 'type').note, /new method version/);
const many = n => catalog('c-many', '2026-12', '711', Array.from({ length: n }, (_, i) => block('acct' + i, [...rep(9, () => t('m1', 'm2', 'a')), t('m1', 'o1', 'a')])));
const at50 = v2.v2Report([many(50)], 10 ** 13).types.find(x => x.listenerType === 'ie'), at49 = v2.v2Report([many(49)], 10 ** 13).types.find(x => x.listenerType === 'ie');
close(at50.mixedByType.upper95, Math.sqrt(Math.log(20) / 100), 'upper bound with 50 accounts at mean 0');
assert.equal(at50.typeTrigger.met, true, '50 complete blocks, upper ~0.173: flagged for the owner'); assert.equal(at49.typeTrigger.met, false, '49 complete blocks: not flagged');
const partial = v2.v2Report([many(50)], 10 ** 13, [{ listenerType: 'ie', kind: 'operational' }]);
const partialIe = partial.types.find(x => x.listenerType === 'ie'), partialOe = partial.types.find(x => x.listenerType === 'oe');
assert.equal(partialIe.typeTrigger.met, null, 'An omitted in-ear catalog blocks the in-ear decision'); assert.equal(partialIe.mixedByType.otherShare, null); assert.equal(partialIe.completeBlocks, null);
assert.equal(partialOe.typeTrigger.decision, 'not-met', 'Over-ear is unaffected by an in-ear omission');
assert.equal(partial.completion.available, false); assert.equal(partial.recruitment.available, false); assert.equal(partial.coverage.complete, false);
assert.equal(partial.catalogs[0].primary.completeBlocks, 50, 'Per-catalog diagnostics are kept');
const protocolOnly = v2.v2Report([many(50)], 10 ** 13, [{ listenerType: 'ie', kind: 'protocol' }]);
assert.equal(protocolOnly.types.find(x => x.listenerType === 'ie').typeTrigger.met, true, 'A protocol exclusion does not block the decision'); assert.equal(protocolOnly.coverage.protocolExclusions, 1);
console.log('PASS declared trigger: 49 vs 50 complete blocks, strict 0.30 cutoff, owner-decision note only, no decision with partial coverage.');
