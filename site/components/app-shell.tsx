"use client";
// The site shell: Home and six sections in a top bar (all bottom tabs on phones) and, under it, the pages of the
// current section. It replaces the sidebar shell (the old alpha-shell). Pages that have not been rebuilt yet
// still expect the old wrapper classes, so the content keeps them.
import AndroidMark from "@/components/android-mark";
import { ChartSpline, Headphones, House, Library, SlidersHorizontal, UserRound, type LucideIcon } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import AccountAutoSync from "@/components/account-auto-sync";
import SiteDataMenu from "@/components/welcome-data-menu";
import "@/components/kit/theme.css";
import "./app-shell.css";
import { applyMotionPreference, applyThemePreference, readDisplayPreferences, subscribeDisplayPreferences, watchSystemTheme } from "@/lib/display-preferences";
import { buildLabel } from "@/lib/release-info";
import { revealCurrent, revealItem } from "@/lib/reveal-current";
import { compareTabHref, lastComparison, SITE_TABS, siteTabFor, type SiteTabId } from "@/lib/site-nav";
import { TUNE_TAB_ICONS } from "@/components/tune-tab-icons";

const icons: Record<SiteTabId, LucideIcon | typeof AndroidMark> = { android: AndroidMark, listen: Headphones, tune: SlidersHorizontal, graphs: ChartSpline, library: Library, you: UserRound };

// Shorter names that keep the section row on one line on narrow screens. Screen readers always get the full name.
const shortLabels: Record<string, string> = {
  "Quick AutoEQ": "Quick", "Guided Personal EQ": "Guided", "Advanced Tuning": "Advanced", "Peak & Dip Finder": "Finder",
  "Music Library": "Music", "Community Preferences": "Community", "Glossary & Guides": "Guides",
  "Sync & Devices": "Sync",
};

const neverChanges = () => () => {};

/** Renders `children` with the current query string. It is read during render, so the server's HTML already
 *  marks the right section and page (an effect would leave the first paint pointing at the wrong one). */
function WithSearch({ children }: { children: (search: string) => ReactNode }) {
  return <>{children(useSearchParams().toString())}</>;
}

