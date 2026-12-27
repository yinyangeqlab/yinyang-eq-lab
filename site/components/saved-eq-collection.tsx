"use client";
import { blindEqHref } from "@/lib/blind-eq";
import { PERSONAL_AREA_TITLE } from "@/lib/personal-area";
import Link from "next/link";
import CompanionPresetHistory from "./companion-preset-history";
import { OpenInPhoneEq } from "./phone-eq-link";
import LibraryEqUpload from "./library-eq-upload";

import { useEffect, useMemo, useRef, useState } from "react";
import { measurementChannelMatch, loadLibraryEqs, removeLibraryEqs, saveLibraryEq, type LibraryEq } from "@/lib/music-library-eq";
import { downloadChannelMatch, downloadLocalFile } from "@/lib/channel-match-export";
import ExportNameEditor from "./export-name-editor";
import { LOUDNESS_NOTE, loudnessText, savedEqLoudness, signedDb } from "@/lib/eq-loudness";
import { exportName, noteEqText } from "@/lib/export-label";
import { DEFAULT_EQ_SAMPLE_RATE, fitSampleRate, sampleRateLabel, sampleRateNote } from "@/lib/fitter-settings";
import { fileText } from "@/lib/file-text";
import { parseChannelMatchPreset } from "@/lib/peq-preset";
import type { ChannelMatch } from "@/lib/channel-balance";
import type { HeadphoneMeasurement } from "@/lib/measurement";
import "./saved-eq-collection.css";

