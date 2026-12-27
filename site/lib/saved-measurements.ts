import type { HeadphoneMeasurement } from "./measurement";
import { forgetHeadphone } from "./shared-setup";

export const SAVED_MEASUREMENTS_KEY = "target-lab-measurements";

/** The headphone measurements saved in this browser, without anything damaged. Throws only when browser storage cannot be read, so a page can
 * keep what it already shows. */
export function readSavedMeasurements(): HeadphoneMeasurement[] {
  return storedRows<HeadphoneMeasurement>(SAVED_MEASUREMENTS_KEY).filter(row => row && typeof row.id === "string" && typeof row.name === "string" && Array.isArray(row.points) && row.points.length > 1);
}

type Row = { id: string };
/** A list as it is stored now, also with rows that cannot be read. Throws when browser storage cannot be read. */
function storedRows<T extends Row>(key: string): T[] {
  const text = localStorage.getItem(key);
  try { const rows: unknown = JSON.parse(text || "[]"); return Array.isArray(rows) ? rows : []; } catch { return []; }
}
/** The list with these rows: each in the place of the one with its ID, whose unknown fields stay, or at the end. */
export const withRows = <T extends Row>(list: T[], rows: T[]) => rows.reduce((all, row) => all.some(item => item?.id === row.id) ? all.map(item => item?.id === row.id ? { ...item, ...row } : item) : [...all, row], list);
/** Saves these rows in a list that other tabs and Sync change too, so everything else stays as it is stored now. Throws when browser storage
 * cannot be read or written. */
export function saveRows<T extends Row>(key: string, rows: T[]) { localStorage.setItem(key, JSON.stringify(withRows(storedRows<T>(key), rows))); }
/** The new list, with the objects of the rows that did not change. `known` are further objects to keep. */
export function sameRows<T extends Row>(shown: T[], next: T[], known: T[] = []): T[] {
  const old = new Map([...shown, ...known].map(row => [row.id, row]));
  const rows = next.map(row => { const before = old.get(row.id); return before && JSON.stringify(before) === JSON.stringify(row) ? before : row; });
  return rows.length === shown.length && rows.every((row, i) => row === shown[i]) ? shown : rows;
}

/** Removes one saved headphone measurement from this browser. Returns false when browser storage cannot be
 * read or written, so the caller can say so and keep the row. The caller asks the listener to confirm first. */
export function removeSavedMeasurement(id: string): boolean {
  try {
    const rows = storedRows(SAVED_MEASUREMENTS_KEY);
    if (rows.some(row => row?.id === id)) localStorage.setItem(SAVED_MEASUREMENTS_KEY, JSON.stringify(rows.filter(row => row?.id !== id)));
    forgetHeadphone(id);
    return true;
  } catch { return false; }
}
