"use client";

import { Headphones, Target, Upload, FileUp, Plus, Check } from "lucide-react";
import Link from "next/link";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import HeadphonePicker from "@/components/headphone-picker";
import AutoEqCurveStatus from "@/components/autoeq-curve-status";
import { importCatalogEntry } from "@/lib/public-measurements";
import { at } from "@/lib/channel-balance";
import { curveSideNote, parseCurve, type Point } from "@/lib/curves";
import { fileText } from "@/lib/file-text";
import type { HeadphoneMeasurement } from "@/lib/measurement";
import { navigateFresh } from "@/lib/browser-navigation";
import { readSavedMeasurements, removeSavedMeasurement } from "@/lib/saved-measurements";
import { pairedMeasurement, sideLevels, singleMeasurement } from "@/lib/file-measurement";
import { currentSetup, importedTargetId, sameHeadphone, setupChanges, setupNames, setupSeen, shareSetup, type SetupTool } from "@/lib/shared-setup";
import { isSourceAutoEqTarget } from "@/lib/autoeq-target-sources";
import { useAutoEqSourceCurves } from "@/lib/use-autoeq-source-curves";
import { GUIDED_TARGET_ID, loadTuningTargets, tuningTargetOptions, type TuningTargetOption } from "@/lib/tuning-target-options";
import TuningTargetPicker, { RecommendedStarts, type TargetRanking } from "./target-picker";
import "./tuning-baseline.css";
import "@/components/setup-offer.css";

type StartingTarget = { id: string; name: string; points: Point[]; localOnly?: boolean };
export type TargetStart = { mode: "target"; measurement: HeadphoneMeasurement | null; target: StartingTarget | null };
export type TuningBaseline = { mode: "stock" } | TargetStart;
/** restoreTargetId preselects a target by ID when the picker opens: the default, or a resumed run's own; it is found once the catalog loads. */
type Props = { value: TuningBaseline; onChange: (next: TuningBaseline) => void; disabled?: boolean; restoreTargetId?: string; tool?: SetupTool };

export default function TuningBaselinePicker({ value, onChange, disabled, restoreTargetId, tool }: Props) {
  return <fieldset className="tuning-baseline" disabled={disabled}>
    <legend>Starting Sound</legend>
    <div className="tuning-baseline-modes">
      <button type="button" aria-pressed={value.mode === "stock"} onClick={() => { if (value.mode !== "stock") onChange({ mode: "stock" }); }}><Headphones size={16} aria-hidden="true"/>No EQ</button>
      <button type="button" aria-pressed={value.mode === "target"} onClick={() => { if (value.mode !== "target") onChange({ mode: "target", measurement: null, target: null }); }}><Target size={16} aria-hidden="true"/>Match a target</button>
    </div>
    {value.mode === "target" && <TargetSetup value={value} onChange={onChange} disabled={disabled} restoreTargetId={restoreTargetId} tool={tool}/>}
  </fieldset>;
}

async function readCurveFile(file: File, normalize = true) {
  if (file.size > 4_000_000) throw Error("Choose a CSV or TXT file smaller than 4 MB.");
  const text = await fileText(file);
  return { points: parseCurve(text, normalize, true), note: curveSideNote(text) };
}

type Side = "left" | "right";
type PairFiles = Partial<Record<Side, File>>;
/** What to know about a file, such as a column that is not used, and about the levels of a pair. */
type FileNotes = Partial<Record<Side | "single" | "levels", string>>;
type MeasurementSource = "search" | "single" | "pair";

function browserStorage() {
  try { return window.localStorage; } catch { return undefined; }
}

/** A measurement saved in this browser, by its ID. Catalog imports are not saved, so they must be chosen again. */
export function findSavedMeasurement(id: string | undefined) {
  return id ? savedMeasurements().find(row => row.id === id) ?? null : null;
}

function savedMeasurements(): HeadphoneMeasurement[] {
  try {
    return readSavedMeasurements().filter(row => row.type === "ie" || row.type === "oe");
  } catch { return []; }
}

