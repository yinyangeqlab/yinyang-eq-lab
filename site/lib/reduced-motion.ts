"use client";
import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";
const reduced = () => matchMedia(QUERY).matches || document.documentElement.dataset.motion === "reduced";
function watch(listener: () => void) {
  const system = matchMedia(QUERY), site = new MutationObserver(listener);
  system.addEventListener("change", listener);
  site.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
  return () => { system.removeEventListener("change", listener); site.disconnect(); };
}
/** Less motion, asked for in the device's settings or in this site's. Follows either without a reload. */
export const useReducedMotion = () => useSyncExternalStore(watch, reduced, () => false);
