"use client";

import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Eye, EyeDashed, EyeOff, GripVertical, SlidersHorizontal, X } from "lucide-react";
import HeadphonePicker, { type CatalogMeasurement } from "@/components/headphone-picker";
import { Button, Segmented, Select, Switch } from "@/components/kit";
import { isLocalAutoEqTarget } from "@/lib/autoeq-target-sources";
import { savedEqToBlindPreset } from "@/lib/blind-eq";
import { downloadLocalFile } from "@/lib/channel-match-export";
import type { Point } from "@/lib/curves";
import { LOUDNESS_NOTE, loudnessText, signedDb, type EarLoudness } from "@/lib/eq-loudness";
import { exportName, targetCreator } from "@/lib/export-label";
import { GRAPH_FILE_BYTES, GRAPH_FILE_TYPES, graphFileName, namesTarget, pairSides, readGraphFile } from "@/lib/graph-files";
import { colorName, drawnColor, hexFor } from "@/lib/graph-color";
import { graphDownload } from "@/lib/graph-download";
import { FADED, grey, pictureFile } from "@/lib/graph-image";
import type { GraphFit } from "@/lib/graph-fit";
import { addAverages, addCurves, attachEq, columnOf, curveNames, drawnPoints, eqHeadphone, eqInUse, fitEq, hasSides, joinSide, mainSide, MAX_CURVES, moveCurve, NEXT_VISIBILITY, ownPoints, presetEq, putBack, removeEq, savedEq, shownChannel, shownSides, SIDE_NAME, sideCurves, stacked, type Side, type Channel, type CurveColumn, type CurveKind, type GraphEntry, type GraphEq, type NewCurve, type Visibility } from "@/lib/graph-list";
import { keepGraph, loadGraph } from "@/lib/graph-session";
import { alignmentLevel, cleanCurve, GRAPH_CLOSE_SPAN_DB, GRAPH_HIGH_HZ, GRAPH_LEVEL_DB, GRAPH_LEVEL_MAX_DB, GRAPH_LEVEL_MIN_DB, GRAPH_LIMIT_DB, GRAPH_LOW_HZ, GRAPH_MIN_RATIO, GRAPH_OFFSET_DB, GRAPH_VIEW_HIGH_DB, GRAPH_VIEW_LOW_DB, graphRange, graphView, levelAt, outsideView, placeCurve, resolveAlign, type GraphAlign, type GraphFrequencies, type GraphLevels } from "@/lib/graph-view";
import { parseMeasurement, type HeadphoneMeasurement } from "@/lib/measurement";
import { loadLibraryEqs, type LibraryEq } from "@/lib/music-library-eq";
import { importCatalogEntry } from "@/lib/public-measurements";
import { targetCurveFile, type TargetCurve } from "@/lib/target-curve-file";
import { targetDisplayName } from "@/lib/target-labels";
import { loadTuningTargets, recommendedTuningTargets, tuningTargetOptions, type TuningTargetOption } from "@/lib/tuning-target-options";
import { useAutoEqSourceCurves } from "@/lib/use-autoeq-source-curves";
import ColorPicker from "./color-picker";
import CurveSearch from "./curve-search";
import { curveMeasurement, curveTarget, headphoneCurve, placeSetup } from "@/lib/graph-setup";
import { newSetup, setupSeen, shareSetup } from "@/lib/shared-setup";
import FitEq, { downloadFit, type FitCurve } from "./fit-eq";
import GraphPlot, { hzLabel, type PlotCurve } from "./graph-plot";
import "./graph-viewer.css";

// Line style says what a curve is, so curves can be told apart without color: headphones solid, targets long dashes, EQs dash-dot.
// When left and right are shown together, the right one has short dashes. Broken lines are a little heavier, to read as well as solid ones.
type Line = { dash?: string; /** The same pattern cut to fit a short sample. */ sample?: string; weight: number };
const LINES: Record<CurveKind | "right", Line> = {
  headphone: { weight: 2.25 }, target: { dash: "12 5", sample: "11.5 5", weight: 2.6 }, eq: { dash: "14 4 3 4", sample: "8.5 4 3 4", weight: 2.4 }, right: { dash: "4 4", sample: "4 4", weight: 2.4 },
};
const COLUMNS: { value: CurveColumn; label: string; empty: string }[] = [
  { value: "headphone", label: "Headphones", empty: "Add a headphone to compare it with a target." },
  { value: "target", label: "Targets", empty: "Add a target to compare it with a headphone." },
];
const SEEN: Record<Visibility, { name: string; Icon: typeof Eye }> = { full: { name: "shown", Icon: Eye }, faded: { name: "faded", Icon: EyeDashed }, hidden: { name: "hidden", Icon: EyeOff } };
const CHANNELS: { value: Channel; label: string }[] = [{ value: "both", label: "Left & right" }, { value: "average", label: "Average" }, { value: "left", label: "Left" }, { value: "right", label: "Right" }];
const signed = (value: number) => { const db = Math.round(value * 10) / 10; return `${db > 0 ? "+" : db < 0 ? "−" : ""}${Math.abs(db).toFixed(1)}`; };
/** The saved level of each side. Without both, nothing is known about the difference between them. */
/** An average is drawn heavier, so it stands out from the curves it was made from. */
const lineStyle = ({ kind, averageOf }: Pick<GraphEntry, "kind" | "averageOf">, side: Side, apart: boolean): Line => { const line = LINES[apart && side === "right" ? "right" : kind]; return averageOf ? { ...line, weight: line.weight + 1.25 } : line; };

/** A piece of a curve's line, which makes its row the graph's legend. */
function Sample({ entry, side = "average", apart = false, short = false }: { entry: GraphEntry; side?: Side; /** Left and right are drawn as two lines. */ apart?: boolean; /** Beside a level, where there is less room. */ short?: boolean }) {
  const line = lineStyle(entry, side, apart), width = short ? 20 : 28;
  return <svg width={width} height="10" aria-hidden="true" opacity={entry.visibility === "faded" ? FADED : undefined}><line x2={width} y1="5" y2="5" stroke={drawnColor(entry.color)} strokeWidth={line.weight} strokeDasharray={line.sample}/></svg>;
}

