import * as requestError from '../../../site/lib/request-error.ts';
import * as summary from '../../../site/lib/saved-section-summary.ts';
import * as activity from '../../../site/lib/account-sync-activity.ts';
import assert from'node:assert/strict';import{readFileSync}from'node:fs';import vm from'node:vm';import ts from'typescript';import * as account from'../../../site/lib/account-sync.mjs';import*as cache from'../../../site/lib/account-sync-cache.mjs';import{withoutErasedRows}from'../../../site/lib/account-sync-transfer.mjs';
const store=new Map([['target-lab-trials','[{"id":"synthetic-result","recorded":false}]'],['target-lab-private-targets','[]']]);const storage={getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value),removeItem:key=>store.delete(key)};
let releaseRead;let pendingRead=new Promise(resolve=>releaseRead=resolve);
let remote={accountKey:'fixture-account',epoch:'fixture',revision:1,initialized:true,values:{'target-lab-trials':store.get('target-lab-trials')},activity:[],next:null},index=0,allowRemove=false;const hooks=[],effects=[],events=new Map(),requests=[];
const callbacks=[];
const jsx=(type,props)=>({type,props:props||{}}),react={useCallback:fn=>{const n=index++;return callbacks[n]??=fn;},useState:initial=>{const n=index++;if(!(n in hooks))hooks[n]=initial;return[hooks[n],v=>{hooks[n]=typeof v==='function'?v(hooks[n]):v;}];},useRef:initial=>{const n=index++;if(!(n in hooks))hooks[n]={current:initial};return hooks[n];},useEffect:(fn,deps)=>{const n=index++;if(!hooks[n]||deps.some((v,i)=>v!==hooks[n][i])){hooks[n]=deps;effects.push(fn);}}};
const exports={};vm.runInNewContext(ts.transpileModule(readFileSync('site/components/account-sync-manager.tsx','utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:name=>name==='@/lib/request-error'?requestError:name==='@/lib/saved-section-summary'?summary:name==='@/lib/account-sync-activity'?activity:name==='react'?react:name==='react/jsx-runtime'?{jsx,jsxs:jsx}:name==='@/lib/account-sync.mjs'?account:name==='@/lib/account-sync-cache.mjs'?cache:name==='@/lib/account-sync-transfer.mjs'?{withoutErasedRows,readAccountState:async()=>{if(pendingRead){const wait=pendingRead;pendingRead=null;await wait;}return remote;},writeAccountState:async(state,values)=>{assert.equal(state.revision,remote.revision);requests.push({url:'/api/my-profile/sync',options:{method:'POST'}});remote={...remote,values,revision:remote.revision+1};return remote;}}:undefined,URLSearchParams,AbortController,setTimeout,clearTimeout,Event,localStorage:storage,window:{dispatchEvent:event=>events.get(event.type)?.(),addEventListener:(name,fn)=>events.set(name,fn),removeEventListener:name=>events.delete(name),confirm:()=>allowRemove},navigator:{locks:{request:async(name,fn)=>fn()}},fetch:async(url,options)=>{requests.push({url,options});if(options?.method==='POST'){const body=JSON.parse(options.body);assert.equal(body.revision,remote.revision);remote={...remote,values:body.values,revision:remote.revision+1};}return Response.json(remote);},Response});
const walk=node=>!node||typeof node!=='object'?[]:Array.isArray(node)?node.flatMap(walk):[node,...walk(node.props?.children)];const text=node=>node==null||typeof node==='boolean'?'':typeof node!=='object'?String(node):Array.isArray(node)?node.map(text).join(''):text(node.props?.children);
const render=()=>{index=0;return exports.default({});},button=label=>walk(render()).find(node=>node.type==='button'&&text(node)===label);const flush=(delay=10)=>new Promise(resolve=>setTimeout(resolve,delay));
const runEffects=()=>effects.splice(0).forEach(fn=>fn());
const closed=render();runEffects();await flush();assert.equal(activity.getAccountSyncActivity().phase,'idle','Collapsed review never inspects the whole account');closed.props.onToggle({currentTarget:{open:true}});render();runEffects();await flush();assert.equal(activity.getAccountSyncActivity().phase,'checking');activity.setAccountSyncActivity('checking','Concurrent automatic check');activity.setAccountSyncActivity('idle');assert.equal(activity.getAccountSyncActivity().phase,'checking','Completing another request cannot hide the pending review check');releaseRead();await flush();assert.ok(button('Add this browser’s copy to account'));assert.equal(activity.getAccountSyncActivity().phase,'idle');assert.ok(!button('Keep account deletion'),'Absence must not be described as a confirmed account deletion');
button('Remove this browser-only section').props.onClick();await flush();assert.equal(requests.filter(r=>r.options?.method==='POST').length,0,'Cancel removal never writes or deletes');assert.equal(store.get('target-lab-private-targets'),'[]');
store.set('target-lab-private-targets','[{"id":"new-edit"}]');button('Add this browser’s copy to account').props.onClick();await flush();assert.equal(requests.filter(r=>r.options?.method==='POST').length,0,'An unseen local edit cannot be overwritten by a stale preview');
events.get('yinyang-data-changed')();await flush(800);button('Add this browser’s copy to account').props.onClick();await flush();assert.equal(remote.values['target-lab-private-targets'],'[{"id":"new-edit"}]');assert.equal(remote.values['target-lab-trials'],'[{"id":"synthetic-result","recorded":false}]');
// A completed incoming sync must clear a previously displayed browser-only difference.
store.set('target-lab-library-eqs-v1','[]');button('Reload saved copies').props.onClick();await flush();assert.ok(button('Add this browser’s copy to account'));store.delete('target-lab-library-eqs-v1');events.get('yinyang-data-changed')();await flush(800);assert.equal(button('Add this browser’s copy to account'),undefined,'Incoming sync event refreshes stale local differences');
// Keep the original ancestor for another section, even after choosing a copy for this one.
const trials='target-lab-trials', targets='target-lab-private-targets';
const trialCopy=x=>JSON.stringify([{id:'synthetic-result',x}]);
await cache.writeSyncBase(storage,{...remote,values:{...remote.values,[trials]:trialCopy(0)}});
remote={...remote,values:{...remote.values,[trials]:trialCopy(2)}};
store.set(trials,trialCopy(1));
store.set(targets,'[{"id":"edited-target"}]');
button('Reload saved copies').props.onClick();await flush();
// The target removed here since the last sync leaves the account too, so the page asks first.
const combine=async()=>{walk(render()).filter(node=>node.type==='details'&&text(node).startsWith('Private targets'))
  .flatMap(walk).find(node=>node.type==='button'&&text(node)==='Combine both copies').props.onClick();await flush();};
const posts=requests.filter(r=>r.options?.method==='POST').length;
await combine();assert.equal(requests.filter(r=>r.options?.method==='POST').length,posts,'A removal that is not confirmed changes nothing');
allowRemove=true;await combine();
const base=await cache.readSyncBase(storage);
assert.equal(base.values[trials],trialCopy(0),'Resolving a target does not acknowledge the unrelated account trial');
assert.equal(base.values[targets],store.get(targets));
assert.equal(base.revision,-1,'A partially acknowledged copy cannot be used for a full revision shortcut');
const stillDifferent=account.mergeAccountValues(base.values,account.captureAccountValues(storage),remote.values);
assert.deepEqual(stillDifferent.conflicts,[trials],'The unresolved trial remains a conflict');
console.log('PASS actual sync manager: lazy inspection, incoming/manual refresh, clear absence labels, review before removal, stale-local-edit protection, explicit add and preservation of original results. Synthetic storage only.');
