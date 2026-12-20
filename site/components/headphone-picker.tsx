"use client";

import { Check, Pencil, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { isImportedMeasurement, type HeadphoneMeasurement } from "@/lib/measurement";
import { catalogSearchFields, catalogSourceLabel, CATALOG_MEASUREMENT_NOTICE, type CatalogMeasurement } from "@/lib/public-measurements";
import { searchRows } from "@/lib/search";
import { PeqdbStudioSearch } from "./peqdb-studio-search";
import "./shootout-organization.css";

export type { CatalogMeasurement } from "@/lib/public-measurements";

export function MeasurementEntryActions({onBrowse,onSaved,onUpload}:{onBrowse:()=>void;onSaved:()=>void;onUpload:()=>void}) {
  return <div className="measurement-entry-actions"><button type="button" className="primary" onClick={onBrowse}>Find my headphones</button><button type="button" onClick={onSaved}>Use a saved measurement</button><button type="button" onClick={onUpload}>Use my measurement file</button></div>;
}

/** Every headphone search lists the listener's own headphones first, each with Edit (pencil) and Remove (x)
 * where the page supports them. Remove always asks first, in a dialog that says it is permanent
 * (owner, 2026-12-12). `canEdit` hides the pencil on rows the page cannot open in an editor. */
export default function HeadphonePicker({ rows, selectedId, headphoneType, onType, onSelect, onClear, onImport, onUpload, onEdit, onDelete, canEdit, browseRequest = 0, responsiveUploadLabel = false, tuningSearch = false }: {
  rows: HeadphoneMeasurement[];
  selectedId: string;
  headphoneType: "ie" | "oe" | null;
  onType: (type: "ie" | "oe") => void;
  onSelect: (id: string) => void;
  onClear: () => void;
  onImport: (entry: CatalogMeasurement) => Promise<void>;
  onUpload: () => void;
  onEdit?: (id: string) => void;
  onDelete?: (id: string) => void;
  canEdit?: (row: HeadphoneMeasurement) => boolean;
  responsiveUploadLabel?: boolean;
  browseRequest?: number;
  tuningSearch?: boolean;
}) {
  const resultsId = useId();
  const [limit, setLimit] = useState(30);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [editingQuery, setEditingQuery] = useState(false);
  const [studio, setStudio] = useState(false);
  const [catalog, setCatalog] = useState<CatalogMeasurement[]>([]);
  const [status, setStatus] = useState("");
  const [importError, setImportError] = useState("");
  const [busyPath, setBusyPath] = useState("");
  const [removing, setRemoving] = useState<HeadphoneMeasurement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const removeDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (removing && !removeDialog.current?.open) removeDialog.current?.showModal?.(); }, [removing]);
  function confirmRemove() {
    const row = removing;
    removeDialog.current?.close?.();
    setRemoving(null);
    if (!row) return;
    onDelete?.(row.id);
    // The row and its buttons are gone, so put focus on the next result, or the search box.
    requestAnimationFrame(() => (host.current?.querySelector<HTMLElement>("[data-measurement-option]") ?? input.current)?.focus());
  }
  function browseDatabase() {
    input.current?.focus();
    setOpen(true); setEditingQuery(true); setQuery(""); void load(); input.current?.scrollIntoView({block:"center",behavior:"smooth"});
  }
  const browseLatest=useRef(browseDatabase);
  useEffect(()=>{browseLatest.current=browseDatabase;});
  useEffect(() => {
    if (!browseRequest) return;
    const frame=requestAnimationFrame(()=>browseLatest.current());
    return () => cancelAnimationFrame(frame);
  }, [browseRequest]);
  const selected = rows.find(row => row.id === selectedId);
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => { if (host.current && !host.current.contains(event.target as Node)) { setOpen(false); setEditingQuery(false); } };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  const catalogRequest = useRef(false);
  async function load() {
    if (catalog.length || catalogRequest.current) return;
    catalogRequest.current = true;
    setStatus("Loading available headphones…");
    try {
      const response = await fetch("/api/headphone-catalog");
      if (response.status === 401 || response.status === 403) throw new Error("Sign in to search the shared headphone index. Saved measurements and your own files are still available.");
      if (!response.ok) throw new Error("We couldn’t load the headphone list. Try again, or use a measurement saved in this browser.");
      const data = await response.json() as { entries: CatalogMeasurement[] };
      if (!Array.isArray(data.entries)) throw new Error("We couldn’t load the headphone list. Try again, or use a measurement saved in this browser.");
      setCatalog(data.entries);
      setStatus(`${data.entries.length.toLocaleString()} measurements available.`);
    } catch (error) { setStatus(error instanceof Error ? error.message : "We couldn’t load the headphone list. Try again, or use a measurement saved in this browser."); }
    finally { catalogRequest.current = false; }
  }
  const needle = editingQuery ? query : "";
  const own = searchRows(rows, needle, row => [row.name, row.device, row.source, row.rig]);
  const uploaded = own.filter(row => !isImportedMeasurement(row));
  const imported = own.filter(isImportedMeasurement);
  const sourceLabel = (row: HeadphoneMeasurement) => {
    if (!isImportedMeasurement(row)) return row.source || "Your upload";
    try { return `Imported from ${new URL(row.source).hostname}`; } catch { return "Imported measurement"; }
  };
  const eligibleCatalog = tuningSearch && needle.trim() ? catalog : catalog.filter(row => !headphoneType || row.type === headphoneType);
  const publicMatches = studio ? [] : searchRows(eligibleCatalog, needle, catalogSearchFields);
  const publicRows = publicMatches.slice(0, limit);
  function closeResults(restoreFocus = true) {
    // Focus first: onFocus opens search, so close it afterward in the same update.
    if (restoreFocus) input.current?.focus();
    setOpen(false); setEditingQuery(false); setQuery("");
  }
  // Uploads first, then headphones saved from the index. All headphone types, because a saved headphone stays
  // usable whichever type filter is on.
  const ownRows = [...uploaded, ...imported];
  const savedResults = rows.length > 0 && <>
    <strong>Your headphones</strong>
    {ownRows.length ? ownRows.map(row => <div className="saved-search-row" key={row.id}>
      <button type="button" data-measurement-option aria-pressed={row.id === selectedId} onClick={() => { onSelect(row.id); closeResults(); }}><b>{row.name}{row.id === selectedId && <Check size={16} aria-hidden="true"/>}</b><small>{row.type === "ie" ? "In-Ear" : "Over-Ear"} · {sourceLabel(row)} · {row.rig}</small></button>
      {onEdit && (!canEdit || canEdit(row)) && <button type="button" className="search-row-action" aria-label={`Edit ${row.name}`} title="Edit" onClick={() => { setOpen(false); onEdit(row.id); }}><Pencil size={16} aria-hidden="true"/></button>}
      {onDelete && <button type="button" className="search-row-action" aria-label={`Remove ${row.name}`} title="Remove" onClick={() => setRemoving(row)}><X size={17} aria-hidden="true"/></button>}
    </div>) : <p>None of your headphones match.</p>}
  </>;
  async function importRow(entry: CatalogMeasurement) {
    setImportError("");
    setBusyPath(entry.path);
    try { await onImport(entry); closeResults(host.current?.contains(document.activeElement) || document.activeElement === document.body); }
    catch (error) { setImportError(error instanceof Error ? error.message : "Could not import measurement."); }
    finally { setBusyPath(""); }
  }
  return <div className="measurement-picker">
    {tuningSearch && <label className="measurement-saved-note" htmlFor={`${resultsId}-search`}><strong>Search headphone index</strong> · All headphone types</label>}
    <span className="headphone-mark" role="img" aria-label="Headphones"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 17v-2a11 11 0 0 1 22 0v2"/><path d="M7 16.5h1a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3Z"/><path d="M25 16.5h-1a3 3 0 0 0-3 3v4a3 3 0 0 0 3 3h1a3 3 0 0 0 3-3v-4a3 3 0 0 0-3-3Z"/><path d="M7.5 19.5v4m17-4v4"/></svg></span>
    <div className="headphone-type-switch" role="group" aria-label="Your headphone type">
      <svg className="headphone-type-active-shape" viewBox="0 0 210 46" preserveAspectRatio="none" aria-hidden="true"><path d={headphoneType === "oe" ? "M105 2H187A21 21 0 0 1 208 23A21 21 0 0 1 187 44H105C117 44 117 23 105 23C93 23 93 2 105 2Z" : "M23 2H105C93 2 93 23 105 23C117 23 117 44 105 44H23A21 21 0 0 1 2 23A21 21 0 0 1 23 2Z"} fill={headphoneType === "oe" ? "#123d47" : "#164653"} stroke="#4db8c4" strokeWidth="1.5" strokeLinejoin="round" /></svg>
      <button type="button" data-headphone-type="ie" className={headphoneType === "ie" ? "active" : ""} aria-pressed={headphoneType === "ie"} onClick={() => onType("ie")} aria-label="In-Ear"><span>In-</span><span>Ear</span></button>
      <button type="button" data-headphone-type="oe" className={headphoneType === "oe" ? "active" : ""} aria-pressed={headphoneType === "oe"} onClick={() => onType("oe")} aria-label="Over-Ear"><span>Over-</span><span>Ear</span></button>
    </div>
    <div className="headphone-search" ref={host} onBlur={event => {
      if (event.currentTarget.contains(event.relatedTarget)) return;
      setOpen(false);
      setEditingQuery(false);
    }}>
      <input ref={input} id={`${resultsId}-search`} type="search" title={selected?.name} aria-label={tuningSearch ? "Search headphone index" : "Find your headphone model"} aria-controls={open ? resultsId : undefined} aria-describedby={`${resultsId}-help`} autoComplete="off" spellCheck={false} placeholder={studio ? "Search model, source or variant" : "Search brand, model or source"} value={open && editingQuery ? query : selected?.name ?? ""} onFocus={event => { if (open) return; setOpen(true); setEditingQuery(false); setQuery(""); if (selected) event.currentTarget.select(); void load(); }} onChange={event => { setEditingQuery(true); setQuery(event.target.value); setLimit(30); setOpen(true); if (!open && !status) void load(); }} onClick={() => { if (!open) { setOpen(true); void load(); } }} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); if (open || editingQuery) { setOpen(false); setEditingQuery(false); } else input.current?.closest("dialog")?.dispatchEvent(new Event("cancel", { cancelable: true })); } if(event.key==="ArrowDown"){event.preventDefault();if(open)host.current?.querySelector<HTMLElement>('[data-measurement-option]')?.focus();else{setOpen(true);void load();requestAnimationFrame(()=>{if(document.activeElement===input.current)host.current?.querySelector<HTMLElement>('[data-measurement-option]')?.focus();});}} }} />


      <span id={`${resultsId}-help`} className="sr-only">Press Down to enter measurement results, Tab to move through their actions, and Escape to close results.</span>
      {selected && <button type="button" className="measurement-clear-selection" aria-label="Clear selected headphones" title="Clear selection" onClick={()=>{onClear();closeResults();}}><X size={16} strokeWidth={2} aria-hidden="true"/></button>}
      {open && <div id={resultsId} className="headphone-search-results" role="region" aria-label="Measurement search results" onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); input.current?.focus(); setOpen(false); setEditingQuery(false); } }}>
        {savedResults}
        <button type="button" className="peqdb-studio-toggle" aria-pressed={studio} onClick={() => setStudio(value => !value)}>Search PEQdB Studio</button>
        {studio ? <PeqdbStudioSearch query={needle} type={headphoneType} onUpload={() => { closeResults(false); onUpload(); }}/> : <>
        <strong>{tuningSearch ? "Headphone index" : "Available headphones · measurement sources"}</strong>
        {tuningSearch && catalog.length > 0 && <p role="status">{publicMatches.length.toLocaleString()} matches · {publicRows.length.toLocaleString()} shown · {catalog.length.toLocaleString()} indexed measurements</p>}
        {!tuningSearch && <p className="beginner-note">In-ear headphones fit inside the ear canal; over-ear headphones have ear cups. Choose your exact model. Multiple entries may come from different test equipment or sources; do not guess a different model if yours is missing.</p>}
        {catalog.length > 0 && <p>{CATALOG_MEASUREMENT_NOTICE}</p>}
        {publicRows.length ? publicRows.map(row => <button type="button" data-measurement-option disabled={!!busyPath} key={row.path} onClick={() => void importRow(row)}><b>{row.name}</b><small>{row.type === "ie" ? "In-Ear" : "Over-Ear"} · {catalogSourceLabel(row)}{row.rig ? ` · Rig: ${row.rig}` : " · Rig not listed"}</small></button>) : <p role={catalog.length ? undefined : "status"}>{catalog.length ? tuningSearch ? "No matches. Try a shorter model name or another spelling." : "No matching headphones. Check the model spelling and headphone-type filter. A different model may need different settings." : status || "Loading…"}</p>}
        {importError && <p role="alert">{importError}</p>}
        {!catalog.length&&status&&!status.startsWith("Loading")&&<button type="button" onClick={()=>void load()}>Try loading headphones again</button>}{!tuningSearch && catalog.length > 0 && <p role="status">{status} {publicMatches.length} of {eligibleCatalog.length} match; {publicRows.length} shown.</p>}
        {publicRows.length < publicMatches.length && <button type="button" onClick={()=>setLimit(value=>value+30)}>Show more measurements</button>}
        </>}
      </div>}
      {removing && <dialog ref={removeDialog} className="measurement-remove-dialog" aria-labelledby={`${resultsId}-remove-title`} aria-describedby={`${resultsId}-remove-text`} onClose={() => setRemoving(null)}>
        <h2 id={`${resultsId}-remove-title`}>Remove {removing.name}?</h2>
        <p id={`${resultsId}-remove-text`}>This is permanent. The saved measurement is removed from this browser and cannot be restored. With Account Sync on, it is also removed from your synced copy.{removing.researchContributionId ? " The copy you contributed to research is not affected; manage it in My data." : ""}</p>
        <div className="measurement-remove-actions">
          <button type="button" autoFocus onClick={() => removeDialog.current?.close?.()}>Cancel</button>
          <button type="button" data-danger="" onClick={confirmRemove}>Remove permanently</button>
        </div>
      </dialog>}
    </div>
    <button type="button" className="add-measurement-button" onClick={onUpload}><span className="upload-plus" aria-hidden="true">+</span><span className={responsiveUploadLabel ? "pt-upload-long" : undefined}>Use my measurement file</span>{responsiveUploadLabel && <span className="pt-upload-short">Use my file</span>}</button>
    {rows.length>0&&<p className="measurement-saved-note">Your saved measurements stay available in both views. Selecting one switches to its headphone type.</p>}
  </div>;
}
