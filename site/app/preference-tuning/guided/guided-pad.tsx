"use client";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type Ref } from "react";
import { useSiteTheme } from "@/lib/graph-theme";
import { REACH, placeOf, positionAt, type PadKind, type PadLook } from "@/lib/guided-pad/look";
import { clamp, mix, type Spot } from "@/lib/guided-pad/math";
import { createScene, type Scene } from "@/lib/guided-pad/scene";
import { EDGE, RIM, TALL } from "@/lib/guided-pad/size";
import { MAX_GAIN, type Bands } from "@/lib/guided-tuning";
import { overallSpot } from "@/lib/guided-walk";
import { useReducedMotion } from "@/lib/reduced-motion";
import { toneWords, type ToneGains } from "@/lib/tone-map";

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

/** Guided tuning's control: one handle in a well, on a wheel or on a square. It holds a position only. What the position means is up to the step. */
export default function GuidedPad({ ref, kind, color = false, turn = 0, words, at, leg = 0, label, value, describedBy, hint, onMove, onSide, onLost }: {
  ref?: Ref<HTMLDivElement>; kind: PadKind; color?: boolean;
  /** The color wheel's direction that is up on this step, in degrees. */
  turn?: number;
  words: PadWords; at: Spot;
  /** When this changes, the handle travels to `at` instead of being put there. */
  leg?: number;
  label: string; value: string; describedBy?: string; hint?: boolean;
  onMove?: (at: Spot) => void; onSide?: (side: 0 | 1) => void;
  /** The well could not be drawn on this device. */
  onLost?: () => void;
}) {
  const theme = useSiteTheme(), paper = useSyncExternalStore(watchPaper, onPaper, () => false) && theme === "mono", still = useReducedMotion();
  const host = useRef<HTMLDivElement>(null), scene = useRef<Scene | null>(null), travelled = useRef(leg);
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

  function move(x: number, y: number) {
    const spot = positionAt(kind, x, y);
    // The handle is drawn at once. The rest of the page follows.
    scene.current?.put(spot); setPassing(null); onMove?.(spot);
  }
  function point(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect(), far = REACH[kind] * zoom;
    if (box.width && box.height) move(((event.clientX - box.left) / box.width * 2 - 1) / far, (1 - (event.clientY - box.top) / box.height * 2) * TALL / far);
  }
  function press(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    if (onSide) { const box = event.currentTarget.getBoundingClientRect(); onSide(event.clientX > box.left + box.width / 2 ? 1 : 0); return; }
    event.currentTarget.setPointerCapture(event.pointerId);
    scene.current?.hold(true); point(event);
  }
  function key(event: KeyboardEvent<HTMLDivElement>) {
    const way = ARROWS[event.key];
    if (!way || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (onSide) { if (way[0]) onSide(way[0] > 0 ? 1 : 0); return; }
    const [x, y] = placeOf(kind, at), far = event.shiftKey ? KEY_LEAP : KEY_STEP;
    scene.current?.hold(true); move(x + way[0] * far, y + way[1] * far);
  }
  const release = () => scene.current?.hold(false);
  const active = !!(onMove || onSide), shown = passing ?? at, handle = placeOf(kind, shown), far = REACH[kind] * zoom * 50;
  return <div ref={ref} className="gt-pad" data-kind={kind} data-active={active || undefined} data-choose={onSide ? true : undefined} role={active ? "slider" : "img"} tabIndex={active ? 0 : undefined}
    aria-label={active ? label : `${label}. ${value}`} aria-describedby={describedBy}
    {...(active ? { "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(Math.min(1, onSide ? (at[0] > 0 ? 1 : 0) : Math.hypot(...at)) * 100), "aria-valuetext": value,
      onPointerDown: press, onPointerMove: (event: PointerEvent<HTMLDivElement>) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) point(event); },
      onPointerUp: release, onLostPointerCapture: release, onKeyDown: key, onKeyUp: release, onBlur: release } : {})}>
    <div ref={host} className="gt-pad-view"/>
    {list.map(({ text, x, y }) => {
      const length = Math.hypot(x, y), near = clamp(.4 + .6 * 1.4 * (shown[0] * x + shown[1] * y) / length);
      // A word at the side starts just outside the ring, so it never lies on it.
      const side = Math.abs(x) > .7 && text.length > 1, out = side ? Math.sign(x) * (Math.sqrt(Math.max(0, ((EDGE + RIM) * zoom) ** 2 - Math.max(0, Math.abs(y) - .06) ** 2)) + .045) : x;
      return <span key={text} className="gt-pad-word" aria-hidden="true" style={{ left: `${(50 + out * 50).toFixed(2)}%`, top: `${(50 - y / TALL * 50).toFixed(2)}%`, translate: `${side ? (x < 0 ? "-100%" : "0") : "-50%"} -50%`,
        fontSize: `calc(${mix(.92, list.length === 4 || pad < 420 ? 1.1 : 1.3, near).toFixed(3)} * min(1rem, 4.8vw))`, fontWeight: near > .72 ? 700 : 500, opacity: mix(.82, 1, near).toFixed(3) }}>{text}</span>;
    })}
    {hint && !passing && <span className="gt-pad-hint" aria-hidden="true" style={{ left: `${(50 + handle[0] * far).toFixed(2)}%`, top: `${(50 - handle[1] * far / TALL + 9.5).toFixed(2)}%` }}>Drag me</span>}
  </div>;
}

/** The wheel's three gains. Mids have a step of their own and no direction on the wheel. */
export const toneOf = (bands: Bands): ToneGains => ({ bass: bands[0].gain, ear: bands[1].gain, treble: bands[2].gain });
/** A tuning in plain words, such as "A little warm". A lone boost is not called energetic. */
export const soundWords = (bands: Bands) => toneWords(toneOf(bands), 0, MAX_GAIN);

/** Where a finished tuning sits on the wheel, as a picture with its description. */
export function SoundPicture({ bands }: { bands: Bands }) {
  const { spot: [x, y] } = overallSpot(bands, MAX_GAIN), far = Math.max(1, Math.hypot(x, y)), words = soundWords(bands), id = useId();
  const at = useMemo((): Spot => [x / far, y / far], [x, y, far]);
  return <figure className="gt-sound" aria-labelledby={id}>
    <GuidedPad kind="wheel" words={[]} at={at} label="Sound wheel" value={words}/>
    <figcaption id={id}>{words}</figcaption>
  </figure>;
}
