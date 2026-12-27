import {env} from 'cloudflare:workers';
import {companionAccess,companionKey,disconnectLinks} from '@/lib/companion-access';
import {history} from '@/lib/companion-backups';
import {saveLibraryEntry} from '@/lib/companion-save';
import {readJsonObject} from '@/lib/request-json';
import {readAccountSync} from '@/lib/account-sync-state';
import {segmentedHead} from '@/lib/account-sync-segments';
import {digest} from '@/lib/device-sync.mjs';
import {profileFailure,profileHeaders} from '@/lib/profile-api';
import {RequestInputError} from '@/lib/request-json';
import {phoneEqText} from '@/lib/phone-eq-text';
import {PERSONAL_KEY} from '@/lib/personal-shootout';
import {companionPersonalRankings} from '@/lib/companion-personal-ranks';

import type {PeqFilter} from '@/lib/autoeq';
import type {LibraryEq} from '@/lib/music-library-eq';
import type {ChannelMatch} from '@/lib/channel-balance';
import type {HeadphoneMeasurement} from '@/lib/measurement';

const keys=['target-lab-library-eqs-v1','target-lab-measurements'] as const;
const denied=()=>new RequestInputError('Link your companion from an approved browser with Sync enabled.',403);
function reply(data:unknown){return Response.json(data,{headers:{...profileHeaders,Vary:'Authorization'}});}
/** PhoneEQ gets finished text with the website's gain. An EQ it cannot play keeps its place in the list, with no text. */
function phonePreset({name,filters,preamp,channelMatch}:LibraryEq){
  const eq={name,filters,preamp};
  if(channelMatch)try{return {text:phoneEqText({...eq,match:channelMatch}),channelMatch:true};}catch{/* The main EQ still plays without its match. */}
  try{return {text:phoneEqText(eq),channelMatch:false,...(channelMatch && {matchOmitted:true})};}catch{return {text:null};}
}
export async function DELETE(request:Request){try{
  await disconnectLinks(env.DB!,'challenge=?',[await companionKey(request)]);
  return reply({ok:true});
}catch(e){return profileFailure(e);}}
export async function GET(request:Request){try{
  const db=env.DB!,challenge=await companionKey(request);
  const account=await companionAccess(db,challenge);
  if(!account){
    // A refusal reserves the challenge until its link expires, without a usable session. A disconnected link's marker is an ordinary refusal.
    const cancelled=await db.prepare("SELECT 1 AS cancelled FROM companion_library_grants WHERE challenge=? AND session_hash='' AND access_hash='cancel' AND expires_at>?")
      .bind(challenge,Date.now()).first<{cancelled:number}>();
    if(cancelled)return Response.json({decision:'cancel'},{status:410,headers:{...profileHeaders,Vary:'Authorization'}});
    throw denied();
  }
  const writable=!!account.writable;
  const url=new URL(request.url);
  const personal=url.searchParams.get('view')==='personal-ranks';
  // A PhoneEQ link reads saved EQs and nothing else.
  const phoneEq=!!account.phoneEq;
  if(phoneEq && (personal || url.searchParams.has('history')))throw denied();
  if(personal && !account.personalRanks)return reply({personalRankings:[],requiresApproval:true});
  if(url.searchParams.has('history')){
    if(!writable)throw denied();
    const offset=Number(url.searchParams.get('history'));if(!Number.isSafeInteger(offset)||offset<0)throw new RequestInputError('Invalid history offset.',400);
    const rows=await history(db,account.subject_id,offset);return reply({history:rows.slice(0,15),next:rows.length>15?offset+15:null});
  }
  const row=await readAccountSync(db,{...account,protectedAccount:!!account.slug},writable);
  if(personal && !row?.initialized)return reply({personalRankings:[]});
  const params=url.searchParams;
  // An app that already holds this revision needs no library download.
  if(!personal && row && params.get('known')===`${row.epoch}.${row.revision}`)return reply({unchanged:true,epoch:row.epoch,revision:row.revision,...(phoneEq && {app:'phone-eq'})});
  if(!row?.initialized)return reply({eqs:[],...(phoneEq ? {app:'phone-eq'} : {measurements:[],writable}),epoch:row?.epoch,revision:row?.revision,...(phoneEq && {next:null})});
  const offset=personal?0:Number(params.get('offset')||0),limit=personal?8:2;
  if(!Number.isSafeInteger(offset)||offset<0)throw new RequestInputError('Invalid page.',400);
  if(offset && (params.get('epoch')!==row.epoch || params.get('revision')!==String(row.revision)))
    throw new RequestInputError('Your collection changed. Refresh again.',409);
  const head=segmentedHead(row.payload);
  let more=false;
  const version=head?await db.prepare('SELECT manifest FROM account_sync_versions WHERE id=? AND subject_id=? AND committed_at IS NOT NULL')
      .bind(head.version,account.subject_id).first<{manifest:string}>():null;
  if(head && !version)throw new Error('Unavailable collection');
  const manifest=version?JSON.parse(version.manifest):null, legacy=!head?JSON.parse(row.payload):null;
  // New tournaments are stored last, so this view reads from the end. One that was started long ago and continued
  // only recently can be missing.
  async function selected(key:typeof keys[number] | typeof PERSONAL_KEY){
    if(!head){
      const entries=JSON.parse(legacy[key]||'[]');if(personal)return entries.slice(-limit);more ||= entries.length>offset+limit;
      return entries.slice(offset,offset+limit);
    }
    const section=manifest[key];if(!section)return [];
    const entries=(await db.prepare(`SELECT e.entry_index,e.part_count,e.content_hash FROM account_sync_entries e
      JOIN account_sync_versions v ON v.id=e.version_id AND v.subject_id=? AND v.committed_at IS NOT NULL
      WHERE e.version_id=? AND e.storage_key=? ORDER BY e.entry_index ${personal?'DESC':''} LIMIT ? OFFSET ?`)
      .bind(account!.subject_id,section.version,key,limit+1,offset).all<{entry_index:number;part_count:number;content_hash:string}>()).results;
    more ||= entries.length>limit;
    const items=[];
    for(const e of entries.slice(0,limit)){
      const parts=(await db.prepare(`SELECT p.part_index,p.payload FROM account_sync_parts p WHERE p.version_id=? AND p.storage_key=? AND p.entry_index=? ORDER BY p.part_index`)
        .bind(section.version,key,e.entry_index).all<{part_index:number;payload:string}>()).results;
      if(parts.length!==e.part_count||parts.some((p,i)=>p.part_index!==i))throw new Error('Incomplete collection entry');
      const item=JSON.parse(parts.map(p=>p.payload).join(''));
      if(await digest(item)!==e.content_hash)throw new Error('Invalid collection entry');
      items.push(item);
    }
    return items;
  }
  async function verifyFresh(){
    const fresh=await readAccountSync(db,{...account!,protectedAccount:!!account!.slug});
    if(fresh?.epoch!==row!.epoch || fresh.revision!==row!.revision || fresh.payload!==row!.payload)
      throw new RequestInputError('Your account changed during refresh. Try again.',409);
    if(personal && !(await companionAccess(db,challenge))?.personalRanks)throw denied();
  }
  if(personal){
    const personalRankings=companionPersonalRankings(await selected(PERSONAL_KEY));
    await verifyFresh();
    return reply({personalRankings});
  }
  if(phoneEq){
    const eqs=(await selected(keys[0])).map((e:LibraryEq)=>({id:e.id,name:e.name,updatedAt:e.updatedAt??e.createdAt,...phonePreset(e)}));
    await verifyFresh();
    return reply({app:'phone-eq',eqs,epoch:row.epoch,revision:row.revision,next:more?offset+limit:null});
  }
  // Expose audio data only. Keep notes, research IDs, votes and listening history outside this response.
  const filters=(rows:PeqFilter[])=>rows.map(({type,hz,gain,q})=>({type,hz,gain,q}));
  const match=(m:ChannelMatch | undefined)=>m && ({leftPoints:m.leftPoints,rightPoints:m.rightPoints,leftLevelDb:m.leftLevelDb,rightLevelDb:m.rightLevelDb,
    channelMatchMode:m.channelMatchMode,channelMatchPreset:m.channelMatchPreset && {channels:m.channelMatchPreset.channels.map(c=>({preampDb:c.preampDb,filters:filters(c.filters)}))}});
  // YYEQ 5K asks for PhoneEQ text only when it offers Open in PhoneEQ. Older versions never ask.
  const withPhoneEq=params.get('include')==='phone-eq';
  const eqs=(await selected(keys[0])).map((e:LibraryEq)=>({...(withPhoneEq && {phoneEq:phonePreset(e)}),id:e.id,name:e.name,filters:filters(e.filters),preamp:e.preamp,measurementId:e.measurementId,
    target:e.target && {name:e.target.name,points:e.target.points},channelMatch:match(e.channelMatch)}));
  const measurements=(await selected(keys[1])).map((m:HeadphoneMeasurement)=>({id:m.id,name:m.name,device:m.device,type:m.type,points:m.points,...match(m)}));
  await verifyFresh();
  return reply({eqs,measurements,writable,epoch:row.epoch,revision:row.revision,next:more?offset+limit:null});
}catch(e){return profileFailure(e);}}

export async function POST(request:Request){try{
  const db=env.DB!,challenge=await companionKey(request),account=await companionAccess(db,challenge);
  if(!account?.writable)throw new RequestInputError('Link again to approve library edits.',403);
  const body=await readJsonObject(request,450000);
  await saveLibraryEntry(db,{...account,deviceSyncEnabled:true,protectedAccount:!!account.slug},challenge,body);
  return reply({ok:true});
}catch(e){return profileFailure(e);}}
