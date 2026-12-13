// Optional Guided tuning research: the record the client builds, the server's checks, My data listing and erasure.
// Fresh synthetic SQLite from every migration; no network and no live data.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import {accountSyncFixtureDeps} from '../../account-sync-fixture.mjs';
import {VOTE_DATA_NOTICE_VERSION} from '../../../site/lib/vote-data-notice.ts';
import {ACTIVITY_MONITORING_NOTICE_VERSION} from '../../../site/lib/activity-monitoring.ts';
import {COMMUNITY_NOTICE_VERSION} from '../../../site/lib/community-notice.ts';
import {PERSONAL_RESEARCH_NOTICE_VERSION} from '../../../site/lib/personal-research-notice.ts';

const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');
for(const file of readdirSync('site/drizzle').filter(f=>/^\d{4}.*\.sql$/.test(f)).sort())sqlite.exec(readFileSync('site/drizzle/'+file,'utf8'));
const db={prepare(sql){return {args:[],bind(...args){this.args=args;return this;},async first(){return sqlite.prepare(sql).get(...this.args)||null;},async all(){return {results:sqlite.prepare(sql).all(...this.args)};},async run(){return sqlite.prepare(sql).run(...this.args);}};},
  async batch(statements){sqlite.exec('BEGIN');try{const out=[];for(const s of statements)out.push(await s.run());sqlite.exec('COMMIT');return out;}catch(error){sqlite.exec('ROLLBACK');throw error;}}};
const env={env:{DB:db}};
const globals={console,Response,Request,Headers,URL,Date,JSON,Number,String,Array,Set,Map,Math,crypto,TextEncoder,TextDecoder,Object,Error,Float32Array,Float64Array};
// Site modules load with their real relative imports; named dependencies must be given explicitly.
const cache=new Map(),shared={};
function load(file,deps={}){
  file=path.resolve(file);if(cache.has(file)&&!Object.keys(deps).length)return cache.get(file);
  if(file.endsWith('site/app/api/my-data/route.ts'))deps=accountSyncFixtureDeps(deps);
  const mod={exports:{}};cache.set(file,mod.exports);
  vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{...globals,module:mod,exports:mod.exports,require:name=>{
    if(name in deps)return deps[name];
    if(name in shared)return shared[name];
    if(name.startsWith('.'))return load(path.resolve(path.dirname(file),name)+'.ts');
    if(name.startsWith('@/lib/')&&['@/lib/guided-research','@/lib/guided-tuning','@/lib/request-json'].includes(name))return load(path.resolve('site',name.slice(2))+'.ts');
    throw Error('Unmocked dependency '+name+' in '+file);
  }});
  return mod.exports;
}
const g=load('site/lib/guided-tuning.ts'),r=load('site/lib/guided-research.ts'),input=load('site/lib/request-json.ts');
const adminPolicy=load('site/lib/admin-contributions.ts',{'@/lib/request-json':input});
shared['@/lib/admin-contributions']=adminPolicy;shared['@/lib/request-json']=input;
let checks=0;const check=async(name,fn)=>{await fn();checks++;};
const copy=value=>JSON.parse(JSON.stringify(value));

// A finished run over a public target, refined once, with five blind rounds on an uploaded file.
const bands=[{hz:72,gain:4},{hz:1650,gain:-2.5},{hz:10200,gain:3}],first=[{hz:105,gain:2},{hz:2200,gain:0},{hz:7000,gain:1.5}];
const publicId=crypto.randomUUID();
const baseline={mode:'target',name:'Public fixture',headphone:'Private earphone name',measurementId:'measure-1',targetId:publicId,sampleRate:48000,
  fit:{method:'standard',bands:10,engine:'legacy',engineVersion:'x',fallback:false},filters:[{type:'PK',hz:500,gain:2,q:1}],preamp:-3,target:[[20,1],[20000,0]],predicted:[[20,1],[20000,0]]};
const rounds=[{tunedSide:'A',preferred:'tuned'},{tunedSide:'B',preferred:'tuned'},{tunedSide:'B',preferred:'start'},{tunedSide:'A',preferred:'none'},{tunedSide:'A',preferred:'tuned'}];
const draft={protocol:g.GUIDED_PROTOCOL,runId:crypto.randomUUID(),baseline,sound:{kind:'file',name:'My private song.flac',digest:'b'.repeat(64)},bands,first,answers:['kept','skipped','kept'],
  index:2,pass:2,stage:'result',chosen:'tuned',blind:{state:'chosen',rounds,differenceLu:.0123456}};
