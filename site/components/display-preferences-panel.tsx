"use client";

import { useSyncExternalStore } from "react";
import { displayPreferencesSnapshot, parseDisplayPreferences, subscribeDisplayPreferences, writeDisplayPreferences } from "@/lib/display-preferences";

const subscribe = (listener: () => void) => subscribeDisplayPreferences(listener);

export default function DisplayPreferencesPanel() {
  const raw = useSyncExternalStore(subscribe, displayPreferencesSnapshot, () => null);
  const value = raw === null ? null : parseDisplayPreferences(raw);
  const disabled = value === null;
  return <section className="alpha-help-card alpha-display-preferences" aria-labelledby="display-preferences-title">
    <h2 id="display-preferences-title">Layout, motion &amp; hotkeys</h2>
    <p>Applied in this tab and saved in this browser when storage is available. They are not part of Sync, research or your data choices.</p>
    <fieldset className="alpha-navigation-style" disabled={disabled}>
      <legend>Navigation</legend>
      <label><input type="radio" name="navigation-style" checked={value?.navigation !== "topbar"} onChange={() => writeDisplayPreferences({ navigation: "sidebar" })}/><span><strong>Sidebar</strong>Destinations run down the left edge. The button beside the logo shrinks the sidebar to icons or hides it.</span></label>
      <label><input type="radio" name="navigation-style" checked={value?.navigation === "topbar"} onChange={() => writeDisplayPreferences({ navigation: "topbar" })}/><span><strong>Top bar</strong>Destinations run across the top, so pages use the full width. Phones keep the menu button either way.</span></label>
    </fieldset>
    <label><input type="checkbox" disabled={disabled} checked={value?.motion === "reduced"} onChange={event => writeDisplayPreferences({ motion: event.target.checked ? "reduced" : "auto" })}/><span><strong>Pause decorative motion</strong>Stops looping icons, artwork and background animation. Your system’s reduced-motion setting always applies.</span></label>
    <label><input type="checkbox" disabled={disabled} checked={value?.singleKeyShortcuts === true} onChange={event => writeDisplayPreferences({ singleKeyShortcuts: event.target.checked })}/><span><strong>Letter and number hotkeys</strong>1, 2, A, B and S select or switch samples. Turn off if you use speech input or press keys by accident; Space and arrow keys still work.</span></label>
    <label className="alpha-shortcut-scope-choice"><span><strong>Change where hotkeys apply</strong>Anywhere on this page enables supported playback keys except while typing, in menus or dialogs, or when a native control uses the key. After using the player limits them to the last-used playback area. Off disables playback hotkeys. Shared shootouts use Space to switch A/B; private Blind EQ uses its on-screen buttons.</span>
      <select disabled={disabled} value={value?.shortcutScope ?? "everywhere"} onChange={event => writeDisplayPreferences({ shortcutScope: event.target.value as "everywhere" | "player" | "off" })}><option value="everywhere">Anywhere on this page</option><option value="player">After using the player</option><option value="off">Off</option></select></label>
  </section>;
}
