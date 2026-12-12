import { redirect } from "next/navigation";
import ShootoutView from "./shootout-view";

type Query = Promise<Record<string, string | string[] | undefined>>;
const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;

// Listening moved to /listen. This address still serves the tabs that have not moved yet (?tab=rankings, profile, …).
export default async function ShootoutPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  const tab = first(query.tab), mode = first(query.mode);
  if (!tab || tab === "shootout") redirect(`/listen?mode=${mode === "open" || mode === "bring" ? mode : "blind"}`);
  const view = first(query.view);
  // Unknown tabs keep the old behaviour (the listening tab, which leaves for /listen); known ones render at once.
  const known = (["rankings", "music", "upload", "measurements", "profile", "eqs"] as const).find(value => value === tab);
  return <ShootoutView initial={known ? { tab: known, rankingsView: view === "practice" ? "practice" : view === "presets" ? "presets" : "targets" } : undefined}/>;
}
