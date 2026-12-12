// Fixes for Codex's review of the unified Listen rebuild (docs/reviews/2026-12-05-codex-unified-listen-review.md):
// Finding 3 (Listen asks for a listening session, and a failed check offers Try again) and Finding 5 (the
// sheet stays open while its parent refuses to close it). Finding 2 is fixed and checked on the consent
// wording branch. Synthetic requests only; no network or production data.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
const require=createRequire(import.meta.url);
function load(file,deps={}){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:name=>{if(name in deps)return deps[name];assert.ok(!name.startsWith('@/')&&name!=='cloudflare:workers',`unexpected import ${name}`);return require(name);},crypto,Date,Response,Request,URL,Headers,TextEncoder,TextDecoder,Promise,console,setTimeout,clearTimeout,AbortController,AbortSignal});return exports;}

// Finding 3: only a listening session opens a test; a failed check is not mistaken for one.
const session=load('site/lib/listen-session.ts');
const answer=(status,body={})=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
async function probe(listen,invites,options){const asked=[];const result=await session.listenSession(async(url,init)=>{asked.push([url,init?.cache]);if(url==='/api/listen-session')return listen(init);return invites(init);},options);return {result,asked};}
let run=await probe(()=>answer(200,{listening:true}),()=>assert.fail('no invite check when listening'));
assert.equal(run.result,'ready');assert.deepEqual(run.asked,[['/api/listen-session','no-store']]);
assert.equal((await probe(()=>answer(401),()=>answer(200,{enabled:true}))).result,'invite');
assert.equal((await probe(()=>answer(401),()=>answer(200,{enabled:false}))).result,'open');
// The access mode must be confirmed before Continue or Sign in is offered. A failed, rate-limited, malformed or
// slow invitation check is an unknown state, so it offers Try again (this replaced an expectation of "open").
assert.equal((await probe(()=>answer(401),()=>{throw Error('offline');})).result,'retry');
for(const status of [429,500,503])assert.equal((await probe(()=>answer(401),()=>answer(status,{enabled:false}))).result,'retry',`invite status ${status}`);
for(const body of [{},{enabled:'false'},null,[]])assert.equal((await probe(()=>answer(401),()=>answer(200,body))).result,'retry',`invite body ${JSON.stringify(body)}`);
assert.equal((await probe(()=>answer(401),()=>new Response('<html>',{status:200}))).result,'retry','non-JSON invite answer');
// A check that never answers ends in Try again after the bounded wait, and its request is aborted.
const hang=init=>new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(Error('aborted'))));
let started=Date.now();assert.equal((await probe(hang,()=>assert.fail('no invite check'),{timeoutMs:50})).result,'retry');assert.ok(Date.now()-started<2000);
started=Date.now();assert.equal((await probe(()=>answer(401),hang,{timeoutMs:50})).result,'retry','a pending invite check also times out');
assert.equal(session.LISTEN_SESSION_TIMEOUT_MS,10000);
// A superseded attempt (Try again pressed, or the page left) is aborted and resolves without a decision the screen uses.
const superseded=new AbortController();const pending=probe(hang,()=>assert.fail('no invite check'),{signal:superseded.signal});superseded.abort();assert.equal((await pending).result,'retry');
for(const status of [403,429,500,503])assert.equal((await probe(()=>answer(status),()=>assert.fail('no invite check after a failed probe'))).result,'retry',`status ${status}`);
assert.equal((await probe(()=>{throw TypeError('Failed to fetch');},()=>assert.fail('no invite check offline'))).result,'retry');
const screen=readFileSync('site/components/listen/listen-screen.tsx','utf8');
assert.ok(!screen.includes('/api/my-data'),'Listen must not treat a data-management session as listening access');
assert.match(screen,/listenSession\(fetch, \{ signal: controller\.signal \}\)/);assert.match(screen,/if \(!controller\.signal\.aborted\) setSession\(result\)/);assert.match(screen,/return \(\) => controller\.abort\(\)/);
assert.match(screen,/if \(session === "checking"\) return <ListenLoading mode=\{mode\}\/>/,'the session check keeps the stage with a loading status');
const route=readFileSync('site/app/listen/page.tsx','utf8');assert.match(route,/<Suspense fallback=\{<ListenLoading mode=\{mode\}\/>\}>/,'the first response has the Listen frame for the requested mode');assert.ok(!route.includes('fallback={null}'));assert.match(screen,/session === "retry"[\s\S]*?Try again/);

// The route answers only with the identity the gate passes for a listener or admin session.
const auth=headersFor=>load('site/app/chatgpt-auth.ts',{'next/headers':{headers:async()=>new Headers(headersFor)},'next/navigation':{redirect(){throw Error('no redirect');}}});
const listenRoute=headersFor=>load('site/app/api/listen-session/route.ts',{'@/app/chatgpt-auth':auth(headersFor)});
let response=await listenRoute({'x-yinyang-data-session':'a'.repeat(64)}).GET();
assert.equal(response.status,401);assert.deepEqual(await response.json(),{listening:false});assert.match(response.headers.get('Cache-Control'),/no-store/);
response=await listenRoute({'oai-authenticated-user-id':'invite:fixture','oai-authenticated-user-full-name':'Fixture%20listener','oai-authenticated-user-full-name-encoding':'percent-encoded-utf-8'}).GET();
assert.equal(response.status,200);assert.deepEqual(await response.json(),{listening:true});

// Finding 5: Escape asks the parent instead of closing the dialog, and a dialog the browser closes anyway
// is shown again while the parent still wants it open. (Also exercised in a local browser preview; see the
// fix-listen-review-findings claim row in docs/COORDINATION.md.)
const kit=readFileSync('site/components/kit/index.tsx','utf8');
const sheet=kit.slice(kit.indexOf('export function Sheet'),kit.indexOf('export function Toast'));
assert.match(sheet,/addEventListener\("cancel"/);assert.match(sheet,/event\.preventDefault\(\); ask\.current\(\)/);
assert.match(sheet,/addEventListener\("close"/);assert.match(sheet,/wanted\.current && dialog\.isConnected && !dialog\.open\) dialog\.showModal\(\)/);
assert.ok(!/<dialog[^>]*onClose=/.test(sheet),'the dialog must not report a close the parent did not accept');
console.log('PASS Listen review fixes: listening-session check and retry, and the guarded sheet.');
