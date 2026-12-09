"use client";
// The site shell: a top bar with four sections (bottom tabs on phones) and, under it, the pages of the
// current section. It replaces the sidebar shell (the old alpha-shell). Pages that have not been rebuilt yet
// still expect the old wrapper classes, so the content keeps them.
import { Headphones, Library, SlidersHorizontal, UserRound, type LucideIcon } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import AccountAutoSync from "@/components/account-auto-sync";
import SiteDataMenu from "@/components/welcome-data-menu";
import "@/components/kit/theme.css";
import "./app-shell.css";
import { applyMotionPreference, applyThemePreference, readDisplayPreferences, subscribeDisplayPreferences } from "@/lib/display-preferences";
import { buildLabel } from "@/lib/release-info";
import { SITE_TABS, siteTabFor, type SiteTabId } from "@/lib/site-nav";

const icons: Record<SiteTabId, LucideIcon> = { listen: Headphones, tune: SlidersHorizontal, library: Library, you: UserRound };

function CurrentSearch({ onChange }: { onChange: (search: string) => void }) {
  const search = useSearchParams().toString();
  useEffect(() => onChange(search), [search, onChange]);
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
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const shell = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const active = siteTabFor(pathname, search);
  const section = SITE_TABS.find(tab => tab.id === active);
  const here = (href: string) => {
    const [path, query = ""] = href.split(/[?#]/);
    if (path !== pathname) return false;
    const wanted = new URLSearchParams(query), current = new URLSearchParams(search);
    return [...wanted].every(([key, value]) => current.get(key) === value);
  };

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
    const apply = (value: ReturnType<typeof readDisplayPreferences>) => { applyMotionPreference(value.motion); applyThemePreference(value.siteTheme); };
    apply(readDisplayPreferences());
    return subscribeDisplayPreferences(apply);
  }, []);
  // While an older full-screen dialog is open, the bar and tabs are out of reach, as before.
  useEffect(() => {
    const update = () => setModalOpen([...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')].some(element => element.getClientRects().length > 0));
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "open", "class", "style"] });
    return () => observer.disconnect();
  }, []);

  // Plain links: every section loads fresh, so a player never keeps running behind another page.
  const tabs = (className: string, label: string) => <nav className={className} aria-label={label} inert={modalOpen}>
    {SITE_TABS.map(tab => { const Icon = icons[tab.id]; return <a key={tab.id} href={tab.href} aria-current={active === tab.id ? "page" : undefined}><Icon size={20} aria-hidden="true"/><span>{tab.label}</span></a>; })}
  </nav>;

  return <div className="alpha-app yy-shell" ref={shell} data-alpha-nav="topbar" data-alpha-layout="full" data-alpha-layout-ready="" data-alpha-destination={active ?? "utility"}>
    <Suspense fallback={null}><CurrentSearch onChange={setSearch}/></Suspense>
    <a className="alpha-skip" href="#alpha-content">Skip navigation</a>
    <div className="alpha-workspace">
      <header className="yy-bar" ref={bar} inert={modalOpen}>
        <div className="yy-bar-row">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Document navigation, so a private comparison can warn before leaving. */}
          <a className="yy-brand" href="/" aria-label="YinYang EQ home" aria-current={pathname === "/" ? "page" : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element -- A small fixed local mark, sized by the bar. */}
            <img src={`/brand-mark.svg?v=${buildLabel}`} alt="" width="28" height="28"/><span>YinYang EQ</span>
          </a>
          {tabs("yy-tabs", "Sections")}
          <div className="yy-bar-end"><SiteDataMenu pathname={pathname}/>{helpControl}</div>
        </div>
        {section && section.items.length > 0 && <nav className="yy-subnav" aria-label={`${section.label} pages`}>
          {section.items.map(item => <a key={item.href} href={item.href} aria-current={here(item.href) ? "page" : undefined}>{item.label}</a>)}
        </nav>}
      </header>
      {!privateComparison && pathname !== "/account-sync" && <div className="alpha-sync-region" inert={modalOpen}><AccountAutoSync/></div>}
      <div id="alpha-content" className="alpha-route-content" tabIndex={-1}>{helpPanel}{children}</div>
    </div>
    {tabs("yy-tabbar", "Sections")}
  </div>;
}
