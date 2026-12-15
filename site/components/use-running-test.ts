"use client";
// Reports, for opted-in activity monitoring, whether a Blind or Open comparison is running on the Listen screen
// (site/lib/activity-contract.ts). The phase comes from what is on screen: the screen's own state, any sheet over
// it, and whether the tab is visible. Lifecycle events are sent only for real changes, and an end when it leaves.
import { useEffect, useSyncExternalStore } from "react";
import { clearRunningTest, comparisonPhase, registerComparisonReporter, reportComparison, type ComparisonScreen, type Lifecycle } from "@/lib/activity-contract";

function send(events: Lifecycle[]) {
  for (const eventType of events) window.dispatchEvent(new CustomEvent("yinyang-activity", { detail: { eventType } }));
}
const subscribe = (change: () => void) => { document.addEventListener("visibilitychange", change); return () => document.removeEventListener("visibilitychange", change); };
/** Whether the tab is visible. The server render and a tab loaded in the background count as not visible. */
export function useDocumentVisible() {
  return useSyncExternalStore(subscribe, () => document.visibilityState === "visible", () => false);
}

/** `screen` is the Listen screen's own state, without visibility, which this hook adds. */
export function useRunningTestReport(screen: Omit<ComparisonScreen, "visible">, mode: string) {
  const visible = useDocumentVisible();
  const phase = comparisonPhase({ ...screen, visible });
  useEffect(() => registerComparisonReporter(), []);
  useEffect(() => { send(reportComparison(phase, mode)); }, [phase, mode]);
  useEffect(() => () => send(clearRunningTest()), []);
  return phase;
}