export default function AppShell({ children, helpControl, helpPanel, privateComparison = false }: {
  children: ReactNode;
  helpControl?: ReactNode;
  helpPanel?: ReactNode;
  /** Compare EQs holds audio only in this page, so it never runs account sync. */
  privateComparison?: boolean;
}) {
  const pathname = usePathname() || "/";
  // Read once per page: every section loads fresh, so the value cannot go stale while the bar is showing.
  const last = useSyncExternalStore(neverChanges, lastComparison, () => null);
  const [modalOpen, setModalOpen] = useState(false);
  const [syncSlot, setSyncSlot] = useState<HTMLElement | null>(null);
  const shell = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const here = (href: string, search: string) => {
    const [path, query = ""] = href.split(/[?#]/);
    if (path !== pathname) return false;
    const wanted = new URLSearchParams(query), current = new URLSearchParams(search);
    return [...wanted].every(([key, value]) => current.get(key) === value);
  };
  // On a phone the section's page row scrolls sideways; bring the current page into view without moving focus.
  // The ref on the row covers a row that mounts later (the address-dependent row replaces its fallback); this effect covers later navigations.
  useEffect(() => { revealCurrent(shell.current?.querySelector<HTMLElement>(".yy-subnav") ?? null); });

  // Older pages place sticky headers under the bar using this height.
  useEffect(() => {
    const root = shell.current, header = bar.current;
    if (!root || !header) return;
    const update = () => { root.style.setProperty("--site-header-block-size", `${header.offsetHeight}px`); root.style.setProperty("--site-topbar-height", `${header.offsetHeight}px`); };
    const observer = new ResizeObserver(update);
    observer.observe(header, { box: "border-box" });
    update();
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const apply = (value = readDisplayPreferences()) => { applyMotionPreference(value.motion); applyThemePreference(value.siteTheme); };
    apply();
    const stops = [subscribeDisplayPreferences(apply), watchSystemTheme(() => apply())];
    return () => stops.forEach(stop => stop());
  }, []);
  // While an older full-screen dialog is open, the bar and tabs are out of reach, as before.
  useEffect(() => {
    const update = () => setModalOpen([...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')].some(element => element.getClientRects().length > 0));
    update();
    const observer = new MutationObserver(records => {
      // Waveform overlays update every animation frame and cannot open or hide a dialog.
      if (records.some(record => record.attributeName !== "style" ||
        !(record.target instanceof Element && record.target.matches(".waveform-playhead, .waveform-played-layer")))) update();
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "open", "class", "style", "role", "aria-modal"] });
    return () => observer.disconnect();
  }, []);

  // Plain links: every section loads fresh, so a player never keeps running behind another page.
  const tabs = (className: string, label: string, search: string) => { const active = siteTabFor(pathname, search); return <nav className={className} aria-label={label} inert={modalOpen}>
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Home must unload the current audio graph like the other section links. */}
    <a href="/" data-tab="home" aria-current={pathname === "/" ? "page" : undefined}><House size={22} aria-hidden="true"/><span>Home</span></a>
    {SITE_TABS.map(tab => { const Icon = icons[tab.id]; return <a key={tab.id} data-tab={tab.id} href={tab.id === "listen" ? compareTabHref(last, active === "listen") : tab.href} aria-current={active === tab.id ? "page" : undefined}><Icon size={22} aria-hidden="true"/><span>{tab.label}</span></a>; })}
  </nav>; };
  const subnav = (search: string) => { const section = SITE_TABS.find(tab => tab.id === siteTabFor(pathname, search)); return section && section.items.length > 0 && <nav className="yy-subnav" ref={revealCurrent} aria-label={`${section.label} pages`}
    onFocus={event => { if (event.target.matches(":focus-visible")) revealItem(event.currentTarget, event.target); }}>
    {section.items.map(item => { const short = shortLabels[item.label]; return <a key={item.href} href={item.href} aria-label={short && item.label} aria-current={here(item.href, search) ? "page" : undefined}>
      {TUNE_TAB_ICONS[item.href]}{short ? <><span className="yy-nav-long">{item.label}</span><span className="yy-nav-short">{short}</span></> : item.label}
    </a>; })}
  </nav>; };
  const withSearch = (render: (search: string) => ReactNode) => <Suspense fallback={render("")}><WithSearch>{render}</WithSearch></Suspense>;

  return <div className="alpha-app yy-shell" ref={shell} data-alpha-nav="topbar" data-alpha-layout="full" data-alpha-layout-ready="" data-alpha-destination={siteTabFor(pathname) ?? "utility"}>
    <a className="alpha-skip" href="#alpha-content">Skip navigation</a>
    <div className="alpha-workspace">
      <header className="yy-bar" ref={bar} inert={modalOpen}>
        <div className="yy-bar-row">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Document navigation, so a private comparison can warn before leaving. */}
          <a className="yy-brand" href="/" aria-label="YinYang EQ home" aria-current={pathname === "/" ? "page" : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element -- A small fixed local mark, sized by the bar. */}
            <img src={`/brand-mark.svg?v=${buildLabel}`} alt="" width="28" height="28"/><span>YinYang EQ</span>
          </a>
          {withSearch(search => tabs("yy-tabs", "Sections", search))}
          <div className="yy-bar-end"><span className="yy-sync-slot" ref={setSyncSlot}/><SiteDataMenu pathname={pathname}/>{helpControl}</div>
        </div>
        {withSearch(subnav)}
      </header>
      {!privateComparison && pathname !== "/account-sync" && <div className="alpha-sync-region" inert={modalOpen}><AccountAutoSync slot={syncSlot}/></div>}
      <div id="alpha-content" className="alpha-route-content" tabIndex={-1}>{helpPanel}{children}</div>
    </div>
    {withSearch(search => tabs("yy-tabbar", "Sections", search))}
  </div>;
}
