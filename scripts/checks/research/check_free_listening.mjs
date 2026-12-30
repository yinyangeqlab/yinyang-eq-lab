import * as fitters from "../../../site/lib/fitter-settings.ts";
// Execute the shipped routes with synthetic ownership and an in-memory DB.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import vm from 'node:vm';
import ts from 'typescript';
import {webcrypto} from 'node:crypto';
import * as input from '../../../site/lib/request-json.ts';
import * as listening from '../../../site/lib/listening.ts';
import * as protocol from '../../../site/lib/listening-protocol.ts';
import {targetHeadphoneType} from '../../../site/lib/target-type.ts';
import {cleanFeedback} from '../../../site/lib/feedback.ts';
const schema=Object.fromEntries(['listeningRuns','rankedTrials','targets','comparisonRecords','submissionOwners','feedbackSubmissions','votes'].map(name=>[name,new Proxy({table:name},{get:(obj,key)=>obj[key]??key})]));
const id=n=>`${String(n).padStart(8,'0')}-0000-4000-8000-000000000000`;
let subject='participant',consent=true,shareMusic=false,stored=[],owner=[],writes=[],targetRows=[],issued=[];
const match=(row,c)=>!c||c.every(({key,value})=>row[key]===value);
const db={insert:table=>({values:value=>({table,value})}),batch:async commands=>{writes.push(...commands);for(const c of commands){if(c.table===schema.listeningRuns)stored.push(c.value);if(c.table===schema.rankedTrials)issued.push(c.value);if(c.table===schema.submissionOwners)owner.push(c.value);}},select:()=>({from:table=>({where:condition=>{const rows=table===schema.targets?targetRows:table===schema.listeningRuns?stored:table===schema.rankedTrials?issued:table===schema.submissionOwners?owner:[];const result=rows.filter(row=>match(row,condition));const query={then:(yes,no)=>Promise.resolve(result).then(yes,no),limit:async n=>result.slice(0,n),get:async()=>result[0],orderBy:()=>({limit:async n=>result.slice(0,n)})};return query;}})})};
const linked={id:id(75),status:'approved',points:'[]',version:'pinned-source-version'};
const deps={'@/lib/autoeq-target-sources':{autoEqRankingTargets:[linked],sharedAutoEqTarget:key=>key===linked.id?linked:undefined},'@/lib/target-type':{targetHeadphoneType},'@/db':{getDb:()=>db},'@/db/schema':schema,'@/lib/public-targets':{publicTargetPredicate:null},'drizzle-orm':{eq:(key,value)=>[{key,value}],and:(...c)=>c.flat().filter(Boolean),gte:()=>[],desc:x=>x},'@/lib/submission-ownership':{submissionContext:async kind=>{if(!consent||['owner','invite:layout-test-only'].includes(subject))throw new input.RequestInputError('Not permitted',403);return {subjectId:subject,shareMusic,record:recordId=>({table:schema.submissionOwners,value:{recordKind:kind,recordId,subjectId:subject}}),requireTrial:async id=>{if(!owner.some(row=>row.recordKind==='trial'&&row.recordId===id&&row.subjectId===subject))throw new input.RequestInputError('Not owned',403);}};}},'@/lib/curve-version':{curveVersion:async()=> 'version'},'@/lib/listening-protocol':protocol,'@/lib/listening':listening,'@/lib/request-json':input,'@/lib/vote-data-notice':{VOTE_DATA_NOTICE_VERSION:'fixture'},'@/lib/public-write-gate':{publicWriteGate:async()=>null},'@/lib/feedback':{cleanFeedback}};
const loggingCode=ts.transpileModule(readFileSync('site/lib/shootout-submission-logs.ts','utf8'),{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},
}).outputText;
const loggingContext={exports:{}};
vm.runInNewContext(loggingCode,loggingContext);
deps['@/lib/shootout-submission-logs']=loggingContext.exports;
const earSetup=await import('../../../site/lib/ear-setup.ts');
function load(path){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{exports,require:key=>{if(key==="@/lib/fitter-settings")return fitters;if(key==="@/lib/ear-setup")return earSetup;assert.ok(key in deps,key);return deps[key];},Response,crypto:webcrypto,Date});return exports;}
deps['@/lib/target-labels']=load('site/lib/target-labels.ts');
const runs=load('site/app/api/listening-runs/route.ts'),feedback=load('site/app/api/feedback/route.ts'), trials=load('site/app/api/trials/route.ts');
const body={id:id(1),voterId:id(2),targetAId:id(3),targetBId:id(4),headphoneType:'ie',result:'a',testMode:'bring',matchedPassageRequired:false,intervals:[],voteDataNoticeVersion:'fixture',shareSong:true,songTitle:'Private song',researchContext:{targetVersions:['version','version'],recordingId:'private',sha256:'a'.repeat(64),rig:'Synthetic',duration:200}};
function reset(){subject='participant';consent=true;shareMusic=false;stored=[];owner=[];writes=[];issued=[];targetRows=[{id:id(3),status:'approved',measurement:JSON.stringify({type:'ie'}),points:'[]'},{id:id(4),status:'approved',measurement:null,points:'[]'}];}
async function post(route,data){return route.POST(new Request('http://local.test/api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}));}
let checks=0;
for(const mode of ['blind','bring','open'])for(const seconds of [0,6]){reset();const intervals=seconds?[0,1].map(side=>({side,start:2,end:2+seconds,rate:1})):[];assert.equal((await post(runs,{...body,testMode:mode,intervals})).status,201);const row=stored[0],context=JSON.parse(row.researchContext);assert.equal(row.protocolVersion,protocol.FREE_LISTENING_PROTOCOL);assert.equal(row.trialId,null);assert.equal(row.heardA,seconds);assert.equal(row.overlapSeconds,seconds);assert.equal(context.matchedPassageRequired,false);assert.equal(context.matchedPassage,seconds>=5);if(mode!=='blind'){assert.equal(row.songTitle,null);assert.equal(context.sha256,undefined);}assert.equal(writes.length,3);checks++;}
for (const [patch, counted] of [
  [{rankFreeListening:true}, true],
  [{rankFreeListening:true,testMode:'blind'}, true],
  [{rankFreeListening:true,testMode:'open'}, false],
  [{rankFreeListening:true,targetBId:body.targetAId}, false],
  [{researchContext:{...body.researchContext,freeListeningRanking:true}}, false],
]) {
  reset();
  const response=await post(runs,{...body,...patch});
  assert.equal(response.status,201);
  assert.equal((await response.json()).countedInFreeListening,counted);
  assert.equal(JSON.parse(stored[0].researchContext).freeListeningRanking,counted ? true : undefined);
  checks++;
}
for(const mutate of [()=>consent=false,()=>subject='owner',()=>subject='invite:layout-test-only']){reset();mutate();assert.equal((await post(runs,body)).status,403);assert.equal(writes.length,0);checks++;}
for(const patch of [{matchedPassageRequired:'false'},{intervals:[{side:0,start:0,end:-1,rate:1}]},{intervals:null},{voteDataNoticeVersion:'old'},{researchContext:{targetVersions:['stale','version']}},{targetBId:id(8)}]){reset();assert.ok((await post(runs,{...body,...patch})).status>=400);assert.equal(writes.length,0);checks++;}
reset();assert.equal((await post(runs,{...body,headphoneType:'oe'})).status,201,'Target provenance never restricts which headphones can compare it');assert.equal(stored[0].headphoneType,'oe','Actual listening headphone type is retained');checks++;
reset();targetRows[1].status='private';assert.equal((await post(runs,body)).status,400);assert.equal(writes.length,0);checks++;
reset();shareMusic=true;assert.equal((await post(runs,body)).status,201);assert.equal(stored[0].songTitle,'Private song');assert.equal(JSON.parse(stored[0].researchContext).sha256,'a'.repeat(64));checks++;
// The count of songs the listener's own downvotes took out is kept whether or not song details are shared; malformed values are dropped.
for(const share of [false,true])for(const [value,kept] of [[0,0],[3,3],[10000,10000],[-1,undefined],[1.5,undefined],['3',undefined],[10001,undefined],[null,undefined]]){reset();shareMusic=share;assert.equal((await post(runs,{...body,shareSong:share,researchContext:{...body.researchContext,ownDownvoteSkips:value}})).status,201);const saved=JSON.parse(stored[0].researchContext);assert.equal(saved.ownDownvoteSkips,kept,`ownDownvoteSkips ${JSON.stringify(value)} share=${share}`);if(!share)assert.equal(saved.recordingId,undefined,'song details still stay out when not shared');checks++;}
// How the song was chosen is kept the same way; anything but the two known answers is dropped.
for(const share of [false,true])for(const [value,kept] of [['picked','picked'],['random','random'],['Picked',undefined],[1,undefined],[null,undefined],[undefined,undefined]]){reset();shareMusic=share;assert.equal((await post(runs,{...body,shareSong:share,researchContext:{...body.researchContext,songChoice:value}})).status,201);assert.equal(JSON.parse(stored[0].researchContext).songChoice,kept,`songChoice ${JSON.stringify(value)} share=${share}`);checks++;}
// Headphone sides: swapped or inverted while listening. Only the known codes are kept, with or without song details.
for(const share of [false,true])for(const [value,kept] of [['swapped/left','swapped/left'],['normal/original','normal/original'],['changed','changed'],['swapped',undefined],['swapped/left ',undefined],[{swap:true},undefined],[undefined,undefined]]){reset();shareMusic=share;assert.equal((await post(runs,{...body,shareSong:share,researchContext:{...body.researchContext,earSetup:value}})).status,201);assert.equal(JSON.parse(stored[0].researchContext).earSetup,kept,`earSetup ${JSON.stringify(value)} share=${share}`);checks++;}
reset();assert.equal((await post(runs,body)).status,201);assert.equal('ownDownvoteSkips' in JSON.parse(stored[0].researchContext),false,'runs without a count (own music, older clients) store none');checks++;
reset();
const sourceBody={...body,targetAId:linked.id,researchContext:{targetVersions:[linked.version,'version']}};
assert.equal((await post(runs,sourceBody)).status,201);
assert.deepEqual(JSON.parse(stored[0].researchContext).targetVersions,[linked.version,'version']);
reset();
assert.equal((await post(runs,{...sourceBody,researchContext:{targetVersions:['version','version']}})).status,409);
assert.equal(writes.length,0,'An unverified source curve cannot create a listening record');checks+=2;
const description={participantId:id(2),comparisonId:id(1),targetAId:id(3),targetBId:id(4),testMode:'bring',headphoneType:'ie',reasonSide:'a',otherReason:'Synthetic description',matchedPassageRequired:false};
reset();await post(runs,body);writes=[];assert.equal((await post(feedback,description)).status,201);checks++;
for(const patch of [{participantId:id(9)},{comparisonId:id(9)},{targetAId:id(4)},{testMode:'open'}]){reset();await post(runs,body);writes=[];assert.equal((await post(feedback,{...description,...patch})).status,403);assert.equal(writes.length,0);checks++;}
for(const mutate of [()=>subject='other-participant',()=>consent=false,()=>stored[0].protocolVersion=protocol.LISTENING_PROTOCOL,()=>stored=[]]){reset();await post(runs,body);writes=[];mutate();assert.equal((await post(feedback,description)).status,403);assert.equal(writes.length,0);checks++;}
reset();
const result=await post(runs,{...body,researchContext:{...body.researchContext,targetVersions:['private-fingerprint','version']}});
assert.equal(result.status,409);
assert.match((await result.json()).error,/Target curves changed/);
assert.equal(result.headers.get('X-Internal-Shootout-Failure'),'targets:target_version_mismatch');
assert.equal((await post(runs,body)).headers.get('X-Internal-Shootout-Failure'),null,'Successful saves carry no failure marker');
const batch=db.batch;
try {
  db.batch=async()=>{throw new Error('private statement', {cause:'private bindings'});};
  const failed=await post(runs,body);
  assert.equal(failed.status,500);
  assert.equal(failed.headers.get('X-Internal-Shootout-Failure'),'save:internal_error');
} finally {db.batch=batch;}
console.log('PASS listening-run failure markers contain only fixed codes, including database errors.');
console.log(`PASS ${checks} free-listening API cases: actual timing, protocol separation, consent changes, private targets, category/input validation, admin/test denials, song privacy and owned feedback context.`);

const levelMatch = { method: protocol.PASSAGE_LEVEL_MATCH_METHOD, start: 4, end: 9, differenceLu: .01 };
const jointFit = { ...fitters.JOINT_FITTER, engine: "joint", engineVersion: fitters.JOINT_FITTER_VERSION, filterCount: 20, rms: .04, preamp: -7, sampleRate: 48000 };
const rankedTrialRequest = { voterId: body.voterId, headphoneType: body.headphoneType, autoEqCatalog: "fixture" };
deps["@/lib/autoeq-target-sources"].autoEqCatalogId = "actual fixture catalog";
for (const testMode of ["blind","bring"]) for (const [label, patch, expected] of [
  ["clean level match", {}, 201],
  ["missing matching evidence", { passageLevelMatch: undefined }, 400],
  ["difference beyond tolerance", { passageLevelMatch: { ...levelMatch, differenceLu: .1 } }, 400],
  ["other passage", { passageLevelMatch: { ...levelMatch, start: 5, end: 10 } }, 400],
  ["wrong fitter", { eqFits: [] }, 400],
  ["wrong filter count", { eqFits: [{ ...jointFit, filterCount: 19 }, jointFit] }, 400],
]) {
  reset();
  const assignment = await post(trials, {...rankedTrialRequest,testMode});
  assert.equal(assignment.status, 200);
  const {trialId, pair, protocolVersion} = await assignment.json();
  assert.equal(protocolVersion, protocol.LEVEL_MATCHED_LISTENING_PROTOCOL);
  issued[0].issuedAt -= 12_000;
  const payload = { ...body, testMode, trialId, targetAId: pair[0], targetBId: pair[1], matchedPassageRequired: true,
    intervals: [0, 1].map(side => ({side, start: 4, end: 9, rate: 1})),
    researchContext: {...body.researchContext, eqFits: [jointFit, jointFit], passageLevelMatch: levelMatch, ...patch},
  };
  const response = await post(runs, payload);
  assert.equal(response.status, expected, label);
  if (expected === 201) {
    assert.equal(stored[0].protocolVersion, protocol.LEVEL_MATCHED_LISTENING_PROTOCOL);
    assert.deepEqual(JSON.parse(stored[0].researchContext).passageLevelMatch, levelMatch);
  } else assert.equal(stored.length, 0);
  assert.equal((await post(runs, {...payload, matchedPassageRequired: false})).status, 400, "No downgrade to Rapid Shootout");
}

console.log("PASS both ranked music sources automatically receive the 20-band protocol and require matching evidence.");

// The real migration chain must roll back the entire run when consent/session
// changes after the handler's initial ownership read but before its atomic batch.
const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
for(const file of readdirSync('site/drizzle').filter(f=>/^\d{4}.*\.sql$/.test(f)).sort())sql.exec(readFileSync('site/drizzle/'+file,'utf8'));
sql.prepare("INSERT INTO privacy_accounts(subject_id,submissions_enabled,agreement_version) VALUES('browser:fixture',1,'2026-10-18-v7')").run();
sql.prepare("INSERT INTO privacy_sessions(token_hash,subject_id,expires_at) VALUES('fixture','browser:fixture',?)").run(Date.now()+60000);
function atomicRun(){sql.exec('BEGIN');try{sql.prepare("INSERT INTO listening_runs(id,voter_id,test_mode,headphone_type,target_a_id,target_b_id,target_a_name,target_b_name,result,intervals,heard_a,heard_b,overlap_seconds,created_at,protocol_version) VALUES('fixture-run','voter','bring','ie','a','b','A','B','a','[]',0,0,0,0,'free-listening-v1')").run();sql.prepare("INSERT INTO submission_owners(record_kind,record_id,subject_id,session_hash) VALUES('run','fixture-run','browser:fixture','fixture')").run();sql.exec('COMMIT');}catch(e){sql.exec('ROLLBACK');throw e;}}
for(const mutation of ["UPDATE privacy_accounts SET submissions_enabled=0","UPDATE privacy_accounts SET agreement_version='old'","UPDATE privacy_sessions SET expires_at=0"]){sql.exec("UPDATE privacy_accounts SET submissions_enabled=1,agreement_version='2026-10-18-v7'");sql.prepare('UPDATE privacy_sessions SET expires_at=?').run(Date.now()+60000);sql.exec(mutation);assert.throws(atomicRun,/Active participation/);assert.equal(sql.prepare('SELECT COUNT(*) n FROM listening_runs').get().n,0);assert.equal(sql.prepare('SELECT COUNT(*) n FROM submission_owners').get().n,0);}
sql.close();console.log('PASS 3 real SQLite consent/session race cases: complete run rollback, zero orphaned research rows.');
