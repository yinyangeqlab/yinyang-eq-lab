// Guided tuning research: the record the client builds, when it is sent, the server's checks, My Data listing and erasure.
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
const db={prepare(sql){return {args:[],bind(...args){this.args=args;return this;},async first(){return sqlite.prepare(sql).get(...this.args)||null;},async all(){return {results:sqlite.prepare(sql).all(...this.args)};},async run(){if(/^\s*SELECT/i.test(sql))return this.all();return sqlite.prepare(sql).run(...this.args);}};},
  async batch(statements){sqlite.exec('BEGIN');try{const out=[];for(const s of statements)out.push(await s.run());sqlite.exec('COMMIT');return out;}catch(error){sqlite.exec('ROLLBACK');throw error;}}};
const env={env:{DB:db}},browser=new Map();
const localStorage={getItem:key=>browser.get(key)??null,setItem:(key,value)=>{browser.set(key,String(value));}};
const globals={localStorage,console,Response,Request,Headers,URL,Date,JSON,Number,String,Array,Set,Map,Math,crypto,TextEncoder,TextDecoder,Object,Error,Float32Array,Float64Array};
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
    if(name.startsWith('@/lib/')&&['@/lib/guided-research','@/lib/guided-research-notice','@/lib/guided-tuning','@/lib/request-json','@/lib/autoeq','@/lib/preference-finalize','@/lib/curves'].includes(name))return load(path.resolve('site',name.slice(2))+'.ts');
    throw Error('Unmocked dependency '+name+' in '+file);
  }});
  return mod.exports;
}
const g=load('site/lib/guided-tuning.ts'),r=load('site/lib/guided-research.ts'),n=load('site/lib/guided-research-notice.ts'),input=load('site/lib/request-json.ts');
const adminPolicy=load('site/lib/admin-contributions.ts',{'@/lib/request-json':input});
shared['@/lib/admin-contributions']=adminPolicy;shared['@/lib/request-json']=input;
let checks=0;const check=async(name,fn)=>{await fn();checks++;};
const copy=value=>JSON.parse(JSON.stringify(value));

// A finished run over a public target, tried twice, with five blind rounds on an uploaded file.
const bands=[{hz:72,gain:4},{hz:1650,gain:-2.5},{hz:10200,gain:3},{hz:300,gain:-1.2}],otherTry=[{hz:105,gain:2},{hz:2200,gain:0},{hz:7000,gain:1.5},{hz:320,gain:.6}];
const tries={method:g.TRIES_METHOD,first:bands,again:otherTry,kept:'first',how:'blind'};
const publicId=crypto.randomUUID();
const baseline={mode:'target',name:'Public fixture',headphone:'Private earphone name',measurementId:'measure-1',targetId:publicId,sampleRate:48000,
  fit:{method:'standard',bands:10,engine:'legacy',engineVersion:'x',fallback:false},filters:[{type:'PK',hz:500,gain:2,q:1}],preamp:-3,target:[[20,1],[20000,0]],predicted:[[20,1],[20000,0]]};
const rounds=[{tunedSide:'A',preferred:'tuned'},{tunedSide:'B',preferred:'tuned'},{tunedSide:'B',preferred:'start'},{tunedSide:'A',preferred:'none'},{tunedSide:'A',preferred:'tuned'}];
const walk=[{step:0,bands:otherTry},{step:1,bands},{step:1,bands:otherTry},{step:9,bands}];
const draft={protocol:g.GUIDED_PROTOCOL,runId:crypto.randomUUID(),walk,baseline,sound:{kind:'file',name:'My private song.flac',digest:'b'.repeat(64)},bands,step:0,tries,stage:'result',chosen:'tuned',blind:{state:'chosen',rounds,differenceLu:.0123456}};
const record=r.guidedResearchRecord(draft);

