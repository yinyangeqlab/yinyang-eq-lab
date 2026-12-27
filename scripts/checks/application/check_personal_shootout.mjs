import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import vm from 'node:vm';import ts from 'typescript';import{parseCurve}from'../../../site/lib/curves.ts';
import {checkpointPersonalRun,confirmationProgress,finalistsChecked,personalPlaces,personalPodium,toggledRun,createPersonalRun,nextPersonalPair,recordPersonalChoice,personalStandings,personalFavorite,parsePersonalRuns,confirmationComplete,confirmationEvidence,personalFinalistReadiness,personalAppearance,personalRotation,targetFamily,usesJointFit,MAX_PERSONAL_SETUPS,PERSONAL_KEY,PERSONAL_TOURNAMENT_SCHEDULER} from '../../../site/lib/personal-shootout.ts';
import {captureSyncPayload,replaceSyncStorage} from '../../../site/lib/browser-sync.mjs';
import { pageSource } from '../page-source.mjs';
let checks=0;const check=(description,action)=>{action();checks++;console.log('PASS',description);};
const candidates=Array.from({length:12},(_,i)=>({id:`t${i}`,name:`Target ${i}`,family:i<6?'variants':`family${i}`}));
const initial=()=>{const run=createPersonalRun('synthetic-context','Synthetic headphones',candidates);delete run.schedulerVersion;return run;}; // Preserve legacy-v1 regression coverage.
function rng(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function choose(run,result='a',recording='song-one') {run={...run,pending:run.pending??nextPersonalPair(run,rng(run.choices.length+4))};return recordPersonalChoice(run,{pair:run.pending,result,recording,start:0,end:5,at:run.choices.length,phase:run.phase});}
check('Round-trip restores exact pending sides and progress',()=>{const run=initial();run.pending=nextPersonalPair(run,rng(12));assert.deepEqual(parsePersonalRuns(JSON.stringify([run]))[0],run);});
check('New Joint Fit tournament settings round-trip as exactly 20 bands',()=>{
 const run={...initial(),fitter:{method:"joint",bands:20}};
 assert.deepEqual(parsePersonalRuns(JSON.stringify([run]))[0].fitter,run.fitter);
 assert.throws(()=>parsePersonalRuns(JSON.stringify([{...run,fitter:{method:"joint",bands:15}}])),/Invalid saved fitter settings/);
 const fiveBand={...run,fitter:{method:"precise",bands:5}};
 assert.deepEqual(parsePersonalRuns(JSON.stringify([fiveBand]))[0].fitter,fiveBand.fitter);
});
check('Full legacy history leaves room for eight active 20-band setups',()=>{
 const archive=Array.from({length:MAX_PERSONAL_SETUPS},(_,i)=>({...initial(),context:"old"+i,fitter:i%2?{method:"standard",bands:10}:undefined}));
 const active=Array.from({length:MAX_PERSONAL_SETUPS},(_,i)=>({...initial(),context:"new"+i,fitter:{method:"joint",bands:20}}));
 assert.equal(parsePersonalRuns(JSON.stringify(archive)).filter(usesJointFit).length,0);
 const restored=parsePersonalRuns(JSON.stringify([...archive,...active]));
 assert.equal(restored.filter(usesJointFit).length,MAX_PERSONAL_SETUPS);
 assert.deepEqual(restored.filter(run=>!usesJointFit(run)),JSON.parse(JSON.stringify(archive)));
 assert.throws(()=>parsePersonalRuns(JSON.stringify([...restored,initial()])),/Personal progress could not be read/);
});
check('Unknown versions, malformed pairs and corrupt choice data fail closed',()=>{for(const mutate of [r=>r.version=2,r=>r.pending=['t0','t0'],r=>r.choices=[{pair:['missing','t1']}],r=>r.budget=0,r=>r.excluded=['missing']]){const r=initial();mutate(r);assert.throws(()=>parsePersonalRuns(JSON.stringify([r])));}assert.throws(()=>parsePersonalRuns('{broken'));});
check('Early coverage visits every candidate and spreads family exposure',()=>{let r=initial();const random=rng(42);for(let i=0;i<16;i++){r.pending=nextPersonalPair(r,random);assert.notEqual(r.pending[0],r.pending[1]);if(i<3)assert.notEqual(candidates.find(c=>c.id===r.pending[0]).family,candidates.find(c=>c.id===r.pending[1]).family);r=choose(r,'tie');}assert.equal(personalStandings(r).filter(t=>t.heard>0).length,12);});
check('One loss never benches a target; ties do not bench targets',()=>{let r=initial();r.pending=['t0','t1'];r=choose(r,'b');assert.equal(personalStandings(r).find(t=>t.id==='t0').benched,false);for(let i=0;i<10;i++){r.pending=['t0','t1'];r=choose(r,'tie');}assert.equal(personalStandings(r).find(t=>t.id==='t0').benched,false);});
check('Benching requires losses to multiple opponents; restore overrides it',()=>{let r=initial();for(let i=0;i<5;i++){r.pending=['t0',`t${i%3+1}`];r=choose(r,'b');}assert.equal(personalStandings(r).find(t=>t.id==='t0').benched,true);r.restored=['t0'];assert.equal(personalStandings(r).find(t=>t.id==='t0').benched,false);});
check('Explicit exclusions never reappear; automatic bench receives second chances',()=>{let r=initial();for(let i=0;i<9;i++){r.pending=['t0',`t${i%3+1}`];r=choose(r,'b');}r.candidates=r.candidates.slice(0,4);assert.ok(nextPersonalPair(r,rng(5)).includes('t0'));r.excluded=['t0'];for(let i=0;i<40;i++)assert.ok(!nextPersonalPair(r,rng(i)).includes('t0'));});
const tournament = size => createPersonalRun('rotation', 'Synthetic tournament', candidates.slice(0, size), 20, PERSONAL_TOURNAMENT_SCHEDULER);
function voteForPair(run, a, b, result = 'b') {
  return choose({ ...run, pending: [a, b] }, result);
}
check('Tournament progress follows loss count, loss rate and opponent diversity', () => {
  let run = tournament(5);
  const status = () => personalAppearance(run).get('t0');
  assert.deepEqual(status(), { progress: 0, status: 'unheard' });
  for (let i = 0; i < 7; i++) run = voteForPair(run, 't0', `t${i % 3 + 1}`);
  assert.deepEqual(status(), { progress: 87, status: 'rare' });
  run = voteForPair(run, 't0', 't1', 'skip');
  assert.equal(status().progress, 87);
  for (let i = 0; i < 3; i++) run = voteForPair(run, 't0', 't1', 'tie');
  run = voteForPair(run, 't0', 't1');
  assert.equal(status().progress, 90);
  assert.notEqual(status().status, 'retired');
  run = voteForPair(run, 't0', 't1');
  assert.equal(status().progress, 93);
  for (let i = 0; i < 3; i++) run = voteForPair(run, 't0', 't1');
  assert.deepEqual(status(), { progress: 100, status: 'retired' });

  run = tournament(5);
  for (let i = 0; i < 12; i++) run = voteForPair(run, 't0', 't1');
  assert.equal(status().progress, 33);
  run = voteForPair(run, 't0', 't2');
  assert.equal(status().progress, 66);
  run = voteForPair(run, 't0', 't3');
  assert.equal(status().status, 'retired');
});
check('Retired targets stay out of discovery; undo and Restore update eligibility', () => {
  let run = tournament(5);
  for (let i = 0; i < 8; i++) run = voteForPair(run, 't0', `t${i % 3 + 1}`);
  assert.equal(personalAppearance(run).get('t0').status, 'retired');
  assert.equal(personalAppearance({ ...run, choices: run.choices.slice(0, -1) }).get('t0').status, 'rare');
  const random = rng(442);
  for (let i = 0; i < 32; i++) {
    run.pending = nextPersonalPair(run, random);
    assert.ok(!run.pending.includes('t0'));
    run = choose(run, 'tie');
  }
  const restored = { ...run, restored: ['t0'] };
  assert.deepEqual(personalAppearance(restored).get('t0'), { progress: 0, status: 'restored' });
  assert.equal(personalAppearance({ ...restored, excluded: ['t0'] }).get('t0').status, 'excluded');
  assert.ok(personalFinalistReadiness(run).ids.every(id => id !== 't0'));
  const snapshot = checkpointPersonalRun(run);
  assert.deepEqual(parsePersonalRuns(JSON.stringify([snapshot]))[0], snapshot);
  assert.ok(snapshot.history[0].leaders.every(row => row.appearance));
  snapshot.history[0].leaders[0].appearance.progress = 101;
  assert.throws(() => parsePersonalRuns(JSON.stringify([snapshot])));
});
check('Small pools retire a repeated loser only if two targets remain', () => {
  let run = tournament(3);
  for (let i = 0; i < 8; i++) run = voteForPair(run, 't0', `t${i % 2 + 1}`);
  assert.equal(personalAppearance(run).get('t0').status, 'retired');
  assert.equal(personalAppearance({ ...run, excluded: ['t1'] }).get('t0').status, 'retained');
  assert.ok(nextPersonalPair({ ...run, excluded: ['t1'] }, rng(1)).includes('t0'));
  run = tournament(2);
  for (let i = 0; i < 8; i++) run = voteForPair(run, 't0', 't1');
  assert.equal(personalAppearance(run).get('t0').status, 'retained');
  assert.ok(nextPersonalPair(run, rng(4)).includes('t0'));
});
check('A clear favorite becomes a regular matchup and every curve gets introduced', () => {
  function simulate(run) {
    const random = rng(1729);
    for (let i = 0; i < 60; i++) {
      run.pending = nextPersonalPair(run, random);
      const [a, b] = run.pending.map(id => Number(id.slice(1)));
      run = choose(run, a < b ? 'a' : 'b');
    }
    return run;
  }
  const run = simulate(tournament(12));
  const previous = simulate(createPersonalRun('previous', 'Previous scheduler', candidates));
  const rows = personalStandings(run);
  assert.equal(rows[0].id, 't0');
  assert.equal(rows.filter(row => row.heard > 0).length, 12);
  assert.ok(rows[0].heard > personalStandings(previous).find(row => row.id === 't0').heard);
  assert.equal(personalAppearance(run).get('t0').status, 'contender');
});
check('Skip changes neither preference scores nor exposure; stale submissions fail',()=>{let r=initial();const before=personalStandings(r);r.pending=['t0','t1'];r=choose(r,'skip','');assert.deepEqual(personalStandings(r),before);assert.throws(()=>recordPersonalChoice(r,{pair:['t0','t1'],result:'a',recording:'x',start:0,end:5,at:0,phase:'explore'}));});
check('Finalists need two different song families per pair; repetitions do not substitute',()=>{let r=initial();r.phase='confirm';r.finalists=['t0','t1','t2'];for(const pair of [['t0','t1'],['t0','t2'],['t1','t2']])for(let i=0;i<3;i++){r.pending=pair;r=choose(r,'tie','same-song');}assert.equal(confirmationComplete(r),false);assert.equal(confirmationEvidence(r,['t0','t1']).size,1);for(const pair of [['t0','t1'],['t0','t2'],['t1','t2']]){r.pending=pair;r=choose(r,'tie','another-song');}assert.equal(confirmationComplete(r),true);assert.equal(nextPersonalPair(r),null);});
check('Ties and cycles never produce an arbitrary favorite',()=>{let r=initial();for(const pair of [['t0','t1'],['t1','t2'],['t2','t0']]){r.pending=pair;r=choose(r,'a');}assert.equal(personalFavorite(r),null);r=initial();r.pending=['t0','t1'];r=choose(r,'tie');assert.equal(personalFavorite(r),null);r.pending=['t0','t1'];r=choose(r,'a');assert.equal(personalFavorite(r),'t0');});
check('Checkpoint history preserves earlier results, deduplicates pauses and round-trips',()=>{let r=initial();r.pending=['t0','t1'];r=choose(r,'a');r=checkpointPersonalRun({...r,paused:true});const first=JSON.stringify(r.history[0]);assert.equal(checkpointPersonalRun(r).history.length,1);r.paused=false;r.pending=['t0','t1'];r=choose(r,'b');r=checkpointPersonalRun(r);assert.equal(r.history.length,2);assert.equal(JSON.stringify(r.history[0]),first);assert.equal(r.history[1].comparisons,2);assert.deepEqual(parsePersonalRuns(JSON.stringify([r]))[0],r);const invalid=structuredClone(r);invalid.history[0].leaders[0].id='missing';assert.throws(()=>parsePersonalRuns(JSON.stringify([invalid])));});
check('Saved song and playlist choices validate without changing comparison results',()=>{for(const music of [{mode:'pool',ids:[]},{mode:'song',ids:['song-1']},{mode:'playlist',ids:['song-1','song-2']}]){const r={...initial(),music};assert.deepEqual(parsePersonalRuns(JSON.stringify([r]))[0].music,music);}assert.throws(()=>parsePersonalRuns(JSON.stringify([{...initial(),music:{mode:'song',ids:['one','two']}}])));});
check('Normalize imported measurements before saving so reload preserves setup identity',()=>{const source=readFileSync('site/lib/measurement.ts','utf8').replace(/^import .*;\n/gm,'');const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText.replace(/export /g,'');const parse=vm.runInNewContext(js+';parseMeasurement',{parseCurve,Date,JSON,Number,String,Array,Error});const points=Array.from({length:64},(_,i)=>[20*1000**(i/63),5*Math.sin(i/8)]);const imported={id:'fixture',name:'Fixture',device:'Fixture',type:'oe',rig:'Fixture rig',fit:'',notes:'',source:'https://fixture.invalid',points,singlePoints:points,createdAt:1};const saved=parse(imported),restored=parse(JSON.parse(JSON.stringify(saved)));assert.equal(JSON.stringify(saved),JSON.stringify(restored));assert.ok(pageSource('site/app/shootout/personal/page.tsx').includes('parseMeasurement(await importCatalogEntry(entry))'));});
check('Known variants share a family; unrelated curves remain separate',()=>{assert.equal(targetFamily({id:'x',name:'MrChillStorm ISO 226 85 phon 0.50'}),'mrchillstorm-iso226-85');assert.equal(targetFamily({id:'y',name:'Different curve'}),'y');});
class Storage{constructor(values={}){this.values=new Map(Object.entries(values));}get length(){return this.values.size;}key(i){return [...this.values.keys()][i]??null;}getItem(k){return this.values.get(k)??null;}setItem(k,v){this.values.set(k,v);}removeItem(k){this.values.delete(k);}}
check('Explicit Sync carries personal progress without creating research votes',()=>{const src=new Storage({'target-lab-voter':'11111111-1111-4111-8111-111111111111',[PERSONAL_KEY]:JSON.stringify([initial()])});const payload=captureSyncPayload(src),dest=new Storage();replaceSyncStorage(dest,payload);assert.equal(dest.getItem(PERSONAL_KEY),src.getItem(PERSONAL_KEY));assert.equal(dest.getItem('target-lab-trials'),null);});
check('Personal comparisons stay separate from public votes; song ratings use their own handler',()=>{const page=pageSource('site/app/shootout/personal/page.tsx'),player=pageSource('site/components/music-panel.tsx');assert.ok(!/\/api\/(votes|trials|listening-runs|open-choices|feedback)/.test(page));assert.ok(page.includes('personalOnly'));assert.ok(player.includes('async function voteForMusic('));assert.ok(player.includes('Private test ratings stay in this browser'));assert.ok(!player.includes('{!personalOnly && <div className="shootout-music-vote"'));});
check('Actual-page sample results include bronze and history without modifying candidates',()=>{const exports={};vm.runInNewContext(ts.transpileModule(readFileSync('site/lib/personal-example.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,require:()=>({checkpointPersonalRun,createPersonalRun,PERSONAL_TOURNAMENT_SCHEDULER,recordPersonalChoice})});const before=JSON.stringify(candidates);const sample=exports.createPersonalExample(candidates,1792350000000);assert.equal(sample.candidates.length,12);assert.equal(personalStandings(sample).filter(row=>row.heard>0).length,12);assert.equal(confirmationComplete(sample),true);assert.equal(sample.pending,null);assert.equal(sample.paused,true);assert.ok(sample.history.length>=5);assert.ok([...personalAppearance(sample).values()].some(row => row.status === 'retired'));assert.equal(JSON.stringify(candidates),before);const page=pageSource('site/app/shootout/personal/page.tsx');assert.ok(page.includes('if (sampleRun) throw Error('));assert.ok(page.includes('window.location.hostname'));assert.ok(page.includes('pool.every(target=>target.name.startsWith("Preview synthetic"))'));assert.match(page,/\{!sampleRun\s*&& <SheetGroup title="Sharing"[^]*?<PersonalResearchSharing [^]*?<\/SheetGroup>\}/);});
check('Progressive discovery compares contenders before full coverage instead of producing disconnected 1/1 winners',()=>{
 const pool=Array.from({length:60},(_,i)=>({id:`x${i}`,name:`X${i}`,family:`f${i}`}));let run=createPersonalRun('new','New',pool);const random=rng(7823);
 for(let i=0;i<20;i++){run.pending=nextPersonalPair(run,random);const [a,b]=run.pending.map(id=>Number(id.slice(1)));run=choose(run,a<b?'a':'b',`song${i}`);}
 const rows=personalStandings(run);assert.ok(rows[0].heard>=4);assert.ok(rows.filter(r=>r.heard>1).length>=3);assert.ok(rows.filter(r=>r.heard===0).length>0);assert.equal(personalFavorite(run),null);assert.equal(personalFinalistReadiness(run).ready,false);
});
check('Twelve-target progressive runs cover the pool and revisit likely leaders; ties do not manufacture a favorite',()=>{
 let run=createPersonalRun('new','New',candidates);const random=rng(180);
 for(let i=0;i<40;i++){run.pending=nextPersonalPair(run,random);const [a,b]=run.pending.map(id=>Number(id.slice(1)));run=choose(run,a<b?'a':'b',`song${i}`);}
 const rows=personalStandings(run);assert.equal(rows.filter(r=>r.heard>0).length,12);assert.equal(rows[0].id,'t0');assert.ok(rows[0].heard>5);assert.equal(personalFavorite(run),null);
 let tied=createPersonalRun('tied','Tied',candidates);for(let i=0;i<40;i++){tied.pending=nextPersonalPair(tied,random);tied=choose(tied,'tie',`song${i}`);}assert.equal(personalFavorite(tied),null);assert.equal(personalFinalistReadiness(tied).ready,false);
});
/** The page's own functions, with a made-up page around them. `state.saved` is the run it stored last. */
function sessionFunctions(names,state){
 const ast=ts.createSourceFile('session.tsx',pageSource('site/app/shootout/personal/page.tsx'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),found=[];
 const visit=n=>{if(ts.isFunctionDeclaration(n)&&names.includes(n.name?.text))found.push(n.getText(ast));ts.forEachChild(n,visit);};visit(ast);assert.equal(found.length,names.length);
 const nothing=()=>{},page={safely:action=>action(),update:run=>{page.saved=run;},player:{current:{stop:nothing}},viewFocusPending:{},nextComparisonFocusPending:{},emptyPair:[0,0],setResults:nothing,setStartedAt:nothing,setReviewedChoice:nothing,setHeard:nothing,setNotice:text=>{page.notice=text;},
  completed:state.run?.choices.filter(c=>c.result!=='skip').length,personalFinalistReadiness,nextPersonalPair,personalRotation,finalistsChecked,checkpointPersonalRun,submissionChoice:{current:0},setSubmission:nothing,...state};
 vm.createContext(page);vm.runInContext(ts.transpileModule(found.join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,page);return page;
}
/** Twenty choices of four targets, the lower number always preferred, paused for the results. */
function pausedRun(){let run=tournament(4);const random=rng(77);for(let i=0;i<20;i++){run.pending=nextPersonalPair(run,random);const [a,b]=run.pending.map(id=>Number(id.slice(1)));run=choose(run,a<b?'a':'b',`song${i}`);}run.pending=nextPersonalPair(run,random);return checkpointPersonalRun({...run,paused:true});}
check('Finalist checks go on past a reached checkpoint, on more than one song',()=>{
 const run={...pausedRun(),music:{mode:'song',ids:['song-1']}};assert.equal(personalFinalistReadiness(run).ready,true);
 const page=sessionFunctions(['confirmFinalists'],{run,finalistsNeedSongs:true});page.confirmFinalists();
 assert.equal(page.saved.phase,'confirm');assert.equal(page.saved.checkpoint,40);assert.equal(JSON.stringify(page.saved.music),'{"mode":"pool","ids":[]}');parsePersonalRuns(JSON.stringify([page.saved]));
 const early=sessionFunctions(['confirmFinalists'],{run:{...run,checkpoint:40},finalistsNeedSongs:false});early.confirmFinalists();assert.equal(early.saved.checkpoint,40);assert.equal(early.saved.music,run.music);
});
check('Undo keeps the finalist checks unless it removes a choice from before them, and shows the pair again',()=>{
 const start=sessionFunctions(['confirmFinalists'],{run:pausedRun(),finalistsNeedSongs:false});start.confirmFinalists();
 const checking=JSON.parse(JSON.stringify(start.saved)),voted={...choose(checking,'b','song-x'),paused:true};
 const undo=sessionFunctions(['undoChoice'],{run:voted});undo.undoChoice();
 assert.equal(undo.saved.phase,'confirm');assert.equal(undo.saved.finalists.join(),checking.finalists.join());assert.equal([...undo.saved.pending].sort().join(),[...checking.pending].sort().join());assert.equal(undo.saved.paused,false);assert.equal(undo.saved.choices.length,20);
 const back=sessionFunctions(['undoChoice'],{run:checking});back.undoChoice();assert.equal(back.saved.phase,'explore');assert.equal(back.saved.finalists.length,0);assert.match(back.notice,/finalist checks have ended/);
 const paused=sessionFunctions(['undoChoice'],{run:pausedRun()});paused.undoChoice();assert.equal(paused.saved.paused,false);assert.equal(paused.saved.choices.length,19);assert.doesNotMatch(paused.notice,/finalist/);
});
check('Undo draws the sides again, because the results may have named them in order',()=>{
 const orders=new Set();for(let i=0;i<60;i++){const undo=sessionFunctions(['undoChoice'],{run:pausedRun()});undo.undoChoice();orders.add(undo.saved.pending.join());}
 assert.deepEqual([...orders].sort(),[pausedRun().choices.at(-1).pair,[...pausedRun().choices.at(-1).pair].reverse()].map(pair=>pair.join()).sort());
});
check('A vote ends the start note; a full storage says that the choice was not saved, and it can be made again',()=>{
 const run=tournament(4);run.pending=nextPersonalPair(run,rng(5));const kept=JSON.stringify([run]),none=()=>{};let full=true,finished=0;
 const page=sessionFunctions(['store','save','update','advance'],{run,runs:[run],pair:run.pending,music:{mode:'pool',ids:[]},notice:'Your run is saved.',saving:{current:false},
  localStorage:{value:kept,getItem(){return this.value;},setItem(key,value){if(full)throw new DOMException('Setting the value exceeded the quota.','QuotaExceededError');this.value=value;}},storageSnapshot:{current:kept},
  player:{current:{snapshot:()=>({heardA:6,heardB:6,overlapSeconds:6,intervals:[],recordingId:'song-one'}),finish(){finished++;}}},recordingFamily:id=>id,recordPersonalChoice,parsePersonalRuns,confirmationComplete,checkpointPersonalRun,
  PERSONAL_KEY,PERSONAL_TOURNAMENT_SCHEDULER,sharing:{},reviewing:null,practice:false,passageRequired:false,sampleRun:null,storageError:'',localOnly:true,setRuns:none,setError:none,setInterrupted:none});
 assert.throws(()=>page.advance('a'),error=>/out of storage, so your choice was not saved\. To free space, .*My Data/.test(error.message)&&!/quota/i.test(error.message));
 assert.equal(page.localStorage.value,kept);assert.equal(finished,0,'The music goes on, so the choice can be made again');assert.equal(page.saving.current,false);
 full=false;page.advance('a');assert.equal(parsePersonalRuns(page.localStorage.value)[0].choices.length,1);assert.equal(page.notice,'');
});
/** A finished run of four targets as an earlier version saved it: a target without finalist checks has a higher score than a finalist. */
const savedText=readFileSync('scripts/checks/application/personal-saved-run.json','utf8'),savedRun=()=>JSON.parse(savedText);
check('A finished run of an earlier version opens unchanged, and its finalists hold the medals and the first places',()=>{
 const run=savedRun();assert.deepEqual(parsePersonalRuns(`[${savedText}]`)[0],run);assert.equal(personalFavorite(run),'check-warm');assert.equal(checkpointPersonalRun(run),run);assert.equal(nextPersonalPair(run),null);
 assert.deepEqual(personalStandings(run).map(row=>row.id),['check-warm','check-deep','check-bass','check-presence']);
 assert.deepEqual(personalPodium(run).map(row=>row.id),['check-warm','check-deep','check-presence']);
 assert.deepEqual([...personalPlaces(run)],[['check-warm',1],['check-deep',2],['check-presence',3],['check-bass',4]]);
 assert.deepEqual([...personalPlaces({...run,phase:'explore',finalists:[]})],[['check-warm',1],['check-deep',2],['check-bass',3],['check-presence',4]],'Before the checks the score alone counts.');
 assert.deepEqual(confirmationProgress(run),{done:6,needed:6});
});
check('Targets that tie exactly share a place',()=>{let r=initial();r.pending=['t0','t1'];r=choose(r,'tie');assert.deepEqual([...personalPlaces(r).values()],[1,1]);r.pending=['t0','t2'];r=choose(r,'a');assert.equal(new Set(personalPlaces(r).values()).has(1),true);assert.equal(personalPlaces(r).size,3);});
check('Setting a target aside ends the finalist checks only for a finalist, and Restore brings them back',()=>{
 const run=savedRun(),out=toggledRun(run,'check-bass',false);assert.deepEqual([out.phase,out.finalists,out.excluded,personalFavorite(out)],['confirm',run.finalists,['check-bass'],'check-warm']);assert.deepEqual(toggledRun(out,'check-bass',true).finalists,run.finalists);
 const ended=toggledRun(run,'check-deep',false);assert.deepEqual([ended.phase,ended.finalists,ended.paused],['explore',[],true]);assert.ok(ended.pending&&!ended.pending.includes('check-deep'));
 const [reloaded]=parsePersonalRuns(JSON.stringify([ended])),back=toggledRun(reloaded,'check-deep',true);assert.deepEqual([back.phase,back.finalists,back.pending,personalFavorite(back)],['confirm',run.finalists,null,'check-warm']);assert.deepEqual(back.choices,run.choices);
 const two=toggledRun(ended,'check-warm',false);assert.equal(toggledRun(two,'check-deep',true).phase,'explore','All finalists have to be back.');assert.equal(toggledRun(toggledRun(two,'check-deep',true),'check-warm',true).phase,'confirm');
 const later=toggledRun(choose({...ended,paused:false}),'check-deep',true);assert.deepEqual([later.phase,later.finalists],['explore',[]],'A choice made since counts, so the old result does not come back.');
 const explored=checkpointPersonalRun({...run,phase:'explore',finalists:[],paused:true}),kept=toggledRun(toggledRun(explored,'check-deep',false),'check-deep',true);assert.deepEqual([kept.phase,kept.finalists,kept.excluded],['explore',[],[]],'Checks the listener left to explore stay ended.');assert.ok(kept.pending);
 assert.throws(()=>toggledRun(two,'check-bass',false),/at least two targets/);
});
check('Finished finalist checks are left alone, and checks that are complete from before show their result at once',()=>{
 const run=savedRun();run.pending=['check-presence','check-bass'];let again=choose(run,'a','song-x');again.pending=['check-presence','check-bass'];again=checkpointPersonalRun({...choose(again,'a','song-y'),pending:null});
 assert.equal(finalistsChecked(again),true);const page=sessionFunctions(['confirmFinalists'],{run:again,finalistsNeedSongs:true});page.confirmFinalists();assert.equal(page.saved,undefined);
 const open=sessionFunctions(['confirmFinalists'],{run:{...again,phase:'explore',finalists:[],pending:['check-bass','check-warm']},finalistsNeedSongs:false});open.confirmFinalists();
 assert.deepEqual([open.saved.phase,open.saved.pending,open.saved.paused,personalFavorite(open.saved)],['confirm',null,true,'check-warm']);
});
check('Counts are worded for one and for several, and a full run says how to go on',()=>{
 const run=pausedRun(),more=count=>({...run,candidates:[...run.candidates,...Array.from({length:count},(_,i)=>({id:`n${i}`,name:`New ${i}`,family:`n${i}`}))]});
 assert.match(personalFinalistReadiness(more(1)).reason,/^1 target in this pool is still unheard/);assert.match(personalFinalistReadiness(more(2)).reason,/^2 targets in this pool are still unheard/);
 const full={...run,choices:Array.from({length:500},()=>run.choices[0])};assert.throws(()=>choose(full),/500 comparisons\. Export it, then delete it under Change setup, Saved runs/);
});
// Seeded synthetic evaluation, not human accuracy validation. Compare equal
// observation budgets. No selection or thresholds are tuned to these trials.
const results=[];
for(const scenario of ['clear','close','cycle'])for(const policy of ['adaptive','uniform']){
 let best=0,regret=0,coverage=0;
 const repetitions=30,budget=80;
 for(let seed=1;seed<=repetitions;seed++){
  const random=rng(seed*991),cs=Array.from({length:12},(_,i)=>({id:`t${i}`,name:`T${i}`,family:`f${i}`}));let r=createPersonalRun('simulation','Synthetic',cs);
  const probability=(a,b)=>{if(scenario==='cycle'&&a<3&&b<3)return (a+1)%3===b?.8:.2;const gap=scenario==='clear'?.65:.12;return 1/(1+Math.exp((a-b)*gap));};
  const truth=cs.map((_,a)=>cs.reduce((n,__,b)=>n+(a===b?0:probability(a,b)),0)/11),max=Math.max(...truth);
  for(let i=0;i<budget;i++){
   if(policy==='adaptive')r.pending=nextPersonalPair(r,random);else{const a=Math.floor(random()*12);let b=Math.floor(random()*11);if(b>=a)b++;r.pending=[`t${a}`,`t${b}`];}
   const [a,b]=r.pending.map(id=>Number(id.slice(1)));r=choose(r,random()<probability(a,b)?'a':'b',`song${i%5}`);
  }
  const rows=personalStandings(r),chosen=Number(rows[0].id.slice(1));best+=Math.abs(truth[chosen]-max)<1e-8?1:0;regret+=max-truth[chosen];coverage+=rows.filter(row=>row.heard>0).length;
 }
 results.push({scenario,policy,repetitions,comparisons:budget,bestBordaRate:best/repetitions,meanBordaGap:regret/repetitions,meanTargetsHeard:coverage/repetitions});
}
mkdirSync('artifacts/personal-shootout',{recursive:true});writeFileSync('artifacts/personal-shootout/simulation.json',JSON.stringify({checks,scope:'Seeded synthetic comparisons only. Not a human accuracy guarantee.',results},null,2)+'\n');
console.table(results);console.log(`${checks} personal-shootout checks passed. Synthetic simulation saved under artifacts/personal-shootout/.`);
