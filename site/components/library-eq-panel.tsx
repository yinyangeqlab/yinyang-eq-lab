"use client";

import { PERSONAL_AREA_TITLE } from "@/lib/personal-area";
import AutoEqCurveStatus from "@/components/autoeq-curve-status";
import { TargetCurveDownloads } from "@/components/target-curve-downloads";
import { useAutoEqSourceCurves } from "@/lib/use-autoeq-source-curves";
import { autoEqPickerTargets, isSourceAutoEqTarget } from "@/lib/autoeq-target-sources";
import { useAutoEqLocalTargets } from "@/lib/use-autoeq-local-targets";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Point } from "@/lib/curves";
import type { HeadphoneMeasurement } from "@/lib/measurement";
import HeadphonePicker, { type CatalogMeasurement } from "@/components/headphone-picker";
import SoundSetup, { type SoundMode } from "@/components/sound-setup";
import { importCatalogEntry } from "@/lib/public-measurements";
import { fitAutoEqAsync } from "@/lib/autoeq-client";
import { useFitterSettings } from "@/lib/use-fitter-settings";
import FitterControls from "@/components/fitter-controls";
import { loudnessText, savedEqLoudness, signedDb } from "@/lib/eq-loudness";
import { fitterLabel } from "@/lib/fitter-settings";
import { blindEqHref } from "@/lib/blind-eq";
import { currentSetup, forgetHeadphone, sameHeadphone, shareSetup } from "@/lib/shared-setup";
import { measurementChannelMatch, removeLibraryEq, loadLibraryEqs, readLibraryEqs, saveLibraryEq, type LibraryEq } from "@/lib/music-library-eq";
import EarSetup from "./ear-setup";

type Target = { id: string; name: string; creator: string; points: Point[] };
const flat: Target = { id: "flat", name: "Flat reference", creator: "Reference", points: [[20, 0], [20000, 0]] };

/** The headphones saved in this browser. */
function readSaved(): HeadphoneMeasurement[] {
  try { const rows: unknown = JSON.parse(localStorage.getItem("target-lab-measurements") || "[]"); return Array.isArray(rows) ? rows : []; } catch { return []; }
}

/** The target curves kept in this browser. */
function readPrivateTargets(): Target[] {
  try { const rows: unknown = JSON.parse(localStorage.getItem("target-lab-private-targets") || "[]"); return Array.isArray(rows) ? rows.filter(drawable) : []; } catch { return []; }
}
const drawable = (row: Target) => Array.isArray(row?.points) && row.points.length >= 2;