await check('The record holds exactly the requested fields and nothing personal',()=>{
  assert.deepEqual(Object.keys(record).sort(),['blind','chosen','curve','earSetup','eq','headphoneType','headphones','passage','protocol','songChanged','start','steps','tries','tuningProtocol','walk']);
  assert.equal(record.protocol,'guided-research-2');assert.equal(record.headphoneType,'unstated');assert.equal(record.songChanged,false);assert.equal(record.earSetup,'normal/original');assert.deepEqual(copy(record.tries),{state:'done',...tries});
  assert.deepEqual(copy(record.start),{mode:'target',targetId:publicId,targetName:'Public fixture'});
  assert.deepEqual(copy(record.passage),{kind:'own-audio'});
  assert.deepEqual(copy(record.steps),[{band:'bass',hz:72,gain:4},{band:'presence',hz:1650,gain:-2.5},{band:'treble',hz:10200,gain:3},{band:'mids',hz:300,gain:-1.2}]);
  assert.deepEqual(copy(record.blind),{state:'chosen',rounds,differenceLu:.0123});
  assert.equal(record.curve.length,r.GUIDED_RESEARCH_CURVE_POINTS);
  const text=JSON.stringify(record);
  for(const secret of ['My private song','.flac','b'.repeat(64),'Private earphone name','measure-1','predicted'])assert.ok(!text.includes(secret),secret);
  assert.deepEqual(copy(r.parseGuidedResearchRecord(copy(record))),copy(record));
});
await check('Every confirmed setting is kept in order, with the EQ exactly as it is downloaded',()=>{
  assert.deepEqual(copy(record.walk),copy(walk),'a repeated step stays beside the first');
  assert.deepEqual(copy(record.eq),{filters:copy(g.portableFilters(baseline,bands,'tuned')).map(({type,hz,gain,q})=>({type,hz,gain,q})),preamp:g.finishedPreamp(g.portableFilters(baseline,bands,'tuned'))});
  assert.equal(r.guidedResearchRecord({...draft,chosen:'start'}).eq.filters.length,1,'the starting sound has its own EQ');
  assert.deepEqual(copy(record.headphones),{kind:'own'});
  const catalog=r.guidedResearchRecord({...draft,baseline:{...baseline,credit:'Lab (via Catalog)',headphone:'Catalog Phones'}});assert.deepEqual(copy(catalog.headphones),{kind:'catalog',name:'Catalog Phones'});assert.ok(r.parseGuidedResearchRecord(copy(catalog)));
  const full=r.guidedResearchRecord({...draft,walk:Array(g.WALK_MAX).fill(walk[0]),baseline:{...baseline,filters:Array(30).fill({type:'PK',hz:1234.56789012345,gain:-12.3456789012345,q:1.23456789012345})}});
  assert.ok(r.parseGuidedResearchRecord(copy(full)));assert.ok(JSON.stringify(full).length<30000,'the longest run fits in one request');
  const eq=copy(record.eq);
  for(const patch of [{walk:undefined},{walk:[{step:10,bands}]},{walk:[{step:1,bands,note:'x'}]},{walk:[{step:1,bands:bands.slice(1)}]},{eq:null},{eq:{...eq,name:'x'}},{eq:{...eq,preamp:3}},{eq:{...eq,filters:[]}},{eq:{...eq,filters:[{...eq.filters[0],type:'LP'}]}},{headphones:{kind:'none'}},{headphones:{kind:'own',name:'Mine'}},{headphones:{kind:'catalog'}}])
    assert.equal(r.parseGuidedResearchRecord({...copy(record),...patch}),null,JSON.stringify(patch));
});
await check('Private targets, stock starts, noise and library passages are described without names or curves',()=>{
  const local=r.guidedResearchRecord({...draft,baseline:{...baseline,localOnly:true,target:undefined,predicted:undefined},sound:{kind:'noise',seed:5},blind:undefined});
  assert.deepEqual(copy(local.start),{mode:'private-target'});assert.deepEqual(copy(local.passage),{kind:'noise'});assert.deepEqual(copy(local.blind),{state:'none'});
  assert.ok(r.parseGuidedResearchRecord(copy(local)));assert.equal(local.eq,null,'its filters would follow the private target');assert.equal(r.parseGuidedResearchRecord({...copy(local),eq:copy(record.eq)}),null);assert.deepEqual(copy(local.walk),copy(walk));
  const stock=r.guidedResearchRecord({...draft,baseline:{mode:'stock',name:'Headphones as they are',sampleRate:48000,filters:[],preamp:0},sound:{kind:'track',name:'Song title',digest:'c'.repeat(64),trackKey:'pool/song.flac'},blind:{state:'unavailable',reason:'Could not match'}});
  assert.deepEqual(copy(stock.start),{mode:'stock'});assert.deepEqual(copy(stock.passage),{kind:'track',trackKey:'pool/song.flac'});assert.deepEqual(copy(stock.blind),{state:'unavailable'});
  assert.ok(!JSON.stringify(stock).includes('Song title'));assert.ok(r.parseGuidedResearchRecord(copy(stock)));
});
// What the first version sent: three bands with an answer each, and the first pass when there were two.
const earlier=(({earSetup,headphoneType,songChanged,tries,walk,headphones,eq,...rest})=>({...rest,protocol:'guided-research-1',tuningProtocol:g.GUIDED_WHEEL_PROTOCOL,pass:2,
  steps:rest.steps.slice(0,3).map((step,i)=>({...step,answer:i===1?'skipped':'kept',firstPass:otherTry[i]}))}))(copy(record));
