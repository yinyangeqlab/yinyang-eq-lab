"use client";
import type { JukeboxProps } from "@/components/jukebox";
import JukeboxButton from "@/components/jukebox-button";
import { listeningPool } from "@/lib/music-catalog";

/** Keep previews in the sheet. The waveform and dynamics in Music belong to the tuning player. */
export default function TuningMusicList({ libraryIndex, onLibrary, onFile, ...library }: Pick<JukeboxProps, "files" | "addFiles" | "selectedFile" | "genreChoice"> & {
  libraryIndex: number; onLibrary: (index: number) => void; onFile: (file: File) => void;
}) {
  return <JukeboxButton {...library} selectedUrl={listeningPool[libraryIndex]?.url}
    onPick={row => { if (row.file) onFile(row.file); else onLibrary(row.index); }}/>;
}
