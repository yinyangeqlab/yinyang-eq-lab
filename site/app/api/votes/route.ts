import { sharedAutoEqTarget } from "@/lib/autoeq-target-sources";
import { publicTargetPredicate } from "@/lib/public-targets";
import { env } from "cloudflare:workers";
import { isRankedPassageProtocol } from "@/lib/listening-protocol";
import { comparisonRecords } from "@/db/schema";
import { submissionContext } from "@/lib/submission-ownership";
import { activeSubmissions } from "@/lib/active-submissions";
import { and, desc, eq, gte } from "drizzle-orm";
import { getDb } from "@/db";
import { listeningRuns, rankedTrials, targets, votes } from "@/db/schema";
import { intervalStats, parseIntervals } from "@/lib/listening";
import { cleanFeedback } from "@/lib/feedback";
import { readJsonObject, requestInputResponse } from "@/lib/request-json";
import { publicWriteGate } from "@/lib/public-write-gate";
import { markShootoutSubmissionFailure, type ShootoutSubmissionFailureReason, type ShootoutSubmissionStage } from "@/lib/shootout-submission-logs";

export async function POST(request: Request) {
  let stage: ShootoutSubmissionStage = "identity";
  const reject = (reason: ShootoutSubmissionFailureReason, status: number, error: string) =>
    markShootoutSubmissionFailure(stage, reason, Response.json({ error }, { status }));
  try {
    const ownership = await submissionContext("vote");
    stage = "write_gate";
    const limited = await publicWriteGate(request);
    if (limited) return markShootoutSubmissionFailure(stage, "write_blocked", limited);
    stage = "request_body";
    const data = await readJsonObject(request, 32768);
    if (data.testMode !== "blind" && !ownership.shareMusic) for (const key of ["songTitle","songArtist","songAlbum","recordingId","sha256"]) delete data[key];
    const { winnerId, loserId, voterId, trialId } = data as Record<string, string>;
    if (!winnerId || !loserId || winnerId === loserId || !/^[a-f0-9-]{36}$/.test(voterId ?? "") || !/^[a-f0-9-]{36}$/.test(trialId ?? "")) {
      return reject("invalid_vote", 400, "Invalid vote.");
    }
    if (!(["blind", "bring"].includes(String(data.testMode))) || typeof data.heardA !== "number" || typeof data.heardB !== "number"
      || !Number.isFinite(data.heardA)
      || !Number.isFinite(data.heardB)
      || data.heardA < 5
      || data.heardB < 5) {
      return reject("insufficient_playback", 400, "Blind votes require at least 5 seconds of playback on each side.");
    }
    if (data.headphoneType !== "ie" && data.headphoneType !== "oe") {
      return reject("invalid_headphone_category", 400, "Choose In-Ear or Over-Ear before voting.");
    }
    stage = "trial";
    const db = getDb();
    const assigned = await db.select().from(rankedTrials).where(eq(rankedTrials.id, trialId)).limit(1);
    const trial = assigned[0];
    if (!trial || trial.voterId !== voterId || trial.testMode !== data.testMode ||
        !((trial.sideA === winnerId && trial.sideB === loserId) || (trial.sideA === loserId && trial.sideB === winnerId))) {
      return reject("trial_mismatch", 403, "This vote does not match a server-assigned trial.");
    }
    await ownership.requireTrial(trialId);
    const trialAge = Date.now() - trial.issuedAt;
    if (trialAge < 10000) return reject("insufficient_playback", 403, "The trial has not been open long enough to listen to both sides.");
    if (trialAge > 7200000) return reject("trial_expired", 410, "This trial expired. Start a new pairing.");
    const alreadyUsed = await db.select({ id: votes.id }).from(votes).where(eq(votes.id, trialId)).limit(1);
    if (alreadyUsed.length) return reject("vote_already_saved", 409, "This trial has already been submitted.");
    stage = "listening_record";
    const completed = await db.select().from(listeningRuns).where(eq(listeningRuns.trialId,trialId)).get();
    if (!completed || completed.voterId!==voterId || completed.testMode!==data.testMode || completed.headphoneType!==data.headphoneType
      || completed.targetAId!==trial.sideA
      || completed.targetBId!==trial.sideB
      || completed.result==="tie"
      || (completed.result==="a" ? trial.sideA : trial.sideB)!==winnerId
      || completed.protocolVersion!==trial.protocolVersion
      || !isRankedPassageProtocol(trial.protocolVersion)) return reject(
        "listening_record_mismatch",
        409,
        "A matching completed listening record is required before a ranked vote."
      );
    const owner = await env.DB!.prepare("SELECT subject_id FROM submission_owners WHERE record_kind='run' AND record_id=?").bind(
      completed.id
    )
      .first<{subject_id:string}>();
    if(owner?.subject_id!==ownership.subjectId) return reject(
      "listening_record_not_owned",
      403,
      "The listening record is not owned by your sign-in."
    );
    const activeRun=await activeSubmissions();
    if(!activeRun("run",completed.id)) return reject("listening_record_excluded", 409, "This listening record was excluded from research.");
    stage = "feedback";
    const now = Date.now();
    const recentVotes = await db.select({ createdAt: votes.createdAt, otherReason: votes.otherReason }).from(votes)
      .where(and(eq(votes.voterId, voterId), gte(votes.createdAt, now - 86400000)))
      .orderBy(desc(votes.createdAt)).limit(51);
    // Listening trials can continue without a per-browser vote quota. The shared
    // edge write limits and one-use trial validation still protect rankings.
    const feedback = cleanFeedback(data);
    if (feedback.otherReason
      && recentVotes.filter(row => row.otherReason?.toLowerCase() === feedback.otherReason.toLowerCase()).length >= 2) {
      return reject("repeated_feedback", 429, "This feedback was already submitted. Add details specific to this comparison.");
    }
    async function status(id: string) {
      if (sharedAutoEqTarget(id)) return "approved";
      return (await db.select().from(targets).where(and(eq(targets.id, id),publicTargetPredicate)))[0]?.status;
    }
    stage = "targets";
    const [winnerStatus, loserStatus] = await Promise.all([status(winnerId), status(loserId)]);
    if (!winnerStatus || !loserStatus) return reject("target_unavailable", 404, "Target not found.");
    if (winnerStatus !== "approved" || loserStatus !== "approved") return reject(
      "target_unapproved",
      403,
      "Both targets need owner approval before votes can be collected."
    );
    stage = "listening_evidence";
    if (data.result !== undefined && data.result !== "preference") return reject(
      "invalid_result_type",
      400,
      "Submit a tie through its completed listening record; this endpoint accepts decisive votes."
    );
    const safeNumber = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
    const intervals = parseIntervals(JSON.parse(completed.intervals));
    const stats = intervalStats(intervals);
    if(stats.heardA<5||stats.heardB<5||stats.overlapSeconds<5) return reject(
      "insufficient_overlap",
      400,
      "The completed run does not meet the same-passage listening requirement."
    );
    const shareDetails=data.testMode==="blind" || ownership.shareMusic;
    const provenance = shareDetails ? JSON.parse(completed.researchContext || "{}") : {};
    const sha256 = String(provenance.sha256 ?? "");
    if (sha256 && !/^[a-f0-9]{64}$/.test(sha256)) return reject("invalid_recording_fingerprint", 400, "Invalid file hash.");
    // Check outcomes remain diagnostics; no unvalidated hearing-ability weights.
    const reliabilityWeight = 1;
    stage = "save";
    await db.batch([
      db.insert(votes).values({
        id: trialId, protocolVersion: trial.protocolVersion, winnerId, loserId, voterId, reliabilityWeight, createdAt: Date.now(),
        songTitle: String(shareDetails ? completed.songTitle ?? "" : "").trim().slice(0, 120) || null,
        songArtist: String(shareDetails ? completed.songArtist ?? "" : "").trim().slice(0, 120) || null,
        songAlbum: String(shareDetails ? completed.songAlbum ?? "" : "").trim().slice(0, 120) || null,
        recordingId: String(provenance.recordingId ?? "").trim().slice(0, 80) || null,
        sha256: sha256 || null,
        intervals: JSON.stringify(intervals),
        ...stats, eligible: 1, testMode: String(data.testMode), headphoneType: data.headphoneType,
        reasonSide: feedback.reasonSide, reasonTags: JSON.stringify(feedback.reasonTags), otherReason: feedback.otherReason || null,
        audioFormat: String(provenance.audioFormat ?? "").trim().slice(0, 40) || null,
        sampleRate: safeNumber(provenance.sampleRate),
        bitrate: safeNumber(provenance.bitrate),
        duration: safeNumber(provenance.duration),
      }),
      ownership.record(trialId), db.insert(comparisonRecords).values({recordKind:"vote",recordId:trialId,comparisonId:trialId}),
    ]);
    return Response.json({ ok: true });
  } catch (error) {
    if(/erased or changed/.test(
      String(error)+String((error as {cause?:unknown})?.cause)
    )) return reject("comparison_changed", 409, "This comparison was erased or changed while saving. Start a new comparison.");
    const inputError = requestInputResponse(error);
    if (inputError) return markShootoutSubmissionFailure(stage, "request_input", inputError);
    if (String(error).includes("UNIQUE constraint failed")
      || String((error as { cause?: unknown })?.cause).includes("UNIQUE constraint failed")) {
      return reject("vote_already_saved", 409, "This trial has already been submitted.");
    }
    return reject("internal_error", 500, "Vote could not be saved.");
  }
}
