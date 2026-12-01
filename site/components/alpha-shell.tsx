"use client";

import Link from "next/link";
import { BookA, ChartSpline, ChevronDown, ClipboardCheck, ListChecks, Menu, PanelTopIcon, Ruler, X } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { KeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode, Ref } from "react";
import { BLIND_EQ_COMPARE_PATH } from "@/lib/blind-eq";
import { isPersonalAreaSection, PERSONAL_AREA_TITLE } from "@/lib/personal-area";
import AccountAutoSync from "@/components/account-auto-sync";
import { HeaderDisclosure } from "@/components/welcome-data-menu";
import SiteTopbar from "@/components/site-topbar";
import { applyMotionPreference, readDisplayPreferences, subscribeDisplayPreferences } from "@/lib/display-preferences";

type Destination = "home" | "listen" | "compare" | "tune" | "ear" | "library" | "rankings" | "space" | "terms";
type Layout = "full" | "icons" | "hidden";
const PHONE_VIEWPORT = "(max-width: 600px)";
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

// Match the path commands across poses so the browser can morph one unbroken EQ line.
const tuningCurveRest = "M5 13C8 13 8 14 11 16S15 18 17 16S21 10 23 12S26 16 29 15";
const tuningCurveFlat = "M5 16C8 16 8 16 11 16S15 16 17 16S21 16 23 16S26 16 29 16";
const tuningCurveLoop = [
  tuningCurveRest,
  "M5 8C8 8 9 9 11 12S15 16 17 16S21 16 23 19S26 21 29 21", // Bass up, treble down.
  "M5 10C8 10 8 13 11 17S15 21 17 21S21 21 23 17S26 10 29 10", // Broad mid dip.
  "M5 21C8 21 9 19 11 17S15 15 17 16S21 15 23 11S26 8 29 8", // Bass down, treble up.
  "M5 11C8 11 8 21 11 21S15 11 17 11S21 21 23 21S26 11 29 11", // Two dips and a peak.
  tuningCurveFlat,
  tuningCurveFlat,
  tuningCurveRest,
].join(";");
const tuningCurveEasing = Array(7).fill(".42 0 .58 1").join(";");

function subscribePhoneViewport(onChange: () => void) {
  const viewport = window.matchMedia(PHONE_VIEWPORT);
  viewport.addEventListener("change", onChange);
  return () => viewport.removeEventListener("change", onChange);
}
const destinations: { id: Destination; label: string; compactLabel?: string; href: string }[] = [
  { id: "home", label: "Home", href: "/" },
  { id: "compare", label: "Compare EQs", compactLabel: "Compare", href: BLIND_EQ_COMPARE_PATH },
  { id: "tune", label: "Personal EQ Tuning", compactLabel: "Tuning", href: "/preference-tuning" },
  { id: "ear", label: "Peak & Dip Finder", compactLabel: "Finder", href: "/ear-tuning" },
  { id: "space", label: PERSONAL_AREA_TITLE, compactLabel: "Collection", href: "/shootout?tab=profile" },
];

const guides = [
  { label: "Glossary", href: "/glossary", icon: BookA },
  { label: "Listening and EQ Methodology", href: "/glossary/methodology", icon: ListChecks },
  { label: "IEM Measurement Guide", href: "/glossary/iem-measurement", icon: Ruler },
  { label: "Audio Fact Checks", href: "/glossary/audio-facts", icon: ClipboardCheck },
  { label: "EQ Fitter Benchmark", href: "/glossary/eq-fitting", icon: ChartSpline },
];
const libraryLinks = [
  { id: "rankings", label: "Research", href: "/shootout?tab=rankings" },
  { id: "library", label: "Music Library", href: "/music-library" },
  { id: "listen", label: "Listen", href: "/listen" },
] as const;

function guideFor(path: string) {
  return guides.find(guide => path === guide.href || (guide.href !== "/glossary" && path.startsWith(guide.href + "/")));
}

function GuideNavigation({ path, active, follow, documentNavigation }: {
  path: string; active: Destination | null; documentNavigation: boolean; follow: () => void;
}) {
  const GuideLink = documentNavigation ? "a" : Link;
  const options = documentNavigation ? {} : { prefetch: false as const };
  const current = guideFor(path);
  return <HeaderDisclosure className={active && ["terms", "rankings", "library", "listen"].includes(active)
    ? "site-guides-menu is-current" : "site-guides-menu"} label="Guides & Library" panelId="alpha-guide-links"
    trigger={<><DestinationIcon kind="terms"/><span className="site-nav-label">Guides &amp; Library</span>
      <span className="site-nav-short" aria-hidden="true">Guides</span><ChevronDown className="site-disclosure-chevron" aria-hidden="true"/></>}>
    {guides.map(({ label, href, icon: Icon }) => <li key={href}>
      <GuideLink className="site-header-link" href={href} {...options} aria-current={current?.href === href ? path === href ? "page" : "location" : undefined}
        onClick={follow}><Icon aria-hidden="true"/>{label}</GuideLink>
    </li>)}
    {libraryLinks.map(({ id, label, href }) => <li key={href}>
      <GuideLink className="site-header-link" href={href} {...options} aria-current={active === id ? "page" : undefined} onClick={follow}>
        <DestinationIcon kind={id}/>{label}
      </GuideLink>
    </li>)}
  </HeaderDisclosure>;
}