const record=r.guidedResearchRecord(draft);

await check('The record holds exactly the requested fields and nothing personal',()=>{
  assert.deepEqual(Object.keys(record).sort(),['blind','chosen','curve','pass','passage','protocol','start','steps','tuningProtocol']);
  assert.deepEqual(copy(record.start),{mode:'target',targetId:publicId,targetName:'Public fixture'});
  assert.deepEqual(copy(record.passage),{kind:'own-audio'});
  assert.deepEqual(copy(record.steps.map(s=>[s.band,s.answer,s.hz,s.gain,s.firstPass])),[['bass','kept',72,4,{hz:105,gain:2}],['presence','skipped',1650,-2.5,{hz:2200,gain:0}],['treble','kept',10200,3,{hz:7000,gain:1.5}]]);
  assert.deepEqual(copy(record.blind),{state:'chosen',rounds,differenceLu:.0123});
  assert.equal(record.curve.length,r.GUIDED_RESEARCH_CURVE_POINTS);
  const text=JSON.stringify(record);
  for(const secret of ['My private song','.flac','b'.repeat(64),'Private earphone name','measure-1','"filters"','preamp'])assert.ok(!text.includes(secret),secret);
  assert.deepEqual(copy(r.parseGuidedResearchRecord(copy(record))),copy(record));
});
await check('Private targets, stock starts, noise and library passages are described without names or curves',()=>{
  const local=r.guidedResearchRecord({...draft,baseline:{...baseline,localOnly:true,target:undefined,predicted:undefined},sound:{kind:'noise',seed:5},first:undefined,pass:1,blind:undefined});
  assert.deepEqual(copy(local.start),{mode:'private-target'});assert.deepEqual(copy(local.passage),{kind:'noise'});assert.deepEqual(copy(local.blind),{state:'none'});
  assert.ok(local.steps.every(s=>!('firstPass' in s)));assert.ok(r.parseGuidedResearchRecord(copy(local)));
  const stock=r.guidedResearchRecord({...draft,baseline:{mode:'stock',name:'Headphones as they are',sampleRate:48000,filters:[],preamp:0},sound:{kind:'track',name:'Song title',digest:'c'.repeat(64),trackKey:'pool/song.flac'},blind:{state:'unavailable',reason:'Could not match'}});
  assert.deepEqual(copy(stock.start),{mode:'stock'});assert.deepEqual(copy(stock.passage),{kind:'track',trackKey:'pool/song.flac'});assert.deepEqual(copy(stock.blind),{state:'unavailable'});
  assert.ok(!JSON.stringify(stock).includes('Song title'));assert.ok(r.parseGuidedResearchRecord(copy(stock)));
});
await check('The server parser refuses extra fields, names and malformed values',()=>{
  const bad=[
    {...copy(record),filename:'x.wav'},{...copy(record),passage:{kind:'own-audio',name:'x.wav'}},{...copy(record),passage:{kind:'own-audio',digest:'a'.repeat(64)}},
    {...copy(record),start:{mode:'private-target',targetName:'Mine'}},{...copy(record),start:{mode:'target',targetId:'tuning-file-1',targetName:'x'}},
    {...copy(record),protocol:'guided-research-0'},{...copy(record),curve:record.curve.slice(1)},{...copy(record),pass:1},
    {...copy(record),steps:record.steps.map((s,i)=>i?s:{...s,gain:4.2})},{...copy(record),steps:record.steps.map((s,i)=>i?s:{...s,tags:['x']})},
    {...copy(record),blind:{state:'chosen',rounds:rounds.slice(1),differenceLu:0}},{...copy(record),blind:{state:'skipped',rounds,differenceLu:0}},
    {...copy(record),blind:{state:'chosen',rounds:rounds.map(x=>({...x,preferred:'maybe'})),differenceLu:0}},
  ];
  for(const value of bad)assert.equal(r.parseGuidedResearchRecord(value),null,JSON.stringify(value).slice(0,120));
});

