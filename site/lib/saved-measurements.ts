import { forgetHeadphone } from "./shared-setup";

const SAVED_MEASUREMENTS_KEY = "target-lab-measurements";

/** Removes one saved headphone measurement from this browser. Returns false when browser storage cannot be
 * read or written, so the caller can say so and keep the row. The caller asks the listener to confirm first. */
export function removeSavedMeasurement(id: string): boolean {
  try {
    const rows: unknown = JSON.parse(window.localStorage.getItem(SAVED_MEASUREMENTS_KEY) || "[]");
    if (Array.isArray(rows) && rows.some(row => row?.id === id)) {
      window.localStorage.setItem(SAVED_MEASUREMENTS_KEY, JSON.stringify(rows.filter(row => row?.id !== id)));
    }
    forgetHeadphone(id);
    return true;
  } catch { return false; }
}
