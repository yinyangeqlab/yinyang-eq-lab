import { eq, isNotNull, sql } from "drizzle-orm";
import type { SQLiteColumn } from "drizzle-orm/sqlite-core";
import { env } from "cloudflare:workers";
import { ownerAccessResponse } from "@/lib/owner-access";
import { getDb } from "@/db";
import { singleAccountBrowsers } from "@/lib/browser-nickname";
import { communityPersonalChoices, communityReferenceAssignments, communityReferenceBlocks, comparisonChoices, deletionDailyTotals, feedbackSubmissions, listeningRuns, moderationEvents, musicVotes, personalResearchChoices, preferenceExports, researchMeasurements, suggestions, targets, votes } from "@/db/schema";

/** The one setting shown from a choice's saved options. */
const savedEarSetup = (options: SQLiteColumn) => sql<string | null>`CASE WHEN json_valid(${options}) THEN json_extract(${options}, '$.earSetup') END`;
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

function shootoutFailuresQueryUrl(value: string | undefined) {
  const savedQuery = /^https:\/\/dash\.cloudflare\.com\/[a-f0-9]{32}\/observability\/queries\/[a-z0-9]+\/events$/;
  return value && savedQuery.test(value) ? value : null;
}

export async function GET(request: Request) {
  const denied = await ownerAccessResponse(request);
  if (denied) return denied;
  try {
    const db = getDb();
    const exportId = new URL(request.url).searchParams.get("export");
    if (exportId !== null) {
      if (!/^[a-f0-9-]{36}$/i.test(exportId)) return Response.json({ error: "Invalid export." }, { status: 400, headers });
      const [row] = await db.select({ contents: preferenceExports.contents, settings: preferenceExports.settings, curve: preferenceExports.curve, filters: preferenceExports.filters })
        .from(preferenceExports).where(eq(preferenceExports.id, exportId));
      return row ? Response.json(row, { headers }) : Response.json({ error: "This export no longer exists." }, { status: 404, headers });
    }
    const [voteRows, feedbackRows, targetRows, openChoices, runRows, measurementRows, exportRows, musicVoteRows, reviewEvents, deletionTotals, songSuggestions, personalChoices, communityChoices, referenceChoices, owners, profiles] = await Promise.all([
      db.select().from(votes),
      db.select().from(feedbackSubmissions),
      db.select({ id: targets.id, name: targets.name, creator: targets.creator, status: targets.status, createdAt: targets.createdAt, curveKind: targets.curveKind, submissionKind: targets.submissionKind, headphoneType: targets.headphoneType }).from(targets),
      db.select().from(comparisonChoices),
      db.select().from(listeningRuns),
      db.select().from(researchMeasurements),
      // Only what the list shows. The file, its settings, curve and filters are far larger and are read for one export at a time.
      db.select({ id: preferenceExports.id, targetId: preferenceExports.targetId, targetName: preferenceExports.targetName, targetCreator: preferenceExports.targetCreator, measurementName: preferenceExports.measurementName, exportKind: preferenceExports.exportKind, format: preferenceExports.format, filename: preferenceExports.filename, bands: preferenceExports.bands, method: preferenceExports.method, priority: preferenceExports.priority, preamp: preferenceExports.preamp, rms: preferenceExports.rms, createdAt: preferenceExports.createdAt }).from(preferenceExports),
      db.select({ userId: musicVotes.userId, userName: musicVotes.userName, trackUrl: musicVotes.trackUrl, choice: musicVotes.choice, updatedAt: musicVotes.updatedAt }).from(musicVotes),
      db.select().from(moderationEvents),
      db.select().from(deletionDailyTotals),
      db.select().from(suggestions),
      db.select({ id: personalResearchChoices.id, targetAId: personalResearchChoices.targetAId, targetBId: personalResearchChoices.targetBId, result: personalResearchChoices.result, phase: personalResearchChoices.phase, recordingId: personalResearchChoices.recordingId, createdAt: personalResearchChoices.createdAt, earSetup: savedEarSetup(personalResearchChoices.selectionJson) }).from(personalResearchChoices),
      db.select({ id: communityPersonalChoices.id, targetAId: communityPersonalChoices.targetAId, targetBId: communityPersonalChoices.targetBId, result: communityPersonalChoices.result, phase: communityPersonalChoices.phase, recordingId: communityPersonalChoices.recordingId, createdAt: communityPersonalChoices.createdAt, earSetup: savedEarSetup(communityPersonalChoices.selectionJson) }).from(communityPersonalChoices),
      db.select({
        id: communityReferenceAssignments.id, accountId: communityReferenceBlocks.subjectId,
        targetAId: communityReferenceAssignments.targetAId, targetBId: communityReferenceAssignments.targetBId,
        recordingId: communityReferenceAssignments.recordingId, result: communityReferenceAssignments.result,
        createdAt: communityReferenceAssignments.answeredAt,
      }).from(communityReferenceAssignments)
        .innerJoin(communityReferenceBlocks, eq(communityReferenceBlocks.id, communityReferenceAssignments.blockId))
        .where(isNotNull(communityReferenceAssignments.answeredAt)),
      // The session hash is used only inside the DB. A linked device ID is not the
      // original browser UUID and the current ownership session can change.
      env.DB!.prepare(`WITH device_ids AS (
        SELECT d.data_token_hash, MIN(s.id) AS id
        FROM private_tester_devices d JOIN account_device_status s ON s.session_hash=d.session_hash
        GROUP BY d.data_token_hash HAVING COUNT(*)=1
      )
      SELECT o.record_kind,o.record_id,o.subject_id,d.id AS linked_device_id
      FROM submission_owners o LEFT JOIN device_ids d ON d.data_token_hash=o.session_hash
      WHERE o.record_kind IN ('vote','feedback','target','open','run','measurement','export','music','suggestion','personal','community')`)
        .all<{record_kind:string;record_id:string;subject_id:string;linked_device_id:string|null}>(),
      env.DB!.prepare("SELECT subject_id,nickname FROM listener_nicknames").all<{subject_id:string;nickname:string}>(),
    ]);
    const ownership = new Map(owners.results.map(row => [`${row.record_kind}:${row.record_id}`, row]));
    const nicknames = new Map(profiles.results.map(row => [row.subject_id, row.nickname]));
    // A browser whose linked submissions all belong to one account names its unlinked submissions too.
    const linksFor = <T extends {id:string}>(kind: string, rows: T[], browserId: (row: T) => string) =>
      rows.map(row => ({ browserId: browserId(row), accountId: ownership.get(`${kind}:${row.id}`)?.subject_id }));
    const browserLinks = [...linksFor("vote", voteRows, row => row.voterId), ...linksFor("feedback", feedbackRows, row => row.participantId),
      ...linksFor("open", openChoices, row => row.participantId), ...linksFor("run", runRows, row => row.voterId),
      ...linksFor("measurement", measurementRows, row => row.contributorId)];
    const browserAccounts = singleAccountBrowsers(browserLinks);
    function attribution(kind: string, id: string, browserId: string | null = null, fallbackAccountId: string | null = null) {
      const owner = ownership.get(`${kind}:${id}`);
      const accountId = fallbackAccountId ?? owner?.subject_id ?? null;
      const matchedAccountId = !accountId && browserId ? browserAccounts.get(browserId) ?? null : null;
      return { accountId, listenerNickname: accountId ? nicknames.get(accountId) ?? null : null, browserId,
        matchedAccountId, matchedNickname: matchedAccountId ? nicknames.get(matchedAccountId) ?? null : null,
        linkedDeviceId: !browserId && accountId === owner?.subject_id ? owner?.linked_device_id ?? null : null };
    }
    const named = <T extends {id:string}>(kind:string, rows:T[], browserId?: (row:T) => string) =>
      rows.map(row => ({ ...row, ...attribution(kind, row.id, browserId?.(row)) }));
    return Response.json({
      votes: named("vote", voteRows, row => row.voterId), feedback: named("feedback", feedbackRows, row => row.participantId),
      targets: named("target", targetRows), openChoices: named("open", openChoices, row => row.participantId),
      listeningRuns: named("run", runRows, row => row.voterId), researchMeasurements: named("measurement", measurementRows, row => row.contributorId),
      preferenceExports: named("export", exportRows), songSuggestions: named("suggestion", songSuggestions),
      personalChoices: named("personal", personalChoices), communityChoices: named("community", communityChoices),
      referenceChoices: referenceChoices.map(({ accountId, ...row }) => ({
        ...row, phase: "reference", ...attribution("community-reference-answer", row.id, null, accountId),
      })),
      musicVotes: musicVoteRows.map(row => ({ ...row, ...attribution("music", JSON.stringify([row.userId, row.trackUrl]), null, row.userId) })),
      moderationEvents: reviewEvents, deletionTotals,
      shootoutFailuresQueryUrl: shootoutFailuresQueryUrl(env.SHOOTOUT_FAILURES_QUERY_URL),
    }, { headers });
  } catch {
    return Response.json({ error: "Research data could not be loaded. Try again." }, { status: 500, headers });
  }
}
