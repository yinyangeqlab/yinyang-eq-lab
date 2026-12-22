"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileUp, Pencil, Search, X } from "lucide-react";
import { prepareSearchGroups, searchRows } from "@/lib/search";
import { catalogSearchFields, catalogSourceLabel, CATALOG_MEASUREMENT_NOTICE, importCatalogEntry, type CatalogMeasurement } from "@/lib/public-measurements";
import { measurementChannelMatch, type LibraryEq } from "@/lib/music-library-eq";
import { parseEqPresetText, savedEqToBlindPreset, type EqPreset } from "@/lib/blind-eq";
import type { ChannelMatch } from "@/lib/channel-balance";
import { musicDisplayTitle } from "@/lib/music-display";
import { removeSavedMeasurement } from "@/lib/saved-measurements";
import { PeqdbStudioSearch } from "@/components/peqdb-studio-search";
import { fitAutoEqAsync } from "@/lib/autoeq-client";
import { PEQDB_COMPARISON_BANDS, PEQDB_STUDIO_METHODS, fitterLabel, type PeqdbComparisonBands, type PeqdbStudioMethod } from "@/lib/fitter-settings";
import { fitPeqdbForSavedEq, savedEqMeasurement } from "@/lib/peqdb-comparison";
import { original, type Side, type Song } from "./audio";

/** `saved` marks a measurement saved in this browser: only those can be edited or removed here. */
export type Device = { id: string; name: string; match?: ChannelMatch; detail?: string; saved?: boolean };
export type Loaded = { preset: EqPreset; eq?: LibraryEq };
export type Picker = { kind: "headphones" | "song" } | { kind: "eq"; side: Side };
type PeqdbChoice = { method: PeqdbStudioMethod; bands: PeqdbComparisonBands };
let catalogCache: CatalogMeasurement[] | undefined;

