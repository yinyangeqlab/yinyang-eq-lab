"use client";
import {navigateFresh} from "@/lib/browser-navigation";
import { forgetTab } from "@/lib/tab-memory";
import { SHARING_ANSWERED, sharingDeclined } from "@/lib/sharing-choice";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { activityEvent, comparisonReporters, isActivityRoute, onComparisonReport, runningTest, type ActivityEventType } from "@/lib/activity-contract";

/** How long a visible tab waits for the Listen screen to report before sending its heartbeat anyway. */
const RESUME_FALLBACK_MS = 1000;
export default function PrivacyEvents() {
  const pathname = usePathname();
  useEffect(() => {
    let handled = false;
    const refresh = () => { if (!handled) { handled = true; forgetTab(); navigateFresh("/my-data?browser-cleared=1"); } };
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("yinyang-privacy-erasure") : null;
    if (channel) channel.onmessage = refresh;
    const storage = (event: StorageEvent) => { if (event.key === "yinyang-erasure-event" && event.newValue) refresh();
      if (event.key === "yinyang-sharing-event" && event.newValue && !handled) changed(event.newValue); };
    // A change that takes no permission away only refreshes what this tab shows. After any other change the tab starts again at once,
    // so that nothing is sent under the old choices; Listen brings the open pair back. A round that stays in this browser sends
    // nothing and ends first. A sheet over it or a hidden tab only pauses it, so this follows its start and end.
    let round = runningTest().active, waiting = false, local = sharingDeclined();
    const restart = () => { if (waiting && !round && !handled) { handled = true; window.location.reload(); } };
    const activity = (event: Event) => {
      const type = (event as CustomEvent<{ eventType?: string }>).detail?.eventType;
      if (type === "test_started") round = true;
      if (type === "test_ended") { round = false; restart(); }
    };
    const answered = () => { local = sharingDeclined(); };
    const changed = (kind: string) => {
      if (kind.startsWith("kept:")) { window.dispatchEvent(new Event("yinyang-data-changed")); return; }
      waiting = true;
      if (!local) round = false;
      restart();
    };
    window.addEventListener("storage", storage);
    window.addEventListener("yinyang-activity", activity);
    window.addEventListener(SHARING_ANSWERED, answered);
    return () => { channel?.close(); window.removeEventListener("storage",storage); window.removeEventListener("yinyang-activity", activity); window.removeEventListener(SHARING_ANSWERED, answered); };
  }, []);
  useEffect(() => {
    if (!isActivityRoute(pathname)) return;
    let sessionId = "";
    try {
      sessionId = sessionStorage.getItem("yinyang-activity-session") || crypto.randomUUID();
      sessionStorage.setItem("yinyang-activity-session", sessionId);
    } catch { return; }
    // Test state comes from the Listen screen (runningTest), never from a pair saved in storage.
    const send = (eventType: ActivityEventType) => {
      try { if (localStorage.getItem("yinyang-activity-monitoring") !== "true") return; } catch { return; }
      const body = activityEvent(sessionId, eventType, pathname);
      if (!body) return;
      void fetch("/api/activity", { method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true, body: JSON.stringify(body) }).then(response => {
        // Monitoring is off for this account. Listen and My Data write the key again from the account's choice.
        if (response.status === 403) localStorage.removeItem("yinyang-activity-monitoring");
      }).catch(() => {});
    };
    const custom = (event: Event) => {
      const type = (event as CustomEvent<{ eventType?: string }>).detail?.eventType;
      if (type === "shootout_tab" || type === "test_started" || type === "test_ended") send(type);
    };
    const monitorChoice = () => send("page_view");
    const heartbeat = () => { if (document.visibilityState === "visible") send("heartbeat"); };
    // On becoming visible, a page with a Listen comparison waits for the screen to report its resumed state before
    // the heartbeat (sent at once it would carry the paused state). If the screen's phase did not change it reports
    // nothing, so the heartbeat goes after RESUME_FALLBACK_MS. Pages without a comparison send it at once. Hiding
    // the tab again or leaving the page cancels a heartbeat still waiting. While it waits, the periodic heartbeat is
    // skipped too, so it cannot send the paused state ahead of the resumed one.
    let resumeTimer = 0, resumePending = false;
    const cancelResume = () => { resumePending = false; window.clearTimeout(resumeTimer); };
    const resumed = () => { if (!resumePending) return; cancelResume(); heartbeat(); };
    const visibilityHeartbeat = () => {
      cancelResume();
      if (document.visibilityState !== "visible") return;
      if (!comparisonReporters()) { heartbeat(); return; }
      resumePending = true;
      resumeTimer = window.setTimeout(resumed, RESUME_FALLBACK_MS);
    };
    const stopReports = onComparisonReport(resumed);
    send("page_view");
    const timer = window.setInterval(() => { if (!resumePending) heartbeat(); }, 30_000);
    window.addEventListener("yinyang-activity", custom);
    window.addEventListener("yinyang-monitoring-choice", monitorChoice);
    document.addEventListener("visibilitychange", visibilityHeartbeat);
    return () => {
      cancelResume();
      stopReports();
      window.clearInterval(timer);
      window.removeEventListener("yinyang-activity", custom);
      window.removeEventListener("yinyang-monitoring-choice", monitorChoice);
      document.removeEventListener("visibilitychange", visibilityHeartbeat);
    };
  }, [pathname]);
  return null;
}
