import assert from 'node:assert/strict';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import ts from 'typescript';
import { pageSource } from '../page-source.mjs';
import * as storedRows from '../../../site/lib/stored-rows.ts';
import { saveSentRow } from '../../../site/lib/account-sync.mjs';
import { moveMissingRowsLocked } from '../../../site/lib/account-sync-cache.mjs';
// Run the shipped upload/session/vote handlers against disposable browser storage
// and controlled network responses. React effects are covered by browser QA.
const file=process.argv[2]||'site/app/shootout/page.tsx';
const ast=ts.createSourceFile('page.tsx',pageSource(file),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),handlers=new Map();let issueEffect;
function visit(n){if(ts.isCallExpression(n)&&n.expression.getText(ast)==="useEffect"&&n.arguments[0]?.getText(ast).includes('fetch("/api/trials"'))issueEffect=n.arguments[0].getText(ast);if(ts.isFunctionDeclaration(n)&&n.name)handlers.set(n.name.text,n.getText(ast));if(ts.isVariableDeclaration(n)&&n.initializer&&ts.isCallExpression(n.initializer)&&n.initializer.expression.getText(ast)==='useCallback'){const callback=n.initializer.arguments[0];handlers.set(n.name.getText(ast),'const '+n.name.getText(ast)+'='+callback.getText(ast)+';');}ts.forEachChild(n,visit);}visit(ast);
const names=['upload','submitTarget','withdrawTarget','loadRemovals','requestRemoval','cancelRemoval','savePrivate','beginTestMode','resetFeedback','openFeedbackId','advancePair','nextPair','applyOpenPair','sendComparison','vote','saveTrial','changeSection'];
const code=ts.transpileModule(names.map(n=>handlers.get(n)).join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
function load(path){const fixtureModule={exports:{}};vm.runInNewContext(ts.transpileModule(pageSource(path),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{module:fixtureModule,exports:fixtureModule.exports,Error});return fixtureModule.exports;}
const {parseCurve}=load('site/lib/curves.ts'),{compareTargets}=load('site/lib/target-review.ts'),{screenTargetName}=load('site/lib/target-name-policy.ts'),{targetHeadphoneType}=load('site/lib/target-type.ts');
const points=Array.from({length:20},(_,i)=>[20*1000**(i/19),i/10]);
const target=(id,type='ie')=>({id,name:`Reference ${id}`,points,status:'approved',measurement:{type}});
function harness(extra={}){
 const stored=new Map(),calls=[];
 const state={...storedRows,saveSentRow,moveMissingRowsLocked,changeStoredRows:(key,change)=>storedRows.changeStoredRows(key,change,state.localStorage),PRIVATE_TARGETS_KEY:'target-lab-private-targets',levelMatchPassage:false,setPilotSelected(){},sourceCurves:{ready:true},autoEqCatalogId:"synthetic-catalog",sharedAdmin:false,targetVisibility:'private',removalRequests:[],passageRequired:true,setResearchComparisonId(){},Error,AbortSignal,curveVersion:()=>"qa-version",crypto:webcrypto,parseCurve,compareTargets,screenTargetName,targetHeadphoneType,
 name:'Warm reference',creator:'QA',description:'Synthetic',targetCategory:'ie',referenceSystem:'Unknown',submissionKind:'target',targetMeasurementId:'',measurements:[],csv:points.map(p=>p.join(',')).join('\n'),fileName:'curve.csv',curveKind:'original',parentTargetId:'',
 selectedMeasurement:{id:'measurement',name:'QA',type:'ie',points},headphoneType:'ie',rankType:'ie',targets:[target('a')],localTargets:[],testMode:'blind',sessionExpired:false,sessionFinished:false,sessionTrials:[],sessionId:'old',pair:['old-a','old-b'],trialId:'old-trial',revealed:true,busy:false,submissionsEnabled:true,canTest:true,keepLocal:false,localPairSession:null,
 feedbackNonce:2,describeOpen:true,openFeedbackIdRef:{current:'old-feedback-id'},nextComparisonFocusPending:{current:false},autoCollapseSetupRef:{current:true},lastActivityRef:{current:0},lastPersistedRef:{current:0},router:{replace(){}},
 localStorage:{getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v)},
 musicPanelRef:{current:{reset(){},stop(){state.stopped=true;},heard:()=>[6,6],isHashing:()=>false,snapshot:()=>({overlapSeconds:6}),finish:()=>({heardA:6,heardB:6,overlapSeconds:6,intervals:[]})}},
 fitAutoEq:(_raw,p)=>({filters:[{hz:100,q:1,gain:p[0][1]}],rms:0,preamp:0}),
 requireMeasurement:()=>!!state.selectedMeasurement,touchBlind(){},requestSoundCheck:action=>action(),browserVoterId:()=> 'voter',VOTE_DATA_NOTICE_VERSION:'qa',refresh:async()=>{},trials:[],
 fetch:async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return {ok:true,json:async()=>({ok:true})};},
 ...extra};
 Object.defineProperties(state,{playbackTargets:{get:()=>state.allTargets},allTargets:{get:()=>[...state.targets,...state.localTargets]},testPool:{get:()=>[...state.targets,...(state.testMode==='open'?state.localTargets:[])]}});
 for(const key of ['pairProblem','sendAgain','targetEditorOpen','removalRequests','targetVisibility','message','uploadProblem','name','description','curveKind','parentTargetId','csv','fileName','localTargets','pair','trialId','pickA','pickB','testMode','previewMode','heard','revealed','selectedChoice','tab','setupCollapsed','sessionFinished','sessionExpired','sessionId','lastActivity','feedbackNonce','describeOpen','trials','busy','reviewVoteData','headphoneType','rankType','lastResearchSource','commonHeard'])state['set'+key[0].toUpperCase()+key.slice(1)]=v=>{state[key]=typeof v==='function'?v(state[key]):v;};
 state.URL=URL;state.window={location:{href:"http://local.test/shootout"},history:{replaceState(){}},requestAnimationFrame:fn=>fn()};state.document={querySelector:()=>null};
 const context=vm.createContext(state);vm.runInContext(code,context);
 return {state,stored,calls,run:code=>vm.runInContext(code,context)};
}
let passed=0,failed=0;async function test(name,fn){try{await fn();console.log('PASS '+name);passed++;}catch(error){console.error('FAIL '+name+': '+error.message);failed++;}}
for(const flag of ['sessionExpired','sessionFinished'])await test(`Upload resets ${flag}; A/B/tie and Continue work`,async()=>{
 const h=harness({[flag]:true,targetEditorOpen:true});await h.run('upload({preventDefault(){}})');assert.equal(h.state[flag],false);assert.equal(h.state.targetEditorOpen,false);assert.equal(h.state.tab,'shootout');assert.equal(h.state.testMode,'open');assert.equal(h.state.trialId,null);assert.equal(h.state.describeOpen,false);assert.notEqual(h.state.openFeedbackIdRef.current,'old-feedback-id');
 for(const choice of [0,1,2]){const previous=[...h.state.pair];await h.run(`vote(${choice})`);assert.equal(h.state.revealed,true);h.run('nextPair()');assert.equal(h.state.revealed,false);assert.deepEqual([...h.state.pair],[previous[1],previous[0]]);}
 assert.equal(h.state.trials.length,3);assert.equal(new Set(h.state.trials.map(t=>t.id)).size,3);assert.equal(h.calls.filter(c=>c.url==='/api/votes').length,0);
});
await test('Upload can compare against the first target regardless of its historical headphone type',async()=>{const h=harness({targets:[target('wrong','oe'),target('right') ]});await h.run('upload({preventDefault(){}})');assert.equal(h.state.pair[0],h.state.localTargets[0].id);assert.equal(h.state.pair[1],'wrong');});
await test('A target with other-type provenance remains usable',async()=>{const h=harness({targets:[target('wrong','oe')]});await h.run('upload({preventDefault(){}})');assert.equal(h.state.localTargets.length,1);assert.equal(h.state.pair[1],'wrong');});
await test('Larger unrestricted pools advance to a different unordered pair 50 times',async()=>{const h=harness({targets:[target('a'),target('b'),target('c'),target('wrong','oe')],testMode:'open'});await h.run('upload({preventDefault(){}})');for(let i=0;i<50;i++){const before=[...h.state.pair].sort().join(':');h.run('nextPair()');assert.notEqual([...h.state.pair].sort().join(':'),before);assert.ok(h.state.pair.every(id=>h.state.allTargets.some(row=>row.id===id)));}});
for(const [label,extra,pattern] of [['invalid CSV',{csv:'20,3\n100,4'},/at least 10/],['missing parent',{curveKind:'preference',parentTargetId:'missing'},/Select the available/],['empty name',{name:'  '},/Name and creator/],['empty creator',{creator:'  '},/Name and creator/],['blocked name',{name:'fuck'},/profanity/]])await test(`${label} keeps form and existing targets`,async()=>{const h=harness(extra);await h.run('upload({preventDefault(){}})');assert.equal(h.state.localTargets.length,0);assert.match(h.state.uploadProblem,pattern);assert.equal(h.state.message,'');assert.equal(h.state.csv,extra.csv||points.map(p=>p.join(',')).join('\n'));});
await test('Target curve without a raw measurement is saved locally',async()=>{const h=harness({selectedMeasurement:null});await h.run('upload({preventDefault(){}})');assert.equal(h.state.localTargets.length,1);assert.equal(h.state.localTargets[0].measurement,null);assert.equal(h.state.localTargets[0].headphoneType,undefined);assert.equal(h.state.localTargets[0].referenceSystem,'Unknown');assert.equal(h.calls.filter(c=>c.url==='/api/targets').length,0);});
await test('Storage failure keeps input and prevents transition',async()=>{const h=harness();h.state.localStorage.setItem=()=>{throw Error('Storage full');};await h.run('upload({preventDefault(){}})');assert.equal(h.state.localTargets.length,0);assert.equal(h.state.name,'Warm reference');assert.equal(h.state.testMode,'blind');assert.match(h.state.uploadProblem,/Storage full/);});
await test('Preference lineage survives upload; form resets; no submission on upload',async()=>{const h=harness({curveKind:'preference',parentTargetId:'a'});await h.run('upload({preventDefault(){}})');const row=h.state.localTargets[0];assert.equal(row.parentTargetId,'a');assert.equal(row.curveKind,'preference');assert.equal(h.state.curveKind,'original');assert.equal(h.state.parentTargetId,'');assert.equal(h.calls.length,0);assert.equal(JSON.parse(h.stored.get('target-lab-private-targets'))[0].id,row.id);});
await test('A file whose commas could be decimals is refused, and an ordinary one keeps its levels',async()=>{
 const unclear=harness({csv:['Frequency,SPL',...Array.from({length:12},(_,i)=>`${21+i*50},2,6,4`)].join('\n')}),before=unclear.state.localTargets.length;await unclear.run('upload({preventDefault(){}})');
 assert.match(unclear.state.uploadProblem,/^The commas in this file could separate columns or mark decimals\./);assert.equal(unclear.state.localTargets.length,before,'no target is added');
 const rows=Array.from({length:12},(_,i)=>[100*(i+1),70+i/2]),plain=harness({csv:['Frequency,SPL',...rows.map(row=>row.join(','))].join('\n')});await plain.run('upload({preventDefault(){}})');
 assert.equal(plain.state.localTargets.length,before+1);assert.equal(JSON.stringify(plain.state.localTargets.at(-1).points),JSON.stringify(rows.map(([hz,db])=>[hz,db-74.5])),'levels against 1 kHz');
});
await test('A target whose curve is not loaded yet does not stop an upload, and its name still counts',async()=>{
 const h=harness(),before=h.state.localTargets.length;h.state.targets=[...h.state.targets,{id:'source',name:'Warm Reference',points:[],status:'approved'}];await h.run('upload({preventDefault(){}})');
 assert.equal(h.state.localTargets.length,before+1);assert.match(h.state.message,/^Private target ready\..*same name with Warm Reference/);
});
await test('Uploading twice creates distinct comparison IDs and preserves prior results',async()=>{const h=harness();for(let i=0;i<2;i++){h.state.csv=points.map(p=>p.join(',')).join('\n');h.state.name='Warm '+i;await h.run('upload({preventDefault(){}})');await h.run('vote(0)');}assert.equal(h.state.trials.length,2);assert.equal(h.state.localTargets.length,2);assert.notEqual(h.state.trials[0].id,h.state.trials[1].id);});
// The listener's answer has to reach the server for the right target. Session and vote agree with each other, so the server cannot notice an exchange.
await test('Each blind answer is sent for the target that was heard on that side',async()=>{
 for(const [choice,result,vote] of [[0,'a',['a','b']],[1,'b',['b','a']],[2,'tie',null]]){
  const h=harness({targets:[target('a'),target('b')],pair:['a','b'],revealed:false,trialId:'trial-1',testMode:'blind',sessionId:'s'});h.state.window.confirm=()=>true;await h.run(`vote(${choice})`);
  const run=h.calls.find(call=>call.url==='/api/listening-runs').body,sent=h.calls.filter(call=>call.url==='/api/votes').map(call=>call.body);
  assert.deepEqual([run.targetAId,run.targetBId,run.result,run.trialId],['a','b',result,'trial-1']);
  assert.deepEqual(sent.map(body=>[body.winnerId,body.loserId,body.trialId]),vote?[[...vote,'trial-1']]:[]);
 }
});
await test('A refused public submission stays private with the reason; without the agreement nothing is sent',async()=>{
 const refused=harness({targetVisibility:'public'});refused.state.setBusy=()=>{};refused.state.window.confirm=()=>true;refused.state.fetch=async()=>({ok:false,json:async()=>({error:'Refused by the owner'})});
 await refused.run('upload({preventDefault(){}})');await new Promise(r=>setTimeout(r,20));
 assert.equal(refused.state.localTargets.at(-1).status,'local');assert.match(refused.state.message,/Refused by the owner/);
 const undecided=harness({targetVisibility:'public',submissionsEnabled:false});undecided.state.setBusy=()=>{};undecided.state.window.confirm=()=>true;
 await undecided.run('upload({preventDefault(){}})');await new Promise(r=>setTimeout(r,20));
 assert.equal(undecided.calls.length,0);assert.ok(undecided.state.reviewVoteData);assert.equal(undecided.state.localTargets.at(-1).status,'local');
});
for(const failure of ['http','network','malformed'])await test(`Failed listening-run ${failure} retains result and allows Continue`,async()=>{const h=harness({targets:[target('a'),target('b')],pair:['a','b'],revealed:false,trialId:null,testMode:'open',sessionId:'s'});const requests=[];h.state.fetch=async(url,options)=>{requests.push(url+options.body);if(failure==='network')throw Error('Offline');return {ok:false,json:async()=>{if(failure==='malformed')throw SyntaxError('Invalid JSON');return {error:'Synthetic failure'};}};};await h.run('vote(1)');assert.equal(requests.length,2,'one repeat');assert.equal(requests[1],requests[0],'the same request, so it cannot count twice');assert.match(h.state.message,failure==='network'?/could not confirm it/:/submission failed/);assert.equal(h.state.revealed,true);assert.equal(h.state.busy,false);assert.equal(h.state.trials.length,1);h.run('nextPair()');assert.equal(h.state.revealed,false);});
await test('Ranked Continue still clears pair/trial for a fresh server assignment',()=>{const h=harness({targets:[target('a'),target('b')],pair:['a','b'],testMode:'blind'});h.run('nextPair()');assert.equal(h.state.pair,null);assert.equal(h.state.trialId,null);assert.equal(h.state.revealed,false);});
await test('Public choice sends a visibility=public submission and marks the saved row; private never posts',async()=>{
 const pub=harness({targetVisibility:'public'});const calls0=pub.calls;pub.state.fetch=async(url,options)=>{calls0.push({url,body:JSON.parse(options.body)});return {ok:true,json:async()=>({id:'srv-1'})};};pub.state.setBusy=()=>{};pub.state.window.confirm=()=>true;
 await pub.run('upload({preventDefault(){}})');await new Promise(r=>setTimeout(r,20));
 const posts=pub.calls.filter(c=>c.url==='/api/targets');assert.equal(posts.length,1);assert.equal(posts[0].body.visibility,'public');
 const row=JSON.parse(pub.stored.get('target-lab-private-targets'))[0];assert.equal(row.visibility,'public');assert.equal(row.status,'pending');
 const priv=harness();await priv.run('upload({preventDefault(){}})');await new Promise(r=>setTimeout(r,20));
 assert.equal(priv.calls.filter(c=>c.url==='/api/targets').length,0);const prow=JSON.parse(priv.stored.get('target-lab-private-targets'))[0];assert.equal(prow.visibility,'private');assert.equal(prow.status,'local');
});
await test('Withdraw sends DELETE for the submission id and returns the row to private; a refusal keeps it pending',async()=>{
 const row={id:'loc',name:'Mine',points,status:'pending',visibility:'public',submissionId:'srv-1'};
 const h=harness({localTargets:[row]});h.state.setBusy=()=>{};h.state.window.confirm=()=>true;const calls=h.calls;h.stored.set('target-lab-private-targets',JSON.stringify([row]));
 h.state.fetch=async(url,options)=>{calls.push({url,method:options.method,body:JSON.parse(options.body)});return {ok:true,json:async()=>({withdrawn:true})};};
 await h.run(`withdrawTarget(${JSON.stringify(row)})`);
 const sent=calls.find(c=>c.method==='DELETE');assert.equal(sent.url,'/api/targets');assert.equal(sent.body.id,'srv-1');
 const saved=JSON.parse(h.stored.get('target-lab-private-targets'))[0];assert.equal(saved.status,'local');assert.equal(saved.visibility,'private');assert.equal(saved.submissionId,undefined);
 const refused=harness({localTargets:[row]});refused.state.setBusy=()=>{};refused.state.window.confirm=()=>true;refused.stored.set('target-lab-private-targets',JSON.stringify([row]));
 refused.state.fetch=async()=>({ok:false,json:async()=>({error:'already approved'})});
 await refused.run(`withdrawTarget(${JSON.stringify(row)})`);assert.deepEqual(JSON.parse(refused.stored.get('target-lab-private-targets')),[row]);assert.match(refused.state.message,/already approved/);
});
await test('Removal request posts for the approved target, refreshes the list and can be cancelled; a done request returns the row to private',async()=>{
 const row={id:'loc',name:'Mine',points,status:'pending',visibility:'public',submissionId:'srv-1'};
 const h=harness({localTargets:[row]});h.state.setBusy=()=>{};h.state.window.confirm=()=>true;const calls=h.calls;let requests=[];h.stored.set('target-lab-private-targets',JSON.stringify([row]));
 h.state.fetch=async(url,options)=>{if(options&&options.method==='POST'){calls.push({url,method:'POST',body:JSON.parse(options.body)});requests=[{id:'req-1',targetId:'srv-1',status:'pending'}];return {ok:true,json:async()=>({id:'req-1'})};}
  if(options&&options.method==='DELETE'){calls.push({url,method:'DELETE',body:JSON.parse(options.body)});requests=[];return {ok:true,json:async()=>({cancelled:true})};}
  return {ok:true,json:async()=>({requests})};};
 await h.run(`requestRemoval(${JSON.stringify(row)})`);
 assert.equal(calls.find(c=>c.method==='POST').url,'/api/targets/removal-request');assert.equal(calls.find(c=>c.method==='POST').body.id,'srv-1');
 assert.equal(h.state.removalRequests.length,1);assert.equal(h.state.removalRequests[0].status,'pending');assert.match(h.state.message,/Removal requested/);
 await h.run("cancelRemoval('req-1')");assert.equal(calls.find(c=>c.method==='DELETE').body.id,'req-1');assert.equal(h.state.removalRequests.length,0);
 requests=[{id:'req-1',targetId:'srv-1',status:'done'}];await h.run('loadRemovals()');
 const saved=JSON.parse(h.stored.get('target-lab-private-targets'))[0];assert.equal(saved.status,'local');assert.equal(saved.visibility,'private');assert.equal(saved.submissionId,undefined);
});
assert.ok(issueEffect,'the actual trial-issuing effect is present');
const issueCode=ts.transpileModule('const issueTrialEffect='+issueEffect+';issueTrialEffect();',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
for(const tab of ['upload','profile','measurements','rankings','music','shootout'])await test(`Trial preparation is restricted to listening: ${tab}`,async()=>{
 const h=harness({tab,restored:true,pair:null,targets:[target('a'),target('b')]});
 h.state.fetch=async(url,options)=>{h.calls.push({url,method:options?.method});return{ok:true,status:200,json:async()=>({trialId:'synthetic-trial',pair:['a','b']})};};
 h.run(issueCode);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(h.calls.filter(call=>call.url==='/api/trials').length,tab==='shootout'?1:0);
 if(tab!=='shootout')assert.equal(h.state.pair,null);
});
console.log(`${passed} passed; ${failed} failed`);if(failed)process.exitCode=1;