const eqLevel = (ears: EarLoudness, channel: Channel) => channel === "left" ? signedDb(ears[0]) : channel === "right" ? signedDb(ears[1]) : loudnessText(ears);
/** What an EQ does to the level: its preamp, and how much louder or quieter music ends up. */
function EqLevels({ eq, channel }: { eq: GraphEq; channel: Channel }) {
  const text = (ears: EarLoudness) => eqLevel(ears, channel), { loudness, mainLoudness: main } = eq;
  return <p className="graph-eq-levels"><span>Preamp <b>{text(eq.preamp)}</b></span>{loudness && <span>Loudness change <b>{text(loudness)}</b></span>}
    {loudness && main !== undefined && <span>Main EQ <b>{signedDb(main)}</b>, Channel Match <b>{text([loudness[0] - main, loudness[1] - main])}</b></span>}</p>;
}
/** What the saved picture says under a curve's name: whose measurement or target it is, and what its EQ does to the level. */
function pictureDetails(entry: GraphEntry) {
  const by = entry.by ? `Measured by ${entry.by}` : entry.target && targetCreator(entry.target) ? `By ${targetCreator(entry.target)}` : entry.averageOf?.join(", ");
  const eq = entry.kind === "eq" ? entry.eqs[0] : entry.kind === "headphone" ? eqInUse(entry) : undefined, level = (ears: EarLoudness) => eqLevel(ears, shownChannel(entry));
  return [by, eq && entry.kind === "headphone" && `EQ: ${eq.name}`, eq && `Preamp ${level(eq.preamp)}${eq.loudness ? `, loudness change about ${level(eq.loudness)}` : ""}`].filter((text): text is string => !!text);
}
/** The checkbox in a column's heading. It is half checked while only some of its rows are. */
function CheckAll({ label, rows, checked, onCheck }: { label: string; rows: string[]; checked: string[]; onCheck: (ids: string[], on: boolean) => void }) {
  const count = rows.filter(id => checked.includes(id)).length, all = count === rows.length;
  return <label className="graph-check" title={label}><input type="checkbox" checked={all} ref={node => { if (node) node.indeterminate = count > 0 && !all; }} onChange={() => onCheck(rows, !all)}/><span className="sr-only">{label}</span></label>;
}
const problem = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback;

function savedMeasurements(): HeadphoneMeasurement[] {
  try {
    const rows: unknown = JSON.parse(localStorage.getItem("target-lab-measurements") || "[]");
    return Array.isArray(rows) ? rows.flatMap(row => { try { return [parseMeasurement(row)]; } catch { return []; } }) : [];
  } catch { return []; }
}

