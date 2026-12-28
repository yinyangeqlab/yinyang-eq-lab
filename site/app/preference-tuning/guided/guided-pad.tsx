"use client";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref } from "react";
import { Button, Segmented } from "@/components/kit";
import { useSiteTheme } from "@/lib/graph-theme";
import { REACH, placeOf, positionAt, type PadKind, type PadLook } from "@/lib/guided-pad/look";
import { clamp, mix, type Spot } from "@/lib/guided-pad/math";
import { createScene, type Scene } from "@/lib/guided-pad/scene";
import { EDGE, RIM, TALL } from "@/lib/guided-pad/size";
import type { Bands } from "@/lib/guided-tuning";
import { overallSpot } from "@/lib/guided-walk";
import { useReducedMotion } from "@/lib/reduced-motion";
import { toneWords, type ToneGains } from "@/lib/tone-map";
import type { usePadChoice } from "./use-pad-choice";
import "./guided-pad.css";

/** What happens around the control: words in the directions they stand for, nothing at all, or the two versions to choose between. */
export type PadWords = readonly string[] | "hidden" | "choose";
type Word = { text: string; x: number; y: number };
/** The words clockwise from the top, each at its direction. Right is positive x and up is positive y, with the frame's edges at 1. */
const around = (words: readonly string[]): Word[] => words.map((text, i) => { const turn = i * 2 * Math.PI / words.length; return { text, x: Math.sin(turn) * .85, y: Math.cos(turn) * .85 }; });
const LETTERS: Word[] = [{ text: "A", x: -.8, y: .8 }, { text: "B", x: .8, y: .8 }];
/** One press of an arrow key, as a share of the way from the middle to the edge, and with Shift. */
const KEY_STEP = .06, KEY_LEAP = .24;
const ARROWS: Record<string, Spot> = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

/** Whether Mono is black on white, chosen in Settings. */
const onPaper = () => document.documentElement.dataset.monoGround === "white";
function watchPaper(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mono-ground"] });
  return () => observer.disconnect();
}

