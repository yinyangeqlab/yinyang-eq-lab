import { autoEqPickerTargets, autoEqTargetStorageKey, readLocalAutoEqTargets } from "./autoeq-target-sources";
import type { Point } from "./curves";

export type TuningTargetOption = { id: string; name: string; creator: string; points: Point[]; privateCopy?: boolean };
const diamond = { id: "f4024bf1-87f3-4702-abdd-633dbd947da7", name: "PEQdB Diamond" };
const yinyang = { id: "fefbaa8f-563f-4c1b-ace9-74b299afa2fe", name: "YinYang EQ II" };
const harman = {
  ie: { id: "2fb53ce2-3011-4021-aa26-f724771ff571", name: "Harman IE 2019" },
  oe: { id: "4b82f50a-5bf3-484a-ac85-8d4f30a17e0b", name: "Harman OE 2018" },
};

/** The target Quick AutoEQ starts on. */
export const FIRST_TARGET_ID = yinyang.id;
/** The target Guided Personal EQ starts on. The Credits page says why. */
export const GUIDED_TARGET_ID = diamond.id;

/** The page's own first target leads. */
export function recommendedTuningTargets(type: "ie" | "oe", first = FIRST_TARGET_ID) {
  return first === GUIDED_TARGET_ID ? [diamond, harman[type], yinyang] : [yinyang, harman[type], diamond];
}

export function tuningTargetOptions(approved: TuningTargetOption[], storage?: Pick<Storage, "getItem">): TuningTargetOption[] {
  const flat: TuningTargetOption = { id: "flat", name: "Flat reference", creator: "Reference", points: [[20, 0], [20000, 0]] };
  let privateTargets: TuningTargetOption[] = [], localAutoEq: TuningTargetOption[] = [];
  try {
    const rows: unknown = JSON.parse(storage?.getItem("target-lab-private-targets") || "[]");
    if (Array.isArray(rows)) privateTargets = rows.filter(row => row && typeof row.id === "string" && typeof row.name === "string" && Array.isArray(row.points) && row.points.length > 1)
      .map(row => ({ ...row, creator: row.creator || "Private target", privateCopy: true }));
  } catch { /* Local storage may be unavailable. Public options remain available. */ }
  try { localAutoEq = readLocalAutoEqTargets(storage?.getItem(autoEqTargetStorageKey) ?? null); } catch { /* As above. */ }
  const publicTargets = approved.filter(row => row && typeof row.id === "string" && typeof row.name === "string" && Array.isArray(row.points) && row.points.length > 1);
  const seen = new Set<string>();
  return [flat, ...publicTargets, ...privateTargets, ...autoEqPickerTargets, ...localAutoEq].filter(row => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}

// Quick mounts two target consumers together. Share only the pending GET.
// A later visit or retry always reads the current approved list.
let pendingTargets: Promise<TuningTargetOption[]> | undefined;
export function loadTuningTargets() {
  if (pendingTargets) return pendingTargets;
  const signal = typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined;
  return pendingTargets = fetch("/api/targets?view=list", {signal}).then(async response => {
    if (!response.ok) throw new Error("Catalog unavailable");
    const rows: unknown = await response.json();
    if (!Array.isArray(rows)) throw new Error("Invalid catalog");
    return rows as TuningTargetOption[];
  }).finally(() => { pendingTargets = undefined; });
}
