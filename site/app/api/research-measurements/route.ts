import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { submissionContext } from "@/lib/submission-ownership";
import { getDb } from "@/db";
import { researchMeasurements, researchMeasurementChunks, submissionOwners } from "@/db/schema";
import { parseCurve } from "@/lib/curves";
import { decodeText } from "@/lib/file-text";
import { publicWriteGate } from "@/lib/public-write-gate";
import { readRequestBytes, RequestInputError, requestInputResponse } from "@/lib/request-json";
import { MEASUREMENT_FILE_LIMIT, encodeMeasurementChunks, measurementFileHash, type MeasurementFileRecord } from "@/lib/research-measurement-files";
import { OVER_EAR_ONLY_RIG, isOverEarOnlyRig } from "@/lib/measurement-rig";
import { VOTE_DATA_NOTICE_VERSION } from "@/lib/vote-data-notice";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const privateHeaders = { "Cache-Control": "private, no-store" };
/** File bytes that one account, and one address, can add per day (UTC): about 2,000 files of 100 KB. */
const DAILY_FILE_BYTES = 200_000_000;

const contents = (files: MeasurementFileRecord[]) => files.map(file => `${file.kind}:${file.sha256}`).join();

/** The caller's own record of this same upload. A reply can get lost, and the listener then sends the files again. */
async function storedBefore(subjectId: string, metadata: Omit<typeof researchMeasurements.$inferInsert, "id" | "files" | "createdAt">, files: MeasurementFileRecord[]) {
  const rows = await getDb().select({ measurement: researchMeasurements }).from(submissionOwners)
    .innerJoin(researchMeasurements, eq(researchMeasurements.id, submissionOwners.recordId))
    .where(and(eq(submissionOwners.subjectId, subjectId), eq(submissionOwners.recordKind, "measurement"), eq(researchMeasurements.localId, metadata.localId)));
  // Another browser of the same account has its own contributor ID, so that one is not compared.
  return rows.map(row => row.measurement).find(row => contents(JSON.parse(row.files)) === contents(files)
    && Object.entries(metadata).every(([key, value]) => key === "contributorId" || row[key as keyof typeof row] === value))?.id;
}

/** Counts the bytes for the account and the address, both only as an HMAC. An upload that does not fit in both is counted for neither. */
async function withinDailyLimit(request: Request, subjectId: string, bytes: number) {
  const secret = new TextEncoder().encode((env as unknown as Record<string, string>).ABUSE_RATE_SECRET);
  const hmac = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const day = 86_400_000, bucket = Math.floor(Date.now() / day);
  const rows = await Promise.all([`account\0${subjectId}`, `address\0${request.headers.get("CF-Connecting-IP")}`].map(async who => {
    const digest = new Uint8Array(await crypto.subtle.sign("HMAC", hmac, new TextEncoder().encode("measurement-files\0" + who)));
    return ["measurement-files:" + Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join(""), bucket, bytes, (bucket + 1) * day];
  }));
  const { results } = await env.DB!.prepare(`
    INSERT INTO public_write_limits (key, window_start, count, expires_at)
    SELECT * FROM (VALUES (?, ?, ?, ?), (?, ?, ?, ?))
    WHERE NOT EXISTS (SELECT 1 FROM public_write_limits WHERE key IN (?, ?) AND window_start = ? AND count + ? > ?)
    ON CONFLICT(key) DO UPDATE SET count = CASE WHEN window_start = excluded.window_start THEN count + excluded.count ELSE excluded.count END, window_start = excluded.window_start, expires_at = excluded.expires_at
    RETURNING key`).bind(...rows.flat(), rows[0][0], rows[1][0], bucket, bytes, DAILY_FILE_BYTES).all();
  return results.length === rows.length;
}

