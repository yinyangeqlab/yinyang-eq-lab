import CreditsView from "./credits-view";
import "./style.css";

type Query = Promise<{ view?: string | string[] }>;

export default async function CreditsPage({ searchParams }: { searchParams: Query }) {
  const value = (await searchParams).view;
  const view = Array.isArray(value) ? value[0] : value;
  return <CreditsView view={view === "music" ? "music" : "targets"}/>;
}
