"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { NightScene as Engine, NightSceneAudio } from "@/lib/night-scene";
import { WelcomeFlights } from "@/components/welcome-landscape";
import "./night-scene.css";

type Place = { clip: string; flights: { left: number; top: number; width: number; height: number }; orb: string };

// How the scene is painted: 1 by day, 2 in black and white, 3 both, for black type on a white page.
const LOOKS = ["dark", "light", "mono", "mono-white"];
const wantedLook = () => {
  const { siteTheme, monoGround } = document.documentElement.dataset;
  return siteTheme === "light" ? 1 : siteTheme !== "mono" ? 0 : monoGround === "white" ? 3 : 2;
};

/**
 * The site's artwork: painted mountains, a yin-yang and an aurora over water. On the homepage they follow the A/B preview.
 * It stands behind the first screen (`hero`) and is arranged around it: the yin-yang fills the gap below the headline, and
 * the waterline sits just above the player. Without a player it sits near the bottom of the picture.
 */
export default function NightScene({ hero, moving, covered, showFlights, audio, onState }: {
  hero: RefObject<HTMLElement | null>;
  moving: boolean;
  /** Scrolled out of sight: stop all work. */
  covered: boolean;
  showFlights: boolean;
  audio: NightSceneAudio;
  /** "live" once the scene is drawn, "still" while its picture stands in. Carpets only fly in the live one. */
  onState?: (state: "live" | "still") => void;
}) {
  const host = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null), state = useRef({ moving, covered });
  const [createNightScene, setRenderer] = useState<typeof import("@/lib/night-scene").createNightScene>();
  useEffect(() => {
    if (!moving || createNightScene || typeof ResizeObserver === "undefined" || typeof WebGL2RenderingContext === "undefined") return;
    let worker: Worker | undefined;
    let stopped = false, disposed = false;
    const finish = (allowed: boolean) => {
      worker?.terminate();
      if (!stopped && allowed) void import("@/lib/night-scene").then(module => {
        if (!disposed) setRenderer(() => module.createNightScene);
      }).catch(() => { /* The still picture stays in place. */ });
      stopped = true;
    };
    try {
      if (typeof OffscreenCanvas !== "undefined" && typeof Worker !== "undefined") {
        worker = new Worker(new URL("../lib/graphics-check.worker.ts", import.meta.url), { type: "module" });
        worker.onmessage = event => finish(event.data === true);
        worker.onerror = () => finish(true);
      } else finish(true);
    } catch { finish(true); }
    const timeout = window.setTimeout(() => finish(false), 4000);
    return () => { disposed = true; window.clearTimeout(timeout); stopped = true; worker?.terminate(); };
  }, [moving, createNightScene]);
  const [revision, setRevision] = useState(0);
  const [place, setPlace] = useState<Place | null>(null);
  const live = place !== null;
  useEffect(() => { onState?.(live ? "live" : "still"); }, [live, onState]);

  useEffect(() => {
    if (!createNightScene) return;
    const container = host.current, surface = canvas.current, first = hero.current;
    const intro = first?.querySelector(".intro"), player = first?.querySelector(".player"), head = first?.querySelector(".sample-head");
    if (!container || !surface || !first || !intro) return;
    const getLayout = () => {
      const width = container.clientWidth, height = container.clientHeight;
      if (!width || !height) return null;
      // Rectangles include the page's own zoom on very large screens. Measured from the top of the first screen,
      // so scrolling doesn't count.
      const zoom = container.getBoundingClientRect().width / width, top = first.getBoundingClientRect().top;
      const below = (intro.getBoundingClientRect().bottom - top) / zoom;
      // The details open above the player's heading; the waterline keeps to where the closed player starts.
      const above = player && head ? (head.getBoundingClientRect().top - top) / zoom - Number.parseFloat(getComputedStyle(player).paddingTop) : height * .86;
      const room = above - below, phone = width < 700;
      // Large and far away: the yin-yang stands behind the mountains, with its foot below the waterline.
      const radius = 1.3 * Math.max(40, Math.min(room * .335, width * (phone ? .2 : .16), Math.max(158, height * .2)));
      const horizon = Math.min(height - 40, above - room * .13);
      // Low enough that the skyline stays a rolling curve on a narrow screen.
      const rise = Math.min(horizon * .78, width * .42, Math.max(100, room * (width < 960 ? .93 : 1.12)));
      return { width, height, horizon, cx: width / 2, cy: horizon - radius * .7, radius, rise, look: wantedLook(), ratio: (window.devicePixelRatio || 1) * zoom };
    };
    const fail = () => { container.dataset.state = "still"; setPlace(null); };
    const scene = createNightScene(surface, {
      audio, getLayout,
      onReady: ready => {
        if (!ready) { fail(); return; }
        const { width, horizon, cx, cy, radius, look } = ready.layout;
        container.dataset.look = LOOKS[look];
        container.dataset.state = "live";
        // The carpets fly over a plate twice as wide as it is tall, whose middle is the waterline.
        const plate = Math.max(width, Math.min(4 * horizon, 1.5 * width)), left = (width - plate) / 2, skyTop = horizon - plate / 4;
        const px = (v: number) => `${v.toFixed(1)}px`;
        setPlace({
          clip: `polygon(0 0,${px(width)} 0,${ready.paint.skyline.slice().reverse().map(([x, y]) => `${px(x)} ${px(Math.min(y, horizon))}`).join()})`,
          orb: `radial-gradient(circle at ${px(cx)} ${px(cy)},transparent ${px(radius)},#000 ${px(radius + 2)})`,
          flights: { left, top: skyTop, width: plate, height: plate / 2 },
        });
      },
    });
    engine.current = scene;
    if (!scene) { fail(); return; }
    const sync = () => scene.setMode(state.current.covered || document.hidden ? "off" : state.current.moving ? "moving" : "still");
    let wait = 0;
    const measure = () => { clearTimeout(wait); wait = window.setTimeout(scene.relayout, 120); };
    const sizes = new ResizeObserver(measure);
    for (const element of [container, intro, head]) if (element) sizes.observe(element);
    const themes = new MutationObserver(() => {
      // The previous painting can sit behind the opposite text color while the new one is prepared.
      if (container.dataset.look !== LOOKS[wantedLook()]) container.dataset.state = "still";
      scene.relayout();
    });
    themes.observe(document.documentElement, { attributes: true, attributeFilter: ["data-site-theme", "data-mono-ground"] });
    const lost = (event: Event) => { event.preventDefault(); fail(); scene.setMode("off"); };
    const restored = () => setRevision(value => value + 1);
    surface.addEventListener("webglcontextlost", lost); surface.addEventListener("webglcontextrestored", restored);
    document.addEventListener("visibilitychange", sync);
    scene.relayout(); sync();
    return () => {
      clearTimeout(wait); sizes.disconnect(); themes.disconnect();
      surface.removeEventListener("webglcontextlost", lost); surface.removeEventListener("webglcontextrestored", restored);
      document.removeEventListener("visibilitychange", sync);
      scene.dispose(); engine.current = null;
    };
  }, [hero, audio, revision, createNightScene]);
  useEffect(() => {
    state.current = { moving, covered };
    engine.current?.setMode(covered || document.hidden ? "off" : moving ? "moving" : "still");
  }, [moving, covered]);

  const flying = moving && !covered;
  return <div ref={host} className="night-scene" data-state="still" aria-hidden="true">
    <canvas ref={canvas} className="night-scene-canvas" />
    {showFlights && place && <div className="night-scene-sky" style={{ clipPath: place.clip, maskImage: place.orb }}>
      <div className="night-scene-plate welcome-art" data-animating={flying} style={place.flights}><WelcomeFlights running={flying} /></div>
    </div>}
  </div>;
}
