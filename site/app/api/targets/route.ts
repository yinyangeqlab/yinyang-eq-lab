import { sharedAutoEqTarget } from "@/lib/autoeq-target-sources";
import { publicTargetPredicate } from "@/lib/public-targets";
import { approvedTargetList, rankingEvidence } from "@/lib/ranking-evidence";
import { rankPreferences } from "@/lib/preference-ranking";
import { dataIdentity, submissionContext } from "@/lib/submission-ownership";
import { requireParticipantSubject } from "@/lib/admin-contributions";
import { maintenanceResponse } from "@/lib/maintenance";
import { count, eq, gte, and } from "drizzle-orm";
import { getDb } from "@/db";
import { submissionOwners, targets } from "@/db/schema";
import { parseCurve } from "@/lib/curves";
import { compareTargets } from "@/lib/target-review";
import { targetSubmissionContext } from "@/lib/target-submission";
import { readJsonObject, RequestInputError, requestInputResponse } from "@/lib/request-json";
import { publicWriteGate } from "@/lib/public-write-gate";
import { screenTargetName } from "@/lib/target-name-policy";

const privateHeaders = { "Cache-Control": "private, no-store" };

/** The review note names similar targets, also ones that nobody has approved yet, so it stays on the server. */
const publicRow = (row: { points: string; measurement: string | null }): Record<string, unknown> =>
  ({ ...row, reviewReason: undefined, points: JSON.parse(row.points), measurement: row.measurement ? JSON.parse(row.measurement) : null });

/** What is wrong with an upload is the listener's to fix. Every other error is ours and is not shown. */
function parseSubmission(data: Record<string, unknown>) {
  try { return { points: parseCurve(String(data.csv ?? "")), ...targetSubmissionContext(data) }; }
  catch (error) { throw new RequestInputError(error instanceof Error ? error.message : "Upload failed.", 400); }
}

export async function GET(request?: Request) {
  const maintenance = maintenanceResponse();
  if (maintenance) return maintenance;
  try {
    // For tools that offer the curves and show no ranking: no votes are read and nothing is fitted.
    if (request && new URL(request.url).searchParams.get("view") === "list")
      return Response.json((await approvedTargetList()).filter(target => !sharedAutoEqTarget(target.id))
        .map(target => ({ ...publicRow(target), rating: undefined, wins: undefined, losses: undefined })), { headers: privateHeaders });
    const evidence = await rankingEvidence();
    const ratings = new Map(rankPreferences(evidence.targets,evidence.votes).rows.map(row=>[row.id,row]));
    // Order is kept for existing consumers, but a score order across separate comparison groups is not a ranking:
    // comparisonGroup and groupPlace say which targets were actually compared (null when a target has no comparisons).
    const rows = evidence.targets.filter(target => !sharedAutoEqTarget(target.id)).map(target=>({...target,rating:ratings.get(target.id)?.rating??1500,wins:ratings.get(target.id)?.wins??0,losses:ratings.get(target.id)?.losses??0,comparisonGroup:ratings.get(target.id)?.component??null,groupPlace:ratings.get(target.id)?.componentPlace??null})).sort((a,b)=>b.rating-a.rating||a.id.localeCompare(b.id));
    return Response.json(rows.map(publicRow), { headers: privateHeaders });
  } catch {
    return Response.json({ error: "Targets could not be loaded." }, { status: 503, headers: privateHeaders });
  }
}

