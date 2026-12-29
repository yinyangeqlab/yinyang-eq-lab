"use client";
import { createContext, useContext, useEffect, useState } from "react";
const InviteMode = createContext<boolean | null>(null);
/** Whether visitors need an invitation code. A page that uses this asks again each minute while it is visible. */
export function useInvitesEnabled() {
  const enabled = useContext(InviteMode);
  const [latest, setLatest] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const response = await fetch("/api/invite-system", {cache: "no-store"});
        if (!response.ok) return;
        const data = await response.json() as {enabled?: boolean};
        if (active && typeof data.enabled === "boolean") setLatest(data.enabled);
      } catch { /* Keep the last server-confirmed mode during a network failure. */ }
    };
    if (enabled === null) void refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => {active = false; window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); window.clearInterval(timer);};
  }, [enabled]);
  return latest ?? enabled;
}
export function InviteModeProvider({enabled, children}: {enabled: boolean | null; children: React.ReactNode}) {
  return <InviteMode.Provider value={enabled}>{children}</InviteMode.Provider>;
}
