/** Which wording a Guided research record was collected under. Change it when what is saved, or when, changes. */
export const GUIDED_RESEARCH_NOTICE_VERSION = "guided-research-2026-12-22-v3";
/** Shown in the full terms of the data agreement. The privacy page has the complete list. */
export const GUIDED_RESEARCH_NOTICE = "When you finish a Guided tuning run, we save its result for private project research, where the admin can see it: your starting target (or that you started from your headphones as they are), your headphone model if you chose it from our catalog, in-ear or over-ear if your measurement says so, which Listening Pool recording you tuned with (or only that it was your own audio) and whether you changed the song, every setting you confirmed at each step, including steps you repeated, both of your tries at each band with the one you kept, the curve your tuning makes, the EQ you ended up with, which sound you kept, and your blind-round choices. Tuning again adds another record. If you started from a target kept in your browser, we save your own adjustments but not that target or the full EQ. Your audio, file names, song tags and headphone measurement are not sent. The record is linked to your sign-in, and you can delete it in My Data. If you don't take part, Guided tuning works the same and nothing is sent.";
/**
 * When the data agreement began to name Guided runs. Earlier agreements were made while the privacy notice said a
 * Guided session is only sent when the listener shares it, so they don't cover this.
 * update283 goes live before this time. Anyone who agrees in the hours between is asked once more.
 */
export const GUIDED_AGREEMENT_FROM = Date.UTC(2026, 11, 23, 12);

type Agreement = { submissionsEnabled?: boolean; agreedAt?: number | null; sharedAdmin?: boolean; testOnly?: boolean };
/** Whether this listener's current agreement covers finished Guided runs. Admin and test accounts never contribute. */
export const coversGuidedRuns = (data: Agreement) => data.submissionsEnabled === true && !data.sharedAdmin && !data.testOnly
  && typeof data.agreedAt === "number" && data.agreedAt >= GUIDED_AGREEMENT_FROM;

const ANSWER_KEY = "yinyang-guided-runs-answer";
/**
 * Where this listener stands on Guided runs. "ask": they take part, but agreed before Guided runs were named and have
 * not been asked in this browser. Their answer is kept here with the agreement and wording it belongs to, so another
 * account, a later agreement or new wording never inherits it. It is not saved as a new agreement on the account,
 * because the protected statistics count only votes made after the agreement date.
 */
export function guidedAgreement(data: Agreement): "covered" | "yes" | "no" | "ask" | "none" {
  if (data.submissionsEnabled !== true || data.sharedAdmin || data.testOnly) return "none";
  if (coversGuidedRuns(data)) return "covered";
  try {
    const saved = JSON.parse(localStorage.getItem(ANSWER_KEY) ?? "null") as { agreedAt?: unknown; notice?: unknown; yes?: unknown } | null;
    return saved?.agreedAt === (data.agreedAt ?? null) && saved.notice === GUIDED_RESEARCH_NOTICE_VERSION
      ? saved.yes === true ? "yes" : "no"
      : "ask";
  } catch { return "none"; }
}
export function saveGuidedAnswer(agreedAt: number | null, yes: boolean) {
  try {
    localStorage.setItem(ANSWER_KEY, JSON.stringify({ agreedAt, notice: GUIDED_RESEARCH_NOTICE_VERSION, yes }));
  } catch { /* Nothing is recorded without a saved answer. */ }
}
