import {ACCOUNT_SYNC_NOTICE_VERSION} from './account-sync-notice.mjs';
import {RequestInputError} from './request-json';

// A zero expiry is reserved for the durable library permission. Older, dated grants
// retain the read-only scope and expiry that their owners originally approved.
// PHONE_EQ_GRANT is also durable, but reads saved EQs only. A negative expiry never matches
// editGuard, the expired-link cleanup or a dated grant, so every other path refuses it.
export const PHONE_EQ_GRANT=-1;
const joins=`FROM companion_library_grants g
  JOIN account_device_status ds ON ds.id=g.device_id AND ds.session_hash=g.access_hash
  JOIN private_tester_devices d ON d.session_hash=g.access_hash
  JOIN private_tester_invites i ON i.id=d.invite_id
  JOIN account_sync_permissions consent ON consent.subject_id=g.subject_id
  LEFT JOIN owner_public_profiles o ON o.subject_id=g.subject_id`;
const eligible=`g.challenge=? AND g.session_hash!='' AND ds.sync_enabled=1 AND i.revoked_at IS NULL
  AND consent.enabled=1 AND consent.notice_version=?
  AND (o.slug IS NULL OR EXISTS(SELECT 1 FROM owner_profile_devices p WHERE p.id=ds.id AND p.session_hash=d.session_hash AND p.revoked_at IS NULL))`;
export const editGuard=(challenge:string)=>({sql:`EXISTS(SELECT 1 ${joins} WHERE ${eligible} AND g.expires_at=0)`,args:[challenge,ACCOUNT_SYNC_NOTICE_VERSION]});
export async function companionAccess(db:D1Database,challenge:string){
  const now=Date.now();
  return db.prepare(`SELECT g.subject_id,COALESCE(o.slug,'') AS slug,g.device_id AS deviceId,
    g.expires_at=0 AS writable,g.expires_at=${PHONE_EQ_GRANT} AS phoneEq,g.personal_ranks AS personalRanks,d.invite_id,g.access_hash AS syncAccess,g.session_hash AS syncSession
    ${joins} WHERE ${eligible} AND (g.expires_at IN (0,${PHONE_EQ_GRANT}) OR (g.expires_at>? AND d.expires_at>unixepoch() AND i.session_expires_at>unixepoch()
    AND EXISTS(SELECT 1 FROM privacy_sessions s WHERE s.subject_id=g.subject_id AND s.token_hash=g.session_hash AND s.expires_at>?)))`)
    .bind(challenge,ACCOUNT_SYNC_NOTICE_VERSION,now,now).first<{subject_id:string;slug:string;deviceId:string;writable:number;phoneEq:number;personalRanks:number;invite_id:string;syncAccess:string;syncSession:string}>();
}
export async function companionKey(request:Request){
  const bearer=/^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('Authorization')||'');
  if(!bearer)throw new RequestInputError('A linked companion is required.',403);
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(bearer[1]));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
/** Names one link for its owner. It is derived from the challenge one way, so links made before this had an ID too, and no credential is shown. */
export async function companionLinkId(challenge:string){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('companion-link-id:'+challenge));
  return Array.from(new Uint8Array(bytes).slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');
}

// An approval link works for 10 minutes and may start up to 1 minute ahead of the server's clock. A minute is spare.
const APPROVAL_WINDOW=12*60000;
export const clearExpiredLinks=(db:D1Database)=>db.prepare('DELETE FROM companion_library_grants WHERE expires_at>0 AND expires_at<=?').bind(Date.now());
/** Disconnects the matching links and returns how many. A link that could still be approved leaves a used-up marker, so the same code cannot
 *  bring it back. The marker holds no session or phone name. Links from before link dates were recorded count as recent. */
export async function disconnectLinks(db:D1Database,where:string,args:string[]){
  const now=Date.now(),match=`${where} AND session_hash!=''`;
  const results=await db.batch([
    db.prepare(`UPDATE companion_library_grants SET access_hash='disconnected',session_hash='',name='',linked_at=0,personal_ranks=0,expires_at=?
      WHERE ${match} AND (linked_at=0 OR linked_at>?)`).bind(now+APPROVAL_WINDOW,...args,now-APPROVAL_WINDOW),
    db.prepare(`DELETE FROM companion_library_grants WHERE ${match}`).bind(...args),
    clearExpiredLinks(db),
  ]);
  return results[0].meta.changes+results[1].meta.changes;
}