function destinationFor(path: string, tab: string | null): Destination | null {
  if (path === "/glossary" || path.startsWith("/glossary/")) return "terms";
  if (path === "/listen") return "listen";
  if (path === BLIND_EQ_COMPARE_PATH) return "compare";
  if (path.startsWith("/shootout/personal")) return "listen";
  if (path.startsWith("/shootout")) return isPersonalAreaSection(tab) ? "space" : tab === "rankings" ? "rankings" : tab === "music" ? "library" : "listen";
  if (path.startsWith("/music-library")) return "library";
  if (path === "/ear-tuning") return "ear";
  if (path.includes("tuning")) return "tune";
  if (["/discover", "/community-preferences", "/curve-credits", "/listeners"].some(p => path.startsWith(p))) return "rankings";
  return path === "/" || path === "/home" ? "home" : null;
}

function DestinationIcon({ kind, tuneAnimation }: { kind: Destination; tuneAnimation?: Ref<SVGAnimationElement> }) {
  return <svg className="alpha-destination-icon" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    {kind === "home" ? <>
      <path d="m5 15 11-9 11 9m-19-2.5V25h5.5v-7h5v7H24V12.5"/>
      <g className="alpha-home-orbit">
        <circle cx="16" cy="16" r="12.3" opacity=".36" strokeWidth=".9" strokeDasharray=".5 2.4"/>
        <g className="alpha-home-rocket">
          <g transform="translate(16 3.7)" strokeWidth="1">
            <path className="alpha-home-rocket-body" d="M-2.3-1.5C-.7-2.4 2.2-2.2 4.7 0 2.2 2.2-.7 2.4-2.3 1.5ZM-2.3-1.5l-1.6-1v5l1.6-1"/>
            <circle cx="1.5" cy="0" r=".65" fill="currentColor" stroke="none"/>
            <path d="M-5.5 0H-7.3" opacity=".8"/>
          </g>
        </g>
      </g>
    </> :
      kind === "listen" ? <><path d="M5 18v-3a11 11 0 0 1 22 0v3"/><rect x="3" y="15" width="5" height="11" rx="2"/><rect x="24" y="15" width="5" height="11" rx="2"/><path className="alpha-room-wave room-wave-one" d="M12 15v6"/><path className="alpha-room-wave" d="M16 12v12"/><path className="alpha-room-wave room-wave-three" d="M20 15v6"/></> :
      kind === "compare" ? <><rect x="3" y="7" width="11" height="18" rx="3"/><rect x="18" y="7" width="11" height="18" rx="3"/><path d="m6 19 2.5-6 2.5 6m-4.3-1.6h3.6M21.5 13h2.4a1.5 1.5 0 1 1 0 3h-2.4m0-3v6m0-3h2.7a1.5 1.5 0 1 1 0 3h-2.7"/></> :
      kind === "tune" ? <>
        <path d="M3 25h26M5 5v20" opacity=".65"/>
        <path className="alpha-tune-curve" d={tuningCurveRest}>
          <animate ref={tuneAnimation} attributeName="d" begin="indefinite" dur="6s" repeatCount="indefinite"
            values={tuningCurveLoop} keyTimes="0;.16;.32;.48;.64;.8;.88;1" calcMode="spline" keySplines={tuningCurveEasing}/>
        </path>
      </> :
      kind === "ear" ? <><path d="M4 17h4l3-6 4 13 4-16 3 9h6"/><circle className="alpha-ear-marker" cx="19" cy="8" r="1.6"/></> :
      kind === "library" ? <>
        <rect x="3" y="6" width="26" height="21" rx="3" />
        <g className="alpha-library-record">
          <circle cx="13" cy="16" r="7" />
          <circle cx="13" cy="16" r="1.3" />
          <path d="M9 14a4.5 4.5 0 0 1 3.4-2.4m1.2 8.8A4.5 4.5 0 0 0 17 18" opacity=".68" />
        </g>
        <circle cx="25" cy="11" r="1.4" />
        <path d="M25 12.5v6.7l-3.4 3.3M7 24h3" />
      </> :
      kind === "rankings" ? <><path d="M4 28h25" opacity=".5"/><rect className="alpha-research-bar" x="5" y="16" width="6" height="12" rx="1"/><rect className="alpha-research-bar" x="13" y="7" width="6" height="21" rx="1"/><rect className="alpha-research-bar" x="21" y="20" width="6" height="8" rx="1"/><path d="m14 3 2-2 2 2"/></> :
      kind === "terms" ? <><path d="M16 8C12 5 7 5 3 6v19c4-1 9-1 13 2 4-3 9-3 13-2V6c-4-1-9-1-13 2Zm0 0v19"/><path className="alpha-terms-lines" pathLength="1" d="m7 11 5 1m-5 4 5 1m8-5 5-1m-5 6 5-1" opacity=".65"/></> :
      <>
        <path d="M9 24a6.5 6.5 0 0 1-.7-13 8.4 8.4 0 0 1 16.2 1.4A5.9 5.9 0 0 1 23.6 24Z"/>
        <path className="alpha-collection-upload" d="M16 20v-7m-3 3 3-3 3 3"/>
      </>}
  </svg>;
}

