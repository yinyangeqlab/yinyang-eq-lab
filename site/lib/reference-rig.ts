// Rig names for Community reference checks (owner decisions B2 and C, December 7, 2026).
// A listener's rig label picks their catalog, so spellings of the same rig share one name, and
// labels that name no rig share the "unknown" catalog. Different hardware keeps its own name.
// The table is part of the research method: change it only with an amendment to
// docs/research/COMMUNITY_VALIDATION_PROTOCOL_V2_2026-12-04.md, at a month boundary.

export const UNKNOWN_RIG = "unknown";

export const RIG_NAMES: Readonly<Record<string, string>> = {
  "711": "711",
  "iec 711": "711",
  "iec-711": "711",
  "iec711": "711",
  "iec 60318-4": "711",
  "iec60318-4": "711",
  "60318-4": "711",
  "5128": "5128",
  "b&k 5128": "5128",
  "bk 5128": "5128",
  "bruel & kjaer 5128": "5128",
  "brüel & kjær 5128": "5128",
  "bruel and kjaer 5128": "5128",
  "gras 43ac": "gras 43ac",
  "gras gras 43ac": "gras 43ac",
  "unknown": UNKNOWN_RIG,
  "unspecified": UNKNOWN_RIG,
  "none": UNKNOWN_RIG,
  "rig not listed by source": UNKNOWN_RIG,
};

/** The catalog rig name for a label, or null when the label can't be used (not text, too long, control characters). */
export function referenceRig(value: unknown): string | null {
  if (value === undefined || value === null) return UNKNOWN_RIG;
  if (typeof value !== "string" || value.length > 120 || /[\x00-\x1f\x7f]/.test(value)) return null;
  const label = value.trim().replace(/\s+/g, " ").toLowerCase();
  return label ? RIG_NAMES[label] ?? label : UNKNOWN_RIG;
}
