"use client";
// Back and Next around a Play button, and the listener's vote on the song. Every player outside the Jukebox and the tests uses these.
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { SkipBack, SkipForward } from "lucide-react";
import "./song-controls.css";

export function SongTransport({ onStep, disabled, className, children }: { onStep: (direction: 1 | -1) => void; disabled?: boolean; className?: string; children?: ReactNode }) {
  return <div className={className ? `song-transport ${className}` : "song-transport"}>
    <button type="button" className="song-button" aria-label="Previous song" title="Previous song" disabled={disabled} onClick={() => onStep(-1)}><SkipBack aria-hidden="true"/></button>
    {children}
    <button type="button" className="song-button" aria-label="Next song" title="Next song" disabled={disabled} onClick={() => onStep(1)}><SkipForward aria-hidden="true"/></button>
  </div>;
}

/** Thumbs up and down for a library song. Their code loads after the page; without it the player works as before. */
export function SongVote({ url }: { url: string }) {
  const [Buttons, setButtons] = useState<ComponentType<{ url: string }> | null>(null);
  useEffect(() => {
    let here = true;
    import("@/components/song-vote").then(part => { if (here) setButtons(() => part.default); }).catch(() => { /* No thumbs on this visit. */ });
    return () => { here = false; };
  }, []);
  return <span className="song-vote" role="group" aria-label="Rate this song">{Buttons && <Buttons key={url} url={url}/>}</span>;
}
