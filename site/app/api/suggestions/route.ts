import { submissionContext } from "@/lib/submission-ownership";
import { maintenanceResponse } from "@/lib/maintenance";
import { and, count, desc, eq, gte, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { suggestions, submissionOwners } from "@/db/schema";
import { readJsonObject, requestInputResponse } from "@/lib/request-json";
import { publicWriteGate } from "@/lib/public-write-gate";
import { screenTargetName } from "@/lib/target-name-policy";

const privateHeaders = { "Cache-Control": "private, no-store" };
/** Also the names of artists, such as Van Dyke Parks and the Coon-Sanders Nighthawks. */
const SURNAMES = new Set(["dyke", "coon"]);

export async function GET() {
  const maintenance = maintenanceResponse();
  if (maintenance) return maintenance;
  try {
    const rows = await getDb().select().from(suggestions).where(sql`NOT EXISTS (SELECT 1 FROM ${submissionOwners} WHERE ${submissionOwners.recordKind}='suggestion' AND ${submissionOwners.recordId}=${suggestions.id} AND ${submissionOwners.subjectId}='owner')`).orderBy(desc(suggestions.createdAt)).limit(100);
    return Response.json(rows, { headers: privateHeaders });
  } catch {
    return Response.json({ error: "Song suggestions could not be loaded." }, { status: 503, headers: privateHeaders });
  }
}

export async function POST(request: Request) {
  try {
    const ownership = await submissionContext("suggestion");
    const limited = await publicWriteGate(request);
    if (limited) return limited;
    const data = await readJsonObject(request, 2048);
    const title = String(data.title ?? "").trim().slice(0, 120);
    const artist = String(data.artist ?? "").trim().slice(0, 120);
    const album = String(data.album ?? "").trim().slice(0, 120);
    const recordingId = String(data.recordingId ?? "").trim().slice(0, 80);
    const note = String(data.note ?? "").trim().slice(0, 240);
    if (!title || !artist) return Response.json({ error: "Song title and artist are required." }, { status: 400 });
    // Real songs and bands use strong words, so only slurs are refused there. The note is the listener's own text.
    if ([title, artist, album].some(text => screenTargetName(text).flags.some(flag => flag.category === "slur" && !(flag.form === "word" && SURNAMES.has(flag.rule)))))
      return Response.json({ error: "Song details can’t include slurs." }, { status: 400 });
    if (screenTargetName(note).blocked) return Response.json({ error: "Write the note without profanity or abusive language." }, { status: 400 });
    const db = getDb(), now = Date.now();
    const [own, hourly, daily] = await Promise.all([
      db.select({ total: count() }).from(submissionOwners).innerJoin(suggestions, eq(suggestions.id, submissionOwners.recordId))
        .where(and(eq(submissionOwners.subjectId, ownership.subjectId), eq(submissionOwners.recordKind, "suggestion"), gte(suggestions.createdAt, now - 86400000))),
      db.select({ total: count() }).from(suggestions).where(gte(suggestions.createdAt, now - 3600000)),
      db.select({ total: count() }).from(suggestions).where(gte(suggestions.createdAt, now - 86400000)),
    ]);
    if (own[0].total >= 10)
      return Response.json({ error: "You can suggest 10 songs in 24 hours. Please try later." }, { status: 429, headers: { "Retry-After": "3600" } });
    if (hourly[0].total >= 30 || daily[0].total >= 150)
      return Response.json({ error: "The suggestion queue is full. Please try later." }, { status: 429, headers: { "Retry-After": "3600" } });
    const id = crypto.randomUUID();
    await db.batch([db.insert(suggestions).values({ id, title, artist, album, recordingId, note, createdAt: now }), ownership.record(id)]);
    return Response.json({ ok: true }, { status: 201 });
  } catch (error) {
    const inputError = requestInputResponse(error);
    if (inputError) return inputError;
    return Response.json({ error: "Could not add suggestion." }, { status: 503 });
  }
}
