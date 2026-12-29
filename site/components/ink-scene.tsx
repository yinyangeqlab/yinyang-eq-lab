"use client";

import { useEffect, useRef } from "react";
import "./ink-scene.css";

// The homepage print: a red mountain for Sound A, a blue wave for Sound B, and a yin-yang sun where they meet.
// The pictures are masks (scripts/generate-ink-scene.py), so ink-scene.css can color them for every theme and for the sound that plays.
// The sun's reflection is drawn here, one row of the water at a time: distance below the water line, then how far it reaches to each side.
const RIPPLES: readonly (readonly [down: number, left: number, right: number])[] = [
  [5, 30, 27], [10, 21, 34], [15, 43, 22], [20, 26, 45], [26, 19, 29], [32, 36, 17], [38, 15, 33], [45, 27, 14], [52, 10, 22], [60, 17, 9],
];

/** `levels` is written by the player (first-listen/audio.js). The reflection follows its beat while a sound plays and `moving` allows it. */
export default function InkScene({ levels, moving }: { levels: { left: number; right: number; kick: number }; moving: boolean }) {
  const water = useRef<SVGGElement>(null);
  useEffect(() => {
    const button = document.getElementById("transport"), rows = water.current;
    if (!moving || !button || !rows) return;
    let frame = 0;
    const [red, blue] = rows.children;
    const draw = () => {
      red.setAttribute("transform", `scale(${1 + .4 * levels.kick * levels.left} 1)`);
      blue.setAttribute("transform", `scale(${1 + .4 * levels.kick * levels.right} 1)`);
      const lit = levels.kick * (levels.left + levels.right) > .004;
      frame = button.hasAttribute("data-playing") || lit ? requestAnimationFrame(draw) : 0;
    };
    const watch = new MutationObserver(() => { frame ||= requestAnimationFrame(draw); });
    watch.observe(button, { attributeFilter: ["data-playing"] });
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
      for (const side of [red, blue]) side.removeAttribute("transform");
    };
  }, [levels, moving]);
  return <div className="ink-scene" aria-hidden="true">
    <div className="ink-land ink-mountain" />
    <div className="ink-land ink-wave" />
    <svg className="ink-sun" viewBox="-80 -80 160 160">
      <g transform="rotate(14)">
        <circle r="68" className="ink-a" />
        <path className="ink-b" d="M0-68A68 68 0 0 1 0 68A34 34 0 0 1 0 0A34 34 0 0 0 0-68" />
        <circle className="ink-b" cy="-34" r="10.5" /><circle className="ink-a" cy="34" r="10.5" />
        <circle r="67" className="ink-rim" />
      </g>
    </svg>
    <svg className="ink-ripples" viewBox="-80 0 160 82">
      <g ref={water}>
        <g className="ink-a">{RIPPLES.map(([y, left]) => <path key={y} d={`M0 ${y - 1.7}L${-left * .6} ${y - 1.2}L${-left} ${y}L${-left * .5} ${y + 1.3}L0 ${y + 1.5}`} />)}</g>
        <g className="ink-b">{RIPPLES.map(([y, , right]) => <path key={y} d={`M0 ${y - 1.7}L${right * .5} ${y - 1.4}L${right} ${y}L${right * .6} ${y + 1.2}L0 ${y + 1.5}`} />)}</g>
      </g>
    </svg>
  </div>;
}
