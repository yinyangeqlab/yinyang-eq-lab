import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import vm from 'node:vm';import ts from 'typescript';import{parseCurve}from'../../../site/lib/curves.ts';
import {checkpointPersonalRun,createPersonalRun,nextPersonalPair,recordPersonalChoice,personalStandings,personalFavorite,parsePersonalRuns,confirmationComplete,confirmationEvidence,personalFinalistReadiness,personalAppearance,targetFamily,usesJointFit,MAX_PERSONAL_SETUPS,PERSONAL_KEY,PERSONAL_TOURNAMENT_SCHEDULER} from '../../../site/lib/personal-shootout.ts';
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
check('Actual-page sample results include bronze and history without modifying candidates',()=>{const exports={};vm.runInNewContext(ts.transpileModule(readFileSync('site/lib/personal-example.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,require:()=>({checkpointPersonalRun,createPersonalRun,PERSONAL_TOURNAMENT_SCHEDULER,recordPersonalChoice})});const before=JSON.stringify(candidates);const sample=exports.createPersonalExample(candidates,1792350000000);assert.equal(sample.candidates.length,12);assert.equal(personalStandings(sample).filter(row=>row.heard>0).length,12);assert.equal(confirmationComplete(sample),true);assert.equal(sample.pending,null);assert.equal(sample.paused,true);assert.ok(sample.history.length>=5);assert.ok([...personalAppearance(sample).values()].some(row => row.status === 'retired'));assert.equal(JSON.stringify(candidates),before);const page=pageSource('site/app/shootout/personal/page.tsx');assert.ok(page.includes('if (sampleRun) throw Error('));assert.ok(page.includes('window.location.hostname'));assert.ok(page.includes('pool.every(target=>target.name.startsWith("Preview synthetic"))'));assert.ok(page.includes('!sampleRun && <PersonalResearchSharing'));});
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
