import type { ReleaseNotes } from "./release-history";

/**
 * Updates that hold every word of the search. "update 286" names one update. A number alone finds the update with that
 * number and every note that mentions it, such as a 711 coupler or BS.1770.
 */
export function searchReleases(entries: readonly ReleaseNotes[], query: string): readonly ReleaseNotes[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean), text = words.join(" ");
  if (!text) return entries;
  const named = /^update ?(\d+)$/.exec(text);
  if (named) return entries.filter(entry => entry.update === Number(named[1]));
  const number = /^\d+$/.test(text) ? new RegExp(`(?<!\\d)${text}(?!\\d)`) : null;
  return entries.filter(entry => {
    if (number) return entry.update === Number(text) || number.test([entry.title, ...entry.changes].join(" "));
    const content = [`update${entry.update}`, entry.date, entry.title, ...entry.changes].join(" ").toLowerCase();
    return words.every(word => content.includes(word));
  });
}
