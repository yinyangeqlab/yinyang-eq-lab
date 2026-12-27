import { env } from "cloudflare:workers";
import { requireParticipantSubject } from "@/lib/admin-contributions";
import { GUIDED_RESEARCH_PROTOCOL, guidedResearchLabel, parseGuidedResearchRecord } from "@/lib/guided-research";
import { GUIDED_RESEARCH_NOTICE_VERSION, coversGuidedRuns } from "@/lib/guided-research-notice";
import { publicWriteGate } from "@/lib/public-write-gate";
import { readJsonObject, RequestInputError, requestInputResponse } from "@/lib/request-json";
import { dataIdentity } from "@/lib/submission-ownership";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function sameOrigin(request: Request) { if (request.headers.get("Origin") !== new URL(request.url).origin) throw new RequestInputError("Invalid origin.", 403); }
function failed(error: unknown) {
  const input = requestInputResponse(error);
  if (input) { for (const [key, value] of Object.entries(headers)) input.headers.set(key, value); return input; }
  return Response.json({ error: "This run could not be saved for research right now. Your tuning is safe in this browser." }, { status: 503, headers });
}

/**
 * Saves one finished Guided tuning run for private research. The listener must take part under a data agreement that
 * names Guided runs, or have said yes when asked once about them (`acknowledged`). The page checks that first and sends
 * nothing otherwise.
 * Saving the same result again replaces its record, so a result has at most one. `replaces` says the page has sent this
 * result before: when there is no record of it, the listener may have deleted it, and it is not saved again.
 */
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const identity = await dataIdentity();
    requireParticipantSubject(identity.subjectId);
    // Like every owned research record, this needs the current listening-data agreement (the database enforces it too).
    if (!identity.submissionsEnabled) throw new RequestInputError("Your data agreement does not cover Guided tuning runs. Review it in your data choices.", 403);
    const limited = await publicWriteGate(request); if (limited) return limited;
    const body = await readJsonObject(request, 32768);
    if (!coversGuidedRuns(identity) && body.acknowledged !== true) throw new RequestInputError("Your data agreement does not cover Guided tuning runs. Review it in your data choices.", 403);
    if (body.noticeVersion !== GUIDED_RESEARCH_NOTICE_VERSION) throw new RequestInputError("This page is out of date. Reload it and open your result again.", 400);
    const id = String(body.id ?? "");
    const record = parseGuidedResearchRecord(body.record);
    if (!uuid.test(id) || !record || record.protocol !== GUIDED_RESEARCH_PROTOCOL) throw new RequestInputError("Invalid Guided tuning run.", 400);
    if (record.start.mode === "target") {
      const { targetId } = record.start;
      const row = targetId === "flat" ? { name: "Flat reference" } : await env.DB!.prepare("SELECT name FROM targets WHERE id=? AND status='approved'").bind(targetId).first<{ name: string }>();
      // Only public targets are named. Anything else was a target kept on the listener's device.
      if (!row) throw new RequestInputError("Only public starting targets can be named.", 400);
      record.start = { mode: "target", targetId, targetName: row.name.slice(0, 120) };
    }
    const owner = await env.DB!.prepare("SELECT subject_id FROM submission_owners WHERE record_kind='guided' AND record_id=?").bind(id).first<{ subject_id: string }>();
    if (owner && owner.subject_id !== identity.subjectId) throw new RequestInputError("This run belongs to another sign-in.", 403);
    if (body.replaces === true && !owner) throw new RequestInputError("This run was deleted in My Data, so it is not saved again.", 409);
    const now = Date.now();
    await env.DB!.batch([
      env.DB!.prepare(`INSERT INTO guided_tuning_sessions(id,protocol,notice_version,start_label,record,created_at,updated_at) VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET protocol=excluded.protocol,notice_version=excluded.notice_version,start_label=excluded.start_label,record=excluded.record,updated_at=excluded.updated_at`)
        .bind(id, record.protocol, GUIDED_RESEARCH_NOTICE_VERSION, guidedResearchLabel(record), JSON.stringify(record), now, now),
      env.DB!.prepare("INSERT INTO submission_owners(record_kind,record_id,subject_id,session_hash) VALUES('guided',?,?,?) ON CONFLICT(record_kind,record_id) DO UPDATE SET session_hash=excluded.session_hash WHERE submission_owners.subject_id=excluded.subject_id")
        .bind(id, identity.subjectId, identity.sessionHash),
    ]);
    return Response.json({ id, savedAt: now, replaced: !!owner }, { status: owner ? 200 : 201, headers });
  } catch (error) { return failed(error); }
}
