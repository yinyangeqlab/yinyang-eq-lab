"use client";
import { useState } from "react";
import { Shuffle } from "lucide-react";
import { JukeboxPicker } from "@/components/jukebox-button";
import { Button, Sheet } from "@/components/kit";
import type { OwnTrack } from "@/lib/use-own-music";
import type { Song } from "./audio";

/** Compare EQs' Music sheet: the Jukebox over the library and the listener's own files. "songs" follows the library's order. */
export default function SongPicker({ open, songs, own, song, onAdd, onSong, onClose }: {
  open: boolean; songs: readonly Song[]; own: readonly OwnTrack[]; song: Song;
  onAdd: (files: readonly File[]) => Promise<OwnTrack[]>; onSong: (value: Song) => void; onClose: () => void;
}) {
  const [error, setError] = useState("");
  function pick(row: { title: string; artist: string; file?: File; index: number }) {
    if (!row.file) { setError(""); onSong(songs[row.index]); return; }
    if (row.file.size > 100_000_000) { setError("Choose an audio file under 100 MB."); return; }
    setError("");
    onSong({ title: row.title, artist: row.artist === "Your music" ? "Local audio" : row.artist, duration: 0, file: row.file });
  }
  function random() {
    const others = songs.filter(row => row !== song);
    onSong(others[Math.floor(Math.random() * others.length)]);
  }
  return <Sheet wide open={open} onClose={onClose} title="Music">
    <div className="yy-music-tools">
      <p className="yy-note">Any library song, or your own file up to 100 MB.</p>
      <Button onClick={random}><Shuffle size={16} aria-hidden="true"/>Random song</Button>
    </div>
    {error && <p className="yy-message" data-tone="danger" role="alert">{error}</p>}
    {open && <JukeboxPicker compact heading="" files={own} addFiles={onAdd} selectedUrl={song.catalogUrl} selectedFile={song.file} onPick={pick}/>}
  </Sheet>;
}
