"use client";

import { useSyncExternalStore } from "react";
import { displayPreferencesSnapshot, parseDisplayPreferences, subscribeDisplayPreferences, writeDisplayPreferences } from "@/lib/display-preferences";
import { Select } from "@/components/kit";
import "./shortcut-scope-select.css";

const subscribe = (listener: () => void) => subscribeDisplayPreferences(listener);

/** Compact control beside the shortcut hints: where the playback keys listen. Saved per browser with the other keyboard preferences. "row" is the plain select for a settings row that already has its label. */
export default function ShortcutScopeSelect({ row = false }: { row?: boolean }) {
  const raw = useSyncExternalStore(subscribe, displayPreferencesSnapshot, () => null);
  const scope = raw === null ? "everywhere" : parseDisplayPreferences(raw).shortcutScope;
  const Control = row ? Select : "select";
  const control = <Control aria-label="Change where hotkeys apply" value={scope} disabled={raw === null} onChange={event => writeDisplayPreferences({ shortcutScope: event.target.value as "everywhere" | "player" | "off" })}>
      <option value="everywhere">Anywhere on this page</option>
      <option value="player">After using the player</option>
      <option value="off">Off</option>
    </Control>;
  return row ? control : <label className="shortcut-scope" title="Change where hotkeys apply"><span>Hotkeys</span>
    {control}</label>;
}
