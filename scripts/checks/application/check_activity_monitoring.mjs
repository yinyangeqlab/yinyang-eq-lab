import{accountSyncFixtureDeps}from'../../account-sync-fixture.mjs';
import contributionPolicy from '../../contribution-policy-fixture.mjs';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as requestJson from '../../../site/lib/request-json.ts';
import * as labels from '../../../site/lib/target-labels.ts';
import * as nicknames from '../../../site/lib/listener-nickname.ts';
import {VOTE_DATA_NOTICE_VERSION} from '../../../site/lib/vote-data-notice.ts';
import {ACTIVITY_MONITORING_NOTICE_VERSION,ACTIVITY_LOG_RETENTION_MS} from '../../../site/lib/activity-monitoring.ts';
const sql=new DatabaseSync(':memory:');
for(const f of readdirSync(new URL('../../../site/drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new URL('../../../site/drizzle/'+f,import.meta.url),'utf8'));
class Statement{constructor(query,args=[]){this.query=query;this.args=args;}bind(...args){return new Statement(this.query,args);}async first(){return sql.prepare(this.query).get(...this.args)||null;}async all(){return{results:sql.prepare(this.query).all(...this.args)};}async run(){if(/^\s*SELECT/i.test(this.query))return this.all();return{meta:{changes:Number(sql.prepare(this.query).run(...this.args).changes)}};}}
const DB={prepare:q=>new Statement(q),batch:async statements=>{sql.exec('BEGIN');try{const out=[];for(const s of statements)out.push(await s.run());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const env={DB,OWNER_ANALYTICS_TOKEN:crypto.randomUUID()+crypto.randomUUID()};
const subject='invite:monitor-fixture',origin='https://fixture.test',session=crypto.randomUUID();let afterIdentity;
sql.prepare('INSERT INTO privacy_accounts(subject_id,submissions_enabled,agreement_version) VALUES(?,1,?)').run(subject,VOTE_DATA_NOTICE_VERSION);
sql.prepare('INSERT INTO private_tester_invites(id,label,code_hash,created_at,code_expires_at) VALUES(?,?,?,?,?)').run('monitor-fixture','Fixture listener','monitor-code',0,9999999999);
const profile=()=>sql.prepare('SELECT * FROM privacy_accounts WHERE subject_id=?').get(subject);
const count=()=>sql.prepare('SELECT count(*) n FROM activity_events').get().n;
const deps={'@/lib/legacy-notice':{RETROSPECTIVE_NOTICE_VERSION:'retrospective-2026-10-18-v1'},'@/lib/admin-contributions':contributionPolicy,'@/lib/listener-nickname':nicknames,'cloudflare:workers':{env},'@/lib/vote-data-notice':{VOTE_DATA_NOTICE_VERSION},'@/lib/activity-monitoring':{ACTIVITY_MONITORING_NOTICE_VERSION,ACTIVITY_LOG_RETENTION_MS},'@/lib/request-json':requestJson,'@/lib/target-labels':labels,'@/lib/privacy-erasure':{dataTables:{},eraseData:()=>{throw Error('No real erasure needed in this consent test');}},'@/lib/submission-ownership':{dataIdentity:async()=>{const a=profile();const identity={subjectId:subject,submissionsEnabled:a.submissions_enabled===1&&a.agreement_version===VOTE_DATA_NOTICE_VERSION,shareMusic:a.share_music===1,agreementVersion:a.agreement_version,agreedAt:a.agreed_at,activityMonitoringEnabled:a.activity_monitoring_enabled===1&&a.activity_monitoring_version===ACTIVITY_MONITORING_NOTICE_VERSION,activityMonitoringVersion:a.activity_monitoring_version};if(afterIdentity){const hook=afterIdentity;afterIdentity=null;hook();}return identity;}}};
function load(path){const context=vm.createContext({exports:{},require:name=>{if(!(name in deps))throw Error('Unexpected dependency '+name);return deps[name];},Date,Request,Response,Headers,URL,crypto,TextEncoder,Uint8Array});vm.runInContext(ts.transpileModule(readFileSync(new URL('../../../'+path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);return context.exports;}
const communityNotice={COMMUNITY_NOTICE_VERSION:'community-preferences-2026-10-19-v1'};deps['@/lib/community-notice']=communityNotice;const communityExports={};vm.runInNewContext(ts.transpileModule(readFileSync('site/lib/community-server.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:communityExports,crypto,require:name=>{if(name in deps)return deps[name];throw Error(name);}});deps['@/lib/community-server']=communityExports;
const personalNotice={PERSONAL_RESEARCH_NOTICE_VERSION:'personal-research-2026-10-18-v1'};deps['@/lib/personal-research-notice']=personalNotice;const personalExports={};vm.runInNewContext(ts.transpileModule(readFileSync('site/lib/personal-research-server.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:personalExports,crypto,require:name=>{if(name in deps)return deps[name];throw Error(name);}});deps['@/lib/personal-research-server']=personalExports;
deps['@/lib/owner-access']=load('site/lib/owner-access.ts');deps['@/lib/activity-contract']=load('site/lib/activity-contract.ts');
deps['@/lib/consent-studies']=load('site/lib/consent-studies.ts');
Object.assign(deps,accountSyncFixtureDeps(deps));
const mine=load('site/app/api/my-data/route.ts'),events=load('site/app/api/activity/route.ts'),admin=load('site/app/api/owner-research/activity/route.ts');
const req=(path,body,extra={})=>new Request(origin+path,{method:body?'POST':'GET',headers:{Origin:origin,'Content-Type':'application/json',...extra},...(body?{body:JSON.stringify(body)}:{})});
const event=(extra={})=>events.POST(req('/api/activity',{sessionId:session,eventType:'heartbeat',route:'/listen',testMode:'blind',testActive:true,...extra}));
const opt=(enabled,extra={})=>mine.PATCH(req('/api/my-data',{submissionsEnabled:true,shareMusic:false,activityMonitoringEnabled:enabled,...extra}));
const acknowledgement={activityMonitoringAcknowledged:true,activityMonitoringNoticeVersion:ACTIVITY_MONITORING_NOTICE_VERSION};
assert.equal((await event()).status,403);assert.equal(count(),0,'Participation alone never authorizes activity');
assert.equal((await opt(true)).status,400);assert.equal((await opt(true,{...acknowledgement,activityMonitoringNoticeVersion:'old'})).status,400);
assert.equal((await opt(true,acknowledgement)).status,200);assert.equal(profile().activity_monitoring_enabled,1);
assert.equal((await event({typedText:'must not be stored',ip:'must not be stored'})).status,200);assert.equal(count(),1);
assert.equal((await event({route:'/shootout?private=secret'})).status,400);
assert.equal((await events.POST(req('/api/activity',{}, {Origin:'https://attacker.test'}))).status,403);
assert.equal((await admin.GET(req('/api/owner-research/activity'))).status,403,'Activity is private to admin');
const authorized=()=>admin.GET(req('/api/owner-research/activity',null,{Authorization:'Bearer '+env.OWNER_ANALYTICS_TOKEN}));
let data=await (await authorized()).json();assert.equal(data.events[0].listener_label,'Fixture listener');assert.equal(data.events[0].test_active,1);assert.ok(!JSON.stringify(data).includes('must not be stored'));
sql.prepare('INSERT INTO activity_events VALUES(?,?,?,?,?,?,?,?,?)').run(crypto.randomUUID(),subject,session,'page_view','/privacy',null,null,0,Date.now()-ACTIVITY_LOG_RETENTION_MS-1000);
await authorized();assert.equal(count(),1,'Old records purged');
for(let i=0;i<125;i++)await event();assert.ok(count()<=120,'Per-account event flood is bounded');
assert.equal((await opt(false)).status,200);assert.equal(count(),0,'Opt-out erases logs');assert.equal((await event()).status,403);assert.equal((await mine.GET()).status,200);
assert.equal((await opt(true,acknowledgement)).status,200);
// Reading My Data still removes entries past the 30-day limit, in the full view and in the choices view.
for(const view of ['','?view=choices']){
  const add=age=>sql.prepare('INSERT INTO activity_events VALUES(?,?,?,?,?,?,?,?,?)').run(crypto.randomUUID(),subject,session,'page_view','/privacy',null,null,0,Date.now()-age);
  add(ACTIVITY_LOG_RETENTION_MS+60000);add(60000);assert.equal(count(),2);
  const read=await mine.GET(req('/api/my-data'+view));assert.equal(read.status,200);assert.equal(count(),1,'Expired activity is removed when saved data is read');
  const body=await read.json();assert.equal(body.activityLogs?.length,view?undefined:1);sql.exec('DELETE FROM activity_events');
}
afterIdentity=()=>{sql.prepare('UPDATE privacy_accounts SET activity_monitoring_enabled=0 WHERE subject_id=?').run(subject);sql.prepare('DELETE FROM activity_events WHERE subject_id=?').run(subject);};
await event();assert.equal(count(),0,'In-flight event cannot recreate logs after consent withdrawal');
await opt(true,acknowledgement);await event();assert.equal(count(),1);
assert.equal((await mine.PATCH(req('/api/my-data',{submissionsEnabled:false,shareMusic:false,activityMonitoringEnabled:false}))).status,200);assert.equal(count(),0);assert.equal(profile().activity_monitoring_enabled,0);
assert.equal((await mine.GET()).status,200,'Data management remains accessible after withdrawal');
sql.prepare("INSERT INTO owner_public_profiles(slug,subject_id,invite_id,policy_at,created_at) VALUES('yinyangeq',?,'monitor-fixture',0,0)").run(subject);
sql.prepare('INSERT INTO activity_events VALUES(?,?,?,?,?,?,?,?,?)').run(crypto.randomUUID(),subject,session,'page_view','/privacy',null,null,0,0);
await opt(false);assert.equal(count(),1,'Protected history survives monitoring opt-out and normal cleanup');let protectedData=await(await mine.GET()).json();assert.equal(protectedData.protectedAccount,true);assert.equal(protectedData.activityLogs.length,1,'Protected participant can view old history while monitoring is off');protectedData=await(await authorized()).json();assert.equal(protectedData.events.length,1,'Admin can view protected old history');assert.equal(protectedData.events[0].retained_indefinitely,1);

// Route and event contract (handoff 2026-12-11, phase 4). Uses a fresh fixture account so the protected-history state above is untouched.
{
  const contract=deps['@/lib/activity-contract'];
  const clientSource=readFileSync(new URL('../../../site/components/privacy-events.tsx',import.meta.url),'utf8'),serverSource=readFileSync(new URL('../../../site/app/api/activity/route.ts',import.meta.url),'utf8'),hookSource=readFileSync(new URL('../../../site/components/use-blind-open-session.tsx',import.meta.url),'utf8'),panelSource=readFileSync(new URL('../../../site/components/activity-monitoring-panel.tsx',import.meta.url),'utf8');
  assert.ok(clientSource.includes('@/lib/activity-contract')&&serverSource.includes('@/lib/activity-contract')&&panelSource.includes('@/lib/activity-contract'),'Client, server and panel share one contract');
  assert.ok(!/new Set\(\["\/"/.test(clientSource)&&!/new Set\(\["\/"/.test(serverSource),'No separate route lists remain');
  assert.ok(!clientSource.includes('target-lab-page-state'),'A pair saved in storage never decides whether a test is active');
  const listenSource=readFileSync(new URL('../../../site/components/listen/blind-open-listen.tsx',import.meta.url),'utf8');
  assert.match(listenSource,/useRunningTestReport\(listenComparisonScreen\(\{ ready, allowed, previewOfOtherMode: starting, open, sessionExpired, sessionFinished, sharedAdmin, setupSheetOpen: headphonesOpen, afterPairSheetOpen: afterOpen && revealed, dataChoicesSheetOpen: !!reviewVoteData, soundCheckShown: !!soundCheckShown \}\), testMode\)/,'r3: the screen passes its real state (sheets included) through the shared derivation');
  assert.match(listenSource,/const soundCheckShown = soundPrompt && allowed && !reviewVoteData;/);assert.match(listenSource,/\{soundCheckShown && <BeforeYouListen/,'The sound check counted as blocking is the one rendered');
  assert.match(listenSource,/const active = allowed && !starting && !\(!open && \(sessionExpired \|\| sessionFinished\)\) && ready;/,'Active is the state that shows the play area');
  assert.ok(!/reportRunningTest|test_started|test_ended/.test(hookSource),'The shared session hook no longer reports tests, so idle tabs cannot send lifecycle events');
  assert.match(hookSource,/if \(!restored \|\| window\.location\.pathname !== TAB_ROUTE\) return; reportShownTab\(tab\)/,'r3: the session hook reports the tab only on the Shootout page (R2: also on Listen)');
  assert.ok(contract.ACTIVITY_ROUTES.includes('/listen'),'Listen, where tests run, is recorded');
  assert.ok(!contract.ACTIVITY_ROUTES.includes('/ear-tuning')&&contract.ACTIVITY_EXCLUSIONS['/ear-tuning'],'The disputed tuning route stays out, with a documented reason');
  for(const route of Object.keys(contract.ACTIVITY_EXCLUSIONS))assert.ok(!contract.ACTIVITY_ROUTES.includes(route),route);
  assert.ok(panelSource.includes('ACTIVITY_COVERAGE')&&/Limited coverage/.test(panelSource),'The panel labels its limited coverage');
  assert.match(readFileSync(new URL('../../../site/lib/activity-history.ts',import.meta.url),'utf8'),/currently reporting a Blind or Open comparison on screen and ready: the session’s latest event, sent in the last \$\{windowSeconds\} seconds, said so/,'The panel describes its actual rule: the latest event within the window');
  assert.match(readFileSync(new URL('../../../site/lib/activity-history.ts',import.meta.url),'utf8'),/Counted by the server across all opted-in activity, not only the events loaded below/,'The count comes from the server summary, not the loaded events (behavior in check_activity_history.mjs)');
  // Lifecycle tracker: normalized before comparing; events only for real changes.
  const plain=v=>JSON.parse(JSON.stringify(v));
  contract.clearRunningTest();
  assert.deepEqual([1,2,3].map(()=>plain(contract.reportRunningTest({active:false,mode:'blind'}))),[[],[],[]],'Idle reports with a mode never emit an end (was changed=true three times)');
  assert.deepEqual(plain(contract.reportRunningTest({active:true,mode:'personal'})),[],'An unsupported mode is never active');
  assert.deepEqual(plain(contract.reportRunningTest({active:true,mode:'blind'})),['test_started']);
  assert.deepEqual(plain(contract.reportRunningTest({active:true,mode:'blind'})),[],'No repeat start');
  assert.deepEqual(plain(contract.reportRunningTest({active:true,mode:'open'})),['test_ended','test_started'],'A mode change on the same page ends one test and starts the next');
  assert.deepEqual(plain(contract.clearRunningTest()),['test_ended']);assert.deepEqual(plain(contract.clearRunningTest()),[],'A second unmount sends nothing');
  // Client payloads.
  const ev=(route,type='heartbeat')=>{const body=contract.activityEvent(session,type,route);return body&&plain(body);};
  assert.deepEqual(ev('/listen'),{sessionId:session,eventType:'heartbeat',route:'/listen',testActive:false},'Direct entry with nothing running');
  contract.reportShownTab('rankings');
  assert.deepEqual(ev('/shootout'),{sessionId:session,eventType:'heartbeat',route:'/shootout',shootoutTab:'rankings',testActive:false},'Rankings tab: no active test');
  assert.equal(ev('/listen','test_started'),null,'No start without a running test');
  contract.reportRunningTest({active:true,mode:'open'});
  assert.deepEqual(ev('/listen'),{sessionId:session,eventType:'heartbeat',route:'/listen',testMode:'open',testActive:true},'A running test on Listen');
  assert.deepEqual(ev('/listen','test_ended'),{sessionId:session,eventType:'test_ended',route:'/listen',testActive:false},'An end is always inactive');
  assert.equal(ev('/shootout','test_started'),null,'Lifecycle events are never sent off Listen');
  assert.equal(ev('/shootout').testActive,false,'Even a running store never claims a test on another page');
  contract.clearRunningTest();contract.reportShownTab(null);
  // Client tab scope: no shootout_tab event or tab field off the Shootout page.
  contract.reportShownTab('music');
  assert.equal(ev('/listen','shootout_tab'),null,'R2 sent shootout_tab from Listen');assert.equal(ev('/privacy','shootout_tab'),null);
  assert.equal(ev('/privacy').shootoutTab,undefined,'No tab field on other pages');
  assert.deepEqual(ev('/shootout','shootout_tab'),{sessionId:session,eventType:'shootout_tab',route:'/shootout',shootoutTab:'music',testActive:false});
  contract.reportShownTab(null);assert.equal(ev('/shootout','shootout_tab'),null,'No tab event without a known tab');
  // Phases from the actual screen state: sheets and hidden tabs pause, leaving ends.
  {
    const base={ready:true,allowed:true,previewOfOtherMode:false,open:false,sessionExpired:false,sessionFinished:false,sharedAdmin:false,setupSheetOpen:false,afterPairSheetOpen:false,dataChoicesSheetOpen:false,soundCheckShown:false};
    const phase=(over,visible=true)=>contract.comparisonPhase({...contract.listenComparisonScreen({...base,...over}),visible});
    assert.equal(phase({}),'running');
    for(const sheet of ['setupSheetOpen','afterPairSheetOpen','dataChoicesSheetOpen','soundCheckShown'])assert.equal(phase({[sheet]:true}),'paused',`${sheet} pauses (R2: active behind it)`);
    assert.equal(phase({},false),'paused','A hidden tab pauses');
    for(const off of [{ready:false},{allowed:false},{previewOfOtherMode:true},{sessionExpired:true},{sessionFinished:true},{sharedAdmin:true}])assert.equal(phase(off),'none',JSON.stringify(off));
    assert.equal(phase({open:true,sessionExpired:true}),'running','Open has no session expiry');
    const walk=steps=>{contract.clearRunningTest();return steps.map(([p,m])=>plain(contract.reportComparison(p,m)));};
    assert.deepEqual(walk([['paused','blind'],['paused','blind'],['running','blind']]),[[],[],['test_started']],'Background load or behind a sheet: no start until it really runs');
    assert.deepEqual(walk([['running','blind'],['paused','blind'],['running','blind'],['none','blind']]),[['test_started'],[],[],['test_ended']],'Hiding pauses without an end, resuming sends no second start');
    assert.deepEqual(walk([['running','blind'],['paused','blind'],['paused','open'],['running','open']]),[['test_started'],[],['test_ended'],['test_started']],'A mode change while paused ends the test; the next starts when it runs');
    assert.deepEqual(walk([['paused','blind'],['none','blind']]),[[],[]],'Never started, never ended');
    assert.deepEqual(walk([['running','personal']]),[[]],'Unsupported mode');
    contract.clearRunningTest();contract.reportComparison('running','blind');assert.equal(contract.runningTest().active,true);
    contract.reportComparison('paused','blind');assert.equal(contract.runningTest().active,false,'Heartbeats while paused report no test');
    assert.deepEqual(plain(contract.clearRunningTest()),['test_ended'],'Leaving while paused ends a started test');
  }
  // The mounted hook (site/components/use-running-test.ts) in React, with a minimal browser stub.
  {
    const {createRequire}=await import('node:module');const require=createRequire(import.meta.url);
    const React=require('react'),{createRoot}=require('react-dom/client');
    const sent=[],saved={window:globalThis.window,document:globalThis.document,CustomEvent:globalThis.CustomEvent,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
    const listeners=new Set(),doc={activeElement:null,visibilityState:'hidden',addEventListener:(t,f)=>t==='visibilitychange'&&listeners.add(f),removeEventListener:(t,f)=>listeners.delete(f)};
    globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.CustomEvent=class{constructor(type,init){this.type=type;this.detail=init?.detail;}};
    globalThis.window={HTMLIFrameElement:class{},document:doc,addEventListener(){},removeEventListener(){},dispatchEvent:e=>{sent.push(e.detail.eventType);return true;}};globalThis.document=doc;
    const hookExports={};vm.runInNewContext(ts.transpileModule(readFileSync('site/components/use-running-test.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:hookExports,window:globalThis.window,document:doc,CustomEvent:globalThis.CustomEvent,require:name=>name==='react'?React:name==='@/lib/activity-contract'?contract:(()=>{throw Error(name);})()});
    const base={ready:true,allowed:true,previewOfOtherMode:false,open:false,sessionExpired:false,sessionFinished:false,sharedAdmin:false,setupSheetOpen:false,afterPairSheetOpen:false,dataChoicesSheetOpen:false,soundCheckShown:false};
    const Screen=({state,mode})=>{hookExports.useRunningTestReport(contract.listenComparisonScreen(state),mode);return null;};
    const container={nodeType:1,nodeName:'DIV',tagName:'DIV',namespaceURI:'http://www.w3.org/1999/xhtml',firstChild:null,lastChild:null,childNodes:[],ownerDocument:{nodeType:9,addEventListener(){},removeEventListener(){}},addEventListener(){},removeEventListener(){}};
    contract.clearRunningTest();
    const root=createRoot(container),show=(over,mode='blind')=>React.act(()=>root.render(React.createElement(Screen,{state:{...base,...over},mode})));
    const visibility=v=>React.act(()=>{doc.visibilityState=v;for(const f of listeners)f();});
    const step=(label,action,expected)=>{sent.length=0;action();assert.deepEqual(sent,expected,label);};
    step('Loaded in a background tab, ready: nothing (R2: start)',()=>show({}),[]);
    step('Tab shown: one start',()=>visibility('visible'),['test_started']);
    step('Re-render while running: nothing',()=>show({}),[]);
    step('Tab hidden: paused, no end (R2: no visibility handling)',()=>visibility('hidden'),[]);
    step('Tab shown again: no second start',()=>visibility('visible'),[]);
    step('Data Choices sheet over it: paused, nothing',()=>show({dataChoicesSheetOpen:true}),[]);
    step('Sound check over it: still paused',()=>show({soundCheckShown:true}),[]);
    step('Sheets closed: running again, no second start',()=>show({}),[]);
    step('Restored pair still loading: ends',()=>show({ready:false}),['test_ended']);
    step('Not ready, re-rendered: nothing',()=>show({ready:false}),[]);
    step('Ready again behind the setup sheet: nothing yet',()=>show({setupSheetOpen:true}),[]);
    step('Setup sheet closed: one start',()=>show({}),['test_started']);
    step('Mode change on the same page: end, then start',()=>show({},'open'),['test_ended','test_started']);
    step('Preview of another mode: ends',()=>show({previewOfOtherMode:true},'open'),['test_ended']);
    step('Back, then private test: nothing',()=>show({sharedAdmin:true},'open'),[]);
    show({},'open');visibility('hidden');
    sent.length=0;React.act(()=>root.unmount());assert.deepEqual(sent,['test_ended'],'Navigating away while hidden ends the started test');
    const idleRoot=createRoot(container);sent.length=0;React.act(()=>idleRoot.render(React.createElement(Screen,{state:{...base,soundCheckShown:true},mode:'bring'})));React.act(()=>idleRoot.unmount());assert.deepEqual(sent,[],'A mount behind the sound check and an unmount sends nothing');
    globalThis.document=saved.document;
    globalThis.window=saved.window;globalThis.CustomEvent=saved.CustomEvent;globalThis.IS_REACT_ACT_ENVIRONMENT=saved.act;
  }
  // Server, with a separate opted-in account.
  const other='invite:monitor-contract';sql.prepare('INSERT INTO privacy_accounts(subject_id,submissions_enabled,agreement_version,activity_monitoring_enabled,activity_monitoring_version) VALUES(?,1,?,1,?)').run(other,VOTE_DATA_NOTICE_VERSION,ACTIVITY_MONITORING_NOTICE_VERSION);
  const before=sql.prepare('SELECT count(*) n FROM activity_events WHERE subject_id=?');
  const post=async body=>{const saved=deps['@/lib/submission-ownership'].dataIdentity;deps['@/lib/submission-ownership'].dataIdentity=async()=>({subjectId:other,submissionsEnabled:true,activityMonitoringEnabled:true,activityMonitoringVersion:ACTIVITY_MONITORING_NOTICE_VERSION});try{return await events.POST(req('/api/activity',{sessionId:session,eventType:'heartbeat',...body}));}finally{deps['@/lib/submission-ownership'].dataIdentity=saved;}};
  const latest=()=>sql.prepare('SELECT route,test_active,test_mode,shootout_tab FROM activity_events WHERE subject_id=? ORDER BY rowid DESC LIMIT 1').get(other);
  assert.equal((await post({route:'/shootout',shootoutTab:'rankings',testMode:'blind',testActive:true})).status,200);
  assert.deepEqual({...latest()},{route:'/shootout',test_active:0,test_mode:null,shootout_tab:'rankings'},'An old client claiming a test on rankings is stored as no test');
  assert.equal((await post({route:'/listen',testMode:'blind',testActive:true})).status,200);assert.deepEqual({...latest()},{route:'/listen',test_active:1,test_mode:'blind',shootout_tab:null});
  assert.equal((await post({route:'/listen',testMode:'blind',testActive:false})).status,200);assert.equal(latest().test_mode,null,'No mode without an active test');
  assert.equal((await post({route:'/ear-tuning'})).status,400,'Excluded routes are refused');
  // Server tab scope (tab stored on /privacy and on an active /listen event).
  assert.equal((await post({route:'/privacy',shootoutTab:'rankings'})).status,200);assert.equal(latest().shootout_tab,null,'A tab off Shootout is dropped');
  assert.equal((await post({route:'/listen',testMode:'blind',testActive:true,shootoutTab:'rankings'})).status,200);assert.deepEqual({...latest()},{route:'/listen',test_active:1,test_mode:'blind',shootout_tab:null},'An active Listen event stores no tab');
  assert.equal((await post({route:'/listen',eventType:'shootout_tab',shootoutTab:'music'})).status,400,'A shootout_tab event off Shootout is refused');
  assert.equal((await post({route:'/shootout',eventType:'shootout_tab',shootoutTab:'nonsense'})).status,400,'A shootout_tab event needs a known tab');
  assert.equal((await post({route:'/shootout',eventType:'shootout_tab',shootoutTab:'music'})).status,200);assert.equal(latest().shootout_tab,'music');
  // Impossible combinations are refused; ends are stored inactive.
  assert.equal((await post({route:'/listen',testMode:'personal',testActive:true})).status,400,'An unsupported mode cannot be active');
  assert.equal((await post({route:'/listen',testActive:true})).status,400,'An active claim needs a mode');
  assert.equal((await post({route:'/listen',eventType:'test_started',testActive:false})).status,400,'A start needs an active test');
  assert.equal((await post({route:'/listen',eventType:'test_started',testActive:true,testMode:'personal'})).status,400,'A start needs a supported mode');
  assert.equal((await post({route:'/shootout',eventType:'test_ended'})).status,400,'Lifecycle events only come from Listen');
  assert.equal((await post({route:'/my-data',eventType:'test_started',testActive:true,testMode:'blind'})).status,400);
  assert.equal((await post({route:'/listen',eventType:'test_ended',testActive:true,testMode:'blind'})).status,200);assert.deepEqual({...latest()},{route:'/listen',test_active:0,test_mode:null,shootout_tab:null},'An end is stored inactive whatever the client claims');
  assert.equal((await post({route:'/listen',eventType:'test_started',testActive:true,testMode:'bring'})).status,200);assert.deepEqual({...latest()},{route:'/listen',test_active:1,test_mode:'bring',shootout_tab:null});
  for(const route of contract.ACTIVITY_ROUTES){assert.equal((await post({route})).status,200,route);}
  assert.equal(before.get(other).n,contract.ACTIVITY_ROUTES.length+8);
  assert.equal((await events.POST(req('/api/activity',{sessionId:session,eventType:'heartbeat',route:'/listen',testActive:true}))).status,403,'Opt-out still refuses events on the new Listen route');
  console.log('PASS activity contract: one route list, Listen recorded, /ear-tuning excluded with a reason; lifecycle events only for real changes from the visible, ready comparison (idle tabs, restoration, failed loading, pause, resume, same-page mode change and unmount exercised through the mounted hook); impossible route, event, mode and active combinations refused; ends stored inactive; panel wording matches its window. r3: phases from the real Listen screen state (setup, after-pair, data choices and sound check sheets pause; a hidden or background tab pauses and sends no start; leaving ends), shootout_tab events and tab fields only on Shootout, on client and server.');
}
console.log('Activity monitoring passed: separate current consent, refusal and withdrawal, admin-only labels/timeline, minimized event fields, exact routes, 30-day purge, flood limit, origin protection and concurrent opt-out race. Synthetic SQLite only.');sql.close();
