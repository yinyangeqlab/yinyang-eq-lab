"use client";

import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Eye, EyeOff, GripVertical, SlidersHorizontal, X } from "lucide-react";
import HeadphonePicker, { type CatalogMeasurement } from "@/components/headphone-picker";
import { Button, Segmented, Select, Switch } from "@/components/kit";
import { savedEqToBlindPreset } from "@/lib/blind-eq";
import type { Point } from "@/lib/curves";
import { GRAPH_FILE_BYTES, GRAPH_FILE_TYPES, graphFileName, readGraphFile } from "@/lib/graph-files";
import { colorName, drawnColor } from "@/lib/graph-color";
import type { GraphFit } from "@/lib/graph-fit";
import { addCurves, attachEq, curveNames, drawnPoints, eqHeadphone, eqInUse, fitEq, MAX_CURVES, moveCurve, ownPoints, presetEq, removeEq, stacked, type Channel, type CurveKind, type GraphEntry, type GraphEq, type NewCurve } from "@/lib/graph-list";
import { alignmentLevel, cleanCurve, GRAPH_CLOSE_SPAN_DB, GRAPH_HIGH_HZ, GRAPH_LEVEL_DB, GRAPH_LEVEL_MAX_DB, GRAPH_LEVEL_MIN_DB, GRAPH_LIMIT_DB, GRAPH_LOW_HZ, GRAPH_MIN_RATIO, GRAPH_OFFSET_DB, GRAPH_VIEW_HIGH_DB, GRAPH_VIEW_LOW_DB, graphRange, graphView, levelAt, outsideView, placeCurve, resolveAlign, type GraphAlign, type GraphFrequencies, type GraphLevels } from "@/lib/graph-view";
import { parseMeasurement, type HeadphoneMeasurement } from "@/lib/measurement";
import { loadLibraryEqs, type LibraryEq } from "@/lib/music-library-eq";
import { importCatalogEntry } from "@/lib/public-measurements";
import { targetDisplayName } from "@/lib/target-labels";
import { loadTuningTargets, recommendedTuningTargets, tuningTargetOptions, type TuningTargetOption } from "@/lib/tuning-target-options";
import { useAutoEqSourceCurves } from "@/lib/use-autoeq-source-curves";
import ColorPicker from "./color-picker";
import CurveSearch from "./curve-search";
import FitEq, { downloadFit, type FitCurve } from "./fit-eq";
import GraphPlot, { hzLabel, type PlotCurve } from "./graph-plot";
import "./graph-viewer.css";

// Line style says what a curve is: headphones solid, targets dotted, EQs dash-dot. Color is the listener's to change.
const DASH: Record<CurveKind, string | undefined> = { headphone: undefined, target: "0.1 6.5", eq: "11 6 0.1 6" };
const COLUMN: Record<CurveKind, string> = { target: "Targets", headphone: "Headphones", eq: "EQs" };
const signed = (value: number) => { const db = Math.round(value * 10) / 10; return `${db > 0 ? "+" : db < 0 ? "−" : ""}${Math.abs(db).toFixed(1)}`; };
const problem = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback;

function savedMeasurements(): HeadphoneMeasurement[] {
  try {
    const rows: unknown = JSON.parse(localStorage.getItem("target-lab-measurements") || "[]");
    return Array.isArray(rows) ? rows.flatMap(row => { try { return [parseMeasurement(row)]; } catch { return []; } }) : [];
  } catch { return []; }
}

const plain = (value: number) => `${value < 0 ? "−" : ""}${Math.abs(value)}`;

/** A typed number. It applies when finished, so "1" on the way to "1000" does not move the graph. A number outside the
 * limits is never changed silently: it stays in the box with a warning, and the graph keeps the last good value. */
function NumberField({ label, value, min, max, step, unit, first = false, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; /** The first of a pair, whose unit follows the second. */ first?: boolean; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null), [settled, setSettled] = useState(value);
  const note = useId();
  // A button such as Fit dB has set a new value: show it instead of what was being typed.
  if (settled !== value) { setSettled(value); setDraft(null); }
  const typed = draft === null || draft.trim() === "" ? NaN : Number(draft);
  const wrong = Number.isFinite(typed) && (typed < min || typed > max);
  const apply = () => {
    if (draft === null || wrong) return;
    if (Number.isFinite(typed)) onChange(typed);
    setDraft(null);
  };
  return <span className="graph-number-field"><span><input type="number" inputMode={min < 0 ? "text" : "decimal"} aria-label={label} aria-invalid={wrong || undefined} aria-describedby={wrong ? note : undefined} step={step} value={draft ?? value}
    onChange={event => {
      const next = event.target.value, amount = Number(next);
      // The arrows send no input type; they apply at once.
      if ((event.nativeEvent as InputEvent).inputType === undefined && next && amount >= min && amount <= max) { onChange(amount); setDraft(null); } else setDraft(next);
    }}
    onBlur={apply} onKeyDown={event => { if (event.key === "Enter") apply(); else if (event.key === "Escape") setDraft(null); }}/>{!first && ` ${unit}`}</span>
    {wrong && <small id={note} role="alert">Use {plain(min)} to {plain(max)} {unit}. Still {plain(value)}.</small>}</span>;
}

