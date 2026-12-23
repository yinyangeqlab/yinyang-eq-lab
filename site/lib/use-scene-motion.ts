"use client";
import { useSyncExternalStore } from "react";
import { displayPreferencesSnapshot, parseDisplayPreferences, subscribeDisplayPreferences } from "@/lib/display-preferences";

export const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
function subscribeMotion(change: () => void) {
  const media = matchMedia(reducedMotionQuery);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
}

/** Whether the night scene may move: the browser's own setting first, then this site's. */
export function useSceneMotion() {
  const preferences = parseDisplayPreferences(useSyncExternalStore(subscribeDisplayPreferences, displayPreferencesSnapshot, () => "{}"));
  const systemReduced = useSyncExternalStore(subscribeMotion, () => matchMedia(reducedMotionQuery).matches, () => false);
  return { flights: preferences.welcomeFlights, systemReduced, running: !systemReduced && preferences.motion !== "reduced" };
}
