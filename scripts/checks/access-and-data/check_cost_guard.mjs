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
total=0;
// Three six-second analytics timeouts used to leave the entire site blocked.
// A fresh, successful check must cancel the pending shutdown without a PATCH.
async function outage({failures=3, failedStage='analytics', duringWait=()=>{}, dryRun=false, response=fetcher}={}) {
 rule.enabled=false;changes=0;
 let reads=0,now=Date.parse('2026-12-29T12:40:38Z'),warnings=0;
 const waits=[],ends=[];
 const result=await runGuard(env,{
   dryRun,clock:()=>new Date(now),onDegraded:()=>{warnings++;},
   sleep:async ms=>{waits.push(ms);now+=ms;if(ms>=30000)duringWait();},
   fetcher:async(url,init)=>{
     const billing=url.includes('billable-usage');
     const analytics=url.endsWith('/graphql')&&init.body.includes('query CostGuard');
     if(analytics)ends.push(JSON.parse(init.body).variables.end);
     if((failedStage==='billing'?billing:analytics)&&++reads<=failures){
       now+=6000;throw Error('simulated timeout');
     }
     return response(url,init);
   },
 });
 return {result,waits,ends,warnings};
}
for(const failedStage of ['analytics','billing']){
 const {result,waits,ends,warnings}=await outage({failedStage});
 assert.equal(result.status,'healthy');assert.equal(result.recovered,true);
 assert.equal(warnings,1);assert.equal(changes,0);assert.equal(rule.enabled,false);
 assert.deepEqual(waits,[500,1000,30000]);assert.ok(Date.parse(ends.at(-1))>Date.parse(ends[0]));
}
{
 const {result,waits,warnings}=await outage({failures:Infinity});
 assert.equal(result.status,'tripped');assert.equal(result.failure.stage,'analytics');
 assert.equal(result.monitoringLost,true);
 assert.equal(changes,1);assert.equal(warnings,1);assert.deepEqual(waits,[500,1000,30000,60000]);
 assert.equal((await check()).status,'latched');assert.equal(changes,1);
}
{
 const {result,warnings}=await outage({failures:Infinity,dryRun:true});
 assert.equal(result.status,'would-trip');assert.equal(warnings,0);assert.equal(changes,0);
}
assert.equal((await outage({duringWait:()=>{rule.enabled=true;}})).result.status,'latched');
assert.equal(changes,0);
await assert.rejects(outage({duringWait:()=>{rule.description='unrelated';}}),/identity/);
rule.description=DESCRIPTION;
assert.equal(changes,0);
for(const failedStage of ['billing','analytics']){
 const {result,waits}=await outage({failedStage,response:async(url,init)=>{
   if(url.includes('billable-usage'))return Response.json({success:true,result:[{
     BillingCurrency:'USD',ServiceName:'test',BillingPeriodStart:'a',ChargePeriodStart:'a',ChargePeriodEnd:'b',ContractedCost:25}]});
   if(url.endsWith('/graphql'))return Response.json({data:{viewer:{accounts:[{
     short:[{sum:{requests:10000,cpuTimeUs:1}}],day:[],cycle:[],dbDay:[],dbCycle:[]}]}}});
   return fetcher(url,init);
 }});
 assert.equal(result.status,'tripped');assert.equal(changes,1);assert.deepEqual(waits,[]);
 assert.equal(result.monitoringLost,undefined);
 assert.match(result.reasons[0],failedStage==='analytics'?/usageDollars/:/requests15m/);
}
total=100000;
assert.match((await outage()).result.reasons[0],/Studio operations24h/);
assert.equal(changes,1);
total=0;
rule.enabled=false;
{
 const {result,waits}=await outage({failures:4});
 assert.equal(result.recovered,true);assert.deepEqual(waits,[500,1000,30000,60000]);
 assert.equal(changes,0);
 const refused=await runGuard(env,{sleep:async()=>assert.fail('no wait for denied monitoring'),fetcher:(url,init)=>{
   if(url.includes('billable-usage'))return Response.json({success:false},{status:403});
   return fetcher(url,init);
 }});
 assert.equal(refused.status,'tripped');assert.equal(refused.monitoringLost,true);
 assert.equal(refused.failure.status,403);assert.equal(changes,1);
}
rule.enabled=false;
let failedReads=0;
const failed=await runGuard(env,{sleep,fetcher:(url,init)=>{
 if(url.includes('billable-usage')){failedReads++;throw Error('network');}
 return fetcher(url,init);
}});
assert.equal(failedReads,5);assert.equal(failed.status,'tripped');assert.equal(failed.failure.stage,'billing');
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
 for(const kind of ['delayed','recovered','unmonitored','tripped','latched','latched'])await emailAlert(mail,kind,3600500);
 assert.deepEqual(sent.slice(3).map(m=>m.subject.split(' — ')[1]),[
   'Monitoring delayed - retrying','Monitoring recovered','SITE BLOCKED - monitoring failed',
   'SITE BLOCKED - usage limit reached','SITE STILL BLOCKED - manual reset needed']);
 assert.ok(sent.every(m=>m.to==='yinyangeqlab@gmail.com'));
 console.log('PASS timeouts recover, sustained loss fails closed, measured limits win, hourly reminder restricted to the lab');
 console.log('PASS restricted lab recipient and same-instance alert cooldown');
}
