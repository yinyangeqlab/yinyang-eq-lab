"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { createNightScene, type NightScene as Engine, type NightSceneAudio } from "@/lib/night-scene";
import { WelcomeFlights } from "@/components/welcome-landscape";

type Place = { clip: string; flights: { left: number; top: number; width: number; height: number }; orb: string };

/**
 * The homepage artwork: painted mountains, a yin-yang and an aurora over water, which follow the A/B preview.
 * It stands behind the first screen (`hero`) and is arranged around it: the waterline sits just above the player and
 * the yin-yang fills the gap below the headline.
 */
export default function NightScene({ hero, moving, covered, showFlights, audio }: {
  hero: RefObject<HTMLElement | null>;
  moving: boolean;
  /** Scrolled out of sight: stop all work. */
  covered: boolean;
  showFlights: boolean;
  audio: NightSceneAudio;
}) {
  const host = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null), state = useRef({ moving, covered });
  const [revision, setRevision] = useState(0);
  const [place, setPlace] = useState<Place | null>(null);

  useEffect(() => {
    const container = host.current, surface = canvas.current, first = hero.current;
    const intro = first?.querySelector(".intro"), player = first?.querySelector(".player"), head = first?.querySelector(".sample-head");
    if (!container || !surface || !first || !intro || !player || !head) return;
    const getLayout = () => {
      const width = container.clientWidth, height = container.clientHeight;
      if (!width || !height) return null;
      // Rectangles include the page's own zoom on very large screens. Measured from the top of the first screen,
      // so scrolling doesn't count.
      const zoom = container.getBoundingClientRect().width / width, top = first.getBoundingClientRect().top;
      const below = (intro.getBoundingClientRect().bottom - top) / zoom;
      // The details open above the player's heading; the waterline keeps to where the closed player starts.
      const above = (head.getBoundingClientRect().top - top) / zoom - Number.parseFloat(getComputedStyle(player).paddingTop);
      const room = above - below, phone = width < 700;
      // Large and far away: the yin-yang stands behind the mountains, with its foot below the waterline.
      const radius = 1.3 * Math.max(40, Math.min(room * .335, width * (phone ? .2 : .16), Math.max(158, height * .2)));
      const horizon = Math.min(height - 40, above - room * .13);
      // Low enough that the skyline stays a rolling curve on a narrow screen.
      const rise = Math.min(horizon * .70, width * .29);
      return { width, height, horizon, cx: width / 2, cy: horizon - radius * .7, radius, rise, ratio: (window.devicePixelRatio || 1) * zoom };
    };
    const fail = () => { container.dataset.state = "still"; setPlace(null); };
    const scene = createNightScene(surface, {
      audio, getLayout,
      onReady: ready => {
        if (!ready) { fail(); return; }
        const { width, horizon, cx, cy, radius } = ready.layout;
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
    for (const element of [container, intro, head]) sizes.observe(element);
    const lost = (event: Event) => { event.preventDefault(); fail(); scene.setMode("off"); };
    const restored = () => setRevision(value => value + 1);
    surface.addEventListener("webglcontextlost", lost); surface.addEventListener("webglcontextrestored", restored);
    document.addEventListener("visibilitychange", sync);
    scene.relayout(); sync();
    return () => {
      clearTimeout(wait); sizes.disconnect();
      surface.removeEventListener("webglcontextlost", lost); surface.removeEventListener("webglcontextrestored", restored);
      document.removeEventListener("visibilitychange", sync);
      scene.dispose(); engine.current = null;
    };
  }, [hero, audio, revision]);
  useEffect(() => {
    state.current = { moving, covered };
    engine.current?.setMode(covered || document.hidden ? "off" : moving ? "moving" : "still");
  }, [moving, covered]);

  const flying = moving && !covered;
  return <div ref={host} className="night-scene" data-state="loading" aria-hidden="true">
    <canvas ref={canvas} className="night-scene-canvas" />
    {showFlights && place && <div className="night-scene-sky" style={{ clipPath: place.clip, maskImage: place.orb }}>
      <div className="night-scene-plate welcome-art" data-animating={flying} style={place.flights}><WelcomeFlights running={flying} /></div>
    </div>}
  </div>;
}
