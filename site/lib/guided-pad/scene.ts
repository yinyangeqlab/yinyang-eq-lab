/**
 * Keeps Guided tuning's control on screen: one position, held as a well, a wheel or a square. It moves the ball or coin, draws only while
 * something can be seen moving, and stops when the control is off screen or the page is hidden.
 */
import { createFlat } from "./flat";
import { ballColor, type Pad, type PadLook } from "./look";
import { clamp, mix, smooth, type Light, type Spot } from "./math";
import type { Well } from "./well";

/** Seconds the handle takes to travel to where the next step begins. */
const TRAVEL = .6;
/** Canvas pixels per page pixel, at most. A device that cannot keep up gets the next one down. */
const SHARPNESS = [2, 1.5, 1.1];

/** The well's program is only fetched once it may be needed. */
export const loadWell = () => import("./well");

/** The first solid color behind an element, as amounts of light, so the well's own background cannot be told from the page's. */
function pageLight(element: HTMLElement): Light {
  for (let at: HTMLElement | null = element; at; at = at.parentElement) {
    const [r, g, b, a = 1] = getComputedStyle(at).backgroundColor.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
    if (a === 1) return [r, g, b].map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4) as Light;
  }
  return [0, 0, 0];
}

export type Scene = ReturnType<typeof createScene>;
/** `onTravel` reports the position while the handle travels on its own. `onLost` is called when the well cannot be drawn on this device. */
export function createScene(host: HTMLElement, first: { look: PadLook; at: Spot; still: boolean }, on: { travel: (at: Spot) => void; lost: () => void }) {
  const canvasFor = () => { const canvas = document.createElement("canvas"); canvas.setAttribute("aria-hidden", "true"); canvas.hidden = true; host.insertBefore(canvas, host.firstChild); return canvas; };
  const flatCanvas = canvasFor();
  let wellCanvas = canvasFor();
  const pad: Pad = { look: first.look, at: [...first.at], still: first.still, width: 0, pixels: 0, ball: { x: 0, y: 0, zoom: first.look.zoom, hue: ballColor(first.look, first.at), lift: 0 } };
  const flat = createFlat(flatCanvas, pad);
  let well: Well | null = null, asked = false, page: Light = [0, 0, 0], travel: { t: number; from: Spot; to: Spot; done?: () => void } | null = null;
  let held = false, seen = true, gone = false, frame = 0, pause = 0, last = 0, slow = 0, sharp = 0;

  function measure() {
    const width = host.clientWidth;
    pad.width = width;
    // The rectangle includes the page's own zoom on very large screens.
    pad.pixels = width ? Math.max(1, Math.round(host.getBoundingClientRect().width * Math.min(SHARPNESS[sharp], window.devicePixelRatio || 1))) : 0;
  }
  function openWell() {
    if (asked) return;
    asked = true;
    void loadWell().then(({ createWell }) => {
      if (gone) return;
      well = createWell(wellCanvas, pad, () => page);
      if (!well) { fail(); return; }
      well.land();
      for (let i = 0; i < 90; i++) well.move(1 / 60);
      if (!pad.still) well.push(0, 0, .12, 4);
      refresh();
    }).catch(() => { if (!gone) fail(); });
  }
  /** A canvas that failed once never draws again, so another try gets a new one. */
  function fail() {
    wellCanvas.removeEventListener("webglcontextlost", lost); wellCanvas.remove();
    well = null; asked = false; wellCanvas = canvasFor(); wellCanvas.addEventListener("webglcontextlost", lost);
    on.lost();
  }
  const lost = () => { if (!gone) fail(); };
  const showing = () => pad.look.kind === "well";
  function draw() {
    if (!pad.pixels) return;
    if (!showing()) flat.draw();
    else if (well) { well.draw(); wellCanvas.hidden = false; }
  }
  /** Held, the coin rises straight up; let go, it comes straight down. Returns whether it is still on its way. */
  function raise(dt: number) {
    const want = held || travel ? 1 : 0, gap = want - pad.ball.lift;
    if (pad.still || Math.abs(gap) < .004) { pad.ball.lift = want; return false; }
    pad.ball.lift += gap * (1 - Math.exp(-dt * (want ? 24 : 15)));
    return true;
  }
  /** A picture at rest, for people who asked for less motion. */
  function still() {
    if (travel) { pad.at = travel.to; const { done } = travel; travel = null; on.travel(pad.at); done?.(); }
    if (showing() && well) { well.land(); well.move(1 / 60); well.hush(); }
    raise(1); if (!showing()) { pad.ball.zoom = pad.look.zoom; pad.ball.hue = ballColor(pad.look, pad.at); }
    draw();
  }
  function step(now: number) {
    frame = 0;
    if (gone || !seen || !pad.pixels) { last = 0; return; }
    if (pad.still) { still(); return; }
    const took = last ? (now - last) / 1000 : 1 / 60, dt = clamp(took, .004, .04), arriving = travel;
    last = now;
    if (travel) {
      // Real time, so a slow device shows fewer pictures of the journey rather than a longer one.
      travel.t = Math.min(1, travel.t + Math.min(took, .2) / TRAVEL);
      const e = smooth(0, 1, travel.t), { from, to } = travel;
      pad.at = [mix(from[0], to[0], e), mix(from[1], to[1], e)];
      if (travel.t >= 1) travel = null;
    }
    let busy: boolean;
    if (showing()) busy = !!well?.move(dt);
    else { busy = raise(dt); pad.ball.hue = ballColor(pad.look, pad.at); pad.ball.zoom = pad.look.zoom; }
    draw();
    if (arriving) { on.travel(pad.at); if (!travel) arriving.done?.(); }
    if (gone) return;
    if (travel || busy) {
      // Three quarters of a second of slow frames in a row means this device needs a smaller picture.
      slow = took > .03 && took < .25 ? slow + took : 0;
      if (slow > .75 && sharp < SHARPNESS.length - 1) { slow = 0; sharp++; measure(); }
      frame = requestAnimationFrame(step);
    } else if (showing() && well) {
      // The water never stops, but at rest half the frames are enough.
      slow = 0; pause = window.setTimeout(() => { pause = 0; frame = requestAnimationFrame(step); }, 24);
    } else last = 0;
  }
  function wake() {
    if (gone || frame || !seen) return;
    if (pause) { clearTimeout(pause); pause = 0; }
    frame = requestAnimationFrame(step);
  }
  function refresh() {
    page = pageLight(host); measure();
    if (showing()) openWell();
    flatCanvas.hidden = showing(); wellCanvas.hidden = !showing() || !well;
    wake();
  }
  wellCanvas.addEventListener("webglcontextlost", lost);
  const sized = new ResizeObserver(() => { measure(); wake(); }), watched = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; if (seen) { last = 0; wake(); } });
  sized.observe(host); watched.observe(host); refresh();

  return {
    /** Another control, theme, step or size. The position stays. */
    setLook(look: PadLook) {
      const was = pad.look.kind;
      pad.look = look;
      if (look.kind !== was) { pad.ball.lift = 0; if (look.kind === "well") well?.land(); }
      refresh();
    },
    setStill(value: boolean) { pad.still = value; wake(); },
    /** Puts the handle somewhere at once. */
    put(at: Spot) { travel = null; pad.at = at; wake(); },
    /** Lets the handle travel there, then calls `done`. */
    travel(to: Spot, done?: () => void) { travel = { t: 0, from: pad.at, to, done }; wake(); },
    hold(value: boolean) {
      if (held === value) return;
      held = value;
      if (!value && showing() && !pad.still) well?.push(pad.ball.x, pad.ball.y, .03, 4);
      wake();
    },
    dispose() {
      gone = true; cancelAnimationFrame(frame); clearTimeout(pause); sized.disconnect(); watched.disconnect();
      wellCanvas.removeEventListener("webglcontextlost", lost); well?.dispose(); wellCanvas.remove(); flatCanvas.remove();
    },
  };
}
