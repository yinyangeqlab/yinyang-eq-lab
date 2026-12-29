/** How loud the site's players play. At full volume every song is as loud as its peaks allow, EQ included. */
import type { PeqFilter } from "./autoeq";
import { filterResponse } from "./eq-response";
import { MUSIC_SPECTRUM } from "./music-spectrum";
import { loudnessChange } from "./passage-loudness";
import { PLAY_CEILING_DB, peakLimitDb, songLoudnessChange, type SongPeaks } from "./song-peaks";

/** Match recording loudness brings songs to this level, or as close as their peaks allow. */
export const MATCHED_SONG_LUFS = -14;

/** A compressor that only guards the ceiling. Web Audio compressors also raise everything by a fixed amount, which the
 * specification sets at 0.6 of what they take off a full-scale signal, so a level that runs through this one leaves `addsDb` out. */
export function ceilingGuard(context: BaseAudioContext) {
  const node = context.createDynamicsCompressor(), ratio = 20;
  node.threshold.value = PLAY_CEILING_DB; node.knee.value = 0; node.ratio.value = ratio;
  node.attack.value = .003; node.release.value = .08;
  return { node, addsDb: .6 * -PLAY_CEILING_DB * (1 - 1 / ratio) };
}

/** Use the fallback while a song is unknown. An actual overload can require a lower gain. */
export function loudestGainDb(song: SongPeaks | undefined, filters: readonly PeqFilter[], rate: number, safeDb: number) {
  return loudestSharedGainDb(song, [{ filters, trimDb: 0 }], rate, safeDb);
}

/** Typical music, over the range that counts in a measured song. */
const TYPICAL = MUSIC_SPECTRUM.filter(([hz]) => hz >= 20 && hz <= 16000);
/** The trims, in dB, that make several EQs equally loud on this song: each takes back exactly what its EQ changes. Typical
 * music stands in until the song has been measured. Only the difference between the trims matters, because all sides get one
 * more gain together afterwards. */
export function matchedTrimsDb(song: SongPeaks | undefined, sides: readonly (readonly PeqFilter[])[], rate: number) {
  return sides.map(filters => {
    const gainAt = filterResponse([...filters], rate);
    return -(song?.heard.some(power => power > 0) ? songLoudnessChange(song, gainAt) : loudnessChange(TYPICAL, TYPICAL.map(([hz]) => gainAt(hz))));
  });
}

/** One gain for sides that were matched with their own trims, so the comparison stays as it is and the higher peak fits. */
export function loudestSharedGainDb(song: SongPeaks | undefined, sides: readonly { filters: readonly PeqFilter[]; trimDb: number }[], rate: number, safeDb: number) {
  if (!song || !(song.peak > 0)) return safeDb;
  const highest = Math.max(...sides.map(({ filters, trimDb }) => trimDb + peakLimitDb(song, filterResponse([...filters], rate), { filters, rate })));
  // A nearly silent recording is not raised without end.
  const estimated = Math.max(safeDb, Math.min(safeDb + 40, PLAY_CEILING_DB - highest));
  // The fallback assumes a source at or below full scale. A packaged recording
  // can already exceed it between samples, even on a side with no processing.
  if (!song.truePeak48) return estimated;
  const dryTrim = Math.max(...sides.filter(side => side.filters.every(filter => filter.gain === 0)).map(side => side.trimDb));
  return Math.min(estimated, PLAY_CEILING_DB - 20 * Math.log10(song.truePeak48) - dryTrim);
}

/** One recording: its measured loudness and its peaks, each if known. */
export type LibraryRecording = { lufs?: number; peaks?: SongPeaks };
/** The gain, in dB, for a song in the Music Library. Matched songs meet at one level, versions of the same song always
 * do, and an EQ is made up for as far as the peaks allow. `eqChangeDb` is what the EQ does to typical music, without a preamp. */
export function librarySongGainDb({ song, versions, filters, rate, safeDb, eqChangeDb, match }: {
  song: LibraryRecording; versions: readonly LibraryRecording[]; filters: readonly PeqFilter[]; rate: number; safeDb: number; eqChangeDb: number; match: boolean;
}) {
  const most = (recording: LibraryRecording) => loudestGainDb(recording.peaks, filters, rate, safeDb);
  if (!match || !Number.isFinite(song.lufs)) return most(song);
  const level = Math.min(MATCHED_SONG_LUFS, ...[song, ...versions].filter(row => Number.isFinite(row.lufs)).map(row => row.lufs! + eqChangeDb + most(row)));
  return level - song.lufs! - eqChangeDb;
}
