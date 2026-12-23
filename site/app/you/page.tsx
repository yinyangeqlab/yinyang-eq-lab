import "@/components/kit/theme.css";
import "./you.css";
import { Surface } from "@/components/kit";
import { PERSONAL_AREA_TABS } from "@/lib/personal-area";
import { ArrowUpRight, ChartNoAxesColumn, Cloud, Headphones, ShieldCheck, SlidersHorizontal, Target } from "lucide-react";
import SharingRow from "./sharing-row";

export const metadata = { title: "You | YinYang EQ" };

const tools = {
  profile: [ChartNoAxesColumn, "Review listening history"],
  measurements: [Headphones, "Manage measurements"],
  upload: [Target, "Import or share curves"],
  eqs: [SlidersHorizontal, "Compare and download"],
} as const;

export default function YouPage() {
  return <main className="yy-you">
    <h1>My Collection</h1>
    <nav className="you-collection" aria-label="My Collection">
      {PERSONAL_AREA_TABS.map(({section,label}) => {
        const [Icon, hint] = tools[section];
        return <a key={section} href={`/shootout?tab=${section}`}>
          <Icon size={26} aria-hidden="true"/><strong>{label}</strong><small>{hint}</small>
          <ArrowUpRight size={16} aria-hidden="true"/>
        </a>;
      })}
    </nav>
    <div className="you-controls">
      <section><h2><Cloud/>Sync &amp; Devices</h2>
        <a href="/account-sync">Manage devices and backups</a>
        <a href="/sync">Link a browser</a>
        <a href="/sync-recovery">Recovery code</a>
      </section>
      <section><h2><ShieldCheck/>Privacy</h2>
        <Surface flat><SharingRow/></Surface>
        <nav><a href="/my-data">My Data</a><a href="/participation?review=1">Data Choices</a><a href="/privacy">Privacy Notice</a></nav>
      </section>
    </div>
    <nav aria-label="Help"><a href="/shortcuts">Help &amp; Hotkeys</a><a href="/version">About This Version</a></nav>
  </main>;
}
