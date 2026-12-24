// Actual page/component handlers with synthetic storage and deferred transports only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {captureAccountValues} from '../../../site/lib/account-sync.mjs';
const require = createRequire(import.meta.url);
const deferred = () => { let resolve,reject; const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject}; };
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
let checks=0;
const check=(value,message)=>{assert.ok(value,message);checks++;};
{
 const source=fs.readFileSync('site/app/preference-tuning/editor.tsx','utf8'),ast=ts.createSourceFile('tuning.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let initializer;
 const visit=node=>{if(ts.isVariableDeclaration(node)&&node.name.getText(ast)==='preparePreviewFit')initializer=node.initializer.getText(ast);ts.forEachChild(node,visit);};visit(ast);assert.ok(initializer);
 const jobs=[],messages=[],current={context:{sampleRate:48000,currentTime:0},output:{gain:{cancelScheduledValues(){},setValueAtTime(){}}},filters:[{}]};
 const state={playbackAllowed:{current:true},playbackIntent:{current:0},stagePreamp:(_filters,preamp)=>preamp,fitter:{method:"standard",bands:10},AbortController,Error,JSON,useCallback:fn=>fn,measurement:{points:[[20,0],[20000,0]]},normalized:[[20,0],[20000,0]],filters:[],soundMode:"target",savedEq:undefined,eqOn:true,setPreparingEq(){},graph:{current},media:{current:{pause(){}}},previewGain:()=>1,applyOutput(){},setOutput:(graph,db)=>graph.output.gain.setValueAtTime(10**(db/20),0),replaceEqStage:()=>({}),safeGain(){},setFit(){},setMessage:value=>messages.push(value),fitAutoEqAsync(_request,signal){const job=deferred();jobs.push(job);signal.addEventListener('abort',()=>job.reject(new DOMException('EQ request cancelled.','AbortError')),{once:true});return job.promise;}};
 const key=ast.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='previewFitKey');
 assert.ok(key);
 const prepare=vm.runInNewContext(ts.transpileModule(key.getText(ast)+';('+initializer+')',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,state);
 const old=prepare(current);state.measurement={points:[[20,5],[20000,-2]]};const next=prepare(current);await flush();
 check(messages.length===0,'Superseded Tuning fits never display cancellation errors');jobs[1].resolve([{filters:[],preamp:-1}]);check(await next,'Replacement Tuning fit can succeed');check(await old===false,'Obsolete Tuning fit cannot apply');
}
const text=n=>n==null||typeof n==='boolean'?'':typeof n!=='object'?String(n):Array.isArray(n)?n.map(text).join(''):text(n.props?.children);
const all=(n,fn)=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(x=>all(x,fn)):[...(fn(n)?[n]:[]),...all(n.props?.children,fn),...(n.type==='@/components/sound-setup'?[...all(n.props?.headphones,fn),...all(n.props?.target,fn),...all(n.props?.savedExtra,fn)]:[])];
function mount(path,{globals={},imports={},audio,props={},queueFunctional=false}={}){
 const hooks=[],effects=[],events=new Map(),timers=[],updates=[];let index=0,tree,live=true,late=0;
 const React={
  lazy:require("react").lazy,
  useState(initial){const i=index++;if(!hooks[i])hooks[i]={value:typeof initial==='function'?initial():initial};return[hooks[i].value,next=>{if(!live)late++;if(queueFunctional&&typeof next==='function')updates.push(()=>{hooks[i].value=next(hooks[i].value);});else hooks[i].value=typeof next==='function'?next(hooks[i].value):next;}];},
  useId(){const i=index++;if(!hooks[i])hooks[i]={value:"fixture-"+i};return hooks[i].value;},
  useRef(initial){const i=index++;if(!hooks[i])hooks[i]={current:initial};return hooks[i];},
  useMemo(fn,deps){const i=index++;if(!hooks[i]||deps.some((v,j)=>!Object.is(v,hooks[i].deps[j])))hooks[i]={value:fn(),deps};return hooks[i].value;},
  useEffectEvent:fn=>fn,
  useCallback(fn,deps){const i=index++;if(!hooks[i]||deps.some((v,j)=>!Object.is(v,hooks[i].deps[j])))hooks[i]={value:fn,deps};return hooks[i].value;},
  useSyncExternalStore(_subscribe,getSnapshot){return getSnapshot();},
  useEffect(fn,deps){const i=index++;if(!hooks[i]||!deps||deps.some((v,j)=>!Object.is(v,hooks[i].deps[j]))){const cleanup=hooks[i]?.cleanup;hooks[i]={deps};effects.push(()=>{cleanup?.();hooks[i].cleanup=fn();});}},
 };
 const jsx=(type,props)=>{if(props?.ref&&typeof type==='string')props.ref.current=type==='audio'?audio:{focus(){},getBoundingClientRect:()=>({width:800,height:230})};return{type,props};};
 const storage=new Map();
 const window={location:{search:'',reload(){globals.onReload?.();}},addEventListener(n,fn){if(!events.has(n))events.set(n,new Set());events.get(n).add(fn);},removeEventListener(n,fn){events.get(n)?.delete(fn);},dispatchEvent(event){for(const fn of events.get(event.type)||[])fn(event);},setInterval(fn,delay){timers.push({fn,delay});return timers.length;},clearInterval(){},setTimeout(){return 0;},clearTimeout(){}};
 const TestEvent = class { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } };
 const env={performance:{timeOrigin:0,now:()=>(globals.Date||Date).now()},Event:TestEvent,CustomEvent:TestEvent,document:{querySelector:()=>null,addEventListener:(n,fn)=>window.addEventListener(n,fn),removeEventListener:(n,fn)=>window.removeEventListener(n,fn)},console,Error,URL,Blob,AbortController,TextEncoder:globalThis.TextEncoder,Date,JSON,URLSearchParams,queueMicrotask,setTimeout(){},clearTimeout(){},clearInterval(){},window,localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},...globals};
 const cache=new Map();
 function load(file){if(cache.has(file))return cache.get(file);const mod={exports:{}};cache.set(file,mod.exports);const req=id=>{
  if(id==='react')return React;if(id==='react/jsx-runtime')return{jsx,jsxs:jsx,Fragment:'fragment'};if(id in imports)return imports[id];if(id.endsWith('.css'))return{};
  if(id==='@base-ui/react/combobox'||id==='@base-ui/react/menu')return { [id.endsWith('/menu') ? 'Menu' : 'Combobox']:new Proxy({},{get:(_,part)=>`${id}/${part}`}) };
  // Worker execution has its own real-engine suite; these tests defer transports.
  if(id==='@/lib/autoeq-client'||id==='./autoeq-client')return{fitAutoEqAsync:async()=>[]};
  if(id==='@/lib/file-song-peaks'||id==='./file-song-peaks')return{measureFilePeaks:async()=>undefined};
  if(id==='@/components/embed-common')return load('site/components/embed-common.ts');
  if(id==='@/components/playback-transport')return load('site/components/playback-transport.tsx');
  if(id==='@/components/admin-table')return load('site/components/admin-table.tsx');
  if(id==='@/components/use-activity-history')return load('site/components/use-activity-history.ts');
  if(id==='@/components/use-song-votes')return load('site/components/use-song-votes.tsx');
  if(id==='@/components/site-help-actions')return{useSiteHelpActions:()=>null};
  if(id.startsWith('@/components/')||id==='next/link')return{default:id,useInvitesEnabled:()=>false,useConsentPrompt:()=>({ask:async fn=>fn(true),prompt:null})};
  if(id==='lucide-react')return new Proxy({},{get:(_,k)=>String(k)});
  if(id.startsWith('@/data/music-artwork/')&&id.endsWith('.webp?url&no-inline'))return '/fixture/'+id.split('/').at(-1).split('?')[0];
  if(id.startsWith('@/data/')&&id.endsWith('.json'))return {default:require('../../../site/'+id.slice(2))};
  if(id.startsWith('@/lib/')){const name='site/'+id.slice(2);if(fs.existsSync(name+'.ts'))return load(name+'.ts');return require('../../../'+name);}
  if(id.startsWith('.')){const base=fileURLToPath(new URL(id,new URL('../../../'+file,import.meta.url)));const extension=['.ts','.tsx'].find(ext=>fs.existsSync(base+ext));if(extension)return load((base+extension).replace(fileURLToPath(new URL('../../../',import.meta.url)),''));return require(base);}
  return require(id);
 };
 // Vite resolves optional local art only at build time. Exercise the no-media checkout here.
 const source=fs.readFileSync(file,'utf8');
 vm.runInNewContext(ts.transpileModule(file==='site/lib/music-artwork.ts'?source.replaceAll('import.meta.glob','(() => ({}))'):source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{...env,require:req,module:mod,exports:mod.exports});cache.set(file,mod.exports);return mod.exports;}
 const Component=load(path).default;
 const h={render(){while(updates.length)updates.shift()();index=0;tree=Component(props);while(effects.length)effects.shift()();return tree;},find(fn){const nodes=all(tree,fn);assert.equal(nodes.length,1,'One rendered element expected');return nodes[0];},button(label){return this.find(n=>n.type==='button'&&text(n).trim()===label||n.type==='@/components/play-button'&&(n.props.playing?n.props.pauseLabel:n.props.playLabel)===label);},get tree(){return tree;},events,timers,storage,get late(){return late;},unmount(){live=false;for(const hook of hooks)hook?.cleanup?.();},load};h.render();return h;
}
class PlaybackTarget { constructor(region=null){this.region=region;} closest(selector){return selector.split(",").some(part=>part.trim()===this.region)?{}:null;} }
function tuning({blocked=false,queueFunctional=false}={}){
 const jobs=[],requests=[],play=deferred(),actions=[];const node=()=>({connect(){},disconnect(){},frequency:{value:0},gain:{value:0,cancelScheduledValues(){},setValueAtTime(){},linearRampToValueAtTime(){},setTargetAtTime(){}},Q:{value:0}});
 const audio={src:'',currentSrc:'',paused:true,duration:45,currentTime:0,load(){actions.push('load');},pause(){this.paused=true;},play(){this.paused=false;return play.promise;}};
 class AudioContext extends EventTarget {state='running';destination={};createGain=node;createBiquadFilter=node;createMediaElementSource(){actions.push('media-source');return node();}createAnalyser(){return{...node(),fftSize:0};}resume(){return Promise.resolve();}close(){this.state='closed';return Promise.resolve();}}
 const h=mount('site/app/preference-tuning/editor.tsx',{audio,queueFunctional,imports:{'@/lib/curated-waveforms':{curatedWaveform:url=>({id:url})},'@/lib/loudness':{analyzeTrack(file){const job=deferred();jobs.push({file,...job});return job.promise;}},'@/lib/music-catalog':{listeningPool:[{fileUrl:'/synthetic.wav',title:'Synthetic',artist:'Fixture'}]}},globals:{Element:PlaybackTarget,HTMLElement:PlaybackTarget,AudioContext,URL:{createObjectURL:f=>'blob:'+f.name,revokeObjectURL(){}},fetch:async url=>{if(url.startsWith('/api/'))return{ok:true,json:async()=>url==='/api/targets'?[]:{}};const job=deferred();requests.push(job);return job.promise;},...(blocked?{localStorage:{getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}}}:{} )}});
 h.render();h.find(n=>n.props?.['data-tab']==='music').props.onClick();h.render();
 return Object.assign(h,{audio,jobs,requests,play,actions,choose(name){h.find(n=>n.type==='input'&&n.props.type==='file'&&!n.props.multiple&&n.props.accept.startsWith('audio/')).props.onChange({target:{files:[{name}]}});h.render();},wave(){return h.find(n=>n.type==='@/components/track-waveform').props;}});
}
{
 const h=tuning();await flush();h.render();h.choose('native-control.wav');
 check(h.actions.indexOf('media-source')>=0&&h.actions.indexOf('media-source')<h.actions.indexOf('load'),'Tuning connects the processed media source before metadata prerolls in WebKit');
 h.audio.paused=false;h.find(n=>n.type==='audio').props.onPlay();h.render();
 check(h.audio.paused,'An initial native/OS media Play cannot bypass the Tuning graph and headroom');
 check(text(h.tree).includes('Press Play music'),'Native playback before initialization gives an actionable gesture prompt');
 h.find(n=>['Play music','Pause music'].includes(n.props?.['aria-label'])).props.onClick();
 check(!h.audio.paused,'The explicit Play gesture initializes the graph and starts playback');h.play.resolve();await flush();h.unmount();
}
{
 const measurement={id:'same-id',name:'Synthetic',type:'oe',points:[[20,0],[20000,0]]};
 const store=new Map([['target-lab-measurements',JSON.stringify([measurement])],['target-lab-active-measurement',measurement.id]]);
 const jobs=[],variant=(bands,method='standard')=>({bands,method,priority:'close',engine:'legacy',filters:[{hz:1000,gain:0,q:1}],preamp:-1,rms:0,peakBoost:0});
 const open=()=>mount('site/app/preference-tuning/editor.tsx',{imports:{'@/lib/music-catalog':{listeningPool:[]},'@/lib/eq-candidates':{generateEqCandidates(_raw,_curve,signal){const job=deferred();jobs.push({...job,signal});return job.promise;}}},globals:{localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},fetch:async()=>({ok:true,json:async()=>[]})}});
 const h=open();
 const showExport=editor=>{editor.find(n=>n.props?.['data-tab']==='export').props.onClick();editor.render();};
 await flush();h.render();showExport(h);
 const edit=points=>{h.find(n=>n.type==='@/components/headphone-picker').props.onEdit(measurement.id);h.render();h.find(n=>n.type==='@/components/measurement-manager').props.onUpdate({...measurement,points});h.render();};
 h.button('Generate My EQ').props.onClick();await flush();
 jobs[0].resolve([variant(10),variant(15),variant(20),variant(30)]);await flush();h.render();
 check(h.find(n=>n.type==='@/components/eq-candidate-results').props.variants.length===4,'Generated comparisons reach the shared results graph and export controls');
 const returned=open();await flush();returned.render();
 check(all(returned.tree,n=>n.type==='@/components/eq-candidate-results').length===0,'Restored EQ comparisons are deferred while Export is hidden');
 showExport(returned);
 check(returned.find(n=>n.type==='@/components/eq-candidate-results').props.variants.length===4,'A fresh visit with matching inputs restores the last generated EQ set without refitting');
 returned.unmount();
 edit([[20,5],[20000,-3]]);showExport(h);
 check(all(h.tree,n=>n.type==='@/components/eq-candidate-results').length===0,'Editing measurement points under the same ID invalidates finished exports');
 h.button('Generate My EQ').props.onClick();await flush();const pending=jobs[1];
 edit([[20,8],[20000,-4]]);check(pending.signal.aborted,'Same-ID measurement edits cancel pending finalization');
 pending.reject(new DOMException('Cancelled','AbortError'));await flush();h.render();showExport(h);
 check(all(h.tree,n=>n.type==='@/components/eq-candidate-results').length===0,'Cancelled finalization cannot restore stale downloads');h.unmount();
}
{
 // Quick AutoEQ shows the suggested EQ while the others are still being made.
 const measurement={id:'quick',name:'Synthetic',type:'oe',points:[[20,0],[20000,0]]},goal={id:'flat',name:'Flat',points:[[20,0],[20000,0]]};
 const jobs=[],variant=(method,bands,sampleRate=48000)=>({bands,method,priority:'close',engine:'joint',engineVersion:method,sampleRate,filters:[{hz:1000,gain:0,q:1}],preamp:-1,rms:0,peakBoost:0});
 const open=async()=>{
  const store=new Map([['target-lab-measurements',JSON.stringify([measurement])],['target-lab-active-measurement',measurement.id]]);
  const h=mount('site/app/preference-tuning/editor.tsx',{props:{quick:true,visible:true},imports:{'@/lib/music-catalog':{listeningPool:[]},'@/lib/eq-candidates':{generateEqCandidates(_raw,_curve,signal,_progress,_type,rate,early){const job=deferred();jobs.push({...job,signal,rate,early});return job.promise;}}},globals:{localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},fetch:async()=>({ok:true,json:async()=>[]})}});
  const page=()=>h.find(n=>n.props?.onGenerate).props,settle=async()=>{for(let i=0;i<4;i++){await flush();h.render();}};
  await settle();page().onGenerate(measurement,goal);await settle();
  return{h,page,settle,job:jobs.at(-1),saved:()=>[...store.keys()].some(k=>k.startsWith('yinyang-generated-eq-results-v1'))};
 };
 const close=variant('joint',20),louder=variant('louder',20),others=[close,variant('joint',10),louder,variant('peqdb-precise',20)];
 const louderKey='louder:20:joint:louder';
 {
  const {h,page,settle,job,saved}=await open();
  check(page().busy&&!page().making&&!page().result&&job.early.bands===20,'Quick AutoEQ asks for the fit at the filter limit first');
  job.early.show([close]);await settle();
  check(page().result.variants.length===1&&!page().busy&&page().making,'The suggested EQ can be used while the others are made');
  job.early.show([close,louder]);await settle();
  check(page().result.variants.length===2&&!page().busy&&page().making,'Its louder version joins it');
  check(!saved(),'An unfinished set is never kept');
  page().onManualPick(louderKey);page().onPick(louder);await settle();
  job.resolve(others);await settle();
  check(page().result.variants.length===4&&!page().busy&&!page().making&&saved(),'The full set replaces the early EQ and is kept');
  check(page().pick===louderKey&&page().result.fitter.method==='louder','A pick made while the others were made stays, and playback stays on it');h.unmount();
 }
 {
  const {h,page,settle,job}=await open();
  job.early.show([close,louder]);await settle();page().onManualPick(louderKey);await settle();
  page().onSampleRate(44100);await settle();const next=jobs.at(-1);
  check(job.signal.aborted&&next.rate===44100&&page().busy&&!page().making&&page().result.variants.length===2,'Another rate starts over and keeps the EQ on screen');
  job.early.show([close]);await settle();check(page().busy,'A cancelled run cannot show its EQ');
  next.early.show([variant('joint',20,44100)]);await settle();
  check(page().busy&&page().result.variants.length===2,'The picked EQ stays on screen until it is made for the new rate');
  next.early.show([variant('joint',20,44100),variant('louder',20,44100)]);await settle();
  check(!page().busy&&page().making&&page().result.variants.every(fit=>fit.sampleRate===44100),'The new rate shows as soon as the pick is ready');
  page().onChange();await settle();
  check(next.signal.aborted&&!page().result&&!page().making,'Change stops the run and returns to the choices');h.unmount();
 }
 {
  const {h,page,settle,job,saved}=await open();
  job.early.show([close,louder]);await settle();job.reject(Error('Synthetic failure.'));await settle();
  check(page().result.variants.length===2&&!page().busy&&!page().making&&!saved(),'The suggested EQ stays usable when a later one fails');h.unmount();
 }
}
{
 const rows = [
  {id:'first', name:'YinYang Zeta', creator:'Fixture Lab', rank:1},
  {id:'second', name:'YinYang Alpha', creator:'Fixture Lab', rank:2},
  {id:'by-source', name:'Another target', creator:'YinYang Lab'},
  {id:'unrelated', name:'Unrelated', creator:'Other'},
 ];
 const props = { targets:rows, selected:rows[3], onSelect(id){ props.selected = rows.find(row=>row.id===id); } };
 const h = mount('site/app/preference-tuning/target-picker.tsx', {props});
 const combo = () => h.find(n=>n.type==='@base-ui/react/combobox/Root').props;
 const enter = query => { combo().onInputValueChange(query,{reason:'input-change'}); h.render(); };
 check(all(h.tree,n=>n.type==='select').length===0 && all(h.tree,n=>n.type==='@base-ui/react/combobox/Input').length===1,'Target search and selection use one input without a separate select');
 const anchor = h.find(n=>n.props?.className==='pt-target-input').props.ref;
 const positioner = h.find(n=>n.type==='@base-ui/react/combobox/Positioner').props;
 check(positioner.anchor===anchor && positioner.side==='bottom' && positioner.collisionAvoidance.side==='none','Target results stay attached directly below the same search field');
 check(combo().inputValue==='Unrelated' && !combo().open,'A closed picker shows the committed target');
 const changeSort = order => { h.find(n=>n.type==='@base-ui/react/menu/RadioGroup').props.onValueChange(order); h.render(); };
 assert.deepEqual(Array.from(combo().filteredItems,row=>row.id),['by-source','unrelated','second','first']);
 changeSort('reverse');
 assert.deepEqual(Array.from(combo().filteredItems,row=>row.id),['first','second','unrelated','by-source']);
 const {byTitle}=h.load('site/lib/search.ts');
 assert.deepEqual(['5','Beta','!','Éclair','Alpha'].sort(byTitle).slice(0,3),['Alpha','Beta','Éclair']);
 assert.deepEqual(['5','Beta','!','Éclair','Alpha'].sort((a,b)=>byTitle(a,b,true)).slice(0,3),['Éclair','Beta','Alpha']);
 changeSort('rank');
 enter('yin');
 assert.deepEqual(Array.from(combo().filteredItems,row=>row.id),['first','second','by-source']);
 check(combo().open && combo().inputValue==='yin' && props.selected.id==='unrelated','Typing opens name and source matches without changing the target');
 combo().onValueChange(combo().filteredItems[1]); combo().onOpenChange(false); h.render();
 check(combo().inputValue==='#2 · YinYang Alpha' && !combo().open,'Choosing a match replaces the query in the same input');
 enter('no such target');
 check(combo().filteredItems.length===0,'No-match results omit the previously selected target');
 combo().onOpenChange(false); h.render();
 check(combo().inputValue==='#2 · YinYang Alpha','Dismissing search restores the selected target');
 h.find(n=>n.type==='@base-ui/react/menu/RadioGroup').props.onValueChange('name'); h.render();
 enter('yin');
 assert.deepEqual(Array.from(combo().filteredItems,row=>row.id),['by-source','second','first']);
 combo().onValueChange(null); enter('');
 check(combo().filteredItems.length===4 && props.selected.id==='second','Clearing a search restores all options without clearing the applied target');
 h.unmount();
}
{
 const measurement={id:'ear-fixture',name:'Synthetic headphones',type:'oe',points:[[20,0],[20000,0]]};
 const preset={id:'ear-saved-eq',name:'Synthetic saved EQ',source:'fixture',preamp:-12,measurementId:measurement.id,filters:[{type:'HSC',hz:4000,gain:3,q:.8}]};
 const values=new Map([['target-lab-measurements',JSON.stringify([measurement])],['target-lab-active-measurement',measurement.id],['target-lab-library-eqs-v1',JSON.stringify([preset])]]);
 const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
 const requests=[];
 const fit={filters:[{type:'PK',hz:200,gain:2,q:1}],preamp:-2.5,engine:'legacy',engineVersion:'fixture'};
 const h=mount('site/app/ear-tuning/page.tsx',{imports:{'./guide':{default:'ear-guide'},'./ranked-practice':{default:'ranked-practice'},'./adjustment-handles':{gainLimit:band=>band.kind==='peak'?12:6},'./frequency-navigator':{default:'frequency-navigator'},'./peak-dip-icon':{default:'peak-dip-icon'},'./adjustment-width':{default:'adjustment-width'},'./playback-keys':{useEarPlaybackKeys:()=>()=>{}},'@/lib/music-catalog':{listeningPool:[]},'@/lib/autoeq-client':{fitAutoEqAsync(request){requests.push(request);return Promise.resolve([fit]);}}},globals:{crypto,Event,localStorage:storage,fetch:async()=>({ok:true,json:async()=>[]})}});
 h.render();
 check(h.button('Save EQ to My Collection').props.disabled,'Peak & Dip Finder requires a change before saving');
 h.button('Play sound').props.onClick();h.render();
 const warning=h.find(n=>n.type==='@/components/before-you-listen');
 check(warning.props.earTuning,'The Finder opens its safety warning before audio can start');
 warning.props.onCancel();h.render();
 check(all(h.tree,n=>n.type==='@/components/before-you-listen').length===0 && !h.button('Play sound').props.disabled,'Skipping the warning returns to the stopped player');
 const navigator=()=>h.find(n=>n.type==='frequency-navigator'&&n.props.onSeek);
 check(navigator().props.points?.length===2,'The Finder graphs the active saved measurement');
 navigator().props.onSeek(3150);h.render();
 check(navigator().props.frequency===3150 && h.button('Mark peak at 3,150 Hz'),'Seeking changes the frequency used by the mark controls');
 navigator().props.onSeek(2400);h.render();
 h.button('Mark peak at 2,400 Hz').props.onClick();h.render();
 h.button('Save EQ to My Collection').props.onClick();h.render();
 const saved=()=>JSON.parse(captureAccountValues(storage)['target-lab-library-eqs-v1']);
 check(saved()[0].filters.length===1 && saved()[0].filters[0].hz===2400 && saved()[0].filters[0].gain===-3,'A marked peak saves a cut as an Account Sync eligible EQ');
 h.button('Mark dip at 2,400 Hz').props.onClick();h.render();
 h.button('Save EQ to My Collection').props.onClick();h.render();
 check(saved()[0].filters.length===2 && saved()[0].filters[1].gain===2,'A marked dip saves a modest positive adjustment');
 h.find(n=>n.type==='label'&&text(n).trim()==='Fit a target, then add my changes').props.children[0].props.onChange();h.render();
 check(h.button('Save EQ to My Collection').props.disabled,'Target mode gates saving until its current fit is ready');
 h.button('Prepare reference EQ').props.onClick();await flush();h.render();
 h.button('Save EQ to My Collection').props.onClick();h.render();
 const combined=saved()[0];
 check(requests.length===1 && requests[0].raw.length===2 && combined.target.id==='flat' && combined.measurementId===measurement.id,'Target mode fits the selected measurement and retains its provenance');
 check(combined.filters.length===3 && combined.filters[1].gain===-3 && combined.filters[2].gain===2 && combined.preamp<=-2,'Target EQ and manual cut save together with headroom');
 check(navigator().props.referenceFilters===fit.filters,'The Finder plots the target fit with the measurement');
 h.find(n=>n.type==='label'&&text(n).trim()==='Use a saved EQ').props.children[0].props.onChange();h.render();
 check(h.button('Play sound').props.disabled,'Saved mode waits for a preset selection');
 h.find(n=>n.type==='select'&&all(n,m=>m.type==='option'&&m.props.value===preset.id).length).props.onChange({target:{value:preset.id}});h.render();
 check(!h.button('Play sound').props.disabled && navigator().props.referenceFilters[0].q===.8 && navigator().props.points.length===2,'Saved mode pairs the original filter settings with the headphone measurement');
 h.button('Raw headphones').props.onClick();h.render();
 check(h.button('Raw headphones').props['aria-pressed'] && navigator().props.referenceFilters.length===1,'Raw audition switches sound while retaining the EQ overlay');
 h.button('Reference EQ').props.onClick();h.render();
 check(h.button('Reference EQ').props['aria-pressed'],'Reference audition bypasses the ear adjustments');
 h.find(n=>n.type==='input'&&n.props.type==='range'&&n.props.max===12).props.onChange({target:{value:4}});h.render();
 check(h.button('EQ + adjustments').props['aria-pressed'],'Editing a band resumes the adjusted comparison');
 h.button('Save EQ to My Collection').props.onClick();h.render();
 const adjusted=saved()[0];
 check(requests.length===1 && adjusted.id!==preset.id && adjusted.preamp===preset.preamp &&
   adjusted.filters[0].type==='HSC' && adjusted.filters[1].gain===-4 && adjusted.filters[2].gain===2 &&
   saved().find(row=>row.id===preset.id).filters.length===1,'Saved preset audio and export use its original bands and preamp plus the adjustments without a target fit');
 h.find(n=>n.type==='select'&&all(n,m=>m.type==='option'&&text(m)==='EQ response only').length).props.onChange({target:{value:''}});h.render();
 check(!h.button('Play sound').props.disabled && navigator().props.points===undefined,'A saved EQ can also be auditioned without a measurement');
 h.unmount();
}
{
 const band={id:'peak',kind:'peak',hz:1000,type:'PK',gain:-3,q:4};
 const h=mount('site/app/ear-tuning/frequency-navigator.tsx',{props:{
  frequency:1000,points:[[100,10],[1000,10],[10000,10]],range:{from:100,to:10000},
  referenceFilters:[{type:'PK',hz:1000,gain:6,q:2}],
  editor:{bands:[band],selectedId:band.id,onSelect(){},onChange(){}},
 }});
 const paths=all(h.tree,n=>n.type==='path'&&n.props.className.startsWith('ear-frequency-curve'));
 const atCenter=path=>Number(/[ML]500\.00 ([\d.]+)/.exec(path.props.d)[1]);
 check(paths.length===3,'The Finder plots the measurement, reference and adjusted response');
 const [raw,reference,after]=paths.map(atCenter);
 check(reference < after && after < raw && Math.abs((raw+reference)/2-after)<.02,'A 6 dB reference boost offsets the raw curve and one 3 dB cut halves that offset');
 h.unmount();
}
{
 const param=()=>({value:1,cancelScheduledValues(){},setValueAtTime(value){this.value=value;},setTargetAtTime(value){this.value=value;},linearRampToValueAtTime(value){this.value=value;}});
 const node=()=>({connect(){return this;},disconnect(){},gain:param(),frequency:param(),Q:param()});
 class AudioContext extends EventTarget {
  sampleRate=48000; currentTime=0; state='running'; destination={}; gains=[]; filters=[];
  createGain(){const gain=node();this.gains.push(gain);return gain;}
  createBiquadFilter(){const filter=node();this.filters.push(filter);return filter;}
  createMediaElementSource(){return node();}
  createAnalyser(){return node();}
  close(){this.state='closed';}
 }
 const h=mount('site/app/ear-tuning/frequency-navigator.tsx',{props:{frequency:8000},globals:{AudioContext}});
 const {EarTuningAudio}=h.load('site/lib/ear-tuning-audio.ts');
 const media=Object.assign(new EventTarget(),{pause(){}});
 const setup={base:[],preamp:-4,focus:false,bypass:false,adjustments:[{hz:8000,gain:6,q:4}]};
 const finder=new EarTuningAudio(media,()=>{},{useListeningHeadroom:true});
 const [gate,,headroom]=finder.context.gains;
 const [band]=finder.context.filters.slice(1);
 finder.volume(.1);
 const startingGain=gate.gain.value;
 finder.configure(setup);
 check(gate.gain.value===startingGain && headroom.gain.value===10**(-4/20) && band.gain.value===6,'Finder boosts remain audible at the starting listening level and preserve the reference preamp');
 finder.volume(1);
 const capped=gate.gain.value;
 check(capped*10**(6/20)<=.65+1e-12,'The maximum Finder listening level reserves enough room for the whole boost');
 finder.configure({...setup,bypass:true});
 check(gate.gain.value===capped && band.gain.value===0,'Finder A/B uses the same headroom in both positions');
 finder.stop();
 finder.configure({...setup,adjustments:[]});
 check(gate.gain.value===0,'An edit after stopping cannot reopen the listening gate');
 finder.close();
 const heard=new EarTuningAudio(Object.assign(new EventTarget(),{pause(){},play:async()=>{}}),()=>{},{useListeningHeadroom:true});
 heard.context.resume=async()=>{};heard.configure({...setup,adjustments:[]});
 const [listening,music,reference]=heard.context.gains,quiet={peak:.25,below:Array(9).fill(.25),range:Array(10).fill(.25)};
 heard.setSong(quiet);check(music.gain.value===0,'A measured song changes nothing while test tones play');
 check(await heard.play('music',()=>1),'The Finder plays a song');
 const songLevel=()=>20*Math.log10(.25*listening.gain.value*music.gain.value*reference.gain.value);
 check(Math.abs(songLevel()+1.5)<.1,'At the full listening level a song plays as loud as it can');
 heard.setSong(undefined);check(Math.abs(music.gain.value-1)<1e-12,'A song that is not measured keeps the earlier level');
 heard.close();
 const practice=new EarTuningAudio(media,()=>{});
 practice.volume(.1);
 practice.configure(setup);
 check(practice.context.gains[0].gain.value===startingGain && practice.context.gains[2].gain.value===10**(-10/20),'Practice retains the previous gain staging');
 practice.close();
 h.unmount();
}
{
 const measurement={id:'same-id',name:'Synthetic',points:[[20,0],[20000,0]]},store=new Map([['target-lab-measurements',JSON.stringify([measurement])]]),job=deferred(),saved=[];let signal;
 const h=mount('site/components/library-eq-panel.tsx',{props:{onChange(){}},imports:{'@/lib/autoeq-client':{fitAutoEqAsync(_request,currentSignal){signal=currentSignal;return job.promise;}},'@/lib/music-library-eq':{loadLibraryEqs:cb=>cb([]),readLibraryEqs:()=>[],saveLibraryEq:eq=>saved.push(eq)}},globals:{crypto,localStorage:{getItem:k=>store.get(k)??null},fetch:async()=>({ok:true,json:async()=>[]})}});
 await flush();h.render();h.find(n=>n.type==='@/components/headphone-picker').props.onSelect(measurement.id);h.render();h.find(n=>n.props?.id==='library-target').props.onChange({target:{value:'flat'}});h.render();h.button('Create EQ').props.onClick();
 store.set('target-lab-measurements',JSON.stringify([{...measurement,points:[[20,5],[20000,-3]]}]));h.events.get('storage').forEach(fn=>fn());h.render();
 check(signal.aborted,'Storage refresh with same-ID measurement edits cancels library generation');
 job.resolve([{engine:'peqdb',filters:[],preamp:-1,rms:0}]);await flush();h.render();
 check(saved.length===0,'Late library generation cannot save the stale measurement fit');check(!h.button('Create EQ').props.disabled,'Cancelled library generation releases the busy state');h.unmount();
}
{
 const h=tuning();await flush();h.render();h.choose('old.wav');h.choose('new.wav');h.jobs[1].resolve({id:'new'});await flush();h.render();h.jobs[0].resolve({id:'old'});await flush();h.render();check(h.wave().analysis.id==='new','Late waveform cannot replace the current local track');
 h.find(n=>n.type==='audio').props.onLoadedMetadata();h.render();check(h.wave().duration===45,'Metadata supplies duration');h.choose('third.wav');check(h.wave().duration===0,'Selecting another file clears the previous duration');
 h.jobs[2].reject(Error('bad format'));await flush();h.render();check(h.wave().placeholder.startsWith('No waveform for this track'),'A song whose waveform cannot be read says so where the waveform would be');
 h.choose('fourth.wav');h.find(n=>typeof n.props?.onLibrary==='function').props.onLibrary(0);h.render();h.jobs[3].reject(Error('stale'));await flush();h.render();check(!h.wave().placeholder.startsWith('No waveform'),'Old local failure cannot replace a curated-track status');
 check(!h.requests.length && h.jobs.length===4 && h.wave().analysis.id==='/synthetic.wav' && h.wave().sourceUrl==='/synthetic.wav','Curated waveform uses the catalog without a duplicate song download or decode');
 h.choose('fifth.wav');await flush();h.render();check(h.jobs.length===5,'Local waveform decoding resumes after a curated song');
 h.jobs[4].resolve({id:'latest'});await flush();h.render();h.find(n=>['Play music','Pause music'].includes(n.props?.['aria-label'])).props.onClick();await flush();h.render();h.find(n=>['Play music','Pause music'].includes(n.props?.['aria-label'])).props.onClick();h.render();h.play.resolve();await flush();h.render();check(h.find(n=>['Play music','Pause music'].includes(n.props?.['aria-label'])).props['aria-label']==='Play music','Pending Play completion cannot undo Pause');h.unmount();
}
{
 const h=tuning({blocked:true});await flush();h.render();check(text(h.tree).includes('Tuning still works in this tab'),'Blocked storage does not crash Tuning and discloses unsaved changes');h.choose('fixture.wav');h.unmount();const before=h.late;h.jobs[0].resolve({id:'late'});await flush();check(h.late===before,'Retired decoder cannot update an unmounted page');
}
{
 let blocked=true,hash='#key=synthetic',replaced=0;
 const store=new Map();const localStorage={getItem:k=>store.get(k)??null,setItem(k,v){if(blocked)throw Error('quota');store.set(k,v);}};
 const h=mount('site/components/embed-results.tsx',{props:{id:'synthetic'},globals:{localStorage,location:{get hash(){return hash;},pathname:'/s/synthetic/results',search:'',origin:'https://fixture.invalid'},history:{replaceState(){replaced++;hash='';}},fetch:async()=>({ok:true,json:async()=>({id:'synthetic',title:'Fixture',createdAt:1,targets:[],runs:[],summary:{sideBias:{decided:0},targets:[],pairs:[],byKind:{},bySignal:{},timeline:[]},ownerShare:{}})})}});
 await flush();h.render();check(replaced===0&&hash,'Unsaved private results key stays in the address bar');check(text(h.tree).includes('Browser storage could not save'),'Storage failure is disclosed before leaving');
 const common=h.load('site/components/embed-common.ts');check(common.saveShootout({id:'other',key:'key'})===false,'Persistence reports failure');blocked=false;check(common.saveShootout({id:'other',key:'key'})===true,'Persistence confirms saved keys');check(common.readSaved()[0].key==='key','Successful save preserves key');h.unmount();
}
{
 const reads=[],deletion=deferred();let clearFails=false;const h=mount('site/app/my-data/page.tsx',{imports:{'@/lib/account-sync-cache.mjs':{clearSyncBase:async()=>{}},'@/lib/browser-data':{clearSiteBrowserData(){if(clearFails)throw Error('blocked');},notifySharingChoicesChanged(){},comparisonLookup(){},deleteBrowserTrial(){}}},globals:{fetch(url,options){if(options?.method==='DELETE')return deletion.promise;const job=deferred();reads.push(job);return job.promise;}}});
 const data={records:[],activityLogs:[],activityLogLimit:0,submissionsEnabled:true};
 h.events.get('focus').forEach(fn=>fn());reads[1].resolve({ok:true,json:async()=>({...data,nickname:'Newest'})});await flush();h.render();reads[0].resolve({ok:true,json:async()=>({...data,nickname:'Stale'})});await flush();h.render();check(h.find(n=>n.type==='@/components/listener-nickname-panel').props.initialNickname==='Newest','Latest data refresh wins over out-of-order older responses');
 h.events.get('focus').forEach(fn=>fn());h.button('Delete linked data and sign out…').props.onClick({ currentTarget: { focus() {} } });h.render();h.find(n=>n.type==='input'&&n.props.autoFocus).props.onChange({target:{value:'DELETE ALL MY DATA'}});h.render();h.button('Permanently delete').props.onClick();h.render();const count=reads.length;h.events.get('focus').forEach(fn=>fn());check(reads.length===count,'Focus refresh cannot race an in-flight deletion');clearFails=true;deletion.resolve({ok:true,json:async()=>({})});await flush();h.render();reads[2].resolve({ok:true,json:async()=>({...data,nickname:'Deleted'})});await flush();h.render();check(!text(h.tree).includes('Delete linked data and sign out…'),'A pre-deletion response cannot restore erased records');check(text(h.tree).includes('Browser storage still needs manual clearing'),'Successful server erasure never falsely claims browser clearing');h.unmount();
}
{
 let calls=0;
 const mine={};
 const snapshot=()=>({signedIn:true,mine:{...mine},totals:{keep:Object.keys(mine).length,pass:0},byTrack:{}});
 const h=mount('site/app/music-library/page.tsx',{imports:{'next/navigation':{useSearchParams:()=>new URLSearchParams()},'@/lib/music-catalog':{musicCandidates:[{url:'synthetic',title:'Synthetic',artist:'Fixture',genre:'Test',focus:'Test',fileUrl:'/synthetic.wav',duration:10,license:'https://creativecommons.org/licenses/by/4.0/'}]}},globals:{localStorage:{getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}},fetch:async(url,options)=>{if(options?.method==='POST'){calls++;mine.synthetic=JSON.parse(options.body).choice;}return{ok:true,json:async()=>snapshot()};}}});
 await flush();h.render();check(!text(h.tree).includes('blocked'),'Account votes load even when the optional browser cache cannot be read');check(!text(h.tree).includes('Listening pool')&&!all(h.tree,n=>n.type==='audio').length,'The library uses one Jukebox without the duplicate pool players');
 const jukebox=h.find(n=>typeof n.props?.recordingDetails==='function');
 await jukebox.props.songVotes.rate('synthetic','keep');await flush();h.render();check(calls===1&&mine.synthetic==='keep','Vote reaches the synthetic server once');check(!text(h.tree).includes('blocked')&&!text(h.tree).includes('Could not save'),'Cache denial cannot report a successful server vote as failed');h.unmount();
}
{
 const reads=[];
 const h=mount('site/app/my-profile/page.tsx',{globals:{fetch(url){const job=deferred();reads.push({url,...job});return job.promise;}}});
 reads[0].resolve({ok:true,json:async()=>({entries:[],hasMore:true})});await flush();h.render();
 const sharing=h.find(n=>n.type==='@/components/profile-category-sharing');sharing.props.onChanged();sharing.props.onChanged();h.render();check(h.button('Next').props.disabled,'Profile paging waits for the current refresh');
 reads[2].resolve({ok:true,json:async()=>({entries:[],hasMore:true})});await flush();h.render();h.button('Next').props.onClick();h.render();h.render();check(reads[3].url.endsWith('page=2'),'Next requests the next page');check(h.button('Previous').props.disabled,'Profile paging cannot skip ahead during a pending request');
 reads[3].resolve({ok:true,json:async()=>({entries:[],hasMore:false})});await flush();h.render();reads[1].resolve({ok:true,json:async()=>({entries:[],hasMore:true})});await flush();h.render();check(all(h.tree,n=>n.type==='button'&&text(n)==='Next').length===0,'An older page response cannot restore stale pagination');
 sharing.props.onChanged();h.unmount();const before=h.late;reads[4].resolve({ok:true,json:async()=>({entries:[],hasMore:true})});await flush();check(h.late===before,'Unmount invalidates pending profile reads');
}
{
 const h=mount('site/components/embed-create.tsx',{globals:{location:{origin:'https://fixture.invalid'},localStorage:{getItem(){return null;},setItem(){throw Error('quota');}},fetch:async(url,options)=>({ok:true,json:async()=>options?.method==='POST'?{id:'synthetic',manageKey:'synthetic-key'}:{targets:[{id:'a',name:'A'},{id:'b',name:'B'}]}})}});
 await flush();h.render();for(const input of all(h.tree,n=>n.type==='input'&&n.props.type==='checkbox'))input.props.onChange();h.render();h.button('Create shootout').props.onClick();await flush();h.render();check(text(h.tree).includes('Copy or bookmark the private results link before leaving'),'Creation warns when its private key is not saved');check(h.find(n=>n.type==='input'&&n.props['aria-label']==='Private results link').props.value.endsWith('#key=synthetic-key'),'Creation still exposes a recoverable private link when storage fails');h.unmount();
}
{
 const h=tuning({queueFunctional:true});await flush();h.render();h.find(n=>n.props?.['data-tab']==='sliders').props.onClick();h.render();const bass=()=>h.find(n=>n.type==='input'&&n.props['aria-label']==='Bass gain');bass().props.onChange({target:{value:'1'}});bass().props.onChange({target:{value:'5'}});h.render();h.button('Undo').props.onClick();h.render();check(bass().props.value===1,'Batched tuning edits capture each previous value before queued history updates');h.button('Undo').props.onClick();h.render();check(bass().props.value===0,'Undo restores the original value after batched edits');h.button('Redo').props.onClick();h.render();check(bass().props.value===1,'Redo keeps the correct next edit after batched changes');h.unmount();
}
{
 let now=100000;class ClockDate extends Date{static now(){return now;}}
 const h=mount('site/components/activity-monitoring-panel.tsx',{globals:{Date:ClockDate,fetch:async()=>({ok:true,json:async()=>({events:[{id:'fixture',subject_id:'synthetic',session_id:'fixture',test_active:1,created_at:100000,route:'/synthetic',event_type:'heartbeat',listener_label:'Fixture'}],next:null,hasMore:false,retentionDays:30,activeWindowSeconds:90,active:{latestAt:[100000],limited:false,asOf:100000}})})}});await flush();h.render();check(text(h.tree).includes('1 session currently reporting'),'Fresh activity is initially marked active');now=191000;h.timers.filter(t=>t.delay===1000).forEach(t=>t.fn());h.render();check(text(h.tree).includes('0 sessions currently reporting'),'Activity ages out on a clock tick without a fetch or another user action');h.unmount();
}
{
 let now=100000;class ClockDate extends Date{static now(){return now;}}
 const h=mount('site/components/yinyangeq-account-panel.tsx',{globals:{Date:ClockDate,fetch:async()=>({ok:true,json:async()=>({created:true,devices:[],snapshots:[],captures:[],grants:[{id:'fixture',label:'Synthetic expiry grant',expires_at:101000}]})})}});await flush();h.render();check(text(h.tree).includes('Synthetic expiry grant'),'A current sign-in grant is displayed');now=102000;h.timers.filter(t=>t.delay===1000).forEach(t=>t.fn());h.render();check(!text(h.tree).includes('Synthetic expiry grant'),'Expired sign-in grant disappears without interaction');h.unmount();
}
console.log(`PASS ${checks} main workflow regressions: actual Tuning, music votes, private links, profile pagination and data erasure handlers; synthetic fixtures only.`);

