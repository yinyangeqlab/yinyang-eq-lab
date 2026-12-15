// The small "new" mark on the Settings button after a release. The last update this browser has seen is kept in
// localStorage, on this device only. A browser without one is a first visit, where nothing is new.
import { releaseInfo } from "@/lib/release-info";

const KEY = "yinyang-update-seen";
const EVENT = "yinyang-update-seen";

export function subscribeUpdateNotice(change: () => void) {
  window.addEventListener(EVENT, change);
  window.addEventListener("storage", change);
  return () => { window.removeEventListener(EVENT, change); window.removeEventListener("storage", change); };
}
export function updateIsNew() {
  try {
    const seen = Number(localStorage.getItem(KEY));
    return seen > 0 && seen < releaseInfo.build.update;
  } catch { return false; }
}
export function markUpdateSeen() {
  try { localStorage.setItem(KEY, String(releaseInfo.build.update)); } catch { /* Without storage there is no mark to clear. */ }
  window.dispatchEvent(new Event(EVENT));
}
/** A first visit starts from the current update. */
export function startUpdateNotice() {
  try { if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, String(releaseInfo.build.update)); } catch { /* No storage, no mark. */ }
}