await check('Both tries, a changed song and the headphone type are recorded, and the tries must agree with the bands that were kept',()=>{
  const again=r.guidedResearchRecord({...draft,bands:otherTry,tries:{...tries,kept:'again'},headphoneType:'ie',songChanged:true});
  assert.equal(again.headphoneType,'ie');assert.equal(again.songChanged,true);assert.deepEqual(copy(r.parseGuidedResearchRecord(copy(again))),copy(again));
  const near=bands.map(band=>({...band,gain:Math.round((band.gain+.5)*10)/10})),close=r.guidedResearchRecord({...draft,bands:near,tries:{...tries,again:near,kept:'again',how:'close'}});
  assert.ok(r.parseGuidedResearchRecord(copy(close)));
  // A run finished with an earlier method has no tries, and says which method it was.
  const old=r.guidedResearchRecord({...draft,protocol:g.GUIDED_WHEEL_PROTOCOL,tries:undefined});
  assert.deepEqual(copy(old.tries),{state:'none'});assert.ok(r.parseGuidedResearchRecord(copy(old)));
  const done=copy(record.tries);
  for(const patch of [{headphoneType:'earbud'},{headphoneType:undefined},{songChanged:undefined},{songChanged:'yes'},{earSetup:'swapped'},{earSetup:null},{tries:undefined},{tries:{state:'none'}},{tuningProtocol:g.GUIDED_WHEEL_PROTOCOL},{pass:2},
    {tries:{...done,kept:'again'}},{tries:{...done,kept:'average'}},{tries:{...done,how:'close'}},{tries:{...done,note:'x'}},{tries:{...done,again:otherTry.slice(1)}},{tries:{...done,again:otherTry.with(0,{hz:105,gain:13})}},{tries:{...done,first:otherTry}},{tries:{...done,method:'other'}}])
    assert.equal(r.parseGuidedResearchRecord({...copy(record),...patch}),null,JSON.stringify(patch));
});
await check('Records shared in the first version still read, but cannot carry the new fields',()=>{
  assert.deepEqual(copy(r.parseGuidedResearchRecord(copy(earlier))),earlier);
  for(const patch of [{headphoneType:'ie'},{songChanged:false},{tries:{state:'none'}},{walk:[]},{headphones:{kind:'none'}},{eq:null},{pass:1},{steps:record.steps}])assert.equal(r.parseGuidedResearchRecord({...earlier,...copy(patch)}),null,JSON.stringify(patch));
});
await check('The server parser refuses extra fields, names and malformed values',()=>{
  const bad=[
    {...copy(record),filename:'x.wav'},{...copy(record),passage:{kind:'own-audio',name:'x.wav'}},{...copy(record),passage:{kind:'own-audio',digest:'a'.repeat(64)}},
    {...copy(record),start:{mode:'private-target',targetName:'Mine'}},{...copy(record),start:{mode:'target',targetId:'tuning-file-1',targetName:'x'}},
    {...copy(record),protocol:'guided-research-0'},{...copy(record),curve:record.curve.slice(1)},
    {...copy(record),steps:record.steps.map((s,i)=>i?s:{...s,gain:4.25})},{...copy(record),steps:record.steps.map((s,i)=>i?s:{...s,tags:['x']})},
    {...copy(record),blind:{state:'chosen',rounds:rounds.slice(1),differenceLu:0}},{...copy(record),blind:{state:'skipped',rounds,differenceLu:0}},
    {...copy(record),blind:{state:'chosen',rounds:rounds.map(x=>({...x,preferred:'maybe'})),differenceLu:0}},
  ];
  for(const value of bad)assert.equal(r.parseGuidedResearchRecord(value),null,JSON.stringify(value).slice(0,120));
});

