"use client";
// One Loop button for every player. Pressing it repeats a few seconds from the playhead; pressing it again removes the
// loop. Holding and dragging across the waveform turns it on with the chosen part.
import { Repeat } from "lucide-react";
import { playbackClock } from "./playback-transport";
import type { LoopRange } from "@/lib/playback-loop";

/** `className` replaces the shared button style where a player already styles its own row of buttons. */
export default function LoopToggle({ loop, onToggle, disabled = false, className = "yy-button", size = 16 }: {
  loop: LoopRange | null; onToggle: () => void; disabled?: boolean; className?: string; size?: number;
}) {
  return <button type="button" className={`${className} loop-toggle`} aria-pressed={!!loop} disabled={disabled} onClick={onToggle}
    title={loop ? `Looping ${playbackClock(loop.start)} to ${playbackClock(loop.end)}. Press to remove the loop.` : "Loop a few seconds from here, or hold and drag across the waveform to choose a part"}>
    <Repeat size={size} aria-hidden="true"/>Loop
  </button>;
}
