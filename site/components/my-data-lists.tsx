"use client";
// The two long lists on My Data. A listener can have thousands of results, so each list starts with 50 and grows on request.
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { Trial } from "@/components/results-profile";
import { comparisonLookup, deleteBrowserTrial } from "@/lib/browser-data";

export type RecordRow = { kind: string; id: string; title: string; createdAt: number; localId?: string; trialId?: string };
type Submission = RecordRow & { label: string; time: string; search: string };

const STEP = 50;
const KINDS: Record<string, string> = {
  vote: "Blind comparison", open: "Open comparison", run: "Listening run", personal: "Personal comparison",
  community: "Community comparison", "community-reference": "Community reference checks", guided: "Guided tuning", feedback: "Description",
  measurement: "Measurement", target: "Target", export: "EQ or target download", suggestion: "Song suggestion", music: "Song rating", "eq-reaction": "EQ rating",
};
const clock = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
const written = (time: unknown) => typeof time === "number" && Number.isFinite(time) ? clock.format(time) : "Unknown date";

/** A comparison is stored as its answer and its listening run. Deleting either removes both, so they are listed once. */
export function submissionRows(records: RecordRow[]): Submission[] {
  const answers = new Set(records.filter(row => row.kind === "vote" || row.kind === "open").map(row => row.id));
  const runs = new Map<string, RecordRow>(), rows: RecordRow[] = [];
  for (const row of records) {
    const answer = row.kind !== "run" ? undefined : [row.trialId, row.id].find(id => id && answers.has(id));
    if (answer) runs.set(answer, row); else rows.push(row);
  }
  return rows.sort((a, b) => b.createdAt - a.createdAt).map(row => {
    const run = row.kind === "vote" || row.kind === "open" ? runs.get(row.id) : undefined;
    const label = KINDS[row.kind] ?? row.kind, time = written(row.createdAt);
    return { ...row, localId: row.localId ?? run?.localId, label, time, search: [row.title, label, time, row.id, run?.id].join("\n").toLowerCase() };
  });
}

/** Shows more rows and moves the focus to the first new one, because the button can be gone by then. */
function useGrowingList(selector: string) {
  const [limit, setLimit] = useState(STEP), from = useRef(0), list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!from.current) return;
    list.current?.querySelectorAll<HTMLElement>(selector)[from.current]?.focus();
    from.current = 0;
  }, [limit, selector]);
  return { limit, list, reset: () => setLimit(STEP), more: () => { from.current = limit; setLimit(limit + STEP); } };
}

export const SubmissionList = memo(function SubmissionList({ records, busy, onDelete }: {
  records: RecordRow[]; busy: boolean; onDelete: (row: RecordRow, trigger: HTMLButtonElement) => void;
}) {
  const [query, setQuery] = useState(""), wanted = useDeferredValue(query.trim().toLowerCase());
  const count = useRef<HTMLParagraphElement>(null), { limit, list, reset, more } = useGrowingList("article");
  // "Find the research submission" opens this page with the comparison in its address.
  useEffect(() => {
    const trial = new URLSearchParams(window.location.search).get("trial");
    if (!trial) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- The address can be read only in the browser.
    setQuery(trial);
    count.current?.focus({ preventScroll: true });
    count.current?.scrollIntoView({ block: "center" });
  }, []);
  const rows = useMemo(() => submissionRows(records), [records]);
  const found = useMemo(() => wanted ? rows.filter(row => row.search.includes(wanted)) : rows, [rows, wanted]);
  const search = (value: string) => { setQuery(value); reset(); };
  return <>
    <label>Find a submission<input type="search" value={query} onChange={event => search(event.target.value)} /></label>
    {query && <button type="button" onClick={() => search("")}>Show all submissions</button>}
    <p ref={count} tabIndex={-1}>
      {found.length > limit ? `Showing ${limit} of ${found.length.toLocaleString()}` : found.length.toLocaleString()} {wanted ? "matching " : ""}{found.length === 1 ? "submission" : "submissions"}.
    </p>
    <div className="data-records" ref={list}>
      {found.slice(0, limit).map(row => <article key={`${row.kind}:${row.id}`} tabIndex={-1}>
        <div><strong>{row.title}</strong><span>{row.label} · {row.time}</span><code>{row.id}</code></div>
        <button type="button" disabled={busy} aria-label={`Delete submission… ${row.title}, ${row.time}`} onClick={event => onDelete(row, event.currentTarget)}>Delete submission…</button>
      </article>)}
      {!found.length && <p>No matching submissions linked to this sign-in.</p>}
    </div>
    {found.length > limit && <button type="button" onClick={more}>Show {Math.min(STEP, found.length - limit)} more</button>}
  </>;
});

export const BrowserCopies = memo(function BrowserCopies({ rows, unread, busy, synced, onDeleted }: {
  rows: Trial[]; unread: boolean; busy: boolean; synced: boolean; onDeleted: () => void;
}) {
  const [failed, setFailed] = useState(""), next = useRef(-1), { limit, list, more } = useGrowingList("article");
  // The removed row takes its button with it. The next row's button takes the focus, or the list itself after the last one.
  useEffect(() => {
    if (next.current < 0) return;
    const buttons = list.current?.querySelectorAll<HTMLElement>("article button");
    (buttons?.[Math.min(next.current, buttons.length - 1)] ?? list.current)?.focus();
    next.current = -1;
  }, [rows, list]);
  function remove(row: Trial, index: number) {
    if (!window.confirm(synced ? "Delete this saved result from the synced account history and approved devices? Server submissions will remain." : "Permanently delete this trial and its local admin notes from this browser? Server submissions will remain.")) return;
    setFailed("");
    try { deleteBrowserTrial(row.id); next.current = index; onDeleted(); } catch { setFailed(row.id); }
  }
  const words = synced ? "Remove from private synced history (keeps research submission)" : "Remove this browser copy (keeps research data)";
  return <div ref={list} tabIndex={-1}>
    {rows.length > limit && <p>Showing {limit} of {rows.length.toLocaleString()} saved results.</p>}
    {rows.slice(0, limit).map((row, index) => {
      const pair = Array.isArray(row.pairNames) ? row.pairNames.join(" / ") : "Unknown targets", time = written(row.createdAt), lookup = comparisonLookup(row);
      return <article className="data-browser-trial" key={row.id} tabIndex={-1}>
        <span>{row.device || "Unknown headphone"} · {pair} · {time}</span>
        <button type="button" disabled={busy} aria-label={`${words}: ${pair}, ${time}`} onClick={() => remove(row, index)}>{words}</button>
        <a className="account-quiet-link" aria-label={`Find the research submission or ask about an older result: ${pair}, ${time}`} href={`/my-data?trial=${encodeURIComponent(lookup.id)}&kind=${lookup.kind}`}>
          Find the research submission or ask about an older result
        </a>
        {failed === row.id && <p role="alert">Browser deletion failed. This saved result is still here.</p>}
      </article>;
    })}
    {rows.length > limit && <button type="button" onClick={more}>Show {Math.min(STEP, rows.length - limit)} more</button>}
    {unread
      ? <p role="alert">Some browser history could not be read. You can still clear this browser’s site data.</p>
      : !rows.length && <p>No saved trials in this browser.</p>}
  </div>;
});
