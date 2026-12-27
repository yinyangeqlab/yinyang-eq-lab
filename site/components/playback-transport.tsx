"use client";
import "./playback-transport.css";
export const playbackClock = (seconds: number) => {
  const n = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
};
export function PlaybackTime({ position, duration }: { position: number; duration: number }) {
  return <div className="unified-time" aria-label="Playback time">
    <span>{playbackClock(position)}</span>
    <span>{playbackClock(duration)}</span>
  </div>;
}
