import { env } from "cloudflare:workers";
import { VOTE_DATA_NOTICE_VERSION } from "@/lib/vote-data-notice";
import { ACTIVITY_LOG_RETENTION_MS, ACTIVITY_MONITORING_NOTICE_VERSION } from "@/lib/activity-monitoring";
import { dataIdentity } from "@/lib/submission-ownership";
import { ACTIVITY_EVENT_TYPES, ACTIVITY_ROUTES, storedTab, storedTestState } from "@/lib/activity-contract";
import { readJsonObject, RequestInputError, requestInputResponse } from "@/lib/request-json";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const routes = new Set<string>(ACTIVITY_ROUTES), eventTypes = new Set<string>(ACTIVITY_EVENT_TYPES);
const uuid = /^[a-f0-9-]{36}$/i;

export async function POST(request: Request) {
  try {
    if (request.headers.get("Origin") !== new URL(request.url).origin) throw new RequestInputError("Invalid origin.", 403);
    const identity = await dataIdentity();
    if (!identity.submissionsEnabled || !identity.activityMonitoringEnabled
      || identity.activityMonitoringVersion !== ACTIVITY_MONITORING_NOTICE_VERSION)
      throw new RequestInputError("Activity monitoring is not enabled for this account.", 403);
    const body = await readJsonObject(request, 2048);
    if (typeof body.sessionId !== "string" || !uuid.test(body.sessionId) || typeof body.eventType !== "string"
      || !eventTypes.has(body.eventType)
      || typeof body.route !== "string"
      || !routes.has(body.route))
      throw new RequestInputError("Invalid activity event.", 400);
    // Impossible route, event, tab, mode and active combinations are refused; see storedTestState and storedTab.
    const state = storedTestState({ eventType: body.eventType, route: body.route, testActive: body.testActive, testMode: body.testMode });
    const tabState = storedTab({ eventType: body.eventType, route: body.route, shootoutTab: body.shootoutTab });
    if (!state || !tabState) throw new RequestInputError("Invalid activity event.", 400);
    const { tab } = tabState;
    const { testActive, testMode: mode } = state;
    const now = Date.now();
    const db = env.DB!;
    await db.batch([
      // Heartbeats come every 30 seconds, so they leave this search through all events to page opens, My data and the admin view.
      ...(body.eventType === "heartbeat" ? [] : [db.prepare("DELETE FROM activity_events WHERE subject_id NOT IN(SELECT subject_id FROM owner_public_profiles) AND (created_at<? OR subject_id IN (SELECT subject_id FROM privacy_accounts WHERE activity_monitoring_enabled!=1 OR activity_monitoring_version!=?))")
        .bind(
        now - ACTIVITY_LOG_RETENTION_MS,
        ACTIVITY_MONITORING_NOTICE_VERSION
      )]),
      db.prepare(
        "INSERT INTO activity_events(id,subject_id,session_id,event_type,route,shootout_tab,test_mode,test_active,created_at) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM privacy_accounts WHERE subject_id=? AND submissions_enabled=1 AND agreement_version=? AND activity_monitoring_enabled=1 AND activity_monitoring_version=?) AND (SELECT COUNT(*) FROM activity_events WHERE subject_id=? AND created_at>?) < 120"
      )
        .bind(
        crypto.randomUUID(),
        identity.subjectId,
        body.sessionId,
        body.eventType,
        body.route,
        tab,
        mode,
        testActive,
        now,
        identity.subjectId,
        VOTE_DATA_NOTICE_VERSION,
        ACTIVITY_MONITORING_NOTICE_VERSION,
        identity.subjectId,
        now - 60_000
      ),
    ]);
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    return requestInputResponse(error) || Response.json({ error: "Activity could not be saved." }, { status: 503, headers });
  }
}