const subject='browser:fixture',other='browser:other',session='f'.repeat(64),otherSession='e'.repeat(64);
for(const who of [subject,other,'owner','invite:layout-test-only'])sqlite.prepare('INSERT INTO privacy_accounts(subject_id,submissions_enabled,agreement_version,agreed_at) VALUES(?,1,?,0)').run(who,VOTE_DATA_NOTICE_VERSION);
for(const [hash,who] of [[session,subject],[otherSession,other]])sqlite.prepare('INSERT INTO privacy_sessions(token_hash,subject_id,expires_at) VALUES(?,?,?)').run(hash,who,Date.now()+60000);
sqlite.prepare("INSERT INTO targets(id,name,creator,points,created_at,status) VALUES(?,?,?,'[]',0,'approved')").run(publicId,'Approved name','Fixture');
let who={subjectId:subject,sessionHash:session},agreed=true;
const route=load('site/app/api/guided-research/route.ts',{'cloudflare:workers':env,'@/lib/admin-contributions':adminPolicy,'@/lib/public-write-gate':{publicWriteGate:async()=>null},'@/lib/submission-ownership':{dataIdentity:async()=>({...who,submissionsEnabled:agreed})}});
const post=(body,origin='https://fixture.invalid')=>route.POST(new Request('https://fixture.invalid/api/guided-research',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}));
const share={id:draft.runId,acknowledged:true,noticeVersion:r.GUIDED_RESEARCH_NOTICE_VERSION,record};

await check('Sharing needs the listening-data agreement, the explicit acknowledgement, the current notice, the site origin and a valid record',async()=>{
  agreed=false;assert.equal((await post(share)).status,403,'no share without the listening-data agreement');agreed=true;
  for(const body of [{...share,acknowledged:false},{...share,noticeVersion:'old'},{...share,id:'x'},{...share,record:{...copy(record),extra:1}}])assert.equal((await post(body)).status,400);
  assert.equal((await post(share,'https://elsewhere.invalid')).status,403);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM guided_tuning_sessions').get().n,0);
});
await check('One record per session: the first share stores it with the approved name, sharing again replaces it',async()=>{
  const first=await post(share);assert.equal(first.status,201);
  let rows=sqlite.prepare('SELECT * FROM guided_tuning_sessions').all();assert.equal(rows.length,1);
  assert.equal(rows[0].id,draft.runId);assert.equal(rows[0].notice_version,r.GUIDED_RESEARCH_NOTICE_VERSION);assert.equal(rows[0].start_label,'Approved name');
  assert.equal(JSON.parse(rows[0].record).start.targetName,'Approved name');
  const again=await post({...share,record:{...copy(record),chosen:'start'}});assert.equal(again.status,200);assert.equal((await again.json()).replaced,true);
  rows=sqlite.prepare('SELECT * FROM guided_tuning_sessions').all();assert.equal(rows.length,1);assert.equal(JSON.parse(rows[0].record).chosen,'start');
  assert.deepEqual(copy(sqlite.prepare("SELECT record_kind,subject_id FROM submission_owners WHERE record_id=?").all(draft.runId)),[{record_kind:'guided',subject_id:subject}]);
});
await check('Unapproved target IDs, another listener\'s session and test or admin accounts are refused',async()=>{
  assert.equal((await post({...share,id:crypto.randomUUID(),record:{...copy(record),start:{mode:'target',targetId:crypto.randomUUID(),targetName:'Someone private'}}})).status,400);
  who={subjectId:other,sessionHash:otherSession};assert.equal((await post(share)).status,403);
  for(const subjectId of ['owner','invite:layout-test-only']){who={subjectId,sessionHash:session};assert.equal((await post({...share,id:crypto.randomUUID()})).status,403);}
  who={subjectId:subject,sessionHash:session};
  assert.throws(()=>sqlite.prepare("INSERT INTO submission_owners(record_kind,record_id,subject_id,session_hash) VALUES('guided',?,'owner',?)").run(crypto.randomUUID(),session),/Test accounts cannot contribute|session/i);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM guided_tuning_sessions').get().n,1);
  const flat=await post({...share,id:crypto.randomUUID(),record:{...copy(record),start:{mode:'target',targetId:'flat',targetName:'Anything'}}});assert.equal(flat.status,201);
  assert.equal(sqlite.prepare("SELECT start_label FROM guided_tuning_sessions WHERE start_label='Flat reference'").all().length,1);
});

