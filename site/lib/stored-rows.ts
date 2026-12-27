// Saved headphones and private targets are lists that other tabs and Sync change too. A page that writes back the list it
// once read removes what was added since, and Sync then takes that for a deletion in every browser. So a change starts
// from the list as it is stored now, and touches one row only.
type Stored = Pick<Storage, "getItem" | "setItem">;
type Row = { id: string };

/** The list as it is stored now. Empty if it is missing or damaged; throws if the browser blocks storage. */
export function storedRows<T extends Row>(key: string, storage: Pick<Stored, "getItem"> = localStorage): T[] {
  const raw = storage.getItem(key);
  try { const rows: unknown = JSON.parse(raw || "[]"); return Array.isArray(rows) ? rows : []; } catch { return []; }
}
/** Changes the stored list and returns it. Throws if it cannot be saved. A change that returns every row as it was writes nothing. */
export function changeStoredRows<T extends Row>(key: string, change: (rows: T[]) => T[], storage: Stored = localStorage): T[] {
  const rows = storedRows<T>(key, storage), next = change(rows);
  if (next.length !== rows.length || next.some((row, index) => row !== rows[index])) storage.setItem(key, JSON.stringify(next));
  return next;
}
/** Changes one row. Fields this page does not know stay. A row that was deleted meanwhile does not come back. */
export const patchRow = <T extends Row>(rows: T[], id: string, fields: Partial<T>) => rows.map(row => row?.id === id ? { ...row, ...fields } : row);
/** Saves one row: in place of the one with its ID, or at the end. */
export const putRow = <T extends Row>(rows: T[], row: T) => rows.some(item => item?.id === row.id) ? patchRow(rows, row.id, row) : [...rows, row];
/** What a page says when the headphones it was asked to change are no longer stored. */
export const HEADPHONES_GONE = "These headphones were removed in another tab or through Sync, so this change was not saved.";
export const removeRow = <T extends Row>(rows: T[], id: string) => rows.filter(row => row?.id !== id);
/** The rows a page can draw. A damaged one stays in storage and is left out here, so it cannot take the page down. */
export const usableRows = <T extends Row & { name: string; points: unknown }>(rows: T[]) => rows.filter(row => row?.id && row.name && Array.isArray(row.points));
/** Keeps the objects of rows that did not change, so a list read again does not disturb a comparison that is running. */
export function sameRows<T extends Row>(shown: T[], next: T[]): T[] {
  const known = new Map(shown.map(row => [row.id, row]));
  const rows = next.map(row => { const old = known.get(row.id); return old && JSON.stringify(old) === JSON.stringify(row) ? old : row; });
  return rows.length === shown.length && rows.every((row, index) => row === shown[index]) ? shown : rows;
}
