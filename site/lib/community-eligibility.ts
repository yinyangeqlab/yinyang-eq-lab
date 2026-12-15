// Recording checks for Community reference evidence (handoff 2026-12-11, phase 1).
// The scheduler freezes each assignment's recording URL and fingerprint. Analysis must use the same
// recording the listener heard: a block is withheld whole if any assigned recording changed, disappeared
// or conflicts with the frozen catalog. A missing historical fingerprint is never filled in from today's
// file; it is reported as unverifiable and withheld pending owner review. Dependency-free and pure.

export type FrozenRecording = { url: string; version: string | null };
export type PoolRecording = { url: string; sha256?: string | null };
export type AssignedRecording = { recordingId: string; recordingVersion: string | null };
export type RecordingProblem = "recording-unverifiable" | "recording-conflict" | "recording-unavailable" | "recording-changed";
export const RECORDING_PROBLEMS: readonly RecordingProblem[] = ["recording-unverifiable", "recording-conflict", "recording-unavailable", "recording-changed"];

/** The first problem with one assignment's recording, or null when frozen, assigned and current all agree. */
export function recordingProblem(assigned: AssignedRecording, frozen: readonly FrozenRecording[], pool: readonly PoolRecording[]): RecordingProblem | null {
  if (!assigned.recordingVersion) return "recording-unverifiable";
  const frozenEntries = frozen.filter(f => f.url === assigned.recordingId);
  if (frozenEntries.length !== 1 || frozenEntries[0].version !== assigned.recordingVersion) return "recording-conflict";
  const current = pool.filter(t => t.url === assigned.recordingId);
  if (current.length === 0) return "recording-unavailable";
  if (current.length > 1 || (current[0].sha256 ?? null) !== assigned.recordingVersion) return "recording-changed";
  return null;
}

/** A block's problem: the most serious problem among its assignments. Unverifiable outranks the rest because it needs owner review. */
export function blockRecordingProblem(assignments: readonly AssignedRecording[], frozen: readonly FrozenRecording[], pool: readonly PoolRecording[]): RecordingProblem | null {
  const found = new Set(assignments.map(a => recordingProblem(a, frozen, pool)).filter((p): p is RecordingProblem => p !== null));
  return RECORDING_PROBLEMS.find(p => found.has(p)) ?? null;
}
