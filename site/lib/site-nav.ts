// One list of where everything is: the sections, the pages of each section and the kinds of comparison.
// The menus and the Listen screen read it.
import { BLIND_EQ_COMPARE_PATH } from "@/lib/blind-eq";
import { PERSONAL_AREA_TABS } from "@/lib/personal-area";

export type SiteTabId = "listen" | "tune" | "graphs" | "library" | "android" | "you";
/** `tabs`: the /shootout tabs a page covers, if there is more than the one in its address. */
export type SiteNavItem = { label: string; href: string; hint?: string; tabs?: readonly string[] };
export type SiteTab = { id: SiteTabId; label: string; href: string; items: readonly SiteNavItem[] };

/** The Listen screen's one switch: three listening tests, then Compare EQs, which has its own private page.
    "about" is the line under the switch that says what the chosen one is for. */
export const LISTEN_MODES = [
  { id: "personal", label: "Personal", hint: "Rank sounds for your own ears", about: "Hear sounds two at a time, names hidden, to find the one you like best." },
  { id: "blind", label: "Blind", hint: "Names hidden; votes count", about: "Choose between two targets without knowing their names. Votes can count toward the community ranking." },
  { id: "open", label: "Open", hint: "Names shown; pick any two", about: "Pick any two targets by name and switch between them. Never affects the community ranking." },
  { id: "compare", label: "A/B EQs", hint: "Any two EQ presets, blind or named", about: "Load any two EQ presets and compare them, by name or blind. Votes stay in this tab." },
] as const;
export type ListenMode = typeof LISTEN_MODES[number]["id"];
/** The modes the /listen page runs itself. */
export type ListenTest = Exclude<ListenMode, "compare">;
export const listenHref = (mode: ListenMode) => mode === "compare" ? BLIND_EQ_COMPARE_PATH : `/listen?mode=${mode}`;
const LAST_COMPARISON = "yy-compare-last";
/** The comparison this browser used last, so the Compare tab opens it in one click. It stays in this browser. */
export function lastComparison(): ListenMode | null {
  try { const saved = localStorage.getItem(LAST_COMPARISON); return LISTEN_MODES.find(mode => mode.id === saved)?.id ?? null; } catch { return null; }
}
export function rememberComparison(mode: ListenMode) {
  try { localStorage.setItem(LAST_COMPARISON, mode); } catch { /* storage blocked: Compare keeps opening the four cards */ }
}
/** Where the Compare tab goes: the last comparison used, or the four cards for a new listener and from inside a comparison. */
export const compareTabHref = (last: ListenMode | null, inCompare: boolean) => last && !inCompare ? listenHref(last) : "/listen";
/** The test a /listen address asks for. Personal is the default for a name it does not know; no name at all shows the four cards. */
export function listenModeFor(value: string | null | undefined): ListenTest {
  return value === "blind" || value === "bring" ? "blind" : value === "open" ? "open" : "personal";
}

export const SITE_TABS: readonly SiteTab[] = [
  { id: "listen", label: "Compare", href: "/listen", items: [] },
  { id: "tune", label: "EQ", href: "/preference-tuning/quick", items: [
    { label: "Quick AutoEQ", href: "/preference-tuning/quick" },
    { label: "Guided Personal EQ", href: "/preference-tuning/guided" },
    { label: "Advanced Tuning", href: "/preference-tuning" },
    { label: "Peak & Dip Finder", href: "/ear-tuning" },
  ] },
  { id: "graphs", label: "Graphs", href: "/graph-viewer", items: [] },
  { id: "library", label: "Library", href: "/music-library", items: [
    { label: "Music Library", href: "/music-library" },
    { label: "Leaderboards", href: "/shootout?tab=rankings", tabs: ["rankings", "music"] },
    { label: "Credits", href: "/curve-credits" },
    { label: "Community Preferences", href: "/community-preferences" },
    { label: "Glossary & Guides", href: "/glossary" },
    { label: "Wallpapers", href: "/wallpapers" },
  ] },
  { id: "android", label: "Android", href: "/android", items: [] },
  { id: "you", label: "You", href: "/you", items: [
    { label: "Overview", href: "/you" },
    ...PERSONAL_AREA_TABS.map(({ section, label }) => ({ label, href: `/shootout?tab=${section}` })),
    { label: "Sync & Devices", href: "/account-sync" },
    { label: "My Data", href: "/my-data" },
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
  if (path === "/listen" || path === BLIND_EQ_COMPARE_PATH || path.startsWith("/shootout/")) return "listen";
  if (path === "/graph-viewer") return "graphs";
  if (path === "/android" || path.startsWith("/android/")) return "android";
  if (path === "/you") return "you";
  return SITE_TABS.find(tab => siteItemFor(tab, path))?.id ?? null;
}

/** The page of a section's row that an address belongs to: the page itself, or else the closest one above it. */
export function siteItemFor(section: SiteTab, path: string, search = ""): SiteNavItem | undefined {
  if (path === "/shootout") {
    const tab = new URLSearchParams(search).get("tab") ?? "";
    return section.items.find(item => item.tabs?.includes(tab) || item.href === `/shootout?tab=${tab}`);
  }
  return section.items.filter(item => path === item.href || path.startsWith(item.href + "/")).sort((a, b) => b.href.length - a.href.length)[0];
}