export default function GraphViewer() {
  const [entries, setEntries] = useState<GraphEntry[]>([]);
  const [align, setAlign] = useState<GraphAlign>({ kind: "hz", hz: 1000 });
  const [level, setLevel] = useState(GRAPH_LEVEL_DB);
  const [levels, setLevels] = useState<GraphLevels>("auto"), [frequencies, setFrequencies] = useState<GraphFrequencies>("full");
  const [baselineId, setBaselineId] = useState("");
  // The frequency being read: where the pointer is, or the one that was clicked.
  const [held, setHeld] = useState(1000), [pointed, setPointed] = useState<number | null>(null), [active, setActive] = useState<string | null>(null);
  const [saved, setSaved] = useState<HeadphoneMeasurement[]>([]), [eqs, setEqs] = useState<LibraryEq[]>([]);
  const [type, setType] = useState<"ie" | "oe" | null>(null);
  // `waiting` is a target whose curve is still loading.
  const [targets, setTargets] = useState<TuningTargetOption[]>([]), [waiting, setWaiting] = useState(""), [note, setNote] = useState("");
  /** The headphone chosen for EQs. Empty means the one added last. */
  const [eqOn, setEqOn] = useState("");
  const [targetError, setTargetError] = useState(false), [attempt, setAttempt] = useState(0);
  // Front to back: the first column is drawn over the next, and the top of a column over the rows below it.
  const [stack, setStack] = useState<CurveKind[]>(["target", "headphone", "eq"]), [dragged, setDragged] = useState(""), [spoken, setSpoken] = useState("");
  const [coloring, setColoring] = useState(""), [adjusting, setAdjusting] = useState("");
  const [message, setMessage] = useState(""), [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null), started = useRef(false);
  const downloads = useAutoEqSourceCurves([waiting]);

  function add(rows: NewCurve[], eqs: GraphEq[] = []) {
    setEntries(current => addCurves(current, rows, eqs, eqOn));
    if (rows.some(row => row.kind === "headphone")) setEqOn("");
  }
  const full = entries.length >= MAX_CURVES;
  const change = (id: string, patch: Partial<GraphEntry>) => setEntries(current => current.map(entry => entry.id === id ? { ...entry, ...patch } : entry));
  /** A baseline turns levels into differences around 0 dB, so limits typed for the other scale no longer apply. */
  function chooseBaseline(id: string) {
    if (!id !== !baselineId) setLevels("auto");
    setBaselineId(id);
  }
  const place = (id: string, index: number) => setEntries(current => moveCurve(current, id, index));
  /** The keyboard and button way to reorder. The browser drops focus from a row that moves, so it is put back. */
  function step(entry: GraphEntry, index: number, count: number) {
    const to = Math.min(count - 1, Math.max(0, index)), focused = document.activeElement?.id;
    place(entry.id, to);
    setSpoken(`${entry.name}: ${to + 1} of ${count}${to === 0 ? ", in front" : to === count - 1 ? ", at the back" : ""}`);
    if (focused) requestAnimationFrame(() => document.getElementById(focused)?.focus());
  }
  /** Dragging a row. A mouse can take hold of it anywhere that is not a control; a finger uses the handle, so the page still
   * scrolls. The page listens for the rest, because a row that moves would lose the pointer. */
  function drag(event: ReactPointerEvent<HTMLElement>, id: string) {
    const control = (event.target as Element).closest("button, input, select, label, [role=dialog]"), grip = control?.classList.contains("graph-grip"), list = event.currentTarget.parentElement;
    if (!list || event.button !== 0 || control && !grip || !grip && event.pointerType === "touch" || list.children.length < 2) return;
    if (!grip) event.preventDefault();
    const pointer = event.pointerId;
    setDragged(id); setActive(null);
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointer) return;
      const others = [...list.children].filter(row => (row as HTMLElement).dataset.curve !== id);
      place(id, others.filter(row => { const box = row.getBoundingClientRect(); return box.top + box.height / 2 < next.clientY; }).length);
    };
    const end = (next: PointerEvent) => {
      if (next.pointerId !== pointer) return;
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end);
      setDragged(""); setActive(null);
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
  }
  function remove(id: string) {
    setEntries(current => current.filter(entry => entry.id !== id));
    if (baselineId === id) chooseBaseline("");
    setActive(null);
  }

  useEffect(() => {
    let stop: (() => void) | undefined;
    const frame = requestAnimationFrame(() => { setSaved(savedMeasurements()); stop = loadLibraryEqs(setEqs); });
    return () => { cancelAnimationFrame(frame); stop?.(); };
  }, []);
  // A file dropped beside the graph would otherwise make the browser leave this page and open it.
  useEffect(() => {
    const block = (event: DragEvent) => { if (event.dataTransfer?.types.includes("Files") && !event.defaultPrevented) { event.preventDefault(); event.dataTransfer.dropEffect = "none"; } };
    window.addEventListener("dragover", block); window.addEventListener("drop", block);
    return () => { window.removeEventListener("dragover", block); window.removeEventListener("drop", block); };
  }, []);
  useEffect(() => {
    let live = true;
    const show = (approved: TuningTargetOption[]) => {
      let storage: Storage | undefined;
      try { storage = localStorage; } catch { /* Public targets remain available. */ }
      const rows = tuningTargetOptions(approved, storage).map(row => ({ ...row, name: targetDisplayName(row.id, row.name) }));
      setTargets(rows);
      return rows;
    };
    loadTuningTargets().then(approved => {
      if (!live) return;
      const rows = show(approved);
      setTargetError(false);
      if (started.current) return;
      started.current = true;
      // Start with two familiar targets, so the graph shows what it does before anything is added.
      const familiar = recommendedTuningTargets("ie").slice(0, 2).flatMap(({ id }) => rows.filter(row => row.id === id && row.points.length > 1));
      setEntries(current => addCurves(current, familiar.map(row => ({ kind: "target", name: row.name, points: row.points, source: `target:${row.id}` }))));
    }).catch(() => { if (live) { show([]); setTargetError(true); } });
    return () => { live = false; };
  }, [attempt]);

  /** Says so when the graph is full, instead of claiming something was added. */
  function noRoom(name: string) {
    if (full) setNote(`Couldn’t add ${name}: the graph is full.`);
    return full;
  }
  function addHeadphone(row: HeadphoneMeasurement) {
    if (noRoom(row.name)) return;
    setNote("");
    add([{ kind: "headphone", name: row.name, points: row.points, source: `headphone:${row.source || row.id}:${row.name}`,
      channels: row.leftPoints && row.rightPoints ? { average: row.points, left: row.leftPoints, right: row.rightPoints } : undefined }]);
    setMessage("");
  }
  async function importHeadphone(entry: CatalogMeasurement) { addHeadphone(await importCatalogEntry(entry)); }
  function addSavedEq(id: string) {
    const eq = eqs.find(row => row.id === id);
    if (!eq || !eqTarget && noRoom(eq.name)) return;
    try {
      add([], [presetEq(savedEqToBlindPreset(eq), `eq:${id}`)]);
      setMessage(""); setNote(eqTarget ? `${eq.name} is on ${eqTarget.name}.` : `Added ${eq.name}.`);
    } catch (cause) { setMessage(problem(cause, "Couldn’t open that EQ.")); }
  }
  async function openFiles(files: File[]) {
    const rows: NewCurve[] = [], opened: GraphEq[] = [], problems: string[] = [];
    for (const file of files.slice(0, MAX_CURVES)) {
      try {
        // Checked here too, so a very large file is never read into memory.
        if (file.size > GRAPH_FILE_BYTES) throw Error("The file is over 4 MB.");
        const read = readGraphFile(file.name, new Uint8Array(await file.arrayBuffer()));
        if (read.kind === "eq") opened.push(presetEq(read.preset, `file:${crypto.randomUUID()}`));
        else rows.push({ kind: /\btarget\b/i.test(read.name) ? "target" : "headphone", name: read.name, points: read.points, opened: true });
      } catch (cause) { problems.push(`${graphFileName(file.name)}: ${problem(cause, "Couldn’t read this file.")}`); }
    }
    if (files.length > MAX_CURVES) problems.push(`Only the first ${MAX_CURVES} files were opened.`);
    if (entries.length + rows.length > MAX_CURVES) problems.push(`The graph holds ${MAX_CURVES} curves. Remove some to add the rest.`);
    const host = rows.slice(0, MAX_CURVES - entries.length).filter(row => row.kind === "headphone").at(-1)?.name ?? eqTarget?.name;
    setNote(!opened.length || !host ? "" : opened.length === 1 ? `${opened[0].name} is on ${host}.` : `${opened.length} EQs are on ${host}. Choose one in its row.`);
    add(rows, opened); setMessage(problems.join("\n"));
  }

  const eqTarget = eqHeadphone(entries, eqOn);
  const onGraph = (source: string) => entries.some(entry => entry.source === source);
  const waitingTarget = targets.find(row => row.id === waiting), loaded = waitingTarget && downloads.resolve(waitingTarget);
  function addTarget(row: TuningTargetOption) {
    setWaiting("");
    if (noRoom(row.name)) return;
    add([{ kind: "target", name: row.name, points: row.points, source: `target:${row.id}` }]);
    setNote(`Added ${row.name}.`);
  }
  // Some targets are fetched from their own source when they are chosen.
  const finish = useEffectEvent(() => { if (loaded && loaded.points.length > 1) addTarget(loaded); });
  const arrived = !!loaded && loaded.points.length > 1;
  useEffect(() => { if (!arrived) return; const frame = requestAnimationFrame(() => finish()); return () => cancelAnimationFrame(frame); }, [arrived]);
  function pick(id: string) {
    setNote("");
    if (id.startsWith("eq:")) { addSavedEq(id.slice(3)); return; }
    const row = targets.find(target => `target:${target.id}` === id);
    if (!row) return;
    if (row.points.length > 1) addTarget(row); else setWaiting(row.id);
  }
  const searchGroups = [
    { title: "Targets", rows: targets.map(row => ({ id: `target:${row.id}`, name: row.name, detail: row.creator, added: onGraph(`target:${row.id}`) })) },
    { title: eqTarget ? `Saved EQs, for ${eqTarget.name}` : "Saved EQs", rows: eqs.map(eq => ({ id: `eq:${eq.id}`, name: eq.name, detail: "Saved EQ", added: !!eqTarget && eqTarget.eqs.some(row => row.source === `eq:${eq.id}`) || onGraph(`eq:${eq.id}`) || onGraph(`eq:${eq.id}:left`) })) },
  ];

  // Front to back, with the names used everywhere and what each one draws.
  const shown = useMemo(() => {
    const names = curveNames(entries);
    return stacked(entries, stack).map(entry => ({ ...entry, title: names.get(entry.id)!, label: names.get(entry.id)! + (eqInUse(entry) ? " with EQ" : ""), response: drawnPoints(entry) }));
  }, [entries, stack]);
  const baseline = shown.find(entry => entry.id === baselineId);
  // Auto lines up what is on the graph, so hiding a curve takes it out of the match.
  const fixed = useMemo(() => resolveAlign(align, shown.filter(entry => !entry.hidden || entry.id === baselineId).map(entry => entry.response)), [align, shown, baselineId]);
  const curves = useMemo(() => shown.filter(entry => !entry.hidden).map((entry): PlotCurve => ({
    ...placeCurve(entry.response, fixed, entry.offset, baseline?.response, level), id: entry.id, name: entry.label,
    color: drawnColor(entry.color), dash: DASH[entry.kind], dotted: entry.kind === "target",
  })), [shown, fixed, baseline, level]);
  const centre = baseline ? 0 : level;
  const range = useMemo(() => graphRange(curves, frequencies), [curves, frequencies]);
  const view = useMemo(() => graphView(curves, levels, centre, range), [curves, levels, centre, range]);
  const inspect = Math.min(range[1], Math.max(range[0], pointed ?? held));
  const outside = curves.filter(curve => outsideView(curve, view, range)), limited = curves.filter(curve => curve.limited);
  const alignX: [number, number] = fixed.kind === "hz" ? [fixed.hz, fixed.hz] : [Math.min(fixed.from, fixed.to), Math.max(fixed.from, fixed.to)];
  const alignText = fixed.kind === "hz" ? `at ${hzLabel(fixed.hz)}` : `by average level from ${hzLabel(alignX[0])} to ${hzLabel(alignX[1])}`;
  const meet = baseline ? `${centre} dB, relative to ${baseline.label}` : `${centre} dB`;
  const levelHere = (id: string) => {
    const points = curves.find(curve => curve.id === id)?.points;
    if (!points?.length || inspect < points[0][0] || inspect > points[points.length - 1][0]) return null;
    return levelAt(points, inspect);
  };
  const reading = (id: string) => { const db = levelHere(id); return db === null ? null : baseline ? `${signed(db)} dB` : `${db.toFixed(1)} dB`; };
  const short = entries.length > 0 && shown.some(entry => !entry.hidden && entry.response.length > 1 && (alignX[0] < entry.response[0][0] || alignX[1] > entry.response[entry.response.length - 1][0]));
  // Every EQ on any headphone, so one can be used on another too.
  const knownEqs = shown.flatMap(entry => entry.kind === "headphone" ? entry.eqs : []).filter((eq, index, all) => all.findIndex(other => other.source === eq.source) === index);

  // Fit EQ works from the headphone as measured, and matches it to a target or to another headphone as drawn.
  const fitHeadphones = shown.filter(entry => entry.kind === "headphone").map((entry): FitCurve => ({ id: entry.id, key: `${entry.id}/${entry.channel}`, name: entry.title, target: false, points: ownPoints(entry) }));
  // In the order they were added, so moving a curve in the list doesn’t change what an EQ is fitted to.
  const fitGoals = shown.filter(entry => entry.kind !== "eq").sort((a, b) => a.order - b.order).map((entry): FitCurve => ({ id: entry.id, key: `${entry.id}/${entry.channel}/${eqInUse(entry)?.id ?? ""}`, name: entry.label, target: entry.kind === "target", points: entry.response }));
  const putEq = (headphoneId: string, eq: GraphEq) => setEntries(current => attachEq(current, headphoneId, eq));
  function fittedEq(headphoneId: string, source: string) {
    const headphone = entries.find(entry => entry.id === headphoneId), eq = headphone?.eqs.find(row => row.source === source);
    return headphone && eq?.fit && { fit: eq.fit, on: eqInUse(headphone) === eq, use: () => putEq(headphoneId, eq) };
  }

  /** Moves one curve so it meets the others where the graph is being inspected. */
  function matchHere(id: string) {
    const entry = shown.find(row => row.id === id);
    if (!entry) return;
    const rise = (points: Point[]) => levelAt(points, inspect) - alignmentLevel(points, fixed);
    const goal = baseline ? rise(cleanCurve(baseline.response)) : 0;
    const offset = Math.min(GRAPH_OFFSET_DB, Math.max(-GRAPH_OFFSET_DB, goal - rise(cleanCurve(entry.response))));
    change(id, { offset: Math.round(offset * 10) / 10 });
  }

  const fitLevels = () => setLevels("fit"), fitFrequencies = () => setFrequencies("fit");
  const moved = levels !== "auto" || frequencies !== "full";
  const whole = (value: number) => Math.round(value * 10) / 10;

  const several = (rows: PlotCurve[], one: string, many: string) => rows.length === 1 ? `${rows[0].name} ${one}` : `${rows.length} curves ${many}`;

  function row(entry: typeof shown[number], index: number, column: typeof shown) {
    const color = drawnColor(entry.color), open = adjusting === entry.id, eq = entry.kind === "headphone" ? entry.eqs.find(row => row.id === entry.eqId) : undefined;
    const otherEqs = entry.kind === "headphone" ? knownEqs.filter(other => !entry.eqs.some(row => row.source === other.source)) : [];
    return <li key={entry.id} data-curve={entry.id} data-hidden={entry.hidden || undefined} data-dragged={dragged === entry.id || undefined} data-movable={column.length > 1 || undefined} onPointerDown={event => drag(event, entry.id)} onPointerEnter={() => { if (!dragged) setActive(entry.id); }} onPointerLeave={() => { if (!dragged) setActive(null); }} onFocus={() => setActive(entry.id)} onBlur={() => setActive(null)}>
      <div className="graph-row">
        {column.length > 1 && <button type="button" id={`order-${entry.id}`} className="graph-icon graph-grip" title="Drag to reorder. The top curve is in front." aria-label={`Reorder ${entry.title}, ${index + 1} of ${column.length}. Use the up and down arrow keys.`}
          onKeyDown={event => { const by = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0; if (by) { event.preventDefault(); step(entry, index + by, column.length); } }}><GripVertical size={16}/></button>}
        <button type="button" id={`color-${entry.id}`} data-color-button="" className="graph-icon" title="Change color" aria-label={`Color of ${entry.label}: ${colorName(entry.color)}`} aria-haspopup="dialog" aria-expanded={coloring === entry.id} onClick={() => setColoring(coloring === entry.id ? "" : entry.id)}>
          <svg width="28" height="10" aria-hidden="true"><line x1="2" x2="26" y1="5" y2="5" stroke={color} strokeWidth={entry.kind === "target" ? 3.25 : 2.5} strokeDasharray={DASH[entry.kind]} strokeLinecap="round"/></svg></button>
        <span className="graph-label"><span className="graph-name">{entry.title}</span>
          {!entry.hidden && <span className="graph-level">{reading(entry.id) ?? "no data"}</span>}</span>
        <button type="button" className="graph-icon" aria-label={`Adjust ${entry.label}`} title="Adjust" aria-expanded={open} onClick={() => setAdjusting(open ? "" : entry.id)}><SlidersHorizontal size={16}/></button>
        <button type="button" className="graph-icon" aria-label={`${entry.hidden ? "Show" : "Hide"} ${entry.label}`} title={entry.hidden ? "Show" : "Hide"} onClick={() => change(entry.id, { hidden: !entry.hidden })}>{entry.hidden ? <EyeOff size={16}/> : <Eye size={16}/>}</button>
        <button type="button" className="graph-icon" aria-label={`Remove ${entry.label}`} title="Remove" onClick={() => remove(entry.id)}><X size={16}/></button>
      </div>
      {eq && <div className="graph-eq">
        <Switch label={`EQ on ${entry.title}`} checked={entry.eqOn} onChange={on => change(entry.id, { eqOn: on })}/><b>EQ</b>
        {entry.eqs.length > 1 ? <Select aria-label={`EQ for ${entry.title}`} value={eq.id} onChange={event => change(entry.id, { eqId: event.target.value, eqOn: true })}>{entry.eqs.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</Select> : <span className="graph-name">{eq.name}</span>}
        {eq.fit && <button type="button" className="graph-text-button" aria-label={`Download EQ for ${entry.title}`} onClick={() => downloadFit(eq.fit!)}>Download</button>}
        <button type="button" className="graph-icon" aria-label={`Remove EQ ${eq.name} from ${entry.title}`} title="Remove EQ" onClick={() => setEntries(current => current.map(row => row.id === entry.id ? removeEq(row, eq.id) : row))}><X size={16}/></button>
      </div>}
      {coloring === entry.id && <ColorPicker name={entry.label} color={entry.color} onChange={next => change(entry.id, { color: next })} onClose={refocus => { setColoring(""); if (refocus) document.getElementById(`color-${entry.id}`)?.focus(); }}/>}
      {open && <div className="graph-tools">
        <label>Move <NumberField label={`Move ${entry.label} up or down`} value={entry.offset} min={-GRAPH_OFFSET_DB} max={GRAPH_OFFSET_DB} step={0.5} unit="dB" onChange={offset => change(entry.id, { offset })}/></label>
        {entry.offset !== 0 ? <button type="button" className="graph-text-button" onClick={() => change(entry.id, { offset: 0 })}>Reset</button>
          : <button type="button" className="graph-text-button" title="Moves this curve to the alignment level at the frequency you are reading" onClick={() => matchHere(entry.id)}>Match at {hzLabel(inspect)}</button>}
        {entry.channels && <Select aria-label={`Channel for ${entry.label}`} value={entry.channel} onChange={event => change(entry.id, { channel: event.target.value as Channel })}><option value="average">Average</option><option value="left">Left</option><option value="right">Right</option></Select>}
        {entry.opened && <Select aria-label={`What ${entry.title} is`} value={entry.kind} onChange={event => change(entry.id, { kind: event.target.value as CurveKind, eqOn: false })}><option value="headphone">Headphone</option><option value="target">Target</option></Select>}
        {otherEqs.length > 0 && <Select aria-label={`Use an EQ from another headphone on ${entry.title}`} value="" onChange={event => { const other = otherEqs.find(row => row.id === event.target.value); if (other) putEq(entry.id, other); }}><option value="">Use an EQ</option>{otherEqs.map(other => <option key={other.id} value={other.id}>{other.name}</option>)}</Select>}
        {index > 0 && <button type="button" id={`front-${entry.id}`} className="graph-text-button" onClick={() => step(entry, 0, column.length)}>Bring to front</button>}
        {index < column.length - 1 && <button type="button" id={`back-${entry.id}`} className="graph-text-button" onClick={() => step(entry, column.length - 1, column.length)}>Send to back</button>}
      </div>}
    </li>;
  }

  return <main className="graph-page" data-moving={!!dragged || undefined}>
    <header><h1>Graph Viewer</h1><p>Overlay headphones, targets and EQs, line them up anywhere, and fit an EQ.</p></header>
    <div className="graph-body">
      <section className="graph-main" aria-label="Graph">
        <div className="graph-controls">
          <div className="graph-group" role="group" aria-label="Alignment">
            <Segmented label="Align curves" value={align.kind} options={[{ value: "hz", label: "Align at" }, { value: "range", label: "Average" }, { value: "auto", label: "Auto-align" }]}
              onChange={kind => { setAlign(kind === "hz" ? { kind, hz: 1000 } : kind === "range" ? { kind, from: 250, to: 2500 } : { kind }); if (kind === "auto" && typeof levels !== "string") setLevels("auto"); }}/>
            {align.kind === "hz" && <NumberField label="Align at" value={Math.round(align.hz)} min={GRAPH_LOW_HZ} max={GRAPH_HIGH_HZ} step={10} unit="Hz" onChange={hz => setAlign({ kind: "hz", hz })}/>}
            {align.kind === "range" && <span className="graph-pair"><NumberField label="Average from" value={Math.round(align.from)} min={GRAPH_LOW_HZ} max={GRAPH_HIGH_HZ} step={10} unit="Hz" first onChange={from => setAlign({ ...align, from })}/><span>to</span><NumberField label="Average to" value={Math.round(align.to)} min={GRAPH_LOW_HZ} max={GRAPH_HIGH_HZ} step={10} unit="Hz" onChange={to => setAlign({ ...align, to })}/></span>}
            {!baseline && <span className="graph-pair"><span>{align.kind === "hz" ? "to" : "at"}</span><NumberField label="Level the curves meet at" value={level} min={GRAPH_LEVEL_MIN_DB} max={GRAPH_LEVEL_MAX_DB} step={1} unit="dB" onChange={setLevel}/></span>}
            {entries.length > 1 && <Select aria-label="Levels, or differences from one curve" value={baselineId} onChange={event => chooseBaseline(event.target.value)}>
              <option value="">Show levels</option><optgroup label="Show differences">{shown.map(entry => <option key={entry.id} value={entry.id}>Relative to {entry.label}</option>)}</optgroup></Select>}
          </div>
          <div className="graph-group" role="group" aria-label="Part of the graph shown">
            <span className="graph-pair" data-axis="db"><NumberField label="Lowest level shown" value={whole(view.low)} min={GRAPH_VIEW_LOW_DB} max={whole(view.high - GRAPH_CLOSE_SPAN_DB)} step={1} unit="dB" first onChange={low => setLevels([low, view.high])}/><span>to</span>
              <NumberField label="Highest level shown" value={whole(view.high)} min={whole(view.low + GRAPH_CLOSE_SPAN_DB)} max={GRAPH_VIEW_HIGH_DB} step={1} unit="dB" onChange={high => setLevels([view.low, high])}/>
              <Button onClick={fitLevels} title="Fits the levels to the curves (Y axis)">Fit dB</Button></span>
            <span className="graph-pair" data-axis="hz"><NumberField label="Lowest frequency shown" value={Math.round(range[0])} min={GRAPH_LOW_HZ} max={Math.floor(range[1] / GRAPH_MIN_RATIO)} step={10} unit="Hz" first onChange={low => setFrequencies([low, range[1]])}/><span>to</span>
              <NumberField label="Highest frequency shown" value={Math.round(range[1])} min={Math.ceil(range[0] * GRAPH_MIN_RATIO)} max={GRAPH_HIGH_HZ} step={10} unit="Hz" onChange={high => setFrequencies([range[0], high])}/>
              <Button onClick={fitFrequencies} title="Fits the frequencies to the curves (X axis)">Fit Hz</Button></span>
            <span className="graph-pair graph-fit">
              <Button onClick={() => { fitLevels(); fitFrequencies(); }} title="Fits both axes to the curves">Fit both</Button>
              <Button weight="quiet" disabled={!moved} title="Shows 20 Hz to 20 kHz with every curve in view" onClick={() => { setLevels("auto"); setFrequencies("full"); }}>Reset</Button>
            </span>
          </div>
        </div>
        <div className="graph-drop" data-dragging={dragging || undefined}
          onDragOver={event => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDragging(true); } }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
          onDrop={event => { event.preventDefault(); setDragging(false); if (event.dataTransfer.files.length) void openFiles([...event.dataTransfer.files]); }}>
          <GraphPlot curves={curves} view={view} range={range} active={active} inspect={inspect} onPoint={setPointed} onHold={hz => { setPointed(null); setHeld(hz); }} alignX={alignX} unit={baseline ? "dB difference" : "dB"}
            label={`${curves.length ? curves.map(curve => curve.name).join("; ") : "Empty graph"}. Level in decibels from ${hzLabel(range[0])} to ${hzLabel(range[1])}, showing ${view.low} to ${view.high} dB. Curves are aligned ${alignText} to ${meet}.`}/>
          {dragging && <p>Drop TXT or CSV files</p>}
        </div>
        {message && <p className="graph-error" role="alert"><span>{message}</span> <button type="button" className="graph-text-button" onClick={() => setMessage("")}>Dismiss</button></p>}
        <div role="status" className="graph-warnings">
          {outside.length > 0 && <p className="graph-note">{several(outside, "goes", "go")} outside this view. <button type="button" className="graph-text-button" onClick={() => setLevels("auto")}>Bring into view</button></p>}
          {limited.length > 0 && <p className="graph-note">{several(limited, "passes", "pass")} the ±{GRAPH_LIMIT_DB} dB limit and {limited.length === 1 ? "is" : "are"} drawn flat there.</p>}
          {short && <p className="graph-note">A curve that doesn’t reach the alignment range is aligned by its nearest measured level.</p>}
        </div>
        {entries.length > 0 && <>
          <p className="graph-note">Levels at <b>{hzLabel(inspect)}</b>. Point at or tap the graph to read another frequency. The top curve is in front.{align.kind === "auto" && ` Curves are aligned ${alignText}.`}</p>
          <div className="graph-columns">{stack.filter(kind => shown.some(entry => entry.kind === kind)).map((kind, place) => <section key={kind} aria-label={COLUMN[kind]}>
            <div className="graph-column-head"><h2>{COLUMN[kind]}</h2>{place > 0 && <button type="button" className="graph-text-button" title={`Draws ${COLUMN[kind]} over the other curves`} onClick={() => { setStack([kind, ...stack.filter(other => other !== kind)]); setSpoken(`${COLUMN[kind]} in front`); }}>Bring to front</button>}</div>
            <ul className="graph-list">{shown.filter(entry => entry.kind === kind).map(row)}</ul></section>)}</div>
          <p className="graph-spoken" aria-live="polite">{spoken}</p></>}
      </section>
      <div className="graph-side">
        <section aria-labelledby="graph-add-title">
          <h2 id="graph-add-title">Add a curve</h2>
          <div className="shootout-content"><HeadphonePicker tuningSearch rows={saved} selectedId="" headphoneType={type} onType={next => setType(type === next ? null : next)} onSelect={id => { const row = saved.find(item => item.id === id); if (row) addHeadphone(row); }} onClear={() => {}} onImport={async entry => { if (full) throw Error(`The graph holds ${MAX_CURVES} curves. Remove one first.`); await importHeadphone(entry); }}/></div>
          <div className="shootout-content"><CurveSearch label="Search targets and saved EQs" groups={searchGroups} onPick={pick}/></div>
          <div role="status" className="graph-warnings">{waiting ? downloads.error ? <p className="graph-note">Couldn’t load this target. <button type="button" className="graph-text-button" onClick={downloads.retry}>Try again</button></p> : <p className="graph-note">Loading target…</p> : note && <p className="graph-note">{note}</p>}</div>
          {targetError && <p className="graph-note" role="status">Couldn’t load the shared targets. <button type="button" className="graph-text-button" onClick={() => setAttempt(value => value + 1)}>Try again</button></p>}
          <div className="graph-add graph-files"><Button disabled={full && !eqTarget} onClick={() => fileInput.current?.click()}>Open files</Button>
            <p className="graph-note">Or drop TXT or CSV curves and parametric EQs on the graph. They stay in this browser tab.</p>
            <input ref={fileInput} type="file" hidden multiple accept={GRAPH_FILE_TYPES} onChange={event => { void openFiles([...event.target.files ?? []]); event.target.value = ""; }}/></div>
          {full && <p className="graph-note" role="status">The graph holds {MAX_CURVES} curves. Remove one to add another.</p>}
        </section>
        <FitEq headphones={fitHeadphones} goals={fitGoals} chosen={eqTarget?.id ?? ""} onChoose={setEqOn} fitted={fittedEq} onFit={(id, source, fit: GraphFit) => putEq(id, fitEq(fit, source))}/>
      </div>
    </div>
  </main>;
}
