"use client";
import { useMemo, useState } from "react";
import { Cover } from "@/components/music-cover";
import { licenseName, RecordingCoverDetails, RecordingCredit } from "@/components/recording-credits";
import { musicCandidates } from "@/lib/music-catalog";
import { aiMusicNote, isAiMusic, musicDisplayTitle } from "@/lib/music-display";

const rows = musicCandidates.map(track => ({ track, title: musicDisplayTitle(track.title, track.url) + (track.versionLabel ? ` · ${track.versionLabel}` : ""), license: track.permissionOnly ? "Used with permission" : licenseName(track.license) }))
  .sort((a, b) => a.track.artist.localeCompare(b.track.artist) || a.title.localeCompare(b.title));

/** Every library recording with its artist, source, license and cover image credit. */
export default function MusicCredits() {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const text = query.trim().toLowerCase();
    return rows.filter(({ track, title, license }) => `${title} ${track.artist} ${track.album ?? ""} ${track.credits ?? ""} ${license}`.toLowerCase().includes(text));
  }, [query]);
  return <section className="credits-inventory" aria-labelledby="credits-music-title">
    <div className="credits-section-head"><h2 id="credits-music-title">Music Credits</h2></div>
    <p className="credits-music-intro">The artists, sources and licenses behind the listening library, with the credit for each cover image.</p>
    <label className="credits-search"><span>Find a song, artist or license</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search songs, artists, albums or licenses"/></label>
    <p className="credits-result-count" role="status">{shown.length} {shown.length === 1 ? "recording" : "recordings"} shown</p>
    <div className="credits-list">{shown.map(({ track, title, license }) => <details key={track.url} className="credits-row credits-song">
      <summary><Cover row={track} size={48}/><span className="credits-row-title"><strong>{title}</strong><small>{track.artist}</small></span><span className="credits-badge badge-licensed">{license}</span><span className="credits-expand" aria-hidden="true">+</span></summary>
      <div className="credits-row-detail">{isAiMusic(track.url) && <p>{aiMusicNote}</p>}<RecordingCredit track={track}/><RecordingCoverDetails track={track}/></div>
    </details>)}</div>
    {!shown.length && <p className="credits-empty">No recordings match this search. Try another song or artist.</p>}
  </section>;
}
