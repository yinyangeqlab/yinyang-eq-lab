// One list of where everything is. Today the same destinations are written out separately in the sidebar,
// the top bar, the homepage and the footer. The shell and the Listen screen read this list.
import { BLIND_EQ_COMPARE_PATH } from "@/lib/blind-eq";
import { PERSONAL_AREA_TABS } from "@/lib/personal-area";

export type SiteTabId = "listen" | "tune" | "library" | "android" | "you";
export type SiteNavItem = { label: string; href: string; hint?: string };
export type SiteTab = { id: SiteTabId; label: string; href: string; items: readonly SiteNavItem[] };

/** The three listening tests: one switch on the Listen screen. */
export const LISTEN_MODES = [
  { id: "personal", label: "Personal", hint: "Rank sounds for your own ears" },
  { id: "blind", label: "Blind", hint: "Names hidden; votes count" },
  { id: "open", label: "Open", hint: "Names shown; pick any two" },
] as const;
export type ListenMode = typeof LISTEN_MODES[number]["id"];
export const listenHref = (mode: ListenMode) => `/listen?mode=${mode}`;
/** The test a /listen address asks for. Personal is the default, as it was on the old chooser page. */
export function listenModeFor(value: string | null | undefined): ListenMode {
  return value === "blind" || value === "bring" ? "blind" : value === "open" ? "open" : "personal";
}

export const SITE_TABS: readonly SiteTab[] = [
  { id: "listen", label: "Listen", href: "/listen", items: [] },
  { id: "tune", label: "Tune", href: "/preference-tuning/quick", items: [
    { label: "Quick AutoEQ", href: "/preference-tuning/quick" },
    { label: "Guided personal EQ", href: "/preference-tuning/guided" },
    { label: "Advanced tuning", href: "/preference-tuning" },
    { label: "Compare EQs", href: BLIND_EQ_COMPARE_PATH },
  ] },
  { id: "library", label: "Library", href: "/music-library", items: [
    { label: "Music library", href: "/music-library" },
    { label: "Leaderboards", href: "/shootout?tab=rankings" },
    { label: "Targets & credits", href: "/curve-credits" },
    { label: "Community preferences", href: "/community-preferences" },
    { label: "Glossary & guides", href: "/glossary" },
    { label: "Wallpapers", href: "/wallpapers" },
  ] },
  { id: "android", label: "Android", href: "/android", items: [] },
  { id: "you", label: "You", href: "/you", items: [
    { label: "Overview", href: "/you" },
    ...PERSONAL_AREA_TABS.map(({ section, label }) => ({ label, href: `/shootout?tab=${section}` })),
    { label: "Sync & devices", href: "/account-sync" },
    { label: "My data", href: "/my-data" },
  ] },
];

/** The tab a path belongs to, so the shell can mark it current. `search` is the query string, with or without "?". */
export function siteTabFor(path: string, search = ""): SiteTabId | null {
  const query = new URLSearchParams(search);
  if (path === "/shootout") {
    const tab = query.get("tab");
    if (tab === "rankings" || tab === "music") return "library";
    return tab && tab !== "shootout" ? "you" : "listen";
  }
  if (path === "/listen" || path.startsWith("/shootout/")) return "listen";
  if (path === "/android") return "android";
  if (path === "/you") return "you";
  const owner = SITE_TABS.find(tab => tab.items.some(item => { const base = item.href.split(/[?#]/)[0]; return base !== "/shootout" && (path === base || path.startsWith(base + "/")); }));
  return owner?.id ?? null;
}
