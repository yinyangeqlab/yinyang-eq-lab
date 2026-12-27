import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PERSONAL_AREA_TABS } from "@/lib/personal-area";
import { shareMetadata } from "@/lib/share-metadata";
import ShootoutView from "./shootout-view";

type Query = Promise<Record<string, string | string[] | undefined>>;
const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;

/** The page a browser without a session asked for, for example Sync & Devices. Only an address of this site counts. */
function returnPath(value: string | undefined) {
  if (!value?.startsWith("/")) return null;
  try {
    const url = new URL(value, "https://return.invalid");
    // "/.//name" becomes "//name", which a browser reads as another site.
    return url.origin === "https://return.invalid" && !url.pathname.startsWith("//") ? url.pathname + url.search : null;
  } catch { return null; }
}

const TABS = ["rankings", "music", "upload", "measurements", "profile", "eqs"] as const;

/** The browser title is the name on the page. A private tab keeps the neutral card when its address is shared. */
export async function generateMetadata({ searchParams }: { searchParams: Query }): Promise<Metadata> {
  const query = await searchParams, tab = first(query.tab);
  const name = tab === "rankings" ? first(query.view) === "music" ? "Music Leaderboard" : "Leaderboards"
    : PERSONAL_AREA_TABS.find(item => item.section === tab)?.label;
  const metadata = shareMetadata("/shootout", tab ? new URLSearchParams({ tab }).toString() : "");
  return name ? { ...metadata, title: `${name} | YinYang EQ` } : metadata;
}

// Listening moved to /listen. This address still serves the tabs that have not moved yet (?tab=rankings, profile, …).
export default async function ShootoutPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  const tab = TABS.find(value => value === first(query.tab)), mode = first(query.mode);
  if (!tab) redirect(returnPath(first(query.return_to)) ?? `/listen?mode=${mode === "open" || mode === "bring" ? mode : "blind"}`);
  const view = first(query.view);
  return <ShootoutView initial={{ tab, rankingsView: view === "presets" || view === "music" ? view : "targets" }}/>;
}
