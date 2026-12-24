export type CommunityTrial = {
    id: string;
    pairIndex: number;
    probability: number;
    a: string;
    b: string;
    result: 'a' | 'b' | 'tie' | 'skip' | null;
};
export type CommunityBlock = {
    subject: string;
    trials: CommunityTrial[];
};
/**
 * A registered simultaneous interval, intersected with the parameter range [0, 1]. The raw estimate and the raw
 * endpoints are kept unchanged and the estimate is never capped. `lower` and `upper` are the statistical
 * intersection. When the raw interval lies wholly outside [0, 1] (only possible for an out-of-range estimate) the
 * intersection is empty: `lower` and `upper` are null and `emptyIntersection` is true. `displayLower` and
 * `displayUpper` are a drawing fallback only ([0, 1] for an empty set); they never enter any comparison.
 * With no estimate (no evidence), the interval is the whole range [0, 1].
 */
export type BoundedInterval = {
  score: number | null;
  lower: number | null;
  upper: number | null;
  rawLower: number | null;
  rawUpper: number | null;
  emptyIntersection: boolean;
  displayLower: number;
  displayUpper: number
};
export function boundedInterval(score: number | null, radius: number): BoundedInterval {
    if (score === null || !Number.isFinite(radius))
        return { score, lower: 0, upper: 1, rawLower: null, rawUpper: null, emptyIntersection: false, displayLower: 0, displayUpper: 1 };
    const rawLower = score - radius, rawUpper = score + radius, lower = Math.max(0, rawLower), upper = Math.min(1, rawUpper);
    return lower <= upper
        ? { score, lower, upper, rawLower, rawUpper, emptyIntersection: false, displayLower: lower, displayUpper: upper }
        : { score, lower: null, upper: null, rawLower, rawUpper, emptyIntersection: true, displayLower: 0, displayUpper: 1 };
}
export type UncertaintyState = 'insufficient-evidence'
  | 'out-of-range-estimate'
  | 'inconclusive'
  | 'overlapping-uncertainty'
  | 'comparison-indeterminate'
  | 'no-overlap';
/**
 * Labels for each row. Overlap is computed only between rows that have an estimate and a non-empty interval:
 * an empty intersection or a missing estimate never establishes overlap. A row that overlaps no comparable row
 * but cannot be compared with some other row (empty interval) is 'comparison-indeterminate', not 'no-overlap'.
 * 'no-overlap' only describes the intervals; it is not an ordering or a publishable claim.
 */
export function uncertaintyStates(intervals: readonly Pick<BoundedInterval, 'score' | 'lower' | 'upper' | 'emptyIntersection'>[], radius: number): UncertaintyState[] {
    const comparable = (row: (typeof intervals)[number]) => row.score !== null && !row.emptyIntersection && row.lower !== null
      && row.upper !== null;
    return intervals.map((row, i) => {
        if (row.score === null) return 'insufficient-evidence';
        if (row.score < 0 || row.score > 1 || !comparable(row)) return 'out-of-range-estimate';
        if (radius >= .5) return 'inconclusive';
        const others = intervals.filter((_, j) => j !== i);
        if (others.some(other => comparable(other) && other.lower! <= row.upper! && row.lower! <= other.upper!)) return 'overlapping-uncertainty';
        return others.some(other => !comparable(other)) ? 'comparison-indeterminate' : 'no-overlap';
    });
}
/**
 * Where a block stands. Finished: all ten assigned rows answered, skips included (the scheduler calls this complete).
 * Scoreable: finished with exactly ten valid answers (A, B or tie), the registered rule and the only blocks scored.
 * Incomplete: at least one assigned row unanswered, or fewer than ten rows. Malformed: more than ten rows with
 * nothing unanswered, which the scheduler never writes; counted, never scored.
 */
export type BlockStatus = 'scoreable' | 'finished-with-skip' | 'incomplete' | 'malformed';
export const BLOCK_ROUNDS = 10;
export function isScoreable(block: Pick<CommunityBlock, 'trials'>) {
    return block.trials.length === BLOCK_ROUNDS && block.trials.every(t => t.result === 'a' || t.result === 'b' || t.result === 'tie');
}
export function blockStatus(block: Pick<CommunityBlock, 'trials'>): BlockStatus {
    if (block.trials.length < BLOCK_ROUNDS || block.trials.some(t => t.result === null)) return 'incomplete';
    // More than ten rows, or a stored result the answer route never writes, is malformed rather than a skip.
    if (block.trials.length !== BLOCK_ROUNDS
      || block.trials.some(t => !['a', 'b', 'tie', 'skip'].includes(String(t.result)))) return 'malformed';
    return isScoreable(block) ? 'scoreable' : 'finished-with-skip';
}
/**
 * Block counts with one vocabulary for every report: the per-catalog primary result, the v2 completion section and
 * the recruitment splits. `completeBlocks` is the registered name for scoreable blocks.
 */
