import {storedAccountDigest} from '@/lib/account-sync-segments';
import {deviceSyncStatus,type DeviceStatus} from '@/lib/device-sync.mjs';
import {readAccountSync,type SyncAccount} from '@/lib/account-sync-state';
import {accountConsent} from '@/lib/account-consent';
export type AccountDevice={
  id:string;
  label:string;
  notes:string;
  browserName:string;
  syncEnabled:boolean;
  current:boolean;
  active:boolean;
  checkedAt:number|null;
  status:DeviceStatus
};
export async function accountDevices(db:D1Database,profile:SyncAccount & {invite_id:string},deviceId?:string){
 const sync=await readAccountSync(db,profile);
 const consent=await accountConsent(db,profile.subject_id),current={
   epoch:sync?.epoch||'',
   revision:sync?.revision||0,
   dataDigest:await storedAccountDigest(db,profile,sync),
   consentStamp:consent.stamp
 };
 const rows=await db.prepare(
   'SELECT s.id,s.label,s.browser_name,s.sync_enabled,d.expires_at,a.subject_id AS data_subject,s.notes,s.epoch,s.revision,s.data_digest,s.consent_stamp,s.state,s.checked_at FROM private_tester_devices d JOIN account_device_status s ON s.session_hash=d.session_hash LEFT JOIN privacy_sessions a ON a.token_hash=d.data_token_hash AND a.expires_at>unixepoch()*1000 WHERE d.invite_id=? ORDER BY d.created_at,s.id'
 )
   .bind(
   profile.invite_id
 )
   .all<{
     id:string;
     label:string;
     browser_name:string;
     sync_enabled:number;
     expires_at:number|null;
     data_subject:string|null;
     notes:string|null;
     epoch:string|null;
     revision:number|null;
     data_digest:string|null;
     consent_stamp:string|null;
     state:string|null;
     checked_at:number|null
   }>();
 const now=Date.now(),devices:AccountDevice[]=rows.results.map(row=>{
   const active=!!row.expires_at&&row.expires_at*1000>now;
   return{
     id:row.id,
     label:row.label,
     notes:row.notes||'',
     browserName:row.browser_name,
     syncEnabled:row.sync_enabled===1,
     active,
     current:row.id===deviceId,
     checkedAt:row.checked_at,
     status:!active
       ?'expired'
       :!consent.syncEnabled||row.sync_enabled!==1
         ?'paused'
         :row.data_subject==='owner'
           ?'paused'
           :row.data_subject!==profile.subject_id
             ?'unconfirmed'
             :sync?.initialized
               ?deviceSyncStatus(
                 {
                   active,
                   checkedAt:row.checked_at,
                   state:row.state,
                   epoch:row.epoch,
                   revision:row.revision,
                   dataDigest:row.data_digest,
                   consentStamp:row.consent_stamp
                 },
                 current,
                 now
               )
               :'unconfirmed'
   };
 });
 const active=devices.filter(device=>device.active);
   return {
     devices,
     protectedAccount:profile.protectedAccount,
     syncEnabled:consent.syncEnabled,
     allConfirmed:consent.syncEnabled&&active.length>0&&active.every(device=>device.status==='synced'),
     revision:current.revision,
     consent,
     checkedAt:now
   };
}
