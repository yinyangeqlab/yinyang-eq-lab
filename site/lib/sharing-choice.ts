import { VOTE_DATA_NOTICE_VERSION } from "@/lib/vote-data-notice";

/** The listener's own "Don't share", kept in this browser with the notice it answered. A changed notice asks again. */
const DECLINED = "yinyang-sharing-declined";
export const SHARING_ANSWERED = "yinyang-sharing-answered";
// Used when the browser blocks storage, so an answer still holds until the page closes.
let answered: "shared" | "declined" | undefined;

export function sharingDeclined(): boolean {
  if (answered) return answered === "declined";
  try { return localStorage.getItem(DECLINED) === VOTE_DATA_NOTICE_VERSION; } catch { return false; }
}

export function rememberSharingAnswer(share: boolean) {
  const changed = share === sharingDeclined();
  answered = share ? "shared" : "declined";
  try {
    if (share) localStorage.removeItem(DECLINED);
    else localStorage.setItem(DECLINED, VOTE_DATA_NOTICE_VERSION);
    answered = undefined;
  } catch { /* The answer above lasts for this visit. */ }
  if (changed) window.dispatchEvent(new Event(SHARING_ANSWERED));
}

type Saved = { submissionsEnabled?: boolean; agreementVersion?: string | null; sharedAdmin?: boolean; testOnly?: boolean; consentTestOnly?: boolean };
export const consentAccepted = (data: Saved) => data.sharedAdmin === true || (data.testOnly === true && data.consentTestOnly !== true) || (data.submissionsEnabled === true && data.agreementVersion === VOTE_DATA_NOTICE_VERSION);

/** What the listener has already answered. `data` is null when the account's choices cannot be read. */
export function sharingAnswer(data: Saved | null): "shared" | "declined" | "ask" {
  if (data && consentAccepted(data)) {
    if (!data.sharedAdmin && !data.testOnly) rememberSharingAnswer(true);
    return "shared";
  }
  // Someone who agreed to this notice and then turned sharing off has already said no.
  if (data?.submissionsEnabled === false && data.agreementVersion === VOTE_DATA_NOTICE_VERSION) rememberSharingAnswer(false);
  return sharingDeclined() ? "declined" : "ask";
}
