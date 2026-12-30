/**
 * How the listener's headphones are worn and wired. Swap is for headphones worn the other way around: the music changes
 * sides before the EQ, so each earpiece keeps its own left or right correction. Polarity inverts an earpiece that is
 * wired backwards. Both belong to this browser and its headphones, so they are not part of Sync.
 */
export const POLARITIES = { original: "Original", left: "Invert left", right: "Invert right", both: "Invert both" } as const;
export type Polarity = keyof typeof POLARITIES;
export type EarSetup = { swap: boolean; polarity: Polarity };

const KEY = "yinyang-ear-setup-v1";
const CHANGED = "yinyang-ear-setup";
/** Applies in this tab when the browser keeps nothing. */
let unsaved: string | null = null;

/** The stored text: a stable value for useSyncExternalStore. */
export function earSetupSnapshot() {
  try { return unsaved ?? localStorage.getItem(KEY) ?? ""; } catch { return unsaved ?? ""; }
}
export function parseEarSetup(raw: string): EarSetup {
  try {
    const saved = JSON.parse(raw || "{}") as Partial<EarSetup> | null;
    return { swap: saved?.swap === true, polarity: Object.hasOwn(POLARITIES, String(saved?.polarity)) ? saved!.polarity as Polarity : "original" };
  } catch { return { swap: false, polarity: "original" }; }
}
export const readEarSetup = () => parseEarSetup(earSetupSnapshot());
export function writeEarSetup(change: Partial<EarSetup>) {
  const next = JSON.stringify({ ...readEarSetup(), ...change });
  try { localStorage.setItem(KEY, next); unsaved = null; } catch { unsaved = next; }
  window.dispatchEvent(new Event(CHANGED));
}
export function subscribeEarSetup(listener: () => void) {
  if (typeof window === "undefined") return () => {};
  const other = (event: StorageEvent) => { if (event.key === KEY || event.key === null) listener(); };
  window.addEventListener(CHANGED, listener);
  window.addEventListener("storage", other);
  return () => { window.removeEventListener(CHANGED, listener); window.removeEventListener("storage", other); };
}

/** The setting as it is kept with a result, for example "swapped/left". "changed" means it changed while the listener compared. */
export const earSetupCode = ({ swap, polarity }: EarSetup) => `${swap ? "swapped" : "normal"}/${polarity}`;
export const isEarSetupCode = (value: unknown): value is string => typeof value === "string" && /^(?:changed|(?:normal|swapped)\/(?:original|left|right|both))$/.test(value);
export function earSetupLabel(code: unknown) {
  if (!isEarSetupCode(code)) return "Not recorded";
  if (code === "changed") return "Changed while listening";
  const [side, polarity] = code.split("/") as [string, Polarity];
  return [side === "swapped" && "Swapped", polarity !== "original" && POLARITIES[polarity]].filter(Boolean).join(" · ") || "Original";
}
