import { PERSONAL_AREA_TITLE } from "./personal-area";
import { fitSampleRate, validExportFitter, type FitterSettings } from "./fitter-settings";
import type { Point } from "./curves";
import type { PeqFilter } from "@/lib/autoeq";
import { peakBoost } from "@/lib/preference-finalize";
import type { ChannelMatch } from "./channel-balance";
import { safeChannelMatch } from "./channel-match-export";
import { isPresetQ, MAX_PRESET_Q, MIN_PRESET_Q, readEqLines } from "./peq-preset";

export type LibraryEq = {
  companionOrigin?:true;
  fitter?: FitterSettings;
  engine?: "peqdb" | "legacy" | "joint";
  engineVersion?: string; /** The rate the filters were fitted for. Missing on older EQs, which used 48 kHz. */
  sampleRate?: number;
  id: string;
  name: string;
  filters: PeqFilter[];
  preamp: number;
  source: string;
  measurementId?: string;
  headphone?: string;
  channelMatch?: ChannelMatch;
  createdAt?: number;
  updatedAt?: number;
  target?: { id?: string; name: string; points: Point[] }
};
export const LIBRARY_EQ_KEY = "target-lab-library-eqs-v1";
export const LIBRARY_EQ_FILTER_LIMIT = 40;
// Headroom depends only on the filters. Keep validation on every read, while
// avoiding the three-rate frequency sweep for unchanged presets and UI edits.
const headroomCache = new Map<string, number>();
const savedTime = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 8.64e15
  ? value
  : undefined;

export function libraryEqPreamp(filters: PeqFilter[], requestedPreamp: number) {
  if (!Number.isFinite(requestedPreamp) || requestedPreamp > 0 || requestedPreamp < -60) throw new Error("The EQ preamp is invalid.");
  // Recalculate headroom even for downloaded presets. An extra 1 dB protects against intersample peaks.
  const key = JSON.stringify(filters.map(f => [f.type ?? "PK", f.hz, f.gain, f.q]));
  let headroom = headroomCache.get(key);
  if (headroom === undefined) {
    headroom = -Math.ceil((Math.max(0, peakBoost(filters)) + 1.5) * 10) / 10;
    if (headroomCache.size >= 128) headroomCache.delete(headroomCache.keys().next().value!);
    headroomCache.set(key, headroom);
  }
  const preamp = Math.min(requestedPreamp, headroom);
  if (preamp < -60) throw new Error("These filters need more than 60 dB of headroom. Reduce their boosts before saving.");
  return preamp;
}

export function safeLibraryEq(value: LibraryEq): LibraryEq {
  if (!Array.isArray(value.filters) || value.filters.length < 1 || value.filters.length > LIBRARY_EQ_FILTER_LIMIT) {
    throw new Error(`This EQ needs 1–${LIBRARY_EQ_FILTER_LIMIT} peak or shelf filters.`);
  }
  if (value.filters.some(f => !["PK", "LSC", "HSC"].includes(f.type ?? "PK") || !Number.isFinite(f.hz) || f.hz < 20 || f.hz > 20000
    || !Number.isFinite(f.gain)
    || Math.abs(f.gain) > 24
    || !isPresetQ(f.q))) {
    throw new Error(
      `Each saved EQ filter needs a supported peak or shelf type, 20–20,000 Hz, −24 to +24 dB gain and Q ${MIN_PRESET_Q}–${MAX_PRESET_Q}.`
    );
  }
  const preamp = libraryEqPreamp(value.filters, value.preamp);
  return {
    ...(value.companionOrigin===true?{companionOrigin:true as const}:{}),
    ...(validExportFitter(value.fitter) ? {fitter:{...value.fitter}} : {}),
    ...(["peqdb", "legacy", "joint"].includes(value.engine ?? "")
      ? { engine: value.engine, engineVersion: String(value.engineVersion ?? "").slice(0, 160) }
      : {}),
    ...(value.sampleRate !== undefined && fitSampleRate(value) === value.sampleRate ? { sampleRate: value.sampleRate } : {}),
    id: String(value.id).slice(0, 100),
    name: String(value.name).slice(0, 100),
    source: String(value.source).slice(0, 100),
    filters: value.filters.map(f => ({ ...(f.type ? { type: f.type } : {}), hz: f.hz, gain: f.gain, q: f.q })), preamp,
    measurementId: value.measurementId ? String(value.measurementId).slice(0, 100) : undefined,
    headphone: value.headphone ? String(value.headphone).slice(0, 120) : undefined,
    channelMatch: value.channelMatch ? safeChannelMatch(value.channelMatch) : undefined,
    createdAt: savedTime(value.createdAt), updatedAt: savedTime(value.updatedAt),
    target: value.target && Array.isArray(value.target.points) && value.target.points.length >= 2 && value.target.points.length <= 2000
      && value.target.points.every((p, i, rows) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && p[0] >= 20
        && p[0] <= 20000
        && Math.abs(p[1]) <= 200
        && (!i || p[0] > rows[i - 1][0]))
      ? {
        id: String(value.target.id ?? "").slice(0,100),
        name: String(value.target.name).slice(0,100),
        points: value.target.points.map(([hz, db]) => [hz, db])
      }
      : undefined
    };
}

