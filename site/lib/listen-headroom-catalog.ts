import type { PeqFilter } from "./autoeq";

/** Bump this if the decoder, coefficient convention, filter routing or peak meter changes.
 * A row contains the full stereo peak before any A/B trim, in hundredths of a dBTP. */
export const CATALOG_VERSION = "listen-iir-4x-v1";
export type ListenPeakCatalog = {
  version: typeof CATALOG_VERSION;
  rate: number;
  profiles: string[];
  rows: Record<string, number[]>;
};

export function listenProfileKey(filters: readonly PeqFilter[]) {
  return JSON.stringify(filters.map(({ type, hz, gain, q }) => [type ?? "PK", hz, gain, q]));
}

/** A wrong song version, sample rate or even one changed coefficient invalidates the match.
 * A caller must supply the packaged recording's content hash, never a title, family or slot. */
export function catalogPeaks(table: ListenPeakCatalog, sha256: string, rate: number, sides: readonly (readonly PeqFilter[])[]) {
  if (table.version !== CATALOG_VERSION || rate !== table.rate || !/^[a-f0-9]{64}$/.test(sha256)) return;
  const row = table.rows[sha256];
  if (!row || row.length !== table.profiles.length || sides.length !== 2) return;
  const peaks = sides.map(filters => row[table.profiles.indexOf(listenProfileKey(filters))]);
  if (!peaks.every(db => Number.isInteger(db) && db >= -12000 && db <= 12000)) return;
  return [10 ** (peaks[0] / 2000), 10 ** (peaks[1] / 2000)] as const;
}
