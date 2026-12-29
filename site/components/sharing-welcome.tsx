"use client";
import { useEffect, useState } from "react";
import ConsentSheet from "@/components/consent-sheet";
import { savedChoices } from "@/components/use-consent-prompt";
import { sharingAnswer } from "@/lib/sharing-choice";

/** Asks each listener about sharing the first time they open a tool. Both answers are remembered. Reading pages and
 *  A/B EQs, which records nothing, never ask, and nobody is asked while their account's choices cannot be read. */
export default function SharingWelcome() {
  const [asking, setAsking] = useState(false), [closed, setClosed] = useState(false);
  useEffect(() => {
    if (closed) return;
    const request = new AbortController();
    void savedChoices(request.signal).then(data => { if (!request.signal.aborted && data && sharingAnswer(data) === "ask") setAsking(true); });
    return () => request.abort();
  }, [closed]);
  if (!asking) return null;
  const done = () => { setAsking(false); setClosed(true); };
  return <ConsentSheet onClose={done} onDecline={done} onSaved={done}/>;
}
