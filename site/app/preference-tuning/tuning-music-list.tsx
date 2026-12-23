"use client";
import { useState } from "react";
import { JukeboxPicker } from "@/components/jukebox-button";
import { useOwnMusic } from "@/lib/use-own-music";
import { listeningPool } from "@/lib/music-catalog";

/** Advanced Tuning's Jukebox: the library and the listener's own files, loaded into the page's player. */
export default function TuningMusicList({ playingName, libraryIndex, onLibrary, onFile }: {
  playingName: string; libraryIndex: number; onLibrary: (index: number) => void; onFile: (file: File) => void;
}) {
  const { own, add } = useOwnMusic();
  const [file, setFile] = useState<File | null>(null);
  // The player may have moved on to a library or folder song since this file was picked.
  const mine = libraryIndex < 0 && file && file.name === playingName ? file : undefined;
  return <JukeboxPicker compact files={own} addFiles={add} selectedFile={mine} selectedUrl={listeningPool[libraryIndex]?.url}
    onPick={row => { if (row.file) { setFile(row.file); onFile(row.file); } else onLibrary(row.index); }}/>;
}
