import measured from "@/data/song-peaks.json";
import { unpackSongPeaks, type SongPeaks } from "./song-peaks";
import { waveformRecordingId } from "./waveform-peaks";

const songs = new Map<string, SongPeaks>();
/** The measured peaks of one of the site's own recordings (scripts/prepare-song-peaks.mjs). */
export function curatedSongPeaks(fileUrl: string | null | undefined): SongPeaks | undefined {
  const id = fileUrl ? waveformRecordingId(fileUrl) : null, row = id ? (measured as Record<string, number[]>)[id] : undefined;
  if (!id || !row) return undefined;
  return songs.get(id) ?? songs.set(id, unpackSongPeaks(row)).get(id)!;
}
