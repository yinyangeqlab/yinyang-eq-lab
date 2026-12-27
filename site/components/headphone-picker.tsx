"use client";

import { Check, Pencil, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { isImportedMeasurement, type HeadphoneMeasurement } from "@/lib/measurement";
import { catalogSearchFields, catalogSourceLabel, CATALOG_MEASUREMENT_NOTICE, type CatalogMeasurement } from "@/lib/public-measurements";
import { prepareSearchGroups, searchRows } from "@/lib/search";
import { scrollMotion } from "@/lib/reduced-motion";
import { PeqdbStudioSearch } from "./peqdb-studio-search";
import "./shootout-organization.css";

export type { CatalogMeasurement } from "@/lib/public-measurements";

const LIST_PROBLEM = "We couldn’t load the headphone list. Try again, or use a measurement saved in this browser.";
/** Safari gives a pressed button or link no focus, and the field losing it would close the results before the click arrives. */
export const keepSearchFocus = (event: React.MouseEvent) => { if ((event.target as Element).closest("button, summary, a")) event.preventDefault(); };

export function MeasurementEntryActions({onBrowse,onSaved,onUpload}:{onBrowse:()=>void;onSaved:()=>void;onUpload:()=>void}) {
  return <div className="measurement-entry-actions">
    <button type="button" className="primary" onClick={onBrowse}>Find my headphones</button>
    <button type="button" onClick={onSaved}>Use a saved measurement</button>
    <button type="button" onClick={onUpload}>Use my measurement file</button>
  </div>;
}

/** Every headphone search lists the listener's own headphones first, each with Edit (pencil) and Remove (x)
 * where the page supports them. Remove always asks first, in a dialog that says it is permanent
 * (owner, 2026-12-12). `canEdit` hides the pencil on rows the page cannot open in an editor. */
export default function HeadphonePicker({
  rows,
  selectedId,
  headphoneType,
  onType,
  onSelect,
  onClear,
  onImport,
  onUpload,
  stepHeading,
  onEdit,
  onDelete,
  canEdit,
  browseRequest = 0,
  responsiveUploadLabel = false,
  tuningSearch = false
}: {
  rows: HeadphoneMeasurement[];
  selectedId: string;
  headphoneType: "ie" | "oe" | null;
  onType: (type: "ie" | "oe") => void;
  onSelect: (id: string) => void;
  onClear: () => void;
  onImport: (entry: CatalogMeasurement) => Promise<void>;
  onUpload?: () => void;
  stepHeading?: React.ReactNode;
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
    setOpen(true); setEditingQuery(true); setQuery(""); void load(); input.current?.scrollIntoView({block:"center",behavior:scrollMotion()});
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
    const dismiss = (event: PointerEvent) => {
      if (host.current && !host.current.contains(event.target as Node)) { setOpen(false); setEditingQuery(false); }
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  const catalogRequest = useRef(false);
  async function load() {
    if (catalog.length || catalogRequest.current) return;
    catalogRequest.current = true;
    setStatus("Loading available headphones…");
    try {
      const response = await fetch("/api/headphone-catalog").catch(() => { throw new Error(LIST_PROBLEM); });
      if (response.status === 401 || response.status === 403) throw new Error(
        "Sign in to search the shared headphone index. Saved measurements and your own files are still available."
      );
      const data = response.ok ? await response.json().catch(() => null) as { entries: CatalogMeasurement[] } | null : null;
      if (!Array.isArray(data?.entries)) throw new Error(LIST_PROBLEM);
      setCatalog(data.entries);
      setStatus("");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : LIST_PROBLEM);
    }
    finally { catalogRequest.current = false; }
  }
  const needle = editingQuery ? query : "";
  const own = useMemo(() => searchRows(rows, needle, row => [row.name, row.device, row.source, row.rig]), [rows, needle]);
  const uploaded = own.filter(row => !isImportedMeasurement(row));
  const imported = own.filter(isImportedMeasurement);
  const sourceLabel = (row: HeadphoneMeasurement) => {
    if (!isImportedMeasurement(row)) return row.source || "Your upload";
    if (row.source.startsWith("https://peqdb.com/studio/")) return row.notes.replace(/^Imported from /, "").replace(/\.$/, "");
    try { return `Imported from ${new URL(row.source).hostname}`; } catch { return "Imported measurement"; }
  };
  const searchType = tuningSearch && needle.trim() ? null : headphoneType;
  const eligibleCatalog = useMemo(() => searchType ? catalog.filter(row => row.type === searchType) : catalog, [catalog, searchType]);
  const searchCatalog = useMemo(() => prepareSearchGroups(eligibleCatalog, catalogSearchFields), [eligibleCatalog]);
  const groups = useMemo(() => open ? searchCatalog(needle, () => true) : [], [open, searchCatalog, needle]);
  const publicMatches = useMemo(() => groups.flat(), [groups]);
  const noMatches = tuningSearch
    ? "No matches. Try a shorter model name or another spelling."
    : "No matching headphones. Check the model spelling and headphone-type filter.";
  const publicRows = publicMatches.slice(0, limit);
  function closeResults(restoreFocus = true) {
    setImportError("");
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
      {onEdit && (!canEdit || canEdit(row))
        && <button type="button" className="search-row-action" aria-label={`Edit ${row.name}`} title="Edit" onClick={() => { setOpen(false); onEdit(row.id); }}><Pencil size={16} aria-hidden="true"/></button>}
      {onDelete
        && <button type="button" className="search-row-action" aria-label={`Remove ${row.name}`} title="Remove" onClick={() => setRemoving(row)}><X size={17} aria-hidden="true"/></button>}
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
    {!stepHeading && <span className="headphone-mark" role="img" aria-label="Headphones"><HeadphoneIcon/></span>}
    <div className="headphone-type-switch" role="group" aria-label="Your headphone type">
      <button type="button" data-headphone-type="ie" className={headphoneType === "ie" ? "active" : ""} aria-pressed={headphoneType === "ie"} onClick={() => onType("ie")} aria-label="In-Ear">
        {stepHeading && <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 14a5 5 0 1 1 4-8v5a3 3 0 0 1-3 3v6H5v-6m8-8a5 5 0 1 1 6 8v6h-3v-6a3 3 0 0 1-3-3zM7 7v2m10-2v2"/></svg>}In-ear
      </button>
      <button type="button" data-headphone-type="oe" className={headphoneType === "oe" ? "active" : ""} aria-pressed={headphoneType === "oe"} onClick={() => onType("oe")} aria-label="Over-Ear">
        {stepHeading && <HeadphoneIcon/>}Over-ear
      </button>
    </div>
    {stepHeading}
    <div className="headphone-search" ref={host} onBlur={event => {
      if (event.currentTarget.contains(event.relatedTarget)) return;
      setOpen(false);
      setEditingQuery(false);
    }}>
      <input
        ref={input}
        id={`${resultsId}-search`}
        type="search"
        title={selected?.name}
        aria-label={tuningSearch ? "Search headphone index" : "Find your headphone model"}
        aria-controls={open ? resultsId : undefined}
        aria-describedby={`${resultsId}-help`}
        autoComplete="off"
        spellCheck={false}
        placeholder="Search headphones"
        value={open && editingQuery ? query : selected?.name ?? ""}
        onFocus={event => {
          if (open) return;
          setOpen(true);
          setEditingQuery(false);
          setQuery("");
          if (selected) event.currentTarget.select();
          void load();
        }}
        onChange={event => {
          setImportError("");
          setEditingQuery(true);
          setQuery(event.target.value);
          setLimit(30);
          setOpen(true);
          if (!open && !status) void load();
        }}
        onClick={() => { if (!open) { setOpen(true); void load(); } }}
        onKeyDown={event => {
          if (event.key === "Escape") {
            event.preventDefault();
            if (open || editingQuery) { setOpen(false); setEditingQuery(false); } else input.current?.closest("dialog")?.dispatchEvent(
              new Event("cancel", { cancelable: true })
            );
          }
          if(event.key==="ArrowDown"){
            event.preventDefault();
            if(open)host.current?.querySelector<HTMLElement>('[data-measurement-option]')?.focus();else{
              setOpen(true);
              void load();
              requestAnimationFrame(()=>{
                if(document.activeElement===input.current)host.current?.querySelector<HTMLElement>('[data-measurement-option]')?.focus();
              });
            }
          }
        }}
      />


      <span id={`${resultsId}-help`} className="sr-only">
        Press Down to enter measurement results, Tab to move through their actions, and Escape to close results.
      </span>
      {selected
        && <button type="button" className="measurement-clear-selection" aria-label="Clear selected headphones" title="Clear selection" onClick={()=>{onClear();closeResults();}}><X size={16} strokeWidth={2} aria-hidden="true"/></button>}
      {open
        && <div
          id={resultsId}
          className="headphone-search-results"
          role="region"
          aria-label="Measurement search results"
          onMouseDown={keepSearchFocus}
          onKeyDown={event => {
            if (event.key === "Escape") {
              event.preventDefault(); event.stopPropagation();
              input.current?.focus();
              setOpen(false);
              setEditingQuery(false);
            }
          }}
        >
        {savedResults}
        {(catalog.length > 0 || !!needle.trim()) && <details className="measurement-about">
          <summary>About measurements</summary>
          <p>Choose your exact model and variant. Studio uses a combined response. For Channel Match, choose an original L + R pair.</p>
          {!!rows.length && <p>Saved headphones appear in both views. Choosing one switches to its headphone type.</p>}
          <p>{CATALOG_MEASUREMENT_NOTICE}</p>
          <p>
            Studio curves are resampled from <a href="https://peqdb.com/studio/" target="_blank" rel="noreferrer">PEQdB Studio</a>
            . For corrections or removal, include the model, variant and measurement source.
          </p>
          <a href="mailto:yinyangeqlab@gmail.com?subject=Measurement%20credit%20or%20removal">Request a correction or removal</a>
        </details>}
        <PeqdbStudioSearch groups={groups} query={needle} type={searchType}
          emptyMessage={catalog.length > 0 && !ownRows.length ? noMatches : undefined}
          measurements={eligibleCatalog} busy={!!busyPath} onChoose={importRow}>
          {!!publicRows.length
            && <strong role="status">
              Headphone index · {publicMatches.length.toLocaleString()} {publicMatches.length === 1 ? "match" : "matches"}
            </strong>}
          {publicRows.map(row => <button type="button" data-measurement-option aria-disabled={!!busyPath} key={row.path} onClick={() => { if (!busyPath) void importRow(row); }}><b>{row.name}</b><small>{row.type === "ie" ? "In-Ear" : "Over-Ear"} · {catalogSourceLabel(row)}{row.rig ? ` · Rig: ${row.rig}` : " · Rig not listed"}{row.leftPath && row.rightPath && <span className="peqdb-pair-action"> · L + R</span>}</small></button>)}
          {publicRows.length < publicMatches.length
            && <button type="button" onClick={()=>setLimit(value=>value+30)}>Show more measurements</button>}
        </PeqdbStudioSearch>
        {!catalog.length && <p role="status">{status || "Loading…"}</p>}
        {!catalog.length && status && !status.startsWith("Loading")
          && <button type="button" onClick={() => void load()}>Try loading headphones again</button>}
        {busyPath && <p className="measurement-feedback" role="status">Loading measurement…</p>}
        {importError && <p className="measurement-feedback" role="alert">{importError}</p>}
      </div>}
      {removing
        && <dialog ref={removeDialog} className="measurement-remove-dialog" aria-labelledby={`${resultsId}-remove-title`} aria-describedby={`${resultsId}-remove-text`} onClose={() => setRemoving(null)}
        >
        <h2 id={`${resultsId}-remove-title`}>Remove {removing.name}?</h2>
        <p id={`${resultsId}-remove-text`}>
          This is permanent. The saved measurement is removed from this browser and cannot be restored. With Account
          Sync on, it is also removed from your synced copy.
          {removing.researchContributionId ? " The copy you contributed to research is not affected; manage it in My Data." : ""}
        </p>
        <div className="measurement-remove-actions">
          <button type="button" autoFocus onClick={() => removeDialog.current?.close?.()}>Cancel</button>
          <button type="button" data-danger="" onClick={confirmRemove}>Remove permanently</button>
        </div>
      </dialog>}
    </div>
    {onUpload
      && <button type="button" className="add-measurement-button" onClick={onUpload}><span className="upload-plus" aria-hidden="true">+</span><span className={responsiveUploadLabel ? "pt-upload-long" : undefined}>Use my measurement file</span>{responsiveUploadLabel && <span className="pt-upload-short">Use my file</span>}</button>}
  </div>;
}

function HeadphoneIcon() {
  return <svg
    viewBox="0 0 24 24"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M2 15v-3a10 10 0 0 1 20 0v3M5 10a7.3 7.3 0 0 1 14 0"/>
    <rect x="2" y="12" width="6" height="9" rx="2.5" transform="rotate(-12 5 16)"/>
    <rect x="16" y="12" width="6" height="9" rx="2.5" transform="rotate(12 19 16)"/>
  </svg>;
}
