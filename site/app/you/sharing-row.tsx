"use client";
// The data agreement at a glance: whether results are shared, with the short sheet (or the full editor,
// once agreed) one press away.
import { useCallback, useEffect, useState } from "react";
import ConsentSheet, { hasAgreed, type SavedChoices } from "@/components/consent-sheet";
import { Button, Row } from "@/components/kit";

export default function SharingRow() {
  const [saved, setSaved] = useState<SavedChoices | null>(null);
  const [open, setOpen] = useState(false);
  const load = useCallback(() => { void fetch("/api/my-data?view=choices", { cache: "no-store" }).then(response => response.ok ? response.json() as Promise<SavedChoices> : null).then(setSaved).catch(() => setSaved(null)); }, []);
  useEffect(load, [load]);
  const on = !!saved && hasAgreed(saved);
  // Personal has two uses with separate saved permissions, so the summary reads both.
  const research = saved?.personalResearchEnabled === true, community = saved?.communityEnabled === true;
  const status = !saved ? "Not available in this browser yet" : saved.testOnly && !saved.consentTestOnly ? "Off · test account" : !on ? "Off"
    : research && community ? "On · Personal, Blind and Open"
    : research ? "On · Blind and Open · Personal: private research only"
    : community ? "On · Blind and Open · Personal: Community use only"
    : "On · Blind and Open";
  return <>
    <Row label="Sharing My Results" hint={status}>{saved && <Button onClick={() => setOpen(true)}>{on ? "Change" : "Review"}</Button>}</Row>
    {open && <ConsentSheet onClose={() => setOpen(false)} onSaved={() => { setOpen(false); load(); }}/>}
  </>;
}
