import * as fitters from "../../../site/lib/fitter-settings.ts";
import * as requestInput from "../../../site/lib/request-json.ts";
import * as fingerprints from "../../../site/lib/file-fingerprint.ts";
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {parseIntervals,intervalStats} from '../../../site/lib/listening.ts';
import * as protocol from '../../../site/lib/listening-protocol.ts';
const {LISTENING_PROTOCOL,FREE_LISTENING_PROTOCOL,LEVEL_MATCHED_LISTENING_PROTOCOL,PASSAGE_LEVEL_MATCH_METHOD}=protocol;
import {rankPreferences} from '../../../site/lib/preference-ranking.ts';
const targets=[{id:'a',name:'Alpha',creator:'QA',status:'approved'},{id:'b',name:'Beta',creator:'QA',status:'approved'}];
const schema={earPracticeProfiles:{publicCredit:"public_credit"},targets:{},votes:{},listeningRuns:{},submissionOwners:{}};
let votes=[],runs=[],owners=[],inactive=new Set();
const deps={'drizzle-orm':{eq:(field,value)=>[field,value]},'@/lib/request-json':requestInput,'@/lib/file-fingerprint':fingerprints,'@/db':{getDb:()=>({select:()=>({from:table=>table===schema.earPracticeProfiles?{where:async ([column,value])=>{assert.equal(column,"public_credit");assert.equal(value,1);return [{subject:"publisher",username:"PublicOwl"}];}}:table===schema.targets?targets:table===schema.votes?votes:table===schema.listeningRuns?runs:owners})})},'@/db/schema':schema,'@/lib/active-submissions':{activeSubmissions:async()=> (kind,id)=>!inactive.has(`${kind}:${id}`)},'@/lib/listening':{parseIntervals,intervalStats},'@/lib/listening-protocol':protocol,'@/lib/maintenance':{maintenanceResponse:()=>null},'@/lib/preference-ranking':{rankPreferences},'@/lib/curated-tracks':{curatedTracks:[{title:'Track',artist:'Artist',album:'Album',recordingId:'recording'}]}};
function load(file){const fixtureModule={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{module:fixtureModule,exports:fixtureModule.exports,require:name=>{if(name==="@/lib/fitter-settings")return fitters;if(!(name in deps))throw Error('Unexpected dependency '+name);return deps[name];},Response,URL});return fixtureModule.exports;}
deps['@/lib/admin-contributions']=load('site/lib/admin-contributions.ts');
deps['@/lib/autoeq-target-sources']={autoEqRankingTargets:[]};
deps['@/lib/target-labels']=load('site/lib/target-labels.ts');
deps['@/lib/ranking-evidence']=load('site/lib/ranking-evidence.ts');
deps['@/lib/research-view']=load('site/lib/research-view.ts');
const route=load('site/app/api/research/route.ts');
// The answer has no list per fitter, because no page reads one. The same builder gives it here.
async function fitterView(matches){
 const {targets:listed,allFitterVotes}=await deps['@/lib/ranking-evidence'].rankingEvidence();
 const chosen=allFitterVotes.filter(vote=>matches(vote.fitterCohort));
 return chosen.length?JSON.parse(JSON.stringify(deps['@/lib/research-view'].researchViews(listed).view(chosen))):null;
}
const historical=cohort=>cohort.key==="historical";
const interval=(side,start,end)=>({side,start,end,rate:1});
const pair=(start,end)=>[interval(0,start,end),interval(1,start,end)];
const row=(id,intervals,extra={})=>({id,voterId:'listener-'+id,winnerId:'a',loserId:'b',testMode:'bring',headphoneType:'ie',protocolVersion:LISTENING_PROTOCOL,eligible:1,heardA:8,heardB:8,overlapSeconds:8,intervals:JSON.stringify(intervals),songTitle:'Track',songArtist:'Artist',songAlbum:'Album',recordingId:'recording',sha256:'a'.repeat(64),reasonTags:'[]',...extra});
const get=async()=> {const data=await (await route.GET()).json();return await fitterView(historical) ?? data;};let checks=0;
async function expectCount(label,expected,current=expected){const data=await get();assert.equal(data.all.voteCount,expected,label);assert.equal(data.protocols.current.all.voteCount,current,label+' (current cohort)');checks++;console.log('PASS '+label);return data;}
votes=[row('moved',pair(35,43))];await expectCount('Moved same excerpt qualifies',1);
votes=[row('trimmed',pair(35,41))];await expectCount('Six-second trimmed excerpt qualifies',1);
votes=[row('exact',pair(35,40))];await expectCount('Five seconds exactly qualifies',1);
votes=[row('partial-five',[interval(0,0,8),interval(1,3,11)])];await expectCount('Partially shifted windows qualify with five shared seconds',1);
votes=[row('partial-short',[interval(0,0,8),interval(1,3.01,11.01)])];await expectCount('Shifted windows with under five shared seconds are excluded',0);
votes=[row('fast',[{side:0,start:0,end:8,rate:2},{side:1,start:0,end:8,rate:2}])];await expectCount('Faster playback must still provide five elapsed seconds per side',0);
votes=[row('different',[interval(0,0,8),interval(1,20,28)])];await expectCount('Different A/B passages do not qualify despite stored totals',0);
votes=[row('short',pair(0,4.99))];await expectCount('Under five seconds is excluded despite inflated stored totals',0);
votes=[row('repeat',Array.from({length:3},()=>pair(0,2)).flat())];await expectCount('Repeating two seconds cannot create five seconds of unique overlap',0);
votes=[row('one-side',[interval(0,0,12)])];await expectCount('One side alone does not qualify',0);
votes=[row('broken',[],{intervals:'{broken'})];await expectCount('Malformed playback evidence is excluded safely',0);
votes=[row('free',pair(0,8),{protocolVersion:'free-listening-v1'})];await expectCount('Free listening never becomes controlled ranking evidence even with matched timing',0);
votes=[row('legacy',[],{protocolVersion:'legacy-v1'})];await expectCount('Earlier tests remain in the earlier-test cohort',1,0);
votes=[row('open',pair(0,8),{testMode:'open'})];await expectCount('Open comparisons do not affect rankings',0);
votes=[row('check',pair(0,8),{loserId:'a'})];await expectCount('Identical-target checks do not affect rankings',0);
votes=[];runs=[{...row('tie',pair(0,6)),trialId:'tie-trial',targetAId:'a',targetBId:'b',result:'tie'}];await expectCount('Valid current-protocol ties qualify',1);
runs=[{...runs[0],intervals:JSON.stringify([interval(0,0,6),interval(1,10,16)])}];await expectCount('Current-protocol ties also require shared passage evidence',0);
runs=[];votes=[row('listener-one',pair(0,6)),row('listener-two',pair(20,26))];const sameFile=await expectCount('Two participants on the same recording qualify separately',2);assert.equal(sameFile.verified.voteCount,2,'Existing same-file cohort matches recordings, not excerpts across people');checks++;
const freeRun = (id, result, extra={}) => ({
  ...row(id, [], {testMode:'blind',protocolVersion:FREE_LISTENING_PROTOCOL,heardA:0,heardB:0,overlapSeconds:0}),
  targetAId:'a',targetBId:'b',trialId:null,result,researchContext:JSON.stringify({freeListeningRanking:true}),...extra,
});
runs=[freeRun('rapid-a','a'),freeRun('rapid-b','b'),freeRun('rapid-tie','tie',{testMode:'bring'}),
  freeRun('old','b',{researchContext:'{}'}),freeRun('open-rapid','b',{testMode:'open'}),
  freeRun('same','b',{targetBId:'a'}),freeRun('private','b',{targetBId:'unapproved'}),
  freeRun('owned-test','b'),freeRun('unowned','b'),freeRun('inactive','b'),freeRun('linked-trial','b',{trialId:'different-trial'})];
