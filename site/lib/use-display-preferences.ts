import { useEffect } from "react";
import { applyMotionPreference, applyThemePreference, readDisplayPreferences, subscribeDisplayPreferences, watchSystemTheme } from "@/lib/display-preferences";

/** Keeps the page on the theme and motion chosen in Settings, also when another tab or the browser changes them. */
export function useDisplayPreferences() {
  useEffect(() => {
    const apply = (value = readDisplayPreferences()) => { applyMotionPreference(value.motion); applyThemePreference(value.siteTheme, value.monoGround); };
    apply();
    const stops = [subscribeDisplayPreferences(apply), watchSystemTheme(() => apply())];
    return () => stops.forEach(stop => stop());
  }, []);
}
