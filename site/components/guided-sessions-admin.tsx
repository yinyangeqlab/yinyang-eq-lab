"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminTable, adminDate, identityColumns, type SubmissionIdentity } from "@/components/admin-table";
import type { GuidedResearchRecord } from "@/lib/guided-research";
import { PLAN, REGIONS, bandGap, type Band } from "@/lib/guided-tuning";
import { listeningPool } from "@/lib/music-catalog";
import { savedEqLoudness, signedDb } from "@/lib/eq-loudness";
import { earSetupLabel } from "@/lib/ear-setup";

type Session = SubmissionIdentity & {
  id: string; protocol: string; noticeVersion: string; startLabel: string; createdAt: number; updatedAt: number;
  record: GuidedResearchRecord | null; raw: string | null;
};
type Data = { sessions: Session[]; deletionTotals: { day: string; deletedCount: number }[] };

const signed = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(1)} dB`;

/** Blind choices as counts, matching what the listener saw. */
export function blindCounts(blind: GuidedResearchRecord["blind"]) {
  if (blind.state === "none") return "Not run";
  if (blind.state === "unavailable") return "Unavailable";
  const count = (preferred: string) => blind.rounds.filter(round => round.preferred === preferred).length;
  const counts = `tuning ${count("tuned")} · start ${count("start")} · no preference ${count("none")}`;
  return `${blind.state === "skipped" ? "Stopped early" : "Done"}, ${blind.rounds.length} rounds: ${counts}`;
}

export function passageLabel(passage: GuidedResearchRecord["passage"], titles: Map<string, string>) {
  return passage.kind === "noise" ? "Pink noise" : passage.kind === "own-audio" ? "Listener's own audio (not sent)"
    : titles.get(passage.trackKey) ?? `Library track ${passage.trackKey}`;
}

const bandName = (key: string) => REGIONS.find(region => region.key === key)?.name ?? key;
const setting = (band: Band) => `${band.hz} Hz ${signed(band.gain)}`;

export function stepsLabel(record: GuidedResearchRecord) {
  if (record.protocol === "guided-research-2") return record.steps.map(step => `${bandName(step.band)} ${setting(step)}`).join(" · ");
  return record.steps.map(step => {
    const before = step.firstPass ? ` (first pass ${setting(step.firstPass)})` : "";
    return `${bandName(step.band)} ${setting(step)} ${step.answer === "skipped" ? "skipped" : step.answer === "kept" ? "kept" : "not judged"}${before}`;
  }).join(" · ");
}

export function headphoneLabel(record: GuidedResearchRecord) {
  if (record.protocol === "guided-research-1") return "Not asked";
  const type = record.headphoneType === "ie" ? "In-ear" : record.headphoneType === "oe" ? "Over-ear" : "Not stated";
  return record.headphones.kind === "catalog" ? `${record.headphones.name} · ${type}` : record.headphones.kind === "own" ? `Their own measurement · ${type}` : type;
}

/** Each confirmed setting in order: the bands that step sets, right after it. A step done again shows again. */
export function walkLines(record: GuidedResearchRecord) {
  if (record.protocol === "guided-research-1") return [];
  return record.walk.map(({ step, bands }) => {
    const now = PLAN[step];
    if (now.kind === "band") return `${REGIONS[now.band].name}${now.pass === 2 ? ", hidden" : ""}: ${setting(bands[now.band])}`;
    return `${now.kind === "choose" ? "Final choice" : "Overall"}: ${REGIONS.map((region, i) => `${region.name} ${setting(bands[i])}`).join(" · ")}`;
  });
}

/** The EQ the listener ended up with, one line per filter. */
export function eqLines(record: GuidedResearchRecord) {
  if (record.protocol === "guided-research-1" || !record.eq) return [];
  return record.eq.filters.map(({ type, hz, gain, q }) => `${type} ${Math.round(hz * 10) / 10} Hz ${signed(gain)} Q ${Math.round(q * 1000) / 1000}`);
}

export function eqTitle(record: GuidedResearchRecord) {
  if (record.protocol === "guided-research-1" || !record.eq) return "Finished EQ";
  const loudness = savedEqLoudness(record.eq);
  return `Finished EQ, preamp ${signedDb(record.eq.preamp)}${loudness ? `, loudness change ${signedDb(loudness.main)}` : ""}`;
}

/** Both tries of each band, how far apart they ended, and which one was kept. */
export function triesLabel(record: GuidedResearchRecord) {
  if (record.protocol === "guided-research-1") return record.pass === 2 ? "Two passes, not hidden" : "One pass";
  const { tries } = record;
  if (tries.state === "none") return "One pass";
  const both = REGIONS.map((region, i) => `${region.name} ${setting(tries.first[i])} then ${setting(tries.again[i])} (${bandGap(i, tries.first[i], tries.again[i]).toFixed(1)} dB apart)`).join(" · ");
  return `${both} · kept the ${tries.kept === "first" ? "first" : "second"}, ${tries.how === "blind" ? "chosen blind" : "tries agreed"}${record.songChanged ? " · changed the song" : ""}`;
}

function RecordLines({ title, lines }: { title: string; lines: string[] }) {
  return lines.length > 0 && <details><summary>{title}</summary><ol className="admin-record-lines">{lines.map((line, i) => <li key={i}>{line}</li>)}</ol></details>;
}

function CurvePreview({ curve }: { curve: [number, number][] }) {
  const low = Math.min(-3, ...curve.map(point => point[1])), high = Math.max(3, ...curve.map(point => point[1]));
  const y = (db: number) => (46 - (db - low) / (high - low) * 40).toFixed(1);
  const path = curve.map(([hz, db]) => `${(Math.log(Math.max(20, hz) / 20) / Math.log(1000) * 150).toFixed(1)},${y(db)}`).join(" ");
  return <svg className="owner-export-curve" viewBox="0 0 150 52" role="img" aria-label={`Guided adjustment from ${low.toFixed(1)} to ${high.toFixed(1)} dB`}>
    <line x1="0" y1={y(0)} x2="150" y2={y(0)} stroke="var(--yy-mono-grid, #4a4a50)" />
    <polyline points={path} fill="none" stroke="var(--yy-mono-ink, #d9dee8)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
  </svg>;
}

export default function GuidedSessionsAdmin() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try {
      const sessions: Session[] = [];
      let cursor = "";
      do {
        const response = await fetch(`/api/owner-research/guided?limit=200${cursor}`, { cache: "no-store" });
        const result = await response.json() as Data & { next: { beforeAt: number; beforeId: string } | null; error?: string };
        if (!response.ok) throw new Error(result.error || "Could not load Guided tuning sessions.");
        sessions.push(...result.sessions);
        setData({ sessions: [...sessions], deletionTotals: result.deletionTotals });
        cursor = result.next ? `&beforeAt=${result.next.beforeAt}&beforeId=${result.next.beforeId}` : "";
      } while (cursor);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load Guided tuning sessions."); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Load the owner-only records once the panel mounts.
  useEffect(() => { void load(); }, [load]);
  const titles = useMemo(() => new Map(listeningPool.map(track => [track.filename, `${track.title}${track.artist ? ` — ${track.artist}` : ""}`])), []);
  const sessions = useMemo(() => data?.sessions ?? [], [data]);
  const deleted = (data?.deletionTotals ?? []).reduce((sum, row) => sum + row.deletedCount, 0);
  const blindTotals = useMemo(() => {
    const totals = { tuned: 0, start: 0, none: 0 };
    for (const session of sessions) {
      const blind = session.record?.blind;
      if (blind && (blind.state === "chosen" || blind.state === "skipped")) for (const round of blind.rounds) totals[round.preferred]++;
    }
    return totals;
  }, [sessions]);

  return <details className="admin-tool-group" id="guided-tuning-sessions">
    <summary>Guided tuning runs <small>{data ? `${sessions.length} runs` : error ? "could not load" : "loading"}</small></summary>
    <p>One record per Guided tuning result, from listeners who agreed to it. Keeping the other sound replaces it, and tuning again adds another. A run from a private target has no finished EQ here. Audio, file names, song tags and headphone measurements are never sent. Blind rounds over all sessions: tuning {blindTotals.tuned} · start {blindTotals.start} · no preference {blindTotals.none}. Deleted by listeners in My Data: {deleted}.</p>
    {error && <p role="alert">{error} <button type="button" onClick={() => void load()}>Try again</button></p>}
    {data && <AdminTable label="Guided tuning runs" rows={sessions} rowKey={row => row.id} initialSort={{ key: "date", descending: true }}
      empty="No Guided tuning runs yet." columns={[
        adminDate<Session>("Saved", row => row.updatedAt), ...identityColumns<Session>(),
        { key: "start", label: "Starting sound", value: row => row.startLabel, search: row => row.record?.start.mode === "target" ? row.record.start.targetId : null },
        { key: "headphones", label: "Headphones", value: row => row.record ? headphoneLabel(row.record) : null },
        { key: "earSetup", label: "Headphone sides", value: row => row.record?.protocol === "guided-research-2" ? earSetupLabel(row.record.earSetup) : null },
        { key: "passage", label: "Passage", value: row => row.record ? passageLabel(row.record.passage, titles) : null },
        { key: "steps", label: "Bands", value: row => row.record ? stepsLabel(row.record) : null },
        { key: "tries", label: "Two tries", value: row => row.record ? triesLabel(row.record) : null },
        { key: "chosen", label: "Kept", value: row => row.record ? row.record.chosen === "tuned" ? "Their tuning" : "Starting sound" : null },
        { key: "blind", label: "Blind comparison", value: row => row.record ? blindCounts(row.record.blind) : null },
        { key: "replaced", label: "Replaced", value: row => row.updatedAt > row.createdAt ? "Yes" : "No" },
        { key: "curve", label: "Curve and details", render: row => row.record ? <>
          <CurvePreview curve={row.record.curve} />
          <RecordLines title="Every step" lines={walkLines(row.record)} />
          <RecordLines title={eqTitle(row.record)} lines={eqLines(row.record)} />
          <details><summary>View exact record</summary><small>{row.protocol} · notice {row.noticeVersion}</small><pre>{JSON.stringify(row.record, null, 1)}</pre></details>
        </> : <details><summary>Unreadable record</summary><pre>{row.raw}</pre></details> },
        { key: "record", label: "Record ID", value: row => row.id, render: row => <code className="admin-id">{row.id}</code> },
      ]} />}
  </details>;
}
