// The headphones and target chosen last in an EQ tool or in Graph Viewer, so the next one opens with them. Kept in this tab only.
// Listening tests don't read it: their votes are recorded with the headphones chosen there.
import type { Point } from "./curves";
import { isImportedMeasurement, type HeadphoneMeasurement } from "./measurement";
import { keepInTab, keptInTab, SETUP_SESSION_KEY } from "./tab-memory";

const TOOLS = { graph: "Graph Viewer", quick: "Quick AutoEQ", advanced: "Advanced Tuning", guided: "Guided Personal EQ", finder: "Peak & Dip Finder", library: "Music Library" } as const;
export type SetupTool = keyof typeof TOOLS;
/** Quick AutoEQ looks twice: its form takes a new choice at once, and a finished result offers it. */
type Looker = SetupTool | "quick-result";
/** A target without points is one the tools load from its own source. */
export type SetupTarget = { id: string; name: string; creator: string; points: Point[]; privateCopy?: boolean };
type Choice<T> = { from: SetupTool; turn: number; row: T };
type Kept = { turn: number; headphone?: Choice<HeadphoneMeasurement>; target?: Choice<SetupTarget>; /** The latest turn each tool has taken or turned down. */ seen: Partial<Record<Looker, number>> };
/** `from` names the tools these came from. */
export type SharedSetup = { headphone?: HeadphoneMeasurement; target?: SetupTarget; from: string; tools?: { headphone?: SetupTool; target?: SetupTool } };

/** Tells whether saved inputs changed, without keeping a copy of them. */
export function inputFingerprint(value: unknown): string {
  const text = JSON.stringify(value);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return `${text.length}-${(hash >>> 0).toString(36)}`;
}
/** The ID a target file gets when Advanced Tuning keeps it in this browser. */
export const importedTargetId = (points: Point[]) => `imported:${inputFingerprint(points)}`;

/** The same headphones, also when a catalog measurement was imported twice and has two IDs. */
export const sameHeadphone = (a: HeadphoneMeasurement, b: HeadphoneMeasurement) => a.id === b.id || isImportedMeasurement(a) && isImportedMeasurement(b) && a.source === b.source && a.name === b.name;

const isRow = (value: { id?: unknown; name?: unknown; points?: unknown } | undefined) => !value || typeof value.id === "string" && typeof value.name === "string" && Array.isArray(value.points);
function read(): Kept {
  try {
    const kept = JSON.parse(keptInTab(SETUP_SESSION_KEY) ?? "null") as Kept | null;
    if (kept && Number.isFinite(kept.turn) && kept.seen && isRow(kept.headphone?.row) && isRow(kept.target?.row)) return kept;
  } catch { /* Start again below. */ }
  return { turn: 0, seen: {} };
}
const write = (kept: Kept) => { keepInTab(SETUP_SESSION_KEY, JSON.stringify(kept)); };

/** For the listener's own choices only, never for what a page starts with. Null when they took the headphones away. */
export function shareSetup(from: SetupTool, choice: { headphone?: HeadphoneMeasurement | null; target?: SetupTarget }) {
  const kept = read(), turn = kept.turn + 1, { headphone, target } = choice;
  if (headphone === null) delete kept.headphone;
  // Choosing what is already in use is not news to the other tools.
  else if (headphone) kept.headphone = kept.headphone && sameHeadphone(kept.headphone.row, headphone) ? { ...kept.headphone, row: headphone } : { from, turn, row: headphone };
  if (target) { const { id, name, creator, points, privateCopy } = target; kept.target = kept.target?.row.id === id ? kept.target : { from, turn, row: { id, name, creator, points, ...(privateCopy ? { privateCopy } : {}) } }; }
  // Whoever chooses has seen what was there before.
  write({ ...kept, turn, seen: { ...kept.seen, [from]: turn } });
}
/** For headphones the listener removes from this browser. */
export function forgetHeadphone(id: string) { const kept = read(); if (kept.headphone?.row.id === id) { delete kept.headphone; write(kept); } }

const setup = (headphone?: Choice<HeadphoneMeasurement>, target?: Choice<SetupTarget>): SharedSetup | null => headphone || target
  ? { headphone: headphone?.row, target: target?.row, tools: { headphone: headphone?.from, target: target?.from }, from: [...new Set([headphone, target].flatMap(choice => choice ? TOOLS[choice.from] : []))].join(" and ") } : null;
/** What was chosen last, wherever that was. */
export function currentSetup(): SharedSetup | null { const { headphone, target } = read(); return setup(headphone, target); }
/** What was chosen elsewhere since this tool last looked. */
export function newSetup(tool: Looker): SharedSetup | null {
  const { headphone, target, seen } = read(), fresh = <T,>(choice?: Choice<T>) => choice && !tool.startsWith(choice.from) && choice.turn > (seen[tool] ?? 0) ? choice : undefined;
  return setup(fresh(headphone), fresh(target));
}
export function setupSeen(tool: Looker) { const kept = read(); if ((kept.seen[tool] ?? 0) < kept.turn) write({ ...kept, seen: { ...kept.seen, [tool]: kept.turn } }); }
/** Only what differs from what a tool has now, or null when it has it all. */
export function setupChanges(next: SharedSetup | null, headphone: HeadphoneMeasurement | null | undefined, targetId: string): SharedSetup | null {
  if (!next) return null;
  const changes = { ...next, headphone: next.headphone && headphone && sameHeadphone(next.headphone, headphone) ? undefined : next.headphone, target: next.target && [next.target.id, importedTargetId(next.target.points)].includes(targetId) ? undefined : next.target };
  const only = changes.headphone && changes.target ? undefined : changes.headphone ? next.tools?.headphone : next.tools?.target;
  return changes.headphone || changes.target ? { ...changes, from: only ? TOOLS[only] : next.from } : null;
}
export const setupNames = ({ headphone, target }: SharedSetup) => [headphone?.name, target?.name].filter(Boolean).join(" and ");
