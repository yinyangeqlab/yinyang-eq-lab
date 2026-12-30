// Shared Guided tuning sessions on the owner research page: owner-only route, attribution, counts and the page panel.
// Fresh synthetic SQLite from every migration; no network and no live data.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import {VOTE_DATA_NOTICE_VERSION} from '../../../site/lib/vote-data-notice.ts';

const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');
for(const file of readdirSync('site/drizzle').filter(f=>/^\d{4}.*\.sql$/.test(f)).sort())sqlite.exec(readFileSync('site/drizzle/'+file,'utf8'));
const db={prepare(sql){return {args:[],bind(...args){this.args=args;return this;},async first(){return sqlite.prepare(sql).get(...this.args)||null;},async all(){return {results:sqlite.prepare(sql).all(...this.args)};},async run(){return sqlite.prepare(sql).run(...this.args);}};},
  async batch(statements){sqlite.exec('BEGIN');try{const out=[];for(const s of statements)out.push(await s.run());sqlite.exec('COMMIT');return out;}catch(error){sqlite.exec('ROLLBACK');throw error;}}};
const ownerToken=crypto.randomUUID()+crypto.randomUUID();
const env={env:{DB:db,OWNER_ANALYTICS_TOKEN:ownerToken}};
const globals={console,Response,Request,Headers,URL,Date,JSON,Number,String,Array,Set,Map,Math,crypto,TextEncoder,TextDecoder,Object,Error,Float32Array,Float64Array,Uint8Array};
const jsxRuntime={jsx:()=>null,jsxs:()=>null,Fragment:null};
const cache=new Map(),shared={};
function load(file,deps={}){
  file=path.resolve(file);if(cache.has(file)&&!Object.keys(deps).length)return cache.get(file);
  const mod={exports:{}};cache.set(file,mod.exports);
  vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{...globals,module:mod,exports:mod.exports,require:name=>{
    if(name in deps)return deps[name];
    if(name in shared)return shared[name];
    if(name==='react/jsx-runtime')return jsxRuntime;
    if(name.startsWith('.'))return load(path.resolve(path.dirname(file),name)+'.ts');
    if(['@/lib/ear-setup','@/lib/guided-research','@/lib/guided-research-notice','@/lib/guided-tuning','@/lib/request-json','@/lib/owner-access','@/lib/autoeq','@/lib/preference-finalize','@/lib/curves','@/lib/eq-loudness'].includes(name))return load(path.resolve('site',name.slice(2))+'.ts',name==='@/lib/owner-access'?{'cloudflare:workers':env}:{});
    throw Error('Unmocked dependency '+name+' in '+file);
  }});
  return mod.exports;
}
const g=load('site/lib/guided-tuning.ts'),r=load('site/lib/guided-research.ts'),n=load('site/lib/guided-research-notice.ts'),input=load('site/lib/request-json.ts');
const adminPolicy=load('site/lib/admin-contributions.ts',{'@/lib/request-json':input});
shared['@/lib/admin-contributions']=adminPolicy;shared['@/lib/request-json']=input;
let checks=0;const check=async(name,fn)=>{await fn();checks++;};
const copy=value=>JSON.parse(JSON.stringify(value));

// Two listeners' runs are saved through the real route: one from their headphones as they are on a library track, one from Flat on pink noise.
const named='browser:named',plain='browser:plain',named_s='a'.repeat(64),plain_s='b'.repeat(64);
for(const who of [named,plain])sqlite.prepare('INSERT INTO privacy_accounts(subject_id,submissions_enabled,agreement_version,agreed_at) VALUES(?,1,?,0)').run(who,VOTE_DATA_NOTICE_VERSION);
for(const [hash,who] of [[named_s,named],[plain_s,plain]])sqlite.prepare('INSERT INTO privacy_sessions(token_hash,subject_id,expires_at) VALUES(?,?,?)').run(hash,who,Date.now()+60000);
sqlite.prepare('INSERT INTO listener_nicknames(subject_id,nickname) VALUES(?,?)').run(named,'Fixture Ears');
let who={subjectId:named,sessionHash:named_s};
const share=load('site/app/api/guided-research/route.ts',{'cloudflare:workers':env,'@/lib/admin-contributions':adminPolicy,'@/lib/public-write-gate':{publicWriteGate:async()=>null},'@/lib/submission-ownership':{dataIdentity:async()=>({...who,submissionsEnabled:true,agreedAt:n.GUIDED_AGREEMENT_FROM})}});
const post=body=>share.POST(new Request('https://fixture.invalid/api/guided-research',{method:'POST',headers:{Origin:'https://fixture.invalid','Content-Type':'application/json'},body:JSON.stringify(body)}));
const bands=[{hz:72,gain:4},{hz:1650,gain:-2.5},{hz:10200,gain:3},{hz:300,gain:-1.2}],other=[{hz:105,gain:2},{hz:2200,gain:0},{hz:7000,gain:1.5},{hz:320,gain:.6}];
const tries={method:g.TRIES_METHOD,first:bands,again:other,kept:'first',how:'blind'};
const rounds=[{tunedSide:'A',preferred:'tuned'},{tunedSide:'B',preferred:'tuned'},{tunedSide:'B',preferred:'start'},{tunedSide:'A',preferred:'none'},{tunedSide:'A',preferred:'tuned'}];
const stock={mode:'stock',name:'Headphones as they are',sampleRate:48000,filters:[],preamp:0};
const stockRun={id:crypto.randomUUID(),record:r.guidedResearchRecord({protocol:g.GUIDED_PROTOCOL,baseline:stock,sound:{kind:'track',name:'Private title',digest:'c'.repeat(64),trackKey:'pool/song.flac'},
  bands,step:0,tries,walk:[{step:0,bands:other},{step:1,bands},{step:5,bands:other},{step:9,bands}],stage:'result',chosen:'tuned',blind:{state:'chosen',rounds,differenceLu:.01}})};