/** Headphones and a target, chosen by search, suggestion or file. A measurement of the listener's own is one file, or a left and a right one.
 * Guided uses it inside its starting sound and fits their average. Quick AutoEQ uses it on its own with pairedUpload: numbered steps, one way of
 * adding a measurement at a time, and both sides kept so the result can carry a channel match. With a tool named, it opens with the headphones
 * and target chosen last in any EQ tool or Graph Viewer, and tells the others what is chosen here. */
export function TargetSetup({ ranking, value, onChange, disabled, restoreTargetId, restoreTarget, pairedUpload = false, onPairPendingChange, tool }: { ranking?: TargetRanking; value: TargetStart; onChange: (next: TargetStart) => void; disabled?: boolean; restoreTargetId?: string; /** The target itself, when it is a file the lists here don’t have. */ restoreTarget?: TuningTargetOption; pairedUpload?: boolean; onPairPendingChange?: (pending: boolean) => void; tool?: SetupTool }) {
  const inputId = useId();
  const [rows, setRows] = useState<HeadphoneMeasurement[]>(savedMeasurements);
  const [type, setType] = useState<"ie" | "oe">(value.measurement?.type ?? "ie");
  const [typeChosen, setTypeChosen] = useState(false);
  const [targets, setTargets] = useState<TuningTargetOption[]>(() => tuningTargetOptions([], browserStorage()));
  const [fileTarget, setFileTarget] = useState<TuningTargetOption | null>(null);
  const [targetId, setTargetId] = useState(value.target?.id ?? restoreTargetId ?? "");
  const [catalogError, setCatalogError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [fileError, setFileError] = useState("");
  const [sides, setSides] = useState<PairFiles>({});
  const sideFiles = useRef<PairFiles>({});
  const [fileNotes, setFileNotes] = useState<FileNotes>({});
  const [targetNote, setTargetNote] = useState<{ id: string; note?: string }>();
  const [measurementSource, setMeasurementSource] = useState<MeasurementSource | null>(value.measurement ? "search" : null);
  const activeSource = useRef(measurementSource);
  /** The uploaded measurement the listener was asked about removing. Any other one needs its own answer. */
  const [askedId, setAskedId] = useState<string>();
  const changeMethodButton = useRef<HTMLButtonElement>(null);
  function setSource(source: MeasurementSource | null) {
    activeSource.current = source;
    setMeasurementSource(source);
  }
  function selectSource(source: MeasurementSource) {
    if (latest.current.disabled) return false;
    if (!pairedUpload) return true;
    if (activeSource.current && activeSource.current !== source) return false;
    setSource(source);
    return true;
  }
  const changeId = useId();
  /** The target the listener picked here, as opposed to the one the page starts with. */
  const pickedTarget = useRef("");
  const [carried, setCarried] = useState("");
  const measureInput = useRef<HTMLInputElement>(null);
  const measureRequest = useRef(0), targetRequest = useRef(0);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const approved = await loadTuningTargets();
        if (!controller.signal.aborted) setTargets(tuningTargetOptions(approved, browserStorage()));
      } catch { if (!controller.signal.aborted) setCatalogError(true); }
    })();
    return () => controller.abort();
  }, [retry]);
  const latest = useRef({ value, onChange, disabled });
  useEffect(() => { latest.current = { value, onChange, disabled }; }, [value, onChange, disabled]);
  const options = [...targets, ...[fileTarget, restoreTarget].filter((row, i, own): row is TuningTargetOption => !!row && !targets.some(item => item.id === row.id) && own.findIndex(item => item?.id === row.id) === i)];
  const selected = options.find(row => row.id === targetId);
  const source = useAutoEqSourceCurves([targetId]);
  useEffect(() => {
    if (!selected || !source.ready || disabled || value.target?.id === selected.id) return;
    const target = source.resolve(selected);
    if (tool && target.points.length > 1 && pickedTarget.current === target.id) { pickedTarget.current = ""; shareSetup(tool, { target }); }
    if (target.points.length > 1) onChange({ ...value, target: { ...target, localOnly: isSourceAutoEqTarget(target.id) || !!target.privateCopy || target.id.startsWith("tuning-file-") } });
  }, [value, onChange, selected, source, disabled, tool]);
  const takeCarried = useEffectEvent(() => {
    if (!tool || disabled) return;
    const last = currentSetup(), next = setupChanges(last, value.measurement, targetId);
    // Advanced Tuning lists a target file under its own ID.
    if (last?.target && last.target.id !== targetId && importedTargetId(last.target.points) === targetId) setFileTarget({ ...last.target, id: targetId });
    setupSeen(tool);
    if (!next) return;
    const { headphone, target } = next, row = headphone && (rows.find(item => sameHeadphone(item, headphone)) ?? headphone);
    if (row) {
      setRows(current => current.includes(row) ? current : [row, ...current]);
      setType(row.type); setSource(row.origin !== "upload" ? "search" : row.leftPoints?.length && row.rightPoints?.length ? "pair" : "single");
    }
    if (target) { if (target.points.length > 1) setFileTarget(target); setTargetId(target.id); }
    onChange({ ...value, ...(row ? { measurement: row } : {}), ...(target ? { target: null } : {}) });
    setCarried(`${setupNames(next)}, chosen in ${next.from}`);
  });
  useEffect(() => { queueMicrotask(() => { if (mounted.current) takeCarried(); }); }, []);

  function chooseTarget(id: string) {
    if (disabled) return;
    targetRequest.current++; pickedTarget.current = id;
    setFileError(""); setTargetId(id); setCarried("");
    if (value.target?.id !== id) onChange({ ...value, target: null });
  }
  function setPairFiles(files: PairFiles) {
    sideFiles.current = files;
    setSides(files);
    onPairPendingChange?.(!!(files.left || files.right));
  }
  function cancelPair() {
    measureRequest.current++;
    setPairFiles({});
    setFileNotes({});
    setFileError("");
  }
  function chooseMeasurement(row: HeadphoneMeasurement | null) {
    if (row && !selectSource("search")) return;
    cancelPair();
    if (row) setType(row.type);
    else setSource(null);
    setCarried(""); if (tool) shareSetup(tool, { headphone: row });
    onChange({ ...value, measurement: row });
  }
  /** The listener's own file is whatever type they say. A measurement from the catalog, or one saved with its type, is taken off. */
  function retype(next: "ie" | "oe") {
    const own = value.measurement;
    if (own?.origin !== "upload" || findSavedMeasurement(own.id)) return false;
    const row = { ...own, type: next };
    setRows(current => current.map(item => item.id === row.id ? row : item)); onChange({ ...value, measurement: row });
    if (tool) shareSetup(tool, { headphone: row });
    return true;
  }
  /** Removes a headphone from this list and, when it was saved in this browser, from the saved copy too.
   * The picker has already asked the listener to confirm. */
  function removeMeasurement(id: string) {
    if (!removeSavedMeasurement(id)) { setFileError("Could not remove this headphone from the browser. Check that site storage is allowed."); return; }
    setRows(current => current.filter(row => row.id !== id));
    if (value.measurement?.id === id) chooseMeasurement(null);
  }
  async function loadMeasurement(load: (notes: FileNotes) => Promise<HeadphoneMeasurement>, catalog = false) {
    const request = ++measureRequest.current, notes: FileNotes = {};
    setFileError("");
    try {
      const row = await load(notes);
      if (!mounted.current || request !== measureRequest.current) return;
      setPairFiles({});
      if (latest.current.disabled) return;
      setFileNotes(notes);
      setRows(current => [row, ...current.filter(item => item.id !== row.id)]);
      setType(row.type);
      latest.current.onChange({ ...latest.current.value, measurement: row });
      setCarried(""); if (tool) shareSetup(tool, { headphone: row });
    } catch (reason) {
      if (!mounted.current || request !== measureRequest.current) return;
      setPairFiles({});
      if (!latest.current.value.measurement) setSource(null);
      if (catalog) throw reason;
      setFileError(reason instanceof Error ? reason.message : "Could not load the measurement.");
    }
  }
  function importMeasurementFile(file: File) {
    if (!selectSource("single") || (pairedUpload && latest.current.value.measurement)) return;
    void loadMeasurement(async notes => {
      const { points, note } = await readCurveFile(file);
      notes.single = note;
      return singleMeasurement(file.name, points, type);
    });
  }
  function loadPair(left: File, right: File) {
    setPairFiles({ left, right });
    return loadMeasurement(async notes => {
      const [l, r] = await Promise.all([readCurveFile(left, false), readCurveFile(right, false)]);
      notes.left = l.note; notes.right = r.note; notes.levels = sideLevels(at(l.points, 1000), at(r.points, 1000)).note;
      return pairedMeasurement({ name: left.name, points: l.points }, { name: right.name, points: r.points }, type);
    });
  }
  async function addSide(side: Side, file: File) {
    if (!selectSource("pair") || (pairedUpload && latest.current.value.measurement)) return;
    const next = { ...sideFiles.current, [side]: file };
    if (next.left && next.right) {
      await loadPair(next.left, next.right);
      return;
    }
    const request = ++measureRequest.current;
    setPairFiles(next);
    setFileError("");
    try {
      const { note } = await readCurveFile(file, false);
      if (mounted.current && request === measureRequest.current) setFileNotes({ [side]: note });
      // One side is not a measurement yet, so an earlier one no longer counts and nothing can start from it.
      if (!pairedUpload && mounted.current && request === measureRequest.current && latest.current.value.measurement) latest.current.onChange({ ...latest.current.value, measurement: null });
    } catch (reason) {
      if (!mounted.current || request !== measureRequest.current) return;
      setPairFiles({});
      setSource(null);
      setFileError(reason instanceof Error ? reason.message : "Could not read the measurement.");
    }
  }

  async function importTarget(file: File) {
    // While the file is read nothing can start with the earlier target. It comes back when the file is no use.
    const request = ++targetRequest.current, before = targetId;
    setFileError(""); setTargetId(""); onChange({ ...value, target: null });
    try {
      const { points, note } = await readCurveFile(file);
      if (!mounted.current || request !== targetRequest.current) return;
      if (latest.current.disabled) { setTargetId(before); return; }
      const target = { id: "tuning-file-" + crypto.randomUUID(), name: file.name.replace(/\.(csv|txt)$/i, ""), creator: "Your file", points, privateCopy: true };
      pickedTarget.current = target.id; setCarried("");
      setFileTarget(target); setTargetId(target.id); setTargetNote({ id: target.id, note });
    } catch (reason) {
      if (!mounted.current || request !== targetRequest.current) return;
      setTargetId(before);
      setFileError(reason instanceof Error ? reason.message : "Could not read the target.");
    }
  }

  /** The listener's file for this side is chosen, or already part of the measurement in use. */
  const ownPair = !sides.left && !sides.right && value.measurement?.origin === "upload" && !!value.measurement.leftPoints?.length && !!value.measurement.rightPoints?.length;
  const hasSide = (side: Side) => ownPair || !!sides[side];
  /** The file behind each button, for its mark and the list below the buttons. */
  const upload = !sides.left && !sides.right && value.measurement?.origin === "upload" ? value.measurement : null;
  const attached: Partial<Record<Side | "single", string>> = ownPair ? { left: upload?.leftFileName || "Saved left measurement", right: upload?.rightFileName || "Saved right measurement" }
    : upload ? { single: /\.(txt|csv)$/i.test(upload.source) ? upload.source : upload.name } : { left: sides.left?.name, right: sides.right?.name };
  const attachedRows = ([["single", "Single"], ["left", "L"], ["right", "R"]] as const).filter(([key]) => attached[key]);
  function keepFiles() {
    setAskedId(undefined);
    requestAnimationFrame(() => changeMethodButton.current?.focus());
  }
  const sourceLocked = (source: MeasurementSource) => pairedUpload && !!measurementSource && measurementSource !== source;
  const needsMeasurement = !value.measurement || !!(sides.left || sides.right);
  function step(number: number, title: string, active: boolean) {
    return <h2 className="qa-step" aria-current={active ? "step" : undefined}>
      <span>{number}</span>{title}
    </h2>;
  }
  return <div className="tuning-baseline-fields" inert={disabled}>
    {carried && <p className="tuning-carried" role="status">Using {carried}.</p>}
    {pairedUpload ? step(1, "Headphone type", !value.measurement && !sides.left && !sides.right && !typeChosen) : <h3>Headphone Measurement</h3>}
    <div className="shootout-content" inert={sourceLocked("search")}>
      <HeadphonePicker tuningSearch
        stepHeading={pairedUpload && step(2, "Add a measurement", needsMeasurement && (typeChosen || !!sides.left || !!sides.right))} rows={rows} selectedId={value.measurement?.id ?? ""} headphoneType={type}
        onType={next => { setTypeChosen(true); if (next !== type) { setType(next); if (!retype(next)) chooseMeasurement(null); } }}
        onSelect={id => chooseMeasurement(rows.find(row => row.id === id) ?? null)} onClear={() => chooseMeasurement(null)}
        onImport={async entry => {
          if (!selectSource("search")) return;
          cancelPair();
          const before = value.measurement;
          if (pairedUpload) onChange({ ...value, measurement: null });
          try { await loadMeasurement(() => importCatalogEntry(entry), true); } catch (reason) {
            // The headphones could not be loaded and nothing else was chosen, so the earlier ones stay.
            if (before && !latest.current.value.measurement) {
              setSource("search");
              latest.current.onChange({ ...latest.current.value, measurement: before });
            }
            throw reason;
          }
        }}
        onEdit={() => navigateFresh("/shootout?tab=measurements")} canEdit={row => savedMeasurements().some(saved => saved.id === row.id)}
        onDelete={removeMeasurement}/>
    </div>
    <input ref={measureInput} hidden type="file" accept=".txt,.csv,text/plain,text/csv" aria-label="Import a headphone measurement"
      disabled={disabled || sourceLocked("single") || (pairedUpload && !!value.measurement)} onChange={event => {
        const file = event.target.files?.[0]; event.target.value = "";
        if (file) importMeasurementFile(file);
      }}/>
    {pairedUpload ? <p className="tuning-measurement-or">or</p> : <h4 id={inputId + "-files"}>Use my measurement</h4>}
    <div className="tuning-pair-upload" role="group" aria-label={pairedUpload ? "Add measurement files" : undefined} aria-labelledby={pairedUpload ? undefined : inputId + "-files"}>
      <button type="button" className="pt-btn" disabled={disabled || sourceLocked("single") || (pairedUpload && !!value.measurement)} onClick={() => measureInput.current?.click()}
        data-added={attached.single ? "" : undefined} title={attached.single ? `Attached: ${attached.single}` : "One measurement for both ears"}>
        {attached.single ? <Check size={17} aria-hidden="true"/> : <FileUp size={17} aria-hidden="true"/>}Single file</button>
      <span className="tuning-measurement-or">or</span>
      <div className="tuning-pair-sides" role="group" aria-label="Left and right measurement files" data-active={sides.left || sides.right || measurementSource === "pair" ? "" : undefined}>
        {(["left", "right"] as const).map(side => <label key={side} className="pt-btn" data-channel={side} data-added={hasSide(side) ? "" : undefined}
          title={attached[side] ? `Attached: ${attached[side]}` : side === "left" ? "Left measurement" : "Right measurement"}>
          {hasSide(side) ? <Check size={16} aria-hidden="true"/> : <Plus size={16} aria-hidden="true"/>}{side === "left" ? "L" : "R"}
          <input type="file" accept=".txt,.csv,text/plain,text/csv" aria-label={`${side === "left" ? "Left" : "Right"} measurement file`}
            disabled={disabled || sourceLocked("pair") || (pairedUpload && !!value.measurement)} onChange={event => {
              const file = event.target.files?.[0]; event.target.value = ""; if (file) void addSide(side, file);
            }}/>
        </label>)}
      </div>
      {attachedRows.length > 0 && <ul className="tuning-attached" aria-label="Attached files">{attachedRows.map(([key, label]) => <li key={key} data-channel={key === "single" ? undefined : key}>
        <Check size={16} aria-hidden="true"/><b>{label}</b><span title={attached[key]}>{attached[key]}</span>{fileNotes[key] && <small role="status">{fileNotes[key]}</small>}</li>)}</ul>}
      {ownPair && fileNotes.levels && <small role="status">{fileNotes.levels}</small>}
      {(sides.left || sides.right) && <>
        <small role="status">{sides.left && sides.right ? "Reading both measurement files…" : sides.left ? "Left file attached. Now add the Right file." : "Right file attached. Now add the Left file."}</small>
        <button type="button" className="pt-link-button" onClick={() => chooseMeasurement(null)}>Cancel paired upload</button>
      </>}
      {value.measurement?.leftPoints?.length && value.measurement.rightPoints?.length ? <small>{pairedUpload ? `${upload ? "Your measurement" : value.measurement.name} has left and right sides, so a channel match is made.` : "Left and right are averaged into one curve, which is matched to the target."}</small> : null}
      {pairedUpload && value.measurement && !upload && <small role="status">Measurement: {value.measurement.name}</small>}
      {pairedUpload && measurementSource && !sides.left && !sides.right && (upload && askedId === upload.id
        ? <div className="tuning-remove-files" role="group" aria-labelledby={`${changeId}-ask`} onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); keepFiles(); } }}>
          <p id={`${changeId}-ask`}>{attachedRows.length > 1 ? "Changing the method removes both attached files from this page. The files on your device are not deleted." : "Changing the method removes the attached file from this page. The file on your device is not deleted."}</p>
          <button type="button" className="pt-btn" autoFocus onClick={keepFiles}>{attachedRows.length > 1 ? "Keep files" : "Keep file"}</button>
          <button type="button" className="pt-btn" onClick={() => { setAskedId(undefined); chooseMeasurement(null); }}>{attachedRows.length > 1 ? "Remove files" : "Remove file"}</button>
        </div>
        : <button ref={changeMethodButton} type="button" className="pt-link-button" onClick={() => { if (upload) setAskedId(upload.id); else chooseMeasurement(null); }}>Change measurement method</button>)}
    </div>
    {value.measurement && !upload && <small role={pairedUpload ? undefined : "status"}>{value.measurement.name} · {value.measurement.rig || "Rig unknown"}</small>}
    {pairedUpload ? step(3, "Choose a target", !needsMeasurement) : <h3>Target</h3>}
    <RecommendedStarts type={type} first={pairedUpload ? undefined : GUIDED_TARGET_ID} targets={options} selected={targetId} onSelect={chooseTarget}/>
    {!pairedUpload && selected?.id === GUIDED_TARGET_ID && <Link className="tuning-why" href="/curve-credits#why-diamond">Why this default?</Link>}
    <TuningTargetPicker targets={options} selected={selected ?? null} onSelect={chooseTarget} inputId={inputId} ranking={ranking} measurementId={value.measurement?.id}/>
    <AutoEqCurveStatus {...source}/>
    {catalogError && <p role="status">Some public targets could not be loaded. <button type="button" onClick={() => { setCatalogError(false); setRetry(n => n + 1); }}>Retry catalog</button></p>}
    <label className="tuning-curve-file"><Upload size={16} aria-hidden="true"/>Import target <input type="file" accept=".txt,.csv,text/plain,text/csv" onChange={event => {
      const file = event.target.files?.[0]; event.target.value = ""; if (file) void importTarget(file);
    }}/></label>
    {targetNote?.note && targetNote.id === targetId && <p role="status">{targetNote.note}</p>}
    {fileError && <p className="tuning-import-error" role="alert">{fileError}</p>}
  </div>;
}
