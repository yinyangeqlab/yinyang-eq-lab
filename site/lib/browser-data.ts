import { dropSetAsideRows, setAsideRows } from '@/lib/account-sync.mjs';
import type { Trial } from "@/components/results-profile";
// A tie/check has a server trial ID but no vote: review its listening-run ID.
export function comparisonLookup(row: Pick<Trial,"id"|"serverTrialId"|"recorded"|"mode">) {
  return row.recorded && row.serverTrialId
    ? {kind:"vote",id:row.serverTrialId}
    : {kind:"run",id:row.id};
}
/** The saved results that can be listed. `unread` says that something else was in their place. A row with missing names or
 *  dates stays in the list, so that it can still be deleted. */
export function savedBrowserTrials(raw: string | null): { rows: Trial[]; unread: boolean } {
  let saved: unknown;
  try { saved = raw === null ? [] : JSON.parse(raw); } catch { return { rows: [], unread: true }; }
  if (!Array.isArray(saved)) return { rows: [], unread: true };
  const rows = saved.filter((row): row is Trial => !!row && typeof row === "object" && typeof row.id === "string");
  return { rows, unread: rows.length < saved.length };
}
/** Results that wait for an answer in Sync, or were just answered. They are kept apart and listed with the others, each of them once. */
export function waitingBrowserTrials(): Trial[] {
  const listed = new Set(savedBrowserTrials(localStorage.getItem("target-lab-trials")).rows.map(row => row.id));
  return setAsideRows(localStorage).filter(row => typeof row.id === "string" && !listed.has(row.id)) as Trial[];
}
export function deleteBrowserTrial(id: string) {
  const rows = JSON.parse(localStorage.getItem("target-lab-trials") || "[]") as Trial[];
  const reviews = JSON.parse(localStorage.getItem("target-lab-browser-reviews") || "[]") as {recordId:string}[];
  localStorage.setItem("target-lab-trials", JSON.stringify(rows.filter(row => row?.id !== id)));
  localStorage.setItem("target-lab-browser-reviews", JSON.stringify(reviews.filter(row => row?.recordId !== id)));
  dropSetAsideRows(localStorage, [id]);
}
/** Personal covers were removed from the site. This deletes any a listener saved in this browser earlier. */
export function clearOldPersonalCovers() {
  try { indexedDB.deleteDatabase("yinyang-personal-music-covers"); } catch { /* Blocked storage holds no covers. */ }
}
/** The change itself is already done, so full or blocked storage must not make it look as if it failed. */
export function signalOtherTabs(key: string, value: string = crypto.randomUUID()) {
  try { localStorage.setItem(key, value); localStorage.removeItem(key); } catch { /* Other tabs see it when they load again. */ }
}
/** `kept` says that no permission changed, as after a new name or one deleted result: other tabs show it and keep playing. */
export function notifySharingChoicesChanged(kept = false) {
  window.dispatchEvent(new Event("yinyang-data-changed"));
  signalOtherTabs("yinyang-sharing-event", (kept ? "kept:" : "") + crypto.randomUUID());
}
