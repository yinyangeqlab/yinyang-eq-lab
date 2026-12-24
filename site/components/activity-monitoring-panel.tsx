"use client";
import { AdminTable, adminDate } from "@/components/admin-table";
import { useActivityHistory } from "@/components/use-activity-history";
import { ACTIVITY_COVERAGE, ACTIVITY_ROUTES } from "@/lib/activity-contract";
import { activeCountText, CONFIRM_MS, MAX_CATCH_UP_PAGES, rowStatus, type ActivityEvent } from "@/lib/activity-history";

const eventNames:Record<string,string> = {
  page_view:"Page visit",
  heartbeat:"Active page heartbeat",
  shootout_tab:"Tournament tab",
  test_started:"Test started",
  test_ended:"Test ended"
};

export default function ActivityMonitoringPanel() {
  const {
    events,
    hasMore,
    latest,
    windowSeconds,
    serverNow,
    error,
    loading,
    loadOlder,
    liveCount,
    countLimited,
    countAsOf,
    refreshFailed,
    answered,
    historyReset,
    historyCleared
  } = useActivityHistory();
  // Aged on the server's clock, as the count is, so a device clock that is off does not change the status.
  const eventStatus = (row: ActivityEvent) => rowStatus(row, latest, serverNow, windowSeconds);
  // The reset notice says to load older activity, which is possible only while the rows the reset kept are loaded.
  // Once they have all expired, the notice for cleared rows says how activity returns.
  const showReset = historyReset && events.length > 0;
  // Only an answer from the server can say nothing was recorded, not a first load that is running or has failed.
  const emptyText = !answered && !refreshFailed ? "Loading activity…"
    : !answered || historyCleared ? "No activity is loaded right now."
    : "No opted-in activity recorded yet.";
  return <section id="activity-monitoring" aria-label="Opted-in activity monitoring">
    <h2>Opted-In Test Activity</h2>
    <p>
      {activeCountText({ liveCount, countLimited, countAsOf, refreshFailed, windowSeconds })} Open pages send a
      heartbeat every 30 seconds while visible, and a hidden tab sends none, so a comparison hidden or paused in the
      last {windowSeconds} seconds can still be counted. This does not prove someone is listening. Logged routes and
      Tournament tabs are visible below.
    </p>
    <p>
      <strong>Limited coverage.</strong> {ACTIVITY_COVERAGE} Pages recorded: {ACTIVITY_ROUTES.join(", ")}
      . Other pages are never recorded. These events can’t measure how hard the first listen is; that needs a
      facilitated session. Ordinary participant entries are kept for 30 days and deleted on opt-out. Protected YinYangEQ
      history is kept indefinitely, including after monitoring is turned off, until explicitly included in an
      account-specific deletion.
    </p>
    <p>
      Only users who enabled identifiable activity monitoring are listed. Labels identify the browser or shared account,
      not a verified person. No IP address, device fingerprint, typed content, form values, audio or external browser
      history is collected by this feature.
    </p>
    {error&&<p role="alert">{error}</p>}
    {showReset
      && <p>
        This refresh read the newest {MAX_CATCH_UP_PAGES * 200 + 200} events without reaching the activity already loaded,
        so the older activity loaded below was cleared to avoid a gap. Load older activity to see it again.
      </p>}
    {historyCleared && !showReset
      && <p>
        Loaded activity the server hasn’t returned again for {CONFIRM_MS / 60_000} minutes is cleared, even while refreshes fail,
        so entries removed by an opt-out or a deletion don’t stay on screen. {events.length ? "Load older activity to see the entries still on the server again." : "Activity loads again after the next successful refresh."}
      </p>}
    <p>
      Status uses the newest event loaded below for each session, so it can differ from the count above when a later event is not loaded.
    </p>
    {hasMore && <p>Filters search loaded activity. Load older activity to expand the search.</p>}
    <AdminTable label="Opted-in activity" rows={events} rowKey={row => row.id} initialSort={{ key: "date", descending: true }}
      empty={emptyText} columns={[
        adminDate<ActivityEvent>("Time", row => row.created_at),
        { key: "tester", label: "Tester", value: row => row.listener_label, search: row => row.subject_id },
        { key: "status", label: "Status", value: eventStatus },
        { key: "route", label: "Location", value: row => row.route },
        { key: "tab", label: "Tournament tab", value: row => row.shootout_tab },
        { key: "mode", label: "Test mode", value: row => row.test_mode },
        { key: "event", label: "Event", value: row => eventNames[row.event_type] || row.event_type },
      ]} />
    {hasMore&&<button type="button" disabled={loading} onClick={()=>void loadOlder()}>{loading?"Loading…":"Load older activity"}</button>}
  </section>;
}