export default function LibraryEqPanel({ onChange }: { onChange: (eq: LibraryEq | null) => void }) {
  const [enabled, setEnabled] = useState(true);
  const [matchEnabled, setMatchEnabled] = useState(true);
  const [presets, setPresets] = useState<LibraryEq[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [soundMode, setSoundMode] = useState<SoundMode>("target");
  const [generated, setGenerated] = useState<{ key: string; eq: LibraryEq } | null>(null);
  const [headphoneType, setHeadphoneType] = useState<"ie" | "oe" | null>(null);
  const {fitter,setFitter,defaultFitter,saveDefault,notice:fitterNotice}=useFitterSettings();
  const [measurements, setMeasurements] = useState<HeadphoneMeasurement[]>([]);
  const [measurementId, setMeasurementId] = useState("");
  const [targets, setTargets] = useState<Target[]>([flat]);
  const [targetId, setTargetId] = useState("");
  /** Chosen in another tool and not in this page's own lists. */
  const [ownTarget, setOwnTarget] = useState<Target | null>(null), carried = useRef<HeadphoneMeasurement | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const fitRequest = useRef<AbortController | null>(null);
  const savedSelection = presets.find(row => row.id === selectedId);
  const headphone = measurements.find(row => row.id === (soundMode === "saved" ? savedSelection?.measurementId : measurementId));
  const autoEqTargets = useAutoEqLocalTargets();
  const listed: Target[] = [...targets, ...autoEqPickerTargets, ...autoEqTargets], availableTargets = ownTarget && !listed.some(row => row.id === ownTarget.id) ? [...listed, ownTarget] : listed;
  const selectedTarget = availableTargets.find(row => row.id === targetId);
  const sourceCurves = useAutoEqSourceCurves(soundMode === "target" ? [targetId] : []);
  const target = selectedTarget && sourceCurves.resolve(selectedTarget);
  const fitKey = useMemo(() => JSON.stringify([measurementId, targetId, headphone?.points, headphone?.type, target?.points, fitter]), [measurementId, targetId, headphone?.points, headphone?.type, target?.points, fitter]);
  useEffect(() => () => { fitRequest.current?.abort(); }, [fitKey, soundMode]);

  useEffect(() => {
    let cancel: (() => void) | undefined;
    const refresh = () => {
      cancel?.();
      cancel = loadLibraryEqs(next => {
        setPresets(next);
        setSelectedId(id => next.some(eq => eq.id === id) ? id : "");
      });
      setMeasurements([...readSaved(), ...(carried.current ? [carried.current] : [])]);
    };
    refresh();
    window.addEventListener("library-eqs-changed", refresh);
    window.addEventListener("storage", refresh);
    window.addEventListener("yinyang-data-changed", refresh);
    // Open with the headphones and target chosen last in an EQ tool. They aren't saved in this browser until an EQ is made here.
    let live = true;
    const open = () => {
      const setup = live ? currentSetup() : null;
      if (setup?.headphone) {
        const { headphone } = setup, row = readSaved().find(item => sameHeadphone(item, headphone));
        carried.current = row ? undefined : headphone;
        refresh(); setMeasurementId((row ?? headphone).id); setHeadphoneType(headphone.type);
      }
      if (setup?.target) { const { target } = setup; if (target.points.length > 1) setOwnTarget(target); setTargetId(target.id); }
    };
    queueMicrotask(open);
    const own = readPrivateTargets();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- The listener's own targets are in browser storage, which the server cannot read.
    setTargets([flat, ...own]);
    void fetch("/api/targets?view=list").then(async response => {
      if (!response.ok) throw new Error();
      const rows = await response.json() as Target[];
      setTargets([flat, ...rows.filter(drawable), ...own]);
    }).catch(() => setMessage("Shared targets are unavailable; your saved EQs, your private targets and the flat reference still work."));
    return () => { live = false; cancel?.(); window.removeEventListener("library-eqs-changed", refresh); window.removeEventListener("storage", refresh); window.removeEventListener("yinyang-data-changed", refresh); };
  }, []);
  const activeEq = useMemo(() => soundMode === "target" ? generated?.key === fitKey ? presets.find(item => item.id === generated.eq.id) : undefined : presets.find(item => item.id === selectedId), [soundMode, generated, fitKey, presets, selectedId]);
  useEffect(() => { onChange(activeEq ? { ...activeEq, filters: enabled ? activeEq.filters : [], channelMatch: matchEnabled ? activeEq.channelMatch : undefined } : null); }, [enabled, matchEnabled, activeEq, onChange]);

  function chooseHeadphone(id: string) {
    setMeasurementId(id);
    const row = measurements.find(item => item.id === id);
    if (row) { setHeadphoneType(row.type); shareSetup("library", { headphone: row }); }
  }
  async function importHeadphone(entry: CatalogMeasurement) {
    setBusy(true); setMessage("Importing headphone measurement…");
    try {
      const row = await importCatalogEntry(entry);
      const next = [...readSaved(), row];
      localStorage.setItem("target-lab-measurements", JSON.stringify(next));
      shareSetup("library", { headphone: row });
      setMeasurements(next); setMeasurementId(row.id); setHeadphoneType(row.type); setMessage(`${row.name} is ready.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not import this measurement."); }
    finally { setBusy(false); }
  }
  async function generate() {
    if (!sourceCurves.ready || !headphone?.points?.length || !target?.points?.length) { setMessage("Choose a headphone measurement and target first."); return; }
    if (readLibraryEqs().length >= 30) { setMessage("You have 30 saved EQs. Remove one in My Collection before saving another."); return; }
    fitRequest.current?.abort(); const request = new AbortController(); fitRequest.current = request;
    setBusy(true); setMessage("Preparing headphone EQ…");
    try {
      const [result] = await fitAutoEqAsync({raw:headphone.points,targets:[target.points],kind:"export",...fitter,headphoneType:headphone.type,sampleRate:48000},request.signal);
      if (request.signal.aborted || fitRequest.current !== request) return;
      const eq: LibraryEq = { id: crypto.randomUUID(), name: `${headphone.device || headphone.name} · ${target.name}`, engine: result.engine, engineVersion: result.engineVersion, fitter, source: `${fitterLabel(fitter)}${result.fallbackReason ? " · fallback" : ""}`, filters: result.filters, preamp: result.preamp, measurementId: headphone.id, headphone: headphone.device || headphone.name, channelMatch: measurementChannelMatch(headphone), target: isSourceAutoEqTarget(target.id) ? undefined : { id: target.id, name: target.name, points: target.points } };
      // The EQ names its headphones, so ones chosen in another tool are saved with it.
      if (carried.current === headphone) { localStorage.setItem("target-lab-measurements", JSON.stringify([...readSaved(), headphone])); carried.current = undefined; }
      saveLibraryEq(eq); setSelectedId(eq.id); setGenerated({ key: fitKey, eq }); setEnabled(true);
      const saved = readLibraryEqs()[0] ?? eq, loudness = savedEqLoudness(saved);
      setMessage(`${result.fallbackReason ? "Original fitter used. " : ""}EQ ready · ${result.rms.toFixed(2)} dB average deviation from target · ${signedDb(saved.preamp)} starting volume adjustment${loudness ? ` · loudness change ${loudnessText(loudness.ears ?? [loudness.main, loudness.main])}` : ""}.`);
    } catch (error) { if (request.signal.aborted) return; setMessage(error instanceof Error ? error.message : "EQ fitting failed."); }
    finally { if (fitRequest.current === request) { setBusy(false); if (request.signal.aborted) setMessage("Headphone or target changed. Create EQ again for the current selection."); } }
  }
  const selected = activeEq;
  return <SoundSetup mode={soundMode} onMode={mode => { setSoundMode(mode); setEnabled(true); }} presets={presets} presetId={selectedId} onPreset={id => {
    setSelectedId(id); setEnabled(true);
    const eq = presets.find(row => row.id === id);
    if (eq?.measurementId && measurements.some(row => row.id === eq.measurementId)) chooseHeadphone(eq.measurementId);
  }}
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Full navigation runs access checks and unsaved-listening guards.
    headphones={<div className="shootout-content"><HeadphonePicker rows={measurements} selectedId={measurementId} headphoneType={headphoneType} onType={type => { setHeadphoneType(type); setMeasurementId(""); }} onSelect={chooseHeadphone} onClear={() => setMeasurementId("")} onImport={importHeadphone} onUpload={() => { window.location.href = "/shootout?tab=measurements"; }} onEdit={() => { window.location.href = "/shootout?tab=measurements"; }} onDelete={id => { try { localStorage.setItem("target-lab-measurements", JSON.stringify(readSaved().filter(row => row.id !== id))); forgetHeadphone(id); setMeasurements(rows => rows.filter(row => row.id !== id)); if (measurementId === id) setMeasurementId(""); } catch { setMessage("Could not remove this measurement."); } }}/></div>}
    target={<><label htmlFor="library-target">Target curve<select id="library-target" value={targetId} onChange={event => { setTargetId(event.target.value); const row = availableTargets.find(item => item.id === event.target.value); if (row) shareSetup("library", { target: row }); }}><option value="">Choose a target</option>{availableTargets.map(row => <option key={row.id} value={row.id}>{row.name} · {row.creator}</option>)}</select></label>{selectedTarget && <TargetCurveDownloads key={selectedTarget.id} target={selectedTarget}/>}<AutoEqCurveStatus {...sourceCurves}/><FitterControls value={fitter} defaultValue={defaultFitter} onChange={setFitter} onDefault={saveDefault} notice={fitterNotice}/><button type="button" className="library-eq-generate" disabled={busy || !measurementId || !targetId || !sourceCurves.ready} onClick={() => void generate()}>{busy ? "Preparing EQ…" : "Create EQ"}</button><p>{selected ? "Target EQ ready for the selected headphones." : "Choose headphones and a target, then create their EQ."}</p></>}
    >
      {soundMode === "saved" && selected && !headphone && <p>{selected.measurementId ? "The linked measurement is unavailable here. The saved filters and channel correction still work." : "This EQ has no linked headphone measurement. It plays the saved filters directly."}</p>}
      <div className="sound-playback-options"><label><input type="checkbox" aria-label="Enable EQ" checked={enabled && !!selected} disabled={!selected} onChange={event => setEnabled(event.target.checked)}/>EQ {enabled && selected ? "on" : "off"}</label><label><input type="checkbox" aria-label="Enable channel match" checked={matchEnabled && !!selected?.channelMatch} disabled={!selected?.channelMatch} onChange={event => setMatchEnabled(event.target.checked)}/>Channel match {matchEnabled && selected?.channelMatch ? "on" : "off"}</label><span className="sound-state">{enabled && selected ? `EQ: ${selected.name}` : "EQ off · original sound"}{matchEnabled && selected?.channelMatch ? " · channel match on" : ""}</span></div>
      <EarSetup/>
      <p>{selected?.channelMatch ? "Channel match uses the Left/Right correction saved with this EQ." : "Channel matching needs paired headphone responses or a saved two-channel correction."} Turn off other EQ on your device before listening.</p>
      {selected && soundMode === "saved" && <p>Stored base EQ: {selected.fitter ? fitterLabel(selected.fitter) : "fitter unrecorded"} · {selected.filters.length} stored filters</p>}
      <p><a className="library-eq-compare" href={blindEqHref(...(soundMode === "saved" && selected ? [selected.id] : []))}>A/B EQs</a></p>
      {selected && soundMode === "saved" && <button type="button" className="library-eq-remove" onClick={() => { try { removeLibraryEq(selected.id); setSelectedId(""); setEnabled(false); setMessage(`EQ removed from ${PERSONAL_AREA_TITLE}, Tuning and Music Library.`); } catch { setMessage("Could not remove this EQ. Browser storage may be unavailable."); } }}>Remove selected EQ</button>}
      {message && <p role="status">{message}</p>}
  </SoundSetup>;
}
