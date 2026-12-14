import "@/components/kit/theme.css";
import "./you.css";
import { Row, Surface } from "@/components/kit";
import { PERSONAL_AREA_TABS, PERSONAL_AREA_TITLE } from "@/lib/personal-area";
import SharingRow from "./sharing-row";

export const metadata = { title: "You | YinYang EQ" };

type Item = { label: string; href: string; hint?: string };
const saved: Item[] = PERSONAL_AREA_TABS.map(({ section, label }) => ({ label, href: `/shootout?tab=${section}` }));
// Yours first (what you saved, where it syncs, who can see it), then the rest of the site.
// Guides are not help, and apps and wallpapers are things to download, so each has its own group;
// Help is only how to use the site.
const groups: { id: string; title: string; items: Item[] }[] = [
  { id: "collection", title: PERSONAL_AREA_TITLE, items: saved },
  { id: "sync", title: "Sync", items: [
    { label: "Sync & devices", href: "/account-sync", hint: "Approved browsers and what is saved to your account" },
    { label: "Recovery code", href: "/sync-recovery", hint: "Get back in if you lose your browsers" },
  ] },
  { id: "privacy", title: "Privacy and data", items: [
    { label: "My data", href: "/my-data", hint: "See or delete what you have saved and sent" },
    { label: "All data choices", href: "/participation?review=1" },
    { label: "Privacy notice", href: "/privacy" },
  ] },
  { id: "guides", title: "Guides", items: [
    { label: "Glossary & guides", href: "/glossary", hint: "Methodology, IEM measurement and audio fact checks" },
  ] },
  { id: "downloads", title: "Downloads", items: [
    { label: "Android apps", href: "/android" },
    { label: "Wallpapers", href: "/miscellaneous#wallpapers" },
  ] },
  { id: "help", title: "Help", items: [
    { label: "Help & hotkeys", href: "/shortcuts" },
    { label: "About this version", href: "/version" },
  ] },
];

// One place for everything that is yours. Each row opens the current page for it; the sharing row shows the data agreement.
export default function YouPage() {
  return <main className="yy-you">
    <h1>You</h1>
    {groups.map(group => <section key={group.id} aria-labelledby={`you-${group.id}`}>
      <h2 id={`you-${group.id}`}>{group.title}</h2>
      <Surface flat>{group.id === "privacy" && <SharingRow/>}{group.items.map(item => <Row key={item.href} label={item.label} hint={item.hint} href={item.href}><span aria-hidden="true">›</span></Row>)}</Surface>
    </section>)}
  </main>;
}
