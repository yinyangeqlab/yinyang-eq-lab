import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { savedChoices } from "@/components/use-consent-prompt";
import { guidedResearchRecord } from "@/lib/guided-research";
import { GUIDED_RESEARCH_NOTICE_VERSION, guidedAgreement } from "@/lib/guided-research-notice";
import { isStepsRun, type GuidedDraft } from "@/lib/guided-tuning";

/**
 * Saves a finished run for private research when the listener agreed to it, in the data agreement or when asked once. It stays out of the
 * way: no message, no waiting, and a failed save is tried again the next time the result opens. Keeping the other
 * sound replaces the run's record. A record deleted in My Data is never saved again.
 */
export function useRecordedRun(draft: GuidedDraft, onChange: (next: GuidedDraft) => void) {
  // Runs from earlier versions were made when sessions were only sent by choice, so they stay on the device.
  const record = draft.runId && isStepsRun(draft.protocol) ? guidedResearchRecord(draft) : null;
  const signature = record ? JSON.stringify(record) : "";
  const settled = !signature || draft.shared?.signature === signature;
  const latest = useRef({ draft, onChange }), sending = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => { latest.current = { draft, onChange }; });
  useEffect(() => {
    if (settled) return;
    let current = true;
    const send = async () => {
      if (!current) return;
      const choices = await savedChoices(), agreement = choices ? guidedAgreement(choices) : "none";
      if (!current || agreement !== "covered" && agreement !== "yes") return;
      const { runId, shared } = latest.current.draft;
      const mark = (next: GuidedDraft["shared"]) => latest.current.onChange({ ...latest.current.draft, shared: next });
      // Marked before it leaves. If the answer is lost, the next save says it replaces a record, so a deleted one stays deleted.
      if (!shared) flushSync(() => mark({ at: Date.now(), signature: "sent" }));
      const response = await fetch("/api/guided-research", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" },
        body: `{"id":${JSON.stringify(runId)},"noticeVersion":${JSON.stringify(GUIDED_RESEARCH_NOTICE_VERSION)},"replaces":${!!shared},"acknowledged":${agreement === "yes"},"record":${signature}}` });
      const body = await response.json() as { savedAt?: number; error?: string };
      // 409: the listener deleted this run's record, so this version counts as dealt with too.
      const at = response.ok && Number.isSafeInteger(body.savedAt) ? body.savedAt : response.status === 409 ? shared?.at : undefined;
      if (current && at) mark({ at, signature });
      // Refused: nothing was stored, so the next try is a first save again.
      else if (current && !shared && body.error) mark(undefined);
    };
    // A short wait, so switching between the two sounds saves the one the listener settles on.
    const timer = setTimeout(() => { sending.current = sending.current.then(send).catch(() => {}); }, 800);
    return () => { current = false; clearTimeout(timer); };
  }, [settled, signature]);
}