export function parseLibraryEq(text: string, name: string): LibraryEq {
  if (text.length > 100_000) throw new Error("The EQ file is too large.");
  const rows = readEqLines(text), sections = rows.filter(row => row.kind === "channel");
  if (sections.some(row => row.layout === "CH")) throw new Error(
    `This is a channel-match preset. Attach it to a headphone model in ${PERSONAL_AREA_TITLE} instead of importing it as a shared EQ.`
  );
  if (sections.some(row => row.sides.length === 1)) throw new Error(
    "This EQ has separate Left/Right settings. Use A/B EQs to test the complete stereo preset; Saved EQs currently use the same filters on both channels."
  );
  const filters: PeqFilter[] = [];
  let preamp = 0;
  let engine: LibraryEq["engine"], engineVersion: string | undefined, sampleRate: number | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const provenance = /^# Engine: (peqdb|legacy|joint) (.+)$/.exec(line);
    if (provenance) { engine = provenance[1] as LibraryEq["engine"]; engineVersion = provenance[2].slice(0, 160); }
    const rate = /^# Fitted for (\d+(?:\.\d+)?) kHz$/.exec(line);
    if (rate) sampleRate = Math.round(Number(rate[1]) * 1000);
  }
  for (const row of rows) {
    if (row.kind === "preamp") preamp += row.db;
    if (row.kind === "filter") {
      if (row.type === "PK" && row.q === undefined) throw new Error(`Line ${row.line}: Peak filters need a Q value.`);
      const { type, hz, gain, q = Math.SQRT1_2 } = row;
      filters.push({ type, hz, gain, q });
    }
    if (row.kind !== "other") continue;
    if (/^[-+\d.]+[\s,;\t]+[-+\d.]+/.test(row.text)) throw new Error(
      "This looks like a target or measurement curve. Upload EQ settings with Preamp and Filter lines instead."
    );
    throw new Error(
      `Line ${row.line}: Unsupported EQ setting. Choose a parametric TXT export with PK, LS/LSC or HS/HSC filters. GraphicEQ, convolution, includes and native .peace files are not supported.`
    );
  }
  if (!filters.length) throw new Error("No supported EQ filters were found in this TXT file.");
  return safeLibraryEq({ id: crypto.randomUUID(), name, source: "Uploaded TXT", engine, engineVersion, sampleRate, filters, preamp });
}

function storedPresets(): unknown[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(LIBRARY_EQ_KEY) || "[]");
    return Array.isArray(data) ? data.slice(0, 30) : [];
  } catch { return []; }
}

function appendPreset(rows: LibraryEq[], value: unknown) {
  try { rows.push(safeLibraryEq(value as LibraryEq)); } catch { /* Ignore damaged presets independently. */ }
}

// Writes and explicit imports always read a fresh, complete snapshot.
export function readLibraryEqs(): LibraryEq[] {
  const rows: LibraryEq[] = [];
  for (const value of storedPresets()) appendPreset(rows, value);
  return rows;
}

// Cold reads can require 30 headroom sweeps. Yield between batches and
// publish one complete list so a partial list cannot clear a selection.
export function loadLibraryEqs(ready: (rows: LibraryEq[]) => void) {
  const values = storedPresets(), rows: LibraryEq[] = [];
  let cursor = 0, timer: ReturnType<typeof setTimeout> | undefined;
  function step() {
    const start = Date.now();
    while (cursor < values.length) {
      appendPreset(rows, values[cursor++]);
      if (values.length > 2 && cursor < values.length && Date.now() - start >= 8 && typeof setTimeout !== "undefined") {
        timer = setTimeout(step, 0);
        return;
      }
    }
    ready(rows);
  }
  step();
  return () => { if (timer !== undefined) clearTimeout(timer); };
}

export function saveLibraryEq(eq: LibraryEq, { refuseIfFull = true } = {}) {
  const safe = safeLibraryEq(eq), rows = readLibraryEqs(), existing = rows.find(item => item.id === safe.id);
  if (refuseIfFull && !existing && rows.length >= 30) {
    throw new Error("You have 30 saved EQs. Remove one in My Collection before saving another.");
  }
  const now = Date.now();
  const next = [
    { ...safe, createdAt: existing ? existing.createdAt : safe.createdAt ?? now, updatedAt: now },
    ...rows.filter(item => item.id !== safe.id)
  ].slice(
    0,
    30
  );
  localStorage.setItem(LIBRARY_EQ_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event("library-eqs-changed"));
}

export function removeLibraryEq(id: string) {
  removeLibraryEqs([id]);
}

export function removeLibraryEqs(ids: readonly string[]) {
  if (!ids.length) return;
  const selected = new Set(ids);
  const rows: unknown = JSON.parse(localStorage.getItem(LIBRARY_EQ_KEY) || "[]");
  if (!Array.isArray(rows)) throw new Error("Saved EQs could not be read. Nothing was deleted.");
  // Deleting does not change surviving filters or their stored headroom. Read
  // the freshest collection once, preserve it exactly, and notify once.
  const next = rows.filter(row => !row || typeof row !== "object" || !selected.has(row.id));
  if (next.length === rows.length) return;
  localStorage.setItem(LIBRARY_EQ_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event("library-eqs-changed"));
}

export function measurementChannelMatch(measurement: ChannelMatch | undefined): ChannelMatch | undefined {
  if (!measurement) return;
  try { return safeChannelMatch(measurement); } catch { return; }
}
