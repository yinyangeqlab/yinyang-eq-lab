"use client";
import { useRef, useState } from "react";

type Catalog = { id: string; period: string; headphone_type: string };
type PilotRecord = { kind: string; id: string; headphone_type: string; excluded: number };
type View = { catalogs: Catalog[]; analysis: unknown; adaptive?: unknown; records?: PilotRecord[] };
const catalogName = (catalog: Catalog) => `${catalog.period} · ${catalog.headphone_type}`;
const address = "/api/owner-research/community-pilot";

export default function CommunityPilotPanel() {
  const [view, setView] = useState<View | null>(null), [chosen, setChosen] = useState("");
  const [error, setError] = useState(""), [note, setNote] = useState(""), [busy, setBusy] = useState(false);
  const newest = useRef(0);
  async function load(id = "") {
    const request = ++newest.current;
    setBusy(true);
    try {
      const response = await fetch(address + (id ? `?catalog=${encodeURIComponent(id)}` : ""), { cache: "no-store" });
      if (!response.ok) throw new Error("Pilot analysis unavailable.");
      const result = await response.json() as View;
      // A slower answer for another catalog must not replace the one asked for last.
      if (request !== newest.current) return;
      setView(result);
      setChosen(id);
      setError("");
    } catch (cause) {
      if (request === newest.current) setError(cause instanceof Error ? cause.message : "Pilot analysis unavailable.");
    } finally { if (request === newest.current) setBusy(false); }
  }
  async function moderate(record: PilotRecord) {
    setBusy(true);
    try {
      const response = await fetch(address, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: record.kind, id: record.id, excluded: !record.excluded, note }),
      });
      if (!response.ok) throw new Error((await response.json().catch(() => ({})) as { error?: string }).error || "Moderation failed.");
      await load(chosen);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Moderation failed."); setBusy(false); }
  }
  const shown = view?.catalogs.find(catalog => catalog.id === chosen);
  return <section aria-label="Community pilot">
    <h2>Community Preferences · Private Validation Pilot</h2>
    <p>
      Public numeric release is disabled. Review completion, selection bias, coverage, ties, cycles and uncertainty
      before any release decision. Small cohorts and exact diagnostics stay admin-only.
    </p>
    <button type="button" disabled={busy} onClick={() => void load(chosen)}>{view ? "Refresh" : "Load pilot catalogs"}</button>
    {view?.catalogs.map(catalog => <button type="button" key={catalog.id} aria-pressed={catalog.id === chosen}
      onClick={() => void load(catalog.id)}>{catalogName(catalog)}</button>)}
    {error && <p role="alert">{error}</p>}
    {view && <>
      <details>
        <summary>Adaptive supporting evidence</summary>
        <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(view.adaptive, null, 2)}</pre>
      </details>
      <label>Moderation reason<input value={note} maxLength={240} onChange={event => setNote(event.target.value)} /></label>
      {view.records?.map(record => <p key={record.kind + record.id}>
        {record.kind} · {record.headphone_type} · {record.id.slice(0, 8)}{" "}
        <button type="button" disabled={busy || !note.trim()} onClick={() => void moderate(record)}>{record.excluded ? "Restore eligibility" : "Exclude from pilot analysis"}</button>
      </p>)}
    </>}
    {view?.analysis != null && <details open>
      <summary>Private diagnostics{shown ? ` for ${catalogName(shown)}` : ""}</summary>
      <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 500, overflow: "auto" }}>
        {JSON.stringify(view.analysis, null, 2)}
      </pre>
    </details>}
  </section>;
}
