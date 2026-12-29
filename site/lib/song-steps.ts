import { listeningPool } from "@/lib/music-catalog";
import { musicDisplayTitle } from "@/lib/music-display";
import { currentMusicChoices, withoutOwnDownvotes } from "@/lib/music-preferences";
import { byTitle } from "@/lib/search";

/** One song of a player: the address of a library song, or a file from the listener's device. */
export type SongKey = string | File;
/** The songs heard on this visit, and which of them is on now. */
export type SongTrail = { heard: readonly SongKey[]; at: number };
export const NO_TRAIL: SongTrail = { heard: [], at: -1 };
const LONGEST = 200;

/** Every library song in the order the Jukebox lists them. */
export const songsByTitle = listeningPool.map(track => ({
  url: track.url, filename: track.filename, artist: track.artist,
  title: musicDisplayTitle(track.title) + (track.versionLabel ? " · " + track.versionLabel : ""),
})).sort((a, b) => byTitle(a.title, b.title) || byTitle(a.artist, b.artist));
const LIBRARY = songsByTitle.map(song => song.url);

/** A song that was chosen any other way comes after the one before it, and what was ahead no longer counts. */
export function hearSong(trail: SongTrail, song: SongKey): SongTrail {
  if (trail.heard[trail.at] === song) return trail;
  const heard = [...trail.heard.slice(0, trail.at + 1), song].slice(-LONGEST);
  return { heard, at: heard.length - 1 };
}

function neighbour(list: readonly SongKey[], song: SongKey, direction: 1 | -1, skip: (song: SongKey) => boolean): SongKey | undefined {
  const from = list.indexOf(song), start = from >= 0 ? from : direction > 0 ? -1 : list.length;
  for (let moved = 1; moved <= list.length; moved++) {
    const next = list[(start + direction * moved + list.length * 2) % list.length];
    if (next !== song && !skip(next)) return next;
  }
}

/** Back returns to the song heard before this one, and Next goes forward again. Past either end they follow the list. Next leaves out the songs to skip, and Back only those not heard yet. */
export function stepSong(trail: SongTrail, song: SongKey, direction: 1 | -1, list: readonly SongKey[], skip: (song: SongKey) => boolean = () => false): { song: SongKey; trail: SongTrail } | null {
  const now = hearSong(trail, song);
  let at = now.at + direction;
  while (direction > 0 && at < now.heard.length && skip(now.heard[at])) at++;
  const heard = now.heard[at];
  if (heard !== undefined) return { song: heard, trail: { heard: now.heard, at } };
  const next = neighbour(list, song, direction, skip);
  if (next === undefined) return null;
  return { song: next, trail: direction > 0 ? hearSong(now, next) : { heard: [next, ...now.heard].slice(0, LONGEST), at: 0 } };
}

export const isDownvoted = (song: SongKey) => typeof song === "string" && currentMusicChoices()[song] === "pass";

/** Any library song except the one on now and the listener's own downvotes. */
export function randomSong(except?: string): string | undefined {
  const songs = listeningPool.filter(track => track.url !== except), kept = withoutOwnDownvotes(songs, currentMusicChoices());
  return kept[Math.floor(Math.random() * kept.length)]?.url ?? except;
}
/** What Back and Next go through: the listener's own files while one of them plays, else the library. */
export const songList = (song: SongKey, files: readonly File[]): readonly SongKey[] => typeof song !== "string" && files.length > 1 && files.includes(song) ? files : LIBRARY;
