"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import { loopAt, type LoopRange } from "@/lib/playback-loop";

/** The loop on a player that uses an audio element: repeats the chosen part until it is removed. */
export function useMediaLoop(media: RefObject<HTMLMediaElement | null>, { playing, onMove }: { playing: boolean; onMove?: (seconds: number) => void }) {
  const [loop, setLoop] = useState<LoopRange | null>(null);
  const moved = useRef(onMove);
  useEffect(() => { moved.current = onMove; });
  useEffect(() => {
    const element = media.current;
    if (!element || !loop) return;
    const restart = () => { element.currentTime = loop.start; moved.current?.(loop.start); };
    // Browsers can report a seek a hair before the requested time, so the start gets some slack.
    const keepInside = () => { if (!element.seeking && (element.currentTime < loop.start - .1 || element.currentTime >= loop.end)) restart(); };
    // Choosing a part somewhere else in the song moves playback into it.
    keepInside();
    if (!playing) return;
    const timer = window.setInterval(keepInside, 25);
    // A loop that reaches the end of the song can run out before the timer sees it.
    const ended = () => { restart(); void element.play().catch(() => {}); };
    element.addEventListener("ended", ended);
    return () => { window.clearInterval(timer); element.removeEventListener("ended", ended); };
  }, [media, loop, playing]);
  function toggleLoop() {
    const element = media.current;
    setLoop(loop ? null : element && loopAt(element.currentTime, element.duration));
  }
  return { loop, setLoop, toggleLoop };
}
