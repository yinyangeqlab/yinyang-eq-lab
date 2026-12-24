"use client";

import { useEffect, useRef, useSyncExternalStore, type Ref } from "react";
import { Contrast, Database, Keyboard, Laptop, Megaphone, Monitor, Moon, Settings, ShieldCheck, Sun } from "lucide-react";
import { displayPreferencesSnapshot, parseDisplayPreferences, subscribeDisplayPreferences, writeDisplayPreferences } from "@/lib/display-preferences";
import { markUpdateSeen, startUpdateNotice, subscribeUpdateNotice, updateIsNew } from "@/lib/update-notice";
import "./welcome-data-menu.css";

// The update242 settings button, grouped, with the coloured icon tiles of the earlier data menu.
// One Sync entry: linking another browser (/sync) is a step inside Sync & Devices.
// The top bar shows only the logo, the sections and this button, so every other site-wide control belongs here.
const groups = [
  { heading: "Sync", links: [
    { href: "/account-sync", label: "Sync & Devices", Icon: Laptop, color: "mint" },
  ] },
  { heading: "Your Data", links: [
    { href: "/my-data", label: "My Data", Icon: Database, color: "violet" },
    { href: "/privacy", label: "Privacy Notice", Icon: ShieldCheck, color: "green" },
  ] },
  { heading: "Help", links: [
    { href: "/version", label: "What\u2019s New", Icon: Megaphone, color: "mint" },
    { href: "/shortcuts", label: "Help & Hotkeys", Icon: Keyboard, color: "amber" },
  ] },
] as const;

const themes = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
  { value: "mono", label: "Mono", Icon: Contrast },
] as const;

export default function SiteDataMenu({ pathname, syncSlot }: {
  pathname: string;
  /** Where the shell shows the account sync state (sync-status-icon.tsx). */
  syncSlot?: Ref<HTMLSpanElement>;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const preferences = parseDisplayPreferences(useSyncExternalStore(subscribeDisplayPreferences, displayPreferencesSnapshot, () => "{}"));
  const theme = preferences.siteTheme;
  const fresh = useSyncExternalStore(subscribeUpdateNotice, updateIsNew, () => false);
  useEffect(() => { if (pathname === "/version") markUpdateSeen(); else startUpdateNotice(); }, [pathname]);

  useEffect(() => {
    const details = menu.current;
    if (!details) return;
    details.open = false;
    const closeOutside = (event: Event) => {
      if (details.open && !details.contains(event.target as Node)) details.open = false;
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !details.open) return;
      details.open = false;
      details.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [pathname]);

  // Closing the menu counts as having seen the update it announced.
  return <details ref={menu} className="site-settings-menu" onToggle={event => { if (!event.currentTarget.open) markUpdateSeen(); }}>
    <summary aria-label={fresh ? "Settings, new update" : "Settings"} title="Settings" aria-controls="site-settings-panel"><Settings aria-hidden="true" />{fresh && <span className="site-settings-dot" aria-hidden="true" />}</summary>
    <div id="site-settings-panel" className="site-settings-panel">
      {/* Per-browser, like the other display preferences; not part of account Sync. */}
      <section aria-label="Display">
        <p className="site-settings-group" aria-hidden="true">Display</p>
        <fieldset className="site-theme-picker">
          <legend className="sr-only">Theme</legend>
          <div className="site-theme-options">
            {themes.map(({ value, label, Icon }) => <label key={value}>
              <input type="radio" name="site-theme" value={value} checked={theme === value}
                onChange={() => writeDisplayPreferences({ siteTheme: value })} />
              <Icon aria-hidden="true" />{label}
            </label>)}
          </div>
        </fieldset>
        {/* The system's reduced-motion setting always applies, whatever is chosen here. */}
        <label className="site-motion-option"><input type="checkbox" checked={preferences.motion === "reduced"}
          onChange={event => writeDisplayPreferences({ motion: event.target.checked ? "reduced" : "auto" })} />Pause Motion</label>
      </section>
      {groups.map(({ heading, links }) => <section key={heading} aria-label={heading}>
        <p className="site-settings-group" aria-hidden="true">{heading}</p>
        <ul>
          {links.map(({ href, label, Icon, color }) => <li key={href}>
            {/* Full document navigation keeps the listening pages' unsaved-work prompts. */}
            <a className="site-settings-link" href={href} aria-current={pathname === href ? "page" : undefined}>
              <Icon className="welcome-settings-link-icon" data-color={color} aria-hidden="true" />{label}
              {href === "/version" && fresh && <small className="site-settings-update">New</small>}
              {href === "/account-sync" && syncSlot && <span className="yy-sync-slot" ref={syncSlot} />}
            </a>
          </li>)}
        </ul>
      </section>)}
    </div>
  </details>;
}