export async function POST(request: Request) {
  try {
    const ownership = await submissionContext("target");
    const limited = await publicWriteGate(request);
    if (limited) return limited;
    const data = await readJsonObject(request, 300_000);
    // Private targets never leave the participant's device; only an explicit public-review choice is accepted.
    if (data.visibility === "private") return Response.json({ error: "Private targets stay on your device. Choose public review to submit one." }, { status: 400 });
    const name = String(data.name ?? "").trim().slice(0, 80);
    const creator = String(data.creator ?? "").trim().slice(0, 60);
    const description = String(data.description ?? "").trim().slice(0, 240);
    if (!name || !creator) return Response.json({ error: "Name and creator are required." }, { status: 400 });
    if (screenTargetName(name).blocked) return Response.json({ error: "Choose a target name without profanity or abusive language." }, { status: 400 });
    const curveKind = data.curveKind === "preference" ? "preference" : "original";
    const parentTargetId = curveKind === "preference" ? String(data.parentTargetId ?? "").trim() : "";
    if (curveKind === "preference" && !parentTargetId) return Response.json({ error: "Select the target your preference curve is based on." }, { status: 400 });
    const {points,measurement,headphoneType,referenceSystem,submissionKind} = parseSubmission(data);
    const db = getDb();
    const now = Date.now();
    const [own, hourly, daily] = await Promise.all([
      db.select({ total: count() }).from(submissionOwners).innerJoin(targets, eq(targets.id, submissionOwners.recordId))
        .where(and(eq(submissionOwners.subjectId, ownership.subjectId), eq(submissionOwners.recordKind, "target"), gte(targets.createdAt, now - 86400000))),
      db.select({ total: count() }).from(targets).where(and(eq(targets.status, "pending"), gte(targets.createdAt, now - 3600000),publicTargetPredicate)),
      db.select({ total: count() }).from(targets).where(and(eq(targets.status, "pending"), gte(targets.createdAt, now - 86400000),publicTargetPredicate)),
    ]);
    if (own[0].total >= 10)
      return Response.json({ error: "You can submit 10 targets in 24 hours. Please try later." }, { status: 429, headers: { "Retry-After": "3600" } });
    if (hourly[0].total >= 20 || daily[0].total >= 100)
      return Response.json({ error: "The review queue is full. Please try later." }, { status: 429, headers: { "Retry-After": "3600" } });
    const existing = await db.select().from(targets).where(publicTargetPredicate);
    if (parentTargetId && !existing.some(target => target.id === parentTargetId && target.status === "approved"))
      return Response.json({ error: "Choose an available approved parent target." }, { status: 400 });
    const matches = compareTargets(name, points, existing.map(t => ({ id:t.id,name:t.name,points:JSON.parse(t.points) })));
    const id = crypto.randomUUID();
    await db.batch([db.insert(targets).values({ id, name, creator, description, curveKind, parentTargetId: parentTargetId || null, points: JSON.stringify(points), measurement: measurement ? JSON.stringify(measurement) : null, headphoneType, referenceSystem, submissionKind, createdAt: now, status:"pending", reviewReason:JSON.stringify(matches) }), ownership.record(id)]);
    // Only approved targets are named. The full list is kept for the owner's review.
    const status = new Map(existing.map(target => [target.id, target.status]));
    return Response.json({
      id, status: "pending", matches: matches.filter(match => status.get(match.id) === "approved"),
      ...(matches.some(match => status.get(match.id) === "pending") ? { notice: "Similar to a target waiting for review." } : {}),
    }, { status: 201 });
  } catch (error) {
    const inputError = requestInputResponse(error);
    if (inputError) return inputError;
    return Response.json({ error: "Your target could not be saved. Try again." }, { status: 503 });
  }
}

/** Withdraw your own submission while it is still pending review. Approved targets may already carry votes and rankings, so they are never deleted here. */
export async function DELETE(request: Request) {
  try {
    const identity = await dataIdentity();
    requireParticipantSubject(identity.subjectId);
    const limited = await publicWriteGate(request);
    if (limited) return limited;
    const data = await readJsonObject(request, 1_000);
    const id = String(data.id ?? "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "Choose one of your submitted targets." }, { status: 400 });
    const db = getDb();
    const [owner] = await db.select({ id: submissionOwners.recordId }).from(submissionOwners).where(and(eq(submissionOwners.recordKind, "target"), eq(submissionOwners.recordId, id), eq(submissionOwners.subjectId, identity.subjectId)));
    if (!owner) return Response.json({ error: "This target was not submitted by your sign-in." }, { status: 403 });
    const [row] = await db.select({ status: targets.status }).from(targets).where(eq(targets.id, id));
    if (!row) return Response.json({ withdrawn: true, already: true });
    if (row.status !== "pending") return Response.json({ error: "This target is already approved or reviewed, so it cannot be withdrawn here. Ask the owner to remove it." }, { status: 409 });
    await db.batch([
      db.delete(targets).where(and(eq(targets.id, id), eq(targets.status, "pending"))),
      db.delete(submissionOwners).where(and(eq(submissionOwners.recordKind, "target"), eq(submissionOwners.recordId, id), eq(submissionOwners.subjectId, identity.subjectId))),
    ]);
    return Response.json({ withdrawn: true });
  } catch (error) {
    const inputError = requestInputResponse(error);
    if (inputError) return inputError;
    return Response.json({ error: "Your target could not be withdrawn. Try again." }, { status: 503 });
  }
}
