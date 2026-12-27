import { isTestSubject, LAYOUT_TEST_SUBJECT, requireParticipantSubject } from "@/lib/admin-contributions";
import { submissionContext } from "@/lib/submission-ownership";
import { submissionOwners } from "@/db/schema";
import { and, count, eq, notInArray } from "drizzle-orm";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import { getDb } from "@/db";
import { musicVotes } from "@/db/schema";
import type { MusicCounts } from "@/lib/music-preferences";
import { musicCandidates } from "@/lib/music-catalog";
import { readJsonObject, requestInputResponse } from "@/lib/request-json";

const privateHeaders = { "Cache-Control": "private, no-store" };
const knownTracks = new Set(musicCandidates.map(track => track.url));

async function snapshot(userId?: string) {
  const db = getDb(), testOnly = Boolean(userId && isTestSubject(userId));
  const [counted, own] = await Promise.all([
    db.select({ trackUrl: musicVotes.trackUrl, choice: musicVotes.choice, votes: count() }).from(musicVotes)
      .where(notInArray(musicVotes.userId, ["owner", LAYOUT_TEST_SUBJECT])).groupBy(musicVotes.trackUrl, musicVotes.choice),
    userId && !testOnly
      ? db.select({ trackUrl: musicVotes.trackUrl, choice: musicVotes.choice }).from(musicVotes).where(eq(musicVotes.userId, userId))
      : [],
  ]);
  const totals = { keep: 0, pass: 0 };
  const byTrack: MusicCounts = {};
  const mine: Record<string, "keep" | "pass"> = {};
  for (const { trackUrl, choice, votes } of counted) if (knownTracks.has(trackUrl) && (choice === "keep" || choice === "pass")) {
    totals[choice] += votes;
    (byTrack[trackUrl] ??= { keep: 0, pass: 0 })[choice] = votes;
  }
  for (const { trackUrl, choice } of own) if (knownTracks.has(trackUrl) && (choice === "keep" || choice === "pass")) mine[trackUrl] = choice;
  return { totals, byTrack, mine, signedIn: Boolean(userId), testOnly };
}

export async function GET() {
  try {
    const user = await getChatGPTUser();
    return Response.json(await snapshot(user?.userId), { headers: privateHeaders });
  } catch {
    return Response.json({ error: "Music votes could not be loaded." }, { status: 500, headers: privateHeaders });
  }
}

export async function POST(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return Response.json({ error: "Sign in to submit music votes." }, { status: 401, headers: privateHeaders });
  try {
    requireParticipantSubject(user.userId);
    const ownership = await submissionContext("music");
    if (ownership.subjectId !== user.userId) return Response.json({ error: "Sign in again to manage this account." }, { status:403, headers:privateHeaders });
    const data = await readJsonObject(request, 4096);
    const trackUrl = data.trackUrl;
    const choice = data.choice;
    if (typeof trackUrl !== "string" || !knownTracks.has(trackUrl) || (choice !== "keep" && choice !== "pass" && choice !== null)) {
      return Response.json({ error: "Invalid music vote." }, { status: 400, headers: privateHeaders });
    }
    const db = getDb();
    const ownershipId = JSON.stringify([user.userId, trackUrl]);
    if (choice === null) {
      await db.batch([db.delete(musicVotes).where(and(eq(musicVotes.userId, user.userId), eq(musicVotes.trackUrl, trackUrl))), db.delete(submissionOwners).where(and(eq(submissionOwners.recordKind,"music"),eq(submissionOwners.recordId,ownershipId),eq(submissionOwners.subjectId,user.userId)))]);
    } else {
      await db.batch([db.insert(musicVotes).values({ userId: user.userId, trackUrl, choice, userEmail: user.email, userName: user.displayName, updatedAt: Date.now() })
        .onConflictDoUpdate({ target: [musicVotes.userId, musicVotes.trackUrl], set: { choice, userEmail: user.email, userName: user.displayName, updatedAt: Date.now() } }), ownership.record(ownershipId)]);
    }
    return Response.json(await snapshot(user.userId), { headers: privateHeaders });
  } catch (error) {
    const badInput = requestInputResponse(error);
    if (badInput) return badInput;
    return Response.json({ error: "Music vote could not be saved." }, { status: 500, headers: privateHeaders });
  }
}