owners=runs.filter(run=>run.id!=='unowned').map(run=>({
  recordKind:'run',recordId:run.id,subjectId:run.id==='owned-test'?'invite:layout-test-only':'participant:'+run.id,
}));
inactive.add('run:inactive');
const latest=await (await route.GET()).json();
const tuningRanking = async () => (await route.GET(new Request("https://example.test/api/research?view=tuning"))).json();
const tuningRows = rows => rows.map(({ id, name }, index) => ({ id, name, rank: index + 1 }));
const originalRuns = runs;
const otherFitter = { method: 'standard', bands: 15, filterCount: 15, engine: 'legacy', engineVersion: 'yinyang-standard-close@listening-fitter-v1', sampleRate: 48000, rms: .3, preamp: -4 };
runs = votes.map(vote => ({ ...vote, id: vote.id + '-fit', trialId: vote.id, researchContext: JSON.stringify({ eqFits: [otherFitter, otherFitter] }) }));
assert.deepEqual(await tuningRanking(), { rows: [], earlier: false }, 'Other fitters cannot become the tuning fallback');
runs = originalRuns;
checks++;

assert.deepEqual(await tuningRanking(), {
  rows: tuningRows((await fitterView(historical)).protocols.current.all.rows),
  earlier: true,
});
checks++;

