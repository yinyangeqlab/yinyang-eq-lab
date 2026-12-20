"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import MusicList, { type MusicRow } from "@/components/music-list";
import type { OwnTrack } from "@/lib/use-own-music";
import type { Song } from "./audio";
import { listeningPool } from "@/lib/music-catalog";

/** Compare EQs' song chooser: the shared music list in a dialog, over the library and the listener's own files. */
export default function SongPicker({ songs, own, song, onAdd, onSong, onClose }: {
  songs: readonly (Song & { url?: string })[]; own: readonly OwnTrack[]; song: Song;
  onAdd: (files: File[]) => Promise<OwnTrack[]>; onSong: (value: Song) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    node.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
    return () => node.close();
  }, []);
  // A library song's place in the votes is its catalog address, not the address its audio is played from.
  const rows = useMemo<MusicRow[]>(() => [...own.map(row => ({ ...row, own: true })), ...songs.map((row, index) => ({ title: row.title, artist: row.artist, versionLabel: listeningPool[index]?.versionLabel, url: row.catalogUrl }))], [own, songs]);
  const selected = song.file ? own.findIndex(row => row.file === song.file) : own.length + songs.indexOf(song);
  function local(track: OwnTrack) {
    if (track.file.size > 100_000_000) { setError("Choose an audio file under 100 MB."); return; }
    onSong({ title: track.title, artist: track.artist === "Your music" ? "Local audio" : track.artist, duration: 0, file: track.file });
  }
  return <dialog className="quick-picker quick-song-picker" ref={dialog} aria-label="Choose a song" onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === dialog.current) { const r = dialog.current.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) onClose(); } }}>
    <button type="button" className="quick-song-close" onClick={onClose} aria-label="Close picker"><X size={20}/></button>
    {error && <p role="alert">{error}</p>}
    <MusicList rows={rows} heading="Choose a song" selected={selected} addLabel="Add your own music"
      onAdd={files => { setError(""); void onAdd(files).then(added => { if (added[0]) local(added[0]); }); }}
      onSelect={index => { setError(""); if (index < own.length) local(own[index]); else onSong(songs[index - own.length]); }}/>
  </dialog>;
}
