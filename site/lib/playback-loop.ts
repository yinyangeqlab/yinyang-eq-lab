/**
 * The loop a listener can put on any playback bar: hold and drag across the waveform, or press Loop.
 * Pure helpers shared by every player, so the gesture, the default length and the limits stay the same.
 */
export type LoopRange = { start: number; end: number };
/** Pressing Loop repeats this much from the playhead. */
export const LOOP_DEFAULT_SECONDS = 5;
export const LOOP_MIN_SECONDS = .5;
/** Two level-matched sides are measured on this much of a loop at most. */
export const LONGEST_MATCH_SECONDS = 60;
/** What the waveform needs to know about a loop: its shortest length, and that it may reach the end of the song. */
export const LOOP_BOUNDS = { minimum: LOOP_MIN_SECONDS, endPadding: 0 };
const knownDuration = (duration: number) => Number.isFinite(duration) && duration > 0;

/** A default loop starting at the playhead. Near the end of a track it slides back so it keeps its length; a short track loops whole. */
export function loopAt(position: number, duration: number): LoopRange {
  const from = Math.max(0, Number.isFinite(position) ? position : 0);
  if (!knownDuration(duration)) return { start: from, end: from + LOOP_DEFAULT_SECONDS };
  const length = Math.min(LOOP_DEFAULT_SECONDS, duration);
  const start = Math.max(0, Math.min(from, duration - length));
  return { start, end: start + length };
}

/** Keeps a loop inside the track and at least LOOP_MIN_SECONDS long (or the whole track when it is shorter). */
export function boundedLoop(loop: LoopRange, duration: number): LoopRange {
  const from = Number.isFinite(loop.start) ? Math.max(0, loop.start) : 0;
  const to = Number.isFinite(loop.end) ? loop.end : from + LOOP_DEFAULT_SECONDS;
  if (!knownDuration(duration)) return { start: from, end: Math.max(from + LOOP_MIN_SECONDS, to) };
  const least = Math.min(LOOP_MIN_SECONDS, duration);
  const start = Math.min(from, duration - least);
  return { start, end: Math.max(start + least, Math.min(duration, to)) };
}

/** Where playback goes while a loop is on: anywhere inside it, otherwise back to its start. */
export function insideLoop(loop: LoopRange | null | undefined, seconds: number) {
  return loop && (seconds < loop.start || seconds >= loop.end) ? loop.start : seconds;
}
