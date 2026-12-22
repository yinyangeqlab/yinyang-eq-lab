import {runGuard,DESCRIPTION,EXPRESSION} from '../../../infra/cost-guard/worker.mjs';
import assert from 'node:assert/strict';
const rule={action:'block',expression:EXPRESSION,description:DESCRIPTION,id:'local',enabled:false};
let changes=0, total=99999;
const fetcher=async(url,init)=>{
 if(init.method==='PATCH'){
   const patch=JSON.parse(init.body);
   assert.equal(patch.expression,EXPRESSION);
   assert.equal(patch.enabled,true);
   assert.equal(patch.action,'block');
   changes++;rule.enabled=true;
 }
 if(url.includes('rulesets')) return Response.json({result:{rules:[rule]}});
 if(url.includes('billable-usage'))return Response.json({success:true,result:[]});
 const {query}=JSON.parse(init.body);
 const data=query.includes('r2OperationsAdaptiveGroups')?{daily:[{sum:{requests:total}}],recent:[],storage:[]}:{short:[],day:[],cycle:[],dbDay:[],dbCycle:[]};
 return Response.json({data:{viewer:{accounts:[data]}}});
};
const check=()=>runGuard({RULE_ID:'local',STUDIO_BUCKET_NAME:'test'},{fetcher});
assert.equal((await check()).status,'healthy');
assert.equal(changes,0);total++;
assert.equal((await check()).status,'tripped');
assert.equal(changes,1);total=0;
assert.equal((await check()).status,'latched');
assert.equal(changes,1);
console.log('PASS simulated rule update at 100000, no early trip, manual reset preserved');
const env={RULE_ID:'local',STUDIO_BUCKET_NAME:'test'};
const sleep=async()=>{};
for(const code of [429,500,503]){
 rule.enabled=false;changes=0;let hits=0;
 const result=await runGuard(env,{sleep,fetcher:async(url,init)=>{
  if(url.includes('billable-usage')&&++hits<3)return Response.json({errors:[{code:101}]},{status:code});
  return fetcher(url,init);
 }});
 assert.equal(result.status,'healthy');assert.equal(hits,3);assert.equal(changes,0);
}
total=100000;
for(const mode of ['lost','bad','transient','wrong']){
 rule.enabled=false;changes=0;let writes=0;
 const run=()=>runGuard(env,{sleep,fetcher:async (url,init)=>{
  if(init.method==='PATCH'){
   writes++;
   assert.equal(JSON.parse(init.body).position,undefined);
   if(mode==='lost'){await fetcher(url,init);throw Error('lost response');}
   if(mode==='bad')return Response.json({errors:[{code:123,message:'private'}]},{status:400});
   if(mode==='transient'&&writes===1)return new Response(null,{status:502});
  }
  if(mode==='wrong'&&url.includes('rulesets'))return Response.json({result:{rules:[{...rule,expression:'wrong'}]}});
  return fetcher(url,init);
 }});
 if(mode==='bad')await assert.rejects(run,e=>e.detail?.status===400 && e.detail.codes[0]===123 && !JSON.stringify(e).includes('private'));
 else if(mode==='wrong')await assert.rejects(run,/identity/);
 else assert.equal((await run()).status,'tripped');
 assert.equal(writes,({lost:1,bad:1,transient:2,wrong:0})[mode]);
}
rule.enabled=false;
let failedReads=0;
const failed=await runGuard(env,{sleep,fetcher:(url,init)=>{
 if(url.includes('billable-usage')){failedReads++;throw Error('network');}
 return fetcher(url,init);
}});
assert.equal(failedReads,3);assert.equal(failed.status,'tripped');assert.equal(failed.failure.stage,'billing');
console.log('PASS retries, identity, alert context, permanent refusal, lost response, fail closed');
{
 const {emailAlert}=await import('../../../infra/cost-guard/worker.mjs');
 const sent=[];
 const mail={ALERT_EMAIL:{send:async m=>sent.push(m)}};
 await emailAlert(mail,'failed',100);
 await emailAlert(mail,'failed',200);
 await emailAlert(mail,'tripped',300);
 assert.equal(sent.length,2);
 assert.ok(sent.every(m=>m.to==='yinyangeqlab@gmail.com' && m.from==='guard@alerts.yinyangeq.com'));
 await emailAlert(mail,'failed',3600200);
 assert.equal(sent.length,3);
 console.log('PASS restricted lab recipient and same-instance alert cooldown');
}
