import { redirect } from "next/navigation";
import ShootoutView from "./shootout-view";

type Query = Promise<Record<string, string | string[] | undefined>>;
const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;

// Listening moved to /listen. This address still serves the tabs that have not moved yet (?tab=rankings, profile, …).
export default async function ShootoutPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  const tab = first(query.tab), mode = first(query.mode);
  if (!tab || tab === "shootout") redirect(`/listen?mode=${mode === "open" || mode === "bring" ? mode : "blind"}`);
  return <ShootoutView/>;
}
