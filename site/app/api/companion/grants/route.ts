import {env} from 'cloudflare:workers';
import {accountSyncIdentity} from '@/lib/account-sync-identity';
import {PHONE_EQ_GRANT,clearExpiredLinks,companionLinkId,disconnectLinks} from '@/lib/companion-access';
import {accountSyncPermission} from '@/lib/account-sync-permission';
import {profileOrigin} from '@/lib/yinyangeq-account';
import {profileFailure,profileHeaders} from '@/lib/profile-api';
import {readJsonObject,RequestInputError} from '@/lib/request-json';
import {readSyncId} from '@/lib/sync-recovery-store';

const PAGE=100;
type LinkRow={challenge:string;app:'phone-eq'|'qudelix';name:string;linked_at:number;browser:string;reachable:number};
const links=(subject:string)=>env.DB!.prepare(`SELECT g.challenge,CASE WHEN g.expires_at=${PHONE_EQ_GRANT} THEN 'phone-eq' ELSE 'qudelix' END AS app,
    g.name,g.linked_at,s.label AS browser,s.sync_enabled=1 AND s.session_hash=g.access_hash AS reachable
  FROM companion_library_grants g JOIN account_device_status s ON s.id=g.device_id
  WHERE g.subject_id=? AND g.session_hash!='' AND (g.expires_at IN (0,${PHONE_EQ_GRANT}) OR g.expires_at>?)
  ORDER BY g.linked_at DESC,g.rowid DESC`).bind(subject,Date.now()).all<LinkRow>();
const phoneName=(raw:unknown)=>{
  if(raw===undefined)return '';
  if(typeof raw!=='string'||raw.trim().length>40||/[\p{Cc}\p{Cf}]/u.test(raw))throw new RequestInputError('Use a phone name of up to 40 characters.',400);
  return raw.trim();
};

/** Every phone linked to this account, newest first, whichever browser approved it. No credential or challenge leaves the server. */
export async function GET(request:Request) {
  try {
    const account=await accountSyncIdentity(request);
    const {enabled}=await accountSyncPermission(env.DB!,account.subject_id);
    const rows=(await links(account.subject_id)).results;
    const linked=await Promise.all(rows.slice(0,PAGE).map(async row=>({id:await companionLinkId(row.challenge),app:row.app,name:row.name,
      linkedAt:row.linked_at||null,browser:row.browser,active:!!(enabled && row.reachable)})));
    return Response.json({linked,more:rows.length>PAGE,syncing:!!(enabled && account.deviceSyncEnabled)},{headers:profileHeaders});
  } catch(e){return profileFailure(e);}
}

// Only an approved browser can issue a grant. The secret never leaves the phone during approval.
export async function POST(request:Request) {
  try {
    profileOrigin(request);
    const account=await accountSyncIdentity(request), body=await readJsonObject(request,1024);
    if(body.action==='disconnect'){
      await disconnectLinks(env.DB!,'subject_id=? AND device_id=?',[account.subject_id,account.deviceId]);
    } else if(body.action==='disconnect-phone'){
      // Any of the account's browsers may remove any of its phones, even while Sync is paused. Another account's link looks the same as a removed one.
      let challenge;
      for(const row of (await links(account.subject_id)).results)if(await companionLinkId(row.challenge)===body.id){challenge=row.challenge;break;}
      if(!challenge || !await disconnectLinks(env.DB!,'challenge=? AND subject_id=?',[challenge,account.subject_id]))throw new RequestInputError('This phone is no longer linked.',404);
    } else {
      const challenge=String(body.challenge||''), issued=Number(body.issued);
      const rejected = body.action==='wrong-code' || body.action==='cancel';
      if((body.action!=='approve' && !rejected) || !/^[a-f0-9]{64}$/.test(challenge) || !Number.isSafeInteger(issued) || issued>Date.now()+60000 || Date.now()-issued>600000)
        throw new RequestInputError('Open a fresh link from your companion.',400);
      const name=rejected ? '' : phoneName(body.name);
      if(!rejected && (!account.deviceSyncEnabled || !(await accountSyncPermission(env.DB!,account.subject_id)).enabled))
        throw new RequestInputError('Enable account and browser sync before linking.',403);
      if(!rejected && body.syncId !== undefined){
        const matches=await env.DB!.prepare('SELECT 1 FROM sync_recovery_accounts WHERE sync_id=? AND subject_id=? AND invite_id=?')
          .bind(readSyncId(body.syncId),account.subject_id,account.invite_id).first();
        if(!matches)throw new RequestInputError('This browser is signed into a different Sync account. Check the Sync ID before approving.',403);
      }
      await clearExpiredLinks(env.DB!).run();
      const personalRanks=!rejected && body.access==='edit-library-ranks-v2';
      const phoneEq=!rejected && body.access==='read-eqs-v1';
      const durable=personalRanks || body.access==='edit-library-v1';
      const inserted=await env.DB!.prepare(`INSERT OR IGNORE INTO companion_library_grants(challenge,subject_id,access_hash,session_hash,device_id,expires_at,personal_ranks,name,linked_at)
        VALUES(?,?,?,?,?,?,?,?,?)`).bind(challenge,account.subject_id,rejected ? 'cancel' : account.syncAccess,rejected ? '' : account.syncSession,account.deviceId,
        rejected ? issued+600000 : phoneEq ? PHONE_EQ_GRANT : durable ? 0 : Date.now()+30*86400000,Number(personalRanks),name,rejected ? 0 : Date.now()).run();
      if(!inserted.meta.changes)throw new RequestInputError('This link has already been used. Start again on your phone.',409);
    }
    return Response.json({ok:true},{headers:profileHeaders});
  } catch(e){return profileFailure(e);}
}
