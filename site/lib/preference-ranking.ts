/** Exploratory participant-balanced fractional Bradley–Terry score.
 * Gaussian prior N(1500, 350²); Laplace SD from the full inverse Hessian.
 * Ties score one half. Each participant group has total likelihood weight one,
 * shared across its distinct pairs; all repeats enter each pair mean.
 * Laplace ranges are conditional on this scoring model, never population CIs.
 * Participant groups are authenticated accounts when known, otherwise browsers.
 */
export type RankingTarget = { submittedBy?: string; id: string; name: string; creator: string };
export type RankingVote = { id: string; voterId: string; winnerId: string; loserId: string; result?: string | null; reliabilityWeight?: number | null };
export type CheckResult = { voterId: string; result: string };
export function checkReliability(correct: number, total: number) {
  const alpha = 2 + correct, beta = 2 + total - correct;
  return { mean: alpha / (alpha + beta), sd: Math.sqrt(alpha * beta / ((alpha + beta) ** 2 * (alpha + beta + 1))), checks: total };
}
export function listenerReliability(checks: CheckResult[]) {
  const counts = new Map<string, { correct: number; total: number }>();
  for (const check of checks) {
    const row = counts.get(check.voterId) ?? { correct: 0, total: 0 };
    row.total++; if (check.result === "tie") row.correct++;
    counts.set(check.voterId, row);
  }
  return new Map([...counts].map(([id, row]) => [id, checkReliability(row.correct, row.total)]));
}
const SCALE = 400 / Math.log(10), PRIOR_SD = 350, PRECISION = (SCALE / PRIOR_SD) ** 2;

// Factor the lower triangle in place. A row's leading zeros remain zero
// under Cholesky elimination, even when there is fill inside its profile.
function cholesky(lower: Float64Array[]) {
  const start = new Int32Array(lower.length);
  for (let i = 0; i < lower.length; i++) {
    const row = lower[i];
    let first = 0;
    while (first < i && row[first] === 0) first++;
    start[i] = first;
    for (let j = first; j <= i; j++) {
      const other = lower[j];
      let value = row[j];
      for (let k = Math.max(first, start[j]); k < j; k++) value -= row[k] * other[k];
      row[j] = i === j ? Math.sqrt(Math.max(value, 1e-12)) : value / other[j];
    }
  }
  return { lower, start };
}

// For diagonal entry i of the inverse, solve with RHS e_i. The prefix
// of the forward solution is zero and the backward solve can stop at i.
// Keep the original summation order for identical uncertainty estimates.
function solve({ lower, start }: ReturnType<typeof cholesky>, rhs: Float64Array, first = 0) {
  for (let i = first; i < lower.length; i++) {
    const row = lower[i];
    let value = rhs[i];
    for (let j = Math.max(first, start[i]); j < i; j++) value -= row[j] * rhs[j];
    rhs[i] = value / row[i];
  }
  for (let i = lower.length - 1; i >= first; i--) {
    let value = rhs[i];
    for (let j = i + 1; j < lower.length; j++) value -= lower[j][i] * rhs[j];
    rhs[i] = value / lower[i][i];
  }
  return rhs;
}
export type PairPreference = { a: number; b: number; score: number; weight: number };

export function fitPreferenceScores(n: number, observations: readonly PairPreference[]) {
  const x = Array(n).fill(0) as number[];
  function derivatives() {
    const gradient = x.map(value => value * PRECISION);
    const hessian = Array.from({ length: n }, (_, i) => new Float64Array(i + 1));
    for (let i = 0; i < n; i++) hessian[i][i] = PRECISION;
    for (const { a, b, score, weight } of observations) {
      const probability = 1 / (1 + Math.exp(-(x[a] - x[b])));
      const error = weight * (probability - score), information = weight * probability * (1 - probability);
      gradient[a] += error; gradient[b] -= error;
      hessian[a][a] += information; hessian[b][b] += information;
      if (a >= b) hessian[a][b] -= information;
      if (b >= a) hessian[b][a] -= information;
    }
    return { gradient, hessian };
  }
  function objective(at: number[]) {
    let value = at.reduce((sum, item) => sum + .5 * PRECISION * item * item, 0);
    for (const { a, b, score, weight } of observations) {
      const d = at[a] - at[b];
      value += weight * (Math.max(d, 0) + Math.log1p(Math.exp(-Math.abs(d))) - score * d);
    }
    return value;
  }
  let converged: Float64Array[] | undefined;
  for (let iteration = 0; iteration < 40 && n; iteration++) {
    const { gradient, hessian } = derivatives();
    if (Math.max(...gradient.map(Math.abs)) < 1e-8) { converged = hessian; break; }
    const step = solve(cholesky(hessian), Float64Array.from(gradient)), before = objective(x);
    let fraction = 1;
    while (fraction > 1e-8 && objective(x.map((value, i) => value - fraction * step[i])) > before) fraction /= 2;
    for (let i = 0; i < n; i++) x[i] -= fraction * step[i];
  }
  const lower = cholesky(converged ?? derivatives().hessian);
  const unit = new Float64Array(n);
  return x.map((value, i) => {
    unit.fill(0, i); unit[i] = 1;
    const sd = Math.sqrt(Math.max(0, solve(lower, unit, i)[i])) * SCALE;
    const rating = 1500 + value * SCALE;
    return { rating, sd, lower: rating - 1.96 * sd, upper: rating + 1.96 * sd };
  });
}

