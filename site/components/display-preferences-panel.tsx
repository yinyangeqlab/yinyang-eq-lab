"use client";

import { useSyncExternalStore } from "react";
import { displayPreferencesSnapshot, parseDisplayPreferences, subscribeDisplayPreferences, writeDisplayPreferences } from "@/lib/display-preferences";

const subscribe = (listener: () => void) => subscribeDisplayPreferences(listener);

/** Hotkey choices, on the Help & Hotkeys page. Theme and motion are in the Settings menu (welcome-data-menu.tsx). */
export default function DisplayPreferencesPanel() {
  const raw = useSyncExternalStore(subscribe, displayPreferencesSnapshot, () => null);
  const value = raw === null ? null : parseDisplayPreferences(raw);
  const disabled = value === null;
  return <section className="alpha-help-card alpha-display-preferences" aria-labelledby="display-preferences-title">
    <h2 id="display-preferences-title">Hotkey Settings</h2>
    <p>Saved in this browser only. Theme and motion are in the Settings menu at the top right.</p>
    <label>
      <input
        type="checkbox"
        disabled={disabled}
        checked={value?.singleKeyShortcuts === true}
        onChange={event => writeDisplayPreferences({ singleKeyShortcuts: event.target.checked })}
      />
      <span>
        <strong>Letter and number hotkeys</strong>
        1, 2, A, B and S select or switch samples. Turn off if you use speech input or press keys by accident; Space and
        arrow keys still work.
      </span>
    </label>
    <label className="alpha-shortcut-scope-choice">
      <span>
        <strong>Change where hotkeys apply</strong>
        Anywhere on this page enables supported playback keys except while typing, in menus or dialogs, or when a native
        control uses the key. After using the player limits them to the last-used playback area. Off disables playback
        hotkeys. Shared shootouts use Space to switch A/B; private Blind EQ uses its on-screen buttons.
      </span>
      <select
        disabled={disabled}
        value={value?.shortcutScope ?? "everywhere"}
        onChange={event => writeDisplayPreferences({ shortcutScope: event.target.value as "everywhere" | "player" | "off" })}
      >
        <option value="everywhere">Anywhere on this page</option>
        <option value="player">After using the player</option>
        <option value="off">Off</option>
      </select>
      </label>
  </section>;
}
