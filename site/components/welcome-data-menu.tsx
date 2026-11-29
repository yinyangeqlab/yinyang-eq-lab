"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ArrowLeftRight, Database, Keyboard, Laptop, Settings, ShieldCheck } from "lucide-react";
import Link from "next/link";
import "./welcome-data-menu.css";

export function HeaderDisclosure({ label, trigger, className, panelId, children }: {
  label: string;
  trigger: ReactNode;
  className: string;
  panelId: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const disclosure = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);

  useEffect(() => {
    const details = disclosure.current;
    if (!details) return;
    details.open = false;
    function closeOutside(event: Event) {
      if (details?.open && !details.contains(event.target as Node)) details.open = false;
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [pathname]);

  return <details ref={disclosure} className={`site-header-disclosure ${className}`} name="site-header-menus"
    onKeyDown={event => {
      if (event.key !== "Escape" || !event.currentTarget.open) return;
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.open = false;
      summary.current?.focus({ preventScroll: true });
    }}
    onClick={event => {
      if ((event.target as Element).closest("a")) event.currentTarget.open = false;
    }}>
    <summary ref={summary} aria-label={label} aria-controls={panelId} title={label}>{trigger}</summary>
    <ul id={panelId} className="site-header-popup">{children}</ul>
  </details>;
}

const utilityLinks = [
  { href: "/account-sync", label: "Devices & Sync", Icon: Laptop },
  { href: "/sync", label: "Browser Sync", Icon: ArrowLeftRight },
  { href: "/privacy", label: "Privacy & Data", Icon: ShieldCheck },
  { href: "/my-data", label: "My data & sharing", Icon: Database },
  { href: "/shortcuts", label: "Help & Hotkeys", Icon: Keyboard },
];

export default function SiteDataMenu({ pathname, documentNavigation }: { pathname: string; documentNavigation: boolean }) {
  return <HeaderDisclosure className="site-utility-menu" panelId="site-utility-links" label="Settings and utilities"
    trigger={<Settings aria-hidden="true" />}>
    {utilityLinks.map(({ href, label, Icon }) => {
      const UtilityLink = documentNavigation || href === "/sync" ? "a" : Link;
      return <li key={href}>
        <UtilityLink className="site-header-link" href={href} {...(UtilityLink === Link && { prefetch: false })} aria-current={pathname === href ? "page" : undefined}>
          <Icon aria-hidden="true" />{label}
        </UtilityLink>
      </li>;
    })}
  </HeaderDisclosure>;
}