{
 let picked='',edited='',cleared=false;
 const rows=[{id:'own',name:'Sennheiser HD 600',device:'HD 600',source:'Synthetic',rig:'Fixture',type:'oe',origin:'upload'}];
 const h=mount('site/components/headphone-picker.tsx',{props:{rows,selectedId:'own',headphoneType:'oe',onType(){},onSelect:id=>{picked=id},onClear(){cleared=true;},onImport:async()=>{},onUpload(){},onEdit:id=>{edited=id;},onDelete(){}},globals:{fetch:async()=>({ok:true,json:async()=>({entries:[]})})}});
 const input=()=>h.find(n=>n.type==='input'&&n.props.type==='search');
 input().props.onFocus({currentTarget:{select(){}}});await flush();h.render();input().props.onChange({target:{value:'hd600'}});h.render();
 const result=h.find(n=>n.type==='button'&&n.props['data-measurement-option']!==undefined);result.props.onClick();h.render();check(picked==='own','Actual picker matches compact model text and selects the original measurement identity');
 input().props.onFocus({currentTarget:{select(){}}});h.render();
 h.find(n=>n.type==='button'&&n.props['aria-label']==='Edit Sennheiser HD 600').props.onClick();h.render();check(edited==='own'&&!all(h.tree,n=>n.props?.className==='headphone-search-results').length,'Saved-row Edit retains the original action and closes search results');
 h.find(n=>n.type==='button'&&n.props['aria-label']==='Clear selected headphones').props.onClick();h.render();check(cleared&&!all(h.tree,n=>n.props?.className==='headphone-search-results').length,'The integrated clear-selection control keeps its action and closes search results');
 // Owner, 2026-12-12: every headphone search lists the listener's own headphones first, with Edit and Remove,
 // and Remove asks first in a dialog that says it is permanent.
 for(const tuningSearch of [false,true]){
  const removed=[];
  const mine=[{id:'own',name:'Sennheiser HD 600',device:'HD 600',source:'Synthetic',rig:'Fixture',type:'oe',origin:'upload'},{id:'kept',name:'Session only',device:'Session',source:'Synthetic',rig:'Fixture',type:'ie',origin:'upload',researchContributionId:'r1'}];
  const p=mount('site/components/headphone-picker.tsx',{props:{tuningSearch,rows:mine,selectedId:'',headphoneType:'oe',onType(){},onSelect(){},onClear(){},onImport:async()=>{},onUpload(){},onEdit(){},canEdit:row=>row.id==='own',onDelete:id=>removed.push(id)},globals:{requestAnimationFrame(){},fetch:async()=>({ok:true,json:async()=>({entries:[{name:'Index model',path:'index.txt',type:'oe',source:'Synthetic source'}]})})}});
  const search=()=>p.find(n=>n.type==='input'&&n.props.type==='search');
  search().props.onFocus({currentTarget:{select(){}}});await flush();p.render();
  const region=p.find(n=>n.props?.className==='headphone-search-results');
  const options=all(region,n=>n.type==='button'&&n.props['data-measurement-option']!==undefined).map(text);
  check(text(all(region,n=>n.type==='strong')[0])==='Your headphones'&&options[0].startsWith('Sennheiser HD 600')&&options[1].startsWith('Session only')&&options[2].startsWith('Index model'),`Your headphones come before the index in ${tuningSearch?'tuning':'listening'} search, whatever the type filter`);
  check(all(region,n=>n.props?.['aria-label']==='Edit Sennheiser HD 600').length===1&&all(region,n=>n.props?.['aria-label']==='Edit Session only').length===0,'Edit appears only on rows the page can open in an editor');
  check(!all(p.tree,n=>n.type==='dialog').length,'No removal dialog before Remove is pressed');
  p.find(n=>n.type==='button'&&n.props['aria-label']==='Remove Session only').props.onClick();p.render();
  const dialog=()=>all(p.tree,n=>n.type==='dialog')[0];
  check(!removed.length&&/^Remove Session only\?/.test(text(dialog()))&&/This is permanent\./.test(text(dialog()))&&/cannot be restored/.test(text(dialog()))&&/contributed to research is not affected/.test(text(dialog())),'Remove asks first and says the removal is permanent');
  dialog().props.onClose();p.render();
  check(!removed.length&&!dialog(),'Cancelling keeps the headphone');
  p.find(n=>n.type==='button'&&n.props['aria-label']==='Remove Sennheiser HD 600').props.onClick();p.render();
  check(!/contributed to research/.test(text(dialog())),'The research note appears only for a contributed measurement');
  all(dialog(),n=>n.type==='button'&&text(n)==='Remove permanently')[0].props.onClick();p.render();
  check(removed.join()==='own'&&!dialog(),'Remove permanently removes that one headphone');
  p.unmount();
 }
 check(!/window\.confirm/.test(fs.readFileSync('site/components/headphone-picker.tsx','utf8')),'The headphone search no longer uses the browser confirm box');
 const comparePicker=fs.readFileSync('site/app/eq-compare/picker.tsx','utf8');
 check(/row\.device\?\.saved \?/.test(comparePicker)&&comparePicker.includes('aria-label={`Edit ${row.title}`}')&&comparePicker.includes('onClick={() => setRemoving(row.device!)}')&&comparePicker.includes('This is permanent.')&&/if \(!removeSavedMeasurement\(device\.id\)\)/.test(comparePicker),'Compare EQs lists saved headphones with Edit and a confirmed Remove');
 check(fs.readFileSync('site/app/preference-tuning/tuning-baseline-picker.tsx','utf8').includes('onDelete={removeMeasurement}'),'Guided tuning can remove a headphone from its search');
 // The Headphones page list and the tuning page's measurement editor use the same dialog.
 for(const embedded of [true,false]){
  const removed=[];
  const saved=[{id:'m1',name:'Fixture one',device:'One',type:'oe',rig:'Fixture',fit:'',notes:'',source:'one.txt',origin:'upload',points:[[20,70],[20000,70]]},{id:'m2',name:'Fixture two',device:'Two',type:'ie',rig:'Fixture',fit:'',notes:'',source:'two.txt',origin:'upload',points:[[20,70],[20000,70]],researchContributionId:'r2'}];
  const m=mount('site/components/measurement-manager.tsx',{props:{embedded,rows:saved,selectedId:'',onAdd(){},onUpdate(){},onDelete:id=>removed.push(id),onSelect(){}}});
  const dialog=()=>all(m.tree,n=>n.type==='dialog')[0];
  check(!dialog(),'The measurement list shows no removal dialog until Remove is pressed');
  m.find(n=>n.type==='button'&&n.props['aria-label']==='Remove Fixture two').props.onClick();m.render();
  check(!removed.length&&/^Remove Fixture two\?/.test(text(dialog()))&&/This is permanent\./.test(text(dialog()))&&/cannot be restored/.test(text(dialog()))&&/contributed to research is not affected/.test(text(dialog())),`The ${embedded?'Headphones page':'measurement editor'} list asks before removing and says it is permanent`);
  dialog().props.onClose();m.render();
  check(!removed.length&&!dialog(),'Cancelling keeps the measurement');
  m.find(n=>n.type==='button'&&n.props['aria-label']==='Remove Fixture one').props.onClick();m.render();
  all(dialog(),n=>n.type==='button'&&text(n)==='Remove permanently')[0].props.onClick();m.render();
  check(removed.join()==='m1'&&!dialog(),'Remove permanently removes that one measurement');
  m.unmount();
 }
 check(!/window\.confirm/.test(fs.readFileSync('site/components/measurement-manager.tsx','utf8')),'The measurement list no longer uses the browser confirm box');
 check(!all(h.tree,n=>n.props?.role==='combobox'||n.props?.role==='listbox').length,'Mixed-action measurement search uses honest native search and labelled results semantics');h.unmount();
}
console.log('PASS actual measurement picker compact search, saved-row actions and clear selection and honest native semantics.');

