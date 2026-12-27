"use client";
import { useCallback, useRef, useState } from "react";
import { readAudioFileTags } from "@/lib/audio-file-tags";

/** A song from the listener's device, with the title, artist, album, genre and cover read from the file itself. Nothing is uploaded. */
export type OwnTrack = { file: File; title: string; artist: string; album?: string; genre?: string; art?: Blob };

const AT_ONCE = 20, IN_ALL = 40;
/** The songs that were added, and what to tell the listener when that was not all or older songs had to go. */
export type AddedTracks = OwnTrack[] & { notice?: string };

/** The listener's own songs for one page visit. Adding files reads their tags on the device. The song in `loaded` stays when older ones have to go. */
export function useOwnMusic() {
  const [own, setOwn] = useState<OwnTrack[]>([]), held = useRef(own);
  const add = useCallback(async (files: readonly File[], loaded?: File): Promise<AddedTracks> => {
    const added: AddedTracks = [];
    for (const file of files.slice(0, AT_ONCE)) {
      const tags = await readAudioFileTags(file).catch(() => ({} as Awaited<ReturnType<typeof readAudioFileTags>>));
      added.push({ file, title: tags.title || file.name.replace(/\.[^.]+$/, ""), artist: tags.artist || "Your music", album: tags.album, genre: tags.genre, art: tags.art });
    }
    if (!added.length) return added;
    const older = held.current.filter(row => !added.some(next => next.file.name === row.file.name && next.file.size === row.file.size));
    let room = IN_ALL - added.length - Number(older.some(row => row.file === loaded));
    const stay = older.filter(row => row.file === loaded || room-- > 0), gone = older.length - stay.length;
    held.current = [...added, ...stay];
    setOwn(held.current);
    added.notice = [
      files.length > AT_ONCE && `Added the first ${AT_ONCE} of ${files.length} songs. Add the others next.`,
      gone > 0 && `Your Music holds ${IN_ALL} songs, so ${gone} earlier ${gone === 1 ? "song was" : "songs were"} removed.`,
    ].filter(Boolean).join(" ");
    return added;
  }, []);
  return { own, add };
}