const subject='browser:fixture',other='browser:other',session='f'.repeat(64),otherSession='e'.repeat(64);
for(const who of [subject,other,'owner','invite:layout-test-only'])sqlite.prepare('INSERT INTO privacy_accounts(subject_id,submissions_enabled,agreement_version,agreed_at) VALUES(?,1,?,0)').run(who,VOTE_DATA_NOTICE_VERSION);
for(const [hash,who] of [[session,subject],[otherSession,other]])sqlite.prepare('INSERT INTO privacy_sessions(token_hash,subject_id,expires_at) VALUES(?,?,?)').run(hash,who,Date.now()+60000);
sqlite.prepare("INSERT INTO targets(id,name,creator,points,created_at,status) VALUES(?,?,?,'[]',0,'approved')").run(publicId,'Approved name','Fixture');
let who={subjectId:subject,sessionHash:session},agreed=true,agreedAt=n.GUIDED_AGREEMENT_FROM;
const route=load('site/app/api/guided-research/route.ts',{'cloudflare:workers':env,'@/lib/admin-contributions':adminPolicy,'@/lib/public-write-gate':{publicWriteGate:async()=>null},'@/lib/submission-ownership':{dataIdentity:async()=>({...who,submissionsEnabled:agreed,agreedAt})}});
const post=(body,origin='https://fixture.invalid')=>route.POST(new Request('https://fixture.invalid/api/guided-research',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}));
const share={id:draft.runId,noticeVersion:n.GUIDED_RESEARCH_NOTICE_VERSION,record};

