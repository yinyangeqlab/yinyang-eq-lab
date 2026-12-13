import { env } from "cloudflare:workers";
import { ownerAccessResponse } from "@/lib/owner-access";
import { parseGuidedResearchRecord } from "@/lib/guided-research";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

/** Shared Guided tuning sessions for the owner research page. Read only. */
export async function GET(request: Request) {
  const denied = await ownerAccessResponse(request);
  if (denied) return denied;
  try {
    const [sessions, totals] = await Promise.all([
      env.DB!.prepare(`SELECT s.id,s.protocol,s.notice_version,s.start_label,s.record,s.created_at,s.updated_at,o.subject_id,n.nickname
        FROM guided_tuning_sessions s
        LEFT JOIN submission_owners o ON o.record_kind='guided' AND o.record_id=s.id
        LEFT JOIN listener_nicknames n ON n.subject_id=o.subject_id
        ORDER BY s.updated_at DESC,s.id`)
        .all<{ id: string; protocol: string; notice_version: string; start_label: string; record: string; created_at: number; updated_at: number; subject_id: string | null; nickname: string | null }>(),
      env.DB!.prepare("SELECT day,deleted_count FROM guided_tuning_deletion_totals ORDER BY day DESC").all<{ day: string; deleted_count: number }>(),
    ]);
    return Response.json({
      sessions: sessions.results.map(row => {
        let record = null;
        try { record = parseGuidedResearchRecord(JSON.parse(row.record)); } catch {}
        return {
          id: row.id, protocol: row.protocol, noticeVersion: row.notice_version, startLabel: row.start_label,
          createdAt: row.created_at, updatedAt: row.updated_at, accountId: row.subject_id, listenerNickname: row.nickname,
          record, raw: record ? null : row.record,
        };
      }),
      deletionTotals: totals.results.map(row => ({ day: row.day, deletedCount: row.deleted_count })),
    }, { headers });
  } catch {
    return Response.json({ error: "Guided tuning sessions could not be loaded. Try again." }, { status: 500, headers });
  }
}
