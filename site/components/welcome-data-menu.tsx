"use client";

import { useEffect, useRef } from "react";
import { ArrowLeftRight, Database, Keyboard, Laptop, Settings, ShieldCheck } from "lucide-react";
import "./welcome-data-menu.css";

// The update242 settings button, grouped, with the coloured icon tiles of the earlier data menu.
const groups = [
  { heading: "Sync", links: [
    { href: "/account-sync", label: "Sync & devices", Icon: Laptop, color: "mint" },
    { href: "/sync", label: "Browser sync", Icon: ArrowLeftRight, color: "blue" },
  ] },
  { heading: "Your data", links: [
    { href: "/my-data", label: "My data", Icon: Database, color: "violet" },
    { href: "/privacy", label: "Privacy notice", Icon: ShieldCheck, color: "green" },
  ] },
  { heading: "Help", links: [
    { href: "/shortcuts", label: "Help & hotkeys", Icon: Keyboard, color: "amber" },
  ] },
] as const;

export default function SiteDataMenu({ pathname }: { pathname: string }) {
  const menu = useRef<HTMLDetailsElement>(null);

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
