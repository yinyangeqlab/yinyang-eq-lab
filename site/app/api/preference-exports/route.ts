import { submissionContext } from "@/lib/submission-ownership";
import { isSourceAutoEqTarget } from "@/lib/autoeq-target-sources";
import { getDb } from "@/db";
import { preferenceExports } from "@/db/schema";
import { isJointMethod, isPeqdbMethod, validExportFitter } from "@/lib/fitter-settings";
import { readJsonObject, requestInputResponse } from "@/lib/request-json";
import { SAVED_EQ_NOTICE_VERSION, coversSavedEqs } from "@/lib/saved-eq-notice";
import { parseSavedEqRecord, savedEqText } from "@/lib/saved-eq-record";
import { env } from "cloudflare:workers";

const kinds = ["original-target", "preference-target", "eq"] as const;
const formats = ["csv", "txt", "equalizerapo", "easyeffects", "qudelix5k"] as const;

type Ownership = Awaited<ReturnType<typeof submissionContext>>;
/** The name and credit of a target everyone can see, or null. Private, imported and unreviewed targets are never recorded. */
async function publicTarget(id: string): Promise<{ name: string; creator: string } | null> {
  if (id === "flat") return { name: "Flat reference", creator: "Reference" };
  if (isSourceAutoEqTarget(id)) return null;
  const row = await env.DB!.prepare("SELECT name,creator FROM targets WHERE id=? AND status='approved'").bind(id).first<{ name: string; creator: string }>();
  return row && { name: row.name.slice(0, 120), creator: row.creator.slice(0, 120) };
}
/** A copy of an EQ saved to My Collection. The agreement must name saved EQs, or the listener said yes when asked once about them. */
async function recordSavedEq(ownership: Ownership, data: Record<string, unknown>) {
  if (!coversSavedEqs(ownership) && data.acknowledged !== true) return Response.json({ error: "Your data agreement does not cover saved EQs. Review it in your data choices." }, { status: 403 });
  if (data.noticeVersion !== SAVED_EQ_NOTICE_VERSION) return Response.json({ error: "This page is out of date. Reload it." }, { status: 400 });
  const record = parseSavedEqRecord(data.record);
  if (!record) return Response.json({ error: "Invalid saved EQ." }, { status: 400 });
  let target = { id: "stock", name: "Headphones as they are", creator: "" };
  if (record.start.mode === "target") {
    const { targetId } = record.start;
    const row = await publicTarget(targetId);
    if (!row) return Response.json({ error: "Only EQs for public targets are recorded." }, { status: 400 });
    target = { id: targetId, ...row };
  }
  const id = crypto.randomUUID();
  const { from, sampleRate, settings, fitter } = record;
  await getDb().batch([getDb().insert(preferenceExports).values({
    id, targetId: target.id, targetName: target.name, targetCreator: target.creator, measurementName: record.headphone, exportKind: "saved-eq", format: "txt",
    filename: "saved-eq.txt", contents: savedEqText(record), settings: JSON.stringify({ ...settings, savedFrom: from, sampleRate, engineVersion: fitter?.engineVersion ?? null, noticeVersion: SAVED_EQ_NOTICE_VERSION }),
    curve: JSON.stringify(record.curve), bands: fitter?.bands ?? record.filters.length, method: fitter?.method ?? null, priority: null, preamp: record.preamp, rms: null,
    filters: JSON.stringify(record.filters), createdAt: Date.now(),
  }), ownership.record(id)]);
  return Response.json({ id }, { status: 201 });
}

export async function POST(request: Request) {
  try {
    const ownership = await submissionContext("export");
    const data = await readJsonObject(request, 180_000);
    if (data.exportKind === "saved-eq") return await recordSavedEq(ownership, data);
    const targetId = String(data.targetId ?? "").trim().slice(0, 120);
    if (isSourceAutoEqTarget(targetId)) return Response.json({ error: "Downloads for AutoEq source curves stay on your device." }, { status: 400 });
    const measurementName = data.measurementName == null ? null : String(data.measurementName).trim().slice(0, 120);
    const exportKind = String(data.exportKind ?? "");
    const format = String(data.format ?? "");
    const filename = String(data.filename ?? "");
    const contents = data.contents;
    const curve = data.curve;
    const settings = data.settings;
    const variant = data.variant;
    if (!targetId || !kinds.includes(exportKind as typeof kinds[number]) || !formats.includes(format as typeof formats[number]) ||
        !/^[a-z0-9][a-z0-9._-]{0,100}\.(?:csv|txt)$/.test(filename) || typeof contents !== "string" || !contents.length || contents.length > 120_000 ||
        !Array.isArray(curve) || curve.length < 2 || curve.length > 2000 || !curve.every(point => Array.isArray(point) && point.length === 2 && point.every(value => typeof value === "number" && Number.isFinite(value))) ||
        !settings || typeof settings !== "object" || Array.isArray(settings) || JSON.stringify(settings).length > 2000 ||
        (exportKind === "eq" && (!measurementName || !variant || typeof variant !== "object" || Array.isArray(variant))) ||
        (exportKind !== "eq" && ((format !== "csv" && format !== "txt") || !filename.endsWith(`.${format}`))))
      return Response.json({ error: "Invalid preference export." }, { status: 400 });

    const fit = variant as Record<string, unknown> | undefined;
    const bands = exportKind === "eq" ? Number(fit?.bands) : null;
    const method = exportKind === "eq" ? String(fit?.method ?? "") : null;
    const priority = exportKind === "eq" ? String(fit?.priority ?? "") : null;
    const preamp = exportKind === "eq" ? Number(fit?.preamp) : null;
    const rms = exportKind === "eq" ? Number(fit?.rms) : null;
    const filters = exportKind === "eq" ? fit?.filters : null;
    if (exportKind === "eq" && (!validExportFitter({ method, bands }) || !["smooth", "close"].includes(priority!) || (isPeqdbMethod(method) || isJointMethod(method)) && priority !== "close" || !Number.isFinite(preamp) || !Number.isFinite(rms) || !Array.isArray(filters) || filters.length < 1 || filters.length > bands! || JSON.stringify(filters).length > 10_000 || preamp! > 0 || rms! < 0 || filters.some(f => !f || typeof f !== "object" || !["PK", "LSC", "HSC"].includes(f.type ?? "PK") || ![f.hz, f.gain, f.q].every(v => typeof v === "number" && Number.isFinite(v)) || f.hz < 20 || f.hz > 20000 || Math.abs(f.gain) > 24 || f.q < .1 || f.q > 20)))
      return Response.json({ error: "Invalid EQ export." }, { status: 400 });

    // The page may still send it. The answer is a success, so the listener's file downloads as usual.
    const target = await publicTarget(targetId);
    if (!target) return Response.json({ recorded: false });

    const db = getDb();
    const id = crypto.randomUUID();
    await db.batch([db.insert(preferenceExports).values({
      id, targetId, targetName: target.name, targetCreator: target.creator, measurementName, exportKind, format, filename, contents,
      settings: JSON.stringify(settings), curve: JSON.stringify(curve), bands, method, priority, preamp, rms,
      filters: filters == null ? null : JSON.stringify(filters), createdAt: Date.now(),
    }), ownership.record(id)]);
    return Response.json({ id }, { status: 201 });
  } catch (error) {
    const inputError = requestInputResponse(error);
    if (inputError) return inputError;
    return Response.json({ error: "Export could not be recorded. Please try again." }, { status: 500 });
  }
}
