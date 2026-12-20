"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import ConsentSheet, { PersonalShareAsk, shouldAskPersonal, type SavedChoices } from "@/components/consent-sheet";
import { VOTE_DATA_NOTICE_VERSION } from "@/lib/vote-data-notice";

type Privacy = SavedChoices;
export const consentAccepted = (data: Privacy) => data.sharedAdmin === true || (data.testOnly === true && data.consentTestOnly !== true) || (data.submissionsEnabled === true && data.agreementVersion === VOTE_DATA_NOTICE_VERSION);

/** Whether this listener has already agreed, without asking. Anything uncertain (offline, an error) counts as not
 *  agreed, so an action that can run without agreement, such as an EQ download, then records nothing. */
export async function sharingAgreed(): Promise<boolean> {
  try {
    const response = await fetch("/api/my-data", { cache: "no-store" });
    return response.ok && consentAccepted(await response.json() as Privacy);
  } catch { return false; }
}

/** `personal`: this action starts a Personal test, so earlier participants are asked once about Personal results. */
export function useConsentPrompt(context: string, options: { personal?: boolean } = {}) {
  const personal = options.personal === true;
  const [open, setOpen] = useState<null | "agree" | "personal">(null);
  const after = useRef<null | (() => void)>(null);
  const ask = useCallback(async (then: () => void) => {
    try {
      const response = await fetch("/api/my-data", { cache: "no-store" });
      if (response.ok) {
        const data = await response.json() as Privacy;
        if (consentAccepted(data)) {
          if (personal && shouldAskPersonal(data)) { after.current = then; setOpen("personal"); return; }
          then(); return;
        }
      }
    } catch { /* Fall through to the box; saving there reports a real error if the service is unreachable. */ }
    after.current = then; setOpen("agree");
  }, [personal]);
  const close = useCallback(() => { after.current = null; setOpen(null); }, []);
  const saved = useCallback(() => { setOpen(null); const next = after.current; after.current = null; next?.(); }, []);
  const dialog: ReactNode = open === "agree" ? <ConsentSheet context={context} onClose={close} onSaved={saved} />
    : open === "personal" ? <PersonalShareAsk onDone={saved} /> : null;
  return { ask, dialog };
}
