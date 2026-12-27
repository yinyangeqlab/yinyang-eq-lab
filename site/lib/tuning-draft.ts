// The drafts of Advanced Tuning. The browser holds the latest one, which Sync, My Data and a new tab read. Each tab also keeps
// its own, so a reload doesn't bring back what another open tab wrote last.
import { inputFingerprint } from "./shared-setup";
import { DRAFT_SESSION_KEY, keepInTab, keptInTab } from "./tab-memory";

/** What the tabs last wrote. Without this note, or with another draft than it names, the data was erased or came from Sync. Every
 *  tab's own copy is out of date then, also in a tab that was away. The ID is random, so an old copy can never match a new note. */
const WRITTEN_KEY = "yinyang-tuning-draft-writes-v1";
type Written = { print: string; id: string };
type Kept = { text: string; id: string };

function rows<T>(text: string | null): Record<string, T | undefined> {
  try { const value: unknown = JSON.parse(text ?? "null"); return value && typeof value === "object" ? value as Record<string, T | undefined> : {}; } catch { return {}; }
}
function currentId(key: string) {
  const text = localStorage.getItem(key), last = rows<Written>(localStorage.getItem(WRITTEN_KEY))[key];
  return text !== null && last?.print === inputFingerprint(text) ? last.id : undefined;
}
export function readDraft(key: string): string | null {
  const own = rows<Kept>(keptInTab(DRAFT_SESSION_KEY))[key];
  return own?.id && typeof own.text === "string" && own.id === currentId(key) ? own.text : localStorage.getItem(key);
}
/** Throws when the browser can't keep it. A draft that only came back unchanged isn't written over a newer one from another tab. */
export function keepDraft(key: string, text: string) {
  const tab = rows<Kept>(keptInTab(DRAFT_SESSION_KEY)), id = currentId(key) ?? crypto.randomUUID(), own = tab[key];
  if (own?.text === text && own.id === id) return;
  keepInTab(DRAFT_SESSION_KEY, JSON.stringify({ ...tab, [key]: { text, id } }));
  localStorage.setItem(key, text);
  localStorage.setItem(WRITTEN_KEY, JSON.stringify({ ...rows<Written>(localStorage.getItem(WRITTEN_KEY)), [key]: { print: inputFingerprint(text), id } }));
}
