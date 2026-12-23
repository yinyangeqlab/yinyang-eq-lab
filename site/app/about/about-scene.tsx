"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import NightScene from "@/components/night-scene";
import type { NightSceneAudio } from "@/lib/night-scene";
import { useSceneMotion } from "@/lib/use-scene-motion";

/** Nothing plays on this page, so the scene stays at rest. */
const SILENCE: NightSceneAudio = { left: 0, right: 0, kick: 0, kickAt: 0, spectrum: new Uint8Array(64) };

/** The homepage's artwork behind this page's heading. It rests once it has scrolled out of sight. */
export default function AboutScene({ children }: { children: ReactNode }) {
  const hero = useRef<HTMLElement>(null), [covered, setCovered] = useState(false), { running } = useSceneMotion();
  useEffect(() => {
    if (!hero.current) return;
    const observer = new IntersectionObserver(([entry]) => setCovered(!entry.isIntersecting));
    observer.observe(hero.current);
    return () => observer.disconnect();
  }, []);
  return <section ref={hero} className="about-hero" aria-labelledby="about-title">
    <NightScene hero={hero} moving={running} covered={covered} showFlights={false} audio={SILENCE}/>
    {children}
  </section>;
}