{
 const h=tuning();await flush();h.render();h.choose('scope.wav');h.jobs[0].resolve({id:'scope'});await flush();h.render();
 let handled=0;const inside=new PlaybackTarget(".pt-transport");
 const press=()=>{const event={code:'Space',key:' ',target:inside,repeat:false,isComposing:false,altKey:false,ctrlKey:false,metaKey:false,shiftKey:false,preventDefault(){handled++;},stopPropagation(){}};for(const fn of [...h.events.get('keydown')])fn(event);};
 h.storage.set('yinyang-display-preferences',JSON.stringify({shortcutScope:'off'}));press();await flush();h.render();check(handled===0&&h.audio.paused,'Tuning Off disables playback keys in the actual page handler');
 h.storage.set('yinyang-display-preferences',JSON.stringify({shortcutScope:'player'}));press();await flush();check(handled===0,'Tuning player scope waits until the playback region is used');
 for(const fn of h.events.get('pointerdown'))fn({target:inside});press();await flush();h.render();check(handled===1&&!h.audio.paused,'Tuning player scope works after pointer interaction in its player');h.unmount();
}
console.log('PASS Tuning Off and player-region scope through actual keyboard handlers.');

for (const viewerHasAccess of [true, false]) {
 let reloads=0;
 const h=mount('site/components/service-warning.tsx',{globals:{onReload:()=>reloads++,AbortSignal,fetch:async()=>({ok:true,json:async()=>({id:'synthetic-owner-closure',active:true,ownerOnly:true,viewerHasAccess,message:'Synthetic closure'})})}});
 await flush();h.render();
 if(viewerHasAccess)check(reloads===0&&h.tree?.props?.warning?.title==='Closed for private testing','An admitted viewer sees owner-only closure without a reload loop');
 else check(reloads===1,'A visitor denied by owner-only maintenance still reloads into the gate');
 h.unmount();
}

console.log("PASS owner-closure admission and visitor reload regression checks.");
