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
import { buildLabel } from "@/lib/release-info";
import { revealCurrent, revealItem } from "@/lib/reveal-current";
import { compareTabHref, lastComparison, SITE_TABS, siteItemFor, siteTabFor, type SiteTabId } from "@/lib/site-nav";
import { TUNE_TAB_ICONS } from "@/components/tune-tab-icons";

const icons: Record<SiteTabId, LucideIcon | typeof AndroidMark> = { android: AndroidMark, listen: Headphones, tune: SlidersHorizontal, graphs: ChartSpline, library: Library, you: UserRound };

// Shorter names that keep the section row on one line on narrow screens. Screen readers always get the full name.
const shortLabels: Record<string, string> = {
  "Quick AutoEQ": "Quick", "Guided Personal EQ": "Guided", "Advanced Tuning": "Advanced", "Peak & Dip Finder": "Finder",
  "Music Library": "Music", "Community Preferences": "Community", "Glossary & Guides": "Guides",
  "Sync & Devices": "Sync",
};

const neverChanges = () => () => {};

// The bars read the query string from the address while they render, and stay the same elements from the server's HTML
// on, so a tab keeps the keyboard focus. The router reports later changes only inside a Suspense boundary, which
// would build the bars twice: a component that draws nothing listens there and tells them to read again.
const searchReaders = new Set<() => void>();
const followSearch = (reader: () => void) => { searchReaders.add(reader); return () => { searchReaders.delete(reader); }; };
function SearchWatcher() {
  useSearchParams();
  useEffect(() => searchReaders.forEach(read => read()));
  return null;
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
  const [syncSlot, setSyncSlot] = useState<HTMLElement | null>(null);
  const shell = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  // The server's HTML cannot know the query string. Only /shootout needs it: until then no section is marked there, and
  // an empty page row keeps the height, because every page left at that address has one.
  const search = useSyncExternalStore<string | null>(followSearch, () => window.location.search, () => null);
  const undecided = search === null && pathname === "/shootout";
  const active = undecided ? null : siteTabFor(pathname, search ?? "");
  const section = SITE_TABS.find(tab => tab.id === active), page = section && siteItemFor(section, pathname, search ?? "");
  // On a phone the section's page row scrolls sideways; bring the current page into view without moving focus.
  // The ref on the row covers a row that mounts later; this effect covers one that is filled or marked later.
  useEffect(() => { revealCurrent(shell.current?.querySelector<HTMLElement>(".yy-subnav") ?? null); });

  // Older pages place sticky headers under the bar using this height.
  useEffect(() => {
    const root = shell.current, header = bar.current;
    if (!root || !header) return;
    let width = header.offsetWidth;
    const update = () => {
      root.style.setProperty("--site-header-block-size", `${header.offsetHeight}px`); root.style.setProperty("--site-topbar-height", `${header.offsetHeight}px`);
      // A phone that was turned has a page row of another width.
      if (header.offsetWidth !== width) { width = header.offsetWidth; revealCurrent(header.querySelector<HTMLElement>(".yy-subnav")); }
    };
    if (typeof ResizeObserver === "undefined") { update(); return; }
    const observer = new ResizeObserver(update);
    observer.observe(header, { box: "border-box" });
    update();
    return () => observer.disconnect();
  }, []);
  // Plain links: every section loads fresh, so a player never keeps running behind another page.
  const tabs = (className: string) => <nav className={className} aria-label="Sections">
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Home must unload the current audio graph like the other section links. */}
    {className === "yy-tabbar" && <a href="/" data-tab="home" aria-current={pathname === "/" ? "page" : undefined}><House size={22} aria-hidden="true"/><span>Home</span></a>}
    {SITE_TABS.map(tab => { const Icon = icons[tab.id]; return <a key={tab.id} data-tab={tab.id} href={tab.id === "listen" ? compareTabHref(last, active === "listen") : tab.href} aria-current={active === tab.id ? "page" : undefined}><Icon size={22} aria-hidden="true"/><span>{tab.label}</span></a>; })}
  </nav>;
  const subnav = (undecided || section && section.items.length > 0) && <nav className="yy-subnav" ref={revealCurrent} aria-label={section && `${section.label} pages`}
    onFocus={event => { if (event.target.matches(":focus-visible")) revealItem(event.currentTarget, event.target); }}>
    {section?.items.map(item => { const short = shortLabels[item.label]; return <a key={item.href} href={item.href} aria-label={short && item.label} aria-current={item === page ? "page" : undefined}>
      {TUNE_TAB_ICONS[item.href]}{short ? <><span className="yy-nav-long">{item.label}</span><span className="yy-nav-short">{short}</span></> : item.label}
    </a>; })}
  </nav>;

  return <div className="alpha-app yy-shell" ref={shell} data-alpha-destination={active ?? "utility"}>
    <Suspense fallback={null}><SearchWatcher/></Suspense>
    <a className="alpha-skip" href="#alpha-content">Skip navigation</a>
    <div className="alpha-workspace">
      <header className="yy-bar" ref={bar}>
        <div className="yy-bar-row">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Document navigation, so a private comparison can warn before leaving. */}
          <a className="yy-brand" href="/" aria-label="YinYang EQ home" aria-current={pathname === "/" ? "page" : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element -- A small fixed local mark, sized by the bar. */}
            <img src={`/brand-mark.svg?v=${buildLabel}`} alt="" width="28" height="28"/><span>YinYang EQ</span>
          </a>
          {tabs("yy-tabs")}
          <div className="yy-bar-end"><SiteDataMenu pathname={pathname} syncSlot={setSyncSlot}/>{helpControl}</div>
        </div>
        {subnav}
      </header>
      {!privateComparison && pathname !== "/account-sync" && <div className="alpha-sync-region"><AccountAutoSync slot={syncSlot}/></div>}
      <div id="alpha-content" className="alpha-route-content" tabIndex={-1}>{helpPanel}{children}</div>
    </div>
    {tabs("yy-tabbar")}
  </div>;
}
