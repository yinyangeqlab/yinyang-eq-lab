"use client";

import { buildLabel, releaseInfo, versionLabel } from "@/lib/release-info";
import SiteDataMenu from "@/components/welcome-data-menu";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export default function SiteTopbar({ title, inert, navigationControl, helpControl }: {
  title: string;
  inert?: boolean;
  navigationControl?: ReactNode;
  helpControl?: ReactNode;
}) {
  const pathname = usePathname() ?? "/";
  return (
    <header className="site-topbar" inert={inert}>
      <div className="site-topbar-start">
        {navigationControl}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Use document navigation so the private comparison can warn before leaving. */}
        <a className="site-topbar-brand" href="/" aria-label="YinYang EQ home">
          {/* eslint-disable-next-line @next/next/no-img-element -- The static SVG is sized by the header layout. */}
          <img src={`/brand-mark.svg?v=${buildLabel}`} alt="" width="32" height="32" />
          <span>YinYang <em>EQ</em></span>
        </a>
        <span className="site-topbar-title" title={title}>{title}</span>
      </div>
      <div className="site-topbar-actions">
        <a className="site-topbar-version" href="/version" title="About this version, changes and licensing"
          aria-label={`Version and release notes (${versionLabel})`} aria-current={pathname === "/version" ? "page" : undefined}>
          <span className="site-version-pill">{versionLabel} {releaseInfo.build.preview ? "Preview" : releaseInfo.channel}</span>
        </a>
        <SiteDataMenu pathname={pathname} />
        {helpControl}
      </div>
    </header>
  );
}
