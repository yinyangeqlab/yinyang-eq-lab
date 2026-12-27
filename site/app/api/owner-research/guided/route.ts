import { env } from "cloudflare:workers";
import { ownerAccessResponse } from "@/lib/owner-access";
import { parseGuidedResearchRecord } from "@/lib/guided-research";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

const integer = (value: string | null) => value && /^\d+$/.test(value) ? Number(value) : null;

/** Shared Guided tuning sessions for the owner research page, newest first. `limit` asks for one page, `beforeAt` and `beforeId` for the next. Read only. */
export async function GET(request: Request) {
  const denied = await ownerAccessResponse(request);
  if (denied) return denied;
  const params = new URL(request.url).searchParams, limit = integer(params.get("limit"));
  const beforeAt = integer(params.get("beforeAt")), beforeId = params.get("beforeId") ?? "";
  if (params.has("limit") && (!limit || limit > 500) || params.has("beforeAt") && (beforeAt === null || !/^[a-f0-9-]{36}$/i.test(beforeId)))
    return Response.json({ error: "Invalid page of Guided tuning sessions." }, { status: 400, headers });
  try {
    const [sessions, totals] = await Promise.all([
      env.DB!.prepare(`SELECT s.id,s.protocol,s.notice_version,s.start_label,s.record,s.created_at,s.updated_at,o.subject_id,n.nickname
        FROM guided_tuning_sessions s
        LEFT JOIN submission_owners o ON o.record_kind='guided' AND o.record_id=s.id
        LEFT JOIN listener_nicknames n ON n.subject_id=o.subject_id
        ${beforeAt === null ? "" : "WHERE s.updated_at<? OR (s.updated_at=? AND s.id>?)"}
        ORDER BY s.updated_at DESC,s.id${limit ? " LIMIT ?" : ""}`)
        .bind(...(beforeAt === null ? [] : [beforeAt, beforeAt, beforeId]), ...(limit ? [limit + 1] : []))
        .all<{ id: string; protocol: string; notice_version: string; start_label: string; record: string; created_at: number; updated_at: number; subject_id: string | null; nickname: string | null }>(),
      env.DB!.prepare("SELECT day,deleted_count FROM guided_tuning_deletion_totals ORDER BY day DESC").all<{ day: string; deleted_count: number }>(),
    ]);
    const rows = limit ? sessions.results.slice(0, limit) : sessions.results, last = rows.at(-1);
    return Response.json({
      sessions: rows.map(row => {
        let record = null;
        try { record = parseGuidedResearchRecord(JSON.parse(row.record)); } catch {}
        return {
          id: row.id, protocol: row.protocol, noticeVersion: row.notice_version, startLabel: row.start_label,
          createdAt: row.created_at, updatedAt: row.updated_at, accountId: row.subject_id, listenerNickname: row.nickname,
          record, raw: record ? null : row.record,
        };
      }),
      next: last && rows.length < sessions.results.length ? { beforeAt: last.updated_at, beforeId: last.id } : null,
      deletionTotals: totals.results.map(row => ({ day: row.day, deletedCount: row.deleted_count })),
    }, { headers });
  } catch {
    return Response.json({ error: "Guided tuning sessions could not be loaded. Try again." }, { status: 500, headers });
  }
}