await check('Saving needs an agreement that names Guided runs, the current notice, the site origin and a valid record',async()=>{
  agreed=false;assert.equal((await post(share)).status,403,'nothing without the data agreement');agreed=true;
  for(const earlier of [n.GUIDED_AGREEMENT_FROM-1,0,null]){agreedAt=earlier;assert.equal((await post(share)).status,403,'an agreement from before Guided runs were named does not cover them');}
  agreed=false;assert.equal((await post({...share,acknowledged:true})).status,403,'a yes to the one-time question means nothing without the agreement');agreed=true;
  agreedAt=1;assert.equal((await post({...share,id:crypto.randomUUID(),acknowledged:'yes'})).status,403);const asked=crypto.randomUUID();assert.equal((await post({...share,id:asked,acknowledged:true})).status,201,'people who agreed earlier and said yes when asked');
  sqlite.prepare('DELETE FROM submission_owners WHERE record_id=?').run(asked);sqlite.prepare('DELETE FROM guided_tuning_sessions WHERE id=?').run(asked);
  assert.equal(sqlite.prepare('SELECT agreed_at n FROM privacy_accounts WHERE subject_id=?').get(subject).n,0,'their agreement date, which the vote statistics count from, is untouched');agreedAt=n.GUIDED_AGREEMENT_FROM;
  for(const body of [{...share,noticeVersion:'old'},{...share,id:'x'},{...share,record:{...copy(record),extra:1}},{...share,record:earlier}])assert.equal((await post(body)).status,400);
  assert.equal((await post(share,'https://elsewhere.invalid')).status,403);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM guided_tuning_sessions').get().n,0);
});
await check('Both tries are stored as sent',async()=>{
  const id=crypto.randomUUID();assert.equal((await post({...share,id,record:{...copy(record),headphoneType:'ie'}})).status,201);
  const stored=JSON.parse(sqlite.prepare('SELECT record FROM guided_tuning_sessions WHERE id=?').get(id).record);
  assert.equal(stored.headphoneType,'ie');assert.deepEqual(stored.tries,{state:'done',...tries});
  sqlite.prepare('DELETE FROM submission_owners WHERE record_id=?').run(id);sqlite.prepare('DELETE FROM guided_tuning_sessions WHERE id=?').run(id);
});
await check('One record per session: the first save stores it with the approved name, saving again replaces it',async()=>{
  const first=await post(share);assert.equal(first.status,201);
  let rows=sqlite.prepare('SELECT * FROM guided_tuning_sessions').all();assert.equal(rows.length,1);
  assert.equal(rows[0].id,draft.runId);assert.equal(rows[0].notice_version,n.GUIDED_RESEARCH_NOTICE_VERSION);assert.equal(rows[0].start_label,'Approved name');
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
const myData=load('site/app/api/my-data/route.ts',{'@/lib/account-sync-permission':load('site/lib/account-sync-permission.ts',{'@/lib/account-sync-notice.mjs':{ACCOUNT_SYNC_NOTICE_VERSION:'fixture'}}),'@/lib/account-sync-notice.mjs':{ACCOUNT_SYNC_NOTICE_VERSION:'fixture'},'@/lib/admin-contributions':adminPolicy,'@/lib/consent-studies':load('site/lib/consent-studies.ts',{'@/lib/legacy-notice':{RETROSPECTIVE_NOTICE_VERSION:'retrospective-2026-10-18-v1'},'@/lib/request-json':input}),'@/lib/community-notice':{COMMUNITY_NOTICE_VERSION},'@/lib/community-server':load('site/lib/community-server.ts',{'@/lib/community-notice':{COMMUNITY_NOTICE_VERSION}}),'@/lib/personal-research-notice':notice,'@/lib/personal-research-server':permission,'@/lib/listener-nickname':{normalizeListenerNickname:()=>'',listenerNicknameError:()=>null},'@/lib/target-labels':{targetLabelText:s=>s},'@/lib/vote-data-notice':{VOTE_DATA_NOTICE_VERSION},'@/lib/activity-monitoring':{ACTIVITY_MONITORING_NOTICE_VERSION,ACTIVITY_LOG_RETENTION_MS:30*86400000},'cloudflare:workers':env,'@/lib/submission-ownership':ownership,'@/lib/privacy-erasure':erasure,'@/lib/request-json':input});
await check('My Data lists each saved run by its starting point, deletes it on request, and it is not saved again',async()=>{
  const listed=(await (await myData.GET()).json()).records.filter(row=>row.kind==='guided');
  assert.deepEqual(listed.map(row=>row.title).sort(),['Guided tuning session · Approved name','Guided tuning session · Flat reference']);
  await assert.rejects(()=>erasure.eraseData(other,{kind:'guided',id:draft.runId}),/verified ownership/);
  await erasure.eraseData(subject,{kind:'guided',id:draft.runId});
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM guided_tuning_sessions WHERE id=?').get(draft.runId).n,0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM submission_owners WHERE record_kind='guided' AND record_id=?").get(draft.runId).n,0);
  assert.equal(sqlite.prepare('SELECT SUM(deleted_count) n FROM guided_tuning_deletion_totals').get().n,1);
  const back=await post({...share,replaces:true});assert.equal(back.status,409);assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM guided_tuning_sessions WHERE id=?').get(draft.runId).n,0,'a deleted run stays deleted');
  await erasure.eraseData(subject);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM guided_tuning_sessions').get().n,0);
  assert.equal(sqlite.prepare('SELECT SUM(deleted_count) n FROM guided_tuning_deletion_totals').get().n,2);
});
// The page's own side: what the result screen does with a finished run, on a small stand-in for React and the timer.
function openResult({me,answer=()=>Response.json({savedAt:5},{status:201}),start=draft}){
  let current=start,slot=0,dirty=true;const slots=[],sent=[],asked=[],timers=[];
  const react={useRef:value=>(slots[slot]??={current:value},slots[slot++]),useEffect:(run,deps)=>{const at=slot++,old=slots[at];if(old&&deps&&deps.every((d,i)=>Object.is(d,old.deps?.[i])))return;old?.stop?.();slots[at]={deps,stop:run()};}};
  const scope={...globals,Promise,fetch:async(url,init)=>{sent.push({url,...init,body:JSON.parse(init.body)});return answer();},setTimeout:run=>timers.push(run),clearTimeout:id=>{timers[id-1]=null;}};
  const mod={exports:{}};
  vm.runInNewContext(ts.transpileModule(readFileSync('site/app/preference-tuning/guided/use-recorded-run.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{...scope,module:mod,exports:mod.exports,
    require:name=>({react,'react-dom':{flushSync:run=>run()},'@/components/use-consent-prompt':{savedChoices:async()=>{asked.push(1);return me;}},'@/lib/guided-research':r,'@/lib/guided-research-notice':n,'@/lib/guided-tuning':g})[name]});
  const render=()=>{while(dirty){dirty=false;slot=0;mod.exports.useRecordedRun(current,next=>{current=next;dirty=true;});}};
  const settle=async()=>{for(let i=0;i<4;i++){render();for(const run of timers.splice(0,timers.length,...timers.map(()=>null)))run?.();await new Promise(done=>setImmediate(done));}render();};
  return {sent,asked,settle,keep:chosen=>{current={...current,chosen};dirty=true;render();},get draft(){return current;}};
}
const joined={submissionsEnabled:true,agreedAt:n.GUIDED_AGREEMENT_FROM};
await check('A finished run is saved quietly once, and again only when the kept sound changes',async()=>{
  const page=openResult({me:joined});await page.settle();
  assert.equal(page.sent.length,1);assert.equal(page.sent[0].url,'/api/guided-research');
  assert.deepEqual(page.sent[0].body,{id:draft.runId,noticeVersion:n.GUIDED_RESEARCH_NOTICE_VERSION,replaces:false,acknowledged:false,record:copy(record)});
  assert.equal(page.draft.shared.at,5);await page.settle();assert.equal(page.sent.length,1,'the same result is not sent twice');
  assert.ok(g.parseDraft(JSON.stringify({...page.draft,baseline:{...baseline}})),'the saved state is a valid draft');
  page.keep('start');page.keep('tuned');page.keep('start');await page.settle();
  assert.equal(page.sent.length,2,'only the sound they settled on');assert.equal(page.sent[1].body.record.chosen,'start');assert.equal(page.sent[1].body.replaces,true);
});
await check('Nothing leaves the page without an agreement that names Guided runs, from admin or test accounts, or for earlier runs',async()=>{
  for(const me of [null,{},{...joined,submissionsEnabled:false},{...joined,agreedAt:n.GUIDED_AGREEMENT_FROM-1},{...joined,agreedAt:null},{...joined,sharedAdmin:true},{...joined,testOnly:true}]){browser.clear();
    const page=openResult({me});await page.settle();assert.equal(page.sent.length,0,JSON.stringify(me));assert.equal(page.draft.shared,undefined);
  }
  for(const start of [{...draft,protocol:g.GUIDED_WHEEL_PROTOCOL,tries:undefined},{...draft,runId:undefined}]){const page=openResult({me:joined,start});await page.settle();assert.equal(page.sent.length+page.asked.length,0);}
});
await check('People who agreed earlier are asked once; only a yes sends their runs, and it belongs to that agreement',async()=>{
  const me={submissionsEnabled:true,agreedAt:1000};
  // The question itself, on a stand-in for React: when it shows, and what each answer does.
  const visit=async(who,press)=>{
    let slot=0,started=0;const slots=[],jsx=(type,props)=>({type,props}),mod={exports:{}};
    const react={useRef:value=>(slots[slot]??={current:value},slots[slot++]),useState:first=>{const at=slot++;slots[at]??={value:first};return [slots[at].value,next=>{slots[at].value=next;}];}};
    vm.runInNewContext(ts.transpileModule(readFileSync('site/app/preference-tuning/guided/guided-agreement.tsx','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{...globals,AbortSignal,module:mod,exports:mod.exports,
      require:name=>({react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},'@/components/kit':{Sheet:'Sheet',Button:'Button'},'@/components/use-consent-prompt':{savedChoices:async()=>who},'@/lib/guided-research-notice':n})[name]});
    const draw=()=>{slot=0;return mod.exports.useGuidedAgreement();};
    await draw().ask(()=>{started++;});const sheet=draw().dialog;if(!sheet)return {shown:false,started};
    assert.equal(started,0,'the run waits for the answer');
    if(press==='close')sheet.props.onClose();else sheet.props.actions.props.children.find(button=>button.props.children===press).props.onClick();
    return {shown:true,started,gone:!draw().dialog,text:JSON.stringify(sheet)};
  };
  const sends=async who=>{const page=openResult({me:who});await page.settle();return page.sent;};
  browser.clear();assert.equal((await sends(me)).length,0,'nothing before they are asked');
  for(const no of ['Not now','close']){browser.clear();const first=await visit(me,no);assert.deepEqual([first.shown,first.started,first.gone],[true,1,true],'either answer starts the run');assert.equal((await visit(me)).shown,false,'asked once');assert.equal((await sends(me)).length,0);}
  browser.clear();const yes=await visit(me,'Agree');assert.deepEqual([yes.shown,yes.started],[true,1]);assert.match(yes.text,/the settings you confirm at each step, your blind choices and the EQ you end up with/);assert.match(yes.text,/headphone model and song are named only if you picked them from our lists/);assert.match(yes.text,/Never sent:.*your own audio or its name, or your headphone measurement/);
  const sent=await sends(me);assert.equal(sent.length,1);assert.equal(sent[0].body.acknowledged,true);assert.equal((await visit(me)).shown,false);
  assert.equal((await sends({...me,agreedAt:2000})).length,0,'another account or a later agreement does not inherit the yes');assert.equal((await visit({...me,agreedAt:2000},'Not now')).shown,true);
  for(const who of [null,{},joined,{...me,submissionsEnabled:false},{...me,sharedAdmin:true},{...me,testOnly:true}]){browser.clear();const seen=await visit(who);assert.deepEqual([seen.shown,seen.started],[false,1],'no question, and the run starts');}
});
await check('A failed save says nothing and is tried when the result opens again; a deleted record is left alone',async()=>{
  const down=openResult({me:joined,answer:()=>Response.json({error:'x'},{status:503})});await down.settle();await down.settle();
  assert.equal(down.sent.length,1);assert.equal(down.draft.shared,undefined);
  const gone=openResult({me:joined,start:{...draft,chosen:'start',shared:{at:9,signature:JSON.stringify(record)}},answer:()=>Response.json({error:'x'},{status:409})});await gone.settle();await gone.settle();
  assert.equal(gone.sent.length,1);assert.equal(gone.draft.shared.at,9);
});
await check('The agreement and the privacy notice name what is saved, for whom, and what is never sent',()=>{
  const privacy=readFileSync('site/app/privacy/page.tsx','utf8'),box=readFileSync('site/components/comparison-data-settings.tsx','utf8');
  assert.match(box,/EQ exports, EQs you save to My Collection, and Guided tuning results, with the settings at each step, are saved for private research\./);assert.match(box,/\{GUIDED_RESEARCH_NOTICE\}/);
  assert.match(privacy,/id="privacy-guided-tuning"/);assert.match(privacy,/GUIDED_RESEARCH_NOTICE_VERSION/);assert.match(privacy,/GUIDED_AGREEMENT_FROM/);
  assert.match(privacy,/If you agreed earlier, Guided tuning asks you once in each browser, and nothing is sent unless you agree there\. If you do not take part, nothing is sent\./);assert.doesNotMatch(privacy,/Share this session for research/);
  assert.match(privacy,/It does not include your audio, audio fingerprints, file names, song tags, your headphone measurement/);
  for(const text of [/whether your headphones are in-ear or over-ear/,/both of your tries at each band/,/whether you changed the song/,/A deleted result is not saved again\./,/every band after each setting you confirmed, in order, including steps you repeated/,/the EQ on your result screen, with its filters and preamp/,/your headphone model if you chose it from our catalog/,/the EQ is left out too, because its filters follow that target/])assert.match(privacy,text);
  assert.match(privacy,/Device Sync does not copy it\. EQs you choose to save to My Collection/);
  for(const text of [/where the admin can see it/,/every setting you confirmed at each step, including steps you repeated/,/the EQ you ended up with/,/your headphone model if you chose it from our catalog/,/not that target or the full EQ/,/in-ear or over-ear if your measurement says so/,/both of your tries at each band with the one you kept/,/whether you changed the song/,/Your audio, file names, song tags and headphone measurement are not sent\./,/you can delete it in My Data/,/If you don't take part, Guided tuning works the same and nothing is sent\./])assert.match(n.GUIDED_RESEARCH_NOTICE,text);
  assert.ok(n.GUIDED_RESEARCH_NOTICE_VERSION.endsWith('-v3'));
  assert.match(readFileSync('site/lib/maintenance-options.ts','utf8'),/path==="\/api\/guided-research"/);
});
sqlite.close();
console.log(`${checks} Guided research checks passed: requested fields only, no audio, file names, tags or measurements; saved quietly only under an agreement that names Guided runs; one record per run; deleted runs stay deleted; approved names only; test and admin accounts refused; My Data listing, single and full erasure with deletion totals; privacy notice. Fresh synthetic SQLite only.`);
