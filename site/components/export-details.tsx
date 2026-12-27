"use client";
import { useState, type ReactNode } from "react";

/** The large part of an export, read when it is opened. */
type ExportFile = { contents: string; settings: string; curve: string; filters: string | null };

function ExportCurvePreview({ curve }: { curve: string }) {
  let points: [number, number][] = [];
  try {
    const parsed = JSON.parse(curve);
    if (Array.isArray(parsed)) points = parsed.filter(point => Array.isArray(point) && point.length === 2
      && point.every((value: unknown) => typeof value === "number" && Number.isFinite(value))) as [number, number][];
  } catch {}
  if (points.length < 2) return <span>Curve unavailable</span>;
  const low = Math.min(...points.map(point => point[1])), high = Math.max(...points.map(point => point[1]));
  const height = Math.max(1, high - low);
  const path = points.map(([hz, db]) => `${(Math.log(Math.max(20, hz) / 20) / Math.log(1000) * 150).toFixed(1)},${(46 - (db - low) / height * 40).toFixed(1)}`)
    .join(
    " "
  );
  return <svg
    className="owner-export-curve"
    viewBox="0 0 150 52"
    role="img"
    aria-label={`Exported curve from ${low.toFixed(1)} to ${high.toFixed(1)} dB`}
  >
    <line x1="0" y1="26" x2="150" y2="26" stroke="var(--yy-mono-grid, #4a4a50)"/>
    <polyline points={path} fill="none" stroke="var(--yy-mono-ink, #cbd1dc)" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
  </svg>;
}
export async function readExportFile(id: string) {
  const response = await fetch(`/api/owner-research?export=${encodeURIComponent(id)}`, { cache: "no-store" });
  const result = await response.json() as ExportFile & { error?: string };
  if (!response.ok) throw new Error(result.error || "Could not load this export.");
  return result;
}
export function ExportDetails({ id, summary, children }: { id: string; summary: string; children?: ReactNode }) {
  const [file, setFile] = useState<ExportFile | null>(null);
  const [error, setError] = useState("");
  async function open() {
    setError("");
    try { setFile(await readExportFile(id)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load this export."); }
  }
  return <details onToggle={event => { if (event.currentTarget.open && !file) void open(); }}>
    <summary>{summary}</summary>
    {children}
    {file ? <>
      <ExportCurvePreview curve={file.curve} />
      <strong>Settings</strong><pre>{file.settings}</pre>
      <strong>Curve points</strong><pre>{file.curve}</pre>
      {file.filters && <><strong>EQ filters</strong><pre>{file.filters}</pre></>}
      <strong>Downloaded file</strong><pre>{file.contents}</pre>
    </> : error ? <p role="alert">{error}</p> : <p role="status">Loading…</p>}
  </details>;
}
