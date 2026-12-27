export type SongSuggestion = { title: string; artist: string; album?: string; recordingId?: string };

const normalize = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");

/** The suggestion a file is named after. Different artists have songs of the same title, so the name has to hold both: the title
 * last with the artist before it, or the title and then the artist. Besides them only track numbers and the suggestion's own album may
 * stand there: any other part can be the real title, as in "Artist - Song - Album" with an album named after one of its songs. */
export function matchSongSuggestion(filename: string, suggestions: SongSuggestion[]): SongSuggestion | null {
  const stem = filename.replace(/\.[^.]+$/, "");
  const parts = stem.split(/\s+[-–—]\s+/).map(normalize).filter(Boolean);
  const whole = normalize(stem);
  const matches = suggestions.filter(song => {
    const title = normalize(song.title), artist = normalize(song.artist), album = normalize(song.album ?? "");
    if (!title || !artist) return false;
    const names = parts.filter(part => [title, artist, album].includes(part) || !/^\d+$/.test(part)), before = names.slice(0, -1);
    return names.at(-1) === title && before.includes(artist) && before.every(part => [title, artist, album].includes(part))
      || names.length === 2 && names[0] === title && names[1] === artist
      || whole === `${artist} ${title}` || whole === `${title} ${artist}`;
  });
  return matches.length === 1 ? matches[0] : null;
}
