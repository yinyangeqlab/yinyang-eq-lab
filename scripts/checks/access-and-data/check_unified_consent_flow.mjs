import assert from 'node:assert/strict';import{readFileSync}from'node:fs';import vm from'node:vm';import ts from'typescript';
import{VOTE_DATA_NOTICE_VERSION}from'../../../site/lib/vote-data-notice.ts';import{ACTIVITY_MONITORING_NOTICE_VERSION}from'../../../site/lib/activity-monitoring.ts';import{PERSONAL_RESEARCH_NOTICE_VERSION}from'../../../site/lib/personal-research-notice.ts';import{COMMUNITY_NOTICE_VERSION}from'../../../site/lib/community-notice.ts';
const deps={'@/lib/account-sync-notice.mjs':{ACCOUNT_SYNC_NOTICE_VERSION:'account-sync-2026-10-19-v1'},'@/lib/legacy-notice':{RETROSPECTIVE_NOTICE_VERSION:'retrospective-2026-10-18-v1'},'@/lib/vote-data-notice':{VOTE_DATA_NOTICE_VERSION},'@/lib/activity-monitoring':{ACTIVITY_MONITORING_NOTICE_VERSION},'@/lib/personal-research-notice':{PERSONAL_RESEARCH_NOTICE_VERSION},'@/lib/community-notice':{COMMUNITY_NOTICE_VERSION}};
const choices={};vm.runInNewContext(ts.transpileModule(readFileSync('site/lib/participation-choices.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:choices,require:name=>deps[name]});
async function fixture(saved,search,{editorProps={},holdLoad=false,holdSave=false,loadError=false,saveError=false,conflict=null}={}){let index=0,effectIndex=0;let releaseLoad;const states=[],effects=[],effectDeps=[],requests=[],destinations=[];const Dialog=()=>null;const jsx=(type,props)=>({type,props:props||{}});const react={useState:initial=>{const n=index++;if(!(n in states))states[n]=initial;return[states[n],value=>{states[n]=typeof value==='function'?value(states[n]):value;}];},useEffect:(fn,deps)=>{const n=effectIndex++;if(!react.started){effects.push(fn);effectDeps[n]=deps;return;}if(deps&&effectDeps[n]&&deps.some((value,i)=>!Object.is(value,effectDeps[n][i]))){effectDeps[n]=deps;fn();}}};
 react.useRef=initial=>react.useState({current:initial})[0];
 const exports={};vm.runInNewContext(ts.transpileModule(readFileSync('site/components/data-choices-editor.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:name=>name==='react'?react:name==='react/jsx-runtime'?{jsx,jsxs:jsx}:name==='@/components/comparison-data-settings'?{default:Dialog}:name==='@/lib/browser-data'?{notifySharingChoicesChanged:()=>{}}:name==='@/lib/participation-choices'?choices:deps[name],URLSearchParams,Event,window:{location:{search,replace:path=>destinations.push(path),assign:path=>destinations.push(path)},dispatchEvent:()=>{}},localStorage:{setItem:()=>{}},fetch:async(url,options)=>{requests.push({url,options});if(options?.method==='PATCH'){if(holdSave)return new Promise(()=>{});if(conflict){saved=conflict;conflict=null;return Response.json({error:'Your choices changed in another tab or window, so nothing was saved. Check your current choices, then save again.'},{status:409});}return saveError?Response.json({error:'Synthetic save failure'},{status:503}):Response.json({ok:true});}if(holdLoad)return new Promise(resolve=>{releaseLoad=()=>resolve(Response.json(saved));});return loadError?Response.json({error:'Synthetic load failure'},{status:503}):Response.json(saved);},Response});
 const render=()=>{index=0;effectIndex=0;const root=exports.default(editorProps);react.started=true;return root;};const walk=node=>!node||typeof node!=='object'?[]:Array.isArray(node)?node.flatMap(walk):[node,...walk(node.props?.children)];render();for(const effect of effects)effect();await new Promise(resolve=>setTimeout(resolve,0));const dialog=()=>walk(render()).find(node=>node.type===Dialog)?.props;
 return{dialog,requests,destinations,releaseLoad:()=>releaseLoad?.()};}
const base={historicalStudies:[{id:'00000000-0000-4000-8000-000000000001',opted_in:0,sealed:0}],submissionsEnabled:false,shareMusic:false,activityMonitoringEnabled:false,personalResearchEnabled:false,communityEnabled:false,nickname:'',sharedAdmin:false,testOnly:false};
const first=await fixture(base,'?return_to=/my-profile');let p=first.dialog();assert.ok(p);assert.equal(p.personalResearch,false);assert.equal(p.community,false);assert.equal(first.requests.length,1,'Loading never saves permissions');p.onSubmitChange(true);p.onMusicChange(true);p.onActivityMonitoringChange(true);p.onPersonalResearchChange(true);p.onCommunityChange(true);p.onSyncChange(true);p.onHistoricalChange(base.historicalStudies[0].id,true);p=first.dialog();p.onSave();await new Promise(resolve=>setTimeout(resolve,0));const body=JSON.parse(first.requests[1].options.body);for(const key of ['submissionsEnabled','shareMusic','activityMonitoringEnabled','personalResearchEnabled','communityEnabled','personalResearchAcknowledged','communityAcknowledged'])assert.equal(body[key],true,key);assert.equal(body.syncEnabled,true);assert.equal(body.syncAcknowledged,true);assert.equal(body.syncNoticeVersion,'account-sync-2026-10-19-v1');assert.equal(body.retrospectiveChoices[0].enabled,true);assert.equal(body.retrospectiveAcknowledged,true);assert.equal(body.personalResearchNoticeVersion,PERSONAL_RESEARCH_NOTICE_VERSION);assert.equal(body.communityNoticeVersion,COMMUNITY_NOTICE_VERSION);assert.equal(first.destinations.at(-1),'/my-profile');
const saved={...base,submissionsEnabled:true,agreementVersion:VOTE_DATA_NOTICE_VERSION,shareMusic:true,activityMonitoringEnabled:true,activityMonitoringVersion:ACTIVITY_MONITORING_NOTICE_VERSION,personalResearchEnabled:true,communityEnabled:true};
const existing=await fixture(saved,'?review=1&return_to=/my-data');p=existing.dialog();assert.ok(p.returning);assert.equal(p.personalResearch,true);assert.equal(p.community,true);assert.equal(p.changed,false);p.onPersonalResearchChange(false);p.onCommunityChange(false);p=existing.dialog();assert.equal(p.changed,true);p.onClose();assert.equal(existing.requests.length,1,'Closing review never accepts or withdraws consent');assert.equal(existing.destinations.at(-1),'/my-data');
const unchanged=await fixture({...saved,personalResearchEnabled:false,communityEnabled:false},'?review=1');assert.equal(unchanged.dialog().personalResearch,false);assert.equal(unchanged.dialog().community,false,'Old research consent must not expand automatically');assert.equal(unchanged.dialog().syncEnabled,false,'Research consent alone must not enable account sync');
const bypass=await fixture(saved,'?return_to=https://untrusted.invalid');assert.equal(bypass.destinations.at(-1),'/music-library','Return destination is an allowlisted local path');
// Every guarded tool must have a one-action exit for a visitor who has not agreed.
for(const path of ['/music-library','/preference-tuning','/personal-tuning','/shootout','/shootout/personal']){
 const cancelled=await fixture(base,'?return_to='+encodeURIComponent(path));
 cancelled.dialog().onSubmitChange(true); // A checked draft is not a saved agreement.
 cancelled.dialog().onClose();
 assert.equal(cancelled.destinations.at(-1),'/','Unsaved entry must return to Welcome: '+path);
 assert.equal(cancelled.requests.length,1,'Cancel must not submit consent');
 const reviewed=await fixture(saved,'?review=1&return_to='+encodeURIComponent(path));
 reviewed.dialog().onSubmitChange(false);reviewed.dialog().onClose();
 assert.equal(reviewed.destinations.at(-1),path,'Cancel an opt-out draft using the saved agreement');
 assert.equal(reviewed.requests.length,1);
}
for(const options of [{holdLoad:true},{loadError:true}]){
 const unavailable=await fixture(base,'?return_to=/preference-tuning',options);
 assert.equal(unavailable.dialog().closeDisabled,false,'Loading/errors never trap the visitor');
 unavailable.dialog().onClose();assert.equal(unavailable.destinations.at(-1),'/');
 assert.equal(unavailable.requests.length,1);
}
const late=await fixture(saved,'?return_to=/preference-tuning',{holdLoad:true});late.dialog().onClose();late.releaseLoad();await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(late.destinations,['/'],'A late saved-settings response must not reopen a tool after cancellation');
const declined=await fixture(base,'?return_to=/music-library');declined.dialog().onSave();
await new Promise(resolve=>setTimeout(resolve,0));assert.equal(declined.destinations.at(-1),'/','A saved initial opt-out returns to Welcome');
let callbacks=0;
const withdrawal=await fixture(saved,'?review=1&return_to=/preference-tuning',{editorProps:{onSaved:()=>{callbacks++;}}});
withdrawal.dialog().onSubmitChange(false);withdrawal.dialog().onSave();
await new Promise(resolve=>setTimeout(resolve,0));assert.equal(withdrawal.destinations.at(-1),'/my-data?participation=off');
assert.equal(callbacks,0,'Do not reload the parent before the saved opt-out redirect');
const rejected=await fixture(base,'?return_to=/music-library',{saveError:true});rejected.dialog().onSubmitChange(true);rejected.dialog().onSave();
await new Promise(resolve=>setTimeout(resolve,0));assert.equal(rejected.destinations.length,0);assert.equal(rejected.dialog().error,'Synthetic save failure');
rejected.dialog().onClose();assert.equal(rejected.destinations.at(-1),'/');
const pending=await fixture(base,'?return_to=/music-library',{holdSave:true});pending.dialog().onSubmitChange(true);pending.dialog().onSave();
await new Promise(resolve=>setTimeout(resolve,0));assert.equal(pending.dialog().closeDisabled,true);pending.dialog().onClose();assert.equal(pending.destinations.length,0,'Wait for an in-flight consent write');
let embeddedClosed=0;
const embedded=await fixture(saved,'?review=1',{editorProps:{forceReview:true,onClose:()=>{embeddedClosed++;}}});embedded.dialog().onClose();assert.equal(embeddedClosed,1);assert.equal(embedded.destinations.length,0,'Embedded measurement review closes in place');
// A stale editor (Codex consent-wording re-review, P2): an editor that loaded while participating sends the agreement
// time it loaded. When the server refuses the save because the choices changed elsewhere, the editor loads the current
// choices again and says why, without leaving the page. A first agreement and a withdrawal send no loaded time.
{
 const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(JSON.parse(first.requests[1].options.body).expectedAgreedAt,undefined,'A first agreement sends no loaded agreement time');
 const loadedAt=1_790_000_000_000,withdrawnElsewhere={...saved,agreedAt:loadedAt,submissionsEnabled:false,shareMusic:false,activityMonitoringEnabled:false,personalResearchEnabled:false,communityEnabled:false};
 const stale=await fixture({...saved,agreedAt:loadedAt},'?review=1&return_to=/my-data',{conflict:withdrawnElsewhere});
 stale.dialog().onMusicChange(false);stale.dialog().onSave();await tick();
 const sent=JSON.parse(stale.requests[1].options.body);
 assert.equal(sent.expectedAgreedAt,loadedAt,'A returning save carries the agreement time it loaded');assert.equal(sent.acknowledged,true);assert.equal(sent.shareMusic,false);
 stale.dialog();await tick();const reloaded=stale.dialog();
 assert.deepEqual(stale.requests.map(request=>request.options?.method||'GET'),['GET','PATCH','GET'],'A refused save loads the current choices again');
 assert.match(reloaded.error,/^Your choices changed in another tab or window, so nothing was saved\./);
 assert.equal(reloaded.returning,false);assert.equal(reloaded.submit,false,'The form now shows the withdrawal made elsewhere');assert.equal(reloaded.busy,false);
 assert.deepEqual(stale.destinations,[],'Nothing navigates away');
 const leaving=await fixture({...saved,agreedAt:loadedAt},'?review=1&return_to=/my-data');leaving.dialog().onSubmitChange(false);leaving.dialog().onSave();await tick();
 assert.equal(JSON.parse(leaving.requests[1].options.body).expectedAgreedAt,undefined,'A withdrawal sends no loaded agreement time, so it always goes through');
 console.log('PASS stale editor: a returning save carries its loaded agreement time; a refused save reloads the current choices and explains why; first agreements and withdrawals send none.');
}
const off=choices.participationChoiceBody({submit:false,shareMusic:true,activityMonitoring:true,personalResearch:true,community:true});for(const key of ['shareMusic','activityMonitoringEnabled','personalResearchEnabled','communityEnabled'])assert.equal(off[key],false);assert.equal(off.acknowledged,undefined);
console.log('PASS actual initial/review consent page: five-choice request, both research notice receipts, authoritative saved values, no silent upgrade of old choices, safe initial cancellation/opt-out, returning review/withdrawal, loading and error exits, in-flight save protection, embedded close and safe return paths. Synthetic only.');

const testConsent=await fixture({...base,testOnly:true,consentTestOnly:true},'?return_to=/preference-tuning');assert.ok(testConsent.dialog());assert.equal(testConsent.dialog().consentTestOnly,true);testConsent.dialog().onSave();await new Promise(resolve=>setTimeout(resolve,0));assert.equal(testConsent.requests[1].options.method,'PATCH');assert.equal(testConsent.destinations.at(-1),'/');
console.log('PASS isolated consent fixture uses the real editor/save/initial-opt-out navigation; legacy test-only bypass retained for admin.');

const sealed={id:'00000000-0000-4000-8000-000000000002',opted_in:0,sealed:1};
const studies=[...base.historicalStudies,sealed];
const presetAll=await fixture({...base,historicalStudies:studies},'?return_to=/account-sync');
await presetAll.dialog().onSave('all');
const allBody=JSON.parse(presetAll.requests[1].options.body);
for(const key of ['submissionsEnabled','shareMusic','activityMonitoringEnabled','personalResearchEnabled','communityEnabled','syncEnabled'])assert.equal(allBody[key],true,key);
assert.deepEqual(allBody.retrospectiveChoices.map(choice=>choice.enabled),[true,false]);
assert.equal(presetAll.destinations.at(-1),'/account-sync');

const fileDecisions=[];
const presetRequired=await fixture({...saved,syncEnabled:true,historicalStudies:studies.map(study=>({...study,opted_in:1}))},'?review=1',{
 editorProps:{forceReview:true,fileConsent:{contribute:true,rights:false},onSaved:(active,preset)=>fileDecisions.push({active,preset})}
});
await presetRequired.dialog().onSave('all');
assert.equal(presetRequired.requests.length,1,'Accept all cannot certify rights for selected measurement files');
await presetRequired.dialog().onSave('required');
const requiredBody=JSON.parse(presetRequired.requests[1].options.body);
assert.equal(requiredBody.submissionsEnabled,true);
for(const key of ['shareMusic','activityMonitoringEnabled','personalResearchEnabled','communityEnabled','syncEnabled'])assert.equal(requiredBody[key],false,key);
assert.ok(requiredBody.retrospectiveChoices.every(choice=>!choice.enabled));
assert.deepEqual(fileDecisions,[{active:true,preset:'required'}]);

const protectedAccount=await fixture({...base,protectedAccount:true,historicalStudies:studies},'');
await protectedAccount.dialog().onSave('all');
assert.ok(JSON.parse(protectedAccount.requests[1].options.body).retrospectiveChoices.every(choice=>!choice.enabled));

const isolated=await fixture({...base,testOnly:true,consentTestOnly:true},'');
await isolated.dialog().onSave('all');
assert.equal(isolated.requests.length,1,'Hidden tester cannot bypass optional consent restrictions through the editor');
await isolated.dialog().onSave('required');
assert.equal(JSON.parse(isolated.requests[1].options.body).submissionsEnabled,true);

const doubleClick=await fixture(base,'',{holdSave:true});
const firstClick=doubleClick.dialog();
void firstClick.onSave('required');
void firstClick.onSave('all');
firstClick.onClose();
assert.equal(doubleClick.requests.length,2,'Concurrent preset clicks issue one write');
assert.equal(doubleClick.destinations.length,0,'Cancel waits for the first write');
// The short agreement sheet: one Agree records the comparison and both Personal sharing notices together,
// site activity and song details start off and are optional, Not now explains what stays off before closing,
// and leaving it saves nothing.
const sheet=readFileSync('site/components/consent-sheet.tsx','utf8'),editor=readFileSync('site/components/data-choices-editor.tsx','utf8'),prompt=readFileSync('site/components/use-consent-prompt.tsx','utf8');
assert.match(sheet,/const \[activity, setActivity\] = useState\(false\)/,'Site activity starts off');
assert.match(sheet,/const \[music, setMusic\] = useState\(false\)/,'Song details start off');
assert.match(sheet,/disabled=\{!saved \|\| busy \|\| locked\}/,'Agree needs no extra answer once choices load');
assert.match(sheet,/participationChoiceBody\(\{ submit: true, shareMusic: music, activityMonitoring: monitoring, personalResearch: !test, community: !test \}\)/,'Agree saves exactly the shown choices; sync and studies are not sent');
assert.equal((sheet.match(/method: "PATCH"/g)||[]).length,2,'Only Agree and Share write');
assert.match(sheet,/<Button weight="quiet" disabled=\{busy\} onClick=\{\(\) => setStep\("confirm"\)\}>Not now<\/Button>/,'The first Not now shows what stays off');
assert.match(sheet,/<Button weight="quiet" onClick=\{onClose\}>Not now<\/Button>/,'The confirming Not now closes without saving');
assert.match(sheet,/onClick=\{\(\) => setStep\("agree"\)\}>Go back<\/Button>/,'Go back returns to the agreement');
assert.match(sheet,/if \(saved && hasAgreed\(saved\)\) return <DataChoicesEditor forceReview/,'People who already agreed review the full editor');
assert.match(sheet,/\(data\.personalResearchEnabled && data\.communityEnabled\)\) return false/,'The one-time Personal question is only for participants not sharing both Personal uses');
assert.match(sheet,/action: "share-personal", personalResearchAcknowledged: true, personalResearchNoticeVersion: PERSONAL_RESEARCH_NOTICE_VERSION, communityAcknowledged: true, communityNoticeVersion: COMMUNITY_NOTICE_VERSION/,'Share acknowledges each Personal notice explicitly, in one request');
assert.doesNotMatch(sheet,/\/api\/personal-research|\/api\/community-preferences\/personal/,'Share no longer saves the two uses in separate requests');
assert.match(prompt,/open === "agree" \? <ConsentSheet/);assert.doesNotMatch(prompt,/PATCH/,'The prompt itself never writes');
assert.match(editor,/personalResearch:returning\?\(preset\?all:personal\):joining,community:returning\?\(preset\?all:community\):joining/,'A saved Personal choice changes only when its own control or a preset is used; a first agreement includes it');
assert.match(editor,/const joining=participating&&!saved\.consentTestOnly;/);
{const body=choices.participationChoiceBody({submit:true,shareMusic:false,activityMonitoring:false,personalResearch:true,community:true});
 assert.equal(body.personalResearchAcknowledged,true);assert.equal(body.personalResearchNoticeVersion,PERSONAL_RESEARCH_NOTICE_VERSION);assert.equal(body.communityNoticeVersion,COMMUNITY_NOTICE_VERSION);
 assert.equal('syncEnabled' in body,false,'The short sheet leaves Sync as saved');assert.equal('retrospectiveChoices' in body,false,'The short sheet never grants studies');assert.equal(body.activityMonitoringEnabled,false);assert.equal(body.shareMusic,false);}
console.log('PASS short agreement sheet rules, direct presets save their exact choices, enforce study and file restrictions, and prevent concurrent writes. Synthetic only.');

// What both short prompts show before Agree or Share, rendered from the component rather than matched in source.
// Each must separate private Personal research from Community use and say that Personal choices may reach public
// group summaries after validation and privacy review, because both buttons turn on both uses.
{
 const jsx=(type,props)=>({type,props:props||{}}),kit={Button:'Button',Row:'Row',Segmented:'Segmented',Sheet:'Sheet',Switch:'Switch'};
 const react={useState:initial=>[initial,()=>{}],useEffect:()=>{},useRef:initial=>({current:initial})};
 const sheetModule={};vm.runInNewContext(ts.transpileModule(sheet,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,{exports:sheetModule,require:name=>name==='react'?react:name==='react/jsx-runtime'?{jsx,jsxs:jsx,Fragment:'Fragment'}:name==='@/components/kit'?kit:name==='@/components/kit/theme.css'?{}:name==='@/components/data-choices-editor'?{default:'DataChoicesEditor'}:name==='@/lib/browser-data'?{notifySharingChoicesChanged:()=>{}}:name==='@/lib/participation-choices'?choices:deps[name]});
 const text=node=>node==null||typeof node==='boolean'?'':typeof node!=='object'?String(node):Array.isArray(node)?node.map(text).join(''):[node.type==='Row'?node.props.label:'',node.type==='Row'?node.props.hint:'',node.props.children].map(text).join(' ');
 const shown=element=>{assert.equal(element.type,'Sheet');return{title:element.props.title,body:text(element.props.children).replace(/\s+/g,' ').trim(),buttons:text(element.props.actions).replace(/\s+/g,' ').trim()};};
 const agreement=shown(sheetModule.default({onClose(){},onSaved(){}})),personalAsk=shown(sheetModule.PersonalShareAsk({onDone(){}}));
 assert.match(agreement.buttons,/Agree/);assert.match(personalAsk.buttons,/Share/);
 for(const [name,prompt] of [['Agree',agreement],['Share',personalAsk]]){
  assert.match(prompt.body,/private research: only the project sees your choices\./i,name+' names private Personal research');
  assert.match(prompt.body,/Community use: after validation and privacy review, your choices may contribute to public group summaries\./,name+' names Community use and its public group summaries');
 }
 assert.match(agreement.body,/Blind and Open: research\. Eligible Blind results also count toward public rankings\./,'Agree names the Blind and Open destinations');
 assert.doesNotMatch(agreement.body,/research and rankings/,'Personal choices are not described as feeding rankings');
 assert.match(personalAsk.body,/Earlier Personal tests are not sent for research\./,'Share limits the statement about earlier tests to research');
 assert.doesNotMatch(personalAsk.body,/stay on this device/,'Private Sync can copy earlier tests, so the prompt makes no device-only promise');
 assert.match(agreement.title,/Before we begin/);assert.match(agreement.body,/Please read carefully\./);assert.match(agreement.body,/Why we ask:/,'Agree explains why agreement is needed');
 assert.match(agreement.body,/Optional extras, off unless you turn them on/);
 // Not now: the same sheet on its confirm step lists what stays off and repeats the reason.
 react.useState=initial=>[initial==='agree'?'confirm':initial,()=>{}];
 const confirm=shown(sheetModule.default({onClose(){},onSaved(){}}));react.useState=initial=>[initial,()=>{}];
 assert.equal(confirm.title,'Are you sure?');assert.match(confirm.buttons,/Not now.*Go back/);
 for(const lost of [/Blind, Open or Personal tests/,/Rate songs/])assert.match(confirm.body,lost,'Not now names what stays off');
 assert.match(confirm.body,/tune and download EQs/,'EQ downloads stay available without agreement');
 assert.match(confirm.body,/Why:.*only keep those records with your permission/,'Not now explains why');assert.match(confirm.body,/Nothing is saved if you leave/);
 console.log('PASS both short prompts show private research, Community use and its public group summaries before Agree or Share. Synthetic render only.');
}

// EQ viewing and downloads never wait for the agreement, and are recorded only for listeners who already agreed.
{const tuning=readFileSync('site/app/preference-tuning/editor.tsx','utf8'),runs=readFileSync('site/components/eq-run-exports.tsx','utf8');
 for(const [name,src] of [['Tuning',tuning],['Shootout results',runs]]){assert.doesNotMatch(src,/useConsentPrompt|consent\.ask/,name+' EQ actions never open the agreement');assert.match(src,/!localAutoEq\s*&&\s*await sharingAgreed\(\)/,name+' records only after a confirmed agreement');}
 assert.match(tuning,/if\(!adminTestOnly && record\)\{\s*const response = await fetch\("\/api\/preference-exports"/,'Tuning posts the export only when recorded');
 assert.match(runs,/if\(!test&&record\)\{const response=await fetch\("\/api\/preference-exports"/,'Shootout results post the export only when recorded');
 assert.match(prompt,/return response\.ok && consentAccepted\(/,'An unknown agreement counts as not agreed');
 console.log('PASS EQ viewing and downloads need no agreement and are recorded only for listeners who already agreed. Source check only.');}

// Share sends one request for both Personal uses, and the one-time question reads both saved values.
{
 const jsx=(type,props)=>({type,props:props||{}}),kit={Button:'Button',Row:'Row',Segmented:'Segmented',Sheet:'Sheet',Switch:'Switch'};
 const react={useState:initial=>[initial,()=>{}],useEffect:()=>{},useRef:initial=>({current:initial})};
 const requests=[],stored={};let reply=()=>Response.json({ok:true});
 const sheetModule={};vm.runInNewContext(ts.transpileModule(sheet,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,{exports:sheetModule,Response,localStorage:{getItem:key=>stored[key]??null,setItem:(key,value)=>{stored[key]=String(value);}},fetch:async(url,options)=>{requests.push({url,options});return reply();},require:name=>name==='react'?react:name==='react/jsx-runtime'?{jsx,jsxs:jsx,Fragment:'Fragment'}:name==='@/components/kit'?kit:name==='@/components/kit/theme.css'?{}:name==='@/components/data-choices-editor'?{default:'DataChoicesEditor'}:name==='@/lib/browser-data'?{notifySharingChoicesChanged:()=>{}}:name==='@/lib/participation-choices'?choices:deps[name]});
 const press=async()=>{let done=0;const element=sheetModule.PersonalShareAsk({onDone(){done++;}});const share=[element.props.actions].flat(Infinity).flatMap(node=>node?.props?.children??[]).find(node=>node?.props?.weight==='primary');share.props.onClick();await new Promise(resolve=>setTimeout(resolve,0));return done;};
 assert.equal(await press(),1,'A saved Share continues');assert.equal(requests.length,1,'Share is one request');
 assert.equal(requests[0].url,'/api/my-data');assert.equal(requests[0].options.method,'PATCH');
 assert.deepEqual(JSON.parse(requests[0].options.body),{action:'share-personal',personalResearchAcknowledged:true,personalResearchNoticeVersion:PERSONAL_RESEARCH_NOTICE_VERSION,communityAcknowledged:true,communityNoticeVersion:COMMUNITY_NOTICE_VERSION});
 assert.equal(stored['yinyang-personal-share-asked'],'1');
 delete stored['yinyang-personal-share-asked'];reply=()=>Response.json({error:'Synthetic save failure'},{status:503});
 assert.equal(await press(),0,'A failed Share does not continue or mark the question as answered');assert.equal(requests.length,2,'A failed Share is still one request, so nothing is half saved');assert.equal(stored['yinyang-personal-share-asked'],undefined);
 const agreed={submissionsEnabled:true,agreementVersion:VOTE_DATA_NOTICE_VERSION};
 for(const [personalResearchEnabled,communityEnabled,ask] of [[false,false,true],[true,false,true],[false,true,true],[true,true,false],[undefined,undefined,false]])
  assert.equal(sheetModule.shouldAskPersonal({...agreed,personalResearchEnabled,communityEnabled}),ask,`Ask when private research is ${personalResearchEnabled} and Community use is ${communityEnabled}`);
 assert.equal(sheetModule.shouldAskPersonal({...agreed,personalResearchEnabled:false,communityEnabled:false,testOnly:true}),false);
 stored['yinyang-personal-share-asked']='1';assert.equal(sheetModule.shouldAskPersonal({...agreed,personalResearchEnabled:false,communityEnabled:false}),false,'Asked once per browser');
 const row=readFileSync('site/app/you/sharing-row.tsx','utf8');
 assert.match(row,/research \? "On · Blind and Open · Personal: private research only"/);assert.match(row,/community \? "On · Blind and Open · Personal: Community use only"/);
 console.log('PASS Share saves both Personal uses in one request, a failed Share leaves the question open, mixed settings are asked once and the You row reads both values. Synthetic only.');
}
