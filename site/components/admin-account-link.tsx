"use client";

import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import "./admin-account-link.css";

type Session = { admin: boolean; expiresAt: number | null };

/** Shown only while an admin session is active, on every page. */
export default function AdminAccountLink() {
  const [session, setSession] = useState<Session>({ admin: false, expiresAt: null });
  useEffect(() => {
    let alive = true, generation = 0, signedIn = false;
    async function refresh() {
      const current = ++generation;
      try {
        const response = await fetch("/api/admin-session", { cache: "no-store", credentials: "same-origin" });
        if (!response.ok) return;
        const result = await response.json() as Session;
        if (!alive || current !== generation) return;
        signedIn = result.admin === true && typeof result.expiresAt === "number" && result.expiresAt > Date.now();
        setSession({ admin: signedIn, expiresAt: result.expiresAt });
      } catch { /* Retain a verified indicator until its known expiry when temporarily offline. */ }
    }
    const visible = () => { if (document.visibilityState === "visible") void refresh(); };
    void refresh();
    // Without a session nothing is shown, so only an active one is checked again and again.
    const timer = window.setInterval(() => { if (signedIn) visible(); }, 30_000);
    window.addEventListener("focus", visible);
    window.addEventListener("yinyang-data-changed", visible);
    document.addEventListener("visibilitychange", visible);
    return () => { alive = false; generation++; window.clearInterval(timer); window.removeEventListener("focus", visible); window.removeEventListener("yinyang-data-changed", visible); document.removeEventListener("visibilitychange", visible); };
  }, []);
  useEffect(() => {
    if (!session.admin || !session.expiresAt) return;
    const timer = window.setTimeout(() => setSession({ admin: false, expiresAt: null }), Math.max(0, session.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [session]);
  if (!session.admin) return null;
  const explanation = "Admin session active. Admin privileges and test-only contribution restrictions apply. Open admin controls.";
  return <a className="owner-utility-link admin-session-link admin-session-active" href="/owner-research" title={explanation} aria-label={explanation} data-admin-active="true">
    <ShieldCheck aria-hidden="true" />
    <span>Admin active</span>
  </a>;
}
