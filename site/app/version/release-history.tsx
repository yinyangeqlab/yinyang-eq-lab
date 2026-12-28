"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { releaseInfo, repositoryUrl } from "@/lib/release-info";
import { archivedDeploymentReceipts, type ReleaseNotes } from "@/lib/release-history";
import { searchReleases } from "@/lib/release-search";

/** A link to a page of the source repository. */
const repositoryLink = (path: string, text: string) => <a key={path} href={`${repositoryUrl}/${path}`}>{text}</a>;
const releaseLink = (tag: string, text: string) => repositoryLink(`releases/tag/${encodeURIComponent(tag)}`, text);

function revealEntry(entry: HTMLDetailsElement) {
  entry.open = true;
  entry.scrollIntoView({ block: "start" });
}

export default function ReleaseHistory({ entries, currentUpdate, currentReleaseLink }: {
  entries: readonly ReleaseNotes[];
  currentUpdate: number;
  currentReleaseLink?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const filteredTarget = useRef<HTMLDetailsElement | null>(null);
  const searching = query.trim() !== "";
  const matches = searchReleases(entries, query);
  const visibleUpdates = new Set(matches.map(entry => entry.update));

  useEffect(() => {
    const reveal = () => {
      filteredTarget.current = null;
      const id = window.location.hash.slice(1);
      if (!/^update\d+$/.test(id)) return;
      const entry = document.getElementById(id);
      if (!(entry instanceof HTMLDetailsElement)) return;
      if (entry.hidden) {
        filteredTarget.current = entry;
        setQuery("");
      } else {
        revealEntry(entry);
      }
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, []);

  useEffect(() => {
    const entry = filteredTarget.current;
    if (!entry || entry.hidden) return;
    filteredTarget.current = null;
    revealEntry(entry);
  }, [query]);

  return (
    <>
      <noscript><div hidden /></noscript>
      <div className="version-history-search">
        <label htmlFor="version-history-query">Search release history</label>
        <input
          id="version-history-query"
          type="search"
          placeholder="Update or keyword"
          autoComplete="off"
          value={query}
          onChange={event => setQuery(event.target.value)}
        />
        <div className="version-history-results" role="status">
          {searching && (matches.length === 0 ? "No matching updates."
            : `${matches.length} matching ${matches.length === 1 ? "update" : "updates"}`)}
        </div>
      </div>
      <div className="version-history-entries">
        {entries.map((entry, index) => {
          const id = `update${entry.update}`;
          const previous = entries[index + 1]?.github;
          const releaseTag = entry.github?.releaseTag ?? entry.publicationTag;
          const baseline = id === releaseInfo.baseline.label;
          const compareRef = entry.github?.commit ?? entry.publicationTag;
          const deploymentRecordRevision = archivedDeploymentReceipts.get(entry.update);
          return (
            <details key={id} id={id} open={entry.update === currentUpdate} hidden={!visibleUpdates.has(entry.update)}>
              <summary>
                <span className="version-history-chevron" aria-hidden="true" />
                <span className="version-history-heading">
                  <strong>{id}</strong>
                  <span>{entry.title}</span>
                  <time dateTime={entry.date}>{entry.date}</time>
                </span>
              </summary>
              <div className="version-history-content">
                <ul>{entry.changes.map(change => <li key={change}>{change}</li>)}</ul>
                <div className="alpha-version-links">
                  {releaseTag ? releaseLink(releaseTag, "GitHub release")
                    : entry.update === currentUpdate && currentReleaseLink}
                  {entry.refreshReleases?.map(({ tag, label }) => releaseLink(tag, label))}
                  {entry.github && !(baseline && entry.github.commit === releaseInfo.baseline.commit) && (entry.github.linkTaggedSource && releaseTag
                    ? repositoryLink(`tree/${encodeURIComponent(releaseTag)}`, "GitHub source")
                    : repositoryLink(`commit/${entry.github.commit}`, "GitHub commit"))}
                  {entry.archivedSourceCommit && repositoryLink(`commit/${entry.archivedSourceCommit}`, "GitHub commit")}
                  {entry.publicationTag && repositoryLink(`tree/${encodeURIComponent(entry.publicationTag)}`, "GitHub source")}
                  {compareRef && previous && repositoryLink(`compare/${previous.commit}..${encodeURIComponent(compareRef)}`, "Compare published updates")}
                  {entry.github?.pull && repositoryLink(`pull/${entry.github.pull}`, `Pull request #${entry.github.pull}`)}
                  {baseline && repositoryLink(`tree/${releaseInfo.baseline.commit}`, "Published baseline snapshot")}
                  {!entry.github && deploymentRecordRevision
                    && repositoryLink(`blob/${deploymentRecordRevision}/docs/releases/${id}-verification.json`, "Deployment record")}
                  <a href={`#${id}`}>Link to {id}</a>
                </div>
              </div>
            </details>
          );
        })}
      </div>
    </>
  );
}