assert.equal(latest.freeListening.all.voteCount,3);
assert.equal(latest.freeListening.random.voteCount,2);
assert.equal(latest.freeListening.bring.voteCount,1);
for (const row of latest.freeListening.all.rows) assert.deepEqual([row.wins,row.losses,row.ties],[1,1,1]);
assert.equal(latest.protocols.current.all.voteCount,0);
assert.equal(latest.allFitters.protocols.current.all.voteCount,2);
assert.equal(latest.protocols.legacy.all.voteCount,0);
assert.equal((await fitterView(historical)).protocols.current.all.voteCount,2);
checks++;
console.log('PASS newly disclosed rapid A/B choices and ties rank on their own without a playback minimum; legacy, open, unowned, isolated, inactive and invalid choices stay excluded');
runs=[];owners=[];inactive.clear();

const standard = { method: 'standard', bands: 10, filterCount: 10, engine: 'legacy', engineVersion: 'yinyang-standard-close@listening-fitter-v1', sampleRate: 48000, rms: .3, preamp: -4 };
votes.push(row("older-standard", pair(0, 6)));
runs.push({ ...row("older-standard-run", pair(0, 6)), trialId: "older-standard", targetAId: "a", targetBId: "b", result: "a", researchContext: JSON.stringify({ eqFits: [standard, standard] }) });
const previous = await (await route.GET()).json();
assert.equal(previous.protocols.current.all.voteCount, 1);
const joint = { ...fitters.JOINT_FITTER, filterCount: 20, engine: "joint", engineVersion: fitters.JOINT_FITTER_VERSION, sampleRate: 48000, rms: .03, preamp: -6 };
const match = { method: PASSAGE_LEVEL_MATCH_METHOD, start: 2, end: 7, differenceLu: .001 };
const matchedRow = (id, intervals, extra = {}) => row(id, intervals, { testMode: "blind", protocolVersion: LEVEL_MATCHED_LISTENING_PROTOCOL, ...extra });
const matchedRun = (id, trialId, result, intervals, researchContext, extra = {}) => ({
  ...matchedRow(id, intervals, extra), trialId, result, targetAId: "a", targetBId: "b", researchContext: JSON.stringify(researchContext),
});
const matchedContext = { eqFits: [joint, joint], passageLevelMatch: match };
votes.push(matchedRow("new-decision", pair(2, 7)), matchedRow("missing-proof", pair(2, 7)));
runs.push(
  matchedRun("new-run", "new-decision", "a", pair(2, 7), matchedContext),
  matchedRun("new-tie", "new-tie-trial", "tie", pair(2, 7), matchedContext),
  matchedRun("bring-tie", "bring-tie-trial", "tie", pair(2, 7), matchedContext, {testMode:"bring"}),
  matchedRun("invalid-match", "bad-match-trial", "tie", pair(2, 7), {...matchedContext, passageLevelMatch: {...match, differenceLu: .06}}),
  matchedRun("moved", "moved-trial", "tie", pair(1, 6), matchedContext),
);
const combined = await (await route.GET()).json();
assert.deepEqual(await tuningRanking(), {
  rows: tuningRows(combined.protocols.current.all.rows),
  earlier: false,
});
checks++;

