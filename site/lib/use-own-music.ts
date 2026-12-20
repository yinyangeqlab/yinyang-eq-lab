"use client";
import { useCallback, useState } from "react";
import { readAudioFileTags } from "@/lib/audio-file-tags";

/** A song from the listener's device, with the title, artist, album, genre and cover read from the file itself. Nothing is uploaded. */
export type OwnTrack = { file: File; title: string; artist: string; album?: string; genre?: string; art?: Blob };

/** The listener's own songs for one page visit. Adding files reads their tags on the device. */
export function useOwnMusic() {
  const [own, setOwn] = useState<OwnTrack[]>([]);
  const add = useCallback(async (files: readonly File[]) => {
    const added: OwnTrack[] = [];
    for (const file of files.slice(0, 20)) {
      const tags = await readAudioFileTags(file).catch(() => ({} as Awaited<ReturnType<typeof readAudioFileTags>>));
      added.push({ file, title: tags.title || file.name.replace(/\.[^.]+$/, ""), artist: tags.artist || "Your music", album: tags.album, genre: tags.genre, art: tags.art });
    }
    if (added.length) setOwn(rows => [...added, ...rows.filter(row => !added.some(next => next.file.name === row.file.name && next.file.size === row.file.size))].slice(0, 40));
    return added;
  }, []);
  return { own, add };
}
