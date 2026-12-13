"use client";
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import "./personal-tone-map.css";

const limit = 6;
const step = .5;
const clamp = (value: number) => Math.max(-limit, Math.min(limit, value));
const quantize = (value: number) => clamp(Math.round(value / step) * step);
const db = (value: number) => `${value > 0 ? "+" : ""}${value} dB`;

// Fold the square of independent bass/treble settings onto a diamond: the tips are one band at its
// limit, and the edges are both bands at their limits, so every pair of settings stays reachable.
export function mapPosition(bass: number, treble: number) {
  const x = clamp(bass) / limit, y = -clamp(treble) / limit;
  const scale = Math.max(Math.abs(x), Math.abs(y)) / (Math.abs(x) + Math.abs(y) || 1);
  return { x: x * scale, y: y * scale };
}
export function mapGains(x: number, y: number) {
  const scale = Math.min(1, Math.abs(x) + Math.abs(y)) / (Math.max(Math.abs(x), Math.abs(y)) || 1);
  return { bass: quantize(x * scale * limit), treble: quantize(-y * scale * limit) };
}

export default function PersonalToneMap({ bass, treble, disabled, onChange, onBegin, onEnd }: {
  bass: number; treble: number; disabled: boolean;
  onChange: (bass: number, treble: number) => void; onBegin: () => void; onEnd: () => void;
}) {
  const pointer = useRef<number | null>(null), position = mapPosition(bass, treble);
  // The focus ring is for keyboard use only: a press or a drag never draws it.
  const [ring, setRing] = useState(false);
  const outside = Math.abs(bass) > limit || Math.abs(treble) > limit;
  function move(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const value = mapGains((event.clientX - box.left) / box.width * 2 - 1, (event.clientY - box.top) / box.height * 2 - 1);
    onChange(value.bass, value.treble);
  }
  function end() { if (pointer.current !== null) { pointer.current = null; onEnd(); } }
  function key(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home"].includes(event.key)) return;
    event.preventDefault(); setRing(true);
    const amount = event.shiftKey ? 2 : step;
    if (event.key === "Home") onChange(0, 0);
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight") onChange(clamp(bass + (event.key === "ArrowRight" ? amount : -amount)), treble);
    else onChange(bass, clamp(treble + (event.key === "ArrowUp" ? amount : -amount)));
  }
  return <section className="pt-map" aria-labelledby="pt-map-title">
    <div className="pt-map-heading"><h3 id="pt-map-title">Tone pad</h3><span>±6 dB</span></div>
    <div className="pt-map-grid">
      <span className="pt-map-top">More treble</span><span className="pt-map-left">Less bass</span>
      <div className="pt-map-disk" role="group" tabIndex={disabled ? -1 : 0} aria-disabled={disabled} aria-label="Bass and treble tone pad" aria-describedby="pt-map-help pt-map-values" data-ring={ring ? "" : undefined}
        onFocus={event => setRing(pointer.current === null && event.currentTarget.matches(":focus-visible"))} onBlur={() => setRing(false)}
        onKeyDown={key} onPointerDown={event => {
          if (disabled || !event.isPrimary || event.button !== 0) return;
          // Without this the browser selects the labels during a drag, and the next press drags that selection instead of the dot.
          event.preventDefault(); window.getSelection()?.removeAllRanges();
          pointer.current = event.pointerId; setRing(false);
          event.currentTarget.focus({ preventScroll: true }); event.currentTarget.setPointerCapture(event.pointerId);
          onBegin(); move(event);
        }} onPointerMove={event => { if (!disabled && pointer.current === event.pointerId) move(event); }}
        onPointerUp={end} onLostPointerCapture={end} onPointerCancel={end} onDragStart={event => event.preventDefault()}>
        <i className="pt-map-edge"/><i className="pt-map-ring"/><i className="pt-map-h"/><i className="pt-map-v"/>
        <i className="pt-map-marker" style={{ left: `${50 + position.x * 50}%`, top: `${50 + position.y * 50}%` }}/>
      </div>
      <span className="pt-map-right">More bass</span><span className="pt-map-bottom">Less treble</span>
    </div>
    <p className="pt-map-values" id="pt-map-values">Bass <b>{db(bass)}</b><span>Treble <b>{db(treble)}</b></span></p>
    <p id="pt-map-help">Drag the dot or use the arrow keys. Home centers both bands.{outside && " A band is outside the pad’s range. Use its slider for the wider range."}</p>
  </section>;
}
