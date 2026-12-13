import { env } from "cloudflare:workers";
import { requireParticipantSubject } from "@/lib/admin-contributions";
import { GUIDED_RESEARCH_NOTICE_VERSION, guidedResearchLabel, parseGuidedResearchRecord } from "@/lib/guided-research";
import { publicWriteGate } from "@/lib/public-write-gate";
import { readJsonObject, RequestInputError, requestInputResponse } from "@/lib/request-json";
import { dataIdentity } from "@/lib/submission-ownership";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function sameOrigin(request: Request) { if (request.headers.get("Origin") !== new URL(request.url).origin) throw new RequestInputError("Invalid origin.", 403); }
function failed(error: unknown) {
  const input = requestInputResponse(error);
  if (input) { for (const [key, value] of Object.entries(headers)) input.headers.set(key, value); return input; }
  return Response.json({ error: "This session could not be shared right now. Your tuning is safe in this browser." }, { status: 503, headers });
}

/**
 * Shares one Guided tuning session with private research. The listener must already take part under the current
 * listening-data agreement; their press of "Share this session for research" is the separate, explicit choice to
 * send this one record. Nothing is sent otherwise.
 * Sharing the same session again replaces its record, so a session has at most one.
 */
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const identity = await dataIdentity();
    requireParticipantSubject(identity.subjectId);
    // Like every owned research record, this needs the current listening-data agreement (the database enforces it too).
    if (!identity.submissionsEnabled) throw new RequestInputError("Sharing needs your current listening-data agreement. Review it in your data choices, then share again.", 403);
    const limited = await publicWriteGate(request); if (limited) return limited;
    const body = await readJsonObject(request, 16384);
    if (body.acknowledged !== true || body.noticeVersion !== GUIDED_RESEARCH_NOTICE_VERSION)
      throw new RequestInputError("Review what this session shares, then choose Share this session for research.", 400);
    const id = String(body.id ?? "");
    const record = parseGuidedResearchRecord(body.record);
    if (!uuid.test(id) || !record) throw new RequestInputError("Invalid Guided tuning session.", 400);
    if (record.start.mode === "target") {
      const { targetId } = record.start;
      const row = targetId === "flat" ? { name: "Flat reference" } : await env.DB!.prepare("SELECT name FROM targets WHERE id=? AND status='approved'").bind(targetId).first<{ name: string }>();
      // Only public targets are named. Anything else was a target kept on the listener's device.
      if (!row) throw new RequestInputError("Only public starting targets can be named. Start from a public target, or share without one.", 400);
      record.start = { mode: "target", targetId, targetName: row.name.slice(0, 120) };
    }
    const owner = await env.DB!.prepare("SELECT subject_id FROM submission_owners WHERE record_kind='guided' AND record_id=?").bind(id).first<{ subject_id: string }>();
    if (owner && owner.subject_id !== identity.subjectId) throw new RequestInputError("This session belongs to another sign-in.", 403);
    const now = Date.now();
    await env.DB!.batch([
      env.DB!.prepare(`INSERT INTO guided_tuning_sessions(id,protocol,notice_version,start_label,record,created_at,updated_at) VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET protocol=excluded.protocol,notice_version=excluded.notice_version,start_label=excluded.start_label,record=excluded.record,updated_at=excluded.updated_at`)
        .bind(id, record.protocol, GUIDED_RESEARCH_NOTICE_VERSION, guidedResearchLabel(record), JSON.stringify(record), now, now),
      env.DB!.prepare("INSERT INTO submission_owners(record_kind,record_id,subject_id,session_hash) VALUES('guided',?,?,?) ON CONFLICT(record_kind,record_id) DO UPDATE SET session_hash=excluded.session_hash WHERE submission_owners.subject_id=excluded.subject_id")
        .bind(id, identity.subjectId, identity.sessionHash),
    ]);
    return Response.json({ id, sharedAt: now, replaced: !!owner }, { status: owner ? 200 : 201, headers });
  } catch (error) { return failed(error); }
}
