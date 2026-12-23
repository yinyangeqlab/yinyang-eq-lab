// Which parts a downloaded file's name holds, in which order. One choice for every place that makes an EQ, kept in this browser.
export const NAME_PARTS = {
  headphones: "Headphones", target: "Target", bands: "Bands", kind: "What is in the file", format: "App or format",
  fitter: "Fitter", rate: "Sample rate", date: "Date", time: "Time", site: "Site name",
} as const;
export type NamePartId = keyof typeof NAME_PARTS;
export type NameOrder = { id: NamePartId; on: boolean }[];
export type NamePreset = { name: string; order: NameOrder };
export type NameSettings = { order: NameOrder; presets: NamePreset[] };
/** Always kept, so an EQ and its Channel Match never get the same name. */
export const FIXED_PART: NamePartId = "kind";
export const MAX_NAME_PRESETS = 12;
export const MAX_PRESET_NAME = 40;
export const NAME_SETTINGS_KEY = "yinyang-export-names-v1";
const ids = Object.keys(NAME_PARTS) as NamePartId[];
const order = (on: NamePartId[]): NameOrder => ids.map(id => ({ id, on: on.includes(id) }));
export const DEFAULT_ORDER = order(["headphones", "target", "bands", "kind", "format", "site"]);
export const DEFAULT_NAMES: NameSettings = { order: DEFAULT_ORDER, presets: [] };

/** Any stored value as a full list: unknown parts are dropped, missing ones are added unticked. */
function safeOrder(value: unknown): NameOrder {
  const seen = new Set<string>(), rows: NameOrder = [];
  for (const row of Array.isArray(value) ? value : []) {
    if (!ids.includes(row?.id) || seen.has(row.id)) continue;
    seen.add(row.id); rows.push({ id: row.id, on: row.on === true || row.id === FIXED_PART });
  }
  return rows.length ? [...rows, ...ids.filter(id => !seen.has(id)).map(id => ({ id, on: id === FIXED_PART }))] : DEFAULT_ORDER;
}
export function parseNameSettings(text: string | null): NameSettings {
  try {
    const value = JSON.parse(text ?? "null");
    if (!value || typeof value !== "object") return DEFAULT_NAMES;
    const names = new Set<string>(), presets: NamePreset[] = [];
    for (const row of Array.isArray(value.presets) ? value.presets : []) {
      const name = typeof row?.name === "string" ? row.name.trim().slice(0, MAX_PRESET_NAME) : "";
      if (!name || names.has(name) || presets.length >= MAX_NAME_PRESETS) continue;
      names.add(name); presets.push({ name, order: safeOrder(row.order) });
    }
    return { order: safeOrder(value.order), presets };
  } catch { return DEFAULT_NAMES; }
}
export const sameOrder = (a: NameOrder, b: NameOrder) => a.length === b.length && a.every((row, i) => row.id === b[i].id && row.on === b[i].on);

let cachedText: string | null | undefined, cached = DEFAULT_NAMES;
/** The current choice. The same object comes back until it changes. */
export function readNameSettings(): NameSettings {
  if (typeof window === "undefined") return DEFAULT_NAMES;
  let text: string | null = null;
  try { text = window.localStorage.getItem(NAME_SETTINGS_KEY); } catch { return cached; }
  if (text !== cachedText) { cachedText = text; cached = parseNameSettings(text); }
  return cached;
}
const listeners = new Set<() => void>();
export function watchNameSettings(listener: () => void) {
  listeners.add(listener); window.addEventListener("storage", listener);
  return () => { listeners.delete(listener); window.removeEventListener("storage", listener); };
}
/** False when this browser refuses storage. The choice then lasts until the page closes. */
export function saveNameSettings(next: NameSettings) {
  let stored = true;
  try { window.localStorage.setItem(NAME_SETTINGS_KEY, JSON.stringify(next)); cachedText = undefined; } catch { stored = false; cached = next; }
  listeners.forEach(listener => listener());
  return stored;
}
