import { requireParticipantSubject, isTestSubject } from "@/lib/admin-contributions";
import { COMMUNITY_NOTICE_VERSION } from "@/lib/community-notice";
// Saving the same choice under the same notice keeps its consent token, so an unrelated data-choices save
// can't end an open reference block. Turning sharing off or on, or a new notice, issues a new token.
export function communityPermissionStatement(db: D1Database, subject: string, enabled: boolean) {
    if (enabled)
        requireParticipantSubject(subject);
    return db.prepare(
      "INSERT INTO community_personal_permissions(subject_id,enabled,notice_version,consent_token,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(subject_id) DO UPDATE SET enabled=excluded.enabled,notice_version=excluded.notice_version,consent_token=CASE WHEN community_personal_permissions.enabled=excluded.enabled AND community_personal_permissions.notice_version=excluded.notice_version THEN community_personal_permissions.consent_token ELSE excluded.consent_token END,updated_at=excluded.updated_at"
    )
        .bind(subject, enabled ? 1 : 0, COMMUNITY_NOTICE_VERSION, crypto.randomUUID(), Date.now());
}
type CommunityPermissionRow = { enabled: number; notice_version: string; consent_token: string };
// The query and its reading are separate so a route can send it in one batch with its other queries.
export function communityPermissionQuery(db: D1Database, subject: string) {
    return db.prepare("SELECT enabled,notice_version,consent_token FROM community_personal_permissions WHERE subject_id=?").bind(subject);
}
export async function communityPermission(db: D1Database, subject: string, participating: boolean) {
    const row = isTestSubject(subject) ? null : await communityPermissionQuery(db, subject).first<CommunityPermissionRow>();
    return readCommunityPermission(row, subject, participating);
}
export function readCommunityPermission(row: CommunityPermissionRow | null, subject: string, participating: boolean) {
    if (isTestSubject(subject))
        return { enabled: false, token: null, testOnly: true };
    const enabled = participating && row?.enabled === 1 && row.notice_version === COMMUNITY_NOTICE_VERSION;
    return { enabled, token: enabled ? row.consent_token : null, testOnly: false };
}
