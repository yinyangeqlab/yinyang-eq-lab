import assert from 'node:assert/strict';import{readFileSync}from'node:fs';import vm from'node:vm';import ts from'typescript';
import{VOTE_DATA_NOTICE_VERSION}from'../../../site/lib/vote-data-notice.ts';import{ACTIVITY_MONITORING_NOTICE_VERSION}from'../../../site/lib/activity-monitoring.ts';import{PERSONAL_RESEARCH_NOTICE_VERSION}from'../../../site/lib/personal-research-notice.ts';import{COMMUNITY_NOTICE_VERSION}from'../../../site/lib/community-notice.ts';import{DATA_CHOICES}from'../../../site/lib/data-choices.ts';import*as requestError from'../../../site/lib/request-error.ts';
const deps={'@/lib/account-sync-notice.mjs':{ACCOUNT_SYNC_NOTICE_VERSION:'account-sync-2026-10-19-v1'},'@/lib/legacy-notice':{RETROSPECTIVE_NOTICE_VERSION:'retrospective-2026-10-18-v1'},'@/lib/vote-data-notice':{VOTE_DATA_NOTICE_VERSION},'@/lib/activity-monitoring':{ACTIVITY_MONITORING_NOTICE_VERSION},'@/lib/personal-research-notice':{PERSONAL_RESEARCH_NOTICE_VERSION},'@/lib/community-notice':{COMMUNITY_NOTICE_VERSION},'@/lib/request-error':requestError};
const stored=[],browserStorage={setItem:(key,value)=>{stored.push([key,value]);},removeItem:key=>{stored.push([key,null]);}};
const remembered=[];deps['@/lib/sharing-choice']={rememberSharingAnswer:share=>remembered.push(share),sharingDeclined:()=>false};
const choices={};vm.runInNewContext(ts.transpileModule(readFileSync('site/lib/participation-choices.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:choices,require:name=>deps[name]});
async function fixture(saved,search,{editorProps={},holdLoad=false,holdSave=false,loadError=false,saveError=false,conflict=null}={}){let index=0,effectIndex=0;let releaseLoad;const states=[],effects=[],effectDeps=[],requests=[],destinations=[];const Dialog=()=>null;const jsx=(type,props)=>({type,props:props||{}});const react={useState:initial=>{const n=index++;if(!(n in states))states[n]=initial;return[states[n],value=>{states[n]=typeof value==='function'?value(states[n]):value;}];},useEffect:(fn,deps)=>{const n=effectIndex++;if(!react.started){effects.push(fn);effectDeps[n]=deps;return;}if(deps&&effectDeps[n]&&deps.some((value,i)=>!Object.is(value,effectDeps[n][i]))){effectDeps[n]=deps;fn();}}};
 react.useRef=initial=>react.useState({current:initial})[0];
 const exports={};vm.runInNewContext(ts.transpileModule(readFileSync('site/components/data-choices-editor.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:name=>name==='react'?react:name==='react/jsx-runtime'?{jsx,jsxs:jsx}:name==='@/components/comparison-data-settings'?{default:Dialog}:name==='@/lib/browser-data'?{notifySharingChoicesChanged:()=>{}}:name==='@/lib/participation-choices'?choices:deps[name],URLSearchParams,Event,window:{location:{search,replace:path=>destinations.push(path),assign:path=>destinations.push(path)},dispatchEvent:()=>{}},localStorage:browserStorage,fetch:async(url,options)=>{requests.push({url,options});if(options?.method==='PATCH'){if(holdSave)return new Promise(()=>{});if(conflict){saved=conflict;conflict=null;return Response.json({error:'Your choices changed in another tab or window, so nothing was saved. Check your current choices, then save again.'},{status:409});}return saveError?Response.json({error:'Synthetic save failure'},{status:503}):Response.json({ok:true});}if(holdLoad)return new Promise(resolve=>{releaseLoad=()=>resolve(Response.json(saved));});return loadError?Response.json({error:'Synthetic load failure'},{status:503}):Response.json(saved);},Response});
 const render=()=>{index=0;effectIndex=0;const root=exports.default(editorProps);react.started=true;return root;};const walk=node=>!node||typeof node!=='object'?[]:Array.isArray(node)?node.flatMap(walk):[node,...walk(node.props?.children)];render();for(const effect of effects)effect();await new Promise(resolve=>setTimeout(resolve,0));const dialog=()=>walk(render()).find(node=>node.type===Dialog)?.props;
 return{dialog,requests,destinations,releaseLoad:()=>releaseLoad?.()};}
const base={historicalStudies:[{id:'00000000-0000-4000-8000-000000000001',opted_in:0,sealed:0}],submissionsEnabled:false,shareMusic:false,activityMonitoringEnabled:false,personalResearchEnabled:false,communityEnabled:false,nickname:'',sharedAdmin:false,testOnly:false};
const first=await fixture(base,'?return_to=/my-profile');let p=first.dialog();assert.ok(p);for(const key of ['submit','shareMusic','activityMonitoring','personalResearch','community','syncEnabled'])assert.equal(p[key],false,'Starts off: '+key);assert.ok(Object.values(p.historical).every(value=>!value));assert.equal(first.requests.length,1,'Loading never saves permissions');p.onSubmitChange(true);p.onMusicChange(true);p.onActivityMonitoringChange(true);p.onPersonalResearchChange(true);p.onCommunityChange(true);p.onSyncChange(true);p.onHistoricalChange(base.historicalStudies[0].id,true);p=first.dialog();p.onSave();await new Promise(resolve=>setTimeout(resolve,0));const body=JSON.parse(first.requests[1].options.body);for(const key of ['submissionsEnabled','shareMusic','activityMonitoringEnabled','personalResearchEnabled','communityEnabled','personalResearchAcknowledged','communityAcknowledged'])assert.equal(body[key],true,key);assert.equal(body.syncEnabled,true);assert.equal(body.syncAcknowledged,true);assert.equal(body.syncNoticeVersion,'account-sync-2026-10-19-v1');assert.equal(body.retrospectiveChoices[0].enabled,true);assert.equal(body.retrospectiveAcknowledged,true);assert.equal(body.personalResearchNoticeVersion,PERSONAL_RESEARCH_NOTICE_VERSION);assert.equal(body.communityNoticeVersion,COMMUNITY_NOTICE_VERSION);assert.equal(first.destinations.at(-1),'/my-profile');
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
const declined=await fixture(base,'?return_to=/music-library');declined.dialog().onSubmitChange(false);declined.dialog().onSave();
await new Promise(resolve=>setTimeout(resolve,0));assert.equal(declined.destinations.at(-1),'/music-library','Confirming with everything off continues to the page');assert.equal(declined.requests.length,1,'and sends nothing');assert.equal(remembered.at(-1),false,'and is remembered as a no');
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
// What the editor shows and sends beyond the switches.
{
 const tick=()=>new Promise(resolve=>setTimeout(resolve,0)),sent=editor=>JSON.parse(editor.requests[1].options.body);
 const renamed=await fixture({...saved,publicUsername:''},'?review=1&return_to=/my-data');renamed.dialog().onPublicUsernameChange('Made_Up');renamed.dialog().onSave();await tick();
 assert.deepEqual([sent(renamed).publicUsername,sent(renamed).publicNameAcknowledged],['Made_Up',true],'A new public username is sent with its acknowledgement');
 const older=await fixture({...saved,activityMonitoringVersion:'an older notice'},'?review=1&return_to=/my-data');
 assert.equal(older.dialog().activityMonitoring,false,'Monitoring agreed under an older notice is not shown as on, so a save cannot agree to the new one unseen');
 const stop=await fixture(saved,'?review=1&return_to=/my-data');stored.length=0;stop.dialog().onSubmitChange(false);stop.dialog().onSave();await tick();
 assert.equal(sent(stop).activityMonitoringEnabled,false);assert.ok(!stored.some(([,value])=>value==='true'),'After a no this browser is not marked for monitoring');
}
// A stale editor: an editor that loaded while participating sends the agreement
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

const testConsent=await fixture({...base,testOnly:true,consentTestOnly:true},'?return_to=/preference-tuning');assert.ok(testConsent.dialog());assert.equal(testConsent.dialog().consentTestOnly,true);testConsent.dialog().onSubmitChange(false);testConsent.dialog().onSave();await new Promise(resolve=>setTimeout(resolve,0));assert.equal(testConsent.requests.length,1,'A no from the test account sends nothing');assert.equal(testConsent.destinations.at(-1),'/preference-tuning');
console.log('PASS isolated consent fixture uses the real editor/save/initial-opt-out navigation; legacy test-only bypass retained for admin.');

const sealed={id:'00000000-0000-4000-8000-000000000002',opted_in:0,sealed:1};
const studies=[...base.historicalStudies,sealed];
const optional=['shareMusic','activityMonitoringEnabled','personalResearchEnabled','communityEnabled','syncEnabled'];
// The same changes the Enable all button makes on the form.
const enableAll=dialog=>{dialog.onSubmitChange(true);dialog.onMusicChange(true);dialog.onActivityMonitoringChange(true);dialog.onPersonalResearchChange(true);dialog.onCommunityChange(true);dialog.onSyncChange(true);for(const study of dialog.studies||[])if(!study.sealed&&!dialog.protectedAccount)dialog.onHistoricalChange(study.id,true);};
const everything=await fixture({...base,historicalStudies:studies},'?return_to=/account-sync');
enableAll(everything.dialog());assert.equal(everything.requests.length,1,'Switching everything on saves nothing');
await everything.dialog().onSave();
const allBody=JSON.parse(everything.requests[1].options.body);
for(const key of ['submissionsEnabled',...optional])assert.equal(allBody[key],true,key);
assert.deepEqual(allBody.retrospectiveChoices.map(choice=>choice.enabled),[true,false]);
assert.equal(everything.destinations.at(-1),'/account-sync');

const fileReview=await fixture({...saved,submissionsEnabled:false,agreedAt:1790000000000},'?review=1',{
 editorProps:{forceReview:true,fileConsent:{contribute:false,rights:false}}
});
assert.equal(fileReview.dialog().submit,false,'Reviewing files keeps a prior withdrawal in effect');

const fileDecisions=[],files={contribute:true,rights:false};
const filing=await fixture(saved,'?review=1',{editorProps:{forceReview:true,fileConsent:files,onSaved:active=>fileDecisions.push(active)}});
await filing.dialog().onSave();
assert.equal(filing.requests.length,1,'Agreeing cannot certify rights for selected measurement files');
files.rights=true;await filing.dialog().onSave();
assert.equal(filing.requests.length,2);assert.deepEqual(fileDecisions,[true]);

// Participation on its own saves every other choice as off.
const only=await fixture({...base,historicalStudies:studies},'');only.dialog().onSubmitChange(true);await only.dialog().onSave();
const onlyBody=JSON.parse(only.requests[1].options.body);assert.equal(onlyBody.submissionsEnabled,true);
for(const key of optional)assert.equal(onlyBody[key],key==='syncEnabled'?undefined:false,key);assert.ok(onlyBody.retrospectiveChoices.every(choice=>!choice.enabled));

// Everything off for someone taking part: one save turns it all off, private Sync included.
const leaving=await fixture({...saved,syncEnabled:true,agreedAt:1790000000000},'?review=1');remembered.length=0;
{const d=leaving.dialog();d.onSubmitChange(false);d.onMusicChange(false);d.onActivityMonitoringChange(false);d.onPersonalResearchChange(false);d.onCommunityChange(false);d.onSyncChange(false);}
await leaving.dialog().onSave();const offBody=JSON.parse(leaving.requests[1].options.body);
for(const key of ['submissionsEnabled',...optional])assert.equal(offBody[key],false,key);
assert.deepEqual(remembered,[false]);assert.equal(leaving.destinations.at(-1),'/my-data?participation=off');

// Sync and the nickname may have changed on another device since the form loaded, and no guard checks them, so a save
// carries each of them only if it was changed in this form.
for(const [name,change,sync,nickname] of [['Participation off',d=>d.onSubmitChange(false)],['Song Details off',d=>d.onMusicChange(false)],['Sync switched off and on again',d=>{d.onSyncChange(false);d.onSyncChange(true);},true],['Sync and nickname',d=>{d.onSyncChange(false);d.onNicknameChange('');},false,'']]){
 const form=await fixture({...saved,syncEnabled:true,nickname:'Made-up name'},'?review=1');assert.equal(form.dialog().syncEnabled,true);change(form.dialog());await form.dialog().onSave();
 const sent=JSON.parse(form.requests[1].options.body);assert.equal(sent.syncEnabled,sync,name);assert.equal(sent.syncAcknowledged,sync===true?true:undefined,name);assert.equal(sent.nickname,nickname,name);
}

// Private Sync without sharing: saved, remembered as a no to sharing, and the page continues.
const syncOnly=await fixture(base,'?return_to=/account-sync');remembered.length=0;syncOnly.dialog().onSyncChange(true);await syncOnly.dialog().onSave();
const syncBody=JSON.parse(syncOnly.requests[1].options.body);assert.equal(syncBody.syncEnabled,true);assert.equal(syncBody.submissionsEnabled,false);
assert.deepEqual(remembered,[false]);assert.equal(syncOnly.destinations.at(-1),'/account-sync');

const isolated=await fixture({...base,testOnly:true,consentTestOnly:true},'');
{const d=isolated.dialog();d.onSubmitChange(true);d.onMusicChange(true);d.onPersonalResearchChange(true);d.onCommunityChange(true);}
await isolated.dialog().onSave();const isolatedBody=JSON.parse(isolated.requests[1].options.body);
assert.equal(isolatedBody.submissionsEnabled,true);assert.equal(isolatedBody.personalResearchEnabled,false,'The hidden tester never sends Personal results');assert.equal(isolatedBody.communityEnabled,false);

const doubleClick=await fixture(base,'',{holdSave:true});doubleClick.dialog().onSubmitChange(true);
const firstClick=doubleClick.dialog();
void firstClick.onSave();
void firstClick.onSave();
firstClick.onClose();
assert.equal(doubleClick.requests.length,2,'Two presses issue one write');
assert.equal(doubleClick.destinations.length,0,'Cancel waits for the first write');
const sheet=readFileSync('site/components/consent-sheet.tsx','utf8'),prompt=readFileSync('site/components/use-consent-prompt.tsx','utf8');
assert.match(sheet,/return <DataChoicesEditor forceReview/,'Every prompt goes through the full consent editor');
assert.equal((sheet.match(/method: "PATCH"/g)||[]).length,1,'Only legacy Personal sharing has a separate request');
assert.match(sheet,/\(data\.personalResearchEnabled && data\.communityEnabled\)\) return false/,'The one-time Personal question is only for participants not sharing both Personal uses');
assert.match(sheet,/action: "share-personal", personalResearchAcknowledged: true, personalResearchNoticeVersion: PERSONAL_RESEARCH_NOTICE_VERSION, communityAcknowledged: true, communityNoticeVersion: COMMUNITY_NOTICE_VERSION/,'Share acknowledges each Personal notice explicitly, in one request');
assert.doesNotMatch(sheet,/\/api\/personal-research|\/api\/community-preferences\/personal/,'Share no longer saves the two uses in separate requests');
assert.match(prompt,/open === "agree" \? <ConsentSheet/);assert.doesNotMatch(prompt,/PATCH/,'The prompt itself never writes');
for (const omit of ['none','activityMonitoringEnabled','shareMusic','personalResearchEnabled','syncEnabled','study']){
 const draft=await fixture({...base,historicalStudies:studies},'?review=1');
 const options=draft.dialog();
 options.onSubmitChange(true);options.onMusicChange(true);options.onActivityMonitoringChange(true);options.onPersonalResearchChange(true);options.onCommunityChange(true);options.onSyncChange(true);options.onHistoricalChange(studies[0].id,true);
 if(omit==='activityMonitoringEnabled')options.onActivityMonitoringChange(false);
 if(omit==='shareMusic')options.onMusicChange(false);
 if(omit==='personalResearchEnabled'){options.onPersonalResearchChange(false);options.onCommunityChange(false);}
 if(omit==='syncEnabled')options.onSyncChange(false);
 if(omit==='study')options.onHistoricalChange(studies[0].id,false);
 assert.equal(draft.requests.length,1);
 await draft.dialog().onSave();
 const body=JSON.parse(draft.requests[1].options.body);
 for(const key of ['personalResearchEnabled','shareMusic','activityMonitoringEnabled','syncEnabled'])assert.equal(body[key],omit!==key,key);
 assert.equal(body.communityEnabled,body.personalResearchEnabled);
 assert.equal(body.activityMonitoringAcknowledged,omit==='activityMonitoringEnabled'?undefined:true);
 assert.deepEqual(body.retrospectiveChoices.map(c=>c.enabled),[omit!=='study',false]);
}
// The question is asked once. Both answers continue what the listener started, and only an explicit answer counts.
{
 const answerModule=(stored={},blocked=false)=>{const events=[],exports={};vm.runInNewContext(ts.transpileModule(readFileSync('site/lib/sharing-choice.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:name=>deps[name],Event,window:{dispatchEvent:event=>events.push(event.type)},localStorage:{getItem:key=>{if(blocked)throw Error('blocked');return stored[key]??null;},setItem:(key,value)=>{if(blocked)throw Error('blocked');stored[key]=value;},removeItem:key=>{if(blocked)throw Error('blocked');delete stored[key];}}});return{...exports,events,stored};};
 for(const blocked of [false,true]){
  const fresh=answerModule({},blocked);
  assert.equal(fresh.sharingAnswer({submissionsEnabled:false,agreementVersion:null}),'ask');assert.equal(fresh.sharingAnswer(null),'ask');
  fresh.rememberSharingAnswer(false);assert.equal(fresh.sharingAnswer({submissionsEnabled:false,agreementVersion:null}),'declined','A no is remembered');assert.equal(fresh.sharingAnswer(null),'declined','also offline');
  assert.equal(fresh.sharingAnswer({submissionsEnabled:true,agreementVersion:VOTE_DATA_NOTICE_VERSION}),'shared');assert.equal(fresh.sharingDeclined(),false,'Agreeing later replaces the no');
 }
 assert.equal(answerModule({'yinyang-sharing-declined':'older-notice'}).sharingAnswer(null),'ask','A changed notice asks again');
 assert.equal(answerModule().sharingAnswer({submissionsEnabled:false,agreementVersion:VOTE_DATA_NOTICE_VERSION}),'declined','Someone who withdrew has already said no');
 const promptFor=(answer,options)=>{const states=[],refs=[];let n=0,r=0;const exports={};
  const react={useState:initial=>{const i=n++;if(!(i in states))states[i]=initial;return[states[i],value=>{states[i]=value;}];},useRef:initial=>refs[r++]??(refs[r-1]={current:initial}),useCallback:fn=>fn};
  vm.runInNewContext(ts.transpileModule(prompt,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,{exports,fetch:async()=>Response.json({}),require:name=>name==='react'?react:name==='react/jsx-runtime'?{jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})}:name==='@/components/consent-sheet'?{default:'Sheet',PersonalShareAsk:'Ask',shouldAskPersonal:()=>answer==='shared'&&options.owesPersonal===true}:{consentAccepted:()=>answer==='shared',sharingAnswer:()=>answer}});
  return()=>{n=0;r=0;return exports.useConsentPrompt('context',options);};};
 for(const [answer,required,act,expected] of [['shared',false,null,[true]],['declined',false,null,[false]],['ask',false,'onDecline',[false]],['ask',false,'onSaved',[true]],['ask',false,'onClose',[]],['declined',true,'onDecline',[]],['declined',true,'onSaved',[true]]]){
  const hook=promptFor(answer,{required}),got=[];await hook().ask(shared=>got.push(shared));const open=hook().dialog;
  assert.equal(!!open,!!act,`${answer}, required ${required}: ${act?'asks':'does not ask'}`);if(act)open.props[act]();
  assert.deepEqual(got,expected,`${answer}, required ${required}, ${act}`);assert.equal(hook().dialog,null);
 }
 assert.equal(answerModule().sharingAnswer({submissionsEnabled:true,agreementVersion:'older-notice'}),'ask','An agreement to an older notice is asked again');
 for(const [personal,asks] of [[true,true],[false,false]]){
  const hook=promptFor('shared',{personal,owesPersonal:true}),got=[];await hook().ask(shared=>got.push(shared));
  assert.equal(hook().dialog?.type,asks?'Ask':undefined,'Only the start of a Personal test asks an earlier participant about Personal results');
  assert.deepEqual(got,asks?[]:[true]);if(asks){hook().dialog.props.onDone();assert.deepEqual(got,[true]);}
 }
 const declined=await fixture(base,'?return_to=/preference-tuning');remembered.length=0;declined.dialog().onDecline();
 assert.deepEqual(remembered,[false]);assert.equal(declined.requests.length,1,'Declining sends nothing');assert.equal(declined.destinations.at(-1),'/preference-tuning','Declining continues to the page');
 const offline=await fixture(base,'?return_to=/preference-tuning',{loadError:true});offline.dialog().onDecline();assert.equal(offline.destinations.at(-1),'/preference-tuning','Declining works when the choices cannot load');
 console.log('PASS sharing is asked once: both answers continue, closing is not an answer, a contribution asks again after a no, and a no sends nothing.');
}
console.log('PASS all prompts use the guarded editor. Each optional choice can be omitted independently.');

// Personal destinations are visible in both the unified and legacy prompts.
const form=readFileSync('site/components/comparison-data-settings.tsx','utf8');
for(const source of [form+DATA_CHOICES.personalResults.hint,sheet]){assert.match(source,/private research/i);assert.match(source,/group summaries may be public/i);}
assert.match(form,/\{DATA_CHOICES\.personalResults\.hint\}/);
assert.match(form,/Eligible Blind votes help rank EQ targets/);
assert.match(form,/: DATA_CHOICES\.monitoring,/);assert.match(DATA_CHOICES.monitoring.hint,/Admin sees your account, pages, tests and times for 30 days/);
assert.match(sheet,/Earlier Personal tests are not sent for research/);
// EQ viewing and downloads never wait for the agreement, and are recorded only for listeners who already agreed.
{const tuning=readFileSync('site/app/preference-tuning/editor.tsx','utf8'),runs=readFileSync('site/components/eq-run-exports.tsx','utf8');
 for(const [name,src] of [['Tuning',tuning],['Shootout results',runs]]){assert.doesNotMatch(src,/useConsentPrompt|consent\.ask/,name+' EQ actions never open the agreement');assert.match(src,/(?:!localAutoEq|isPublic\(target\.id\))\s*&&\s*await sharingAgreed\(\)|await sharingAgreed\(\)\s*&&\s*await isPublicTarget\(target\.id\)/,name+' records only after a confirmed agreement');}
 assert.match(tuning,/if\(!adminTestOnly && record\)\{\s*const response = await fetch\("\/api\/preference-exports"/,'Tuning posts the export only when recorded');
 assert.match(runs,/if\(!test&&record\)\{const response=await fetch\("\/api\/preference-exports"/,'Shootout results post the export only when recorded');
 assert.match(prompt,/return response\.ok \? await response\.json\(\) as Privacy : null;\s*\} catch \{ return null; \}[\s\S]*const data = await savedChoices\(\);\s*return !!data && consentAccepted\(data\);/,'An unknown agreement counts as not agreed');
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
 assert.match(row,/research \? `On · Blind and Open · \$\{personal\}: private research only`/);assert.match(row,/community \? `On · Blind and Open · \$\{personal\}: Community use only`/);
 console.log('PASS Share saves both Personal uses in one request, a failed Share leaves the question open, mixed settings are asked once and the You row reads both values. Synthetic only.');
}

// A change the server has accepted is never reported as failed because this browser's storage is full or blocked.
{
 for(const localStorage of [{setItem(){throw Error('full');},removeItem(){}},null]){
  const events=[],lib={},realm={exports:lib,crypto,Event,window:{dispatchEvent:event=>events.push(event.type)},require:()=>({})};
  Object.defineProperty(realm,'localStorage',{get(){if(!localStorage)throw Error('blocked');return localStorage;}});
  vm.runInNewContext(ts.transpileModule(readFileSync('site/lib/browser-data.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,realm);
  assert.doesNotThrow(()=>lib.notifySharingChoicesChanged());assert.deepEqual(events,['yinyang-data-changed'],'This page still hears about the change');
 }
 console.log('PASS a saved choice is announced on this page even when browser storage is full or blocked.');
}
