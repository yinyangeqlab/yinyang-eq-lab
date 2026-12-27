import { commonSegments, intervalStats, type Interval } from "@/lib/listening";

/** Unique source time heard on both sides; repeats and disjoint passages add no credit. */
export function matchedListeningProgress(intervals: Interval[], requiredSeconds = 5) {
  const segments = commonSegments(intervals);
  const total = segments.reduce((sum, [start, end]) => sum + end - start, 0);
  // A passage runs from start to start + 5, and that difference can come out as 4.999999999999999. Treat it as 5.
  const seconds = total < requiredSeconds && total >= requiredSeconds - 1e-6 ? requiredSeconds : total;
  const raw = intervalStats(intervals);
  return {
    seconds,
    // Never round 4.99 up to a displayed completed five seconds.
    displaySeconds: Math.floor(Math.min(requiredSeconds, seconds) * 10) / 10,
    complete: seconds >= requiredSeconds,
    segments,
    heardA: raw.heardA,
    heardB: raw.heardB,
  };
}
