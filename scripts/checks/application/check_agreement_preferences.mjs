import{accountSyncFixtureDeps}from'../../account-sync-fixture.mjs';
import contributionPolicy from '../../contribution-policy-fixture.mjs';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as requestJson from '../../../site/lib/request-json.ts';
import * as labels from '../../../site/lib/target-labels.ts';
import * as screening from '../../../site/lib/target-name-policy.ts';
import * as nicknames from '../../../site/lib/listener-nickname.ts';
import {ACTIVITY_MONITORING_NOTICE_VERSION} from '../../../site/lib/activity-monitoring.ts';
import {VOTE_DATA_NOTICE_VERSION} from '../../../site/lib/vote-data-notice.ts';
const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
for(const file of readdirSync(new URL('../../../site/drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new URL('../../../site/drizzle/'+file,import.meta.url),'utf8'));
let subject='synthetic-agreement-account';sql.prepare('INSERT INTO privacy_accounts(subject_id) VALUES(?)').run(subject);
const account=()=>sql.prepare('SELECT * FROM privacy_accounts WHERE subject_id=?').get(subject);
let failBatch=false;
class Statement{
 constructor(query,args=[]){this.query=query;this.args=args;}
 bind(...args){return new Statement(this.query,args);}
 async all(){return {results:sql.prepare(this.query).all(...this.args),success:true};}
 async first(){return sql.prepare(this.query).get(...this.args)||null;}
 async run(){if(/^\s*SELECT/i.test(this.query))return this.all();sql.prepare(this.query).run(...this.args);return{success:true};}
}
// holdBatch, when set, receives each batch before it begins, so a test can hold concurrent requests at their write.
let holdBatch=null;
const DB={prepare:query=>new Statement(query),batch:async statements=>{if(holdBatch)await holdBatch(statements);sql.exec('BEGIN');try{const out=[];for(const [i,statement] of statements.entries()){out.push(await statement.run());if(failBatch&&i===0)throw Error('Synthetic transaction failure');}sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const deps={'@/lib/target-name-policy':screening,'@/lib/admin-contributions':contributionPolicy,'@/lib/listener-nickname':nicknames,
 'cloudflare:workers':{env:{DB}},'@/lib/activity-monitoring':{ACTIVITY_MONITORING_NOTICE_VERSION,ACTIVITY_LOG_RETENTION_MS:30*86400000},'@/lib/vote-data-notice':{VOTE_DATA_NOTICE_VERSION},'@/lib/target-labels':labels,'@/lib/request-json':requestJson,
 '@/lib/submission-ownership':{dataIdentity:async()=>{const a=account();return{subjectId:subject,submissionsEnabled:a.submissions_enabled===1&&a.agreement_version===VOTE_DATA_NOTICE_VERSION,shareMusic:a.share_music===1,activityMonitoringEnabled:a.activity_monitoring_enabled===1,activityMonitoringVersion:a.activity_monitoring_version,agreementVersion:a.agreement_version,agreedAt:a.agreed_at};}},
 '@/lib/privacy-erasure':{dataTables:{},eraseData:()=>{throw Error('This preference test must never erase source data');}}
};
// The route's clock steps a second per reading while stepClock is on, so two racing requests stamp different times.
// The Personal permission module reads the same clock.
let stepClock=false,clock=1_800_000_000_000;class RouteDate extends Date{static now(){return stepClock?(clock+=1000):Date.now();}}
const communityNotice={COMMUNITY_NOTICE_VERSION:'community-preferences-2026-10-19-v1'};deps['@/lib/community-notice']=communityNotice;const communityExports={};vm.runInNewContext(ts.transpileModule(readFileSync('site/lib/community-server.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:communityExports,crypto,require:name=>{if(name in deps)return deps[name];throw Error(name);}});deps['@/lib/community-server']=communityExports;
const personalNotice={PERSONAL_RESEARCH_NOTICE_VERSION:'personal-research-2026-10-18-v1'};deps['@/lib/personal-research-notice']=personalNotice;const personalExports={};vm.runInNewContext(ts.transpileModule(readFileSync('site/lib/personal-research-server.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:personalExports,crypto,Date:RouteDate,require:name=>{if(name in deps)return deps[name];throw Error(name);}});deps['@/lib/personal-research-server']=personalExports;
deps['@/lib/legacy-notice']={RETROSPECTIVE_NOTICE_VERSION:'retrospective-2026-10-18-v1'};const studiesExports={};vm.runInNewContext(ts.transpileModule(readFileSync('site/lib/consent-studies.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:studiesExports,require:name=>deps[name]});deps['@/lib/consent-studies']=studiesExports;
Object.assign(deps,accountSyncFixtureDeps(deps));
const context=vm.createContext({exports:{},require:name=>{if(!(name in deps))throw Error('Unexpected dependency '+name);return deps[name];},Response,Request,Headers,URL,Date:RouteDate,crypto,TextEncoder,TextDecoder,Uint8Array});
vm.runInContext(ts.transpileModule(readFileSync(new URL('../../../site/app/api/my-data/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);
const patch=(body,origin='https://fixture.test')=>context.exports.PATCH(new Request('https://fixture.test/api/my-data',{method:'PATCH',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}));
assert.equal((await patch({submissionsEnabled:true,shareMusic:false})).status,400,'Opt-in requires explicit current acknowledgement');
assert.equal((await patch({submissionsEnabled:true,shareMusic:true,acknowledged:true,noticeVersion:VOTE_DATA_NOTICE_VERSION})).status,200);
const receipt=account().agreed_at;
assert.equal((await patch({submissionsEnabled:true,shareMusic:false})).status,200,'Optional sharing can be turned off without agreeing again');
assert.equal(account().submissions_enabled,1);assert.equal(account().share_music,0);assert.equal(account().agreed_at,receipt);
assert.equal((await patch({submissionsEnabled:false,shareMusic:true})).status,200,'Withdrawal is savable even when incoming music flag is true');
assert.equal(account().submissions_enabled,0);assert.equal(account().share_music,0);assert.ok(account().withdrawn_at);
assert.equal((await context.exports.GET()).status,200,'Data management remains available after opting out');
assert.equal((await patch({submissionsEnabled:true,shareMusic:false,acknowledged:true,noticeVersion:'old-notice'})).status,400);
assert.equal((await patch({submissionsEnabled:true,shareMusic:false,acknowledged:true,noticeVersion:VOTE_DATA_NOTICE_VERSION})).status,200,'Explicit current opt-in can reactivate participation');
failBatch=true;assert.equal((await patch({submissionsEnabled:false,shareMusic:false})).status,503);assert.equal(account().submissions_enabled,1,'Failed withdrawal transaction rolls back saved settings');failBatch=false;
assert.equal((await patch({submissionsEnabled:false,shareMusic:false},'https://attacker.test')).status,403);assert.equal(account().submissions_enabled,1);
assert.equal((await patch({submissionsEnabled:false,shareMusic:false})).status,200);
const combined={submissionsEnabled:true,shareMusic:false,nickname:"  Consent Owl  ",activityMonitoringEnabled:true,acknowledged:true,noticeVersion:VOTE_DATA_NOTICE_VERSION,activityMonitoringAcknowledged:true,activityMonitoringNoticeVersion:ACTIVITY_MONITORING_NOTICE_VERSION};
assert.equal((await patch(combined)).status,200);
let saved=await(await context.exports.GET()).json();assert.equal(saved.nickname,"Consent Owl");assert.equal(saved.activityMonitoringEnabled,true);
assert.equal((await patch({...combined,nickname:"email@example.test",activityMonitoringEnabled:false})).status,400);
saved=await(await context.exports.GET()).json();assert.equal(saved.nickname,"Consent Owl");assert.equal(saved.activityMonitoringEnabled,true,"Invalid nickname never changes monitoring consent");
failBatch=true;assert.equal((await patch({...combined,nickname:"Changed Owl",activityMonitoringEnabled:false})).status,503);failBatch=false;
saved=await(await context.exports.GET()).json();assert.equal(saved.nickname,"Consent Owl");assert.equal(saved.activityMonitoringEnabled,true,"Consent and nickname save atomically");
assert.equal((await patch({...combined,nickname:"",activityMonitoringEnabled:false})).status,200);
saved=await(await context.exports.GET()).json();assert.equal(saved.nickname,"");assert.equal(saved.activityMonitoringEnabled,false);
// Every query after the session check travels in one batch. A chain of separate queries is what made My Data slow far from the database.
{
  const {prepare,batch}=DB;let batches=0,alone=0;
  const counted=statement=>new Proxy(statement,{get:(target,key)=>key==='bind'?(...args)=>counted(target.bind(...args)):['first','all'].includes(key)?(...args)=>{alone++;return target[key](...args);}:typeof target[key]==='function'?target[key].bind(target):target[key]});
  DB.prepare=query=>counted(prepare(query));DB.batch=async statements=>{batches++;const before=alone,out=await batch(statements);alone=before;return out;};
  try{
    const read=async query=>{batches=0;alone=0;const response=await context.exports.GET(new Request('https://fixture.test/api/my-data'+query));assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'private, no-store');return response.json();};
    const full=await read('');assert.deepEqual([batches,alone],[1,0],'The full view makes one database trip after the session check');
    const choices=await read('?view=choices');assert.deepEqual([batches,alone],[1,0],'The choices view makes one database trip after the session check');
    const {records,activityLogs,activityLogLimit,...rest}=full;assert.ok(Array.isArray(records)&&Array.isArray(activityLogs)&&activityLogLimit===500);
    assert.deepEqual(choices,rest,'The choices view is the full view without the record list and activity log');
    assert.deepEqual(Object.keys(await read('?view=name')).sort(),['nickname','publicUsername']);
  }finally{DB.prepare=prepare;DB.batch=batch;}
}
console.log("Combined popup nickname and consent verified: save/read, email rejection without partial writes, transaction rollback, explicit monitoring on/off and nickname removal.");
// The initial all-current-sharing request includes both optional research permissions.
const all={submissionsEnabled:true,shareMusic:true,activityMonitoringEnabled:true,personalResearchEnabled:true,communityEnabled:true,acknowledged:true,noticeVersion:VOTE_DATA_NOTICE_VERSION,activityMonitoringAcknowledged:true,activityMonitoringNoticeVersion:ACTIVITY_MONITORING_NOTICE_VERSION,personalResearchAcknowledged:true,personalResearchNoticeVersion:personalNotice.PERSONAL_RESEARCH_NOTICE_VERSION,communityAcknowledged:true,communityNoticeVersion:communityNotice.COMMUNITY_NOTICE_VERSION};
assert.equal((await patch({...all,communityAcknowledged:false})).status,400,'Community notice needs its own explicit acknowledgement in the combined request');
assert.equal((await patch({...all,personalResearchAcknowledged:false})).status,400,'Personal notice needs its own explicit acknowledgement in the combined request');
assert.equal((await patch(all)).status,200);saved=await(await context.exports.GET()).json();assert.equal(saved.personalResearchEnabled,true);assert.equal(saved.communityEnabled,true);assert.equal(saved.shareMusic,true);assert.equal(saved.activityMonitoringEnabled,true);
failBatch=true;assert.equal((await patch({...all,personalResearchEnabled:false,communityEnabled:false})).status,503);failBatch=false;saved=await(await context.exports.GET()).json();assert.equal(saved.personalResearchEnabled,true);assert.equal(saved.communityEnabled,true,'All five saved choices survive a failed combined transaction');
assert.equal((await patch({submissionsEnabled:false,shareMusic:false,activityMonitoringEnabled:false})).status,200);assert.equal(sql.prepare('SELECT enabled FROM personal_research_permissions WHERE subject_id=?').get(subject).enabled,0);assert.equal(sql.prepare('SELECT enabled FROM community_personal_permissions WHERE subject_id=?').get(subject).enabled,0,'Withdrawing required participation clears stored Community permission too');
assert.equal((await patch({submissionsEnabled:true,shareMusic:false,acknowledged:true,noticeVersion:VOTE_DATA_NOTICE_VERSION})).status,200);saved=await(await context.exports.GET()).json();assert.equal(saved.personalResearchEnabled,false);assert.equal(saved.communityEnabled,false,'Old permission does not silently revive after required-only rejoin');
assert.equal((await patch(all)).status,200);assert.equal((await patch({submissionsEnabled:true,shareMusic:false,activityMonitoringEnabled:false,personalResearchEnabled:false,communityEnabled:false})).status,200);saved=await(await context.exports.GET()).json();assert.equal(saved.submissionsEnabled,true);assert.equal(saved.personalResearchEnabled,false);assert.equal(saved.communityEnabled,false);assert.equal(saved.shareMusic,false);assert.equal(saved.activityMonitoringEnabled,false);
console.log('Unified consent verified: all five saved/read together, separate notice acknowledgements, atomic rollback, required-only, withdrawal and no silent research reactivation.');
console.log('Agreement preference checks passed: current opt-in acknowledgement, optional opt-out without reacknowledgement, participation withdrawal, accessible My Data, explicit rejoin, failed-save rollback, and origin protection. Synthetic SQLite only.');

const studyId='00000000-0000-4000-8000-000000000001',notice=deps['@/lib/legacy-notice'].RETROSPECTIVE_NOTICE_VERSION;
sql.prepare("INSERT INTO archive_studies(id,target_a,target_b,mode,headphone_type,start_at,end_at,notice_version,methodology,source_mode,seal_after) VALUES(?,?,?,'blind','ie',1,2,?,'synthetic','retrospective',3)").run(studyId,'a','b',notice);
const historical={...combined,activityMonitoringEnabled:false,retrospectiveChoices:[{studyId,enabled:true}],retrospectiveAcknowledged:true,retrospectiveNoticeVersion:notice};
assert.equal((await patch(historical)).status,400,'Ineligible synthetic account cannot grant historical permission');
const eligible='browser:00000000-0000-4000-8000-000000000002';sql.prepare('INSERT INTO privacy_accounts(subject_id) VALUES(?)').run(eligible);
// Exercise actual helper against SQLite with an eligible participant, independent of identity fixture.
let statements=await studiesExports.consentStudyStatements(DB,eligible,historical.retrospectiveChoices,true,notice,true);await DB.batch(statements);
assert.equal((await studiesExports.consentStudies(DB,eligible))[0].opted_in,1);
await assert.rejects(()=>studiesExports.consentStudyStatements(DB,eligible,historical.retrospectiveChoices,false,notice,true),/Review each/);
await assert.rejects(()=>studiesExports.consentStudyStatements(DB,eligible,[{studyId,enabled:true},{studyId,enabled:false}],true,notice,true),/Choose your listed/);
statements=await studiesExports.consentStudyStatements(DB,eligible,[{studyId,enabled:false}],false,notice,true);await DB.batch(statements);assert.equal((await studiesExports.consentStudies(DB,eligible))[0].opted_in,0);
sql.prepare('INSERT INTO archive_releases(sequence,study_id,payload) VALUES(0,?,?)').run(studyId,'{}');await assert.rejects(()=>studiesExports.consentStudyStatements(DB,eligible,historical.retrospectiveChoices,true,notice,true),/already sealed/);
console.log('Historical permissions verified against actual SQLite: listed studies, eligibility, explicit current receipt, duplicate rejection, withdrawal and sealed-result protection.');

const secondId='00000000-0000-4000-8000-000000000003';sql.prepare("INSERT INTO archive_studies(id,target_a,target_b,mode,headphone_type,start_at,end_at,notice_version,methodology,source_mode,seal_after) VALUES(?,?,?,'blind','ie',3,4,?,'synthetic','retrospective',5)").run(secondId,'a','b',notice);
assert.equal((await studiesExports.consentStudies(DB,eligible)).find(row=>row.id===secondId).opted_in,0,'A future study never inherits all-current-sharing');
sql.prepare("INSERT INTO owner_public_profiles(slug,subject_id,invite_id,policy_at,created_at) VALUES('yinyangeq',?,'synthetic',1,1)").run(eligible);
await assert.rejects(()=>studiesExports.consentStudyStatements(DB,eligible,[{studyId:secondId,enabled:true}],true,notice,true),/protected YinYangEQ/);
await assert.rejects(()=>studiesExports.consentStudyStatements(DB,eligible,[{studyId:'00000000-0000-4000-8000-000000000099',enabled:true}],true,notice,true),/study changed/);
const privateSync={...combined,activityMonitoringEnabled:false,syncEnabled:true};
assert.equal((await patch(privateSync)).status,400,'Sync needs its own explicit current notice');assert.equal((await patch({...privateSync,syncAcknowledged:true,syncNoticeVersion:'old'})).status,400);
assert.equal((await patch({...privateSync,syncAcknowledged:true,syncNoticeVersion:'account-sync-2026-10-19-v1'})).status,200);assert.equal((await(await context.exports.GET()).json()).syncEnabled,true);
failBatch=true;assert.equal((await patch({...privateSync,syncEnabled:false})).status,503);failBatch=false;assert.equal((await(await context.exports.GET()).json()).syncEnabled,true,'A failed shared Save rolls back sync consent too');
assert.equal((await patch({submissionsEnabled:false,shareMusic:false})).status,200);assert.equal((await(await context.exports.GET()).json()).syncEnabled,true,'Research withdrawal alone does not silently disable independent private sync');
assert.equal((await patch({submissionsEnabled:false,shareMusic:false,syncEnabled:false})).status,200);assert.equal((await(await context.exports.GET()).json()).syncEnabled,false);
console.log('Private sync consent verified: default-off, separate explicit/versioned acknowledgement, atomic shared Save, no silent research-to-sync opt-in, independent research withdrawal and explicit sync opt-out.');
// The one-time Personal question: one request turns on private Personal research and Community use together,
// in one transaction, without touching the comparison agreement or any other saved choice.
{
 subject='browser:00000000-0000-4000-8000-000000000004';sql.prepare('INSERT INTO privacy_accounts(subject_id) VALUES(?)').run(subject);
 const share={action:'share-personal',personalResearchAcknowledged:true,personalResearchNoticeVersion:personalNotice.PERSONAL_RESEARCH_NOTICE_VERSION,communityAcknowledged:true,communityNoticeVersion:communityNotice.COMMUNITY_NOTICE_VERSION};
 const row=table=>{const found=sql.prepare(`SELECT enabled,notice_version,consent_token,updated_at FROM ${table} WHERE subject_id=?`).get(subject);return found?{...found}:null;};
 const permissions=()=>({personal:row('personal_research_permissions'),community:row('community_personal_permissions')});
 const none=JSON.stringify(permissions());
 assert.equal((await patch(share)).status,403,'Share needs a current agreement');assert.equal(JSON.stringify(permissions()),none);
 assert.equal((await patch({submissionsEnabled:true,shareMusic:true,activityMonitoringEnabled:true,acknowledged:true,noticeVersion:VOTE_DATA_NOTICE_VERSION,activityMonitoringAcknowledged:true,activityMonitoringNoticeVersion:ACTIVITY_MONITORING_NOTICE_VERSION})).status,200);
 const before=JSON.stringify(account());
 for(const missing of [{communityAcknowledged:false},{personalResearchAcknowledged:false},{communityNoticeVersion:'old'},{personalResearchNoticeVersion:'old'}]){assert.equal((await patch({...share,...missing})).status,400,'Both notices need their own explicit acknowledgement: '+JSON.stringify(missing));assert.equal(JSON.stringify(permissions()),none);}
 assert.equal((await patch(share,'https://attacker.test')).status,403);assert.equal(JSON.stringify(permissions()),none);
 failBatch=true;assert.equal((await patch(share)).status,503);failBatch=false;assert.equal(JSON.stringify(permissions()),none,'A failed Share saves neither use');
 const response=await patch(share);assert.equal(response.status,200);assert.deepEqual(await response.json(),{ok:true,personalResearchEnabled:true,communityEnabled:true});
 let saved=await(await context.exports.GET()).json();assert.equal(saved.personalResearchEnabled,true);assert.equal(saved.communityEnabled,true);
 assert.equal(JSON.stringify(account()),before,'Share changes no comparison agreement, agreement time, song details or activity choice');
 const both=JSON.stringify(permissions());assert.equal((await patch(share)).status,200);assert.equal(JSON.stringify(permissions()),both,'Repeating Share keeps both consent tokens');
 // Mixed settings: Share turns on only the use that is off; the one already on keeps its token.
 sql.prepare('UPDATE community_personal_permissions SET enabled=0 WHERE subject_id=?').run(subject);const personalToken=permissions().personal.consent_token;
 assert.equal((await patch(share)).status,200);assert.equal(permissions().personal.consent_token,personalToken,'Private research already on is left as saved');assert.equal(permissions().community.enabled,1);
 sql.prepare('UPDATE personal_research_permissions SET enabled=0 WHERE subject_id=?').run(subject);const communityToken=permissions().community.consent_token;
 assert.equal((await patch(share)).status,200);assert.equal(permissions().community.consent_token,communityToken,'Community use already on is left as saved');assert.equal(permissions().personal.enabled,1);
 // Concurrent Shares: two requests read the same starting state,
 // both are held at their write, then their batches commit in order. The second commit must keep every token and
 // time the first commit wrote, and a permission that was already on keeps its own.
 const tables={personal:'personal_research_permissions',community:'community_personal_permissions'},notices={personal:personalNotice.PERSONAL_RESEARCH_NOTICE_VERSION,community:communityNotice.COMMUNITY_NOTICE_VERSION};
 const setRow=(use,enabled,token)=>sql.prepare(`INSERT INTO ${tables[use]}(subject_id,enabled,notice_version,consent_token,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(subject_id) DO UPDATE SET enabled=excluded.enabled,notice_version=excluded.notice_version,consent_token=excluded.consent_token,updated_at=excluded.updated_at`).run(subject,enabled,notices[use],token,111);
 const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
 const race=async(label,start,kept)=>{
  start();const before=permissions();
  const held=[];holdBatch=statements=>new Promise(release=>held.push({release,args:statements.map(statement=>statement.args)}));stepClock=true;
  const responses=Promise.all([patch(share),patch(share)]);
  for(let turn=0;held.length<2&&turn<200;turn++)await tick();
  // Tokens and times are read from each held batch's bound values, whatever the statement shape.
  const tokens=batch=>batch.args.flat().filter(value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value));
  const times=batch=>batch.args.flat().filter(value=>typeof value==='number'&&value>1e12);
  try{
   assert.equal(held.length,2,label+': both requests reach their write');
   assert.deepEqual(permissions(),before,label+': both requests read the same starting state, and neither has committed');
   assert.ok(tokens(held[0]).length&&tokens(held[1]).length&&!tokens(held[0]).some(token=>tokens(held[1]).includes(token)),label+': the two requests carry different tokens');
   held[0].release();await tick();const afterFirst=permissions();
   for(const use of ['personal','community']){
    assert.equal(afterFirst[use].enabled,1,`${label}: ${use} is on after the first commit`);
    if(kept.includes(use))assert.deepEqual(afterFirst[use],before[use],`${label}: the first commit keeps the saved ${use} token and time`);
    else{assert.equal(afterFirst[use].notice_version,notices[use]);assert.ok(tokens(held[0]).includes(afterFirst[use].consent_token),`${label}: the first commit writes its own ${use} token`);assert.ok(times(held[0]).includes(afterFirst[use].updated_at),`${label}: the first commit writes its own ${use} time`);}
   }
   held[1].release();for(const response of await responses)assert.equal(response.status,200,label+': both Shares succeed');
   assert.deepEqual(permissions(),afterFirst,label+': the second commit keeps the first commit\'s tokens and times');
   assert.ok(!times(held[0]).some(time=>times(held[1]).includes(time)),label+': the two requests carried different times, so keeping the first time is meaningful');
  }finally{holdBatch=null;stepClock=false;for(const pending of held)pending.release();}
 };
 const clear=()=>{sql.prepare('DELETE FROM personal_research_permissions WHERE subject_id=?').run(subject);sql.prepare('DELETE FROM community_personal_permissions WHERE subject_id=?').run(subject);};
 await race('both off, no saved rows',clear,[]);
 await race('both off, saved as off',()=>{setRow('personal',0,'old-personal');setRow('community',0,'old-community');},[]);
 await race('private research on, Community off',()=>{setRow('personal',1,'saved-personal');setRow('community',0,'old-community');},['personal']);
 await race('Community on, private research off',()=>{setRow('personal',0,'old-personal');setRow('community',1,'saved-community');},['community']);
 // The forced failure still saves neither use, now that both writes are conditional.
 setRow('personal',0,'old-personal');setRow('community',0,'old-community');const unsaved=permissions();
 failBatch=true;assert.equal((await patch(share)).status,503);failBatch=false;assert.deepEqual(permissions(),unsaved,'A failed Share after its first write saves neither use');
 console.log('PASS concurrent Personal Share: with both uses off (no rows or saved off) and in both mixed states, two requests held after reading the same state commit in order and the second keeps the first commit\'s tokens and times. Synthetic SQLite only.');
 subject='owner';sql.prepare('INSERT OR IGNORE INTO privacy_accounts(subject_id) VALUES(?)').run(subject);assert.equal((await patch(share)).status,403,'The shared admin account cannot share Personal results');
 console.log('PASS one-request Personal Share: both uses saved in one transaction or neither, separate notice acknowledgements, agreement and other choices untouched, mixed settings completed without replacing a saved consent token. Synthetic SQLite only.');
}
// Full data-choices editor saves (pre-existing issue raised in the consent-wording follow-up handoff): the editor
// always sends Personal research with its acknowledgement, so a save that leaves it on under the same notice must keep
// its consent token and time, or an open Personal test's next upload is refused. Turning it off or on, withdrawing
// and a new notice still issue a new token.
{
 subject='browser:00000000-0000-4000-8000-000000000005';sql.prepare('INSERT INTO privacy_accounts(subject_id) VALUES(?)').run(subject);
 const personal=()=>{const found=sql.prepare('SELECT enabled,notice_version,consent_token,updated_at FROM personal_research_permissions WHERE subject_id=?').get(subject);return found?{...found}:null;};
 // The token a Personal upload must carry, as the upload route reads it.
 const uploadToken=async()=>(await personalExports.personalPermission(DB,subject,true)).token;
 const share={action:'share-personal',personalResearchAcknowledged:true,personalResearchNoticeVersion:personalNotice.PERSONAL_RESEARCH_NOTICE_VERSION,communityAcknowledged:true,communityNoticeVersion:communityNotice.COMMUNITY_NOTICE_VERSION};
 const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
 stepClock=true;
 try{
  assert.equal((await patch(all)).status,200);const first=personal();assert.equal(first.enabled,1);assert.equal(await uploadToken(),first.consent_token);
  for(const change of [{},{shareMusic:false,activityMonitoringEnabled:false},{communityEnabled:false},{nickname:'Token Owl'}]){
   assert.equal((await patch({...all,...change})).status,200,JSON.stringify(change));
   assert.deepEqual(personal(),first,'A full-editor save that leaves Personal research on keeps its token and time: '+JSON.stringify(change));
   assert.equal(await uploadToken(),first.consent_token,'An open Personal test can keep uploading with the token it holds');
  }
  assert.equal((await patch({...all,personalResearchEnabled:false})).status,200);const off=personal();
  assert.equal(off.enabled,0);assert.notEqual(off.consent_token,first.consent_token,'Turning it off issues a new token');assert.notEqual(off.updated_at,first.updated_at,'Turning it off records its time');
  assert.equal((await patch(all)).status,200);const on=personal();
  assert.equal(on.enabled,1);assert.ok(![first.consent_token,off.consent_token].includes(on.consent_token),'Turning it back on issues a new token');assert.notEqual(on.updated_at,off.updated_at);
  assert.equal((await patch({submissionsEnabled:false,shareMusic:false})).status,200);const withdrawn=personal();
  assert.equal(withdrawn.enabled,0);assert.notEqual(withdrawn.consent_token,on.consent_token,'Withdrawal issues a new token');assert.notEqual(withdrawn.updated_at,on.updated_at,'Withdrawal records its time, even though the withdrawal trigger turned it off first');
  assert.equal((await patch(all)).status,200);sql.prepare("UPDATE personal_research_permissions SET notice_version='personal-research-older' WHERE subject_id=?").run(subject);const older=personal();
  assert.equal((await patch(all)).status,200);const renewed=personal();
  assert.equal(renewed.notice_version,personalNotice.PERSONAL_RESEARCH_NOTICE_VERSION);assert.notEqual(renewed.consent_token,older.consent_token,'A new notice issues a new token');assert.notEqual(renewed.updated_at,older.updated_at);
  // Racing saves: each is held at its write, then they commit in order. The decision is made when the row is written,
  // so the second keeps the token and time the first wrote.
  const race=async(label,firstBody,secondBody)=>{
   assert.equal((await patch({...all,personalResearchEnabled:false})).status,200);const before=personal();assert.equal(before.enabled,0);
   // Only the Personal permission write's values are kept: other writes in the batch use the real clock.
   const held=[];holdBatch=statements=>new Promise(release=>held.push({release,args:statements.filter(statement=>statement.query.includes('INTO personal_research_permissions')).map(statement=>statement.args)}));
   const responses=[patch(firstBody)];for(let turn=0;held.length<1&&turn<200;turn++)await tick();
   responses.push(patch(secondBody));for(let turn=0;held.length<2&&turn<200;turn++)await tick();
   const times=batch=>batch.args.flat().filter(value=>typeof value==='number'&&value>1e12);
   try{
    assert.equal(held.length,2,label+': both saves reach their write');assert.deepEqual(personal(),before,label+': neither has committed');
    held[0].release();assert.equal((await responses[0]).status,200);const afterFirst=personal();
    assert.equal(afterFirst.enabled,1);assert.notEqual(afterFirst.consent_token,before.consent_token,label+': the first commit turns it on with a new token');
    held[1].release();assert.equal((await responses[1]).status,200);
    assert.deepEqual(personal(),afterFirst,label+': the second commit keeps the first commit\'s Personal token and time');
    assert.ok(!times(held[0]).some(time=>times(held[1]).includes(time)),label+': the two saves carried different times, so keeping the first time is meaningful');
   }finally{holdBatch=null;for(const pending of held)pending.release();}
  };
  await race('two full-editor saves',all,all);
  await race('Share, then a full-editor save',share,all);
  await race('a full-editor save, then Share',all,share);
 }finally{stepClock=false;}
 console.log('PASS full-editor Personal token: saves that leave Personal research on keep its token and time (same choices, other choices changed, Community off, nickname), so an open Personal test keeps uploading; off, on, withdrawal and a new notice issue new tokens; racing editor and Share saves keep the first commit\'s token. Synthetic SQLite only.');
}
// Stale editor saves: an editor that loaded while participating sends the
// comparison acknowledgement with every save, so it also sends the agreement time it loaded. A save from an editor
// loaded before a withdrawal, or before the account agreed again elsewhere, is refused as a whole with 409, whether
// the change landed before the request read the account or while the request was held at its write.
{
 const choicesExports={};vm.runInNewContext(ts.transpileModule(readFileSync('site/lib/participation-choices.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:choicesExports,require:name=>{if(name in deps)return deps[name];throw Error(name);}});
 // The request a returning editor sends when the participant only turns music sharing off.
 const editorSave=(loaded,changes={})=>choicesExports.participationChoiceBody({submit:true,shareMusic:false,activityMonitoring:true,personalResearch:true,community:true,expectedAgreedAt:loaded,...changes});
 const withdraw={submissionsEnabled:false,shareMusic:false};
 const snapshot=()=>JSON.stringify({account:account(),personal:sql.prepare('SELECT * FROM personal_research_permissions WHERE subject_id=?').get(subject)??null,community:sql.prepare('SELECT * FROM community_personal_permissions WHERE subject_id=?').get(subject)??null});
 const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
 let next=10;const participant=async()=>{subject=`browser:00000000-0000-4000-8000-0000000000${next++}`;sql.prepare('INSERT INTO privacy_accounts(subject_id) VALUES(?)').run(subject);assert.equal((await patch(all)).status,200);return account().agreed_at;};
 const refused=async(label,body,expected)=>{const response=await patch(body);assert.equal(response.status,409,label);assert.match((await response.json()).error,/another tab or window, so nothing was saved/);assert.equal(snapshot(),expected,label+': nothing changes');};
 // Hold one save at its write while other requests run, then release it.
 const holding=async(body,meanwhile)=>{let release;holdBatch=()=>{holdBatch=null;return new Promise(resolve=>{release=resolve;});};const pending=patch(body);for(let turn=0;!release&&turn<200;turn++)await tick();assert.ok(release,'the save reaches its write');try{await meanwhile();}finally{release();}return pending;};
 stepClock=true;
 try{
  assert.equal(editorSave(123).expectedAgreedAt,123);assert.equal(choicesExports.participationChoiceBody({submit:false,shareMusic:false,activityMonitoring:false,personalResearch:false,community:false,expectedAgreedAt:123}).expectedAgreedAt,undefined,'A withdrawal never sends a loaded agreement time');
  // A current editor saves. Its save agrees again, so a tab loaded before it is now out of date too.
  let loaded=await participant();assert.equal((await patch(editorSave(loaded))).status,200);assert.equal(account().share_music,0);assert.notEqual(account().agreed_at,loaded);
  await refused('A tab loaded before another tab saved',editorSave(loaded),snapshot());
  assert.equal((await patch(editorSave(account().agreed_at,{shareMusic:true}))).status,200,'After loading the current choices, the save goes through');
  // A tab loaded before a withdrawal, saving after it.
  for(const optional of [{},{personalResearch:false,community:false}]){
   loaded=await participant();assert.equal((await patch(withdraw)).status,200);
   await refused('A save from a tab loaded before a withdrawal '+JSON.stringify(optional),editorSave(loaded,optional),snapshot());
  }
  // The same save held at its write while the withdrawal commits: only the check inside the transaction can stop it.
  for(const optional of [{},{personalResearch:false,community:false}]){
   loaded=await participant();let afterWithdrawal;
   const response=await holding(editorSave(loaded,optional),async()=>{assert.equal((await patch(withdraw)).status,200);afterWithdrawal=snapshot();});
   const label='A held save released after a withdrawal '+JSON.stringify(optional);
   assert.equal(response.status,409,label);assert.equal(snapshot(),afterWithdrawal,label+': participation, withdrawal time and both Personal rows stay withdrawn');
   const state=JSON.parse(afterWithdrawal);assert.equal(state.account.submissions_enabled,0);assert.ok(state.account.withdrawn_at);assert.equal(state.personal.enabled,0);assert.equal(state.community.enabled,0);
  }
  // Withdrawn and rejoined elsewhere: the agreement time no longer matches, before or during the request.
  loaded=await participant();assert.equal((await patch(withdraw)).status,200);assert.equal((await patch(all)).status,200,'A fresh explicit rejoin still goes through');
  await refused('A save from a tab loaded before a withdrawal and rejoin',editorSave(loaded),snapshot());
  loaded=account().agreed_at;let afterRejoin;
  const rejoined=await holding(editorSave(loaded),async()=>{assert.equal((await patch(withdraw)).status,200);assert.equal((await patch(all)).status,200);afterRejoin=snapshot();});
  assert.equal(rejoined.status,409,'A held save released after a withdrawal and rejoin');assert.equal(snapshot(),afterRejoin);
  // A withdrawal always goes through, and a malformed loaded time is refused without changes.
  const before=snapshot();for(const bad of ['x',1.5,{}])assert.equal((await patch({...editorSave(1),expectedAgreedAt:bad})).status,400);assert.equal(snapshot(),before);
  assert.equal((await patch({...withdraw,expectedAgreedAt:1})).status,200,'A withdrawal from an out-of-date tab is still saved');assert.equal(account().submissions_enabled,0);
  // A forced failure after the check saves nothing.
  loaded=await participant();const unsaved=snapshot();failBatch=true;assert.equal((await patch(editorSave(loaded))).status,503);failBatch=false;assert.equal(snapshot(),unsaved);
 }finally{stepClock=false;holdBatch=null;}
 console.log('PASS stale editor saves: a tab loaded before a withdrawal, a rejoin or another tab\'s save is refused with 409 and changes nothing, before or while held at its write, with or without Personal sharing; current saves, fresh rejoins and withdrawals go through. Synthetic SQLite only.');
}
// The deployed hidden layout identity can save consent fixtures only.
subject='invite:layout-test-only';sql.prepare('INSERT INTO privacy_accounts(subject_id) VALUES(?)').run(subject);
const testBody={submissionsEnabled:true,shareMusic:true,activityMonitoringEnabled:false,personalResearchEnabled:false,communityEnabled:false,syncEnabled:false,nickname:'Consent fixture',acknowledged:true,noticeVersion:VOTE_DATA_NOTICE_VERSION};
assert.equal((await patch(testBody)).status,200);let testSaved=await(await context.exports.GET()).json();assert.equal(testSaved.testOnly,true);assert.equal(testSaved.consentTestOnly,true);assert.equal(testSaved.submissionsEnabled,true);assert.equal(testSaved.shareMusic,true);
const savedFixture=JSON.stringify(account());
for(const extra of [{syncEnabled:true},{activityMonitoringEnabled:true},{personalResearchEnabled:true},{communityEnabled:true},{retrospectiveChoices:[{studyId,enabled:true}]},{action:'nickname',nickname:'Not consent'},{action:'share-personal',personalResearchAcknowledged:true,personalResearchNoticeVersion:personalNotice.PERSONAL_RESEARCH_NOTICE_VERSION,communityAcknowledged:true,communityNoticeVersion:communityNotice.COMMUNITY_NOTICE_VERSION}]){
 assert.equal((await patch({...testBody,...extra})).status,403);assert.equal(JSON.stringify(account()),savedFixture,'Rejected fixture expansion must make zero partial consent changes');
}
failBatch=true;assert.equal((await patch({...testBody,shareMusic:false})).status,503);failBatch=false;assert.equal(JSON.stringify(account()),savedFixture);
assert.equal((await patch({...testBody,submissionsEnabled:false})).status,200);testSaved=await(await context.exports.GET()).json();assert.equal(testSaved.submissionsEnabled,false);assert.equal(testSaved.shareMusic,false);assert.equal(testSaved.syncEnabled,false);assert.equal(testSaved.personalResearchEnabled,false);assert.equal(testSaved.communityEnabled,false);assert.equal(sql.prepare('SELECT COUNT(*) n FROM activity_events WHERE subject_id=?').get(subject).n,0);
console.log('PASS isolated live-consent fixture: saved consent/music/nickname, explicit opt-out, no research/monitoring/historical/Sync expansion, zero partial writes and rollback.');
const publicName=(publicUsername,ack=true)=>patch({action:'public-username',publicUsername,publicNameAcknowledged:ack});
assert.equal((await publicName('TestOnly')).status,403);
subject='browser:public-name';
sql.prepare('INSERT INTO privacy_accounts(subject_id) VALUES(?)').run(subject);
sql.prepare("INSERT INTO listener_nicknames VALUES(?,?)").run(subject,'Private Owl');
const profile=async()=>await(await context.exports.GET()).json();
assert.equal((await profile()).publicUsername,'');
for(const name of ['invalid@name','YinYangEQ','ab'])assert.equal((await publicName(name)).status,400);
assert.equal((await publicName('Public_Owl',false)).status,400);
assert.equal((await publicName('Public_Owl')).status,200);
assert.equal((await profile()).nickname,'Private Owl');
assert.equal((await profile()).publicUsername,'Public_Owl');
assert.equal((await publicName('Renamed_Owl')).status,200);
assert.equal(sql.prepare('SELECT username FROM ear_practice_profiles WHERE subject_id=?').get(subject).username,'Renamed_Owl');
assert.equal((await publicName('')).status,200);
assert.equal((await profile()).publicUsername,'');
console.log('PASS public alias is explicit, separate from private nickname, renameable and removable.');
sql.close();
