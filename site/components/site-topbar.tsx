"use client";

import { buildLabel, versionLabel } from "@/lib/release-info";
import SiteVersionBadge from "@/components/site-beta-notice";
import SiteDataMenu from "@/components/welcome-data-menu";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export default function SiteTopbar({ title, inert, navigation, menuControl, layoutControl, helpControl, documentNavigation = true }: {
  title?: string;
  documentNavigation?: boolean;
  inert?: boolean;
  navigation?: ReactNode;
  menuControl?: ReactNode;
  layoutControl?: ReactNode;
  helpControl?: ReactNode;
}) {
  const pathname = usePathname() ?? "/";
  return <header className="site-topbar" data-shared-navigation={navigation ? "true" : undefined} inert={inert}>
    <div className="site-topbar-start">
      {menuControl}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Keep document navigation for private comparisons. */}
      <a className="site-topbar-brand" href="/" aria-label="YinYang EQ home">
        {/* eslint-disable-next-line @next/next/no-img-element -- The local mark has a fixed size and uses the static asset pipeline. */}
        <img src={`/brand-mark.svg?v=${buildLabel}`} alt="" width="30" height="30" />
        <span>YinYang EQ</span>
      </a>
      {!navigation && <span className="site-topbar-title">{title}</span>}
    </div>
    {navigation}
    <div className="site-topbar-actions">
      <a className="site-topbar-version" href="/version" aria-label={`Version and release notes (${versionLabel})`}
        aria-current={pathname === "/version" ? "page" : undefined}>
        <SiteVersionBadge />
      </a>
      {layoutControl}
      <SiteDataMenu pathname={pathname} documentNavigation={documentNavigation} />
      {helpControl}
    </div>
  </header>;
}
