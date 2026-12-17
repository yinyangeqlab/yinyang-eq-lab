"use client";

import { useEffect, useId, useRef, useState } from "react";
import HeadphonePicker from "@/components/headphone-picker";
import AutoEqCurveStatus from "@/components/autoeq-curve-status";
import { importCatalogEntry } from "@/lib/public-measurements";
import { at, averageChannels } from "@/lib/channel-balance";
import { parseCurve, type Point } from "@/lib/curves";
import type { HeadphoneMeasurement } from "@/lib/measurement";
import { navigateFresh } from "@/lib/browser-navigation";
import { removeSavedMeasurement } from "@/lib/saved-measurements";
import { isSourceAutoEqTarget } from "@/lib/autoeq-target-sources";
import { useAutoEqSourceCurves } from "@/lib/use-autoeq-source-curves";
import { recommendedTuningTargets, tuningTargetOptions, type TuningTargetOption } from "@/lib/tuning-target-options";
import TuningTargetPicker from "./target-picker";
import "./tuning-baseline.css";

type StartingTarget = { id: string; name: string; points: Point[]; localOnly?: boolean };
export type TargetStart = { mode: "target"; measurement: HeadphoneMeasurement | null; target: StartingTarget | null };
export type TuningBaseline = { mode: "stock" } | TargetStart;
/** restoreTargetId preselects a target by ID when the picker opens, for a resumed run; it is found once the catalog loads. */
type Props = { value: TuningBaseline; onChange: (next: TuningBaseline) => void; disabled?: boolean; restoreTargetId?: string };

export default function TuningBaselinePicker({ value, onChange, disabled, restoreTargetId }: Props) {
  return <fieldset className="tuning-baseline" disabled={disabled}>
    <legend>Starting sound</legend>
    <div className="tuning-baseline-modes">
      <button type="button" aria-pressed={value.mode === "stock"} onClick={() => { if (value.mode !== "stock") onChange({ mode: "stock" }); }}>My headphones as they are</button>
      <button type="button" aria-pressed={value.mode === "target"} onClick={() => { if (value.mode !== "target") onChange({ mode: "target", measurement: null, target: null }); }}>Match a target</button>
    </div>
    {value.mode === "target" && <TargetSetup value={value} onChange={onChange} disabled={disabled} restoreTargetId={restoreTargetId}/>}
  </fieldset>;
}

async function readCurveFile(file: File, normalize = true) {
  if (file.size > 4_000_000) throw Error("Choose a CSV or TXT file smaller than 4 MB.");
  return parseCurve(await file.text(), normalize);
}

type Side = "left" | "right";
type SideFile = { name: string; points: Point[] };
type PairFiles = Partial<Record<Side, File>>;
const baseName = (name: string) => name.replace(/\.(txt|csv)$/i, "");
const SIDE_WORDS: Record<Side, RegExp> = { left: /(^|[^a-z])(l|left|lch)(?=[^a-z]|$)/i, right: /(^|[^a-z])(r|right|rch)(?=[^a-z]|$)/i };
/** Left or right, when a file name says one and not the other, as in "Model L.csv" or "model_right.txt". */
export function sideFromName(name: string): Side | undefined {
  const base = baseName(name), left = SIDE_WORDS.left.test(base), right = SIDE_WORDS.right.test(base);
  return left === right ? undefined : left ? "left" : "right";
}
/** One headphone from a left and a right file: their average is what is fitted, and the two sides make the channel match. */
export function pairedMeasurement(left: SideFile, right: SideFile, type: "ie" | "oe"): HeadphoneMeasurement {
  const strip = (name: string) => baseName(name).replace(SIDE_WORDS[sideFromName(name) ?? "left"], "$1").replace(/[\s_\-.()[\]]+$/, "").replace(/^[\s_\-.()[\]]+/, "").trim();
  const name = (strip(left.name) || strip(right.name) || baseName(left.name)).slice(0, 80);
  const leftLevelDb = at(left.points, 1000), rightLevelDb = at(right.points, 1000);
  const leftPoints = left.points.map(([hz, db]): Point => [hz, db - leftLevelDb]);
  const rightPoints = right.points.map(([hz, db]): Point => [hz, db - rightLevelDb]);
  return { id: crypto.randomUUID(), name, device: name, type, rig: "Rig unknown", fit: "", notes: "", source: `${left.name}, ${right.name}`.slice(0, 500), origin: "upload",
    points: averageChannels(leftPoints, rightPoints), leftPoints, rightPoints, leftLevelDb, rightLevelDb, leftFileName: left.name.slice(0, 180), rightFileName: right.name.slice(0, 180),
    channelMatchMode: "auto", createdAt: Date.now() };
}

