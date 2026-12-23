// Comparison groups for the Blind Target Leaderboard (handoff 2026-12-11, phase 2).
// The API (site/lib/preference-ranking.ts) assigns every ranked row a group and a place within it. This turns
// those rows into display groups. A payload without the fields (an older or cached response) returns null,
// so the view shows no places instead of numbering one implied overall order.
export type RankingGroupFields = { component?: string; componentPlace?: number; componentPairs?: number; componentPossiblePairs?: number; componentGroups?: number };
type Row = RankingGroupFields & { id: string };
const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Groups largest first, then by stable ID (the order carries no meaning); rows by place, then stable ID. */
export function rankingGroups<T extends Row>(rows: readonly T[]) {
  if (!rows.every(row => typeof row.component === "string" && Number.isInteger(row.componentPlace) && Number.isInteger(row.componentPairs) && Number.isInteger(row.componentPossiblePairs) && Number.isInteger(row.componentGroups))) return null;
  const members = new Map<string, T[]>();
  for (const row of rows) members.set(row.component!, [...(members.get(row.component!) ?? []), row]);
  return [...members].map(([id, list]) => ({ id, rows: [...list].sort((a, b) => a.componentPlace! - b.componentPlace! || byId(a, b)), pairs: list[0].componentPairs!, possiblePairs: list[0].componentPossiblePairs!, participants: list[0].componentGroups! }))
    .sort((a, b) => b.rows.length - a.rows.length || byId(a, b));
}