export function rankPreferences(targets: RankingTarget[], votes: RankingVote[]) {
  const validTargets=new Set(targets.map(t=>t.id));
  const involved=new Set(votes.filter(v=>v.winnerId!==v.loserId&&validTargets.has(v.winnerId)&&validTargets.has(v.loserId)).flatMap(v=>[v.winnerId,v.loserId]));
  const rows = targets.filter(t=>involved.has(t.id)).map(({ id, name, creator, submittedBy }) => ({ id, name, creator, ...(submittedBy ? {submittedBy}:{}), wins: 0, losses: 0, ties: 0, comparisons: 0, listeners: 0, effectiveComparisons: 0 }));
  const index = new Map(rows.map((target, i) => [target.id, i]));
  const listeners = rows.map(() => new Set<string>());
  const clusters = new Map<string, { a: number; b: number; n: number; sum: number; participant: string }>();
  const unique = new Set<string>();
  let count = 0;
  for (const vote of votes) {
    if (unique.has(vote.id)) continue; unique.add(vote.id);
    const ids = [vote.winnerId, vote.loserId].sort(), a = index.get(ids[0]), b = index.get(ids[1]);
    if (a === undefined || b === undefined || a === b) continue;
    const tie = vote.result === "tie", score = tie ? .5 : vote.winnerId === ids[0] ? 1 : 0;
    for (const i of [a, b]) { rows[i].comparisons++; listeners[i].add(vote.voterId); }
    if (tie) { rows[a].ties++; rows[b].ties++; }
    else { rows[index.get(vote.winnerId)!].wins++; rows[index.get(vote.loserId)!].losses++; }
    const key = JSON.stringify([vote.voterId, ...ids]);
    const group = clusters.get(key) ?? { a, b, n: 0, sum: 0, participant:vote.voterId };
    group.n++; group.sum += score; clusters.set(key, group); count++;
  }
  // Bound a participant's total contribution across pairs, not just repeats of
  // one pair. More browser sessions on the same verified account add no people.
  const pairCounts=new Map<string,number>();
  for(const group of clusters.values()) pairCounts.set(group.participant,(pairCounts.get(group.participant)||0)+1);
  const observations=[...clusters.values()].map(group=>({...group,score:group.sum/group.n,weight:1/pairCounts.get(group.participant)!}));
  for (const group of observations) for (const i of [group.a, group.b]) rows[i].effectiveComparisons += group.weight;
  const scores = fitPreferenceScores(rows.length, observations);
  const groups = comparisonGroups(rows.map(row => row.id), observations);
  const ranked = rows.map((row, i) => ({ ...row, listeners: listeners[i].size, ...scores[i] }));
  const places = groupPlaces(ranked, groups.of);
  return { voteCount: count, participantGroups:pairCounts.size, uncertainty:"Conditional scoring-model range; not a population confidence interval", components: groups.list.length, connected: groups.list.length <= 1, placeRule: PLACE_RULE, rows: ranked.map((row, i) => {
    const group = groups.list[groups.of[i]];
    return { ...row, component: group.id, componentSize: group.size, componentPlace: places[i], componentPairs: group.pairs, componentPossiblePairs: group.size * (group.size - 1) / 2, componentGroups: group.participants };
  }).filter(row => row.comparisons > 0).sort((a, b) => b.rating - a.rating || a.id.localeCompare(b.id)) };
}

/** How places are assigned. Scores are fitted once over all evidence; groups never get separate fits. */
export const PLACE_RULE = "Places count only within a comparison group: targets linked by a chain of observed comparisons, ties included. Groups with no comparison between them have no shared order. Targets whose scores round to the same whole number share a place; the next place skips accordingly. Equal places are listed by a stable ID, which carries no meaning.";

/**
 * Connected components of the undirected comparison graph, built from exactly the observations the fit uses
 * (eligible, deduplicated, participant/pair clusters, ties included, no self-pairs). Group IDs are the smallest
 * member ID, so they are stable for the same evidence.
 */
export function comparisonGroups(ids: readonly string[], observations: readonly { a: number; b: number; participant: string }[]) {
  const parent = ids.map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (const { a, b } of observations) if (a !== b) { const ra = find(a), rb = find(b); if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb); }
  const roots = new Map<number, { members: number[]; pairs: Set<string>; participants: Set<string> }>();
  ids.forEach((_, i) => { const r = find(i); if (!roots.has(r)) roots.set(r, { members: [], pairs: new Set(), participants: new Set() }); roots.get(r)!.members.push(i); });
  for (const { a, b, participant } of observations) { const g = roots.get(find(a))!; g.pairs.add(a < b ? a + "|" + b : b + "|" + a); g.participants.add(participant); }
  const list = [...roots.entries()].map(([root, g]) => ({ root, id: g.members.map(i => ids[i]).sort()[0], size: g.members.length, pairs: g.pairs.size, participants: g.participants.size }))
    .sort((x, y) => y.size - x.size || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  const position = new Map(list.map((g, i) => [g.root, i]));
  return { list, of: ids.map((_, i) => position.get(find(i))!) };
}

/** Competition places within each group, under PLACE_RULE. */
export function groupPlaces(rows: readonly { id: string; rating: number }[], groupOf: readonly number[]) {
  const places = rows.map(() => 0);
  const members = new Map<number, number[]>();
  groupOf.forEach((g, i) => { if (!members.has(g)) members.set(g, []); members.get(g)!.push(i); });
  for (const list of members.values()) {
    const rounded = list.map(i => Math.round(rows[i].rating));
    list.forEach((i, k) => { places[i] = 1 + rounded.filter(r => r > rounded[k]).length; });
  }
  return places;
}