const flatRun={id:crypto.randomUUID(),record:{...r.guidedResearchRecord({protocol:g.GUIDED_WHEEL_PROTOCOL,baseline:stock,sound:{kind:'noise',seed:3},bands,step:0,stage:'result',chosen:'start',
  blind:{state:'skipped',rounds:rounds.slice(0,2)}}),start:{mode:'target',targetId:'flat',targetName:'Anything'},headphones:{kind:'own'}}};
const body=run=>({id:run.id,noticeVersion:n.GUIDED_RESEARCH_NOTICE_VERSION,record:copy(run.record)});
assert.equal((await post(body(stockRun))).status,201);
assert.equal((await post({...body(stockRun),record:{...copy(stockRun.record),chosen:'start'}})).status,200);
who={subjectId:plain,sessionHash:plain_s};assert.equal((await post(body(flatRun))).status,201);
const brokenId=crypto.randomUUID();
sqlite.prepare("INSERT INTO guided_tuning_sessions(id,protocol,notice_version,start_label,record,created_at,updated_at) VALUES(?,?,?,?,?,1,1)").run(brokenId,r.GUIDED_RESEARCH_PROTOCOL,n.GUIDED_RESEARCH_NOTICE_VERSION,'Broken','{"protocol":"old"}');
sqlite.prepare("INSERT INTO guided_tuning_deletion_totals(day,deleted_count) VALUES('2026-12-10',2),('2026-12-11',1)").run();

const admin=load('site/app/api/owner-research/guided/route.ts',{'cloudflare:workers':env});
const get=token=>admin.GET(new Request('https://fixture.invalid/api/owner-research/guided',{headers:token?{Authorization:'Bearer '+token}:{}}));

await check('Only the owner token reads shared sessions',async()=>{
  for(const token of [null,'wrong'.repeat(13),ownerToken.slice(1)]){const response=await get(token);assert.equal(response.status,403);assert.ok(!JSON.stringify(await response.json()).includes(stockRun.id));}
  const response=await get(ownerToken);assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'private, no-store');
});
const data=await (await get(ownerToken)).json();
await check('Each session comes back once, newest first, with its account, nickname and parsed record',()=>{
  assert.equal(data.sessions.length,3);
  const byId=new Map(data.sessions.map(row=>[row.id,row]));
  const a=byId.get(stockRun.id),b=byId.get(flatRun.id);
  assert.equal(a.accountId,named);assert.equal(a.listenerNickname,'Fixture Ears');assert.equal(a.startLabel,'Headphones as they are');
  assert.equal(a.record.chosen,'start','the replacing share is what the owner sees');assert.ok(a.updatedAt>=a.createdAt);assert.equal(a.raw,null);
  assert.equal(b.accountId,plain);assert.equal(b.listenerNickname,null);assert.equal(b.startLabel,'Flat reference');assert.equal(b.record.start.targetName,'Flat reference');
  for(let i=1;i<data.sessions.length;i++)assert.ok(data.sessions[i-1].updatedAt>=data.sessions[i].updatedAt);
  const text=JSON.stringify(data);for(const secret of ['Private title','c'.repeat(64),named_s,plain_s])assert.ok(!text.includes(secret),secret);
});
await check('A record that no longer parses is shown raw instead of hidden',()=>{
  const broken=data.sessions.find(row=>row.id===brokenId);assert.equal(broken.record,null);assert.equal(broken.raw,'{"protocol":"old"}');assert.equal(broken.accountId,null);
});
await check('Deletion totals come from the guided totals table',()=>{
  assert.deepEqual(data.deletionTotals,[{day:'2026-12-11',deletedCount:1},{day:'2026-12-10',deletedCount:2}]);
});

const panel=load('site/components/guided-sessions-admin.tsx',{react:{useCallback:f=>f,useEffect:()=>{},useMemo:f=>f(),useState:v=>[v,()=>{}]},'@/components/admin-table':{},
  '@/lib/music-catalog':{listeningPool:[{filename:'pool/song.flac',title:'Pool Song',artist:'Pool Artist'}]}});
