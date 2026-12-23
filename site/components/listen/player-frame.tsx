"use client";
// The player layout Personal, Blind, Open and Compare EQs share, so a control keeps its place in every mode:
// Play, the song and its votes, then time, volume and More; the waveform; passage tools and zoom; one status line.
// It only arranges the parts. Each mode passes its own audio, waveform and buttons.
import type { ReactNode } from "react";
import { Ellipsis, Minus, Plus, Volume2 } from "lucide-react";
import { Button } from "@/components/kit";

export type PlayerFrameProps = {
  /** Play first, then the song button (owner, December 12, 2026: Play leads every player row). */
  lead: ReactNode;
  votes?: ReactNode;
  time: string;
  volume: number;
  onVolume: (value: number) => void;
  /** Opens the More sheet: the volume check, hotkeys and notes. Settings stay on the page (ListenFrame). */
  onOptions: () => void;
  optionsId?: string;
  /** The waveform, with any audio element that belongs to it. */
  children: ReactNode;
  /** Passage controls, left of zoom. */
  tools?: ReactNode;
  zoom: number;
  maxZoom: number;
  zoomDisabled?: boolean;
  onZoom: (value: number) => void;
  status?: ReactNode;
  /** The status reports a problem rather than the current state. */
  alert?: boolean;
};

export default function PlayerFrame({ lead, votes, time, volume, onVolume, onOptions, optionsId, children, tools, zoom, maxZoom, zoomDisabled = false, onZoom, status, alert = false }: PlayerFrameProps) {
  return <>
    <div className="yy-deck-top">
      <div className="yy-deck-lead">{lead}{votes}</div>
      <div className="yy-deck-levels">
        <span className="yy-deck-fact yy-deck-time">{time}</span>
        <label className="yy-volume" title="Volume"><Volume2 size={18} aria-hidden="true"/><input type="range" aria-label="Volume" min={0} max={1} step={0.01} value={volume} onChange={event => onVolume(Number(event.target.value))}/></label>
        <Button id={optionsId} className="yy-deck-options" aria-label="More" title="Volume check, hotkeys and more" aria-haspopup="dialog" onClick={onOptions}><Ellipsis size={18} aria-hidden="true"/><span>More</span></Button>
      </div>
    </div>
    <div className="yy-wave">{children}</div>
    <div className="yy-deck-tools">
      {tools && <div className="yy-deck-passage">{tools}</div>}
      <div className="yy-wave-zoom" role="group" aria-label="Waveform zoom">
        <button type="button" aria-label="Zoom waveform out" disabled={zoomDisabled || zoom <= 1} onClick={() => onZoom(Math.max(1, zoom / 2))}><Minus size={16} aria-hidden="true"/></button>
        <output aria-live="polite" aria-label="Zoom level">{zoom}×</output>
        <button type="button" aria-label="Zoom waveform in" disabled={zoomDisabled || zoom >= maxZoom} onClick={() => onZoom(Math.min(maxZoom, zoom * 2))}><Plus size={16} aria-hidden="true"/></button>
      </div>
    </div>
    <p className="yy-deck-status" role={alert ? "alert" : "status"} data-tone={alert ? "danger" : undefined}>{status}</p>
  </>;
}
