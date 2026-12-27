"use client";
import { useSyncExternalStore } from "react";

export function useGraphTheme(): "dark" | "light" {
  return "dark";
}

/** SVG and legend colors follow the surrounding color scheme. Canvas callers use the concrete palette. */
export function graphColor(dark: string, light: string) {
  return `light-dark(${light}, ${dark})`;
}

export type SiteTheme = "dark" | "light" | "mono";

function currentSiteTheme(): SiteTheme {
  const theme = document.documentElement.dataset.siteTheme;
  return theme === "light" || theme === "mono" ? theme : "dark";
}

function watchSiteTheme(listener: () => void) {
  const observer = new MutationObserver(listener);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-site-theme", "data-mono-ground"] });
  return () => observer.disconnect();
}

/** The theme chosen in Settings, for canvases that paint their own colours. Follows the switch without a reload. */
export function useSiteTheme(): SiteTheme {
  return useSyncExternalStore(watchSiteTheme, currentSiteTheme, () => "dark");
}

const currentMonoGround = (): "black" | "white" => document.documentElement.dataset.monoGround === "white" ? "white" : "black";

/** Mono's background, for canvases that paint black on white themselves. Always "black" in the other themes. */
export function useMonoGround(): "black" | "white" {
  return useSyncExternalStore(watchSiteTheme, currentMonoGround, () => "black");
}
