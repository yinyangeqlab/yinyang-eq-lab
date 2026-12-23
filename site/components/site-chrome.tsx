"use client";
import { BLIND_EQ_COMPARE_PATH } from "@/lib/blind-eq";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import AppShell from "@/components/app-shell";
import PrivacyEvents from "@/components/privacy-events";
import ServiceWarningPopup from "@/components/service-warning";
import SharingWelcome from "@/components/sharing-welcome";
import SiteDataFooter from "@/components/site-data-footer";
import SiteHelp from "@/components/site-help";
import SiteTopbar from "@/components/site-topbar";
import TuningSession from "@/components/tuning-session";

/** Owner decision, December 2, 2026: the free-text site help gave inconsistent answers, so it is hidden
 * until a predictable replacement exists. Help & Hotkeys stays available. Set to true to restore it. */
export const SITE_HELP_VISIBLE = false;

type HelpRender = (helpControl: ReactNode, helpPanel: ReactNode) => ReactNode;
function WithSiteHelp({ children }: { children: HelpRender }) {
  return SITE_HELP_VISIBLE ? <SiteHelp>{children}</SiteHelp> : <>{children(null, null)}</>;
}

// Guest shootouts use a standalone header, or no chrome when embedded.
const STANDALONE = /^\/(?:embed\/[^/]+|s\/[^/]+(?:\/results)?)\/?$/;

export function isStandalonePath(pathname: string | null): boolean {
  return pathname !== null && (STANDALONE.test(pathname) || pathname === "/share-shootout");
}

export default function SiteChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const comparison = pathname === BLIND_EQ_COMPARE_PATH;
  if (isStandalonePath(pathname) && pathname) {
    const title = pathname === "/share-shootout" ? "Create a Shareable Shootout"
      : /\/results\/?$/.test(pathname) ? "Private shootout results"
      : "Blind Shootout";
    if (pathname.startsWith("/embed/")) return <>{children}</>;
    return <WithSiteHelp>{(helpControl, helpPanel) => <>
      <SiteTopbar title={title} helpControl={helpControl} />
      {helpPanel}
      {children}
    </>}</WithSiteHelp>;
  }
  return <WithSiteHelp>{(helpControl, helpPanel) => <>
    {!comparison && <PrivacyEvents />}
    <AppShell privateComparison={comparison} helpControl={helpControl} helpPanel={helpPanel}>
      {!comparison && <><ServiceWarningPopup /><TuningSession pathname={pathname} /><SharingWelcome pathname={pathname} /></>}
      {children}
      {!comparison && <SiteDataFooter pathname={pathname} />}
    </AppShell>
  </>}</WithSiteHelp>;
}