assert.equal(combined.all.voteCount, previous.all.voteCount + 3);
assert.equal(combined.protocols.current.all.voteCount, previous.protocols.current.all.voteCount + 3);
assert.equal(combined.allFitters.all.voteCount, previous.allFitters.all.voteCount + 3);
assert.deepEqual(combined.allFitters.protocols.legacy, previous.allFitters.protocols.legacy);
assert.deepEqual(combined.all.rows.map(row => row.ties), [2, 2]);
assert.equal(combined.bring.voteCount, previous.bring.voteCount + 1);
assert.deepEqual(combined.protocols.legacy, previous.protocols.legacy);
assert.deepEqual(combined.freeListening, previous.freeListening);
inactive.add("run:new-run");
assert.equal((await (await route.GET()).json()).all.voteCount, previous.all.voteCount + 2);
// Headroom mode votes join the same leaderboard but keep their own fitter cohort. A pair that mixes modes never counts.
const headroom = { ...joint, engineVersion: fitters.HEADROOM_FITTER_VERSION };
runs.push(
  matchedRun("headroom-tie", "headroom-trial", "tie", pair(2, 7), { ...matchedContext, eqFits: [headroom, headroom] }),
  matchedRun("mixed-modes", "mixed-modes-trial", "tie", pair(2, 7), { ...matchedContext, eqFits: [joint, headroom] }),
);
const withHeadroom = await (await route.GET()).json();
assert.equal(withHeadroom.all.voteCount, previous.all.voteCount + 3);
assert.equal((await fitterView(({ label }) => label === "All-Band Fit (headroom mode) · 20 bands")).all.voteCount, 1);
checks++;
console.log("PASS old and new preferences and ties share the same leaderboard; invalid level-match evidence is excluded.");
runs=[];owners=[];inactive.clear();
// Optional real browser fixture is explicit; the default suite is self-contained.
const fixtureIndex=process.argv.indexOf('--browser-events');
let browserFixtureChecked=false,browserPlayback=null;
if(fixtureIndex!==-1){
 const fixture=process.argv[fixtureIndex+1];assert.ok(fixture,'Supply a browser events file after --browser-events');
 const events=JSON.parse(readFileSync(fixture,'utf8'));
 const browserRun=events.filter(e=>e.path==='/api/listening-runs'&&e.body?.testMode==='bring').at(-1)?.body;
 assert.ok(browserRun,'Expected saved browser QA playback');
 votes=[row('browser-edited',parseIntervals(browserRun.intervals))];const browserData=await expectCount('Supplied browser playback enters Bring and Matched A/B rankings',1);assert.equal(browserData.bring.voteCount,1);assert.equal(browserData.random.voteCount,0);
 browserPlayback=intervalStats(parseIntervals(browserRun.intervals));assert.ok(browserPlayback.heardA>=5&&browserPlayback.heardB>=5&&browserPlayback.overlapSeconds>=5);browserFixtureChecked=true;
}
owners=[{recordKind:'target',recordId:'a',subjectId:'publisher'},{recordKind:'target',recordId:'b',subjectId:'private'}];
const credits=(await deps['@/lib/ranking-evidence'].rankingEvidence()).targets;
assert.equal(credits.find(t=>t.id==='a').submittedBy,'PublicOwl');
assert.equal(credits.find(t=>t.id==='a').creator,'QA');
assert.equal(credits.find(t=>t.id==='b').submittedBy,undefined);
owners=[];
// The curve once called rev. 2 is now Preference Target II. The curve it replaced is neither offered nor ranked, and its votes go to no one.
const {replacedTargetId}=deps['@/lib/target-labels'],currentTargetId='fefbaa8f-563f-4c1b-ace9-74b299afa2fe';
targets.push({id:replacedTargetId,name:'YinYang EQ Preference Target II',creator:'QA',status:'approved'},{id:currentTargetId,name:'YinYang EQ Preference Target II (rev. 2)',creator:'QA',status:'approved'});
votes=[row('old-curve',pair(35,43),{winnerId:replacedTargetId}),row('new-curve',pair(35,43),{winnerId:currentTargetId})];
const renamed=await deps['@/lib/ranking-evidence'].rankingEvidence();
assert.deepEqual([...renamed.targets.map(t=>t.name)],['Alpha','Beta','YinYang EQ Preference Target II'],'one Target II is offered');
assert.deepEqual([...renamed.allFitterVotes.map(v=>v.id)],['new-curve'],'votes for the replaced curve count for no target');
votes=[];targets.length=2;
mkdirSync('artifacts/passage-ranking',{recursive:true});
writeFileSync('artifacts/passage-ranking/results.json',JSON.stringify({checks,browserFixtureChecked,browserPlayback,sameFileAcrossPeopleRequiresSameExcerpt:false},null,2));
console.log(`${checks} self-contained ranking assertions passed; optional browser fixture ${browserFixtureChecked?'checked':'not requested'}.`);
