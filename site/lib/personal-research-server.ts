import { requireParticipantSubject, isTestSubject } from "@/lib/admin-contributions";
import { PERSONAL_RESEARCH_NOTICE_VERSION } from "@/lib/personal-research-notice";
// A save that leaves Personal research on under the same notice keeps the consent token and time, so saving the
// data choices editor can't cut off an open Personal test. Turning it on or off, or a new notice, issues a new token
// as before. The row is still written, so the participation guard runs on every save. The check reads the row as it
// is when the write lands, not when the request started.
const STAYS_ON = "personal_research_permissions.enabled=1 AND excluded.enabled=1 AND personal_research_permissions.notice_version=excluded.notice_version";
export function personalPermissionStatement(db: D1Database, subject: string, enabled: boolean) {
  if (enabled) requireParticipantSubject(subject);
  return db.prepare(
    `INSERT INTO personal_research_permissions(subject_id,enabled,notice_version,consent_token,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(subject_id) DO UPDATE SET enabled=excluded.enabled,notice_version=excluded.notice_version,consent_token=CASE WHEN ${STAYS_ON} THEN personal_research_permissions.consent_token ELSE excluded.consent_token END,updated_at=CASE WHEN ${STAYS_ON} THEN personal_research_permissions.updated_at ELSE excluded.updated_at END`
  )
    .bind(subject,enabled?1:0,PERSONAL_RESEARCH_NOTICE_VERSION,crypto.randomUUID(),Date.now());
}
type PersonalPermissionRow = {enabled:number;notice_version:string;consent_token:string};
// The query and its reading are separate so a route can send it in one batch with its other queries.
export function personalPermissionQuery(db: D1Database, subject: string) {
  return db.prepare("SELECT enabled,notice_version,consent_token FROM personal_research_permissions WHERE subject_id=?").bind(subject);
}
export async function personalPermission(db: D1Database, subject: string, participating: boolean) {
  const row=isTestSubject(subject)?null:await personalPermissionQuery(db,subject).first<PersonalPermissionRow>();
  return readPersonalPermission(row,subject,participating);
}
export function readPersonalPermission(row: PersonalPermissionRow | null, subject: string, participating: boolean) {
  if (isTestSubject(subject)) return {enabled:false,token:null,testOnly:true};
  const enabled=participating&&row?.enabled===1&&row.notice_version===PERSONAL_RESEARCH_NOTICE_VERSION;
  return {enabled,token:enabled?row.consent_token:null,testOnly:false};
}
