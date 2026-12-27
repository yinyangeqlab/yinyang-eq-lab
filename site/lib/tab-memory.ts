// What pages keep in this browser tab while the listener visits other pages. The browser empties it when the tab closes. It is
// never synced, sent anywhere or recorded. Every page can be told to clear it, so this file stays small.

/** Erasing the browser's saved data covers these keys by their prefix. Raise a number when its kept data changes shape. */
export const GRAPH_SESSION_KEY = "yinyang-graph-viewer-v1", SETUP_SESSION_KEY = "yinyang-tool-setup-v1", COMPARE_SESSION_KEY = "yinyang-eq-compare-v1", FINDER_SESSION_KEY = "yinyang-peak-dip-finder-v1", QUICK_SESSION_KEY = "yinyang-quick-autoeq-v1", REPLACED_SESSION_KEY = "yinyang-replaced-tuning-v1", DRAFT_SESSION_KEY = "yinyang-tuning-drafts-v1";
const KEYS = [GRAPH_SESSION_KEY, SETUP_SESSION_KEY, COMPARE_SESSION_KEY, FINDER_SESSION_KEY, QUICK_SESSION_KEY, REPLACED_SESSION_KEY, DRAFT_SESSION_KEY];
let forgotten = false;

export function keptInTab(key: string): string | null {
  try { return sessionStorage.getItem(key); } catch { return null; }
}
/** False when the browser has no room or doesn't allow it. An older copy is removed then, so it can't come back instead. */
export function keepInTab(key: string, text: string): boolean {
  if (forgotten) return true;
  try { sessionStorage.setItem(key, text); return true; }
  catch { try { sessionStorage.removeItem(key); } catch { /* Nothing was kept. */ } return false; }
}
/** For when another tab erases or replaces this browser's data: this page must not write anything back as it closes. */
export function forgetTab() {
  forgotten = true;
  for (const key of KEYS) try { sessionStorage.removeItem(key); } catch { /* Nothing was kept. */ }
}
