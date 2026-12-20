"use client";
import { useMemo, useState } from "react";
import MusicList, { type MusicRow } from "@/components/music-list";
import { listeningPool } from "@/lib/music-catalog";
import { useOwnMusic } from "@/lib/use-own-music";

/** Advanced tuning's music list: the library and the listener's own files, loaded into the page's player. */
export default function TuningMusicList({ playingName, libraryIndex, onLibrary, onFile }: {
  playingName: string; libraryIndex: number; onLibrary: (index: number) => void; onFile: (file: File) => void;
}) {
  const { own, add } = useOwnMusic();
  const [file, setFile] = useState<File | null>(null);
  const rows = useMemo<MusicRow[]>(() => [...own.map(row => ({ ...row, own: true })), ...listeningPool], [own]);
  // The player may have moved on to a library or folder song since this file was picked.
  const mine = libraryIndex < 0 && file && file.name === playingName ? own.findIndex(row => row.file === file) : -1;
  function play(next: File) { setFile(next); onFile(next); }
  return <MusicList rows={rows} heading="Choose music" selected={mine >= 0 ? mine : libraryIndex >= 0 ? own.length + libraryIndex : -1}
    onAdd={files => void add(files).then(added => { if (added[0]) play(added[0].file); })}
    onSelect={index => index < own.length ? play(own[index].file) : onLibrary(index - own.length)}/>;
}
