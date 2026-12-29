"use client";
import { useEffect, useRef } from "react";
import { hearSong, isDownvoted, NO_TRAIL, songList, stepSong, type SongKey, type SongTrail } from "@/lib/song-steps";

/** Back and Next for one player. `choose` loads the song; the trail moves only once that song is the player's. */
export function useSongSteps(song: SongKey | null, files: readonly File[], choose: (song: SongKey) => void) {
  const trail = useRef<SongTrail>(NO_TRAIL), planned = useRef<{ song: SongKey; trail: SongTrail } | null>(null);
  useEffect(() => {
    if (song !== null) trail.current = planned.current?.song === song ? planned.current.trail : hearSong(trail.current, song);
    planned.current = null;
  }, [song]);
  return (direction: 1 | -1) => {
    if (song === null) return;
    planned.current = stepSong(trail.current, song, direction, songList(song, files), isDownvoted);
    if (planned.current) choose(planned.current.song);
  };
}
