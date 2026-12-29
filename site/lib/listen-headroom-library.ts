import type { ListenScan } from "./listen-headroom-stream";
import { listenProfileKey } from "./listen-headroom-catalog";
import { storedListenPeaks } from "./listen-headroom-storage";

export type LibrarySource = { sha256: string; url: string; seconds: number; frames48?: number };
type Pair = [number, number];
type Profile = {
  rate: number;
  key: string;
  impulses: ListenScan["impulses"];
  songs: Map<string, { peak: number; duration: number }>;
};

// In-memory index for the current page. Each profile owns a copy of the
// correction used for playback, so a change in even one sample is a miss.
export function libraryPeakCache() {
  const profiles: Profile[] = [];
  function profile(rate: number, key: string, impulses: ListenScan["impulses"], create: boolean) {
    const index = profiles.findIndex(entry => entry.rate === rate && entry.key === key &&
      (!entry.impulses ? !impulses : impulses && entry.impulses.every((old, i) =>
        old.length === impulses[i].length && old.every((x, j) => x === impulses[i][j]))));
    if (index !== -1) {
      const [entry] = profiles.splice(index, 1);
      profiles.push(entry);
      return entry;
    }
    if (!create) return;
    const entry: Profile = {
      rate, key, impulses: impulses && [impulses[0].slice(), impulses[1].slice()], songs: new Map()
    };
    profiles.push(entry);
    if (profiles.length > 8) profiles.shift();
    return entry;
  }
  return (source: LibrarySource, { rate, chains, impulses }: Omit<ListenScan, "frames">) => {
    if (chains.length !== 2 || !/^[0-9a-f]{64}$/.test(source.sha256) ||
        !(source.seconds > 0) || !Number.isFinite(source.seconds) || !source.url) return;
    const keys = chains.map(listenProfileKey);
    const storage = storedListenPeaks(source.sha256, rate, keys, impulses).catch(() => undefined);
    function retain(key: string, duration: number, value: number) {
      const songs = profile(rate, key, impulses, true)!.songs;
      const peak = Math.max(value, songs.get(source.sha256)?.peak ?? 0);
      songs.set(source.sha256, { duration, peak });
      if (songs.size > 256) songs.delete(songs.keys().next().value!);
      return peak;
    }
    // Container duration is rounded and can include encoder padding. Require
    // a much closer match to the actual measured duration on a second listen.
    function matches(audio: HTMLAudioElement) {
      return !audio.error && audio.currentSrc === source.url && audio.src === source.url &&
        Number.isFinite(audio.duration) && Math.abs(audio.duration - source.seconds) <= .25;
    }
    return {
      matches,
      async restore() {
        const saved = await storage;
        saved?.peaks.forEach((row, i) => {
          if (row && Math.abs(row.duration - source.seconds) <= .25) retain(keys[i], row.duration, row.peak);
        });
      },
      lookup(audio: HTMLAudioElement): Pair | undefined {
        if (!matches(audio)) return;
        const [a, b] = keys.map(key => profile(rate, key, impulses, false)?.songs.get(source.sha256));
        if (a && b && Math.abs(a.duration - audio.duration) <= .05 && Math.abs(b.duration - audio.duration) <= .05)
          return [a.peak, b.peak];
      },
      remember(audio: HTMLAudioElement, peaks: Pair) {
        if (!matches(audio) || peaks.some(p => !Number.isFinite(p) || p < 1e-4)) return;
        const duration = audio.duration, maxima = keys.map((key, i) => retain(key, duration, peaks[i]));
        void storage.then(saved => saved?.save(duration, maxima));
      }
    };
  };
}

export const libraryProfile = libraryPeakCache();

// Some AAC containers include padding that never reaches Web Audio. Accept a
// shorter render only if its clock covers the independently decoded recording.
// The native played range must still cover the whole container.
export function coversRecording(frames: number, rate: number, duration: number, frames48?: number) {
  if (!Number.isSafeInteger(frames) || frames <= 0) return false;
  if (frames >= Math.floor((duration - .05) * rate)) return true;
  return !!frames48 && Math.abs(frames48 / 48000 - duration) <= .25 &&
    frames >= Math.floor(frames48 * rate / 48000);
}

/** A native ended event alone also follows a seek near the end. Check the
 * actual played range in addition to monitoring interruptions and the EQ clock. */
export function playedWholeStream(audio: HTMLAudioElement) {
  if (!audio.ended || audio.error || audio.seeking || audio.loop || audio.playbackRate !== 1 ||
      !Number.isFinite(audio.duration) || audio.duration <= 0) return false;
  const ranges = audio.played;
  return ranges.length === 1 && ranges.start(0) === 0 && ranges.end(0) >= audio.duration - .05;
}
