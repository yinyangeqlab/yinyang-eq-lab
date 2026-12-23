/** Which wording a saved-EQ record was collected under. Change it when what is saved, or when, changes. */
export const SAVED_EQ_NOTICE_VERSION = "saved-eq-2026-12-23-v1";
/** Shown in the full terms of the data agreement. The privacy page has the complete list. */
export const SAVED_EQ_NOTICE = "When you save an EQ to My Collection from Quick AutoEQ or Advanced tuning, we also save a copy for private project research, where the admin can see it: its filters and preamp, the public target it was made for (or that you started from your headphones as they are), your adjustments, the EQ fitter, and your headphone model if you chose it from our catalog. If the EQ came from a target kept in your browser, or from an EQ whose target we don't know, nothing is sent. Your headphone measurement, Channel Match, music and the name of the EQ are not sent. The copy is linked to your sign-in, and you can delete it in My Data. If you don't take part, saving works the same and nothing is sent.";
/**
 * When the data agreement began to name saved EQs. Agreements from before this time don't cover them.
 * RELEASE STEP: set this to the time the release goes live, never earlier. Until then it is deliberately late, so
 * anyone who agreed under the old wording, or in the time between, is asked once instead of being counted as covered.
 */
export const SAVED_EQ_AGREEMENT_FROM = Date.UTC(2027, 1, 1);

type Agreement = { submissionsEnabled?: boolean; agreedAt?: number | null; sharedAdmin?: boolean; testOnly?: boolean };
/** Whether this listener's current agreement covers saved EQs. Admin and test accounts never contribute. */
export const coversSavedEqs = (data: Agreement) => data.submissionsEnabled === true && !data.sharedAdmin && !data.testOnly
  && typeof data.agreedAt === "number" && data.agreedAt >= SAVED_EQ_AGREEMENT_FROM;

const ANSWER_KEY = "yinyang-saved-eqs-answer";
/** Where this listener stands on saved EQs. Works like guidedAgreement: the answer belongs to one agreement and one wording. */
export function savedEqAgreement(data: Agreement): "covered" | "yes" | "no" | "ask" | "none" {
  if (data.submissionsEnabled !== true || data.sharedAdmin || data.testOnly) return "none";
  if (coversSavedEqs(data)) return "covered";
  try {
    const saved = JSON.parse(localStorage.getItem(ANSWER_KEY) ?? "null") as { agreedAt?: unknown; notice?: unknown; yes?: unknown } | null;
    return saved?.agreedAt === (data.agreedAt ?? null) && saved.notice === SAVED_EQ_NOTICE_VERSION ? saved.yes === true ? "yes" : "no" : "ask";
  } catch { return "none"; }
}
/** False when the browser could not keep the answer. */
export function saveSavedEqAnswer(agreedAt: number | null, yes: boolean) {
  try { localStorage.setItem(ANSWER_KEY, JSON.stringify({ agreedAt, notice: SAVED_EQ_NOTICE_VERSION, yes })); return true; } catch { return false; }
}
