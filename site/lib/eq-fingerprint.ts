import { fitSampleRate } from "./fitter-settings";
import { safeLibraryEq, type LibraryEq } from "./music-library-eq";
import { inputFingerprint } from "./shared-setup";

/** Tells whether a draft's saved EQ has changed. Drafts already kept in browsers hold this form, so it must stay the same. */
export const savedEqFingerprint = (eq: Pick<LibraryEq, "filters" | "preamp" | "channelMatch" | "measurementId">) => inputFingerprint([eq.filters, eq.preamp, eq.channelMatch, eq.measurementId]);

const sounds = new WeakMap<LibraryEq, string>();
function sound(eq: LibraryEq) {
  let print = sounds.get(eq);
  if (!print) { print = `${savedEqFingerprint(eq)}@${fitSampleRate(eq)}`; sounds.set(eq, print); }
  return print;
}
/** The EQ in the collection with these filters, preamp, sample rate, Channel Match and headphones. Saving them again would only add a copy. */
export function savedCopy(rows: LibraryEq[], eq: Pick<LibraryEq, "filters" | "preamp" | "sampleRate" | "channelMatch" | "measurementId">): LibraryEq | undefined {
  if (!rows.length) return undefined;
  try {
    // Saving sets the preamp again and tidies the Channel Match, so both are compared the way they would be saved.
    const print = sound(safeLibraryEq({ ...eq, id: "", name: "", source: "" }));
    return rows.find(row => sound(row) === print);
  } catch { return undefined; }
}