function browserStorage() {
  try { return window.localStorage; } catch { return undefined; }
}

/** A measurement saved in this browser, by its ID. Catalog imports are not saved, so they must be chosen again. */
export function findSavedMeasurement(id: string | undefined) {
  return id ? savedMeasurements().find(row => row.id === id) ?? null : null;
}

function savedMeasurements(): HeadphoneMeasurement[] {
  try {
    const rows: unknown = JSON.parse(browserStorage()?.getItem("target-lab-measurements") || "[]");
    return Array.isArray(rows) ? rows.filter(row => row && typeof row.id === "string" && (row.type === "ie" || row.type === "oe") && row.points?.length > 1) : [];
  } catch { return []; }
}

/** Headphones and a target, chosen by search, suggestion or file. Guided uses it inside its starting sound; Quick AutoEQ uses it on its own. */
/** pairedUpload also takes a left and a right file, so the result can carry a channel match. */
export function TargetSetup({ value, onChange, disabled, restoreTargetId, headings = ["Headphone measurement", "Target"], pairedUpload = false, onPairPendingChange }: { value: TargetStart; onChange: (next: TargetStart) => void; disabled?: boolean; restoreTargetId?: string; headings?: readonly [string, string]; pairedUpload?: boolean; onPairPendingChange?: (pending: boolean) => void }) {
  const inputId = useId();
  const [rows, setRows] = useState<HeadphoneMeasurement[]>(savedMeasurements);
  const [type, setType] = useState<"ie" | "oe">(value.measurement?.type ?? "ie");
  const [targets, setTargets] = useState<TuningTargetOption[]>(() => tuningTargetOptions([], browserStorage()));
  const [fileTarget, setFileTarget] = useState<TuningTargetOption | null>(null);
  const [targetId, setTargetId] = useState(value.target?.id ?? restoreTargetId ?? "");
  const [catalogError, setCatalogError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [fileError, setFileError] = useState("");
  const [sides, setSides] = useState<PairFiles>({});
  const sideFiles = useRef<PairFiles>({});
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
        const response = await fetch("/api/targets", { signal: controller.signal });
        if (!response.ok) throw Error();
        const approved: unknown = await response.json();
        if (!Array.isArray(approved)) throw Error();
        if (!controller.signal.aborted) setTargets(tuningTargetOptions(approved, browserStorage()));
      } catch { if (!controller.signal.aborted) setCatalogError(true); }
    })();
    return () => controller.abort();
  }, [retry]);
  const latest = useRef({ value, onChange, disabled });
  useEffect(() => { latest.current = { value, onChange, disabled }; }, [value, onChange, disabled]);
  const options = fileTarget ? [...targets, fileTarget] : targets;
  const selected = options.find(row => row.id === targetId);
  const source = useAutoEqSourceCurves([targetId]);
  useEffect(() => {
    if (!selected || !source.ready || disabled || value.target?.id === selected.id) return;
    const target = source.resolve(selected);
    if (target.points.length > 1) onChange({ ...value, target: { ...target, localOnly: isSourceAutoEqTarget(target.id) || !!target.privateCopy || target.id.startsWith("tuning-file-") } });
  }, [value, onChange, selected, source, disabled]);

  function chooseTarget(id: string) {
    if (disabled) return;
    targetRequest.current++;
    setFileError(""); setTargetId(id);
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
    setFileError("");
  }
  function chooseMeasurement(row: HeadphoneMeasurement | null) {
    cancelPair();
    if (row) setType(row.type);
    onChange({ ...value, measurement: row });
  }
  /** Removes a headphone from this list and, when it was saved in this browser, from the saved copy too.
   * The picker has already asked the listener to confirm. */
  function removeMeasurement(id: string) {
    if (!removeSavedMeasurement(id)) { setFileError("Could not remove this headphone from the browser. Check that site storage is allowed."); return; }
    setRows(current => current.filter(row => row.id !== id));
    if (value.measurement?.id === id) chooseMeasurement(null);
  }
  async function loadMeasurement(load: () => Promise<HeadphoneMeasurement>, catalog = false) {
    const request = ++measureRequest.current;
    setFileError("");
    try {
      const row = await load();
      if (!mounted.current || request !== measureRequest.current) return;
      setPairFiles({});
      if (latest.current.disabled) return;
      setRows(current => [row, ...current.filter(item => item.id !== row.id)]);
      setType(row.type);
      latest.current.onChange({ ...latest.current.value, measurement: row });
    } catch (reason) {
      if (!mounted.current || request !== measureRequest.current) return;
      setPairFiles({});
      if (catalog) throw reason;
      setFileError(reason instanceof Error ? reason.message : "Could not load the measurement.");
    }
  }
  /** One file is used for both ears. Two files named for their sides, or a left and a right added one at a time, are paired. */
  function importMeasurementFiles(files: File[]) {
    cancelPair();
    if (files.length === 1) {
      const [file] = files;
      void loadMeasurement(async () => {
        const points = await readCurveFile(file);
        const name = baseName(file.name);
        return { id: crypto.randomUUID(), name, device: name, type, rig: "Rig unknown", fit: "", notes: "", source: file.name, origin: "upload", points, createdAt: Date.now() };
      });
      return;
    }
    const named = files.map(file => ({ file, side: sideFromName(file.name) }));
    const left = named.find(item => item.side === "left")?.file, right = named.find(item => item.side === "right")?.file;
    if (files.length !== 2 || !left || !right) {
      setFileError("Choose one file for both ears, or two files whose names say L and R. You can also add the Left and Right files one at a time.");
      return;
    }
    void loadPair(left, right);
  }
  function loadPair(left: File, right: File) {
    setPairFiles({ left, right });
    return loadMeasurement(async () => {
      const [l, r] = await Promise.all([readCurveFile(left, false), readCurveFile(right, false)]);
      return pairedMeasurement({ name: left.name, points: l }, { name: right.name, points: r }, type);
    });
  }
  async function addSide(side: Side, file: File) {
    const next = { ...sideFiles.current, [side]: file };
    if (next.left && next.right) {
      await loadPair(next.left, next.right);
      return;
    }
    const request = ++measureRequest.current;
    setPairFiles(next);
    setFileError("");
    try {
      await readCurveFile(file, false);
    } catch (reason) {
      if (!mounted.current || request !== measureRequest.current) return;
      setPairFiles({});
      setFileError(reason instanceof Error ? reason.message : "Could not read the measurement.");
    }
  }

  async function importTarget(file: File) {
    const request = ++targetRequest.current;
    setFileError(""); setTargetId(""); onChange({ ...value, target: null });
    try {
      const points = await readCurveFile(file);
      if (!mounted.current || request !== targetRequest.current || latest.current.disabled) return;
      const target = { id: "tuning-file-" + crypto.randomUUID(), name: file.name.replace(/\.(csv|txt)$/i, ""), creator: "Your file", points, privateCopy: true };
      setFileTarget(target); setTargetId(target.id);
    } catch (reason) {
      if (mounted.current && request === targetRequest.current) setFileError(reason instanceof Error ? reason.message : "Could not read the target.");
    }
  }

  return <div className="tuning-baseline-fields">
    <h3>{headings[0]}</h3>
    <div className="shootout-content">
      <HeadphonePicker tuningSearch rows={rows} selectedId={value.measurement?.id ?? ""} headphoneType={type}
        onType={next => { if (next !== type) { setType(next); chooseMeasurement(null); } }}
        onSelect={id => chooseMeasurement(rows.find(row => row.id === id) ?? null)} onClear={() => chooseMeasurement(null)}
        onImport={entry => { cancelPair(); return loadMeasurement(() => importCatalogEntry(entry), true); }} onUpload={() => measureInput.current?.click()}
        onEdit={() => navigateFresh("/shootout?tab=measurements")} canEdit={row => savedMeasurements().some(saved => saved.id === row.id)}
        onDelete={removeMeasurement}/>
      <input ref={measureInput} hidden type="file" multiple={pairedUpload} accept=".txt,.csv,text/plain,text/csv" aria-label="Import a headphone measurement" disabled={disabled} onChange={event => {
        const files = [...event.target.files ?? []]; event.target.value = "";
        if (files.length) importMeasurementFiles(files);
      }}/>
    </div>
    {pairedUpload && <div className="tuning-pair-upload" role="group" aria-label="Separate left and right measurement files">
      <span>Measured each side? Add both files for a channel match.</span>
      {(["left", "right"] as const).map(side => <label key={side} className="pt-btn" data-added={sides[side] ? "true" : undefined}>
        {sides[side] ? `${side === "left" ? "Left" : "Right"} ✓` : `Add ${side === "left" ? "Left" : "Right"} file`}
        <input type="file" accept=".txt,.csv,text/plain,text/csv" aria-label={`${side === "left" ? "Left" : "Right"} measurement file`} disabled={disabled} onChange={event => {
          const file = event.target.files?.[0]; event.target.value = ""; if (file) void addSide(side, file);
        }}/></label>)}
      {(sides.left || sides.right) && <>
        <small role="status">{sides.left && sides.right ? "Reading both measurement files…" : sides.left ? `Left: ${sides.left.name}. Now add the Right file.` : `Right: ${sides.right!.name}. Now add the Left file.`}</small>
        <button type="button" className="pt-link-button" onClick={cancelPair}>Cancel paired upload</button>
      </>}
      {value.measurement?.leftPoints?.length && value.measurement.rightPoints?.length ? <small>{value.measurement.name} has left and right sides, so a channel match is made.</small> : null}
    </div>}
    {value.measurement && <small>{value.measurement.name} · {value.measurement.rig || "Rig unknown"}</small>}
    <h3>{headings[1]}</h3>
    <div className="tuning-baseline-recommendations">
      {recommendedTuningTargets(type).filter(item => options.some(row => row.id === item.id)).map(item =>
        <button type="button" key={item.id} aria-pressed={targetId === item.id} onClick={() => chooseTarget(item.id)}>{item.name}</button>)}
    </div>
    <TuningTargetPicker targets={options} selected={selected ?? null} onSelect={chooseTarget} inputId={inputId} showSort={false}/>
    <AutoEqCurveStatus {...source}/>
    {catalogError && <p role="status">Some public targets could not be loaded. <button type="button" onClick={() => { setCatalogError(false); setRetry(n => n + 1); }}>Retry catalog</button></p>}
    <label className="tuning-curve-file">Import a target file <input type="file" accept=".txt,.csv,text/plain,text/csv" onChange={event => {
      const file = event.target.files?.[0]; event.target.value = ""; if (file) void importTarget(file);
    }}/></label>
    {fileError && <p role="alert">{fileError}</p>}
  </div>;
}
