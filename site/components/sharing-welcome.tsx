"use client";
import { useEffect, useState } from "react";
import ConsentSheet from "@/components/consent-sheet";
import { savedChoices } from "@/components/use-consent-prompt";
import { sharingAnswer } from "@/lib/sharing-choice";

const TOOLS = new Set(["/listen", "/preference-tuning", "/music-library", "/ear-tuning", "/community-preferences"]);

/** Asks each listener about sharing the first time they open a tool. Both answers are remembered. Reading pages and
 *  A/B EQs, which records nothing, never ask, and nobody is asked while their account's choices cannot be read. */
export default function SharingWelcome({ pathname }: { pathname: string | null }) {
  const tool = !!pathname && TOOLS.has(pathname);
  const [asking, setAsking] = useState(false), [closed, setClosed] = useState(false);
  useEffect(() => {
    if (!tool || closed) return;
    const request = new AbortController();
    void savedChoices(request.signal).then(data => { if (!request.signal.aborted && data && sharingAnswer(data) === "ask") setAsking(true); });
    return () => request.abort();
  }, [tool, closed]);
  if (!tool || !asking) return null;
  const done = () => { setAsking(false); setClosed(true); };
  return <ConsentSheet onClose={done} onDecline={done} onSaved={done}/>;
}