/** The control Guided and Advanced Tuning share: one handle in a well, on a wheel or on a square. It holds a position only. What the position means is up to the page. */
export default function GuidedPad({ ref, kind, color = false, turn = 0, words, at, leg = 0, label, value, describedBy, hint, marks = [], disabled = false, snap, onMove, onSide, onHome, onBegin, onEnd, onLost }: {
  ref?: Ref<HTMLDivElement>; kind: PadKind; color?: boolean;
  /** The color wheel's direction that is up on this step, in degrees. */
  turn?: number;
  words: PadWords; at: Spot;
  /** When this changes, the handle travels to `at` instead of being put there. */
  leg?: number;
  label: string; value: string; describedBy?: string; hint?: boolean;
  /** Signs that stand at a place on the control, such as a target. */
  marks?: readonly { id: string; at: Spot; /** The handle is on it. */ on?: boolean; sign: ReactNode }[];
  disabled?: boolean;
  /** Where a pointer lands when it is near something. Arrow keys always move freely. */
  snap?: (at: Spot) => Spot;
  onMove?: (at: Spot) => void; onSide?: (side: 0 | 1) => void;
  /** The Home key. */
  onHome?: () => void;
  /** One drag, or one press of a key, from its beginning to its end. */
  onBegin?: () => void; onEnd?: () => void;
  /** The well could not be drawn on this device. */
  onLost?: () => void;
}) {
  const theme = useSiteTheme(), paper = useSyncExternalStore(watchPaper, onPaper, () => false) && theme === "mono", still = useReducedMotion();
  const host = useRef<HTMLDivElement>(null), scene = useRef<Scene | null>(null), travelled = useRef(leg), dragging = useRef(false), begun = useRef(false);
  const [{ pad, room }, setSize] = useState({ pad: 432, room: 432 }), [passing, setPassing] = useState<Spot | null>(null);
  const hidden = words === "hidden" || words === "choose", list = words === "hidden" ? [] : words === "choose" ? LETTERS : around(words);
  // With no words around it, the control fills the space they leave. A band has a word right beside it on each side, so the control leaves 82 pixels for each.
  const zoom = hidden || !list.length ? 1.2 : list.length === 4 ? clamp(Math.round((room / 2 + 8 - 82) / (pad / 2 * (EDGE + RIM)) * 50) / 50, .66, 1) : 1;
  // The small picture of a result has no words, but shows the six directions of the whole wheel.
  const spokes = typeof words === "string" ? 0 : words.length || 6;
  const look = useMemo((): PadLook => ({ kind, theme, paper, color, turn, hidden, spokes, zoom }), [kind, theme, paper, color, turn, hidden, spokes, zoom]);
  const now = useRef({ look, at, still, onLost });
  useEffect(() => { now.current = { look, at, still, onLost }; });
  useEffect(() => {
    if (!host.current) return;
    const made = createScene(host.current, now.current, { travel: spot => setPassing([...spot]), lost: () => now.current.onLost?.() });
    const frame = host.current.parentElement!, around = frame.parentElement!;
    const sized = new ResizeObserver(() => { const pad = frame.clientWidth, room = around.clientWidth; if (pad && room) setSize(old => old.pad === pad && old.room === room ? old : { pad, room }); });
    sized.observe(frame); sized.observe(around);
    scene.current = made;
    return () => { sized.disconnect(); made.dispose(); scene.current = null; };
  }, []);
  useEffect(() => { scene.current?.setLook(look); }, [look]);
  useEffect(() => { scene.current?.setStill(still); }, [still]);
  useEffect(() => {
    if (travelled.current === leg) { scene.current?.put(at); setPassing(null); return; }
    travelled.current = leg;
    scene.current?.travel(at, () => setPassing(null));
  }, [at, leg]);

  function begin() { scene.current?.hold(true); if (!begun.current) { begun.current = true; onBegin?.(); } }
  function release() { dragging.current = false; scene.current?.hold(false); if (begun.current) { begun.current = false; onEnd?.(); } }
  function move(x: number, y: number, pointed = false) {
    const free = positionAt(kind, x, y), spot = pointed && snap ? snap(free) : free;
    // The handle is drawn at once. The rest of the page follows.
    scene.current?.put(spot); setPassing(null); onMove?.(spot);
  }
  function point(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect(), far = REACH[kind] * zoom;
    if (box.width && box.height) move(((event.clientX - box.left) / box.width * 2 - 1) / far, (1 - (event.clientY - box.top) / box.height * 2) * TALL / far, true);
  }
  function press(event: PointerEvent<HTMLDivElement>) {
    if (disabled || !event.isPrimary || event.button !== 0) return;
    if (onSide) { const box = event.currentTarget.getBoundingClientRect(); onSide(event.clientX > box.left + box.width / 2 ? 1 : 0); return; }
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = true; begin(); point(event);
  }
  function key(event: KeyboardEvent<HTMLDivElement>) {
    const way = ARROWS[event.key], home = event.key === "Home" && onHome;
    if (disabled || !way && !home || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault(); event.stopPropagation();
    if (home) { begin(); home(); return; }
    if (onSide) { if (way[0]) onSide(way[0] > 0 ? 1 : 0); return; }
    const [x, y] = placeOf(kind, at), far = event.shiftKey ? KEY_LEAP : KEY_STEP;
    begin(); move(x + way[0] * far, y + way[1] * far);
  }
  // Six words around a very small control are set smaller, so they stay inside its frame.
  const letter = list.length === 6 && pad < 245 ? `min(1rem, ${(pad * .06).toFixed(1)}px)` : "min(1rem, 4.8vw)";
  const active = !!(onMove || onSide), shown = passing ?? at, handle = placeOf(kind, shown), far = REACH[kind] * zoom * 50;
  return <div ref={ref} className="gt-pad" data-kind={kind} data-active={active || undefined} data-choose={onSide ? true : undefined} role={active ? "slider" : "img"} tabIndex={active ? disabled ? -1 : 0 : undefined} aria-disabled={active && disabled || undefined}
    aria-label={active ? label : `${label}. ${value}`} aria-describedby={describedBy}
    {...(active ? { "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(Math.min(1, onSide ? (at[0] > 0 ? 1 : 0) : Math.hypot(...at)) * 100), "aria-valuetext": value,
      onPointerDown: press, onPointerMove: (event: PointerEvent<HTMLDivElement>) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) point(event); },
      onPointerUp: release, onLostPointerCapture: release, onKeyDown: key, onKeyUp: release, onBlur: () => { if (!dragging.current) release(); } } : {})}>
    <div ref={host} className="gt-pad-view"/>
    {list.map(({ text, x, y }) => {
      const length = Math.hypot(x, y), near = clamp(.4 + .6 * 1.4 * (shown[0] * x + shown[1] * y) / length);
      // A word at the side starts just outside the ring, so it never lies on it.
      const side = Math.abs(x) > .7 && text.length > 1, out = side ? Math.sign(x) * (Math.sqrt(Math.max(0, ((EDGE + RIM) * zoom) ** 2 - Math.max(0, Math.abs(y) - .06) ** 2)) + .045) : x;
      return <span key={text} className="gt-pad-word" aria-hidden="true" style={{ left: `${(50 + out * 50).toFixed(2)}%`, top: `${(50 - y / TALL * 50).toFixed(2)}%`, translate: `${side ? (x < 0 ? "-100%" : "0") : "-50%"} -50%`,
        fontSize: `calc(${mix(.92, list.length === 4 || pad < 420 ? 1.1 : 1.3, near).toFixed(3)} * ${letter})`, fontWeight: near > .72 ? 700 : 500, opacity: mix(.82, 1, near).toFixed(3) }}>{text}</span>;
    })}
    {marks.map(({ id, at, on, sign }) => { const [x, y] = placeOf(kind, at); return <span key={id} className="gt-pad-mark" data-on={on || undefined} aria-hidden="true" style={{ left: `${(50 + x * far).toFixed(2)}%`, top: `${(50 - y * far / TALL).toFixed(2)}%` }}>{sign}</span>; })}
    {hint && !passing && <span className="gt-pad-hint" aria-hidden="true" style={{ left: `${(50 + handle[0] * far).toFixed(2)}%`, top: `${(50 - handle[1] * far / TALL + 9.5).toFixed(2)}%` }}>Drag me</span>}
  </div>;
}

