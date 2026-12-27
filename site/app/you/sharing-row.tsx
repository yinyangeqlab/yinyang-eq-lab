"use client";
// The data agreement at a glance: whether results are shared, with the short sheet (or the full editor,
// once agreed) one press away.
import { useCallback, useEffect, useState } from "react";
import ConsentSheet, { hasAgreed, type SavedChoices } from "@/components/consent-sheet";
import { Button, Row } from "@/components/kit";
import { DATA_CHOICES } from "@/lib/data-choices";

export default function SharingRow() {
  const [saved, setSaved] = useState<SavedChoices | null>(null);
  const [failed, setFailed] = useState(false), [retrying, setRetrying] = useState(false);
  const [open, setOpen] = useState(false);
  const load = useCallback(() => { void fetch("/api/my-data?view=choices", { cache: "no-store" }).then(response => response.ok ? response.json() as Promise<SavedChoices> : Promise.reject(response))
    .then(data => { setSaved(data); setFailed(false); }, () => { setSaved(null); setFailed(true); }).finally(() => setRetrying(false)); }, []);
  useEffect(load, [load]);
  const on = !!saved && hasAgreed(saved);
  // Personal has two uses with separate saved permissions, so the summary reads both.
  const research = saved?.personalResearchEnabled === true, community = saved?.communityEnabled === true;
  const personal = DATA_CHOICES.personalResults.name;
  const status = retrying || !saved && !failed ? "Checking…" : !saved ? "Could not be loaded" : saved.testOnly && !saved.consentTestOnly ? "Off · test account" : !on ? "Off"
    : research && community ? `On · Blind and Open · ${personal}`
    : research ? `On · Blind and Open · ${personal}: private research only`
    : community ? `On · Blind and Open · ${personal}: Community use only`
    : "On · Blind and Open";
  function press() {
    if (retrying) return;
    if (saved) { setOpen(true); return; }
    setRetrying(true); load();
  }
  // One button for both uses: it stays while the choices load again, so the keyboard does not lose its place.
  return <>
    <Row label="Sharing My Results" hint={<span role="status">{status}</span>}>{(saved || failed) && <Button aria-disabled={retrying || undefined} onClick={press}>{failed ? "Try again" : on ? "Change" : "Review"}</Button>}</Row>
    {open && <ConsentSheet onClose={() => setOpen(false)} onSaved={() => { setOpen(false); load(); }}/>}
  </>;
}
