import { useRef, useState } from "react";
import { Button, Sheet } from "@/components/kit";
import { savedChoices } from "@/components/use-consent-prompt";
import { SAVED_EQ_NOTICE_VERSION, saveSavedEqAnswer, savedEqAgreement } from "@/lib/saved-eq-notice";
import type { SavedEqRecord } from "@/lib/saved-eq-record";

async function send(record: SavedEqRecord, acknowledged: boolean) {
  try {
    await fetch("/api/preference-exports", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ exportKind: "saved-eq", noticeVersion: SAVED_EQ_NOTICE_VERSION, acknowledged, record }) });
  } catch { /* The EQ is already saved. Its research copy is optional, so a failure is not shown. */ }
}

/**
 * Keeps a research copy of an EQ the listener just saved, when their agreement covers it. The save itself is already
 * done and never waits for this. People who agreed before the agreement named saved EQs are asked once, after a save.
 */
export function useSavedEqSharing() {
  const [asking, setAsking] = useState<{ agreedAt: number | null } | null>(null);
  // Everything saved while the question is open gets the same answer.
  const waiting = useRef<SavedEqRecord[]>([]);
  async function share(record: SavedEqRecord | null) {
    if (!record) return;
    const data = await savedChoices();
    const agreement = data ? savedEqAgreement(data) : "none";
    if (agreement === "covered" || agreement === "yes") { await send(record, agreement === "yes"); return; }
    if (agreement !== "ask") return;
    waiting.current.push(record);
    setAsking({ agreedAt: data!.agreedAt ?? null });
  }
  function answer(yes: boolean) {
    if (!asking) return;
    const records = waiting.current; waiting.current = [];
    const kept = saveSavedEqAnswer(asking.agreedAt, yes);
    setAsking(null);
    if (yes && kept) for (const record of records) void send(record, true);
  }
  const dialog = asking && <Sheet open onClose={() => answer(false)} title="Include your saved EQs in our research?" actions={<>
    <Button weight="quiet" onClick={() => answer(false)}>Not now</Button>
    <Button weight="primary" onClick={() => answer(true)}>Agree</Button>
  </>}>
    <p>Your EQ is saved. You already take part in our private research, and the agreement now covers EQs you save here too.</p>
    <ul className="yy-consent-uses">
      <li><strong>Copied for the admin to see:</strong> the EQ’s filters, the public target, your adjustments and the fitter. Your headphone model is named only if you picked it from our catalog.</li>
      <li><strong>Never sent:</strong> your headphone measurement, Channel Match, music, the EQ’s name, or an EQ made for a target that isn’t public.</li>
    </ul>
    <p>You can delete any copy in My Data. Saving works the same if you choose Not now.</p>
    <p><a className="yy-link" href="/privacy#privacy-saved-eqs" target="_blank" rel="noopener">Everything we save</a></p>
  </Sheet>;
  return { share, dialog };
}
