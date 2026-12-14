"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { Database, Image as ImageIcon, Keyboard, Laptop, Moon, Settings, ShieldCheck, Smartphone, Sun } from "lucide-react";
import { displayPreferencesSnapshot, parseDisplayPreferences, subscribeDisplayPreferences, writeDisplayPreferences } from "@/lib/display-preferences";
import "./welcome-data-menu.css";

// The update242 settings button, grouped, with the coloured icon tiles of the earlier data menu.
// One Sync entry: linking another browser (/sync) is a step inside Sync & devices.
const groups = [
  { heading: "Sync", links: [
    { href: "/account-sync", label: "Sync & devices", Icon: Laptop, color: "mint" },
  ] },
  { heading: "Your data", links: [
    { href: "/my-data", label: "My data", Icon: Database, color: "violet" },
    { href: "/privacy", label: "Privacy notice", Icon: ShieldCheck, color: "green" },
  ] },
  { heading: "Help", links: [
    { href: "/shortcuts", label: "Help & hotkeys", Icon: Keyboard, color: "amber" },
  ] },
  { heading: "Downloads", links: [
    { href: "/android", label: "Android apps", Icon: Smartphone, color: "blue" },
    { href: "/miscellaneous#wallpapers", label: "Wallpapers", Icon: ImageIcon, color: "violet" },
  ] },
] as const;

const themes = [
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "light", label: "Light", Icon: Sun },
] as const;

export default function SiteDataMenu({ pathname }: { pathname: string }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const preferences = parseDisplayPreferences(useSyncExternalStore(subscribeDisplayPreferences, displayPreferencesSnapshot, () => "{}"));
  const theme = preferences.siteTheme;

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

  return <details ref={menu} className="site-settings-menu">
    <summary aria-label="Settings" title="Settings" aria-controls="site-settings-panel"><Settings aria-hidden="true" /></summary>
    <div id="site-settings-panel" className="site-settings-panel">
      {/* Per-browser, like the other display preferences; not part of account Sync. */}
      <section aria-label="Theme">
        <p className="site-settings-group" aria-hidden="true">Theme</p>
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
      </section>
      {groups.map(({ heading, links }) => <section key={heading} aria-label={heading}>
        <p className="site-settings-group" aria-hidden="true">{heading}</p>
        <ul>
          {links.map(({ href, label, Icon, color }) => <li key={href}>
            {/* Full document navigation keeps the listening pages' unsaved-work prompts. */}
            <a className="site-settings-link" href={href} aria-current={pathname === href ? "page" : undefined}>
              <Icon className="welcome-settings-link-icon" data-color={color} aria-hidden="true" />{label}
            </a>
          </li>)}
        </ul>
      </section>)}
    </div>
  </details>;
}
