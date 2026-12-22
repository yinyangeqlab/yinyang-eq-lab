"use client";
import { useRef, useState } from "react";
import { approvedMusicArtwork, recordingCover, recordingCoverDetails } from "@/lib/music-artwork";
import { musicDisplayTitle } from "@/lib/music-display";
import {
  coverFileTypes, importCoverFolder, removePersonalCover, setPersonalCover, usePersonalCover,
} from "@/lib/personal-music-covers";
import type { MusicCandidate } from "@/lib/music-catalog";

export function RecordingCoverDetails({ track }: { track: MusicCandidate }) {
  const artwork = approvedMusicArtwork(track.url);
  const thumbnail = recordingCoverDetails(track.url);
  if (artwork) return <p className="library-artwork-credit">
    Artwork. <a href={artwork.source}>{artwork.title}</a> by {artwork.attribution} · <a href={artwork.licenseUrl}>{artwork.license}</a>. {artwork.changes}.
  </p>;
  return <>
    {recordingCover(track.url) && <p className="library-artwork-credit">
      {thumbnail?.source ? "Release" : "Recording"} · <a href={thumbnail?.source ?? track.sourceUrl ?? track.url}>{track.artist}</a>
      {thumbnail?.credit && <> · {thumbnail.credit}</>}
    </p>}
    <PersonalCoverPicker url={track.url} title={musicDisplayTitle(track.title, track.url)}/>
  </>;
}

function PersonalCoverPicker({ url, title }: { url: string; title: string }) {
  const cover = usePersonalCover(url);
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function update(file?: File) {
    setBusy(true);
    setNotice("");
    try {
      if (file) {
        await setPersonalCover(url, file);
        setNotice("Cover saved in this browser.");
      } else {
        await removePersonalCover(url);
        setNotice("Personal cover removed.");
      }
    } catch (error) {
      setNotice(error instanceof DOMException ? "This browser could not save the cover." : (error as Error | undefined)?.message || "This browser could not save the cover.");
    } finally { setBusy(false); }
  }
  return <div className="library-personal-covers">
    <div className="library-actions">
      <button type="button" disabled={busy} aria-label={`${cover ? "Change" : "Add"} personal cover for ${title}`} onClick={() => picker.current?.click()}>{cover ? "Change personal cover" : "Add personal cover"}</button>
      {cover && <button type="button" disabled={busy} onClick={() => void update()}>Remove cover</button>}
      <input type="file" ref={picker} hidden accept={coverFileTypes} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void update(file);
      }}/>
    </div>
    {cover && <p>Local file · {cover.name}</p>}
    {notice && <p role="status">{notice}</p>}
  </div>;
}

export function PersonalCoverFolder({ tracks }: { tracks: readonly MusicCandidate[] }) {
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function importFolder(files: File[]) {
    setBusy(true);
    setNotice("Matching covers…");
    try {
      const eligible = tracks.filter(track => !approvedMusicArtwork(track.url)).map(track => ({ ...track, title: musicDisplayTitle(track.title) }));
      const { saved, failed } = await importCoverFolder(files, eligible);
      const result = saved ? `Added covers for ${saved} ${saved === 1 ? "recording" : "recordings"}.` : "No new matching covers found.";
      setNotice(failed ? `${result} ${failed} matched ${failed === 1 ? "recording could" : "recordings could"} not be loaded.` : result);
    } catch { setNotice("This browser could not save the covers."); }
    finally { setBusy(false); }
  }
  return <details className="library-option">
    <summary>Personal covers</summary>
    <div className="library-personal-covers">
      <p>Add a cover in a recording’s Details &amp; credits, or choose a folder to match JPEG, PNG and WebP files.</p>
      <p>Use <code>Artist/Album/cover.jpg</code> or <code>Artist/Song Title.png</code>. Choose the same folder in another browser to restore matches. Covers stay in the browser where you add them.</p>
      <div className="library-actions">
        <button type="button" disabled={busy} onClick={() => picker.current?.click()}>Choose covers folder</button>
        <input type="file" ref={picker} hidden multiple {...{ webkitdirectory: "" }} onChange={event => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length) void importFolder(files);
        }}/>
      </div>
      {notice && <p role="status">{notice}</p>}
    </div>
  </details>;
}
