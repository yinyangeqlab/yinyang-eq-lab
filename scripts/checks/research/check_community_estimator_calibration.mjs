import assert from 'node:assert/strict';import*as estimatorModule from'../../../site/lib/community-estimator.ts';const{communityEstimate}=estimatorModule;
function rng(seed){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
const ids=['a','b','c'],pairs=[['a','b'],['a','c'],['b','c']],base=[.8,.65,.6],truth=[.725,.4,.375];
for(const start of[1,1001]){let covered=0,squared=0;for(let run=0;run<100;run++){const random=rng(start+run),blocks=[];for(let a=0;a<100;a++){const taste=(a%2?1:-1)*.08,track=(a%4-1.5)*.02;blocks.push({subject:'account'+a,trials:Array.from({length:10},(_,i)=>{const p=Math.floor(random()*3),flip=random()<.5,pair=pairs[p],left=flip?pair[1]:pair[0],right=flip?pair[0]:pair[1],canonical=base[p]+taste+track,sideBias=.05;const leftProbability=(flip?1-canonical:canonical)+sideBias;return{id:a+'-'+i,pairIndex:p,probability:1/3,a:left,b:right,result:random()<leftProbability?'a':'b'};})});}const result=communityEstimate(ids,blocks);let all=true;for(let i=0;i<3;i++){squared+=(result.rows[i].score-truth[i])**2;if(truth[i]<result.rows[i].lower||truth[i]>result.rows[i].upper)all=false;}if(all)covered++;assert.equal(result.publicReady,false);}assert.ok(Math.sqrt(squared/300)<.08);assert.ok(covered>=95,'Predeclared simultaneous 95% check over held-out seeds');console.log('PASS seeded calibration',start,'RMSE',Math.sqrt(squared/300),'simultaneous coverage',covered+'/100');}
const tie=communityEstimate(['a','b'],[{subject:'tie',trials:Array.from({length:10},(_,i)=>({id:String(i),pairIndex:0,probability:1,a:'a',b:'b',result:'tie'}))}]);assert.ok(Math.abs(tie.rows[0].score-.5)<1e-12);assert.equal(tie.tieAnswers,10);assert.equal(tie.rows[0].state,'inconclusive');
const missing=communityEstimate(ids,[{subject:'dropout',trials:[]}]);assert.equal(missing.incompleteBlocks,1);assert.equal(missing.rows[0].score,null);
console.log('PASS ties, sparse/empty results, no forced ranking and no silent imputation; these synthetic checks do not validate voluntary dropout or real listeners.');

const longPairs=[['a','b',0,'a'],['b','c',3,'a'],['c','d',5,'a'],['a','d',2,'b']];const longCycle=Array.from({length:8},(_,s)=>({subject:'long'+s,trials:Array.from({length:10},(_,i)=>{const[a,b,p,result]=longPairs[(i+s)%4];return{id:s+'-'+i,pairIndex:p,probability:1/6,a,b,result};})}));assert.equal(communityEstimate(['a','b','c','d'],longCycle).cycle,true);console.log('PASS cycle diagnostics include longer cycles with unobserved diagonals.');

// v2 secondaries (handoff 2026-12-11, phase 3) on new disjoint seed ranges 2001–2100 and 3001–3100, never used to tune anything.
// Four curves for an in-ear listener: m1, m2 (Matching), u1 (Unlabelled), o1 (Other). Heterogeneous tastes and a display-side bias.
{
  const {readFileSync}=await import('node:fs');const vm=await import('node:vm');const ts=(await import('typescript')).default;
  const load=(file,deps={})=>{const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:n=>deps[n]});return exports;};
  const v2=load('site/lib/community-v2-analyses.ts',{'@/lib/community-estimator':estimatorModule,'@/lib/community-method':load('site/lib/community-method.ts'),'@/lib/reference-rig':load('site/lib/reference-rig.ts')});
  const curves=[{id:'m1',type:'ie',rig:'711'},{id:'m2',type:'ie',rig:'711'},{id:'u1',type:null,rig:'unknown'},{id:'o1',type:'oe',rig:'5128'}];
  const p4=[['m1','m2',.7],['m1','u1',.65],['m1','o1',.8],['m2','u1',.55],['m2','o1',.7],['u1','o1',.6]];
  const truth={m1:(.7+.65)/2,m2:(.3+.55)/2,u1:(.35+.45)/2},otherTruth=(.2+.3+.4)/3;
  for(const start of[2001,3001]){let covered=0,upperCovered=0,squared=0;for(let run=0;run<100;run++){const random=rng(start+run),blocks=[];for(let a=0;a<100;a++){const taste=(a%2?1:-1)*.08;blocks.push({id:'b'+a,subject:'account'+a,createdAt:0,trials:Array.from({length:10},(_,i)=>{const k=Math.floor(random()*6),[x,y,base]=p4[k],flip=random()<.5,left=flip?y:x,right=flip?x:y,leftP=(flip?1-(base+taste):base+taste)+.05;return{id:a+'-'+i,pairIndex:k,probability:1/6,a:left,b:right,result:random()<leftP?'a':'b'};})});}
    const catalog={id:'sim',method:'uniform-reference-fixed10-v2',month:'2026-12',listenerType:'ie',listenerRig:'711',curves,blocks};
    const a=v2.matchedAnalysis(catalog,'type');let all=true;for(const row of a.rows){squared+=(row.score-truth[row.id])**2;if(truth[row.id]<row.lower||truth[row.id]>row.upper)all=false;}if(all)covered++;
    const b=v2.mixedShare([catalog],'ie','type');if(otherTruth<=b.upper95)upperCovered++;}
    const rmse=Math.sqrt(squared/300);assert.ok(rmse<.08,'matched RMSE');assert.ok(covered>=95,'Matched simultaneous 95% coverage on held-out seeds');assert.ok(upperCovered>=95,'Mixed one-sided 95% upper bound coverage on held-out seeds');
    console.log('PASS v2 secondaries held-out seeds',start,'matched RMSE',rmse.toFixed(4),'simultaneous coverage',covered+'/100','mixed upper-bound coverage',upperCovered+'/100');}
  console.log('These are synthetic checks of the estimators under stated populations; they do not validate real listeners, voluntary dropout or label accuracy.');
}
