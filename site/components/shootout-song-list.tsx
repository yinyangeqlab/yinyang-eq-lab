"use client";
import { JukeboxPicker } from "@/components/jukebox-button";

/**
 * The Shootout's library song chooser: one song to keep, or covers to press into a playlist. "ids" are catalog addresses.
 * Music from the listener's device is chosen in the player instead, where it is checked for the test.
 */
export default function ShootoutSongList({ mode, ids, heading, onChange }: { mode: "song" | "playlist"; ids: readonly string[]; heading?: string; onChange: (ids: string[]) => void }) {
  if (mode === "song") return <JukeboxPicker key="song" compact allowFiles={false} heading={heading ?? "Song to keep"} selectedUrl={ids[0]} action="Keep this song" onPick={row => onChange([row.id])}/>;
  return <JukeboxPicker key="playlist" compact allowFiles={false} heading={heading ?? `My playlist · ${ids.length} chosen`} selectedUrl={ids[0]} picks={ids}
    onPick={row => onChange(ids.includes(row.id) ? ids.filter(other => other !== row.id) : [...ids, row.id])}/>;
}
