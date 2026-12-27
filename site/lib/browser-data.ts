import {clearSyncBase} from '@/lib/account-sync-cache.mjs';
import { isSiteBrowserKey } from '@/lib/browser-sync.mjs';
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
export function deleteBrowserTrial(id: string) {
  const rows = JSON.parse(localStorage.getItem("target-lab-trials") || "[]") as Trial[];
  const reviews = JSON.parse(localStorage.getItem("target-lab-browser-reviews") || "[]") as {recordId:string}[];
  localStorage.setItem("target-lab-trials", JSON.stringify(rows.filter(row => row?.id !== id)));
  localStorage.setItem("target-lab-browser-reviews", JSON.stringify(reviews.filter(row => row?.recordId !== id)));
}
/** Personal covers were removed from the site. This deletes any a listener saved in this browser earlier. */
export function clearOldPersonalCovers() {
  try { indexedDB.deleteDatabase("yinyang-personal-music-covers"); } catch { /* Blocked storage holds no covers. */ }
}
/** Session entry naming what this tab finished. My Data shows it once after the reload; a tab without it was cleared from another one. */
export const FINISHED_ACTION_KEY = "yinyang-finished-data-action";
export function clearSiteBrowserData(finished = "browser") {
  clearOldPersonalCovers();
  void clearSyncBase(localStorage).catch(()=>{/* Existing saved data was explicitly cleared; a fresh account identity still isolates any inaccessible cache. */});
  for (const storage of [localStorage, sessionStorage]) {
    const keys = Array.from({ length:storage.length }, (_,i) => storage.key(i)).filter((key): key is string => Boolean(key));
    for (const key of keys) if (isSiteBrowserKey(key)) storage.removeItem(key);
  }
  // Other tabs must drop in-memory copies rather than writing stale state back.
  if (typeof BroadcastChannel !== "undefined") {
    // This tab hears the message too and reloads, so its result has to be kept before the message goes out.
    try { sessionStorage.setItem(FINISHED_ACTION_KEY, finished); } catch { /* The reload then shows the general message. */ }
    const channel = new BroadcastChannel("yinyang-privacy-erasure"); channel.postMessage({ cleared:true }); channel.close();
  }
  signalOtherTabs("yinyang-erasure-event");
}
/** The change itself is already done, so full or blocked storage must not make it look as if it failed. */
function signalOtherTabs(key: string, value: string = crypto.randomUUID()) {
  try { localStorage.setItem(key, value); localStorage.removeItem(key); } catch { /* Other tabs see it when they load again. */ }
}
/** `kept` says that no permission changed, as after a new name or one deleted result: other tabs show it and keep playing. */
export function notifySharingChoicesChanged(kept = false) {
  window.dispatchEvent(new Event("yinyang-data-changed"));
  signalOtherTabs("yinyang-sharing-event", (kept ? "kept:" : "") + crypto.randomUUID());
}
