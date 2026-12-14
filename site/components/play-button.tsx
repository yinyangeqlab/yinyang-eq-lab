"use client";
// The one Play button: a filled neutral circle with a play or pause icon (see play-button.css for the colour decision).
// Icon only, so it always carries an accessible name: playLabel while stopped, pauseLabel while playing.
import type { ButtonHTMLAttributes, Ref } from "react";
import { Pause, Play } from "lucide-react";
import "./play-button.css";

export type PlayButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  ref?: Ref<HTMLButtonElement>;
  playing: boolean;
  size?: "sm" | "md" | "lg";
  playLabel?: string;
  pauseLabel?: string;
};

export default function PlayButton({ ref, playing, size = "md", playLabel = "Play", pauseLabel = "Pause", className, type = "button", ...rest }: PlayButtonProps) {
  return <button ref={ref} aria-label={playing ? pauseLabel : playLabel} {...rest} type={type} data-size={size} data-playing={playing || undefined} className={className ? `yy-playbtn ${className}` : "yy-playbtn"}>
    {playing ? <Pause fill="currentColor" aria-hidden="true"/> : <Play fill="currentColor" aria-hidden="true"/>}
  </button>;
}
