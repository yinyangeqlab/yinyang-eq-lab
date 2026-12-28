// Only My Data clears the browser, so this is apart from what every page loads.
import { clearSyncBase } from '@/lib/account-sync-cache.mjs';
import { clearOldPersonalCovers, signalOtherTabs } from '@/lib/browser-data';
import { isSiteBrowserKey } from '@/lib/browser-sync.mjs';
/** Session entry naming what this tab finished. My Data shows it once after the reload; a tab without it was cleared from another one. */
export const FINISHED_ACTION_KEY = "yinyang-finished-data-action";
const PAUSED_KEY = "yinyang-account-sync-paused";
/** How long clearing waits for a Sync check that is under way, also in another tab. */
const CLEAR_WAIT_MS = 15000;
function clearSiteKeys() {
  clearOldPersonalCovers();
  for (const storage of [localStorage, sessionStorage]) {
    const keys = Array.from({ length:storage.length }, (_,i) => storage.key(i)).filter((key): key is string => Boolean(key));
    for (const key of keys) if (isSiteBrowserKey(key)) storage.removeItem(key);
  }
}
/**
 * Clears what the site saved in this browser, and returns what it finished. It takes its turn with Sync: a check that is under way
 * could otherwise write its copy back afterwards. If its turn does not come in time, nothing is cleared and it throws. Once it has
 * its turn, it finishes: results without the saved Sync state would look new to the next check, also those deleted elsewhere.
 * After "all" the server has deleted everything already, so whatever can go goes, and "all-unfinished" says that something may be
 * left.
 */
export async function clearSiteBrowserData(finished = "browser"): Promise<string> {
  const all = finished === "all", paused = finished === "browser-paused", signal = AbortSignal.timeout(CLEAR_WAIT_MS);
  let started = false;
  const clear = async () => {
    started = true;
    await clearSyncBase(localStorage);
    clearSiteKeys();
    // A tab that waited for this turn must not download the account copy again.
    if (paused) localStorage.setItem(PAUSED_KEY, "true");
  };
  if (all) clearSiteKeys();
  try {
    // A browser without locks never runs Sync. The signal ends only the waiting, not a clearing that has its turn.
    const cleared = navigator.locks ? navigator.locks.request("yinyang-account-auto-sync", { signal }, clear) : clear();
    // After "all" the page can always say that something may be left, so it does not wait any longer.
    await (all ? Promise.race([cleared, new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)))]) : cleared);
  } catch (cause) {
    if (!all) throw signal.aborted && !started
      ? Error(`Sync is still running, so nothing was cleared.${localStorage.getItem(PAUSED_KEY) === "true" ? " Automatic sync is paused here meanwhile." : ""} Close the other tabs of this site, then try again.`) : cause;
    finished = "all-unfinished";
    void clearSyncBase(localStorage).catch(() => {/* The page says that something may be left. */});
    clearSiteKeys();
  }
  // Other tabs must drop in-memory copies rather than writing stale state back.
  if (typeof BroadcastChannel !== "undefined") {
    // This tab hears the message too and reloads, so its result has to be kept before the message goes out.
    try { sessionStorage.setItem(FINISHED_ACTION_KEY, finished); } catch { /* The reload then shows the general message. */ }
    const channel = new BroadcastChannel("yinyang-privacy-erasure"); channel.postMessage({ cleared:true }); channel.close();
  }
  signalOtherTabs("yinyang-erasure-event");
  return finished;
}