/** How the graph is set up before anything is changed. */
const START = { align: { kind: "hz", hz: 1000 }, levels: "auto", frequencies: "full" } as const;
/** Curves that were just removed, and what went with them, for Undo. */
type Removed = { text: string; entries: GraphEntry[]; checked: string[]; baselineId: string; levels: GraphLevels; frequencies: GraphFrequencies };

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
  const [align, setAlign] = useState<GraphAlign>(START.align);
  const [level, setLevel] = useState(GRAPH_LEVEL_DB);
  const [levels, setLevels] = useState<GraphLevels>(START.levels), [frequencies, setFrequencies] = useState<GraphFrequencies>(START.frequencies);
  const [baselineId, setBaselineId] = useState("");
  // The frequency being read: where the pointer is, or the one that was clicked.
  const [held, setHeld] = useState(1000), [pointed, setPointed] = useState<number | null>(null), [active, setActive] = useState<string | null>(null);
  const [saved, setSaved] = useState<HeadphoneMeasurement[]>([]), [eqs, setEqs] = useState<LibraryEq[]>([]);
  const [type, setType] = useState<"ie" | "oe" | null>(null);
  // `waiting` is a target whose curve is still loading.
  const [targets, setTargets] = useState<TuningTargetOption[]>([]), [waiting, setWaiting] = useState(""), [note, setNote] = useState("");
  /** The headphone chosen for EQs. Empty means the one added last. */
  const [eqOn, setEqOn] = useState("");
  /** What EQs are matched to: the target chosen or added last. Empty means the first one. */
  const [goalId, setGoalId] = useState("");
  const [targetError, setTargetError] = useState(false), [attempt, setAttempt] = useState(0);
  // The column drawn over the other one. Within a column, the top row is drawn over the rows below it.
  const [front, setFront] = useState<CurveColumn>("target"), [dragged, setDragged] = useState(""), [spoken, setSpoken] = useState("");
  const [coloring, setColoring] = useState(""), [adjusting, setAdjusting] = useState("");
  const [message, setMessage] = useState(""), [dragging, setDragging] = useState(false);
  // Checked rows. With none checked, Average and Download take every curve that isn’t hidden.
  const [checked, setChecked] = useState<string[]>([]);
  // `ready` once a graph kept from earlier in this tab is back, or there was none. `kept` is false when the browser can't hold it.
  const [ready, setReady] = useState(false), [kept, setKept] = useState(true), [cleared, setCleared] = useState(false), [removed, setRemoved] = useState<Removed | null>(null);
  const fileInput = useRef<HTMLInputElement>(null), started = useRef(false), undo = useRef<HTMLButtonElement>(null);
  const downloads = useAutoEqSourceCurves([waiting]);

  function add(rows: NewCurve[], eqs: GraphEq[] = []) {
    setEntries(current => addCurves(current, rows, eqs, eqOn)); setRemoved(null);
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
    setSpoken(`${entry.name}: ${to + 1} of ${count}${to === 0 ? ", at the top" : to === count - 1 ? ", at the bottom" : ""}`);
    // A button that no longer applies, such as Bring forward at the top, hands its focus to the row's handle.
    if (focused) requestAnimationFrame(() => (document.getElementById(focused) ?? document.getElementById(`order-${entry.id}`))?.focus());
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
  // The button that was pressed is gone with its row, so Undo takes the focus.
  useEffect(() => { if (removed) undo.current?.focus({ preventScroll: true }); }, [removed]);
  /** Undo is offered until something else is added. */
  function remove(ids: string[], text: string) {
    setRemoved({ text, entries, checked, baselineId, levels, frequencies });
    setEntries(current => current.filter(entry => !ids.includes(entry.id))); setChecked(current => current.filter(id => !ids.includes(id)));
    if (ids.includes(baselineId)) chooseBaseline("");
    // A graph cleared before the starting targets arrive stays clear.
    if (ids.length === entries.length) { started.current = true; setCleared(true); setLevels(START.levels); setFrequencies(START.frequencies); }
    setActive(null); setMessage(""); setNote("");
  }
  function undoRemove() {
    if (!removed) return;
    setEntries(current => putBack(current, removed.entries)); setChecked(removed.checked); setBaselineId(removed.baselineId); setLevels(removed.levels); setFrequencies(removed.frequencies);
    setRemoved(null);
  }
  /** The graph as it was on the first visit: the two starting targets and the original settings. */
  function startOver() {
    setAlign(START.align); setLevel(GRAPH_LEVEL_DB); setLevels(START.levels); setFrequencies(START.frequencies); setBaselineId(""); setHeld(1000); setFront("target"); setChecked([]); setRemoved(null); setGoalId("");
    started.current = false; setCleared(false); setAttempt(value => value + 1);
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
  // Bring back the graph from earlier in this tab, even one that was cleared. The starting targets are only for a first visit.
  useEffect(() => {
    const graph = loadGraph();
    let live = true;
    if (graph) started.current = true;
    // Not on the next frame, which a page in the background doesn't get.
    queueMicrotask(() => {
      if (!live) return;
      // What was chosen in an EQ tool since this page was last open goes on the graph too.
      const chosen = newSetup("graph"), placed = chosen && placeSetup(graph?.entries ?? [], chosen);
      setupSeen("graph");
      if (graph) {
        setEntries(graph.entries); setGoalId(graph.goalId ?? ""); setAlign(graph.align); setLevel(graph.level); setLevels(graph.levels); setFrequencies(graph.frequencies); setBaselineId(graph.baselineId);
        setHeld(graph.held); setType(graph.type); setEqOn(graph.eqOn); setFront(graph.front); setChecked(graph.checked); setCleared(!graph.entries.length);
      }
      if (placed) {
        setEntries(placed.entries); setEqOn(placed.headphoneId ?? graph?.eqOn ?? "");
        if (placed.targetId) { started.current = true; setGoalId(placed.targetId); }
        else if (chosen.target) { started.current = true; setWaiting(chosen.target.id); }
        const news = [placed.added.length > 0 && `Added ${placed.added.join(" and ")}, chosen in ${chosen.from}.`, placed.left.length > 0 && `Couldn’t add ${placed.left.join(" and ")}: the graph is full.`].filter(Boolean).join(" ");
        if (news) setNote(news);
      }
      setReady(true);
    });
    return () => { live = false; };
  }, []);
  // Keep it a moment after each change, and as the page closes.
  useEffect(() => {
    if (!ready || !entries.length && !cleared) return;
    const keep = () => setKept(keepGraph({ entries, align, level, levels, frequencies, baselineId, held, type, eqOn, front, checked, goalId }));
    const timer = setTimeout(keep, 300);
    window.addEventListener("pagehide", keep);
    return () => { clearTimeout(timer); window.removeEventListener("pagehide", keep); };
  }, [ready, cleared, entries, align, level, levels, frequencies, baselineId, held, type, eqOn, front, checked, goalId]);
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
      setEntries(current => addCurves(current, familiar.map(row => ({ kind: "target", name: row.name, points: row.points, source: `target:${row.id}`, target: row }))));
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
    add([headphoneCurve(row)]);
    setMessage("");
  }
  async function importHeadphone(entry: CatalogMeasurement) { addHeadphone(await importCatalogEntry(entry)); }
  function addSavedEq(id: string) {
    const eq = eqs.find(row => row.id === id);
    if (!eq || !eqTarget && noRoom(eq.name)) return;
    try {
      add([], [savedEq(savedEqToBlindPreset(eq), eq, `eq:${id}`)]);
      setMessage(""); setNote(eqTarget ? `${eq.name} is on ${eqTarget.name}.` : `Added ${eq.name}.`);
    } catch (cause) { setMessage(problem(cause, "Couldn’t open that EQ.")); }
  }
  async function openFiles(files: File[]) {
    const curves: { name: string; points: Point[] }[] = [], opened: GraphEq[] = [], problems: string[] = [];
    for (const file of files.slice(0, MAX_CURVES)) {
      try {
        // Checked here too, so a very large file is never read into memory.
        if (file.size > GRAPH_FILE_BYTES) throw Error("The file is over 4 MB.");
        const read = readGraphFile(file.name, new Uint8Array(await file.arrayBuffer()));
        if (read.kind === "eq") opened.push(presetEq(read.preset, `file:${crypto.randomUUID()}`));
        else curves.push(read);
      } catch (cause) { problems.push(`${graphFileName(file.name)}: ${problem(cause, "Couldn’t read this file.")}`); }
    }
    const single = ({ name, points }: typeof curves[number]): NewCurve => ({ id: crypto.randomUUID(), kind: namesTarget(name) ? "target" : "headphone", name, points, opened: true });
    const rows = pairSides(curves).flatMap((row): NewCurve[] => {
      if ("file" in row) return [single(row.file)];
      const channels = sideCurves(row.left.points, row.right.points);
      // Two sides with no range in common can't be one headphone.
      return channels.average.length < 2 ? [single(row.left), single(row.right)] : [{ ...single({ name: row.name, points: channels.average }), channels, channel: "both" }];
    });
    if (files.length > MAX_CURVES) problems.push(`Only the first ${MAX_CURVES} files were opened.`);
    // Left and right can be opened one after the other: the second joins the first and takes no room of its own.
    const sides = rows.flatMap(row => joinSide(entries, row)?.joined.name ?? []);
    if (entries.length + rows.length - sides.length > MAX_CURVES) problems.push(`The graph holds ${MAX_CURVES} curves. Remove some to add the rest.`);
    const host = opened.length > 0 && addCurves(entries, rows, opened, eqOn).find(entry => entry.kind === "headphone" && entry.eqs.includes(opened[0]))?.name;
    setNote(!host ? sides.map(name => `${name} now has its left and right sides.`).join(" ") : opened.length === 1 ? `${opened[0].name} is on ${host}.` : `${opened.length} EQs are on ${host}. Choose one in its row.`);
    add(rows, opened); setMessage(problems.join("\n"));
    const target = rows.findLast(row => row.kind === "target");
    if (target?.id && entries.length < MAX_CURVES) chooseGoal({ ...target, id: target.id });
  }

  const eqTarget = eqHeadphone(entries, eqOn);
  // The headphone EQs go on here is the one the EQ tools open with. What came back with the graph isn’t a new choice.
  const shared = useRef<string | null>(null), using = eqTarget && `${eqTarget.id}/${eqTarget.channels ? "sides" : ""}/${eqTarget.measured ? "" : type}`;
  const share = useEffectEvent(() => { const headphone = eqTarget && curveMeasurement(eqTarget, type ?? "ie"); if (headphone) shareSetup("graph", { headphone }); });
  useEffect(() => {
    if (!ready || shared.current === (using ?? "")) return;
    const first = shared.current === null;
    shared.current = using ?? "";
    if (!first) share();
  }, [ready, using]);
  function chooseGoal(entry: Parameters<typeof curveTarget>[0]) {
    setGoalId(entry.id);
    const target = curveTarget(entry);
    if (target) shareSetup("graph", { target });
  }
  const onGraph = (source: string) => entries.some(entry => entry.source === source);
  const waitingTarget = targets.find(row => row.id === waiting), loaded = waitingTarget && downloads.resolve(waitingTarget);
  function addTarget(row: TuningTargetOption) {
    setWaiting("");
    if (noRoom(row.name)) return;
    const id = crypto.randomUUID();
    add([{ id, kind: "target", name: row.name, points: row.points, source: `target:${row.id}`, target: row }]);
    setGoalId(id); shareSetup("graph", { target: row });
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
  // The listener's own EQs and targets come first, so they are not lost below the site's long list.
  const own = (row: TuningTargetOption) => !!row.privateCopy || row.points.length > 1 && isLocalAutoEqTarget(row.id);
  const targetRow = (row: TuningTargetOption) => ({ id: `target:${row.id}`, name: row.name, detail: own(row) ? "Your target" : row.creator, added: onGraph(`target:${row.id}`) });
  const searchGroups = [
    { title: "Yours", rows: [...eqs.map(eq => ({ id: `eq:${eq.id}`, name: eq.name, detail: eqTarget ? `Saved EQ, goes on ${eqTarget.name}` : "Saved EQ", added: !!eqTarget && eqTarget.eqs.some(row => row.source === `eq:${eq.id}`) || onGraph(`eq:${eq.id}`) })), ...targets.filter(own).map(targetRow)] },
    { title: "Targets", rows: targets.filter(row => !own(row)).map(targetRow) },
  ];

  // Front to back, with the names used everywhere and what each one draws.
  const shown = useMemo(() => {
    const names = curveNames(entries);
    return stacked(entries, front).map(entry => {
      const title = names.get(entry.id)!, name = (side: Side) => `${title}${SIDE_NAME[side] && ` (${SIDE_NAME[side]})`}${entry.kind === "headphone" && eqInUse(entry) ? " with EQ" : ""}`;
      return { ...entry, title, label: name(mainSide(entry)), response: drawnPoints(entry), lines: shownSides(entry).map(side => ({ side, name: name(side), points: drawnPoints(entry, side) })) };
    });
  }, [entries, front]);
  const baseline = shown.find(entry => entry.id === baselineId);
  // Auto lines up what is on the graph, so hiding a curve takes it out of the match.
  const fixed = useMemo(() => resolveAlign(align, shown.filter(entry => entry.visibility !== "hidden" || entry.id === baselineId).map(entry => entry.response)), [align, shown, baselineId]);
  const curves = useMemo(() => shown.filter(entry => entry.visibility !== "hidden").flatMap(entry => {
    // Left and right move as one, so the difference between them stays as measured.
    const together = entry.lines.length > 1 ? entry.lines.reduce((sum, line) => sum + alignmentLevel(cleanCurve(line.points), fixed), 0) / entry.lines.length : undefined;
    return entry.lines.map((line): PlotCurve => ({
      ...placeCurve(line.points, fixed, entry.offset, baseline?.response, level, together), id: `${entry.id}:${line.side}`, row: entry.id, side: line.side, name: line.name, faded: entry.visibility === "faded",
      color: drawnColor(entry.color), line: lineStyle(entry, line.side, together !== undefined),
    }));
  }), [shown, fixed, baseline, level]);
  const centre = baseline ? 0 : level;
  const range = useMemo(() => graphRange(curves, frequencies), [curves, frequencies]);
  const view = useMemo(() => graphView(curves, levels, centre, range), [curves, levels, centre, range]);
  const inspect = Math.min(range[1], Math.max(range[0], pointed ?? held));
  const outside = curves.filter(curve => outsideView(curve, view, range)), limited = curves.filter(curve => curve.limited);
  const alignX: [number, number] = fixed.kind === "hz" ? [fixed.hz, fixed.hz] : [Math.min(fixed.from, fixed.to), Math.max(fixed.from, fixed.to)];
  const alignText = fixed.kind === "hz" ? `at ${hzLabel(fixed.hz)}` : `by average level from ${hzLabel(alignX[0])} to ${hzLabel(alignX[1])}`;
  const meet = baseline ? `${centre} dB, relative to ${baseline.label}` : `${centre} dB`;
  /** A row's level where the graph is being read. Left and right each show their own line. */
  const reading = (entry: typeof shown[number]) => {
    const lines = curves.filter(curve => curve.row === entry.id), levels = lines.map(({ points }) => !points.length || inspect < points[0][0] || inspect > points[points.length - 1][0] ? null : levelAt(points, inspect));
    const text = (db: number | null) => db === null ? "no data" : baseline ? signed(db) : db.toFixed(1);
    if (levels.every(db => db === null)) return "no data";
    if (levels.length < 2) return `${text(levels[0])} dB`;
    return entry.lines.map((line, i) => <span key={line.side} className="graph-side-level"><Sample entry={entry} side={line.side} apart short/>{line.side === "left" ? "L" : "R"} {text(levels[i])}{i === levels.length - 1 && " dB"}</span>);
  };
  const short = entries.length > 0 && shown.some(entry => entry.visibility !== "hidden" && entry.response.length > 1 && (alignX[0] < entry.response[0][0] || alignX[1] > entry.response[entry.response.length - 1][0]));
  // Every EQ on any headphone, so one can be used on another too.
  const knownEqs = shown.flatMap(entry => entry.kind === "headphone" ? entry.eqs : []).filter((eq, index, all) => all.findIndex(other => other.source === eq.source) === index);

  // Fit EQ works from the headphone as measured, and matches it to a target or to another headphone as drawn.
  const fitHeadphones = shown.filter(entry => entry.kind === "headphone").map((entry): FitCurve => {
    const side = entry.channels ? mainSide(entry) : "average";
    return { id: entry.id, key: `${entry.id}/${side}`, name: entry.title, target: false, side: SIDE_NAME[side] || undefined, points: ownPoints(entry, side) };
  });
  // In the order they were added, so moving a curve in the list doesn’t change what an EQ is fitted to.
  const fitGoals = shown.filter(entry => entry.kind !== "eq").sort((a, b) => a.order - b.order).map((entry): FitCurve => ({ id: entry.id, key: `${entry.id}/${mainSide(entry)}/${eqInUse(entry)?.id ?? ""}`, name: entry.label, target: entry.kind === "target", points: entry.response }));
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

  const drawn = shown.filter(entry => entry.visibility !== "hidden"), ranks = new Map(drawn.map((entry, index) => [entry.id, index + 1])), bothColumns = COLUMNS.every(({ value }) => entries.some(entry => columnOf(entry.kind) === value));
  // An EQ added before any headphone is drawn on its own, in the headphones' place.
  const columns = COLUMNS.map(column => column.value === "headphone" && entries.some(entry => entry.kind === "eq") ? { ...column, label: "EQs" } : column);
  function saveTarget(target: TargetCurve) {
    const file = targetCurveFile(target, "txt");
    downloadLocalFile(file.filename, file.text, file.mime);
  }

  const picked = shown.filter(entry => checked.includes(entry.id)), chosen = picked.length ? picked : drawn, count = picked.length || "all";
  const check = (ids: string[], on: boolean) => setChecked(current => [...current.filter(id => !ids.includes(id)), ...(on ? ids : [])]);
  function averageChosen() {
    // Averages are left out of "all", so pressing it twice doesn’t average an average.
    const made = addAverages(entries, (picked.length ? picked : drawn.filter(entry => !entry.averageOf)).map(entry => entry.id), fixed);
    setMessage(made.problem ?? "");
    if (!made.added.length) return;
    setEntries(made.entries); setChecked([]); setRemoved(null); setSpoken(`Added ${made.added.join(" and ")}`);
  }
  function downloadChosen() {
    const file = graphDownload(chosen.map(entry => ({ entry, title: entry.title })));
    if (!file) return;
    downloadLocalFile(file.filename, file.contents, file.mime);
    setMessage(""); setSpoken(file.count === 1 ? "Downloaded 1 file" : `Downloaded ${file.count} files in one ZIP`);
  }
  /** The graph as it is now, without the reading line, in the colors of the current theme. */
  async function saveImage() {
    const page = document.querySelector(".graph-page")!, style = getComputedStyle(page), theme = document.documentElement.dataset.siteTheme, own = (name: string) => style.getPropertyValue(name).trim();
    const line = (entry: typeof shown[number], side: Side, apart: boolean) => { const hex = hexFor(entry.color, theme === "light"); return { ...lineStyle(entry, side, apart), color: theme === "mono" ? grey(hex) : hex, faded: entry.visibility === "faded" }; };
    try {
      const image = await pictureFile({
        curves: curves.map(curve => { const entry = shown.find(row => row.id === curve.row)!, apart = entry.lines.length > 1; return { points: curve.points, line: line(entry, curve.side, apart) }; }),
        view, range, unit: baseline ? "dB difference" : "dB", site: "yinyangeq.com", caption: `Aligned ${alignText} to ${meet}.`, font: style.fontFamily,
        colors: { background: own("--yy-bg"), text: own("--yy-text"), dim: own("--yy-text-dim"), grid: own("--yy-line") },
        groups: columns.map(({ value, label }) => ({ label, rows: drawn.filter(entry => columnOf(entry.kind) === value).map(entry => ({
          rank: ranks.get(entry.id)!, name: entry.lines.length > 1 ? entry.title : entry.label, details: pictureDetails(entry),
          samples: entry.lines.map(({ side }) => ({ line: line(entry, side, entry.lines.length > 1), label: side === "left" ? "L" : "R" })) })) })),
      });
      downloadLocalFile(exportName({ part: "curve", kind: "Graph" }, "png"), image, "image/png");
      setMessage(""); setSpoken("Saved the graph as an image");
    } catch { setMessage("Couldn’t make the image. Try again."); }
  }

  const several = (rows: PlotCurve[], one: string, many: string) => rows.length === 1 ? `${rows[0].name} ${one}` : `${rows.length} curves ${many}`;

  function row(entry: typeof shown[number], index: number, column: typeof shown) {
    const open = adjusting === entry.id, chosenEq = entry.eqs.find(row => row.id === entry.eqId), eq = entry.kind === "headphone" ? chosenEq : undefined, channel = shownChannel(entry), sight = NEXT_VISIBILITY[entry.visibility], Seen = SEEN[entry.visibility].Icon;
    const otherEqs = entry.kind === "headphone" ? knownEqs.filter(other => !entry.eqs.some(row => row.source === other.source)) : [];
    return <li key={entry.id} data-curve={entry.id} data-hidden={entry.visibility === "hidden" || undefined} data-dragged={dragged === entry.id || undefined} data-movable={column.length > 1 || undefined} onPointerDown={event => drag(event, entry.id)} onPointerEnter={() => { if (!dragged) setActive(entry.id); }} onPointerLeave={() => { if (!dragged) setActive(null); }} onFocus={() => setActive(entry.id)} onBlur={() => setActive(null)}>
      <div className="graph-row">
        <label className="graph-check" title="Select"><input type="checkbox" checked={checked.includes(entry.id)} onChange={event => check([entry.id], event.target.checked)}/><span className="sr-only">Select {entry.title}</span></label>
        {column.length > 1 && <button type="button" id={`order-${entry.id}`} className="graph-icon graph-grip" title="Drag up to bring this curve forward" aria-label={`Reorder ${entry.title}, ${index + 1} of ${column.length}. Use the up and down arrow keys.`}
          onKeyDown={event => { const by = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0; if (by) { event.preventDefault(); step(entry, index + by, column.length); } }}><GripVertical size={16}/></button>}
        {drawn.length > 1 && <span className="graph-rank" aria-hidden="true">{ranks.get(entry.id)}</span>}
        <button type="button" id={`color-${entry.id}`} data-color-button="" className="graph-icon" title="Change color" aria-label={`Color of ${entry.label}: ${colorName(entry.color)}`} aria-haspopup="dialog" aria-expanded={coloring === entry.id} onClick={() => setColoring(coloring === entry.id ? "" : entry.id)}>
          <Sample entry={entry}/></button>
        <span className="graph-label"><span className="graph-name">{entry.title}{ranks.has(entry.id) && drawn.length > 1 && <span className="sr-only">, number {ranks.get(entry.id)} from the front</span>}</span>
          {entry.visibility !== "hidden" && <span className="graph-level">{reading(entry)}</span>}</span>
        <span className="graph-actions">
          {hasSides(entry) && <Select aria-label={`Sides shown for ${entry.title}`} value={channel} onChange={event => change(entry.id, { channel: event.target.value as Channel })}>{CHANNELS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</Select>}
          {entry.kind === "target" && entry.target && <button type="button" className="graph-text-button" aria-label={`Download ${entry.title}`} title="Downloads the target curve as a TXT file" onClick={() => saveTarget(entry.target!)}>Download</button>}
          <button type="button" className="graph-icon" aria-label={`Adjust ${entry.label}`} title="Adjust" aria-expanded={open} onClick={() => setAdjusting(open ? "" : entry.id)}><SlidersHorizontal size={16}/></button>
          <button type="button" className="graph-icon" aria-label={`${sight.action} ${entry.label}`} title={sight.action} onClick={() => { change(entry.id, { visibility: sight.to }); setSpoken(`${entry.label}: ${SEEN[sight.to].name}`); }}><Seen size={16}/></button>
          <button type="button" className="graph-icon" aria-label={`Remove ${entry.label}`} title="Remove" onClick={() => remove([entry.id], `Removed ${entry.title}.`)}><X size={16}/></button></span>
      </div>
      {chosenEq && <div className="graph-eq">
        {eq && <span className="graph-eq-name"><Switch label={`EQ on ${entry.title}`} checked={entry.eqOn} onChange={on => change(entry.id, { eqOn: on })}/><b>EQ</b>
          {entry.eqs.length > 1 ? <Select aria-label={`EQ for ${entry.title}`} value={eq.id} onChange={event => change(entry.id, { eqId: event.target.value, eqOn: true })}>{entry.eqs.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</Select> : <span className="graph-name">{eq.name}</span>}</span>}
        <div className="graph-eq-figures"><EqLevels eq={chosenEq} channel={channel}/>
          {eq && <span className="graph-actions">{eq.fit && <button type="button" className="graph-text-button" aria-label={`Download EQ for ${entry.title}`} onClick={() => downloadFit(eq.fit!)}>Download</button>}
            <button type="button" className="graph-icon" aria-label={`Remove EQ ${eq.name} from ${entry.title}`} title="Remove EQ" onClick={() => setEntries(current => current.map(row => row.id === entry.id ? removeEq(row, eq.id) : row))}><X size={16}/></button></span>}</div>
      </div>}
      {coloring === entry.id && <ColorPicker name={entry.label} color={entry.color} onChange={next => change(entry.id, { color: next })} onClose={refocus => { setColoring(""); if (refocus) document.getElementById(`color-${entry.id}`)?.focus(); }}/>}
      {open && <div className="graph-tools">
        <label>Move <NumberField label={`Move ${entry.label} up or down`} value={entry.offset} min={-GRAPH_OFFSET_DB} max={GRAPH_OFFSET_DB} step={0.5} unit="dB" onChange={offset => change(entry.id, { offset })}/></label>
        {entry.offset !== 0 ? <button type="button" className="graph-text-button" onClick={() => change(entry.id, { offset: 0 })}>Reset</button>
          : <button type="button" className="graph-text-button" title="Moves this curve to the alignment level at the frequency you are reading" onClick={() => matchHere(entry.id)}>Match at {hzLabel(inspect)}</button>}
        {entry.opened && <Select aria-label={`What ${entry.title} is`} value={entry.kind} onChange={event => change(entry.id, { kind: event.target.value as CurveKind, eqOn: false })}><option value="headphone">Headphone</option><option value="target">Target</option></Select>}
        {otherEqs.length > 0 && <Select aria-label={`Use an EQ from another headphone on ${entry.title}`} value="" onChange={event => { const other = otherEqs.find(row => row.id === event.target.value); if (other) putEq(entry.id, other); }}><option value="">Use an EQ</option>{otherEqs.map(other => <option key={other.id} value={other.id}>{other.name}</option>)}</Select>}
        {index > 0 && <button type="button" id={`forward-${entry.id}`} className="graph-text-button" onClick={() => step(entry, index - 1, column.length)}>Bring forward</button>}
        {index < column.length - 1 && <button type="button" id={`back-${entry.id}`} className="graph-text-button" onClick={() => step(entry, index + 1, column.length)}>Send back</button>}
      </div>}
    </li>;
  }

  return <main className="graph-page" data-moving={!!dragged || undefined}>
    <header><h1>Graph Viewer</h1><p>Overlay headphones, targets and EQs, line them up anywhere, and fit an EQ.</p><a className="graph-text-button" href="#graph-add">Add a curve</a></header>
    <div className="graph-body">
      <section className="graph-main" aria-label="Graph">
        <div className="graph-controls" role="group" aria-label="Alignment">
          <Segmented label="Align curves" value={align.kind} options={[{ value: "hz", label: "Align at" }, { value: "range", label: "Average" }, { value: "auto", label: "Auto-align" }]}
            onChange={kind => { setAlign(kind === "hz" ? { kind, hz: 1000 } : kind === "range" ? { kind, from: 250, to: 2500 } : { kind }); if (kind === "auto" && typeof levels !== "string") setLevels("auto"); }}/>
          {align.kind === "hz" && <NumberField label="Align at" value={Math.round(align.hz)} min={GRAPH_LOW_HZ} max={GRAPH_HIGH_HZ} step={10} unit="Hz" onChange={hz => setAlign({ kind: "hz", hz })}/>}
          {align.kind === "range" && <span className="graph-pair"><NumberField label="Average from" value={Math.round(align.from)} min={GRAPH_LOW_HZ} max={GRAPH_HIGH_HZ} step={10} unit="Hz" first onChange={from => setAlign({ ...align, from })}/><span>to</span><NumberField label="Average to" value={Math.round(align.to)} min={GRAPH_LOW_HZ} max={GRAPH_HIGH_HZ} step={10} unit="Hz" onChange={to => setAlign({ ...align, to })}/></span>}
          {!baseline && <span className="graph-pair"><span>{align.kind === "hz" ? "to" : "at"}</span><NumberField label="Level the curves meet at" value={level} min={GRAPH_LEVEL_MIN_DB} max={GRAPH_LEVEL_MAX_DB} step={1} unit="dB" onChange={setLevel}/></span>}
          {entries.length > 1 && <Select aria-label="Levels, or differences from one curve" value={baselineId} onChange={event => chooseBaseline(event.target.value)}>
            <option value="">Show levels</option><optgroup label="Show differences">{shown.map(entry => <option key={entry.id} value={entry.id}>Relative to {entry.label}</option>)}</optgroup></Select>}
        </div>
        <div className="graph-drop" data-dragging={dragging || undefined}
          onDragOver={event => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDragging(true); } }}
          onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
          onDrop={event => { event.preventDefault(); setDragging(false); if (event.dataTransfer.files.length) void openFiles([...event.dataTransfer.files]); }}>
          <GraphPlot curves={curves} view={view} range={range} active={active} inspect={inspect} onPoint={setPointed} onHold={hz => { setPointed(null); setHeld(hz); }} alignX={alignX} unit={baseline ? "dB difference" : "dB"}
            label={`${curves.length ? curves.map(curve => curve.name).join("; ") : "Empty graph"}. Level in decibels from ${hzLabel(range[0])} to ${hzLabel(range[1])}, showing ${view.low} to ${view.high} dB. Curves are aligned ${alignText} to ${meet}.`}/>
          {dragging && <p>Drop TXT or CSV files</p>}
        </div>
        {/* On a phone the lists are too far below the graph to serve as its key. */}
        {drawn.length > 1 && <ol className="graph-key" aria-label="Curves from front to back">{drawn.map((entry, index) => <li key={entry.id}><b>{index + 1}</b>
          {entry.lines.length > 1 ? <><span>{entry.title}</span>{entry.lines.map(line => <span key={line.side} className="graph-side-level"><Sample entry={entry} side={line.side} apart short/>{line.side === "left" ? "L" : "R"}</span>)}</>
            : <><Sample entry={entry}/><span>{entry.label}</span></>}</li>)}</ol>}
        <div className="graph-controls" role="group" aria-label="Part of the graph shown">
          <span className="graph-pair" data-axis="db"><NumberField label="Lowest level shown" value={whole(view.low)} min={GRAPH_VIEW_LOW_DB} max={whole(view.high - GRAPH_CLOSE_SPAN_DB)} step={1} unit="dB" first onChange={low => setLevels([low, view.high])}/><span>to</span>
            <NumberField label="Highest level shown" value={whole(view.high)} min={whole(view.low + GRAPH_CLOSE_SPAN_DB)} max={GRAPH_VIEW_HIGH_DB} step={1} unit="dB" onChange={high => setLevels([view.low, high])}/>
            <Button onClick={fitLevels} title="Fits the levels to the curves (Y axis)">Fit dB</Button></span>
          <span className="graph-pair" data-axis="hz"><NumberField label="Lowest frequency shown" value={Math.round(range[0])} min={GRAPH_LOW_HZ} max={Math.floor(range[1] / GRAPH_MIN_RATIO)} step={10} unit="Hz" first onChange={low => setFrequencies([low, range[1]])}/><span>to</span>
            <NumberField label="Highest frequency shown" value={Math.round(range[1])} min={Math.ceil(range[0] * GRAPH_MIN_RATIO)} max={GRAPH_HIGH_HZ} step={10} unit="Hz" onChange={high => setFrequencies([range[0], high])}/>
            <Button onClick={fitFrequencies} title="Fits the frequencies to the curves (X axis)">Fit Hz</Button></span>
          <span className="graph-pair graph-fit">
            <Button onClick={() => { fitLevels(); fitFrequencies(); }} title="Fits both axes to the curves">Fit both</Button>
            <Button weight="quiet" disabled={!moved} title="Shows 20 Hz to 20 kHz with every curve in view. The curves stay." onClick={() => { setLevels(START.levels); setFrequencies(START.frequencies); }}>Reset view</Button>
          </span>
          {entries.length > 0 && <span className="graph-bulk" role="group" aria-label="Curves on the graph">
            {chosen.length > 0 && <><button type="button" className="graph-text-button" title={picked.length ? "Averages the selected curves" : "Averages the headphones, and the targets, that aren’t hidden"} onClick={averageChosen}>Average {count}</button>
            <button type="button" className="graph-text-button" title={picked.length ? "Downloads the selected curves" : "Downloads every curve that isn’t hidden"} onClick={downloadChosen}>Download {count}</button></>}
            {drawn.length > 0 && <button type="button" className="graph-text-button" title="Saves the graph as a PNG with a legend" onClick={() => void saveImage()}>Save image</button>}
            {picked.length ? <button type="button" className="graph-text-button" title="Takes the selected curves off the graph" onClick={() => remove(picked.map(entry => entry.id), picked.length === 1 ? `Removed ${picked[0].title}.` : `Removed ${picked.length} curves.`)}>Remove {count}</button>
              : <button type="button" className="graph-text-button" title="Takes every curve off the graph" onClick={() => remove(entries.map(entry => entry.id), "Cleared the graph.")}>Clear<span className="sr-only"> graph</span></button>}
          </span>}
        </div>
        {message && <p className="graph-error" role="alert"><span>{message}</span> <button type="button" className="graph-text-button" onClick={() => setMessage("")}>Dismiss</button></p>}
        <div role="status" className="graph-warnings">
          {removed && <p className="graph-note">{removed.text} <button ref={undo} type="button" className="graph-text-button" onClick={undoRemove}>Undo</button></p>}
          {cleared && !entries.length && <p className="graph-note">Add a curve, or go back to the two starting targets. <button type="button" className="graph-text-button" onClick={startOver}>Start over</button></p>}
          {!kept && <p className="graph-note">This browser has no room to keep the graph, so it will be gone when you leave this page.</p>}
          {outside.length > 0 && <p className="graph-note">{several(outside, "goes", "go")} outside this view. <button type="button" className="graph-text-button" onClick={() => setLevels("auto")}>Bring into view</button></p>}
          {limited.length > 0 && <p className="graph-note">{several(limited, "passes", "pass")} the ±{GRAPH_LIMIT_DB} dB limit and {limited.length === 1 ? "is" : "are"} drawn flat there.</p>}
          {short && <p className="graph-note">A curve that doesn’t reach the alignment range is aligned by its nearest measured level.</p>}
        </div>
        {entries.length > 0 && <>
          <div className="graph-columns">
            {columns.map(({ value, label, empty }) => { const rows = shown.filter(entry => columnOf(entry.kind) === value); return <section key={value} aria-label={label}>
              <div className="graph-column-head">{rows.length > 0 && <CheckAll label={`Select all ${label === "EQs" ? label : label.toLowerCase()}`} rows={rows.map(entry => entry.id)} checked={checked} onCheck={check}/>}<h2>{label}</h2>
                {bothColumns && <label className="graph-front" title={`Draws the ${label === "EQs" ? label : label.toLowerCase()} over the other column`}><input type="radio" name="graph-front" checked={front === value} onChange={() => { setFront(value); setSpoken(`${label} in front`); }}/><span className="sr-only">{label} </span>In front</label>}</div>
              {rows.length ? <ul className="graph-list">{rows.map(row)}</ul> : <p className="graph-note graph-column-empty">{empty}</p>}</section>; })}</div>
          <p className="graph-note">Levels at <b>{hzLabel(inspect)}</b>. Point at or tap the graph to read another frequency.{entries.length > 1 && " Curves are numbered from the front. Drag one higher in its list to bring it forward."}{align.kind === "auto" && ` Curves are aligned ${alignText}.`}</p>
          {shown.some(entry => entry.eqs.some(eq => eq.loudness)) && <p className="graph-note">{LOUDNESS_NOTE}</p>}
          <p className="graph-spoken" aria-live="polite">{spoken}</p></>}
      </section>
      <div className="graph-side">
        <section id="graph-add" aria-labelledby="graph-add-title">
          <h2 id="graph-add-title">Add a curve</h2>
          <div className="shootout-content"><HeadphonePicker tuningSearch rows={saved} selectedId="" headphoneType={type} onType={next => setType(type === next ? null : next)} onSelect={id => { const row = saved.find(item => item.id === id); if (row) addHeadphone(row); }} onClear={() => {}} onImport={async entry => { if (full) throw Error(`The graph holds ${MAX_CURVES} curves. Remove one first.`); await importHeadphone(entry); }}/></div>
          <div className="shootout-content"><CurveSearch label="Search targets and saved EQs" groups={searchGroups} onPick={pick}/></div>
          <div role="status" className="graph-warnings">{waiting ? downloads.error ? <p className="graph-note">Couldn’t load this target. <button type="button" className="graph-text-button" onClick={downloads.retry}>Try again</button></p> : <p className="graph-note">Loading target…</p> : note && <p className="graph-note">{note}</p>}</div>
          {targetError && <p className="graph-note" role="status">Couldn’t load the shared targets. <button type="button" className="graph-text-button" onClick={() => setAttempt(value => value + 1)}>Try again</button></p>}
          <div className="graph-add graph-files"><Button disabled={full && !eqTarget} onClick={() => fileInput.current?.click()}>Open files</Button>
            <p className="graph-note">Or drop TXT or CSV curves and parametric EQs on the graph. They stay in this browser tab until you close it, and the EQ tools can use them there too.</p>
            <input ref={fileInput} type="file" hidden multiple accept={GRAPH_FILE_TYPES} onChange={event => { void openFiles([...event.target.files ?? []]); event.target.value = ""; }}/></div>
          {full && <p className="graph-note" role="status">The graph holds {MAX_CURVES} curves. Remove one to add another.</p>}
        </section>
        <FitEq headphones={fitHeadphones} goals={fitGoals} chosen={eqTarget?.id ?? ""} onChoose={setEqOn} goalId={goalId} onGoal={id => { const entry = entries.find(row => row.id === id); if (entry) chooseGoal(entry); }} fitted={fittedEq} onFit={(id, source, fit: GraphFit) => putEq(id, fitEq(fit, source))}/>
      </div>
    </div>
  </main>;
}
