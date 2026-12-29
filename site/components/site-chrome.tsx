"use client";
import { BLIND_EQ_COMPARE_PATH } from "@/lib/blind-eq";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import AppShell from "@/components/app-shell";
import PrivacyEvents from "@/components/privacy-events";
import ServiceWarningPopup from "@/components/service-warning";
import { LoadError } from "@/components/load-part";
import SiteDataFooter from "@/components/site-data-footer";
import SiteTopbar from "@/components/site-topbar";
import TuningSession from "@/components/tuning-session";
import { useDisplayPreferences } from "@/lib/use-display-preferences";

/** The free-text site help gave inconsistent answers, so it is hidden until a predictable replacement exists.
 * Help & Hotkeys stays available. Set to true to restore it, but first make sure that the page stays when the script of
 * SiteHelp cannot be loaded: today SiteHelp is drawn around the page. */
export const SITE_HELP_VISIBLE = false;

const SHARING_TOOLS = new Set(["/listen", "/preference-tuning", "/music-library", "/ear-tuning", "/community-preferences"]);
const SharingWelcome = dynamic(() => import("@/components/sharing-welcome"), {
  loading: ({ error, retry }) => error ? <LoadError name="Sharing choices" onRetry={() => retry?.()}/> : null,
});
const SiteHelp = dynamic(() => import("@/components/site-help"));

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
  useDisplayPreferences();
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
      {!comparison && <><ServiceWarningPopup /><TuningSession pathname={pathname} />
        {pathname && SHARING_TOOLS.has(pathname) && <SharingWelcome/>}
      </>}
      {children}
      {!comparison && <SiteDataFooter pathname={pathname} />}
    </AppShell>
  </>}</WithSiteHelp>;
}