/** What to tune with, and whether the well's flowers have color. */
export function PadLooks({ choice }: { choice: ReturnType<typeof usePadChoice> }) {
  const theme = useSiteTheme();
  return <>
    <div className="gt-looks"><Segmented label="Tune with" value={choice.kind} options={choice.options} onChange={choice.choose}/>
      {choice.kind === "well" && theme !== "mono" && <Button aria-pressed={choice.color} onClick={choice.toggleColor}>Show color</Button>}</div>
    {choice.missing && <p className="gt-looks-note" role="status">This browser can’t draw the Well right now, so you have the Wheel. If it worked before, restart the browser or your computer.</p>}
  </>;
}

/** The wheel's three gains. Mids have a step of their own and no direction on the wheel. */
export const toneOf = (bands: Bands): ToneGains => ({ bass: bands[0].gain, ear: bands[1].gain, treble: bands[2].gain });
/** A tuning in plain words, such as "A little warm". A lone boost is not called energetic. */
export const soundWords = (bands: Bands) => toneWords(toneOf(bands), 0);

/** Where a finished tuning sits on the wheel, as a picture with its description. */
export function SoundPicture({ bands }: { bands: Bands }) {
  const { spot: [x, y] } = overallSpot(bands), far = Math.max(1, Math.hypot(x, y)), words = soundWords(bands), id = useId();
  const at = useMemo((): Spot => [x / far, y / far], [x, y, far]);
  return <figure className="gt-sound" aria-labelledby={id}>
    <GuidedPad kind="wheel" words={[]} at={at} label="Sound wheel" value={words}/>
    <figcaption id={id}>{words}</figcaption>
  </figure>;
}