function SavedDate({ value, label }: { value?: number; label: string }) {
  return value ? <span>{label} <time dateTime={new Date(value).toISOString()}>{new Date(value).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time></span> : <span>Saved date unavailable</span>;
}

export default function SavedEqCollection({ measurements, onUpdate, onSetAutomaticMatchVisibility, companionOnly=false }: {
  companionOnly?: boolean;
  measurements: HeadphoneMeasurement[];
  onUpdate: (row: HeadphoneMeasurement) => void;
  onSetAutomaticMatchVisibility: (ids: string[], visible: boolean) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [eqs, setEqs] = useState<LibraryEq[]>([]), [message, setMessage] = useState("");
  const [modelId, setModelId] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteRequest, setDeleteRequest] = useState<string[] | null>(null);
  const [eqModels, setEqModels] = useState<Record<string, string>>({});
  const [selectedMatchIds, setSelectedMatchIds] = useState<string[]>([]);
  const matchesHeading = useRef<HTMLHeadingElement>(null);
  /** The outcome of a deletion, shown above the list and focused, because the button that was pressed is gone. */
  const [deleted, setDeleted] = useState(""), [deleteError, setDeleteError] = useState("");
  const question = useRef<HTMLParagraphElement>(null), outcome = useRef<HTMLParagraphElement>(null), asker = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!deleteRequest) return;
    question.current?.scrollIntoView({ block: "center" });
    question.current?.focus({ preventScroll: true });
  }, [deleteRequest]);
  useEffect(() => { if (deleted) outcome.current?.focus(); }, [deleted]);
  useEffect(() => {
    let cancel: (() => void) | undefined;
    const refresh = () => {
      cancel?.();
      cancel = loadLibraryEqs(rows => {
        const next = rows.filter(eq => !companionOnly || eq.companionOrigin);
        setEqs(next);
        setLoading(false);
        setSelectedIds(ids => ids.filter(id => next.some(eq => eq.id === id)));
      });
    };
    refresh();
    window.addEventListener("library-eqs-changed", refresh); window.addEventListener("storage", refresh); window.addEventListener("yinyang-data-changed", refresh);
    return () => { cancel?.(); window.removeEventListener("library-eqs-changed", refresh); window.removeEventListener("storage", refresh); window.removeEventListener("yinyang-data-changed", refresh); };
  }, [companionOnly]);
  const model = measurements.find(row => row.id === modelId);
  const automaticMatches = measurements.filter(row => row.leftPoints?.length && row.rightPoints?.length && !row.hideAutomaticChannelMatch);
  const selectedMatches = automaticMatches.filter(row => selectedMatchIds.includes(row.id));
  const modelHasAutomaticMatch = Boolean(model?.leftPoints?.length && model?.rightPoints?.length);
  const matches = useMemo(() => new Map(measurements.map(row => [row.id, measurementChannelMatch(row)])), [measurements]);
  const pendingIds = deleteRequest?.filter(id => eqs.some(eq => eq.id === id)) ?? [];
  const compareHref = selectedIds.length === 2 && !deleteRequest
    ? blindEqHref(...selectedIds)
    : null;
  function act(action: () => void, success: string) { try { action(); setMessage(success); return true; } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save this change."); return false; } }
  function askToDelete(ids: string[], button: HTMLElement) { asker.current = button; setDeleted(""); setDeleteError(""); setDeleteRequest(ids); }
  function keepEqs() { setDeleteRequest(null); asker.current?.focus(); }
  function deleteEqs() {
    try { removeLibraryEqs(pendingIds); }
    catch (error) { setDeleteError(error instanceof Error ? error.message : "Could not save this change."); return; }
    setSelectedIds([]); setDeleteRequest(null);
    setDeleted(`${pendingIds.length} ${pendingIds.length === 1 ? "EQ deleted" : "EQs deleted"} from ${PERSONAL_AREA_TITLE}, Tuning and Music Library.`);
  }
  function removeAutomaticMatches(ids: string[]) {
    const count = ids.length;
    if (act(() => onSetAutomaticMatchVisibility(ids, false), `Removed ${count} automatic channel ${count === 1 ? "match" : "matches"} from the list. Choose a measurement below to add its match back.`)) {
      setSelectedMatchIds(current => current.filter(id => !ids.includes(id)));
      matchesHeading.current?.focus({ preventScroll: true });
    }
  }
  function savedEqLabel(eq: LibraryEq) {
    const made = eq.source !== "Uploaded TXT";
    return { headphones: eq.headphone || eq.name, target: eq.target, part: "main" as const, made, format: "Parametric-EQ",
      fit: { ...eq.fitter, filters: eq.filters, sampleRate: eq.sampleRate }, notes: ["Name: " + eq.name, ...(made ? [] : ["These settings came from an uploaded file."]), ...(eq.channelMatch ? ["Channel Match is a separate download."] : [])] };
  }
  function downloadSavedEq(eq: LibraryEq) {
    const label = savedEqLabel(eq);
    const lines = eq.filters.map((f, i) => `Filter ${i + 1}: ON ${f.type || "PK"} Fc ${f.hz} Hz Gain ${f.gain} dB Q ${f.q}`);
    downloadLocalFile(exportName(label, "txt"), noteEqText(`${sampleRateNote(fitSampleRate(eq))}Preamp: ${eq.preamp} dB\n${lines.join("\n")}\n`, label), "text/plain");
  }
  function matchDownloads(match: ChannelMatch, name: string, rate?: number) {
    return <div className="saved-eq-actions" role="group" aria-label={`Download ${match.channelMatchMode === "custom" ? "uploaded" : "automatic"} channel match for ${name}`}>
      <button type="button" onClick={() => act(() => downloadChannelMatch(match, name, "txt", undefined, undefined, rate), "Channel match TXT downloaded.")}>Channel match TXT (IIR)</button>
      <button type="button" onClick={() => act(() => downloadChannelMatch(match, name, "wav", undefined, undefined, rate), "Channel match WAV downloaded.")}>Channel match WAV (FIR)</button>
    </div>;
  }
  async function upload(file: File | undefined) {
    if (!file || !model) return;
    try {
      if (file.size > 200_000) throw new Error("Choose a preset under 200 KB.");
      const channelMatchPreset = parseChannelMatchPreset(await fileText(file));
      onUpdate({ ...model, channelMatchPreset, channelMatchMode: "custom", channelMatchFileName: file.name });
      setMessage(`Correction saved for ${model.name}. Open Channel correction on an EQ to use it.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not read this preset."); }
  }
  const [search, setSearch] = useState("");
  const loudnesses = useMemo(() => new Map(eqs.map(eq => [eq, savedEqLoudness(eq)])), [eqs]);
  const visible = eqs.filter(eq=>[eq.name,eq.headphone,eq.source].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  return <section className="saved-eq-collection" aria-labelledby="saved-eq-title">
    <h2 id="saved-eq-title" className="sr-only">Saved EQs &amp; Channel Matches</h2>
    <nav className="collection-tools">{!!eqs.length && <a href="#saved-eq-list">Presets</a>}<a href="#channel-matches">Channel matches</a></nav>
    <details className="collection-import" id="import-eq" open={(!loading && !eqs.length) || undefined}><summary>Upload a preset</summary><LibraryEqUpload/></details>
    {!!eqs.length && <input type="search" className="collection-search" aria-label="Search EQs" placeholder="Find a preset or headphone" value={search} onChange={e=>{setSearch(e.target.value);setSelectedIds([]);setDeleteRequest(null);}}/>}

    <CompanionPresetHistory part="main"/>
    {deleted && <p ref={outcome} tabIndex={-1} role="status">{deleted}</p>}
    {loading ? <p role="status">Loading saved EQs…</p> : eqs.length ? <>
      {eqs.length >= 2 && <div className="saved-eq-compare">
        <p>{selectedIds.length === 2 ? "Two presets ready to listen blind." : "Select exactly two presets to compare them blind."}</p>
        {compareHref
          ? <Link className="saved-eq-try" href={compareHref} prefetch={false}>Compare blind</Link>
          : <button type="button" disabled>Compare blind</button>}
      </div>}
      <div className="saved-eq-selection" role="group" aria-label="Select saved EQs">
        <strong>{selectedIds.length} of {visible.length} selected</strong>
        <button type="button" aria-disabled={selectedIds.length === visible.length || undefined} onClick={() => { setSelectedIds(visible.map(eq => eq.id)); setDeleteRequest(null); }}>Select all</button>
        <button type="button" aria-disabled={!selectedIds.length || undefined} onClick={() => { setSelectedIds([]); setDeleteRequest(null); }}>Clear selection</button>
        <button type="button" disabled={!selectedIds.length} onClick={event => askToDelete([...selectedIds], event.currentTarget)}>Delete selected ({selectedIds.length})</button>
      </div>
      {deleteRequest && pendingIds.length > 0 && <div className="saved-eq-confirm" role="group" aria-label="Confirm EQ deletion"><p ref={question} tabIndex={-1}>Delete {pendingIds.length === 1 ? eqs.find(eq=>eq.id===pendingIds[0])?.name : pendingIds.length + " selected EQs"}? They will also disappear from Tuning and Music Library. This cannot be undone.</p><button type="button" onClick={deleteEqs}>Delete {pendingIds.length} {pendingIds.length === 1 ? "EQ" : "EQs"}</button><button type="button" onClick={keepEqs}>Cancel</button>{deleteError && <p role="alert">{deleteError}</p>}</div>}
      {!visible.length && <p role="status">No matching EQs.</p>}
      {visible[0] && <p className="saved-eq-note">{LOUDNESS_NOTE} A saved Left/Right correction is counted too, with the level it takes to make room for it.</p>}
      {visible[0] && <ExportNameEditor names={settings => [exportName(savedEqLabel(visible[0]), "txt", settings)]}/>}
      <ul id="saved-eq-list" className="saved-eq-list">{visible.map(eq => {
        const chosenId = eqModels[eq.id] ?? eq.measurementId ?? "";
        const chosen = measurements.find(row => row.id === chosenId);
        const match = matches.get(chosenId), loudness = loudnesses.get(eq);
        return <li key={eq.id} className={selectedIds.includes(eq.id) ? "is-selected" : undefined}>
          <div className="saved-eq-row-heading"><label className="saved-eq-check"><input type="checkbox" aria-label={`Select ${eq.name}`} checked={selectedIds.includes(eq.id)} onChange={event => { const checked = event.target.checked; setSelectedIds(ids => checked ? [...ids, eq.id] : ids.filter(id => id !== eq.id)); setDeleteRequest(null); }}/><span className="sr-only">Select EQ</span></label><div><h3>{eq.name}</h3><div className="saved-eq-dates"><SavedDate value={eq.createdAt} label="Saved"/>{eq.updatedAt && eq.updatedAt !== eq.createdAt && <SavedDate value={eq.updatedAt} label="Updated"/>}</div></div></div>
          <p>{eq.headphone && `${eq.headphone} · `}{eq.source} · {eq.filters.length} filters · {signedDb(eq.preamp)} preamp{loudness && ` · loudness change ${loudnessText(loudness.ears ?? [loudness.main, loudness.main])}`}{fitSampleRate(eq) !== DEFAULT_EQ_SAMPLE_RATE && ` · fitted for ${sampleRateLabel(fitSampleRate(eq))}`}</p><small>{eq.channelMatch ? "Left/Right correction saved. Channel match is on by default while listening." : ""}</small>
          <div className="saved-eq-actions">
            <Link className="saved-eq-try" aria-label={`Try ${eq.name} in Tuning`} href={`/preference-tuning#saved-eq=${encodeURIComponent(eq.id)}`} prefetch={false}>Try in Tuning</Link>
            <button type="button" onClick={() => act(() => downloadSavedEq(eq), "EQ settings downloaded.")}>Download EQ TXT</button>
            <OpenInPhoneEq eq={{ name: eq.name, filters: eq.filters, preamp: eq.preamp, match: eq.channelMatch, sampleRate: eq.sampleRate }}/>
            <button type="button" aria-label={`Delete EQ ${eq.name}`} onClick={event => askToDelete([eq.id], event.currentTarget)}>Delete EQ</button>
          </div>
          {eq.channelMatch && matchDownloads(eq.channelMatch, eq.headphone || eq.name, fitSampleRate(eq))}
          <details className="saved-eq-correction"><summary>Channel correction</summary><p>This balances differences between your headphones’ Left and Right earpieces. Choose the same headphones this EQ was made for, then copy their correction into this EQ. Your EQ filters stay the same.</p>
            <label>Headphones for this EQ<select value={chosen?.id ?? ""} onChange={event => setEqModels(ids => ({ ...ids, [eq.id]: event.target.value }))}><option value="">Choose headphones</option>{measurements.map(row => <option key={row.id} value={row.id}>{row.name} · {row.device}</option>)}</select></label>
            <p>{match ? `A Left/Right correction is available for ${chosen?.name}.` : chosen ? "Add Left and Right responses or a two-channel preset in Headphones to enable correction." : "Choose a saved headphone measurement first."} Channel match starts on when a correction is available; you can turn it off while listening.</p>
            <div className="saved-eq-actions"><button type="button" disabled={!chosen || !match} onClick={() => act(() => saveLibraryEq({ ...eq, measurementId: chosen!.id, headphone: chosen!.device || chosen!.name, channelMatch: match }), `Left/Right correction for ${chosen!.name} saved with this EQ.`)}>Use this headphone’s correction</button>{eq.channelMatch && <button type="button" onClick={() => act(() => saveLibraryEq({ ...eq, channelMatch: undefined }), "Left/Right correction removed from this EQ in all three areas.")}>Remove channel correction</button>}</div>
          </details>
        </li>;
      })}</ul>
    </> : <p>No saved EQs yet. Upload an EQ TXT above, or finalize an EQ in Tuning and choose <b>Save EQ to {PERSONAL_AREA_TITLE}</b>.</p>}
    <section id="channel-matches" className="saved-channel-models" aria-labelledby="saved-channel-models-title"><h3 id="saved-channel-models-title" ref={matchesHeading} tabIndex={-1}>Channel Matches by Headphone Model</h3>
      <CompanionPresetHistory part="match"/>
      {automaticMatches.length > 0 && <>
        <div className="saved-eq-selection" role="group" aria-label="Select automatic channel matches">
          <strong>{selectedMatches.length} of {automaticMatches.length} selected</strong>
          <button type="button" aria-disabled={selectedMatches.length === automaticMatches.length || undefined} onClick={() => setSelectedMatchIds(automaticMatches.map(row => row.id))}>Select all</button>
          <button type="button" aria-disabled={!selectedMatches.length || undefined} onClick={() => setSelectedMatchIds([])}>Clear selection</button>
          <button type="button" disabled={!selectedMatches.length} onClick={() => removeAutomaticMatches(selectedMatches.map(row => row.id))}>Remove selected ({selectedMatches.length})</button>
        </div>
        <p className="automatch-note">Removing a match from this list keeps the saved Left and Right measurements.</p>
        <div className="automatch-files" role="group" aria-label="Saved automatic channel matches">{automaticMatches.map(row => {
          const name = row.device || row.name;
          const selected = selectedMatchIds.includes(row.id);
          return <article key={row.id} className={selected ? "is-selected" : undefined}>
            <div className="saved-eq-row-heading">
              <label className="saved-eq-check"><input type="checkbox" aria-label={`Select automatic channel match for ${name}`} checked={selected} onChange={event => {
                const checked = event.target.checked;
                setSelectedMatchIds(ids => checked ? [...ids, row.id] : ids.filter(id => id !== row.id));
              }}/></label>
              <div><strong>{name}</strong><p>{row.name === name ? "Automatic channel match" : row.name}</p></div>
            </div>
            <div className="automatch-actions">
              {matchDownloads({ ...row, channelMatchMode: "auto" }, name)}
              <button type="button" aria-label={`Remove automatic channel match for ${name}`} onClick={() => removeAutomaticMatches([row.id])}>Remove</button>
            </div>
          </article>;
        })}</div>
      </>}
      <label>Choose a saved headphone measurement<select value={modelId} onChange={event => setModelId(event.target.value)}><option value="">Choose headphones</option>{measurements.map(row => <option key={row.id} value={row.id}>{row.name} · {row.device}</option>)}</select></label>
      <p>Download this headphone’s Left/Right correction or add your own preset. To use it with a saved EQ, open Channel correction on that EQ above.</p>
      {model && <><p>{modelHasAutomaticMatch ? model.hideAutomaticChannelMatch ? "This automatic match was removed from the list." : "Automatic matching is available from this model’s Left and Right responses." : "Add Left and Right responses in Headphones to enable automatic matching."}</p>
        {modelHasAutomaticMatch && (model.hideAutomaticChannelMatch
          ? <button type="button" onClick={() => act(() => onSetAutomaticMatchVisibility([model.id], true), "Automatic channel match added back to the list.")}>Add match back to list</button>
          : <><strong>Automatic channel match</strong>{matchDownloads({ ...model, channelMatchMode: "auto" }, model.name)}</>)}
        {model.channelMatchPreset && <><strong>Uploaded channel match</strong>{matchDownloads({ ...model, channelMatchMode: "custom" }, model.name)}</>}
        <label>Attach or replace this model’s channel-match preset<input type="file" accept=".txt,text/plain" onChange={event => { void upload(event.target.files?.[0]); event.target.value = ""; }}/></label><a href="/shootout?tab=measurements#saved-measurements">Edit headphone responses and match mode</a></>}
      <details><summary>Using channel-match downloads</summary>
        <p><strong>TXT (IIR)</strong> contains editable left/right parametric EQ settings. AutoMatch TXT approximates the automatic correction. Uploaded TXT preserves the preset settings.</p>
        <p><strong>WAV (FIR)</strong> is a stereo impulse. Its file name gives its rate: 48 kHz, unless the EQ was fitted for another one. Load it into a stereo convolver at that rate or use a convolver that resamples impulses. At 48 kHz it adds about 85 ms of delay. Use one channel match at a time.</p>
      </details>
    </section>
    <CompanionPresetHistory part="history"/>
    {message && <p role="status">{message}</p>}
  </section>;
}
