"use client";
import { useMemo, useState, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { LIFT_DB, RIM_DB, levelAt, nearestPin, sameTone, tenth, toneGainsAt, toneLift, toneSpot, toneWordScales, toneWords, TONE_WORDS, type ToneGains, type TonePin, type ToneSpot } from "@/lib/tone-map";
import GuidedPad, { PadLooks } from "./guided/guided-pad";
import { ADVANCED_PAD_KEY, usePadChoice } from "./guided/use-pad-choice";
import "./personal-tone-map.css";

/** One arrow-key step as a share of the radius, and how near a pin the dot settles onto it. */
const KEY_STEP = .06, SETTLE = .055;
/** The keys that move a slider. Any other key pressed on it, such as Ctrl+Z, is not an edit. */
export const SLIDER_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);
const PADS = ["well", "wheel"] as const;
const START: ToneGains = { bass: 0, ear: 0, treble: 0 };
const same = (gains: ToneGains) => gains;
const db = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(tenth(value))} dB`;

/** A small sign for each marked target: shapes rather than colors, so they can be told apart without color. */
function Mark({ id }: { id: string }) {
  return <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    {id === "yinyang" ? <><circle cx="12" cy="12" r="11" fill="#fff"/><circle cx="12" cy="12" r="9.5" fill="#d8433f"/><path d="M12 2.5a9.5 9.5 0 0 1 0 19 4.75 4.75 0 0 1 0-9.5 4.75 4.75 0 0 0 0-9.5Z" fill="#2f6bd8"/><circle cx="12" cy="7.25" r="1.7" fill="#2f6bd8"/><circle cx="12" cy="16.75" r="1.7" fill="#d8433f"/></>
      : id === "diamond" ? <path d="M12 1.5 21.5 12 12 22.5 2.5 12Z" fill="#e8edf5" stroke="#1b2130" strokeWidth="1.5" strokeLinejoin="round"/>
      : id === "start" ? <circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" strokeWidth="2.5"/>
      : <><rect x="2" y="2" width="20" height="20" rx="5" fill="#e8edf5" stroke="#1b2130" strokeWidth="1.5"/><path d="M8 6.5v11M16 6.5v11M8 12h8" fill="none" stroke="#1b2130" strokeWidth="2.6" strokeLinecap="round"/></>}
  </svg>;
}

/**
 * The sound wheel. Drag toward a word to get more of it, or to a marked target to land on it. The marks are measured: each sits where bass, ear gain
 * and treble bring your starting sound closest to that target.
 */
export default function PersonalToneMap({ bass, ear, treble, pins, startName, startMark, note, midName = "Ear gain", rimDb = RIM_DB, settle = same, disabled, onChange, onBegin, onEnd }: ToneGains & {
  /** What the edge of the wheel is worth in dB, and how the page rounds or limits the gains it keeps. With both set, every spot on the wheel can be reached and the dot stays under the pointer. */
  rimDb?: number; settle?: (gains: ToneGains) => ToneGains;
  /** What the upward part of the sound is called on this page. Guided tuning calls it Presence. */
  midName?: string;
  pins: readonly TonePin[]; startName: string; startMark?: string; note?: ReactNode; disabled: boolean; onChange: (gains: ToneGains) => void; onBegin: () => void; onEnd: () => void;
}) {
  const gains = { bass, ear, treble };
  // Gains are rounded to 0.1 dB, so the exact spot is kept while they are still the ones this wheel set. Otherwise small steps would drift.
  const [held, setHeld] = useState<{ gains: ToneGains; spot: ToneSpot; mood: number } | null>(null);
  const kept = held && sameTone(held.gains, gains, .001) ? held : null;
  const spot = kept?.spot ?? toneSpot(gains, rimDb), mood = kept?.mood ?? toneLift(gains) - levelAt(spot, pins);
  const reach = Math.hypot(spot.x, spot.y), shown = reach > 1 ? { x: spot.x / reach, y: spot.y / reach } : spot;
  const near = nearestPin(gains, pins), at = near && near.away <= .25 ? near.pin : null, atStart = sameTone(gains, START);
  const words = at ? at.name : toneWords(gains, mood, rimDb), sizes = toneWordScales(shown), spoken = `${words}. Bass ${db(bass)}, ${midName.toLowerCase()} ${db(ear)}, treble ${db(treble)}`;
  const drag = useRef<number | null>(null), choice = usePadChoice(ADVANCED_PAD_KEY, PADS), well = choice.kind === "well";
  /** Counts the jumps to a named sound, so the well's ball travels there. */
  const [leg, setLeg] = useState(0), wellSpot = useMemo((): [number, number] => [shown.x, -shown.y], [shown.x, shown.y]);
  const spots = [{ id: "start", spot: { x: 0, y: 0 } }, ...pins.map(pin => ({ id: pin.id, spot: toneSpot(pin.gains, rimDb) }))];
  /** A word slides along the edge, or steps in, when a target sits where it would be. */
  const wordPlaces = TONE_WORDS.map((word, index) => {
    const at = (reach: number, turn: number) => { const angle = (index * 60 + turn) * Math.PI / 180; return { x: Math.sin(angle) * reach * .92, y: -Math.cos(angle) * reach }; };
    const clear = (place: ToneSpot) => spots.every(({ spot: { x, y } }) => { const far = Math.max(1, Math.hypot(x, y)); return Math.abs(x / far * 43 - place.x) > 13 || Math.abs(y / far * 43 - place.y) > 8; });
    const places = [at(41, 0), at(41, 14), at(41, -14), at(41, 22), at(41, -22), at(29, 0), at(20, 0)];
    return { word, ...(places.find(clear) ?? places[0]) };
  });
  function place(next: ToneSpot, nextMood: number) {
    const far = Math.max(1, Math.hypot(next.x, next.y)), inside = { x: next.x / far, y: next.y / far }, result = settle(toneGainsAt(inside, nextMood, pins, rimDb));
    setHeld({ gains: result, spot: inside, mood: nextMood }); onChange(result);
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    // The dot stays inside the disc, so the edge of its travel is a little inside the edge of the color.
    const next = { x: ((event.clientX - box.left) / box.width - .5) / .43, y: ((event.clientY - box.top) / box.height - .5) / .43 };
    place(settled(next), mood);
  }
  /** The mark a pointer is on, or the place itself. */
  function settled(next: ToneSpot) { return spots.find(row => Math.hypot(row.spot.x - next.x, row.spot.y - next.y) < SETTLE)?.spot ?? next; }
  function go(target: ToneGains) { onBegin(); setLeg(leg + 1); setHeld({ gains: target, spot: toneSpot(target, rimDb), mood: 0 }); onChange(target); onEnd(); }
  function end(event: PointerEvent<HTMLDivElement>) { if (drag.current === event.pointerId) { drag.current = null; onEnd(); } }
  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    const size = KEY_STEP * (event.shiftKey ? 3 : 1);
    const step = { ArrowUp: [0, -size], ArrowDown: [0, size], ArrowLeft: [-size, 0], ArrowRight: [size, 0] }[event.key];
    if (disabled || event.altKey || event.ctrlKey || event.metaKey || (!step && event.key !== "Home")) return;
    event.preventDefault(); event.stopPropagation(); onBegin();
    if (step) place({ x: shown.x + step[0], y: shown.y + step[1] }, mood); else place({ x: 0, y: 0 }, 0);
  }
  return <section className="pt-wheel" data-kind={choice.kind} aria-label="Sound wheel" data-disabled={disabled || undefined}>
    <div className="pt-wheel-words" role="status"><strong>{words}</strong>
      <small>{at ? `Within about ${Math.max(.1, at.miss).toFixed(1)} dB of it on average` : atStart ? startName : near ? `Nearest: ${near.pin.name}` : ""}</small></div>
    {well ? <div className="pt-wheel-well">{choice.waiting ? <div className="gt-pad"/> : <GuidedPad kind="well" color={choice.color} words={TONE_WORDS} at={wellSpot} leg={leg} label="Sound wheel" describedBy="pt-wheel-help" disabled={disabled} onLost={choice.lost}
      value={spoken} marks={spots.map(({ id, spot: { x, y } }) => { const far = Math.max(1, Math.hypot(x, y)); return { id, at: [x / far, -y / far], on: id === (at ? at.id : atStart && "start"), sign: <Mark id={id === "start" ? startMark ?? "start" : id}/> }; })}
      snap={([x, y]) => { const { x: right, y: down } = settled({ x, y: -y }), far = Math.max(1, Math.hypot(right, down)); return [right / far, -down / far]; }}
      onMove={([x, y]) => place({ x, y: -y }, mood)} onHome={() => place({ x: 0, y: 0 }, 0)} onBegin={onBegin} onEnd={onEnd}/>}</div>
    : <div className="pt-wheel-disc" role="slider" tabIndex={disabled ? -1 : 0} aria-disabled={disabled || undefined} aria-label="Sound wheel" aria-describedby="pt-wheel-help"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(1, reach) * 100)} aria-valuetext={spoken}
      onKeyDown={keyDown} onKeyUp={onEnd} onBlur={() => { if (drag.current === null) onEnd(); }}
      onPointerDown={event => {
        if (disabled || !event.isPrimary || event.button > 0 || drag.current !== null) return;
        drag.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        onBegin(); move(event);
      }}
      onPointerMove={event => { if (drag.current === event.pointerId) move(event); }}
      onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
      {wordPlaces.map(({ word, x, y }, index) => <span key={word} className="pt-wheel-word" aria-hidden="true" data-near={!at && words.toLowerCase().includes(word.toLowerCase()) || undefined}
        style={{ left: `${(50 + x).toFixed(2)}%`, top: `${(50 + y).toFixed(2)}%`, scale: sizes[index].toFixed(3) }}>{word}</span>)}
      <span className="pt-wheel-dot" data-on-mark={!!at || atStart && !!startMark || undefined} style={{ left: `${(50 + shown.x * 43).toFixed(2)}%`, top: `${(50 + shown.y * 43).toFixed(2)}%` }}/>
      {spots.map(({ id, spot: { x, y } }) => { const far = Math.max(1, Math.hypot(x, y)); return <span key={id} className="pt-wheel-mark" style={{ left: `${(50 + x / far * 43).toFixed(2)}%`, top: `${(50 + y / far * 43).toFixed(2)}%` }}><Mark id={id === "start" ? startMark ?? "start" : id}/></span>; })}
    </div>}
    <p id="pt-wheel-help" className="pt-visually-hidden">Drag toward a word or a marked target, or use the arrow keys. Up brings voices forward, down and left adds bass, down and right adds treble. Home returns to your starting sound.</p>
    {pins.length > 0 ? <div className="pt-wheel-targets" role="group" aria-label="Go to a sound on the wheel">
      <button type="button" aria-pressed={atStart} disabled={disabled} title={`Back to ${startName}`} onClick={() => go(START)}><Mark id={startMark ?? "start"}/>{startMark ? startName : "Start"}</button>
      {pins.map(pin => <button key={pin.id} type="button" aria-pressed={at?.id === pin.id} disabled={disabled} title={`Bass ${db(pin.gains.bass)}, ear gain ${db(pin.gains.ear)}, treble ${db(pin.gains.treble)} from your starting sound`} onClick={() => go(pin.gains)}><Mark id={pin.id}/>{pin.name}</button>)}
    </div> : note && <p className="pt-wheel-note">{note}</p>}
    <dl className="pt-wheel-gains" aria-hidden="true">{([["bass", "Bass", bass], ["ear", midName, ear], ["treble", "Treble", treble]] as const).map(([key, name, value]) => <div key={key} data-part={key}><dt>{name}</dt><dd>{db(value)}</dd></div>)}</dl>
    <label className="pt-wheel-lift"><span>Relaxed</span>
      <input type="range" aria-label="Relaxed to energetic" min={-LIFT_DB} max={LIFT_DB} step={.1} value={Math.max(-LIFT_DB, Math.min(LIFT_DB, mood))} disabled={disabled}
        aria-valuetext={`Bass, ${midName.toLowerCase()} and treble together ${db(mood)}`} title={`Moves bass, ${midName.toLowerCase()} and treble up or down together`} className="pt-tone-slider-track" style={{ "--pt-at": `${50 + Math.max(-1, Math.min(1, mood / LIFT_DB)) * 50}%` } as CSSProperties}
        onPointerDown={onBegin} onPointerUp={onEnd} onBlur={onEnd}
        onKeyDown={event => { if (SLIDER_KEYS.has(event.key)) onBegin(); }} onKeyUp={event => { if (SLIDER_KEYS.has(event.key)) onEnd(); }}
        onChange={event => {
          const next = Number(event.target.value), shift = next - mood, result = settle(reach > 1 ? { bass: tenth(bass + shift), ear: tenth(ear + shift), treble: tenth(treble + shift) } : toneGainsAt(spot, next, pins, rimDb));
          setHeld({ gains: result, spot, mood: next }); onChange(result);
        }}/>
      <span>Energetic</span></label>
    <div className="pt-wheel-looks"><PadLooks choice={choice}/></div>
    {reach > (settle === same ? 1.02 : 1.07) && <p className="pt-wheel-note">This sound is past the edge of the wheel. Moving the dot brings it back inside.</p>}
  </section>;
}