export async function POST(request: Request) {
  try {
    const ownership = await submissionContext("measurement");
    if (request.headers.get("origin") !== new URL(request.url).origin)
      throw new RequestInputError("Invalid origin.", 403);
    const limited = await publicWriteGate(request);
    if (limited) return limited;
    const contentType = request.headers.get("content-type") || "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data;"))
      throw new RequestInputError("Expected a measurement upload.", 415);
    const bytes = await readRequestBytes(request, 12_100_000);
    let form: FormData;
    try { form = await new Response(bytes as Uint8Array<ArrayBuffer>, { headers: { "Content-Type": contentType } }).formData(); }
    catch { throw new RequestInputError("Invalid measurement upload.", 400); }
    if (form.get("voteDataNoticeVersion") !== VOTE_DATA_NOTICE_VERSION || form.get("rights") !== "yes")
      throw new RequestInputError("Review the data notice and confirm permission to contribute these files.", 403);
    const field = (name: string, max: number, required = false) => {
      const value = form.get(name);
      if (value !== null && typeof value !== "string") throw new RequestInputError(`Invalid ${name}.`, 400);
      const text = (value || "").trim();
      if (text.length > max || (required && !text)) throw new RequestInputError(`Invalid ${name}.`, 400);
      return text;
    };
    const contributorId = field("contributorId", 36, true), localId = field("localId", 36, true);
    const type = field("type", 2, true);
    if (!uuid.test(contributorId) || !uuid.test(localId) || !["ie", "oe"].includes(type))
      throw new RequestInputError("Invalid measurement identity or type.", 400);
    const nozzle = field("nozzleDiameterMm", 16);
    const nozzleDiameterMm = nozzle ? Number(nozzle) : null;
    if (nozzleDiameterMm !== null && (!Number.isFinite(nozzleDiameterMm) || nozzleDiameterMm < 0.1 || nozzleDiameterMm > 30))
      throw new RequestInputError("Invalid nozzle diameter.", 400);
    const metadata = {
      contributorId, localId, type, name: field("name", 80, true), device: field("device", 120, true), rig: field("rig", 120, true),
      fit: field("fit", 120), notes: field("notes", 500), source: field("source", 500), driverType: field("driverType", 80) || null, nozzleDiameterMm,
    };
    if (type !== "oe" && isOverEarOnlyRig(metadata.rig)) throw new RequestInputError(OVER_EAR_ONLY_RIG, 400);
    const files: MeasurementFileRecord[] = [];
    const chunks: { kind: string; chunkIndex: number; base64: string }[] = [];
    for (const [key, kind] of [["file", "single"], ["leftFile", "left"], ["rightFile", "right"]] as const) {
      if (form.getAll(key).length > 1) throw new RequestInputError("Duplicate measurement attachment.", 400);
      const file = form.get(key);
      if (file === null || (file instanceof File && !file.size)) continue;
      if (!(file instanceof File) || !/\.(csv|txt)$/i.test(file.name))
        throw new RequestInputError("Use original CSV or TXT measurement files.", 400);
      if (file.size > MEASUREMENT_FILE_LIMIT) throw new RequestInputError("Measurement file exceeds 4 MB.", 413);
      const original = new Uint8Array(await file.arrayBuffer());
      let points: number;
      try { points = parseCurve(decodeText(original), false).length; }
      catch { throw new RequestInputError("Each attachment must be a text file with at least 10 valid frequency/gain rows.", 400); }
      const encoded = encodeMeasurementChunks(original);
      const name = file.name.replace(/[\x00-\x1f\x7f/\\]/g, "_").slice(-180);
      files.push({ kind, name, points, bytes: original.length, sha256: await measurementFileHash(original), chunks: encoded.length });
      chunks.push(...encoded.map((base64, chunkIndex) => ({ kind, chunkIndex, base64 })));
    }
    if (!files.length) throw new RequestInputError("Attach an original response file.", 400);
    const existing = await storedBefore(ownership.subjectId, metadata, files);
    if (existing) return Response.json({ id: existing }, { headers: privateHeaders });
    if (!await withinDailyLimit(request, ownership.subjectId, files.reduce((sum, file) => sum + file.bytes, 0)))
      throw new RequestInputError("The daily limit for contributed files is reached. Try again tomorrow.", 429);
    const id = crypto.randomUUID(), db = getDb();
    // Atomic metadata + at most 24 chunk rows, retaining the exact uploaded bytes.
    await db.batch([
      ownership.record(id),
      db.insert(researchMeasurements).values({ id, ...metadata, files: JSON.stringify(files), createdAt: Date.now() }),
      ...chunks.map(chunk => db.insert(researchMeasurementChunks).values({ measurementId: id, ...chunk })),
    ]);
    return Response.json({ id }, { status: 201, headers: privateHeaders });
  } catch (error) {
    const invalid = requestInputResponse(error);
    if (invalid) { invalid.headers.set("Cache-Control", "private, no-store"); return invalid; }
    return Response.json({ error: "Contributions are unavailable right now. Try again later." }, { status: 503, headers: privateHeaders });
  }
}
