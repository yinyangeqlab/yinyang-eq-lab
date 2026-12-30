"use client";

import { useEffect, useRef } from "react";
import { createInkBeat, type Levels } from "./ink-beat";
import "./ink-scene.css";

// The homepage print: a red mountain for Sound A, a blue wave for Sound B, and a yin-yang sun where they meet.
// The pictures are masks (scripts/generate-ink-scene.py), so ink-scene.css can color them for every theme and for the sound that plays.
// While a sound plays, ink-beat.ts draws the mountain and the wave instead. The sun's reflection is drawn here, one row of the water at a time: distance below the water line, then how far it reaches to each side.
const RIPPLES: readonly (readonly [down: number, left: number, right: number])[] = [
  [5, 30, 27], [10, 21, 34], [15, 43, 22], [20, 26, 45], [26, 19, 29], [32, 36, 17], [38, 15, 33], [45, 27, 14], [52, 10, 22], [60, 17, 9],
];

/** `levels` is written by the player (first-listen/audio.js). The print plays along while a sound does and `moving` allows it. */
export default function InkScene({ levels, moving }: { levels: Levels; moving: boolean }) {
  const scene = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const button = document.getElementById("transport"), box = scene.current;
    if (!moving || !button || !box) return;
    const [canvas] = box.getElementsByTagName("canvas"), beat = createInkBeat(box, canvas);
    const sun = box.querySelector(".ink-disc")!, ring = box.querySelector(".ink-ring")!, rows = [...box.querySelectorAll(".ink-ripples path")];
    let frame = 0;
    const draw = (now: number) => {
      const { left, right, kick, spectrum } = levels, on = left + right;
      const lit = on > .004 || kick > .004;
      box.toggleAttribute("data-moving", lit && beat.draw(levels, now));
      sun.setAttribute("transform", `scale(${1 + .07 * kick})`);
      ring.setAttribute("transform", `scale(${1.02 + .34 * (1 - kick)})`);
      ring.setAttribute("opacity", String(Math.min(1, 1.3 * kick)));
      // The reflection rocks with the water, row after row, and widens with one part of the music each, the bass at the water line.
      for (const [i, row] of rows.entries()) {
        const side = i < RIPPLES.length ? left : right, energy = spectrum[2 + 5 * (i % RIPPLES.length)] / 255;
        row.setAttribute("transform", `scale(${1 + side * ((.5 + .3 * (i % 3)) * energy ** 2 + .35 * kick - .2 + .2 * Math.sin(now / 420 - .9 * (i % RIPPLES.length)))} 1)`);
      }
      frame = button.hasAttribute("data-playing") || lit ? requestAnimationFrame(draw) : 0;
    };
    const watch = new MutationObserver(() => { frame ||= requestAnimationFrame(draw); });
    watch.observe(button, { attributeFilter: ["data-playing"] });
    return () => {
      watch.disconnect(); beat.destroy();
      cancelAnimationFrame(frame);
      box.removeAttribute("data-moving"); ring.setAttribute("opacity", "0");
      for (const part of [sun, ring, ...rows]) part.removeAttribute("transform");
    };
  }, [levels, moving]);
  return <div className="ink-scene" aria-hidden="true" ref={scene}>
    <div className="ink-land ink-mountain" />
    <div className="ink-land ink-wave" />
    <canvas className="ink-beat" />
    <svg className="ink-sun" viewBox="-80 -80 160 160">
      <circle r="68" className="ink-ring" opacity="0" />
      <g className="ink-disc">
        <circle r="68" className="ink-a" />
        <path className="ink-b" d="M0-68A68 68 0 0 1 0 68A34 34 0 0 1 0 0A34 34 0 0 0 0-68" />
        <circle className="ink-b" cy="-34" r="10.5" /><circle className="ink-a" cy="34" r="10.5" />
        <circle r="67" className="ink-rim" />
      </g>
    </svg>
    <svg className="ink-ripples" viewBox="-80 0 160 82">
      <g className="ink-a">{RIPPLES.map(([y, left]) => <path key={y} d={`M0 ${y - 1.7}L${-left * .6} ${y - 1.2}L${-left} ${y}L${-left * .5} ${y + 1.3}L0 ${y + 1.5}`} />)}</g>
      <g className="ink-b">{RIPPLES.map(([y, , right]) => <path key={y} d={`M0 ${y - 1.7}L${right * .5} ${y - 1.4}L${right} ${y}L${right * .6} ${y + 1.2}L0 ${y + 1.5}`} />)}</g>
    </svg>
  </div>;
}
