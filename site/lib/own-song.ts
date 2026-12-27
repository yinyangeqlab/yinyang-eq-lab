import { canAnalyzePreview } from "./local-preview-waveform";
import { analyzeTrack as analyze, type TrackAnalysis } from "./loudness";

export const SONG_TOO_LONG = "Too long to measure.";

/** The length of a song as the browser reads it from the file, without decoding it. Not a number when the file does not say. */
function songSeconds(file: File) {
  return new Promise<number>(resolve => {
    const audio = new Audio(), url = URL.createObjectURL(file);
    const finish = () => {
      clearTimeout(timer);
      audio.onloadedmetadata = audio.onerror = null;
      // A file the browser cannot read is not too long: the decoder refuses it and names its format.
      resolve(audio.error ? 1 : audio.duration);
      audio.removeAttribute("src"); audio.load(); URL.revokeObjectURL(url);
    };
    const timer = setTimeout(finish, 5000);
    audio.preload = "metadata"; audio.onloadedmetadata = audio.onerror = finish;
    audio.src = url;
  });
}

/** Whether a song can be decoded without filling the memory of a phone. A file without a length counts as 320 kb/s. */
export async function songFitsMemory(file: File) {
  const seconds = await songSeconds(file);
  return canAnalyzePreview(file, Number.isFinite(seconds) ? seconds : file.size / 40_000);
}

/** Measures a song like analyzeTrack in loudness.ts, but never decodes one that is too long. */
export async function analyzeTrack(file: File, source?: Promise<AudioBuffer>, onDecoded?: (song: AudioBuffer) => void): Promise<TrackAnalysis> {
  if (!source && !await songFitsMemory(file)) throw new Error(SONG_TOO_LONG);
  return analyze(file, source, onDecoded);
}