export default function ComparePicker({ picker, saved, other, devices, songs, onDevice, onRemoveDevice, onEq, onSong, onClose }: {
  /** The saved EQ on the opposite side, which PEQdB can be compared with. */
  picker: Picker; saved: LibraryEq[]; other?: LibraryEq; devices: Device[]; songs: Song[];
  onDevice: (value: Device) => void; onRemoveDevice: (value: Device) => void; onEq: (value: Loaded) => void; onSong: (value: Song) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const removeDialog = useRef<HTMLDialogElement>(null);
  const [removing, setRemoving] = useState<Device | null>(null);
  useEffect(() => { if (removing && !removeDialog.current?.open) removeDialog.current?.showModal(); }, [removing]);
  function confirmRemove() {
    const device = removing;
    removeDialog.current?.close(); setRemoving(null);
    if (!device) return;
    if (!removeSavedMeasurement(device.id)) { setError("Couldn’t remove this headphone from the browser. Check that site storage is allowed."); return; }
    onRemoveDevice(device);
    dialog.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
  }
  const alive = useRef(false);
  const [query, setQuery] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(30), [catalog, setCatalog] = useState(catalogCache ?? []);
  const [loading, setLoading] = useState(picker.kind === "headphones" && !catalogCache);
  useEffect(() => {
    const node = dialog.current!;
    alive.current = true;
    node.showModal();
    node.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
    return () => { alive.current = false; node.close(); };
  }, []);
  useEffect(() => {
    if (picker.kind !== "headphones" || catalogCache) return;
    const request = new AbortController();
    void fetch("/api/headphone-catalog", { signal: request.signal }).then(async response => {
      if (!response.ok) throw Error();
      const data = await response.json() as { entries?: CatalogMeasurement[] };
      if (!Array.isArray(data.entries)) throw Error();
      catalogCache = data.entries;
      setCatalog(data.entries);
    }).catch(() => { if (!request.signal.aborted) setError("Catalog unavailable. Use a saved model or type your headphone name."); })
      .finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, [picker.kind]);

  async function chooseCatalog(row: CatalogMeasurement) {
    setError(""); setBusy(true);
    try {
      const measured = row.studio || (row.leftPath && row.rightPath) ? await importCatalogEntry(row) : undefined;
      if (alive.current) onDevice({ id: row.path, name: row.name, detail: catalogSourceLabel(row), match: measured && measurementChannelMatch(measured) });
    } catch { if (alive.current) setError("Couldn’t load this measurement. Try again or use the model name below for preset filters only."); }
    finally { if (alive.current) setBusy(false); }
  }
  async function upload(file?: File) {
    if (!file) return;
    setError("");
    try {
      if (picker.kind === "song") {
        if (file.size > 100_000_000) throw Error("Choose an audio file under 100 MB.");
        onSong({ title: file.name.replace(/\.[^.]+$/, ""), artist: "Local audio", duration: 0, file });
      } else {
        if (file.size > 200_000) throw Error("Choose an EQ TXT under 200 KB.");
        setBusy(true);
        const preset = parseEqPresetText(await file.text(), file.name.replace(/\.[^.]+$/, "").slice(0, 100) || "Uploaded EQ");
        if (alive.current) onEq({ preset });
      }
    } catch (cause) { if (alive.current) setError(cause instanceof Error ? cause.message : "Couldn’t open this file."); }
    finally { if (alive.current) setBusy(false); }
  }
  const fitRequest = useRef<AbortController | null>(null);
  useEffect(() => () => fitRequest.current?.abort(), []);
  const canFit = useMemo(() => picker.kind === "eq" && !!other?.target && !!savedEqMeasurement(other), [picker.kind, other]);
  async function choosePeqdb({ method, bands }: PeqdbChoice) {
    if (!other) return;
    fitRequest.current?.abort(); const request = new AbortController(); fitRequest.current = request;
    setError(""); setBusy(true);
    try {
      const eq = await fitPeqdbForSavedEq(other, method, bands, fitAutoEqAsync, request.signal);
      if (alive.current && !request.signal.aborted) onEq({ preset: savedEqToBlindPreset(eq), eq });
    } catch (cause) { if (alive.current && !request.signal.aborted) setError(cause instanceof Error ? cause.message : "Couldn’t make a PEQdB fit."); }
    finally { if (alive.current && fitRequest.current === request) setBusy(false); }
  }
  const options: { id: string; title: string; detail?: string; choose?: () => void; peqdb?: PeqdbChoice; device?: Device }[] = [];
  if (picker.kind === "eq") {
    options.push({ id: "original", title: original.name, detail: "Bypass preset filters", choose: () => onEq({ preset: original }) });
    if (other && canFit) for (const method of PEQDB_STUDIO_METHODS) for (const bands of PEQDB_COMPARISON_BANDS) options.push({ id: `${method}-${bands}`, title: fitterLabel({ method, bands }),
      detail: `Made for ${other.headphone || "your headphones"} → ${other.target!.name}`, peqdb: { method, bands } });
    for (const eq of saved) options.push({ id: eq.id, title: eq.name, detail: eq.headphone || eq.source, choose: () => {
      try { onEq({ preset: savedEqToBlindPreset(eq), eq }); } catch (cause) { setError(cause instanceof Error ? cause.message : "Couldn’t load this EQ."); }
    } });
  } else if (picker.kind === "song") {
    songs.forEach((song, i) => options.push({ id: String(i), title: musicDisplayTitle(song.title, song.catalogUrl), detail: song.artist, choose: () => onSong(song) }));
  } else {
    for (const device of devices) options.push({ id: device.id, title: device.name, detail: device.detail || "Saved headphones", choose: () => onDevice(device), device });
  }
  const filtered = searchRows(options, query, row => [row.title, row.detail ?? ""]);
  const searchCatalog = useMemo(() => prepareSearchGroups(catalog, catalogSearchFields), [catalog]);
  const groups = useMemo(() => searchCatalog(query, () => true), [query, searchCatalog]);
  const title = picker.kind === "eq" ? `Load EQ on ${picker.side === 0 ? "A" : "B"}` : picker.kind === "song" ? "Choose a song" : "Your headphones";
  function closePicker() {
    dialog.current?.close();
    onClose();
  }
  return <dialog className="quick-picker" ref={dialog} aria-labelledby="quick-picker-title" onCancel={event => { event.preventDefault(); closePicker(); }} onClick={event => { if (event.target === dialog.current) { const r = dialog.current.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) closePicker(); } }}>
    <header><h2 id="quick-picker-title">{title}</h2><button type="button" onClick={closePicker} aria-label="Close picker"><X size={20}/></button></header>
    <label className="quick-search"><Search size={17}/><input type="search" aria-label={title} placeholder={picker.kind === "headphones" ? "Search model, source or variant" : picker.kind === "song" ? "Search song or artist" : "Search Saved EQs"} maxLength={120} value={query} onChange={event => { setQuery(event.target.value); setLimit(30); }}/></label>
    {picker.kind !== "headphones" && <label className="quick-file"><FileUp size={17}/>{picker.kind === "eq" ? "Open EQ settings TXT" : "Open local audio"}<input disabled={busy} type="file" accept={picker.kind === "eq" ? ".txt,text/plain" : "audio/*,.flac,.wav,.mp3,.aac,.m4a,.ogg"} onChange={event => { void upload(event.target.files?.[0]); event.target.value = ""; }}/></label>}
    {error && <p role="alert">{error}</p>}
    {busy && <p role="status">Loading…</p>}
    {picker.kind === "eq" && !canFit && saved.length > 0 && <p>{other ? "PEQdB needs the headphone measurement and target saved with the other EQ." : "To compare with PEQdB, load your saved AutoEQ or personalized EQ on the other side first."}</p>}
    <div className="quick-options">
      {filtered.slice(0,limit).map(row => row.device?.saved ? <div className="quick-option-row" key={row.id}>
        <button type="button" disabled={busy} onClick={row.choose}><strong>{row.title}</strong><small>{row.detail}</small></button>
        <a className="quick-option-action" href="/shootout?tab=measurements" aria-label={`Edit ${row.title}`} title="Edit in Headphones"><Pencil size={16} aria-hidden="true"/></a>
        <button type="button" className="quick-option-action" disabled={busy} aria-label={`Remove ${row.title}`} title="Remove" onClick={() => setRemoving(row.device!)}><X size={17} aria-hidden="true"/></button>
      </div> : <button type="button" disabled={busy} key={row.id} onClick={() => row.peqdb ? void choosePeqdb(row.peqdb) : row.choose?.()}><strong>{row.title}</strong><small>{row.detail}</small></button>)}
      {picker.kind === "headphones" && query.trim() && <button type="button" disabled={busy} onClick={() => onDevice({ id: "named-" + query.trim(), name: query.trim() })}><strong>Use “{query.trim()}”</strong><small>Preset filters only</small></button>}
      {picker.kind === "headphones" && (catalog.length > 0 || !!query.trim()) && <details className="measurement-about">
        <summary>About measurements</summary>
        <p>Studio uses the combined response. Choose an original L + R pair for Channel Match.</p>
        <p>{CATALOG_MEASUREMENT_NOTICE}</p>
          <p>Studio curves are resampled from <a href="https://peqdb.com/studio/" target="_blank" rel="noreferrer">PEQdB Studio</a>. For corrections or removal, include the model, variant and measurement source.</p>
          <a href="mailto:yinyangeqlab@gmail.com?subject=Measurement%20credit%20or%20removal">Request a correction or removal</a>
        <a href="/shootout?tab=measurements">Import a measurement file</a>
      </details>}
      {filtered.length > limit && <button type="button" onClick={() => setLimit(value => value + 30)}>Show more</button>}
      {picker.kind === "headphones" && <PeqdbStudioSearch groups={groups} query={query} measurements={catalog} busy={busy} onChoose={chooseCatalog}
        emptyMessage={!loading && !error && !filtered.length ? "No matching measurements." : undefined}/>}
      {loading && <p role="status">Loading headphones…</p>}
      {picker.kind !== "headphones" && !filtered.length && <p>No matches.</p>}
    </div>
    {removing && <dialog ref={removeDialog} className="measurement-remove-dialog" aria-labelledby="quick-remove-title" aria-describedby="quick-remove-text" onClose={() => setRemoving(null)}>
      <h2 id="quick-remove-title">Remove {removing.name}?</h2>
      <p id="quick-remove-text">This is permanent. The saved measurement is removed from this browser and cannot be restored. With Account Sync on, it is also removed from your synced copy.</p>
      <div className="measurement-remove-actions">
        <button type="button" autoFocus onClick={() => removeDialog.current?.close()}>Cancel</button>
        <button type="button" data-danger="" onClick={confirmRemove}>Remove permanently</button>
      </div>
    </dialog>}
  </dialog>;
}
