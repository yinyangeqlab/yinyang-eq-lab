"use client";

import { useEffect, useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import { catalogSourceLabel, type CatalogMeasurement } from "@/lib/public-measurements";
import { mergeSearchGroups, prepareSearchGroups } from "@/lib/search";
import "./peqdb-studio-search.css";

type StudioRow = [type: "ie" | "oe", source: string, model: string, variant: string];
type StudioCatalog = {
  graphVersion: string;
  direct?: boolean;
  entries: StudioRow[];
  jaysSourceFiles?: { graphVersion: string; revision: string; entries: [model: string, variant: string, filename: string][] };
};

const studioUrl = "https://peqdb.com/studio/";
const typeLabel = (type: StudioRow[0]) => type === "ie" ? "In-ear" : "Over-ear";

type SearchableCatalog = Pick<StudioCatalog, "jaysSourceFiles"> & {
  direct?: { version: string; indices: Map<StudioRow, number> };
  search: ReturnType<typeof prepareSearchGroups<StudioRow>>;
};
let cachedCatalog: SearchableCatalog | undefined;
let catalogRequest: Promise<SearchableCatalog> | undefined;

function loadCatalog() {
  if (cachedCatalog) return Promise.resolve(cachedCatalog);
  catalogRequest ??= fetch("/api/headphone-catalog?catalog=peqdb-studio", { cache: "no-cache" }).then(async response => {
    if (!response.ok) throw new Error();
    const data = await response.json() as StudioCatalog;
    if (!Array.isArray(data.entries) || !/^\d+$/.test(data.graphVersion)) throw new Error();
    cachedCatalog = {
      direct: data.direct ? { version: data.graphVersion, indices: new Map(data.entries.map((row, i) => [row, i])) } : undefined,
      search: prepareSearchGroups(data.entries, ([kind, source, model, variant]) => [model, source, variant, typeLabel(kind), "PEQdB Studio"]),
      jaysSourceFiles: data.jaysSourceFiles?.graphVersion === data.graphVersion ? data.jaysSourceFiles : undefined,
    };
    return cachedCatalog;
  }).finally(() => { catalogRequest = undefined; });
  return catalogRequest;
}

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

export function PeqdbStudioSearch({ groups, query, type, emptyMessage, measurements, busy, onChoose, children }: {
  groups: CatalogMeasurement[][];
  children?: React.ReactNode;
  query: string;
  type?: StudioRow[0] | null;
  emptyMessage?: string;
  measurements: CatalogMeasurement[];
  busy: boolean;
  onChoose: (entry: CatalogMeasurement) => Promise<void>;
}) {
  const [catalog, setCatalog] = useState(cachedCatalog);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState({ query, type, limit: 30 });
  useEffect(() => {
    if (catalog) return;
    let active = true;
    void loadCatalog().then(data => {
      if (active) setCatalog(data);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [attempt, catalog]);

  const jaysSourceFiles = catalog?.jaysSourceFiles;
  const jaysFiles = useMemo(() => new Map(jaysSourceFiles?.entries.map(([model, variant, filename]) =>
    [JSON.stringify([model, variant]), filename])), [jaysSourceFiles]);
  // Resolve only verified pairs already offered by the normal measurement picker.
  // A matching model name alone cannot identify a rig, variant or left/right pair.
  const pairs = useMemo(() => {
    const byPath = new Map<string, CatalogMeasurement>();
    for (const entry of measurements) {
      if (entry.type === "ie" && entry.source === "Jay's Audio" && entry.repository === "JaysAudio/JaysAudio.github.io"
          && entry.leftPath === entry.path && entry.rightPath) byPath.set(entry.path, entry);
    }
    return byPath;
  }, [measurements]);
  const matches = useMemo(() => {
    // Keep the existing index usable while Studio loads, including offline.
    const studio = catalog?.search(query, row => !type || row[0] === type) ?? [];
    const linked = new Set<CatalogMeasurement>();
    const references = studio.map(group => group.map(row => {
      const [kind, source, model, variant] = row;
      const filename = kind === "ie" && source === "Jay's Audio" && jaysFiles.get(JSON.stringify([model, variant]));
      const pair = filename ? pairs.get(`data/audio_db/${filename} L.txt`) : undefined;
      const verifiedPair = pair && filename && pair.rightPath === `data/audio_db/${filename} R.txt` ? pair : undefined;
      if (verifiedPair) linked.add(verifiedPair);
      return { row, filename, verifiedPair };
    }));
    const local = linked.size ? groups.map(group => group.filter(entry => !linked.has(entry))) : groups;
    return mergeSearchGroups(local, references);
  }, [catalog, query, jaysFiles, pairs, groups, type]);
  const limit = page.query === query && page.type === type ? page.limit : 30;

  const showInitial = !catalog && !!children;
  return <>
    {failed ? <>
      <p role="status">Couldn’t load PEQdB Studio. <a href={studioUrl} target="_blank" rel="noreferrer">Search on Studio</a>.</p>
      <button type="button" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>Retry Studio search</button>
    </> : !catalog && <p role="status">Searching PEQdB Studio…</p>}
    {showInitial && children}
    {catalog && !matches.length && emptyMessage && <p role="status">{emptyMessage}</p>}
    {!!matches.length && !showInitial && <strong role="status" className="peqdb-studio-heading">Measurements · {matches.length.toLocaleString()}</strong>}
    {!showInitial && matches.slice(0, limit).map(match => {
      if ("path" in match) return <div className="peqdb-studio-entry" key={match.path}>
        <button type="button" className="peqdb-studio-result" data-measurement-option aria-disabled={busy}
          onClick={() => { if (!busy) void onChoose(match); }}>
          <span><b>{match.name}</b><small>{typeLabel(match.type)} · {catalogSourceLabel(match)}{match.rig ? ` · Rig: ${match.rig}` : " · Rig not listed"}</small></span>
          {match.leftPath && match.rightPath && <span className="peqdb-pair-action">L + R</span>}
        </button>
      </div>;
      const { row, filename, verifiedPair } = match;
      const [kind, source, model, variant] = row;
      const provider = "PEQdB Studio";
      const label = <>
        <b>{model}</b>
        <small>{typeLabel(kind)} · {catalogSourceLabel({ source, catalogProvider: provider })}{variant && ` · ${variant}`}</small>
      </>;
      const direct = catalog?.direct;
      const index = direct?.indices.get(row);
      const entry: CatalogMeasurement | undefined = direct && index !== undefined ? {
        path: `studio/${direct.version}/${index}`, sha: "", type: kind, source, catalogProvider: provider,
        name: variant ? `${model} · ${variant}` : model, studio: { version: direct.version, row: index, link: studioLink(row) },
      } : verifiedPair;
      if (entry) {
        return <div key={JSON.stringify(row)} className="peqdb-studio-entry">
          <button type="button" className="peqdb-studio-result" data-measurement-option aria-disabled={busy}
            onClick={() => { if (!busy) void onChoose(entry); }}>
            <span>{label}</span>
            {!entry.studio && <span className="peqdb-pair-action">L + R</span>}
          </button>
          {entry.studio && !verifiedPair && <a className="studio-credit-link" href={entry.studio.link}
            target="_blank" rel="noreferrer" aria-label={`View ${source}’s ${model} ${variant} measurement on PEQdB Studio in a new tab`}>
            <ExternalLink size={16} aria-hidden="true" />
          </a>}
          {verifiedPair && filename && jaysSourceFiles && <>
            {entry.studio && <button type="button" className="peqdb-original" aria-disabled={busy}
              onClick={() => { if (!busy) void onChoose(verifiedPair); }}>L + R<span className="sr-only"> · Jay’s original channels for {model} {variant}</span></button>}
            <details className="peqdb-studio-file-links">
              <summary>Sources</summary>
              <a href={studioLink(row)} target="_blank" rel="noreferrer">Studio</a>
              {(["L", "R"] as const).map(side => {
                const channel = side === "L" ? "Original left file" : "Original right file";
                return <a key={side} href={jaysFileLink(jaysSourceFiles.revision, filename, side)} target="_blank" rel="noreferrer"
                  aria-label={`${channel}, ${model} ${variant}, opens GitHub in a new tab`}>{channel}</a>;
              })}
            </details>
          </>}
        </div>;
      }
      return <div key={JSON.stringify(row)} className="peqdb-studio-entry">
        <a className="peqdb-studio-result" data-measurement-option href={studioLink(row)} target="_blank" rel="noreferrer">
          <span>{label}</span><ExternalLink size={15} aria-hidden="true"/>
          <span className="sr-only">Open on peqdb in a new tab</span>
        </a>
      </div>;
    })}
    {!showInitial && matches.length > limit && <button type="button" onClick={() => setPage({ query, type, limit: limit + 30 })}>Show more measurements</button>}
  </>;
}
