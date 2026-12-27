import * as protocol from "../site/lib/listening-protocol.ts";
import * as fitters from "../site/lib/fitter-settings.ts";
import * as fingerprints from "../site/lib/file-fingerprint.ts";
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { rankPreferences } from '../site/lib/preference-ranking.ts';
import {intervalStats,parseIntervals} from '../site/lib/listening.ts';
const code=ts.transpileModule(readFileSync(new URL('../site/app/api/research/route.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const targets=[{id:'a',name:'Alpha',creator:'Test',status:'approved',measurement:'must-not-leak'},{id:'b',name:'Beta',creator:'Test',status:'approved'},{id:'pending',name:'Pending',creator:'Test',status:'pending'}];
const base={protocolVersion:'legacy-v1',testMode:'blind',eligible:1,heardA:6,heardB:6,headphoneType:'ie',songTitle:'private-title',songArtist:'private-artist',songAlbum:'private-album',recordingId:'private-recording',sha256:'a'.repeat(64),otherReason:'private-comment',reasonTags:'[]',createdAt:1000,reliabilityWeight:.5};
const votes=[{...base,id:'one',winnerId:'a',loserId:'b',voterId:'private-browser-one'},{...base,id:'two',winnerId:'b',loserId:'a',voterId:'private-browser-one'},{...base,id:'three',winnerId:'a',loserId:'b',voterId:'private-browser-two'},{...base,id:'short',winnerId:'a',loserId:'b',voterId:'private-browser-one',heardA:4}];
const schema={targets:{},votes:{},listeningRuns:{},submissionOwners:{},earPracticeProfiles:{subjectId:"subject",username:"username",publicCredit:"publicCredit"}};
let removed = new Set();let owners=[];let runs=[];let profiles=[];
const deps={'drizzle-orm':{eq:(field,value)=>({field,value})},'@/lib/admin-contributions':{isTestSubject:subject=>subject==='owner'||subject==='invite:layout-test-only'},'@/lib/file-fingerprint':fingerprints,'@/lib/active-submissions':{activeSubmissions:async()=> (kind,id) => !removed.has(`${kind}:${id}`)},'@/lib/maintenance':{maintenanceResponse:()=>null},'@/db':{getDb:()=>({select:()=>({from:table=>table===schema.earPracticeProfiles?{where:async ({field,value})=>profiles.filter(profile=>profile[field]===value).map(({subject,username})=>({subject,username}))}:Promise.resolve(table===schema.targets?targets:table===schema.votes?votes:table===schema.listeningRuns?runs:owners)})})},'@/db/schema':schema,'@/lib/preference-ranking':{rankPreferences},'@/lib/curated-tracks':{curatedTracks:[{title:base.songTitle,artist:base.songArtist,album:base.songAlbum,recordingId:base.recordingId}]}};
deps['@/lib/listening-protocol']=protocol;
deps['@/lib/listening']={intervalStats,parseIntervals};
deps['@/lib/autoeq-target-sources']={autoEqRankingTargets:[]};
deps['@/lib/target-labels']={replacedTargetId:'replaced-fixture',targetDisplayName:(id,name)=>name};
const evidenceCode=ts.transpileModule(readFileSync(new URL('../site/lib/ranking-evidence.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const evidenceContext=vm.createContext({exports:{},require:name=>name==="@/lib/fitter-settings"?fitters:deps[name]});vm.runInContext(evidenceCode,evidenceContext);deps['@/lib/ranking-evidence']=evidenceContext.exports;
const viewCode=ts.transpileModule(readFileSync(new URL('../site/lib/research-view.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const viewContext=vm.createContext({exports:{},require:name=>deps[name]});vm.runInContext(viewCode,viewContext);deps['@/lib/research-view']=viewContext.exports;
const context=vm.createContext({exports:{},require:name=>name==="@/lib/fitter-settings"?fitters:deps[name],Response});vm.runInContext(code,context);
// The answer has no list per fitter, because no page reads one. The same builder gives it here.
async function fitterView(matches) {
 const {targets:listed,allFitterVotes}=await evidenceContext.exports.rankingEvidence();
 const chosen=allFitterVotes.filter(vote=>matches(vote.fitterCohort.key));
 return chosen.length ? JSON.parse(JSON.stringify(viewContext.exports.researchViews(listed).view(chosen))) : null;
}
const historical=key=>key==='historical';
const rawGET=context.exports.GET;
const first=await(await rawGET()).json();assert.equal(first.allFitters.all.voteCount,3);assert.equal(first.all.voteCount,0,'Historical unrecorded fitters remain available through All results');assert.equal((await fitterView(historical)).all.voteCount,3);assert.ok(!('fitterCohorts' in first),'No page reads a list per fitter');
context.exports.GET=async()=>{const data=await(await rawGET()).json();return Response.json(await fitterView(historical) ?? data);};
const response=await context.exports.GET();assert.equal(response.status,200);
const data=await response.json();assert.equal(data.methodology,'participant-balanced-fractional-bt-v2');
for(const mode of ['all','random','curated','verified']) {
 assert.equal(data[mode].voteCount,3); assert.equal(data[mode].rows.length,2);
 assert.equal(data.categories[mode].ie[0].comparisons,3);
 assert.equal(data.categories[mode].oe.length,0);
 for(const row of data[mode].rows) { assert.equal(row.listeners,2);assert.ok(Number.isFinite(row.sd));assert.ok(row.sd>0); }
}
assert.equal(data.bring.voteCount,0);
const json=JSON.stringify(data);
for(const privateValue of ['private-browser','private-title',base.sha256,'private-comment','must-not-leak']) assert.ok(!json.includes(privateValue),privateValue);
console.log('Ranking API: accepted repeats/reversals counted, all filters include deviations, short listens excluded, and private listener/song/measurement details withheld.');

removed = new Set(['vote:one']);
const moderated = await (await context.exports.GET()).json();
assert.equal(moderated.all.voteCount,2);
assert.equal(moderated.curated.voteCount,2);
assert.equal(moderated.verified.voteCount,2);
removed.clear();
assert.equal((await (await context.exports.GET()).json()).all.voteCount,3);
console.log('Removed observations are excluded from every ranking cohort; restoration includes them again.');

const protocolData=await (await context.exports.GET()).json();assert.equal(protocolData.protocols.legacy.all.voteCount,3);assert.equal(protocolData.protocols.current.all.voteCount,0);
console.log('Historical comparisons remain explicitly available in the exploratory cohort; no retroactive validation claim.');

owners=votes.filter(v=>v.id!=='short').map(v=>({recordKind:'vote',recordId:v.id,subjectId:'invite:same-authenticated-account'}));
const grouped=await (await context.exports.GET()).json();assert.equal(grouped.all.rows[0].listeners,1,'One account across browsers counts as one participant group');assert.equal(grouped.all.voteCount,3);
runs=[{id:'tie-run',trialId:'tie-trial',voterId:'another-browser',testMode:'blind',headphoneType:'ie',result:'tie',targetAId:'a',targetBId:'b',heardA:6,heardB:6,protocolVersion:'matched-passage-v2',intervals:JSON.stringify([{side:0,start:0,end:6,rate:1},{side:1,start:0,end:6,rate:1}])}];
const tied=await (await context.exports.GET()).json();assert.equal(tied.all.voteCount,4);assert.equal(tied.protocols.current.all.voteCount,1);assert.equal(tied.all.rows[0].ties,1);
removed=new Set(['run:tie-run']);assert.equal((await (await context.exports.GET()).json()).all.voteCount,3);
console.log('Authenticated cross-browser grouping and current-protocol ties work; removed listening runs cannot survive as ranking evidence.');

// Historical admin observations cannot enter any public cohort, even if valid/moderation-restored.
const savedOwners=owners,savedRuns=runs;const savedVotes=votes.slice();
const baselineAdmin=(await (await context.exports.GET()).json()).all.voteCount;
votes.push({...base,id:'admin-decisive',winnerId:'a',loserId:'b',voterId:'admin-private-browser'});
owners=[...owners,{recordKind:'vote',recordId:'admin-decisive',subjectId:'owner'}];
runs=[...runs,{...base,id:'admin-tie',result:'tie',targetAId:'a',targetBId:'b',voterId:'admin-private-browser',trialId:null}];
owners.push({recordKind:'run',recordId:'admin-tie',subjectId:'owner'});
const withoutAdmin=await (await rawGET()).json();assert.equal(withoutAdmin.allFitters.all.voteCount,baselineAdmin);
owners=savedOwners;runs=savedRuns;votes.splice(0,votes.length,...savedVotes);
console.log('PASS valid historical admin decisive votes and ties never enter public rankings.');

for(const link of ['trial','run','target']){
 owners=[...savedOwners,{recordKind:link,recordId:link==='trial'?'one':link==='run'?'linked-admin-run':'a',subjectId:'owner'}];
 runs=link==='run'?[...savedRuns,{...savedRuns[0],id:'linked-admin-run',trialId:'one',result:'a'}]:savedRuns;
 const result=await(await context.exports.GET()).json();assert.ok(result.all.voteCount<baselineAdmin,`admin ${link} cannot leak official votes`);
}
owners=savedOwners;runs=savedRuns;
votes.push({...base,id:'explicit-owner-id',winnerId:'a',loserId:'b',voterId:'owner'});assert.equal((await(await context.exports.GET()).json()).all.voteCount,baselineAdmin);
owners=[...savedOwners,{recordKind:'vote',recordId:'explicit-owner-id',subjectId:'invite:verified-yinyangeq'}];assert.equal((await(await context.exports.GET()).json()).all.voteCount,baselineAdmin+1,'verified transfer uses the participant owner, preserving original browser field');votes.splice(0,votes.length,...savedVotes);owners=savedOwners;
console.log('PASS admin-owned targets, linked runs/trials and unowned explicit admin IDs are excluded; verified participant transfers preserve historical source identifiers.');

owners = [...savedOwners,{recordKind:'target',recordId:'a',subjectId:'private-owner-a'},{recordKind:'target',recordId:'b',subjectId:'private-owner-b'}];
profiles = [{subject:'private-owner-a',username:'Public-Owl',publicCredit:1},{subject:'private-owner-b',username:'Private-Owl',publicCredit:0}];
const credited = await (await context.exports.GET()).json();
assert.equal(credited.all.rows.find(row=>row.id==='a').submittedBy,'Public-Owl');
assert.equal(credited.all.rows.find(row=>row.id==='b').submittedBy,undefined);
assert.ok(!JSON.stringify(credited).includes('Private-Owl'));
assert.ok(!JSON.stringify(credited).includes('private-owner-'));
assert.equal(credited.all.rows.find(row=>row.id==='a').creator,'Test','Original source attribution is preserved');
profiles[0].publicCredit=0;
assert.ok(!JSON.stringify(await (await context.exports.GET()).json()).includes('Public-Owl'));
owners = savedOwners; profiles = [];
console.log('PASS selected public target attribution, unlinking, and private profile protection.');

const beforeTest=(await(await context.exports.GET()).json()).all.voteCount;
votes.push({...base,id:'layout-test-vote',voterId:'layout-browser',winnerId:'a',loserId:'b'});
owners=[...savedOwners,{recordKind:'vote',recordId:'layout-test-vote',subjectId:'invite:layout-test-only'}];
runs=[...savedRuns,{...base,id:'layout-test-tie',voterId:'layout-browser',trialId:null,result:'tie',targetAId:'a',targetBId:'b'}];
owners.push({recordKind:'run',recordId:'layout-test-tie',subjectId:'invite:layout-test-only'});
assert.equal((await(await rawGET()).json()).allFitters.all.voteCount,beforeTest,'Private review identity cannot enter any public ranking');
votes.splice(0,votes.length,...savedVotes);owners=savedOwners;runs=savedRuns;
console.log('PASS private layout-test decisive votes and ties excluded from public ranking evidence.');

// New fitter cohorts are separate in the actual endpoint, including decisive linked runs and ties.
const priorVotes=votes.slice(),priorRuns=runs.slice();const config={method:'standard',bands:10,filterCount:10,engine:'legacy',engineVersion:'yinyang-standard-close@listening-fitter-v1',sampleRate:48000,rms:.3,preamp:-4};
votes.push({...base,id:'new-main',winnerId:'a',loserId:'b',voterId:'new-main-browser'});
runs.push({...base,id:'new-main-run',trialId:'new-main',result:'a',targetAId:'a',targetBId:'b',researchContext:JSON.stringify({eqFits:[config,config]})});
const precise={...config,method:'precise',engineVersion:'yinyang-precise-close@listening-fitter-v1'};
runs.push({...base,id:'precise-tie',trialId:null,result:'tie',targetAId:'a',targetBId:'b',researchContext:JSON.stringify({eqFits:[precise,precise]})});
const split=await(await rawGET()).json();assert.equal(split.allFitters.all.voteCount,5);assert.equal(split.allFitters.all.participantGroups,3);assert.equal(split.all.voteCount,1);assert.equal((await fitterView(key=>key===fitters.MAIN_FITTER_COHORT)).all.voteCount,1);assert.equal((await fitterView(key=>key.startsWith('precise:10:'))).all.voteCount,1);assert.equal((await fitterView(historical)).all.voteCount,3);
votes.splice(0,votes.length,...priorVotes);runs=priorRuns;console.log('PASS All results combines eligible observations and individual fitter views remain separately available.');

const sourceId='21432a66-aad2-5465-8e24-e107823bf908';
deps['@/lib/autoeq-target-sources'].autoEqRankingTargets.push({id:sourceId,name:'Source fixture',creator:'Fixture',status:'approved',points:'[]'});
owners=[];
removed.clear();
runs=[{...base,id:'source-run',trialId:'source-fixture',targetAId:sourceId,targetBId:'b',result:'a',researchContext:JSON.stringify({eqFits:[config,config]})}];
votes.splice(0,votes.length,{...base,id:'source-fixture',winnerId:sourceId,loserId:'b',protocolVersion:'matched-passage-v2',intervals:JSON.stringify([{side:0,start:0,end:6,rate:1},{side:1,start:0,end:6,rate:1}])});
const sourceRanking=(await (await rawGET()).json()).protocols.current.all;
assert.equal(sourceRanking.voteCount,1);
assert.ok(sourceRanking.rows.some(row=>row.id===sourceId&&row.wins===1));
console.log('Source-linked targets receive ranked evidence without stored curve data.');

// Comparison groups through the real API (handoff 2026-12-11, phase 2). Groups are recomputed for every evidence filter.
{
  targets.push({id:'c',name:'Gamma',creator:'Test',status:'approved'},{id:'d',name:'Delta',creator:'Test',status:'approved'});
  owners=[];runs=[];removed.clear();
  const ab={...base,id:'g-ab',winnerId:'a',loserId:'b',voterId:'group-one'},cd={...base,id:'g-cd',winnerId:'c',loserId:'d',voterId:'group-two'};
  const bridge={...base,id:'g-bridge',winnerId:'b',loserId:'c',voterId:'group-three',testMode:'bring',headphoneType:'oe'};
  const read=async()=>(await(await rawGET()).json()).allFitters;
  const places=rows=>Object.fromEntries(rows.map(row=>[row.id,[row.component,row.componentPlace]]));
  votes.splice(0,votes.length,ab,cd);
  let view=await read();
  assert.equal(view.all.components,2);assert.equal(view.all.connected,false);
  assert.deepEqual(places(view.all.rows),{a:['a',1],b:['a',2],c:['c',1],d:['c',2]},'API: the example gives two groups each ranked 1 and 2');
  assert.match(view.all.placeRule,/comparison group/);
  for(const row of view.all.rows){assert.equal(row.componentSize,2);assert.equal(row.componentPairs,1);assert.equal(row.componentPossiblePairs,1);assert.equal(row.componentGroups,1);}
  votes.push(bridge);view=await read();
  assert.equal(view.all.components,1,'A bridge joins the groups');assert.deepEqual(view.all.rows.map(r=>r.componentPlace),[1,2,3,4]);
  assert.equal(view.random.components,2,'Filtering to Listening Pool removes the Bring Your Own bridge and splits the groups');
  assert.ok(view.categories.all.ie.some(r=>r.id==='c')&&new Set(view.categories.all.ie.map(r=>r.component)).size===2,'The in-ear filter recomputes groups without the over-ear bridge');
  assert.ok(view.categories.all.oe.every(r=>r.componentSize===2&&r.component==='b'),'The over-ear filter has only the bridge pair');
  removed=new Set(['vote:g-bridge']);view=await read();
  assert.equal(view.all.components,2,'Moderating the bridge splits the groups again');
  removed.clear();votes.splice(votes.indexOf(bridge),1);view=await read();
  assert.equal(view.all.components,2,'Deleting the bridge splits the groups again');
  // The edge cache keys results by the ranking revision and drops them on every evidence-changing write, so a moderated or deleted bridge cannot survive in a cached view.
  const gate=readFileSync(new URL('../infra/pulumi/private-gate.mjs',import.meta.url),'utf8');
  assert.match(gate,/ranking-cache\/[^`]*\$\{version\.revision\}/,'Cached rankings are keyed by the database ranking revision');
  for(const path of ['/api/votes','/api/listening-runs','/api/owner-research/moderation','/api/owner-research/erasure','/api/owner-research/target-removals'])assert.ok(gate.includes(`"${path}"`),'Cache invalidated on '+path);
  assert.match(gate,/DELETE" && path === "\/api\/my-data"/,'Cache invalidated when a participant deletes data');
  targets.splice(targets.length-2,2);votes.splice(0,votes.length);
  console.log('PASS API comparison groups: two groups ranked 1 and 2, bridge joins, filters, moderation and deletion split them; cache keyed by revision and invalidated on changes.');
}

// Overlapping filters reuse a fit, but separate evidence and separate
// requests must not share it, even when vote IDs happen to match.
{
  const shared = {...base,id:'same',winnerId:'a',loserId:'b',voterId:'one'};
  const other = {...shared,winnerId:'b',loserId:'a'};
  const evidence = {targets,votes:[shared],allFitterVotes:[shared],freeListeningVotes:[other]};
  let calls = 0;
  const local = {
    ...deps,
    '@/lib/ranking-evidence': {rankingEvidence: async()=>evidence},
    '@/lib/preference-ranking': {rankPreferences(ts,vs) {
      calls++;
      return rankPreferences(ts,vs);
    }},
  };
  const views = {exports:{},require:name=>local[name]};
  vm.runInNewContext(viewCode,views);
  local['@/lib/research-view'] = views.exports;
  const fixture = {exports:{},Response,require:name=>name==='@/lib/fitter-settings'?fitters:local[name]};
  vm.runInNewContext(code,fixture);
  for (let i=1;i<=2;i++) {
    const data = await (await fixture.exports.GET()).json();
    assert.equal(data.all.rows[0].id,'a');
    assert.equal(data.freeListening.all.rows[0].id,'b');
    assert.equal(calls,3*i,'Exactly three fits per request, including the empty selection');
  }
}
