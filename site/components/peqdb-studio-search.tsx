"use client";

import { useEffect, useMemo, useState } from "react";
import { catalogSourceLabel, CATALOG_MEASUREMENT_NOTICE } from "@/lib/public-measurements";
import { searchRows } from "@/lib/search";
import "./peqdb-studio-search.css";

type StudioRow = [type: "ie" | "oe", source: string, model: string, variant: string];
type StudioCatalog = {
  graphVersion: string;
  entries: StudioRow[];
  jaysSourceFiles?: { revision: string; entries: [model: string, variant: string, filename: string][] };
};

const studioUrl = "https://peqdb.com/studio/";
let cachedCatalog: StudioCatalog | undefined;

const typeLabel = (type: StudioRow[0]) => type === "ie" ? "In-ear" : "Over-ear";

function jaysFileLink(revision: string, filename: string, side: "L" | "R") {
  const file = encodeURIComponent(`${filename} ${side}.txt`);
  return `https://github.com/JaysAudio/JaysAudio.github.io/blob/${revision}/data/audio_db/${file}`;
}

function studioLink([, source, model, variant]: StudioRow) {
  // Studio's share parser reserves comma and pipe. Send those rows to its search page.
  const parts = variant ? [source, model, variant] : [source, model];
  if (parts.some(part => /[,|]/.test(part))) return studioUrl;
  const url = new URL(studioUrl);
  url.searchParams.set("phones", parts.join("|"));
  return url.href;
}

export function PeqdbStudioSearch({ query, type, onUpload }: {
  query: string;
  type?: StudioRow[0] | null;
  onUpload?: () => void;
}) {
  const [catalog, setCatalog] = useState(cachedCatalog);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState({ query, type, limit: 30 });
  useEffect(() => {
    if (catalog) return;
    const request = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/headphone-catalog?catalog=peqdb-studio", { signal: request.signal });
        if (!response.ok) throw new Error();
        const data = await response.json() as StudioCatalog;
        if (!Array.isArray(data.entries) || !/^\d+$/.test(data.graphVersion)) throw new Error();
        if (request.signal.aborted) return;
        cachedCatalog = data;
        setCatalog(data);
      } catch {
        if (!request.signal.aborted) setFailed(true);
      }
    })();
    return () => request.abort();
  }, [attempt, catalog]);

  const matches = useMemo(() => {
    if (!catalog || !query.trim()) return [];
    const rows = type ? catalog.entries.filter(row => row[0] === type) : catalog.entries;
    return searchRows(rows, query, ([kind, source, model, variant]) => [model, source, variant, typeLabel(kind), "PEQdB Studio"]);
  }, [catalog, query, type]);
  const jaysSourceFiles = catalog?.jaysSourceFiles;
  const jaysFiles = useMemo(() => new Map(jaysSourceFiles?.entries.map(([model, variant, filename]) =>
    [JSON.stringify([model, variant]), filename])), [jaysSourceFiles]);
  const limit = page.query === query && page.type === type ? page.limit : 30;

  return <>
    <p>Open a reference in PEQdB Studio or get the original files where listed. To use a curve here, download its measurement file and {onUpload
      ? <button type="button" className="peqdb-studio-text-action" onClick={onUpload}>import it here</button>
      : <a href="/shootout?tab=measurements">import it in Headphones</a>}.</p>
    <p>{CATALOG_MEASUREMENT_NOTICE}</p>
    {failed ? <>
      <p role="alert">The PEQdB Studio index is unavailable. You can still <a href={studioUrl} target="_blank" rel="noreferrer">search in Studio</a>.</p>
      <button type="button" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>Retry Studio search</button>
    </> : !catalog ? <p role="status">Loading PEQdB Studio index…</p>
      : <p role="status">{!query.trim() ? "Search by model, measurement source or variant."
        : matches.length ? `${matches.length.toLocaleString()} Studio matches` : "No matching Studio references."}</p>}
    {matches.slice(0, limit).map(row => {
      const [kind, source, model, variant] = row;
      const filename = kind === "ie" && source === "Jay's Audio" && jaysFiles.get(JSON.stringify([model, variant]));
      return <div key={JSON.stringify(row)} className="peqdb-studio-entry">
        <a className="peqdb-studio-result" data-measurement-option
          href={studioLink(row)} target="_blank" rel="noreferrer">
          <b>{model}</b>
          <small>{typeLabel(kind)} · {catalogSourceLabel({ source, catalogProvider: "PEQdB Studio" })}{variant && ` · ${variant}`}</small>
          <span className="sr-only">Open PEQdB Studio in a new tab</span>
        </a>
        {filename && jaysSourceFiles && <div className="peqdb-studio-file-links">
          {(["L", "R"] as const).map(side => {
            const label = side === "L" ? "Original left file" : "Original right file";
            return <a key={side} href={jaysFileLink(jaysSourceFiles.revision, filename, side)} target="_blank" rel="noreferrer"
              aria-label={`${label}, ${model} ${variant}, opens GitHub in a new tab`} title="Open on GitHub and choose Download raw file">{label}</a>;
          })}
        </div>}
      </div>;
    })}
    {matches.length > limit && <button type="button" onClick={() => setPage({ query, type, limit: limit + 30 })}>Show more Studio references</button>}
  </>;
}
