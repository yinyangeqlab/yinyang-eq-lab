// Full-document links retain access checks and listening-page beforeunload guards.
// The Library section navigation in the site shell links Leaderboards, Targets & credits and Community preferences,
// so this header only names the page and offers its secondary shortcuts.
import { FITTER_GUIDE_PATH } from "@/lib/share-pages.mjs";
import "@/components/kit/kit.css";
import "./research-header.css";

export type ResearchSection = "rankings" | "targets" | "community";
const sections = [
  { id: "rankings", title: "Public EQ Leaderboards", description: "Explore preferences from blind listening comparisons." },
  { id: "targets", title: "Targets & Credits", description: "Find the sources and creators behind the headphone targets." },
  { id: "community", title: "Community Preferences", description: "Take part in the optional listening research pilot." },
] as const;

export default function ResearchHeader({ section }: { section: ResearchSection }) {
  const current = sections.find(item => item.id === section)!;
  return <header className="research-area-heading">
    <div className="research-area-title"><div><h1>{current.title}</h1></div>
      <nav className="yy-shortcuts research-shortcuts" aria-label="Related pages"><a href={FITTER_GUIDE_PATH}>EQ fitter benchmark</a>{section === "rankings" && <a href="/listeners/yinyangeq">Listening history</a>}</nav>
    </div>
  </header>;
}
