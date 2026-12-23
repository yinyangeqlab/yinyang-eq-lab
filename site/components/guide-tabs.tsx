"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { Segmented } from "@/components/kit";

type Tab = { id: string; label: string; title: string; content: ReactNode };

const linked = () => document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
const linkedTab = () => linked()?.closest("[data-guide-tab]")?.id ?? "";
function watchHash(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

/** Shows one part of a guide at a time. The address keeps the open tab, and a link to any section inside a tab opens it. */
export default function GuideTabs({ label, tabs }: { label: string; tabs: readonly Tab[] }) {
  const open = useSyncExternalStore(watchHash, linkedTab, () => "") || tabs[0].id;

  // A section inside a closed tab has no position until its tab opens, so scroll to it afterwards.
  useEffect(() => {
    const scroll = () => requestAnimationFrame(() => {
      const target = linked();
      if (target && !target.hasAttribute("data-guide-tab") && target.closest("[data-guide-tab]")) target.scrollIntoView();
    });
    scroll();
    return watchHash(scroll);
  }, []);

  function choose(id: string) {
    window.history.replaceState(window.history.state, "", "#" + id);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }

  return <>
    <Segmented className="guide-tabs" label={label} value={open} options={tabs.map(tab => ({ value: tab.id, label: tab.label }))} onChange={choose} />
    {tabs.map(tab => <section key={tab.id} id={tab.id} data-guide-tab hidden={tab.id !== open} aria-label={tab.title}>
      <h2 className="sr-only">{tab.title}</h2>
      {tab.content}
    </section>)}
  </>;
}