type RouteQuery = { path: string; tab: string | null };

function QueryDestination({ path, onChange }: { path: string; onChange: (query: RouteQuery) => void }) {
  const params = useSearchParams();
  const tab = params.get("tab");
  useEffect(() => onChange({ path, tab }), [path, tab, onChange]);
  return null;
}

export default function AlphaShell({ children, helpControl, helpPanel, privateComparison = false }: {
  children: ReactNode;
  helpControl?: ReactNode;
  helpPanel?: ReactNode;
  privateComparison?: boolean;
}) {
  const pathname = usePathname() || "/";
  const [query, setQuery] = useState<RouteQuery | null>(null);
  const currentQuery = query?.path === pathname ? query : null;
  const active = destinationFor(pathname, currentQuery?.tab ?? null);
  const phone = useSyncExternalStore(subscribePhoneViewport, () => window.matchMedia(PHONE_VIEWPORT).matches, () => false);
  const [desktopLayout, setLayout] = useState<Layout>("full");
  const [phoneMenuOpen, setPhoneMenuOpen] = useState(false);
  const layout = phone ? (phoneMenuOpen ? "full" : "hidden") : desktopLayout;
  const [layoutLoaded, setLayoutLoaded] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  const phoneToggle = useRef<HTMLButtonElement>(null);
  const workspace = useRef<HTMLDivElement>(null);
  const tuneAnimation = useRef<SVGAnimationElement>(null);
  const keepSavedLayout = useRef(false);
  useEffect(() => {
    const container = workspace.current;
    const header = container?.querySelector<HTMLElement>(".site-topbar");
    if (!container || !header) return;
    const update = () => container.style.setProperty("--site-header-block-size", `${header.offsetHeight}px`);
    const observer = new ResizeObserver(update);
    observer.observe(header, { box: "border-box" });
    update();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const compact = window.matchMedia("(max-width: 800px)").matches && !window.matchMedia(PHONE_VIEWPORT).matches;
    try {
      const saved = localStorage.getItem("yinyang-navigation-layout");
      // A saved desktop preference should leave room for content on the first narrow view.
      keepSavedLayout.current = compact && saved === "full" && !guideFor(window.location.pathname);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Read browser-only layout preferences after hydration.
      setLayout(keepSavedLayout.current ? "icons" : saved === "full" || saved === "icons" || saved === "hidden" ? saved : compact ? "icons" : "full");
    }
    catch { setLayout(compact ? "icons" : "full"); }
    setLayoutLoaded(true);
  }, []);
  useEffect(() => {
    const systemMotion = window.matchMedia(REDUCED_MOTION);
    const stopIfReduced = () => {
      if (systemMotion.matches || document.documentElement.dataset.motion === "reduced") {
        tuneAnimation.current?.endElement?.();
      }
    };
    const updateMotion = (value: ReturnType<typeof readDisplayPreferences>) => {
      applyMotionPreference(value.motion);
      stopIfReduced();
    };
    updateMotion(readDisplayPreferences());
    systemMotion.addEventListener("change", stopIfReduced);
    const unsubscribe = subscribeDisplayPreferences(updateMotion);
    return () => {
      systemMotion.removeEventListener("change", stopIfReduced);
      unsubscribe();
    };
  }, []);
  useEffect(() => { if (layoutLoaded && keepSavedLayout.current) { keepSavedLayout.current = false; return; } if (layoutLoaded) { try { localStorage.setItem("yinyang-navigation-layout", desktopLayout); } catch {} } }, [desktopLayout, layoutLoaded]);
  useEffect(() => {
    const update = () => setModalOpen([...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')]
      .some(el => el.getClientRects().length > 0));
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "open", "class", "style"] });
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!phone || !phoneMenuOpen) return;
    function closeOutside(event: Event) {
      if (!(event.target as Element).closest("#alpha-navigation, .site-phone-menu")) setPhoneMenuOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [phone, phoneMenuOpen]);

  function closeExpandedNavigation(event: KeyboardEvent) {
    if (event.key !== "Escape" || layout !== "full" || (!phone && !event.currentTarget.querySelector("#alpha-navigation")?.contains(event.target as Node))) return;
    event.preventDefault();
    if (phone) {
      setPhoneMenuOpen(false);
      phoneToggle.current?.focus({ preventScroll: true });
    } else {
      setLayout("icons");
      menu.current?.focus({ preventScroll: true });
    }
  }

  const layoutNames = { full: "Full navigation", icons: "Icons only", hidden: "Navigation hidden" };
  const nextLayout = layout === "full" ? "icons" : layout === "icons" ? "hidden" : "full";
  const nextAction = layout === "full" ? "Show navigation icons only" : layout === "icons" ? "Hide navigation" : "Show full navigation";
  function followNavigation() {
    if (phone) setPhoneMenuOpen(false);
    window.scrollTo(0, 0);
  }
  function startTuningIcon(event: ReactPointerEvent<HTMLAnchorElement>) {
    if (event.pointerType !== "touch" && window.matchMedia("(hover: hover)").matches &&
      !window.matchMedia(REDUCED_MOTION).matches && document.documentElement.dataset.motion !== "reduced") {
      tuneAnimation.current?.beginElement?.();
    }
  }
  function stopTuningIcon() {
    tuneAnimation.current?.endElement?.();
  }
  // The private player owns its audio context for the lifetime of this document.

  return <div className="alpha-app" data-alpha-layout={layout} data-phone-menu-open={phone && phoneMenuOpen || undefined} data-alpha-layout-ready={layoutLoaded || undefined} data-alpha-destination={active || "utility"}>
    <Suspense fallback={null}><QueryDestination path={pathname} onChange={setQuery}/></Suspense>
    <a className="alpha-skip" href="#alpha-content">Skip navigation</a>
    <div className="alpha-workspace" ref={workspace}>
      <div className="alpha-nav-header" onKeyDown={closeExpandedNavigation}>
        <SiteTopbar inert={modalOpen} helpControl={helpControl} documentNavigation={privateComparison} menuControl={phone ? (
          <button ref={phoneToggle} className="site-header-icon site-phone-menu" type="button"
            onClick={() => setPhoneMenuOpen(open => !open)} aria-controls="alpha-navigation" aria-expanded={phoneMenuOpen}
            aria-label={phoneMenuOpen ? "Close navigation menu" : "Open navigation menu"}>
            {phoneMenuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
        ) : undefined} layoutControl={!phone ? (
          <button type="button" className="site-header-icon" ref={menu} title={nextAction} aria-label={nextAction}
            aria-controls="alpha-navigation" aria-expanded={layout !== "hidden"} aria-describedby="alpha-navigation-state"
            onClick={() => setLayout(nextLayout)}>
            <PanelTopIcon aria-hidden="true" />
          </button>
        ) : undefined} navigation={
          <nav id="alpha-navigation" className="alpha-navigation" aria-label="Main navigation" hidden={layout === "hidden"}>
            {destinations.map(({ id, href, label, compactLabel }) => {
              // Finder and Compare need a document navigation for their unfinished-session prompts.
              const documentNavigation = privateComparison || id === "ear" || id === "compare";
              const DestinationLink = documentNavigation ? "a" : Link;
              return <DestinationLink key={id} href={href} {...(!documentNavigation && { prefetch: false })}
                className={`alpha-destination${compactLabel ? " has-short-label" : ""}`} data-destination={id}
                aria-current={active === id ? "page" : undefined} aria-label={label} title={label} onClick={followNavigation}
                onPointerEnter={id === "tune" ? startTuningIcon : undefined} onPointerLeave={id === "tune" ? stopTuningIcon : undefined}>
                <DestinationIcon kind={id} tuneAnimation={id === "tune" ? tuneAnimation : undefined}/>
                <span className="site-nav-label">{label}</span>
                {compactLabel && <span className="site-nav-short" aria-hidden="true">{compactLabel}</span>}
              </DestinationLink>;
            })}
            <GuideNavigation path={pathname} active={active} follow={followNavigation} documentNavigation={privateComparison}/>
          </nav>
        } />
        <span id="alpha-navigation-state" hidden>{layoutNames[layout]}. Activate to cycle through full navigation, icons only and hidden navigation.</span>
      </div>
      {!privateComparison && pathname !== "/account-sync" && <div className="alpha-sync-region" inert={modalOpen}><AccountAutoSync /></div>}
      <div id="alpha-content" className="alpha-route-content" tabIndex={-1}>{helpPanel}{children}</div>
    </div>
  </div>;
}
