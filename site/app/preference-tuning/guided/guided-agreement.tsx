import { useRef, useState } from "react";
import { Button, Sheet } from "@/components/kit";
import { savedChoices } from "@/components/use-consent-prompt";
import { guidedAgreement, saveGuidedAnswer } from "@/lib/guided-research-notice";

/**
 * People who agreed before the agreement named Guided runs are asked once, when they start one. Either answer starts
 * the run, and so does a slow or failed look at their choices, which records nothing and asks another time.
 */
export function useGuidedAgreement() {
  const [checking, setChecking] = useState(false), [asking, setAsking] = useState<{ agreedAt: number | null; then: () => void } | null>(null);
  const busy = useRef(false);
  async function ask(then: () => void) {
    if (busy.current) return;
    busy.current = true; setChecking(true);
    const data = await savedChoices(AbortSignal.timeout(2500));
    busy.current = false; setChecking(false);
    if (data && guidedAgreement(data) === "ask") setAsking({ agreedAt: data.agreedAt ?? null, then }); else then();
  }
  function answer(yes: boolean) {
    if (!asking) return;
    saveGuidedAnswer(asking.agreedAt, yes); setAsking(null); asking.then();
  }
  const dialog = asking && <Sheet open onClose={() => answer(false)} title="Include your Guided runs in our research?" actions={<>
    <Button weight="quiet" onClick={() => answer(false)}>Not now</Button>
    <Button weight="primary" onClick={() => answer(true)}>Agree</Button>
  </>}>
    <p>You already take part in our private research. The agreement now covers Guided tuning too.</p>
    <ul className="yy-consent-uses">
      <li><strong>Saved for the admin to see:</strong> your starting sound, the settings you confirm at each step, your blind choices and the EQ you end up with. Your headphone model and song are named only if you picked them from our lists.</li>
      <li><strong>Never sent:</strong> your own audio or its name, or your headphone measurement.</li>
    </ul>
    <p>You can delete any run in My Data. Tuning works the same if you choose Not now.</p>
    <p><a className="yy-link" href="/privacy#privacy-guided-tuning" target="_blank" rel="noopener">Everything we save</a></p>
  </Sheet>;
  return { ask, checking, dialog };
}
