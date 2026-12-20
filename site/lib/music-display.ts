// FMA's per-recording disclosure covers generation of all or part of the music.
// Match the source ID only. Never infer a label from an artist, title or cover.
const aiRecordings = new Set([
  "https://freemusicarchive.org/music/soundwave-sphere/single/neon-collapse/",
  "https://freemusicarchive.org/music/soundwave-sphere/single/dark-desiresmp3/",
  "https://freemusicarchive.org/music/soundwave-sphere/single/eternal-lightmp3/",
]);
export const aiMusicNote = "This recording contains AI-generated music, in whole or in part.";
export const isAiMusic = (url?: string | null) => !!url && aiRecordings.has(url.split("#")[0]);
export function musicDisplayTitle(title: string, url?: string | null): string {
  return (isAiMusic(url) ? "[AI] " : "") + title.replace(/\.(mp3|flac|wav|m4a|aac|ogg|opus|aiff?)$/i, "");
}
export function isAnalysisNote(focus: string): boolean { return /borderline|conflicting measures|review required|plateaus?|processing cause|full-track category|peak contrast|dense[/]flattened|repeated-plateau/i.test(focus); }