await check('The panel shows blind choices as counts, names passages and lists each band',()=>{
  const a=data.sessions.find(row=>row.id===stockRun.id).record,b=data.sessions.find(row=>row.id===flatRun.id).record;
  assert.equal(panel.blindCounts(a.blind),'Done, 5 rounds: tuning 3 · start 1 · no preference 1');
  assert.equal(panel.blindCounts(b.blind),'Stopped early, 2 rounds: tuning 2 · start 0 · no preference 0');
  assert.equal(panel.blindCounts({state:'none'}),'Not run');assert.equal(panel.blindCounts({state:'unavailable'}),'Unavailable');
  const titles=new Map([['pool/song.flac','Pool Song — Pool Artist']]);
  assert.equal(panel.passageLabel(a.passage,titles),'Pool Song — Pool Artist');assert.equal(panel.passageLabel(b.passage,titles),'Pink noise');
  assert.equal(panel.passageLabel({kind:'own-audio'},titles),"Listener's own audio (not sent)");assert.equal(panel.passageLabel({kind:'track',trackKey:'gone.flac'},titles),'Library track gone.flac');
  assert.equal(panel.stepsLabel(a),'Bass 72 Hz +4.0 dB · Ear gain 1650 Hz -2.5 dB · Treble 10200 Hz +3.0 dB · Mids 300 Hz -1.2 dB');
  // A record from the first version keeps its answers and first pass.
  const old={...a,protocol:'guided-research-1',pass:2,earSetup:undefined,headphoneType:undefined,songChanged:undefined,tries:undefined,steps:a.steps.slice(0,3).map((step,i)=>({...step,answer:['kept','skipped','unjudged'][i],...(i?{}:{firstPass:other[0]})}))};
  assert.equal(panel.stepsLabel(old),'Bass 72 Hz +4.0 dB kept (first pass 105 Hz +2.0 dB) · Ear gain 1650 Hz -2.5 dB skipped · Treble 10200 Hz +3.0 dB not judged');
  assert.equal(panel.headphoneLabel(a),'Not stated');assert.equal(panel.headphoneLabel({...a,headphoneType:'ie',headphones:{kind:'catalog',name:'Catalog Phones'}}),'Catalog Phones · In-ear');assert.equal(panel.headphoneLabel({...a,headphones:{kind:'own'}}),'Their own measurement · Not stated');
  assert.deepEqual([...panel.walkLines(a)],['Overall: Bass 105 Hz +2.0 dB · Ear gain 2200 Hz 0.0 dB · Treble 7000 Hz +1.5 dB · Mids 320 Hz +0.6 dB','Bass: 72 Hz +4.0 dB','Bass, hidden: 105 Hz +2.0 dB','Final choice: Bass 72 Hz +4.0 dB · Ear gain 1650 Hz -2.5 dB · Treble 10200 Hz +3.0 dB · Mids 300 Hz -1.2 dB']);
  assert.deepEqual([...panel.eqLines({...a,eq:{preamp:-15,filters:[{type:'PK',hz:500.04,gain:2,q:1.23456}]}})],['PK 500 Hz +2.0 dB Q 1.235']);assert.equal(panel.eqLines({...a,eq:null}).length,0);assert.equal(panel.walkLines({...a,protocol:'guided-research-1'}).length,0);
  assert.equal(panel.headphoneLabel(old),'Not asked');
  assert.equal(panel.triesLabel(b),'One pass');assert.equal(panel.triesLabel(old),'Two passes, not hidden');assert.equal(panel.triesLabel({...old,pass:1}),'One pass');
  assert.match(panel.triesLabel(a),/^Bass 72 Hz \+4\.0 dB then 105 Hz \+2\.0 dB \(\d\.\d dB apart\) · Ear gain .* · Mids 300 Hz -1\.2 dB then 320 Hz \+0\.6 dB \(\d\.\d dB apart\) · kept the first, chosen blind$/);
  assert.match(panel.triesLabel({...a,songChanged:true,tries:{...a.tries,kept:'again',how:'close'}}),/ · kept the second, tries agreed · changed the song$/);
});
await check('The owner page renders the panel, which reads only the owner route and shows no percentage',()=>{
  const page=readFileSync('site/app/owner-research/page.tsx','utf8'),source=readFileSync('site/components/guided-sessions-admin.tsx','utf8');
  assert.match(page,/import GuidedSessionsAdmin from "@\/components\/guided-sessions-admin";/);assert.match(page,/<GuidedSessionsAdmin \/>/);
  assert.deepEqual([...source.matchAll(/fetch\(["`]([^"`?]+)/g)].map(m=>m[1]),['/api/owner-research/guided']);
  assert.ok(!/%|percent/i.test(source.replace(/\/\/.*$/gm,'')),'blind results stay counts');
  assert.match(readFileSync('infra/pulumi/private-gate.mjs','utf8'),/!owner && path\.startsWith\("\/api\/owner-research"\)\) return json\(\{ error: "Admin access denied\." \}, 403\)/,'the gate keeps /api/owner-research/* owner-only');
});
console.log(`${checks} Guided research admin checks passed: owner token only; one row per shared session with account, nickname and the replacing record; unreadable records shown raw; guided deletion totals; blind choices as counts, passage and band labels; panel on the owner page; gate keeps the route owner-only. Fresh synthetic SQLite only.`);
