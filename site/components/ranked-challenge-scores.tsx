"use client";
import { useEffect, useRef, useState } from "react";
import { notifySharingChoicesChanged } from "@/lib/browser-data";
import { saveError } from "@/lib/request-error";

/** Takes back the published scores of the Peak and Dip challenge without deleting anything else. Shown while there are some, and then with the result. */
export function RankedChallengeScores({ published }: { published: boolean }) {
  const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [done, setDone] = useState(false), [error, setError] = useState("");
  const opener = useRef<HTMLButtonElement>(null), confirm = useRef<HTMLButtonElement>(null), result = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (asking) confirm.current?.focus(); }, [asking]);
  useEffect(() => { if (done) result.current?.focus(); }, [done]);
  async function withdraw() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/ear-practice", { method: "DELETE" });
      if (!response.ok) throw Error((await response.json() as { error?: string }).error || "Your ranked scores were not withdrawn.");
      setDone(true);
      notifySharingChoicesChanged(true);
    } catch (cause) { setError(saveError(cause, "Your ranked scores were not withdrawn.", "My Data")); }
    finally { setBusy(false); }
  }
  if (done) return <p ref={result} tabIndex={-1} role="status">Your ranked scores were withdrawn.</p>;
  if (!published) return null;
  return <div className="yy-public-name">
    <p>Your Peak and Dip ranked challenge scores are published under your username or an anonymous label.</p>
    {asking ? <>
      <p>This deletes your ranked scores and your current round. It cannot be undone. Your public username stays.</p>
      <div>
        <button ref={confirm} type="button" aria-disabled={busy || undefined} onClick={() => void withdraw()}>{busy ? "Withdrawing…" : "Delete ranked scores"}</button>
        <button type="button" disabled={busy} onClick={() => { setAsking(false); setError(""); requestAnimationFrame(() => opener.current?.focus()); }}>Cancel</button>
      </div>
    </> : <button ref={opener} type="button" onClick={() => setAsking(true)}>Withdraw ranked scores…</button>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
