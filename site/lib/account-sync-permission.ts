import {ACCOUNT_SYNC_NOTICE_VERSION} from '@/lib/account-sync-notice.mjs';
export async function accountSyncPermission(db:D1Database,subject:string){
  const row=await db.prepare(
    'SELECT enabled,notice_version,consent_source,agreed_at,updated_at FROM account_sync_permissions WHERE subject_id=?'
  )
    .bind(
    subject
  )
    .first<{enabled:number;notice_version:string;consent_source:string;agreed_at:number|null;updated_at:number}>();
  return {enabled:row?.enabled===1&&row.notice_version===ACCOUNT_SYNC_NOTICE_VERSION,row};
}
export function accountSyncPermissionStatement(db:D1Database,subject:string,enabled:boolean){
  return db.prepare(
    "INSERT INTO account_sync_permissions(subject_id,enabled,notice_version,consent_source,agreed_at,updated_at) VALUES(?,?,?,'current-data-form',?,?) ON CONFLICT(subject_id) DO UPDATE SET enabled=excluded.enabled,notice_version=excluded.notice_version,consent_source=excluded.consent_source,agreed_at=CASE WHEN excluded.enabled=1 THEN excluded.agreed_at ELSE account_sync_permissions.agreed_at END,updated_at=excluded.updated_at"
  )
    .bind(
    subject,
    enabled?1:0,
    ACCOUNT_SYNC_NOTICE_VERSION,
    enabled?Date.now():null,
    Date.now()
  );
}
