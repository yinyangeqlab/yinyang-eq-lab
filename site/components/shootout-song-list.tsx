"use client";
import MusicList from "@/components/music-list";
import { listeningPool } from "@/lib/music-catalog";

/**
 * The Shootout's library song chooser: one song to keep, or a playlist to tick. "ids" are catalog addresses.
 * Music from the listener's device is chosen in the player instead, where it is checked for the test.
 */
export default function ShootoutSongList({ mode, ids, onChange }: { mode: "song" | "playlist"; ids: readonly string[]; onChange: (ids: string[]) => void }) {
  const place = (id: string) => listeningPool.findIndex(track => track.url === id);
  if (mode === "song") return <MusicList rows={listeningPool} heading="Song to keep" selected={place(ids[0] ?? "")} controlKey={index => `song:${listeningPool[index].url}`}
    onSelect={index => onChange([listeningPool[index].url])}/>;
  return <MusicList rows={listeningPool} heading={`My playlist · ${ids.length} chosen`} many={ids.map(place).filter(index => index >= 0)} controlKey={index => `playlist:${listeningPool[index].url}`}
    onSelect={index => { const id = listeningPool[index].url; onChange(ids.includes(id) ? ids.filter(other => other !== id) : [...ids, id]); }}/>;
}
