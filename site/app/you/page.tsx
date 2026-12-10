import "@/components/kit/theme.css";
import "./you.css";
import { Row, Surface } from "@/components/kit";
import { PERSONAL_AREA_TABS } from "@/lib/personal-area";
import SharingRow from "./sharing-row";

export const metadata = { title: "You | YinYang EQ" };

const saved = PERSONAL_AREA_TABS.map(({ section, label }) => ({ label, href: `/shootout?tab=${section}` }));
const groups = [
  { title: "Saved", items: saved },
  { title: "Sync", items: [{ label: "Sync & devices", href: "/account-sync" }, { label: "Recovery code", href: "/sync-recovery" }] },
  { title: "Privacy", items: [{ label: "My data", href: "/my-data" }, { label: "All data choices", href: "/participation?review=1" }, { label: "Privacy notice", href: "/privacy" }] },
  { title: "Help", items: [{ label: "Help & hotkeys", href: "/shortcuts" }, { label: "About this version", href: "/version" }, { label: "Glossary & guides", href: "/glossary" }, { label: "Android apps", href: "/android" }, { label: "Wallpapers", href: "/miscellaneous#wallpapers" }] },
];

// One place for everything that is yours. Each row opens the current page for it; the sharing row shows the data agreement.
export default function YouPage() {
  return <main className="yy-you">
    <h1>You</h1>
    {groups.map(group => <section key={group.title} aria-labelledby={`you-${group.title}`}>
      <h2 id={`you-${group.title}`}>{group.title}</h2>
      <Surface flat>{group.title === "Privacy" && <SharingRow/>}{group.items.map(item => <Row key={item.href} label={item.label} href={item.href}><span aria-hidden="true">›</span></Row>)}</Surface>
    </section>)}
  </main>;
}
