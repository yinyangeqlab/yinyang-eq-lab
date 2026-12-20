"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { readAudioFileTags } from "@/lib/audio-file-tags";

/** A song from the listener's device, with the title, artist and cover read from the file itself. Nothing is uploaded. */
export type OwnTrack = { file: File; title: string; artist: string; art?: string };

/** The listener's own songs for one page visit. Adding files reads their tags on the device. */
export function useOwnMusic() {
  const [own, setOwn] = useState<OwnTrack[]>([]);
  const covers = useRef<string[]>([]);
  useEffect(() => () => { for (const url of covers.current) URL.revokeObjectURL(url); }, []);
  const add = useCallback(async (files: readonly File[]) => {
    const added: OwnTrack[] = [];
    for (const file of files.slice(0, 20)) {
      const tags = await readAudioFileTags(file).catch(() => ({} as Awaited<ReturnType<typeof readAudioFileTags>>));
      const art = tags.art ? URL.createObjectURL(tags.art) : undefined;
      if (art) covers.current.push(art);
      added.push({ file, title: tags.title || file.name.replace(/\.[^.]+$/, ""), artist: tags.artist || "Your music", art });
    }
    if (added.length) setOwn(rows => [...added, ...rows.filter(row => !added.some(next => next.file.name === row.file.name && next.file.size === row.file.size))].slice(0, 40));
    return added;
  }, []);
  return { own, add };
}