export function blockCounts(blocks: readonly Pick<CommunityBlock, 'trials'>[]) {
    const n: Record<BlockStatus, number> = { scoreable: 0, 'finished-with-skip': 0, incomplete: 0, malformed: 0 };
    for (const block of blocks) n[blockStatus(block)]++;
    return {
        assignedBlocks: blocks.length,
          finishedBlocks: n.scoreable + n['finished-with-skip'],
          scoreableBlocks: n.scoreable,
          finishedWithSkipBlocks: n['finished-with-skip'],
        incompleteBlocks: n.incomplete, malformedBlocks: n.malformed, excludedFromScoringBlocks: blocks.length - n.scoreable,
    };
}
export function communityEstimate(ids: string[], blocks: CommunityBlock[]) {
    if (ids.length < 2 || new Set(ids).size !== ids.length)
        throw Error('Invalid catalog');
    const k = ids.length, pairs: [
        string,
        string
    ][] = [];
    for (let a = 0; a < k; a++)
        for (let b = a + 1; b < k; b++)
            pairs.push([ids[a], ids[b]]);
    if (new Set(blocks.map(b => b.subject)).size !== blocks.length)
        throw Error('Linked accounts must have one block');
    const complete = blocks.filter(isScoreable), sum = ids.map(() => 0), encountered = ids.map(() => 0);
    const cells = new Map<string, {
        accounts: Map<string, number[]>;
        ties: number;
    }>();
    let tieAnswers = 0;
    for (const block of complete) {
        const seen = new Set<string>(), exposed = new Set<string>();
        for (const t of block.trials) {
            if (seen.has(t.id))
                throw Error('Duplicate assignment');
            seen.add(t.id);
            const pair = pairs[t.pairIndex];
            if (!pair || !pair.includes(t.a) || !pair.includes(t.b) || t.a === t.b || Math.abs(t.probability - 1 / pairs.length) > 1e-12)
                throw Error('Unknown sampling probability or pair');
            const score = t.result === 'tie' ? .5 : t.result === 'a' ? 1 : 0;
            sum[ids.indexOf(t.a)] += k / 2 * score / 10;
            sum[ids.indexOf(t.b)] += k / 2 * (1 - score) / 10;
            exposed.add(t.a);
            exposed.add(t.b);
            if (t.result === 'tie')
                tieAnswers++;
            const key = pair.join('|'), cell = cells.get(key) || { accounts: new Map(), ties: 0 };
            const values = cell.accounts.get(block.subject) || [];
            values.push(t.a === pair[0] ? score : 1 - score);
            cell.accounts.set(block.subject, values);
            if (t.result === 'tie')
                cell.ties++;
            cells.set(key, cell);
        }
        for (const id of exposed)
            encountered[ids.indexOf(id)]++;
    }
    const n = complete.length, radius = n ? k / 2 * Math.sqrt(Math.log(2 * k / .05) / (2 * n)) : Infinity;
    const intervals = ids.map((_, i) => boundedInterval(n ? sum[i] / n : null, radius)), states = uncertaintyStates(intervals, radius);
    const rows = ids.map((id, i) => ({ id, ...intervals[i], exposedAccounts: encountered[i], state: states[i] }));
    const pairRows = [...cells].map(([key, c]) => {
      const values = [...c.accounts.values()].map(v => v.reduce((a, b) => a + b, 0) / v.length);
      return { pair: key.split('|'), mean: values.reduce((a, b) => a + b, 0) / values.length, accounts: values.length, ties: c.ties };
    });
    const adjacency=new Map(ids.map(id=>[id,[] as string[]]));
    for(const pair of pairRows){
      if(Math.abs(pair.mean-.5)<1e-12)continue;
      const edge=pair.mean>.5?pair.pair:[...pair.pair].reverse();
      adjacency.get(edge[0])!.push(edge[1]);
    }
    const marks=new Map<string,number>();
    function visit(id:string):boolean{
      if(marks.get(id)===1)return true;
      if(marks.get(id)===2)return false;
      marks.set(id,1);
      for(const next of adjacency.get(id)||[])if(visit(next))return true;
      marks.set(id,2);
      return false;
    }
    const cycle=ids.some(visit);
    return {
      publicReady: false,
      rows,
      pairs: pairRows,
      ...blockCounts(blocks),
      completeBlocks: n,
      blockTerms: 'Finished: all ten rows answered, skips included. Scoreable (completeBlocks): exactly ten valid answers, the only blocks scored. Incomplete: at least one row unanswered. excludedFromScoringBlocks = assigned − scoreable.',
      skippedAnswers: blocks.flatMap(b => b.trials).filter(t => t.result === 'skip').length,
      tieAnswers,
      cycle,
      coverage: pairs.length ? pairRows.length / pairs.length : 0,
      uncertainty: 'Simultaneous Hoeffding bounds under independent-account, fixed-horizon and no selective-completion assumptions. Self-selected complete blocks do not establish population preference. Estimates are not clipped; bounds intersect the parameter range, and an empty intersection has no bounds (emptyIntersection; drawn as [0, 1] only via displayLower and displayUpper) and never counts as overlap.'
    };
}
