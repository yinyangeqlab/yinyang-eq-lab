"use client";
import { BLIND_EQ_COMPARE_PATH } from "@/lib/blind-eq";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import AlphaShell from "@/components/alpha-shell";
import PrivacyEvents from "@/components/privacy-events";
import ServiceWarningPopup from "@/components/service-warning";
import SiteDataFooter from "@/components/site-data-footer";
import SiteHelp from "@/components/site-help";
import SiteTopbar from "@/components/site-topbar";
import TuningSession from "@/components/tuning-session";

// Guest shootouts use a standalone header, or no chrome when embedded.
const STANDALONE = /^\/(?:embed\/[^/]+|s\/[^/]+(?:\/results)?)\/?$/;

export function isStandalonePath(pathname: string | null): boolean {
  return pathname !== null && (STANDALONE.test(pathname) || pathname === "/share-shootout");
}

export default function SiteChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const comparison = pathname === BLIND_EQ_COMPARE_PATH;
  if (isStandalonePath(pathname) && pathname) {
    const title = pathname === "/share-shootout" ? "Create a shareable shootout"
      : /\/results\/?$/.test(pathname) ? "Private shootout results"
      : "Blind shootout";
    if (pathname.startsWith("/embed/")) return <>{children}</>;
    return <SiteHelp>{(helpControl, helpPanel) => <>
      <SiteTopbar title={title} helpControl={helpControl} />
      {helpPanel}
      {children}
    </>}</SiteHelp>;
  }
  return <SiteHelp>{(helpControl, helpPanel) => <>
    {!comparison && <PrivacyEvents />}
    <AlphaShell privateComparison={comparison} helpControl={helpControl} helpPanel={helpPanel}>
      {!comparison && <><ServiceWarningPopup /><TuningSession pathname={pathname} /></>}
      {children}
      {!comparison && <SiteDataFooter />}
    </AlphaShell>
  </>}</SiteHelp>;
}
