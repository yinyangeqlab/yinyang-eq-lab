import {ACCOUNT_SYNC_NOTICE_VERSION} from '@/lib/account-sync-notice.mjs';
type AccountSyncRow={enabled:number;notice_version:string;consent_source:string;agreed_at:number|null;updated_at:number};
// The query and its reading are separate so a route can send it in one batch with its other queries.
export function accountSyncPermissionQuery(db:D1Database,subject:string){
  return db.prepare(
    'SELECT enabled,notice_version,consent_source,agreed_at,updated_at FROM account_sync_permissions WHERE subject_id=?'
  ).bind(subject);
}
export function readAccountSyncPermission(row:AccountSyncRow|null){
  return {enabled:row?.enabled===1&&row.notice_version===ACCOUNT_SYNC_NOTICE_VERSION,row};
}
export async function accountSyncPermission(db:D1Database,subject:string){
  return readAccountSyncPermission(await accountSyncPermissionQuery(db,subject).first<AccountSyncRow>());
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
