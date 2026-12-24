"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import ConsentSheet, { PersonalShareAsk, shouldAskPersonal, type SavedChoices } from "@/components/consent-sheet";
import { consentAccepted, sharingAnswer } from "@/lib/sharing-choice";

type Privacy = SavedChoices;
export { consentAccepted };

/** The listener's saved choices, or null when they cannot be read (signed out, offline, an error). */
export async function savedChoices(signal?: AbortSignal): Promise<Privacy | null> {
  try {
    const response = await fetch("/api/my-data?view=choices", { cache: "no-store", signal });
    return response.ok ? await response.json() as Privacy : null;
  } catch { return null; }
}

/** Whether this listener has already agreed, without asking. Anything uncertain (offline, an error) counts as not
 *  agreed, so an action that can run without agreement, such as an EQ download, then records nothing. */
export async function sharingAgreed(): Promise<boolean> {
  const data = await savedChoices();
  return !!data && consentAccepted(data);
}

type Then = (shared: boolean) => void;
/** Asks about sharing once. Either answer continues with `then`, which is told whether to share, and neither is asked
 *  again. Closing the box without an answer does nothing, so the question comes back next time.
 *  `personal`: this action starts a Personal test, so earlier participants are asked once about Personal results.
 *  `required`: the action is itself a contribution, so an earlier no is asked again and a no stops it. */
export function useConsentPrompt(context: string, options: { personal?: boolean; required?: boolean } = {}) {
  const personal = options.personal === true, required = options.required === true;
  const [open, setOpen] = useState<null | "agree" | "personal">(null);
  const after = useRef<null | Then>(null);
  const ask = useCallback(async (then: Then) => {
    const data = await savedChoices();
    const answer = sharingAnswer(data);
    if (answer === "shared") {
      if (personal && data && shouldAskPersonal(data)) { after.current = then; setOpen("personal"); return; }
      then(true); return;
    }
    if (answer === "declined" && !required) { then(false); return; }
    after.current = then; setOpen("agree");
  }, [personal, required]);
  const close = useCallback(() => { after.current = null; setOpen(null); }, []);
  const finish = useCallback((shared: boolean) => { setOpen(null); const next = after.current; after.current = null; if (shared || !required) next?.(shared); }, [required]);
  const dialog: ReactNode = open === "agree" ? <ConsentSheet context={context} onClose={close} onDecline={() => finish(false)} onSaved={() => finish(true)} />
    : open === "personal" ? <PersonalShareAsk onDone={() => finish(true)} /> : null;
  return { ask, dialog };
}
