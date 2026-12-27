import { decodeOutline, type SongOutline } from "@/lib/song-outline";
import { waveformRecordingId } from "@/lib/waveform-peaks";

const loaded = new Map<string, SongOutline>();

/** The outline of one library song, or null for a recording without one. Rejects when it cannot be loaded. An empty
 *  address only loads the list of songs, so the first song comes sooner. */
export async function loadCuratedWaveform(url: string): Promise<SongOutline | null> {
  const id = waveformRecordingId(url), known = id && loaded.get(id);
  if (known) return known;
  const at = Object.keys((await import("@/data/song-strokes.json")).default).indexOf(id ?? "");
  if (!id || at < 0) return null;
  // Eight songs a pack, in the order of the list. scripts/prepare-song-outlines.mjs writes both.
  const pack: { default: Record<string, [outline: string, levels: string]> } = await import(`../data/song-outlines/${String(at >> 3).padStart(2, "0")}.json`);
  const outline = decodeOutline(...pack.default[id]);
  if (outline) loaded.set(id, outline);
  return outline;
}