const erasure=load('site/lib/privacy-erasure.ts',{'cloudflare:workers':env,'@/lib/request-json':input});
const ownership={dataIdentity:async()=>({subjectId:subject,sessionHash:session,submissionsEnabled:true,shareMusic:false,activityMonitoringEnabled:false})};
const notice={PERSONAL_RESEARCH_NOTICE_VERSION},permission=load('site/lib/personal-research-server.ts',{'@/lib/personal-research-notice':notice,'@/lib/admin-contributions':adminPolicy});
const myData=load('site/app/api/my-data/route.ts',{'@/lib/account-sync-permission':load('site/lib/account-sync-permission.ts',{'@/lib/account-sync-notice.mjs':{ACCOUNT_SYNC_NOTICE_VERSION:'fixture'}}),'@/lib/account-sync-notice.mjs':{ACCOUNT_SYNC_NOTICE_VERSION:'fixture'},'@/lib/admin-contributions':adminPolicy,'@/lib/consent-studies':load('site/lib/consent-studies.ts',{'@/lib/legacy-notice':{RETROSPECTIVE_NOTICE_VERSION:'retrospective-2026-10-18-v1'},'@/lib/request-json':input}),'@/lib/community-notice':{COMMUNITY_NOTICE_VERSION},'@/lib/community-server':load('site/lib/community-server.ts',{'@/lib/community-notice':{COMMUNITY_NOTICE_VERSION}}),'@/lib/personal-research-notice':notice,'@/lib/personal-research-server':permission,'@/lib/listener-nickname':{normalizeListenerNickname:()=>'',listenerNicknameError:()=>null},'@/lib/target-labels':{targetLabelText:s=>s},'@/lib/vote-data-notice':{VOTE_DATA_NOTICE_VERSION},'@/lib/activity-monitoring':{ACTIVITY_MONITORING_NOTICE_VERSION},'cloudflare:workers':env,'@/lib/submission-ownership':ownership,'@/lib/privacy-erasure':erasure,'@/lib/request-json':input});
await check('My data lists each shared session by its starting point and deletes it on request',async()=>{
  const listed=(await (await myData.GET()).json()).records.filter(row=>row.kind==='guided');
  assert.deepEqual(listed.map(row=>row.title).sort(),['Guided tuning session · Approved name','Guided tuning session · Flat reference']);
  await assert.rejects(()=>erasure.eraseData(other,{kind:'guided',id:draft.runId}),/verified ownership/);
  await erasure.eraseData(subject,{kind:'guided',id:draft.runId});
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM guided_tuning_sessions WHERE id=?').get(draft.runId).n,0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM submission_owners WHERE record_kind='guided' AND record_id=?").get(draft.runId).n,0);
  assert.equal(sqlite.prepare('SELECT SUM(deleted_count) n FROM guided_tuning_deletion_totals').get().n,1);
  await erasure.eraseData(subject);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM guided_tuning_sessions').get().n,0);
  assert.equal(sqlite.prepare('SELECT SUM(deleted_count) n FROM guided_tuning_deletion_totals').get().n,2);
});
await check('The privacy notice and the share text name what is and is not sent',()=>{
  const privacy=readFileSync('site/app/privacy/page.tsx','utf8');
  assert.match(privacy,/id="privacy-guided-tuning"/);assert.match(privacy,/GUIDED_RESEARCH_NOTICE_VERSION/);
  assert.match(privacy,/It does not include your audio, audio fingerprints, file names, song tags, your headphone measurement/);
  assert.match(privacy,/Device Sync does not copy it\. EQs you choose to save to My collection/);
  assert.match(r.GUIDED_RESEARCH_NOTICE,/Your audio, file names, song tags and headphone measurement are not sent\./);
  assert.match(r.GUIDED_RESEARCH_NOTICE,/Tuning, saving and downloading work the same whether or not you share\./);
  assert.match(readFileSync('site/lib/maintenance-options.ts','utf8'),/path==="\/api\/guided-research"/);
});
sqlite.close();
console.log(`${checks} Guided research checks passed: requested fields only, no audio, file names, tags or measurements; the listening-data agreement plus an explicit per-session share; one record per session; approved names only; test and admin accounts refused; My data listing, single and full erasure with deletion totals; privacy notice. Fresh synthetic SQLite only.`);
