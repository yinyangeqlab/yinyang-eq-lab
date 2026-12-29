import { CATALOG_VERSION } from "./listen-headroom-catalog";
import type { ListenScan } from "./listen-headroom-stream";

// Cleared with My Data, outside the Sync key list. Bound the table to two
// full A/B library passes plus recent changes. No titles, filters or audio.
const STORAGE = "target-lab-listen-peaks-v1";
const MAX_ROWS = 1024;
type Row = [key: string, milliseconds: number, hundredthsDb: number, checksum: number];

// Detect damaged rows, including a value accidentally assigned to another key.
// This is a local cache, never evidence for a trial or a server decision.
function check(key: string, ms: number, db: number) {
  let sum = 0;
  for (const ch of key + "/" + ms + "/" + db) sum = Math.imul(sum, 31) + ch.charCodeAt(0) | 0;
  return sum;
}

function load() {
  const rows = new Map<string, Row>();
  try {
    const raw = window.localStorage.getItem(STORAGE);
    if (!raw || raw.length > MAX_ROWS * 128) return rows;
    const saved = JSON.parse(raw);
    if (!Array.isArray(saved) || saved.length > MAX_ROWS) return rows;
    for (const item of saved) {
      if (!Array.isArray(item) || item.length !== 4) continue;
      const [key, ms, db, checksum] = item;
      if (typeof key !== "string" || !/^[a-f0-9]{64}$/.test(key) ||
          !Number.isSafeInteger(ms) || ms <= 0 || ms > 86400000 ||
          !Number.isInteger(db) || db < -8000 || db > 6000 || check(key, ms, db) !== checksum) continue;
      if ((rows.get(key)?.[2] ?? -Infinity) < db) rows.set(key, [key, ms, db, checksum]);
    }
  } catch { /* Storage can be blocked, full or unavailable in this tab. */ }
  return rows;
}

async function digest(bytes: ArrayBuffer) {
  const result = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(result), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function storedListenPeaks(hash: string, rate: number, keys: string[], impulses: ListenScan["impulses"]) {
  if (typeof window === "undefined" || !globalThis.crypto?.subtle) return;
  const correction = impulses && await Promise.all(impulses.map(samples => digest(samples.slice().buffer)));
  const ids = await Promise.all(keys.map(key => digest(new TextEncoder().encode(
    JSON.stringify([CATALOG_VERSION, hash, rate, key, correction])).buffer)));
  const saved = load();
  return {
    peaks: ids.map(id => {
      const row = saved.get(id);
      return row && { duration: row[1] / 1000, peak: 10 ** (row[2] / 2000) };
    }),
    save(duration: number, peaks: number[]) {
      const rows = load(), ms = Math.round(duration * 1000);
      let changed = false;
      ids.forEach((id, i) => {
        // Round toward more attenuation. Never replace a hotter observation.
        const db = Math.ceil(2000 * Math.log10(peaks[i]) - 1e-9);
        if (!Number.isInteger(db) || db < -8000 || db > 6000 || db <= (rows.get(id)?.[2] ?? -Infinity)) return;
        rows.delete(id);
        rows.set(id, [id, ms, db, check(id, ms, db)]);
        changed = true;
      });
      if (!changed) return;
      while (rows.size > MAX_ROWS) rows.delete(rows.keys().next().value!);
      try { window.localStorage.setItem(STORAGE, JSON.stringify([...rows.values()])); } catch { /* Keep the in-memory result. */ }
    }
  };
}
