"use client";
// The short data agreement. One press of Agree records the comparison agreement and the Personal sharing
// notices together, so Blind, Open and Personal results are all saved. Site activity is still a Yes/No the
// listener must answer, and song details stay off unless switched on. People who already agreed see the full
// editor instead, where every saved choice can be changed.
// Both short prompts name every destination before the button: Blind and Open research and rankings, and the two
// uses of Personal choices (private research, and Community use, which can reach public group summaries).
import { useEffect, useRef, useState } from "react";
import "@/components/kit/theme.css";
import DataChoicesEditor from "@/components/data-choices-editor";
import { Button, Row, Segmented, Sheet, Switch } from "@/components/kit";
import { notifySharingChoicesChanged } from "@/lib/browser-data";
import { COMMUNITY_NOTICE_VERSION } from "@/lib/community-notice";
import { participationChoiceBody, PERSONAL_SHARE_ASKED } from "@/lib/participation-choices";
import { PERSONAL_RESEARCH_NOTICE_VERSION } from "@/lib/personal-research-notice";
import { VOTE_DATA_NOTICE_VERSION } from "@/lib/vote-data-notice";

export type SavedChoices = { submissionsEnabled?: boolean; agreementVersion?: string | null; personalResearchEnabled?: boolean; communityEnabled?: boolean; sharedAdmin?: boolean; testOnly?: boolean; consentTestOnly?: boolean; error?: string };
export const hasAgreed = (data: SavedChoices) => data.submissionsEnabled === true && data.agreementVersion === VOTE_DATA_NOTICE_VERSION;

type Props = { context?: string; onClose: () => void; onSaved: () => void };

/** The two uses of Personal choices, worded the same in both prompts. Agree and Share each turn on both. */
const PRIVATE_RESEARCH = "only the project sees your choices.";
const COMMUNITY_USE = "after validation and privacy review, your choices may contribute to public group summaries.";

export default function ConsentSheet({ context, onClose, onSaved }: Props) {
  const [saved, setSaved] = useState<SavedChoices | null>(null);
  const [activity, setActivity] = useState<"" | "yes" | "no">("");
  const [music, setMusic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const sending = useRef(false);

  useEffect(() => {
    let live = true;
    fetch("/api/my-data", { cache: "no-store" })
      .then(async response => { const data = await response.json() as SavedChoices; if (!response.ok) throw Error(data.error || "Could not load your saved choices."); if (live) { setError(""); setSaved(data); } })
      .catch(cause => { if (live) setError(cause instanceof Error ? cause.message : "Could not load your saved choices."); });
    return () => { live = false; };
  }, [attempt]);

  if (saved && hasAgreed(saved)) return <DataChoicesEditor forceReview context={context} onClose={onClose} onSaved={() => onSaved()}/>;

  async function agree() {
    if (!saved || sending.current || activity === "") return;
    const test = saved.consentTestOnly === true, monitoring = activity === "yes" && !test;
    sending.current = true; setBusy(true); setError("");
    try {
      const response = await fetch("/api/my-data", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(participationChoiceBody({ submit: true, shareMusic: music, activityMonitoring: monitoring, personalResearch: !test, community: !test })) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw Error(result.error || "Your choices were not saved.");
      try { localStorage.setItem("yinyang-activity-monitoring", String(monitoring)); window.dispatchEvent(new Event("yinyang-monitoring-choice")); notifySharingChoicesChanged(); } catch { /* Storage can be unavailable; the server copy is saved. */ }
      onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your choices were not saved.");
      sending.current = false; setBusy(false);
    }
  }

  const locked = saved?.testOnly === true && saved.consentTestOnly !== true;
  return <Sheet open onClose={() => { if (!sending.current) onClose(); }} title="Share your listening results?" actions={<>
    <Button weight="quiet" disabled={busy} onClick={onClose}>Not now</Button>
    <Button weight="primary" disabled={!saved || busy || locked || activity === ""} onClick={() => void agree()}>{busy ? "Saving…" : "Agree"}</Button>
  </>}>
    {context && <p className="yy-consent-context">{context}</p>}
    <p>Agree saves your test choices with your browser ID. Audio stays on your device.</p>
    <ul className="yy-consent-uses">
      <li><strong>Blind and Open:</strong> research. Eligible Blind results also count toward public rankings.</li>
      <li><strong>Personal, private research:</strong> {PRIVATE_RESEARCH}</li>
      <li><strong>Personal, Community use:</strong> {COMMUNITY_USE}</li>
    </ul>
    {locked ? <p role="note">Test account: sharing is off.</p> : <>
      <Row label="Site activity" hint="Pages and test times, kept 30 days">
        <Segmented label="Share site activity" value={activity} onChange={setActivity} options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }]}/>
      </Row>
      <Row label="Song details" hint="Tags and a fingerprint of your own music">
        <Switch label="Share song details" checked={music} onChange={setMusic} disabled={busy}/>
      </Row>
    </>}
    {error && <p role="alert" className="yy-consent-error">{error} {!saved && <button type="button" className="yy-link" onClick={() => setAttempt(value => value + 1)}>Try again</button>}</p>}
    <p><a className="yy-link" href="/participation?review=1">All choices and full terms</a> · <a className="yy-link" href="/my-data">Withdraw or delete any time</a></p>
  </Sheet>;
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
      notifySharingChoicesChanged(); finish();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Your choice was not saved."); setBusy(false); }
  }
  return <Sheet open onClose={() => { if (!busy) finish(); }} title="Also share your Personal results?" actions={<>
    <Button weight="quiet" disabled={busy} onClick={finish}>Not now</Button>
    <Button weight="primary" disabled={busy} onClick={() => void share()}>{busy ? "Saving…" : "Share"}</Button>
  </>}>
    <p>Share sends your future Personal test choices for two uses:</p>
    <ul className="yy-consent-uses">
      <li><strong>Private research:</strong> {PRIVATE_RESEARCH}</li>
      <li><strong>Community use:</strong> {COMMUNITY_USE}</li>
    </ul>
    <p>Earlier Personal tests are not sent for research.</p>
    {error && <p role="alert" className="yy-consent-error">{error}</p>}
    <p><a className="yy-link" href="/participation?review=1">All choices and full terms</a></p>
  </Sheet>;
}
