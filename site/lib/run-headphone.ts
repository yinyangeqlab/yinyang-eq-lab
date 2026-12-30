// The headphone behind a completed Blind or Open trial, for the owner research page.
// Trials saved since the name was added carry the selected measurement's name, device and rig label in
// their research context. Older trials store only the browser's own ID for the measurement (and often
// the rig label); a name exists for those only when the same browser also contributed that measurement
// for research, which stores the same ID as localId.
import { earSetupLabel } from "./ear-setup";

export type RunHeadphoneSource = { voterId: string; measurementId?: string | null; researchContext?: string | null };
export type ContributedMeasurement = { contributorId: string; localId?: string | null; name: string; device: string; rig: string; createdAt: number };

const key = (browserId: string, measurementId: string) => `${browserId}:${measurementId}`;

/** The newest contribution for each browser and measurement ID. */
export function contributedMeasurementIndex<T extends ContributedMeasurement>(measurements: readonly T[]): Map<string, T> {
  const index = new Map<string, T>();
  for (const row of measurements) {
    if (!row.localId) continue;
    const id = key(row.contributorId, row.localId), current = index.get(id);
    if (!current || row.createdAt > current.createdAt) index.set(id, row);
  }
  return index;
}

const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const joined = (...parts: string[]) => parts.map(part => part.trim()).filter(Boolean).join(" · ");

/** The name, device and rig label saved with the trial itself, if any. */
export function savedRunHeadphone(researchContext: string | null | undefined): { name: string; device: string; rig: string } {
  try {
    const context: unknown = JSON.parse(researchContext || "null");
    if (context && typeof context === "object" && !Array.isArray(context)) {
      const fields = context as Record<string, unknown>;
      return { name: text(fields.measurementName), device: text(fields.measurementDevice), rig: text(fields.rig) };
    }
  } catch {}
  return { name: "", device: "", rig: "" };
}

/** How the listener had set their headphone sides, for the runs that say so. */
export function runEarSetup(researchContext: string | null | undefined) {
  try { return earSetupLabel((JSON.parse(researchContext || "null") as { earSetup?: unknown } | null)?.earSetup); } catch { return earSetupLabel(null); }
}

/** What the page can say about a trial's headphone: its saved or contributed name, an unnamed measurement, or nothing. */
export function runHeadphone(run: RunHeadphoneSource, index: ReadonlyMap<string, ContributedMeasurement>): string {
  const saved = savedRunHeadphone(run.researchContext);
  if (saved.name || saved.device) return joined(saved.name, saved.device, saved.rig);
  if (!run.measurementId) return saved.rig ? joined("Unnamed measurement", saved.rig) : "Not recorded";
  const match = index.get(key(run.voterId, run.measurementId));
  if (!match) return joined(`Unnamed measurement ${run.measurementId.slice(0, 8)}`, saved.rig);
  return joined(match.name, match.device, match.rig);
}
