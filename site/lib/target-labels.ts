// Stable IDs preserve comparisons while names change. Historical snapshots stay intact.
export const oratoryInEarId = "f424c849-5e3a-4184-9503-bb0461af6409";
export const oratoryInEarLabel = "oratory1990 in-ear (aka USOUND1v1 approximation)";
/** The first Preference Target II curve. The curve once called rev. 2 has taken its name, so this one is no longer offered
 * or ranked. Its ID stays: past results and shared shootouts still open, and its votes never count toward the new curve. */
export const replacedTargetId = "7a8ee296-ac62-4e56-b413-0b1042e9f46f";
const labels: Record<string, string> = {
  [oratoryInEarId]: oratoryInEarLabel,
  "80814769-6c61-4d24-801b-d80c20c1d5f4": "YinYang EQ Preference Target I",
  [replacedTargetId]: "YinYang EQ Preference Target II (original)",
  "fefbaa8f-563f-4c1b-ace9-74b299afa2fe": "YinYang EQ Preference Target II",
};
const yinYangTargets = new Set(Object.keys(labels).filter(id => id !== oratoryInEarId));
/** Whether a target is one of the site's own, by its ID rather than its name, which anyone can choose. */
export const isYinYangTarget = (id?: string) => !!id && yinYangTargets.has(id);
// Normalize the legacy target naming format without embedding a creator identity.
const legacyRevisions: Record<string,string> = {
  MKI: labels["80814769-6c61-4d24-801b-d80c20c1d5f4"],
  MKII: labels[replacedTargetId],
  "MKII v2": labels["fefbaa8f-563f-4c1b-ace9-74b299afa2fe"],
};
export function targetDisplayName(id: string, savedName: string) {
  // Anyone can give a target an ending like MKII, so the old names count only where no ID was saved.
  const legacy = id ? null : /^[\w-]+ target (MKII v2|MKII|MKI)$/.exec(savedName);
  return labels[id] ?? (legacy ? legacyRevisions[legacy[1]] : savedName);
}
export function targetLabelText(text: string) {
  return text.replace(/\b[\w-]+ target (MKII v2|MKII|MKI)\b/g, (_name, revision: string) => legacyRevisions[revision]);
}
export function trialDisplayLabels<T extends {pair: [string,string]; pairNames: [string,string]; winnerId: string; winnerName: string; loserName: string}>(row: T): T {
  return {...row, pairNames: row.pair.map((id,i)=>targetDisplayName(id,row.pairNames[i])) as [string,string],
    winnerName: targetDisplayName(row.winnerId,row.winnerName),
    loserName: targetDisplayName(row.pair.find(id=>id!==row.winnerId) ?? "",row.loserName)};
}
