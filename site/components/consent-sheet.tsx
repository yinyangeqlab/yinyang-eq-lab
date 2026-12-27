"use client";
import { useState } from "react";
import "@/components/kit/theme.css";
import DataChoicesEditor from "@/components/data-choices-editor";
import { Button, Sheet } from "@/components/kit";
import { notifySharingChoicesChanged } from "@/lib/browser-data";
import { COMMUNITY_NOTICE_VERSION } from "@/lib/community-notice";
import { PERSONAL_SHARE_ASKED } from "@/lib/participation-choices";
import { PERSONAL_RESEARCH_NOTICE_VERSION } from "@/lib/personal-research-notice";
import { saveError } from "@/lib/request-error";
import { VOTE_DATA_NOTICE_VERSION } from "@/lib/vote-data-notice";

export type SavedChoices = { submissionsEnabled?: boolean; agreementVersion?: string | null; agreedAt?: number | null; personalResearchEnabled?: boolean; communityEnabled?: boolean; sharedAdmin?: boolean; testOnly?: boolean; consentTestOnly?: boolean; error?: string };
export const hasAgreed = (data: SavedChoices) => data.submissionsEnabled === true && data.agreementVersion === VOTE_DATA_NOTICE_VERSION;

type Props = { context?: string; onClose: () => void; onDecline?: () => void; onSaved: () => void };

/** The two uses of Personal choices, worded the same in both prompts. The Personal option covers both. */
const PRIVATE_RESEARCH = "only the project sees individual choices.";
const COMMUNITY_USE = "reviewed group summaries may be public.";

// All entry points use the same editor and the same guarded save transaction.
export default function ConsentSheet({ context, onClose, onDecline = onClose, onSaved }: Props) {
  return <DataChoicesEditor forceReview context={context} onClose={onClose} onDecline={onDecline} onSaved={() => onSaved()}/>;
}

/** People who agreed before Personal results were part of the agreement are asked once, when they start a Personal test.
 *  Mixed settings (one Personal use on, the other off) are asked too. Share turns on only the use that is off, and
 *  Not now leaves both as saved, so nothing is changed without a press. */
export const shouldAskPersonal = (data: SavedChoices) => {
  if (!hasAgreed(data) || data.sharedAdmin || data.testOnly || typeof data.personalResearchEnabled !== "boolean" || typeof data.communityEnabled !== "boolean" || (data.personalResearchEnabled && data.communityEnabled)) return false;
  try { return localStorage.getItem(PERSONAL_SHARE_ASKED) !== "1"; } catch { return false; }
};

export function PersonalShareAsk({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const finish = () => { try { localStorage.setItem(PERSONAL_SHARE_ASKED, "1"); } catch { /* Asked again next time. */ } onDone(); };
  async function share() {
    setBusy(true); setError("");
    try {
      // One request, one transaction: both uses are saved together or neither is.
      const response = await fetch("/api/my-data", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "share-personal", personalResearchAcknowledged: true, personalResearchNoticeVersion: PERSONAL_RESEARCH_NOTICE_VERSION, communityAcknowledged: true, communityNoticeVersion: COMMUNITY_NOTICE_VERSION }) });
      if (!response.ok) throw Error(((await response.json().catch(() => ({}))) as { error?: string }).error || "Your choice was not saved.");
    } catch (cause) { setError(saveError(cause, "Your choice was not saved.")); setBusy(false); return; }
    // Saved from here on. Telling other tabs must not make it look as if it failed.
    notifySharingChoicesChanged(); finish();
  }
  return <Sheet open onClose={() => { if (!busy) finish(); }} title="Also share your Personal results?" actions={<>
    <Button weight="quiet" disabled={busy} onClick={finish}>Not now</Button>
    <Button weight="primary" disabled={busy} onClick={() => void share()}>{busy ? "Saving…" : "Agree to both"}</Button>
  </>}>
    <p>Share future Personal test choices for both uses?</p>
    <ul className="yy-consent-uses">
      <li><strong>Private research:</strong> {PRIVATE_RESEARCH}</li>
      <li><strong>Community use:</strong> {COMMUNITY_USE}</li>
    </ul>
    <p>Earlier Personal tests are not sent for research. Not now keeps your current choices.</p>
    {error && <p role="alert" className="yy-consent-error">{error}</p>}
    <p><a className="yy-link" href="/participation?review=1">All choices and full terms</a></p>
  </Sheet>;
}
