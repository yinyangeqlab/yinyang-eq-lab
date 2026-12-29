// Actual response math and playback/editor handlers; synthetic curves and audio only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { mount } from './workflow-harness.mjs';
const cache = new Map();
let checks = 0;
const check = (condition, message) => { assert.ok(condition, message); checks++; };
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const mod = {exports:{}}; cache.set(file,mod.exports);
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{module:mod,exports:mod.exports,Float32Array,Float64Array,AbortController,TextEncoder,require(id){const path=id.startsWith('@/')?'site/'+id.slice(2):file.slice(0,file.lastIndexOf('/')+1)+id.replace(/^\.\//,'');return load(path+'.ts');}});
  return mod.exports;
}
const {eqResponse,tuningResponsePlot} = load('site/lib/eq-response.ts');
const raw=[[20,8],[1000,0],[20000,-4]], target=[[20,4],[1000,0],[20000,1]], base=[{hz:1000,gain:6,q:1,type:'PK'}], added=[{hz:200,gain:3,q:1,type:'LSC'}];
const before=eqResponse(raw,target,base,[],48000), after=eqResponse(raw,target,base,added,48000), off=eqResponse(raw,target,base,added,48000,'shootout',false);
check(after.length>=2049 && after[0].hz===20 && after.at(-1).hz===20000,'Response retains detailed samples across 20 Hz–20 kHz');
const interpolate=load('site/lib/channel-balance.ts').at;
check(after.every(row=>Math.abs(row.target-interpolate(before.map(item=>[item.hz,item.target]),row.hz))<1e-9),'Tuning changes the predicted result while the reference target stays fixed');
check(off.every(row=>Math.abs(row.after-row.raw)<1e-12),'Full EQ bypass returns exactly the raw response');
check(after[0].after>before[0].after+2.9,'Added shelf is included in the plotted EQ change');
const near1k=before.reduce((a,b)=>Math.abs(a.hz-1000)<Math.abs(b.hz-1000)?a:b);
check(Math.abs(near1k.after-near1k.raw-6)<.01,'Predicted response adds the real filter magnitude to the raw measurement');
check(eqResponse([],target,base,[])===null,'No fabricated response is shown without a measurement');
check(eqResponse(raw,undefined,base,[]).every(row=>row.target===undefined),'Legacy saved EQs do not invent a target');
const {safeLibraryEq}=load('site/lib/music-library-eq.ts'), preset={id:'saved',name:'Stored EQ',source:'Fixture',filters:base,preamp:-8,target:{name:'Reference',points:target}};
const stored=safeLibraryEq(preset);target[0][1]=99;
check(stored.target.points[0][1]===4,'Saved target is an immutable snapshot');
check(!safeLibraryEq({...preset,target:{name:'Invalid',points:[[20,0],[20,1]]}}).target,'Invalid target metadata is omitted without losing valid EQ filters');
check(safeLibraryEq({...preset,filters:Array.from({length:36},()=>({...base[0],gain:.1}))}).filters.length===36,'A 30-band exported EQ plus all six tuning controls can be saved');
assert.throws(()=>safeLibraryEq({...preset,filters:Array.from({length:41},()=>base[0])}));checks++;
assert.throws(()=>safeLibraryEq({...preset,filters:Array.from({length:25},()=>base[0])}),/headroom/);checks++;
const reference=[[20,4],[1000,0],[20000,1]], plot=tuningResponsePlot(raw,reference,base,added);
check(Math.abs(load('site/lib/channel-balance.ts').at(plot.target,1000)-75)<1e-9,'Comparison overlays use the original graph target reference');
const magnitude=load('site/lib/autoeq.ts').response;
check(plot.after.every((point,i)=>Math.abs((point[1]-plot.raw[i][1])-[...base,...added].reduce((sum,filter)=>sum+magnitude(point[0],filter,48000),0))<1e-9),'Display alignment preserves the exact EQ change at every frequency');
const bypassPlot=tuningResponsePlot(raw,reference,base,added,48000,'shootout',false);
check(bypassPlot.after.every((point,i)=>point[1]===bypassPlot.raw[i][1]),'Bypassed overlays coincide with raw on the original graph');
const absent=tuningResponsePlot(undefined,reference,base,added);
check(!absent.raw && !absent.after && absent.base.length>=2049,'Without a measurement only settings are plotted, not invented headphone responses');
const source=fs.readFileSync('site/app/preference-tuning/editor.tsx','utf8'), ast=ts.createSourceFile('tuning.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let initializer;
const visit=node=>{if(ts.isVariableDeclaration(node)&&node.name.getText(ast)==='preparePreviewFit')initializer=node.initializer.getText(ast);ts.forEachChild(node,visit);};visit(ast);
const exportsWritten = [];
const route = { exports: {} };
const routeCode = ts.transpileModule(fs.readFileSync('site/app/api/preference-exports/route.ts','utf8'), {
  compilerOptions: { target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.CommonJS },
}).outputText;
const routeImports = {
  '@/lib/submission-ownership': { submissionContext:async () => ({ record:id => ({ ownership:id }) }) },
  '@/lib/autoeq-target-sources': { isSourceAutoEqTarget:id => id === 'source-fixture' },
  'cloudflare:workers': { env:{ DB:{ prepare:() => ({ bind:id => ({ first:async () => id === 'fixture' ? { name:'Synthetic target', creator:'Synthetic lab' } : null }) }) } } },
  '@/db': { getDb:() => ({ insert:() => ({ values:row => row }), batch:async rows => exportsWritten.push(rows) }) },
  '@/db/schema': { preferenceExports:{} },
  '@/lib/fitter-settings': load('site/lib/fitter-settings.ts'),
  '@/lib/request-json': { readJsonObject:request => request.json(), requestInputResponse:() => null },
};
vm.runInNewContext(routeCode, { module:route, exports:route.exports, require:id => routeImports[id], Request, Response, crypto });
const postExport = body => route.exports.POST(new Request('https://fixture.test/api/preference-exports', {
  method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
}));
const download = ast.statements.flatMap(node => node.body?.statements ?? [])
  .find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'downloadTargetCurve');
assert.ok(download);
const downloadTarget = { id:'fixture' };
const downloadCurve = vm.runInNewContext(ts.transpileModule(download.getText(ast)+';downloadTargetCurve;', {
  compilerOptions:{target:ts.ScriptTarget.ES2022},
}).outputText, {
  normalized:reference, preferenceCurve:raw, target:downloadTarget,
  downloadText:(filename,contents,mime) => ({ filename,contents,mime }), curveCopy:()=>undefined,
});
const baseExport = { targetId:'fixture', targetName:'Synthetic target', targetCreator:'Synthetic lab', settings:{} };
for (const [exportKind, curve] of [['original-target',reference], ['preference-target',raw]]) {
  for (const format of ['csv','txt']) {
    const { filename, contents, mime } = downloadCurve(exportKind, format);
    const separator = format === 'csv' ? ',' : '\t';
    assert.equal(filename, `${exportKind}.${format}`);
    assert.equal(mime, format === 'csv' ? 'text/csv' : 'text/plain');
    assert.equal(contents.split('\n')[1], curve[0].map((number,index) => number.toFixed(index === 0 ? 2 : 3)).join(separator));
    const response = await postExport({ ...baseExport, exportKind, format, filename, contents, curve });
    check(response.status===201 && exportsWritten.at(-1)[0].contents===contents, `${exportKind} downloads and records the requested ${format} content`);
  }
}
downloadTarget.id = 'flat';
const { parseCurve } = load('site/lib/curves.ts');
check(parseCurve(downloadCurve('original-target','txt').contents).every(([,db]) => db===0), 'Flat reference TXT can be imported as a flat curve');
for (const invalid of [{format:'txt',filename:'fixture.csv'},{format:'equalizerapo',filename:'fixture.txt'},{targetId:'source-fixture'}]) {
  const response = await postExport({ ...baseExport, exportKind:'original-target', format:'txt', filename:'fixture.txt', contents:'test', curve:reference, ...invalid });
  check(response.status===400 && exportsWritten.length===4, 'Invalid and source-only curve exports do not write research records');
}
const jobs=[],stages=[],statuses=[],failures=[],messages=[],fits=[];
const current={context:{sampleRate:48000,currentTime:0},output:{gain:{cancelScheduledValues(){},setValueAtTime(){}}},toneInput:{},toneGain:1};
const state={playbackAllowed:{current:true},playbackIntent:{current:0},stagePreamp:(_filters,preamp)=>preamp,fitter:{method:"standard",bands:10},AbortController,Error,JSON,useCallback:fn=>fn,measurement:{points:raw},normalized:[[20,0],[20000,0]],filters:added,soundMode:'target',savedEq:undefined,eqOn:true,graph:{current},media:{current:{pause(){}}},previewGain:()=>1,applyOutput(){},setOutput:(graph,db)=>graph.output.gain.setValueAtTime(10**(db/20),0),replaceEqStage(_context,_input,_output,filters){stages.push(filters);return{};},safeGain(){},setFit:value=>fits.push(value),setPreparingEq:value=>statuses.push(value),setFitFailed:value=>failures.push(value),setMessage:value=>messages.push(value),fitAutoEqAsync(_request,signal){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});jobs.push({promise,resolve,reject,signal});return promise;}};
const key=ast.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='previewFitKey');
assert.ok(key);
const prepare=vm.runInNewContext(ts.transpileModule(key.getText(ast)+';('+initializer+')',{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,state);
const pending=prepare(current);check(statuses.at(-1) && !current.fitReady,'Pending fit hides stale predictions and is not ready for playback');
state.soundMode='saved';state.savedEq=preset;
check(await prepare(current) && jobs.length===1,'Saved EQ uses stored filters immediately without fitting');
check(jobs[0].signal.aborted && stages.at(-1)===base,'Switching to saved EQ cancels the target fit and applies exact saved coefficients');
jobs[0].resolve([{filters:[{hz:500,gain:10,q:1}],preamp:-12}]);check(await pending===false && stages.at(-1)===base,'Late target result cannot overwrite a saved EQ');
state.eqOn=false;await prepare(current);check(stages.at(-1).length===0,'EQ-off removes the complete base filter stage');
state.savedEq=undefined;check(await prepare(current)===false&&!current.fitReady,'Deleted saved EQ stays muted until a valid baseline is selected');
state.soundMode='target';state.eqOn=true;const failed=prepare(current);jobs.at(-1).reject(Error('Synthetic fit failure'));check(await failed===false && !current.fitReady && !statuses.at(-1) && failures.at(-1),'Failed fit stays muted, ends its loading state and is remembered');
const retry=prepare(current);check(jobs.length===3 && !failures.at(-1),'A failed fit can be retried, and is then no longer a failure');jobs.at(-1).resolve([{filters:base,preamp:-8}]);check(await retry && current.fitReady,'Retried current fit becomes playable');
// Never present the old baseline as the newly selected fit while the worker is running.
let pauses=0,muted=0;state.media.current.pause=()=>pauses++;current.output.gain.setValueAtTime=value=>{if(value===0)muted++;};current.playbackInitialized=true;
state.fitter={method:'precise',bands:20};const replacement=prepare(current);check(pauses===1&&muted===1&&!state.playbackAllowed.current,'Refitting pauses the old baseline and cancels its pending playback');jobs.at(-1).resolve([{filters:base,preamp:-8}]);check(await replacement&&current.fitReady,'The replacement is ready for an explicit Play action');
state.measurement={...state.measurement,type:'ie'};
const differentHeadphoneType=prepare(current);
check(jobs.length===5 && !current.fitReady,'Changing only the headphone type invalidates the previous fit');
jobs.at(-1).resolve([{filters:base,preamp:-8}]);
check(await differentHeadphoneType && current.fitReady,'The fit for the new headphone type becomes playable');
const measurementA={id:'headphone-a',name:'Headphone A',device:'Headphone A',type:'oe',points:[[20,5],[1000,0],[20000,3]]};
const measurementB={id:'headphone-b',name:'Headphone B',device:'Headphone B',type:'ie',points:[[20,-5],[1000,0],[20000,-3]]};
const linkedStored={...stored,measurementId:measurementA.id,headphone:measurementA.name};
const unlinkedStored={...stored,id:'unlinked',name:'Imported without headphones'};
const store=new Map([['target-lab-library-eqs-v1',JSON.stringify([linkedStored,unlinkedStored])],['target-lab-measurements',JSON.stringify([measurementA,measurementB])],['target-lab-active-measurement',measurementB.id]]);
const h=mount('site/app/preference-tuning/editor.tsx',{imports:{'@/lib/music-catalog':{listeningPool:[]}},globals:{crypto,localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},fetch:async()=>({ok:true,json:async()=>[]})}});
// Save & Export has one panel for the current EQ. It is there only when the EQ can be kept as it plays.
const currentEqPanel=(view,type='@/components/eq-export-controls')=>{view.find(n=>n.props?.['data-tab']==='export').props.onClick();view.render();const found=collect(view.tree,n=>n.type===type);assert.ok(found.length<=1,'Save & Export shows one save and download panel');return found[0]?.props;};
const setup=()=>h.find(n=>n.type==='@/components/sound-setup'), bass=()=>h.find(n=>n.props?.['aria-label']==='Bass gain');
const responseCurve=()=>h.find(n=>typeof n.type==='function'&&n.type.name==='CurveChart').props;
const rawOverlay=()=>responseCurve().overlays.find(row=>row.key==='raw').points;
const lowEnd=points=>points[0][1]-interpolate(points,1000);
h.render();h.find(n=>n.props?.['data-tab']==='sliders').props.onClick();h.render();bass().props.onChange({target:{value:'3'}});h.render();setup().props.onMode('saved');h.render();check(bass().props.value===0,'Saved mode starts with neutral additional tuning');
setup().props.onPreset('saved');h.render();check(Math.abs(lowEnd(rawOverlay())-5)<1e-9,'Saved EQ switches the response from the previously chosen headphones to its linked measurement');bass().props.onChange({target:{value:'2'}});h.render();setup().props.onMode('target');h.render();check(bass().props.value===3,'Target tuning draft is preserved across mode switches');
h.find(n=>n.type==='@/components/headphone-picker').props.onSelect(measurementB.id);h.render();
setup().props.onMode('saved');h.render();check(bass().props.value===2,'Saved EQ tuning draft is preserved across mode switches');
check(Math.abs(lowEnd(rawOverlay())-5)<1e-9,'Returning to Saved EQ uses its linked headphones even after a different Target-mode selection');
store.set('target-lab-measurements',JSON.stringify([measurementB]));h.events.get('storage').forEach(fn=>fn());h.render();h.render();
check(!rawOverlay() && setup().props.presetId==='saved','Missing linked measurement hides headphone overlays without discarding the saved EQ');
store.set('target-lab-measurements',JSON.stringify([measurementA,measurementB]));h.events.get('storage').forEach(fn=>fn());h.render();h.render();
check(Math.abs(lowEnd(rawOverlay())-5)<1e-9,'Restoring the linked measurement restores its response without choosing unrelated headphones');
setup().props.onPreset('unlinked');h.render();check(!rawOverlay(),'Imported EQ without a measurement link never borrows the current target headphones');
setup().props.onPreset('saved');h.render();bass().props.onChange({target:{value:'2'}});h.render();
check(h.find(n=>n.type==='audio') && h.find(n=>n.props?.id==='saved-eq-listening'),'Tuning has one audio element and one shared player');
store.set('target-lab-library-eqs-v1','[]');h.events.get('library-eqs-changed').forEach(fn=>fn());h.render();h.render();
check(setup().props.presetId==='saved' && bass().props.value===2 && !currentEqPanel(h),'External deletion preserves the draft but blocks playback and saving against a different baseline');
store.set('target-lab-library-eqs-v1',JSON.stringify([linkedStored]));h.events.get('library-eqs-changed').forEach(fn=>fn());h.render();setup().props.onPreset('saved');h.render();
setup().props.onMode('target');h.render();bass().props.onChange({target:{value:'4'}});h.render();
store.set('target-lab-library-eqs-v1','[]');h.events.get('library-eqs-changed').forEach(fn=>fn());h.render();h.render();
check(setup().props.presetId==='saved' && bass().props.value===4,'Deleting the inactive saved EQ preserves the active Target tuning draft');
setup().props.onMode('saved');h.render();check(bass().props.value===2 && !currentEqPanel(h),'A missing saved baseline leaves its own draft accessible without enabling save');
setup().props.onMode('target');h.render();
const toneControl=(label)=>h.find(n=>n.props?.['aria-label']===label);
function collect(n,predicate){return !n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(item=>collect(item,predicate)):[...(predicate(n)?[n]:[]),...collect(n.props?.children,predicate)];}
h.find(n=>n.props?.['data-tab']==='filters').props.onClick();h.render();
const methodPicker=()=>toneControl('AutoEQ fitter'), limitPicker=()=>toneControl('AutoEQ band limit');
check(collect(methodPicker(),n=>n.type==='option').map(n=>n.props.value).join()==='joint,louder,peqdb-standard,peqdb-precise' && collect(limitPicker(),n=>n.type==='option').length===5,'Target fitting offers All-Band Fit, Louder and PEQdB Studio, separate from their five band limits');
limitPicker().props.onChange({target:{value:'30'}});h.render();
methodPicker().props.onChange({target:{value:'peqdb-standard'}});h.render();
check(limitPicker().props.value===30 && methodPicker().props.value==='peqdb-standard','Changing the fitter preserves the target band limit');
const subGain=()=>h.find(n=>typeof n.type==='function'&&n.type.name==='SignedGainInput'&&n.props.label==='Sub gain');
check(subGain().props.value===0 && toneControl('Bass filter shape').props.value==='LSC','Older tuning drafts restore with neutral Sub and the original Bass shelf');
subGain().props.onCommit(4);h.render();
toneControl('Sub Q').props.onBlur({currentTarget:{valueAsNumber:4,value:'4'}});h.render();
check(responseCurve().settings.sub===4 && responseCurve().settings.subQ===4,'Sub gain and Q reach the actual Tuning graph settings');
toneControl('Sub filter shape').props.onChange({target:{value:'HSC'}});h.render();
check(responseCurve().settings.subType==='HSC' && responseCurve().settings.subQ===Math.SQRT1_2,'Changing to a shelf applies the smooth shelf Q bound');
check(JSON.parse(store.get('personal-tuning-v1')).settings.subType==='HSC','The selected shape persists with the existing tuning draft');
h.unmount();
// Verify the actual shared picker only renders its selected mode's input.
const props={mode:'target',onMode(){},headphones:{type:'fixture-headphone-picker',props:{}},target:{type:'select',props:{id:'target-fixture'}},presets:[linkedStored],presetId:'saved',onPreset(){}};
const targetSetup=mount('site/components/sound-setup.tsx',{props});
check(targetSetup.find(n=>n.type==='select').props.id==='target-fixture','Target mode renders only the target selection');targetSetup.unmount();
const savedSetup=mount('site/components/sound-setup.tsx',{props:{...props,mode:'saved'}});
check(savedSetup.find(n=>n.type==='select').props.value==='saved','Saved mode replaces the target with its saved EQ selection');
check(savedSetup.find(n=>n.props?.className==='sound-linked-headphone').props.children[0].props.children==='Headphone A','Saved mode clearly identifies the saved headphone');
check(savedSetup.find(n=>n.type==='optgroup').props.label==='Headphone A','Saved EQ dropdown groups options by their associated headphones');
// Quick-first navigation must not mount hidden Advanced results, graphs or music controls.
const quickProps={quick:true,visible:true};
const quickFirst=mount('site/app/preference-tuning/editor.tsx',{props:quickProps,imports:{'@/lib/music-catalog':{listeningPool:[]}}});
quickFirst.render();
check(collect(quickFirst.tree,n=>n.type==='audio').length===1,'Quick-first loads the persistent audio element');
check(collect(quickFirst.tree,n=>n.props?.className==='pt-content').length===0,'Quick-first never mounts the hidden Advanced workspace');
quickProps.quick=false; quickFirst.render(); quickFirst.render();
check(collect(quickFirst.tree,n=>n.props?.className==='pt-content').length===1,'Advanced opens on demand');
check(collect(quickFirst.tree,n=>typeof n.type==='function'&&n.type.name==='TuningMusicList').length===0,'The music list waits for the Music panel');
quickProps.quick=true; quickFirst.render();
check(collect(quickFirst.tree,n=>n.type==='audio').length===1,'Changing tuning route retains one audio element');
quickFirst.unmount();
check(collect(savedSetup.tree,n=>n.type==='fixture-headphone-picker').length===0,'Saved mode hides the unrelated editable headphone picker');savedSetup.unmount();
// Render the actual original chart function held by the page, then exercise its controls.
const chartHost=mount('site/app/preference-tuning/editor.tsx',{imports:{'@/lib/music-catalog':{listeningPool:[]}},globals:{ResizeObserver:class{observe(){}disconnect(){}},fetch:async()=>({ok:true,json:async()=>[]})}});
chartHost.render();const chartNode=chartHost.find(n=>typeof n.type==='function'&&n.type.name==='CurveChart');
const drags=[],focusedChanges=[];let starts=0,ends=0;
check(/soundMode === "stock" \? \[\] : \[\{ key: "raw"/.test(source)&&!/Raw measurement|Your curve/.test(source),'From stock headphones the measurement is one line with one name');
const chartProps={...chartNode.props,mode:'filters',overlays:[{key:'raw',label:'Raw headphones',points:plot.raw,color:'#d6e0e7'},{key:'after',label:'Predicted after EQ',points:plot.after,color:'#8ee8ca'},{key:'target',label:'Saved target',points:plot.raw,color:'#ababab'}],onDrag:(...args)=>drags.push(args),onFocusedChange:filter=>focusedChanges.push(filter),onDragStart:()=>starts++,onDragEnd:()=>ends++};

let chart=chartNode.type(chartProps);
check(['#d6e0e7','#8ee8ca','#ababab'].every(color=>collect(chart,n=>n.type==='path'&&n.props.stroke===color).length===1),'Raw, predicted and saved target curves start visible together');
check(collect(chart,n=>n.type==='path'&&n.props.stroke==='#d6e0e7').length===1,'The measured headphones are on the graph from the start, so a fitted sound never looks like a flat line');
collect(chart,n=>n.type==='input'&&n.props.type==='checkbox')[0].props.onChange({target:{checked:false}});
chartHost.render();chart=chartNode.type(chartProps);
check(collect(chart,n=>n.type==='path'&&n.props.stroke==='#d6e0e7').length===0,'Each response overlay can be turned off');
for (const [start,dash] of [[{saved:false,baselineLabel:undefined},'9 8'],[{saved:false,baselineLabel:'Stock headphones'},undefined],[{saved:true,baselineLabel:undefined},undefined]]) {
  chartHost.render();const drawn=chartNode.type({...chartProps,...start,settings:{...chartNode.props.settings,bass:6}}),[line]=collect(drawn,n=>n.type==='path'&&n.props.strokeWidth==='2'&&n.props.strokeLinecap==='round');
  check(line.props.strokeDasharray===dash&&collect(drawn,n=>n.type==='i'&&/^baseline/.test(n.props.className))[0].props.className===(dash?'baseline':'baseline saved'),'The sound you started from is dashed only when it is a target');
}
check(JSON.stringify(collect(chart,n=>n.type==='i'&&n.props['data-curve']).map(n=>n.props.style.borderTop.split(' ')[1]))==='["solid","dashed"]','The samples beside the names match the lines');
check(!/key: "(raw|after)"[^}]*dash:/.test(source)&&/key: "target"[^}]*dash:/.test(source),'Of the overlays, only the saved target is dashed');
chartHost.render();chart=chartNode.type(chartProps);
const primary=collect(chart,n=>n.type==='path'&&n.props.strokeWidth==='3').map(n=>n.props.d);
collect(chart,n=>n.type==='input'&&n.props.type==='checkbox')[0].props.onChange({target:{checked:true}});
chartHost.render();chart=chartNode.type(chartProps);
check(collect(chart,n=>n.type==='path'&&n.props.stroke==='#d6e0e7').length===1,'Raw overlay is added to the existing plot only when requested');
// The bold line is what plays. While that is something else, the listener's own curve is a thin line beside it.
const line=(tree,name)=>collect(tree,n=>n.type==='path'&&n.props.className===name).map(n=>n.props.d), legend=tree=>JSON.stringify(collect(tree,n=>n.props?.className==='pt-legend')[0].props.children);
const tuned={...chartProps,settings:{...chartNode.props.settings,bass:6}}, drawn=props=>{chartHost.render();return chartNode.type(props);};
const [mine,atStart]=[{},{playingLabel:'Original',playingSettings:null}].map(playing=>drawn({...tuned,...playing,baselineLabel:'No EQ · 0 dB Change',overlays:[]}));
check(line(mine,'pt-curve-line').length===1&&!line(mine,'pt-curve-own').length&&legend(mine).includes('Your EQ')&&!legend(mine).includes('Not Playing'),'Without a measurement the listener’s EQ is one bold line');
check(line(atStart,'pt-curve-own')[0]===line(mine,'pt-curve-line')[0]&&line(atStart,'pt-curve-line')[0]!==line(mine,'pt-curve-line')[0],'Hearing the starting sound draws that sound in bold and keeps the listener’s EQ as the thin line');
check(legend(atStart).includes('Original')&&legend(atStart).includes('Not Playing'),'The legend names what plays');
// With a measurement the colors belong to the prediction, which follows what plays. The target is dashed and never colored.
const [measuredMine,measuredStart]=[{},{playingLabel:'Original',playingSettings:null}].map(playing=>drawn({...tuned,...playing,baselineLabel:undefined,measured:true})), aim=collect(measuredMine,n=>n.props?.className==='pt-curve-target')[0];
check(aim.props.strokeDasharray==='9 8'&&!/curve-colors/.test(aim.props.stroke)&&!line(measuredMine,'pt-curve-line').length&&line(measuredStart,'pt-curve-target')[0]===aim.props.d,'Your Target is a dashed line that stays while another sound plays');
check(legend(measuredMine).includes('Your Target')&&legend(measuredStart).includes('Predicted EQ')&&legend(measuredStart).includes('Original')&&collect(measuredMine,n=>n.type==='input'&&n.props.type==='checkbox').length===2,'The prediction is always shown, and its name says what plays');
const [stock,stockStart]=[{},{playingLabel:'Original',playingSettings:null}].map(playing=>drawn({...tuned,...playing,baselineLabel:'Your Headphones',measured:true}));
check(![stock,stockStart].some(tree=>line(tree,'pt-curve-target').length||legend(tree).includes('Your Target'))&&!line(stock,'pt-curve-own').length&&line(stockStart,'pt-curve-own').length===1&&legend(stockStart).includes('Your EQ (Not Playing)'),'From stock headphones there is no target, only the headphones and the prediction');
const fresh=drawn({...chartProps,baselineLabel:undefined,measured:true}), moved=drawn({...tuned,baselineLabel:undefined,measured:true}), starting=tree=>collect(tree,n=>n.type==='path'&&n.props.strokeWidth==='2'&&n.props.strokeLinecap==='round')[0].props.d;
check(starting(fresh)===''&&starting(moved).startsWith('M')&&!legend(fresh).includes('Starting Target')&&legend(moved).includes('Starting Target'),'The starting target shows only where the listener’s own target has left it');

const rawPath=collect(chart,n=>n.type==='path'&&n.props.stroke==='#d6e0e7')[0].props.d;
check((rawPath.match(/[ML]/g)||[]).length===plot.raw.length,'Every detailed raw response vertex reaches the rendered overlay without sparse resampling');
check(['Bass','Ear gain','Treble'].every(label=>collect(chart,n=>n.type==='text'&&n.props.children===label&&!n.props.className).length===1),'Frequency markers are named in full');
assert.deepEqual(collect(chart,n=>n.type==='path'&&n.props.strokeWidth==='3').map(n=>n.props.d),primary);checks++;
const marker=collect(chart,n=>n.props?.['aria-label']==='Ear gain center')[0];marker.props.onKeyDown({key:'ArrowRight',preventDefault(){},stopPropagation(){}});marker.props.onKeyUp();
check(drags.at(-1)[0]==='earHz' && drags.at(-1)[1]===2850,'Original frequency markers retain keyboard editing');
const drag=collect(chart,n=>n.props?.className==='pt-curve-drag')[0],rect={width:800,height:230,left:0};
const event={clientX:300,clientY:100,pointerId:1,shiftKey:true,currentTarget:{ownerSVGElement:{getBoundingClientRect:()=>rect},setPointerCapture(){},releasePointerCapture(){}}};
drag.props.onPointerDown(event);drag.props.onPointerMove({...event,clientY:85});drag.props.onPointerUp(event);
check(drags.length===2 && ['bass','body','ear','air','treble'].includes(drags.at(-1)[0]) && starts===2 && ends===2,'Original graph drag editing and gesture history remain active');
for (const [hz, expectedBand] of [[25,'sub'],[59,'sub'],[61,'bass'],[320,'body'],[2800,'ear'],[6500,'air'],[12000,'treble']]) {
  const clientX=48+(800-17-48)*Math.log(hz/20)/Math.log(20000/20);
  drag.props.onPointerDown({...event,clientX});
  drag.props.onPointerMove({...event,clientX,clientY:97});
  drag.props.onPointerUp({...event,clientX});
  check(drags.at(-1)[0]===expectedBand && drags.at(-1)[1]>0,`Drag at ${hz} Hz adjusts the labeled ${expectedBand} band even when another filter overlaps it`);
}
const focusEvent={...event,clientX:48+(800-17-48)*Math.log(1500/20)/Math.log(20000/20),shiftKey:false};
const broadChanges=drags.length;
drag.props.onPointerDown(focusEvent);drag.props.onPointerMove({...focusEvent,clientY:90});drag.props.onPointerUp(focusEvent);
check(focusedChanges.length===1 && focusedChanges[0].hz===1500 && focusedChanges[0].gain>0 && focusedChanges[0].q===4 && drags.length===broadChanges,'A plain drag creates a focused peak at the pointer while keeping whole-region gains separate');
// Wheel and Sliders both start at the grabbed frequency. A diagonal pull follows a sloping base.
chartHost.render();
const freeChart=chartNode.type({...chartProps,mode:'tone',overlays:[],curveBase:[[20,70],[20000,80]],
  axis:{...chartProps.axis,autoDb:false,dbMin:55,dbMax:90}});
const free=collect(freeChart,n=>n.props?.className==='pt-curve-drag')[0].props;
const slideX=48+(800-17-48)*Math.log(3000/20)/Math.log(20000/20);
free.onPointerDown(focusEvent);
free.onPointerMove({...focusEvent,clientY:90,clientX:slideX});
free.onPointerUp(focusEvent);
const point=focusedChanges.at(-1);
check(point.hz===3000 && point.q===1.4 && drags.length===broadChanges,'A tone drag follows the pointer frequency and leaves the six faders alone');
check(Math.abs(point.gain+10*Math.log(2)/Math.log(1000)-10*35/(230-38-25))<.002,'Point gain follows the pointer across a sloping curve');
const focusMath=load('site/lib/peq-preset.ts');
for (const rate of [44100,48000,96000]) {
  const filter={type:'PK',hz:1500,gain:-6,q:4};
  for (const hz of focusMath.peakingHalfGainEdges(filter.hz,filter.q,rate)) {
    check(Math.abs(focusMath.presetFilterResponse(hz,filter,rate)+3)<1e-7,'Focused range edges match the actual digital filter half-gain response');
  }
}
const subCut={type:'PK',hz:40,gain:-1.93,q:1.5};
const subEffect=focusMath.tuningFilterEffectRange(subCut,20,20000,.1,48000);
check(subEffect?.[0]===20 && focusMath.presetFilterResponse(20,subCut,48000)<-.1,'The Sub cut includes its real change at the 20 Hz graph edge');
check(Math.abs(Math.abs(focusMath.presetFilterResponse(subEffect[1],subCut,48000))-.1)<1e-5,'The displayed peak range ends at the actual 0.1 dB threshold');
for (const [type,hz,edge] of [['LSC',105,0],['HSC',6500,1]]) {
  const shelf={type,hz,gain:3,q:Math.SQRT1_2};
  const range=focusMath.tuningFilterEffectRange(shelf,20,20000,.1,48000);
  check(range[edge]===[20,20000][edge] && Math.abs(focusMath.presetFilterResponse(range[1-edge],shelf,48000)-.1)<1e-5,'Shelf range reaches the graph edge and includes its audible tail');
}
check(!focusMath.tuningFilterEffectRange({...subCut,gain:-.05},20,20000,.1,48000),'A smaller change is reported as below the displayed threshold');
const rateSettings={...chartProps.settings,treble:6};
const renderRate=sampleRate=>{chartHost.render();return chartNode.type({...chartProps,settings:rateSettings,curveBase:[[20,75],[10000,75],[22000,75]],overlays:[],sampleRate,axis:{...chartProps.axis,autoDb:false,dbMin:55,dbMax:90}});};
const rateChart=renderRate(44100),ratePath=collect(rateChart,n=>n.type==='path'&&n.props.strokeWidth==='3')[0].props.d;
const vertices=[...ratePath.matchAll(/[ML]([-\d.]+) ([-\d.]+)/g)].map(match=>[Number(match[1]),Number(match[2])]);
const expectedX=48+(800-17-48)*Math.log(10000/20)/Math.log(20000/20);
const plotted=vertices.find(([x])=>Math.abs(x-expectedX)<.006);
const actualGain=load('site/lib/peq-preset.ts').presetFilterResponse(10000,{type:'HSC',hz:rateSettings.trebleHz,gain:6,q:Math.SQRT1_2},44100);
const expectedY=25+(90-(75+actualGain))*(230-38-25)/35;
check(plotted && Math.abs(plotted[1]-expectedY)<.006,'Saved-curve editor renders the actual 44.1 kHz digital response');
check(collect(renderRate(48000),n=>n.type==='path'&&n.props.strokeWidth==='3')[0].props.d!==ratePath,'Changing playback sample rate updates the displayed filter response');chartHost.unmount();
const measurement={id:'in-ear',name:'Synthetic in-ear',type:'ie',points:raw};
const library=mount('site/components/library-eq-panel.tsx',{props:{onChange(){}},globals:{localStorage:{getItem:k=>k==='target-lab-measurements'?JSON.stringify([measurement]):'[]'},fetch:async()=>({ok:true,json:async()=>[]})}});
library.render();library.find(n=>n.type==='@/components/headphone-picker').props.onSelect('in-ear');library.render();
check(library.find(n=>n.type==='@/components/headphone-picker').props.headphoneType==='ie','Library headphone selection keeps the headphone-family control consistent');library.unmount();
const libraryChanges=[],libraryStore=new Map([['target-lab-measurements',JSON.stringify([measurementA,measurementB])],['target-lab-library-eqs-v1',JSON.stringify([linkedStored])]]);
const linkedLibrary=mount('site/components/library-eq-panel.tsx',{props:{onChange:eq=>libraryChanges.push(eq)},globals:{localStorage:{getItem:key=>libraryStore.get(key)??null,setItem:(key,value)=>libraryStore.set(key,value)},fetch:async()=>({ok:true,json:async()=>[]})}});
const librarySetup=()=>linkedLibrary.find(n=>n.type==='@/components/sound-setup');
linkedLibrary.render();linkedLibrary.find(n=>n.type==='@/components/headphone-picker').props.onSelect(measurementB.id);linkedLibrary.render();librarySetup().props.onMode('saved');linkedLibrary.render();librarySetup().props.onPreset('saved');linkedLibrary.render();linkedLibrary.find(n=>n.props?.['aria-label']==='Enable EQ').props.onChange({target:{checked:true}});linkedLibrary.render();
check(libraryChanges.at(-1).measurementId===measurementA.id && JSON.stringify(libraryChanges.at(-1).filters)===JSON.stringify(linkedStored.filters),'Music Library uses the selected EQ’s saved headphone and exact stored filters');
libraryStore.set('target-lab-measurements',JSON.stringify([measurementB]));linkedLibrary.events.get('storage').forEach(fn=>fn());linkedLibrary.render();linkedLibrary.render();
check(libraryChanges.at(-1).measurementId===measurementA.id && JSON.stringify(libraryChanges.at(-1).filters)===JSON.stringify(linkedStored.filters),'Missing linked headphone does not replace or refit Library playback');linkedLibrary.unmount();

// Exercise the actual unified gain/frequency editor rather than a copied state reducer.
let editTime=1000;
const tones=mount('site/app/preference-tuning/editor.tsx',{imports:{'@/lib/music-catalog':{listeningPool:[]}},globals:{performance:{now:()=>editTime},getComputedStyle:()=>({direction:'ltr',getPropertyValue:()=> '16px'}),fetch:async()=>({ok:true,json:async()=>[]})}});
const toneCurve=()=>tones.find(n=>typeof n.type==='function'&&n.type.name==='CurveChart').props;
const toneGain=name=>tones.find(n=>n.type==='input'&&n.props.type==='range'&&n.props['aria-label']===name+' gain');
const filterField=label=>tones.find(n=>n.type==='input'&&n.props['aria-label']===label);
const toneSetup=()=>tones.find(n=>n.type==='@/components/sound-setup');
const setEditorView=tab=>{
  tones.find(n=>n.props?.['data-tab']===tab).props.onClick();tones.render();
  const controls = tones.find(n=>n.props?.['data-tab']===tab).props['aria-controls'];
  check(!!controls && collect(tones.tree,n=>n.props?.id===controls && !n.props.hidden).length===1, tab+' references one visible editing panel');
};
const sliderHistory=()=>tones.find(n=>n.props?.['aria-label']==='Tuning history');
const clickHistory=index=>{collect(sliderHistory(),n=>n.type==='button')[index].props.onClick();tones.render();};
const commitFrequency=(label,value)=>{filterField(label).props.onBlur({currentTarget:{valueAsNumber:value,value:String(value)}});tones.render();};
const toneRanges=()=>collect(tones.tree,n=>n.type==='input'&&n.props.className==='pt-tone-slider');
tones.render();
check(toneCurve().mode==='tone' && toneRanges().length===0 && tones.find(n=>n.props?.name==='The sound wheel'&&n.props.load),'The right side opens on the wheel');
check(tones.find(n=>n.props?.className==='pt-strip-seek').props.hidden,'The idle player leaves out the unavailable seek row');
check(!collect(tones.tree,n=>n.props?.['data-tab']==='save').length,'Save has no duplicate tab');
setEditorView('export');
check(collect(tones.find(n=>n.props?.id==='tuning-export'),n=>n.props?.id==='tuning-saved').length===1,'Stock mode keeps exact saves in Save & Export');
tones.find(n=>n.props?.['data-tab']==='graph').props.onClick();tones.render();
setEditorView('wheel');
setEditorView('sliders');
check(toneRanges().length===6,'Sliders shows all six bands at once');
toneGain('Sub').props.onFocus?.();
toneGain('Sub').props.onChange({target:{value:'2'}});tones.render();
check(toneCurve().settings.sub===2 && toneCurve().selectedGraphBand==='sub','Changing a slider updates the curve and selects its region');
for (const tab of ['music','sound','graph']) {
  tones.find(n=>n.props?.['data-tab']===tab).props.onClick();tones.render();
  check(tones.find(n=>n.props?.className==='pt-workspace').props['data-stage']===tab && toneGain('Sub').props.value===2,`Opening ${tab} on the left keeps the controls and their values on the right`);
}
check(toneGain('Bass').props['aria-valuetext'].includes('below 105 hertz') && toneGain('Treble').props['aria-valuetext'].includes('above 6500 hertz'),'Tone controls describe the actual shelf transitions');
const bassSlider = () => toneGain('Bass').props;
let capturedPointer;
const dragInput = {
  min: '-12', max: '12', valueAsNumber: 0, focus() {},
  getBoundingClientRect: () => ({ top: 40, bottom: 256, height: 216 }),
  setPointerCapture(id) { capturedPointer = id; },
};
const mouse = { pointerId: 7, isPrimary: true, pointerType: 'mouse', button: 0, currentTarget: dragInput, preventDefault() {} };
bassSlider().onPointerDown({ ...mouse, clientY: 148 });
check(capturedPointer === 7, 'A Tone drag captures its mouse pointer');
for (const [clientY, gain] of [[0, 12], [98, 6], [300, -12], [198, -6]]) {
  bassSlider().onPointerMove({ ...mouse, clientY });
  tones.render();
  check(bassSlider().value === gain, `A held Tone drag clamps and reverses through both limits (${gain} dB)`);
}
bassSlider().onPointerUp(mouse);
bassSlider().onLostPointerCapture(mouse);
bassSlider().onPointerMove({ ...mouse, clientY: 148 });
tones.render();
check(bassSlider().value === -6, 'Tone stops changing after mouse release');
clickHistory(0);
check(bassSlider().value === 0, 'One Undo restores the gain from before the entire drag');

toneGain('Bass').props.onKeyDown({key:'ArrowUp'});toneGain('Bass').props.onChange({target:{value:'3'}});toneGain('Bass').props.onKeyUp({key:'ArrowUp'});tones.render();
check(toneCurve().settings.bass===3 && toneGain('Bass').props.value===3,'Gain changes update the same settings used by the curve');
setEditorView('filters');
const bassFrequency='Bass transition frequency';
const earFrequency='Ear gain center frequency';
const bassField=filterField(bassFrequency).props;
check(toneCurve().mode==='filters'&&bassField.defaultValue===105 && bassField.min===20 && bassField.max===20000 && bassField.step==='any','Filters shows the current shelf position and established input bounds');
check(collect(tones.tree,n=>n.props?.['data-hz']==='').length===6,'Every starting frequency is editable');
commitFrequency(bassFrequency,150);
check(toneCurve().settings.bassHz===150 && toneCurve().settings.bass===3,'Committing an inline frequency changes placement without changing gain');
clickHistory(0);
check(toneCurve().settings.bassHz===105 && toneCurve().settings.bass===3,'Undo reverts frequency placement independently from its gain');
clickHistory(1);
check(toneCurve().settings.bassHz===150,'Redo reapplies the committed frequency placement');
commitFrequency(bassFrequency,NaN);commitFrequency(bassFrequency,20001);
check(toneCurve().settings.bassHz===150,'Blank and out-of-range frequency edits keep the current placement');
let stopped=0;
const canceledField={value:'3400',defaultValue:'2800',blur(){commitFrequency(earFrequency,Number(this.value));}};
filterField(earFrequency).props.onKeyDown({key:'Escape',preventDefault(){stopped++;},stopPropagation(){stopped++;},currentTarget:canceledField});
check(toneCurve().settings.earHz===2800 && stopped===2,'Escape discards the frequency draft without triggering other shortcuts');
toneCurve().onDragStart();toneCurve().onDrag('earHz',3150);toneCurve().onDragEnd();tones.render();
check(filterField(earFrequency).props.defaultValue===3150,'Graph placement updates the inline frequency');
setEditorView('sliders');
check(toneGain('Mids & ear gain').props['aria-valuetext'].includes('3150 hertz'),'The Tone view describes the same placement');
setEditorView('filters');
toneSetup().props.onMode('saved');tones.render();
check(tones.find(n=>n.type==='fieldset'&&n.props.id==='pt-edit-controls').props.disabled===true,'Without a selected saved EQ, the Filters fields are disabled');
toneSetup().props.onMode('stock');tones.render();
check(toneCurve().settings.earHz===3150,'Returning to Stock preserves its committed frequency');
const initialQ=toneCurve().settings.earQ;
toneCurve().onWheelQ('ear',-120);editTime+=80;tones.render();
toneCurve().onWheelQ('ear',-120);tones.render();
const adjustedQ=toneCurve().settings.earQ;
check(adjustedQ>initialQ && toneCurve().settings.ear===0,'Wheel edits narrow the selected peak without changing gain');
clickHistory(0);
check(toneCurve().settings.earQ===initialQ,'Undo next to the sliders reverses a burst of wheel edits in one step');
clickHistory(1);
check(toneCurve().settings.earQ===adjustedQ,'Redo next to the sliders restores the wheel edit');
toneCurve().onWheelQ('bass',-120);tones.render();
check(toneCurve().settings.bassQ===Math.SQRT1_2,'Wheel edits respect the shelf Q limit');
const originalGains=['sub','bass','body','ear','air','treble'].map(key=>toneCurve().settings[key]);
toneCurve().onFocusedChange({hz:1500,gain:-3,q:4});tones.render();
check(toneCurve().settings.focused.length===1 && toneCurve().settings.focused[0].gain===-3,'Focused correction reaches the Tuning settings');
assert.deepEqual(['sub','bass','body','ear','air','treble'].map(key=>toneCurve().settings[key]),originalGains);checks++;
clickHistory(0);check(toneCurve().settings.focused.length===0,'Undo removes a focused correction independently of whole-region gains');
clickHistory(1);check(toneCurve().settings.focused[0].hz===1500,'Redo restores the focused correction');
toneCurve().onDragStart();
toneCurve().onFocusedChange({hz:1620,gain:1,q:4},1500);tones.render();
toneCurve().onFocusedChange({hz:1780,gain:2,q:4},1620);tones.render();
toneCurve().onDragEnd();tones.render();
check(toneCurve().settings.focused.length===1 && toneCurve().settings.focused[0].hz===1780,'Moving a point updates one filter throughout a drag');
clickHistory(0);
check(toneCurve().settings.focused[0].hz===1500 && toneCurve().settings.focused[0].gain===-3,'Undo restores both frequency and gain in a single step');
for(const hz of [...Array.from({length:23},(_,i)=>700+i*10),19000]){toneCurve().onFocusedChange({hz,gain:2,q:4});tones.render();}
check(toneCurve().settings.focused.length===24 && !toneCurve().settings.focused.some(filter=>filter.hz===19000),'Focused corrections stay within the 30-band limit');
toneCurve().onFocusedChange({hz:1500,gain:0,q:4});tones.render();
check(toneCurve().settings.focused.length===23,'Removing a focused correction releases its slot');
tones.unmount();


// Source selection and dynamics controls keep one playback state and real handlers.
const audioMessages=[];
const audioParam=()=>({value:0,cancelScheduledValues(){},setValueAtTime(){},linearRampToValueAtTime(){},setTargetAtTime(){}});
const audioNode=()=>({connect(to){return to;},disconnect(){},frequency:audioParam(),gain:audioParam(),Q:audioParam()});
class ControlsAudioContext extends EventTarget {
  state='running';sampleRate=48000;currentTime=0;destination={};audioWorklet={addModule:async()=>{}};
  createDynamicsCompressor=()=>({...audioNode(),threshold:{},knee:{},ratio:{},attack:{},release:{}});
  createGain=audioNode;createBiquadFilter=audioNode;createMediaElementSource=audioNode;createAnalyser=audioNode;
  resume(){return Promise.resolve();}close(){this.state='closed';return Promise.resolve();}
}
class ControlsWorklet {port={postMessage:value=>audioMessages.push(value)};connect(){}disconnect(){}}
const controlsAudio={src:'',currentSrc:'',paused:true,duration:45,currentTime:0,load(){},pause(){this.paused=true;},async play(){
  this.paused=false;
  await Promise.resolve();
  player.find(node=>node.type==='audio').props.onPlay();
  if(this.paused) throw new DOMException('Playback was interrupted','AbortError');
}};
const controlsTracks=[{url:'first',fileUrl:'/first-fixture.wav',title:'First fixture',artist:'Synthetic artist'},{url:'second',fileUrl:'/second-fixture.wav',title:'Second fixture',artist:'Synthetic artist'}];
const player=mount('site/app/preference-tuning/editor.tsx',{audio:controlsAudio,imports:{'@/lib/music-catalog':{listeningPool:controlsTracks},'@/lib/loudness':{analyzeTrack:async()=>({})},'@/components/playback-transport':{default:'fixture-transport',NowPlaying:'fixture-now-playing',PlaybackTime:'fixture-playback-time',playbackClock:String}},globals:{AudioContext:ControlsAudioContext,AudioWorkletNode:ControlsWorklet,fetch:async()=>({ok:true,json:async()=>[],blob:async()=>new Blob()})}});
const flushPlayer=async()=>{for(let i=0;i<30;i++)await Promise.resolve();player.render();};
const playControl=()=>player.find(n=>['Play music','Pause music'].includes(n.props?.['aria-label']));
const trackLabel=()=>player.find(n=>n.props?.className==='pt-full-track').props.children.map(node=>node.props.children).join(' · ');
const playerWave=()=>player.find(n=>n.type==='@/components/track-waveform').props;
const curatedPickers=()=>collect(player.tree,n=>typeof n.props?.onLibrary==='function');
const pickerSelects=index=>curatedPickers().length===1 && curatedPickers().every(picker=>picker.props.libraryIndex===index);
const dynamicsButtons=()=>collect(player.tree,n=>n.type==='button'&&/dynamics|dynamic range/i.test(n.props?.['aria-label']||''));
const resetDynamics=()=>dynamicsButtons().find(n=>n.props['aria-label']==='Reset track dynamics');
player.render();player.find(n=>n.props?.['data-tab']==='music').props.onClick();player.render();player.render();curatedPickers()[0].props.onLibrary(0);await flushPlayer();
check(trackLabel().startsWith('First fixture · Synthetic artist · Music Library') && controlsAudio.src==='/first-fixture.wav' && pickerSelects(0),'Selecting a recording updates the current-song display, the Jukebox and single audio source together');
player.find(n=>n.type==='audio').props.onLoadedMetadata();player.render();playControl().props.onClick();await flushPlayer();
check(!controlsAudio.paused && playControl().props['aria-label']==='Pause music','The media play event accepts the prepared Tuning audio and keeps playing');
check(!playerWave().dynamicRangeDisabled && !resetDynamics(),'Ready playback has no dynamics reset when the original dynamics are unchanged');
dynamicsButtons().find(n=>n.props['aria-label']==='Dynamics: show or hide the adjustment slider').props.onClick();player.render();
check(playerWave().dynamicSliderEnabled,'The labeled Dynamics control reveals the existing waveform adjustment');
playerWave().onDynamicRangeChange(.4);player.render();
check(playerWave().dynamicRange===.4 && resetDynamics() && !resetDynamics().props.disabled && audioMessages.at(-1).amount===.4,'Changing dynamics updates the actual worklet amount and enables its reset action');
resetDynamics().props.onClick();player.render();
check(playerWave().dynamicRange===0 && audioMessages.at(-1).amount===0 && !resetDynamics(),'Reset returns the worklet to original dynamics and removes the now-unneeded reset action');
player.find(n=>n.props?.['data-tab']==='graph').props.onClick();player.render();
check(collect(player.tree,n=>n.type==='@/components/track-waveform').length===1,'The graph-stage player uses one waveform rather than the seek slider');
check(collect(player.tree,n=>n.props?.className==='pt-scrub').length===0,'The circular playback scrubber is gone');
playerWave().onSeek(12);player.render();
check(controlsAudio.currentTime===12,'Waveform seeking controls the existing audio element');
player.find(n=>n.props?.['data-tab']==='music').props.onClick();player.render();
check(collect(player.tree,n=>n.type==='@/components/track-waveform').length===1,'The full Music waveform replaces the compact waveform without duplication');
const another=player.button('Random song');
check(collect(player.tree,n=>n.type==='button'&&n.props.onClick===another.props.onClick).length===1,'There is exactly one random library-song action');
another.props.onClick();await flushPlayer();
check(controlsAudio.src==='/second-fixture.wav' && trackLabel().startsWith('Second fixture · Synthetic artist · Music Library') && playControl().props['aria-label']==='Pause music' && pickerSelects(1),'Random song updates the player, current-song display and the Jukebox without repeating the selected track');
const songSteps=()=>player.find(n=>n.props?.className==='pt-steps').props;
check(player.find(n=>n.props?.url==='second'&&n.props.children===undefined&&typeof n.type!=='string'||String(n.type).includes('SongVote')).props.url==='second','The player offers the vote for the song that is on');
songSteps().onStep(-1);await flushPlayer();
check(controlsAudio.src==='/first-fixture.wav' && !controlsAudio.paused && playControl().props['aria-label']==='Pause music','Back returns to the song heard before and the music goes on');
playControl().props.onClick();await flushPlayer();songSteps().onStep(1);await flushPlayer();
check(controlsAudio.src==='/second-fixture.wav' && controlsAudio.paused,'Next goes forward again, and paused music stays paused');
check(collect(player.tree,n=>n.type==='input'&&n.props['aria-label']==='Volume').length===1,'The Music view has one volume control');
player.find(n=>n.props?.['data-tab']==='graph').props.onClick();player.render();
check(collect(player.tree,n=>n.type==='input'&&n.props['aria-label']==='Volume').length===1,'The volume is in the player beside the graph too');
player.find(n=>n.props?.['data-tab']==='music').props.onClick();player.render();
const localFixture=Object.assign(new Blob(['synthetic audio'],{type:'audio/wav'}),{name:'local-fixture.wav'});
player.find(n=>n.type==='input'&&n.props.type==='file'&&!n.props.multiple&&n.props.accept.startsWith('audio/')).props.onChange({target:{files:[localFixture]}});await flushPlayer();
check(pickerSelects(-1) && controlsAudio.src.startsWith('blob:') && trackLabel().startsWith('local-fixture.wav · File on your device'),'Loading a local file clears the library selection and identifies the local audio source');
player.unmount();


// The Jukebox is every page's song list: accent-insensitive search, numeric title order, letter jumps and the picked row itself.
const sharedPicked=[],ownRow=(title,artist)=>({title,artist,file:{name:`${title}.wav`,size:1,lastModified:1}});
const jukebox=mount('site/components/jukebox.tsx',{props:{filesOnly:true,compact:true,files:[ownRow('Song 10','Björk'),ownRow('Song 2','Björk'),ownRow('Other','Fixture'),ownRow('7 Days','Fixture')],onPick:row=>sharedPicked.push(row.title)},imports:{'@/lib/music-catalog':{listeningPool:[]}},globals:{CSS:{escape:value=>value},fetch:async()=>({ok:false}),localStorage:{getItem:()=>null,setItem(){}}}});
jukebox.render();
const jukeboxRows=()=>collect(jukebox.tree,n=>n.props?.['data-jb-song']!==undefined);
const letterButton=name=>jukebox.find(n=>n.props?.['data-jump']===name);
const jukeboxStage=()=>jukebox.find(n=>n.props?.className==='jb-stage');
// A 200 px list of 100 px rows. The harness refills refs on every render, so this one keeps the stage below.
const stage={dataset:{view:'Flow'},scrollTop:0,getBoundingClientRect:()=>({top:100,bottom:300}),
  querySelectorAll:()=>jukeboxRows().map((n,index)=>({dataset:{jbSong:n.props['data-jb-song']},getBoundingClientRect:()=>({top:100+index*100-stage.scrollTop,bottom:200+index*100-stage.scrollTop})})),
  querySelector:query=>stage.querySelectorAll().find(row=>query===`[data-jb-song="${row.dataset.jbSong}"]`)??null};
Object.defineProperty(jukeboxStage().props.ref,'current',{get:()=>stage,set(){}});
// Each view draws a fresh list, which starts at the top.
const showAs=view=>{jukebox.find(n=>n.props?.['aria-label']===view).props.onClick();stage.dataset.view=view;stage.scrollTop=0;jukebox.render();};
const scrollJukebox=top=>{stage.scrollTop=top;jukeboxStage().props.onScroll({target:stage,currentTarget:stage});jukebox.render();};
const markedLetter=()=>collect(jukebox.tree,n=>n.props?.['data-jump']!==undefined&&n.props['aria-current']).map(n=>n.props['data-jump']).join('');
showAs('Text only');
check(jukeboxRows().map(n=>n.props['data-letter']).join('')==='OSS#','Jukebox files songs by letter, with numbers last');
check(!letterButton('S').props.disabled&&letterButton('B').props.disabled&&!!letterButton('#'),'The letter strip offers only the letters in the list');
letterButton('S').props.onClick();jukebox.render();
check(markedLetter()==='S'&&stage.scrollTop===94,'A letter press scrolls the list to its first song and marks the letter');
jukeboxStage().props.onScroll({target:stage,currentTarget:stage});jukebox.render();
check(markedLetter()==='S','The scroll a letter press makes leaves its letter marked');
scrollJukebox(0);
check(markedLetter()==='O','Scrolling the list by hand moves the marked letter');
scrollJukebox(194);
check(markedLetter()==='S','The marked letter follows the first song in sight');
showAs('Large covers');
check(markedLetter()==='S'&&stage.scrollTop===194,'Another view opens at the song the listener was on');
showAs('Text only');letterButton('S').props.onClick();jukebox.render();
jukebox.find(n=>n.props?.['aria-label']==='Search Jukebox').props.onChange({target:{value:'bjork'}});jukebox.render();
check(jukeboxRows().length===2,'Jukebox search keeps accented artist matches');
jukeboxRows()[0].props.onClick();jukebox.render();
jukebox.find(n=>n.props?.className==='jb-use').props.onClick();
check(sharedPicked.at(-1)==='Song 2','Numeric title ordering hands back the chosen song');
jukebox.unmount();
// Random is part of the Jukebox itself, so every page that loads a song offers it. A playlist and a files-only picker do not.
const poolSong=(title,index)=>({title,artist:'Synthetic',url:'song-'+index,fileUrl:'/'+index+'.wav',filename:index+'.wav',genre:'Rock',focus:'',duration:60});
const pickerWith=props=>mount('site/components/jukebox.tsx',{props:{compact:true,...props},imports:{'@/lib/music-catalog':{listeningPool:[poolSong('One',0),poolSong('Two',1)]}},globals:{CSS:{escape:value=>value},fetch:async()=>({ok:false}),localStorage:{getItem:key=>key==='yy-jukebox-view'?'Large covers':null,setItem(){}}}});
const randomButtons=h=>collect(h.tree,n=>typeof n.props?.onClick==='function'&&(n.type?.name==='RandomSongButton'||n.props.className==='jb-word'&&n.props['aria-label']==='Random song'||String(n.type).endsWith('RandomSongButton')));
const randomPicked=[];
const randomPicker=pickerWith({selectedUrl:'song-0',onPick:row=>randomPicked.push(row.id)});await new Promise(resolve=>setTimeout(resolve));randomPicker.render();
check(randomButtons(randomPicker).length===1,'The Jukebox has its own Random button');
randomButtons(randomPicker)[0].props.onClick();
check(randomPicked.join()==='song-1','Random loads a library song other than the current one');
check(['Small','Medium','Large'].every(size=>collect(randomPicker.tree,n=>n.type==='button'&&n.props['aria-label']===size).length===1),'Large covers offers three labelled cover sizes');
randomPicker.unmount();
for(const [name,props] of [['A playlist',{picks:[]}],['A files-only picker',{filesOnly:true}]]){const h=pickerWith({...props,onPick(){}});h.render();check(randomButtons(h).length===0,name+' has no Random button');h.unmount();}

// A browser can tune stock headphones from a clean start and carry the exact chain through save/download.
const personalStore = new Map(), downloads = [];
let approvedCatalog = [], catalogOk = true;
const personalFetch = async url => { const list = url.split('?')[0] === '/api/targets'; return {ok: !list || catalogOk, json: async () => list ? approvedCatalog : []}; };
const storage = {getItem:key=>personalStore.get(key)??null,setItem:(key,value)=>personalStore.set(key,value),removeItem:key=>personalStore.delete(key)};
const researchCopies = [];
const personal = () => mount('site/app/preference-tuning/editor.tsx',{
  globals:{crypto,localStorage:storage,fetch:personalFetch},
  imports:{'./saved-eq-sharing':{useSavedEqSharing:()=>({share:record=>researchCopies.push(record),dialog:null})},'@/lib/music-catalog':{listeningPool:[]},'@/components/eq-export-controls':{default:'export-controls',channelMatchSource:()=> 'Synthetic matching'},'@/lib/channel-match-export':{...load('site/lib/channel-match-export.ts'),downloadLocalFile:(...parts)=>downloads.push(parts)}},
});
const panel=()=>currentEqPanel(draft,'export-controls');
const settle=async view=>{for(let i=0;i<20;i++)await Promise.resolve();view.render();view.render();};
let draft=personal();await settle(draft);
const mode=()=>draft.find(n=>n.type==='@/components/sound-setup').props;
const circle=()=>draft.find(n=>n.props?.name==='The sound wheel'&&n.props.load).props.props;
const selection=()=>draft.find(n=>typeof n.type==='function'&&n.type.name==='TuningTargetPicker').props.selected;
check(mode().mode==='stock','Fresh headphone-only tuning starts from stock');
circle().onBegin();circle().onChange({bass:3,ear:0,treble:-2});circle().onEnd();draft.render();
panel().save.onSave();draft.render();
const savedKey='target-lab-library-eqs-v1';
const exact=JSON.parse(personalStore.get(savedKey))[0];
const downloadedPreamp=()=>Number(/^Preamp: ([-.\d]+) dB$/m.exec(downloads.at(-1)[1])[1]);
check(researchCopies.length===1&&researchCopies[0].start.mode==='stock'&&researchCopies[0].filters.length===2&&researchCopies[0].headphone===null&&!('name' in researchCopies[0]),'A stock save offers one research copy without a target, headphone or EQ name');
check(exact.filters.length===2&&exact.filters[0].gain===3&&exact.filters[1].gain===-2&&!exact.target,'Stock save carries the two active filters and no target or measurement');
panel().exact.onDownload();
check(downloads.at(-1)[1].includes('LSC Fc 105 Hz Gain 3 dB')&&downloads.at(-1)[1].includes('HSC Fc 6500 Hz Gain -2 dB'),'The exact TXT contains the same active shelf settings');
check(Math.abs(downloadedPreamp()-exact.preamp)<1e-6,'Stock TXT and collection carry the same base-plus-tone headroom');
circle().onChange({bass:0,ear:0,treble:0});draft.render();panel().save.onSave();panel().exact.onDownload();
check(downloadedPreamp()===-1.5 && JSON.parse(personalStore.get(savedKey))[0].preamp===downloadedPreamp(),'Unchanged stock preserves the same 1.5 dB headroom in both formats');
circle().onChange({bass:3,ear:0,treble:-2});draft.render();
draft.button('Original').props.onClick();draft.render();check(!panel(),'Listening without the adjustments prevents saving an unheard live draft');
draft.button('Your adjustments').props.onClick();draft.render();
const full=Array.from({length:30},(_,i)=>({...exact,id:'full-'+i}));personalStore.set(savedKey,JSON.stringify(full));
panel().save.onSave();check(JSON.parse(personalStore.get(savedKey)).at(-1).id==='full-29','An exact save never evicts an older preset at capacity');
mode().onMode('target');await settle(draft);
const sample=Array.from({length:20},(_,i)=>[20*1000**(i/19),6-i/3].join(',')).join('\n');
draft.find(n=>n.props?.['aria-label']==='Import a target CSV or TXT').props.onChange({currentTarget:{files:[new File([sample],'fixture-tilt.csv')]}});
await settle(draft);const imported=selection().id;
check(imported.startsWith('imported:'),'An imported curve gets a content identity');
circle().onChange({bass:-2,ear:0,treble:1});draft.render();draft.unmount();draft=personal();await settle(draft);
check(mode().mode==='target'&&selection().id===imported&&circle().bass===-2,'Reload restores the imported baseline and its edits together');
mode().onMode('stock');draft.render();check(circle().bass===3&&circle().treble===-2,'Stock and target drafts are independent across reloads');
mode().onMode('target');draft.render();draft.unmount();personalStore.delete('yinyang-personal-imported-targets-v1');
draft=personal();await settle(draft);
check(selection().id===imported&&selection().name==='Unavailable target'&&circle().disabled,'An unavailable restored target is explicit and cannot silently become Flat reference');
draft.unmount();
const pinnedId='catalog-fixture', originalCatalog={id:pinnedId,name:'Catalog fixture',points:[[20,1],[1000,0],[20000,-2]],creator:'Test'};
personalStore.clear(); approvedCatalog=[originalCatalog];
personalStore.set('target-lab-measurements',JSON.stringify([measurementA,measurementB]));
personalStore.set('target-lab-active-measurement',measurementA.id);
draft=personal();await settle(draft);
const picker=()=>draft.find(n=>typeof n.type==='function'&&n.type.name==='TuningTargetPicker').props;
const headphones=()=>draft.find(n=>n.type==='@/components/headphone-picker').props;
picker().onSelect(pinnedId);circle().onChange({bass:1,ear:0,treble:0});draft.render();draft.unmount();
personalStore.set('target-lab-active-measurement',measurementB.id);
draft=personal();await settle(draft);
check(selection().id===pinnedId && headphones().selectedId===measurementA.id && circle().bass===1,'Target draft pins its chosen headphone even when the global active headphone changes');
draft.unmount();approvedCatalog=[{...originalCatalog,points:[[20,4],[1000,0],[20000,-2]]}];
draft=personal();await settle(draft);check(circle().disabled && draft.button('Use updated target'),'A same-ID changed target blocks its old draft until explicitly accepted');
draft.button('Use updated target').props.onClick();draft.render();check(!circle().disabled,'Explicit acceptance resumes the changed target draft');draft.unmount();
personalStore.set('target-lab-measurements',JSON.stringify([{...measurementA,points:measurementB.points},measurementB]));
draft=personal();await settle(draft);check(circle().disabled && !panel(),'A same-ID changed measurement cannot silently enter preview or an exact export');
headphones().onSelect(measurementA.id);draft.render();check(!circle().disabled,'Reselecting the changed headphone accepts the new measurements');draft.unmount();
catalogOk=false;draft=personal();await settle(draft);
check(selection().id===pinnedId && draft.button('Retry catalog') && circle().disabled,'A failed catalog fetch keeps the original selection and offers retry');
catalogOk=true;draft.button('Retry catalog').props.onClick();draft.render();await settle(draft);
check(selection().id===pinnedId && !circle().disabled,'Successful retry restores the same selected target');
draft.unmount();
const matchedRows=Array.from({length:20},(_,i)=>[20*1000**(i/20),i/10]);
const match={leftPoints:matchedRows,rightPoints:matchedRows.map(([hz,db])=>[hz,-db]),channelMatchMode:'auto'};
const longEq={...exact,id:'large-match',filters:Array.from({length:40},(_,i)=>({type:'PK',hz:100+i*50,q:1,gain:0})),preamp:-5,channelMatch:match};
personalStore.clear();personalStore.set(savedKey,JSON.stringify([longEq]));draft=personal();await settle(draft);
mode().onMode('saved');draft.render();mode().onPreset(longEq.id);draft.render();circle().onChange({bass:2,ear:0,treble:0});draft.render();
const eqSwitch=()=>draft.find(n=>n.props?.role==='switch'&&n.props['aria-label']==='EQ');
eqSwitch().props.onClick();draft.render();
check(!eqSwitch().props['aria-checked'] && draft.find(n=>n.props?.['aria-label']==='Enable channel match').props.checked,'Bypass keeps channel matching independent');
eqSwitch().props.onClick();draft.render();
check(eqSwitch().props['aria-checked'] && draft.button('Your adjustments').props['aria-pressed'],'Turning EQ back on restores the audible draft');
check(panel().save.label==='Save as new EQ','A tuned saved EQ is kept as a new one');panel().save.onSave();draft.render();
check(JSON.parse(personalStore.get(savedKey)).length===1 && JSON.stringify(draft.tree).includes('41 filters'),'A 41-filter draft explains the collection cap without replacing an EQ');
panel().exact.onDownload();
const matchedPreamp=downloadedPreamp();
check((downloads.at(-1)[1].match(/^Filter /gm)||[]).length===41 && downloads.at(-1)[1].match(/^Convolution: [^\s\/\\]+_Channel-Match_FIR-48kHz_yinyangeq\.wav$/m),'All 41 filters and the matching WAV reference remain downloadable');
panel().exact.matchFile();const wav=new DataView(downloads.at(-1)[1]);
check(wav.getUint16(22,true)===2 && wav.getUint32(24,true)===48000,'The matching companion file is a stereo FIR at the audition rate');
draft.find(n=>n.props?.['aria-label']==='Enable channel match').props.onChange({target:{checked:false}});draft.render();check(!panel().exact.matchFile,'The matching WAV is offered only while the match plays');panel().exact.onDownload();
check(!downloads.at(-1)[1].includes('Convolution:') && Math.abs(matchedPreamp-downloadedPreamp()-1.5)<1e-6,'Without matching, the TXT omits the FIR and its 1.5 dB compensation');
draft.unmount();
// The wheel: every position gives its gains and every set of gains its position, and a marked target is really reached.
const map=load('site/lib/tone-map.ts');
// The wheel's middle word stands alone. Between two directions, both are named.
const wordsAt=(degrees,reach=.6)=>map.toneWords(map.toneGainsAt({x:Math.sin(degrees*Math.PI/180)*reach,y:-Math.cos(degrees*Math.PI/180)*reach},0),0);
check(['Vocal','Crisp','Airy','Fun','Deep','Warm'].every((word,index)=>wordsAt(index*60)===word)&&wordsAt(85)==='Crisp and airy'&&wordsAt(95)==='Airy and crisp'&&wordsAt(-25)==='Vocal and warm'&&wordsAt(330)===wordsAt(-30)&&wordsAt(90,.2).startsWith('A little '),'Between two directions the wheel names both, the nearer one first');
for(let x=-1;x<=1;x+=.1)for(let y=-1;y<=1;y+=.1){
  if(Math.hypot(x,y)>1)continue;
  const back=map.toneSpot(map.toneGainsAt({x,y},0));
  assert.ok(Math.abs(back.x-x)<.02&&Math.abs(back.y-y)<.02,`Wheel position ${x},${y} survives the trip through its gains`);
}
checks++;
for(const spot of [{x:0,y:-1},{x:.87,y:.5},{x:-.87,y:.5}])for(const mood of [-3,0,3]){
  const gains=map.toneGainsAt(spot,mood);
  assert.ok(Math.abs(gains.bass)<=12&&Math.abs(gains.ear)<=10&&Math.abs(gains.treble)<=12);
}
check(map.toneGainsAt({x:0,y:0},0).ear===0&&map.toneGainsAt({x:0,y:-1},0).ear===map.RIM_DB,'The middle changes nothing and the top edge raises ear gain the full amount');
const shapes={bass:{type:'LSC',hz:105,q:Math.SQRT1_2,gain:0},ear:{type:'PK',hz:2800,q:.9,gain:0},treble:{type:'HSC',hz:6500,q:Math.SQRT1_2,gain:0}};
const wheelStart=Array.from({length:200},(_,i)=>[20*1000**(i/199),Math.sin(i/17)]);
const asked={bass:5.2,ear:-2.4,treble:1.7};
const response=load('site/lib/peq-preset.ts').presetFilterResponse;
const wheelTarget=wheelStart.map(([hz,db])=>[hz,db+30+Object.entries(asked).reduce((sum,[key,gain])=>sum+response(hz,{...shapes[key],gain},48000),0)]);
const pin=map.tonePin({id:'t',name:'Synthetic target',points:wheelTarget},wheelStart,shapes);
check(pin.miss<.1&&Object.keys(asked).every(key=>Math.abs(pin.gains[key]-asked[key])<.15),'A target made of the three shapes is found exactly, whatever its overall level');
const landed=map.toneGainsAt(map.toneSpot(pin.gains),0,[pin]);
check(map.sameTone(landed,pin.gains,.11),'Dragging onto a mark gives the gains of that target');
const ragged=map.tonePin({id:'r',name:'Ragged',points:wheelTarget.map(([hz,db],i)=>[hz,db+(i%2?3:-3)])},wheelStart,shapes);
check(ragged.miss>1,'A target the three shapes cannot draw says how far off it stays');
// The tuning picker searches both headphone families and reports index access separately from results.
let indexAuthorized = false;
const indexMeasurements = [
  {name:"Etymotic ER2XR",type:"ie",source:"HypetheSonics",rig:"5128",path:"er2xr-5128"},
  {name:"Etymotic ER2XR",type:"ie",source:"Super Review",rig:"711",path:"er2xr-711"},
  {name:"Sennheiser HD 600",type:"oe",source:"Fixture",rig:"711",path:"hd600"},
];
const indexProps = {tuningSearch:true,headphoneType:"ie",selectedId:"",rows:[],onImport:async()=>{throw Error("Source unavailable");}};
const indexPicker = mount('site/components/headphone-picker.tsx',{props:indexProps,globals:{fetch:async()=>({
  ok:indexAuthorized,status:indexAuthorized?200:401,json:async()=>({entries:indexMeasurements}),
})}});
const indexSearchInput = ()=>indexPicker.find(node=>node.type==='input'&&node.props.type==='search');
indexSearchInput().props.onFocus({currentTarget:{}}); await settle(indexPicker);
check(indexPicker.find(node=>String(node.props?.children).startsWith("Sign in to search the shared headphone index")), 'Tuning distinguishes an access error from an empty index');
indexAuthorized=true; indexPicker.button('Try loading headphones again').props.onClick(); await settle(indexPicker);
indexSearchInput().props.onChange({target:{value:"hd600"}}); indexPicker.render();
const otherFamily = indexPicker.find(node=>node.props?.['data-measurement-option']);
check(otherFamily?.props.children[0].props.children==="Sennheiser HD 600", 'Typing searches over-ear measurements while In-Ear is selected');
otherFamily.props.onClick(); await settle(indexPicker);
check(indexPicker.find(node=>node.props?.role==='alert')?.props.children==='Source unavailable','A failed import leaves the matching result open with an error');
indexSearchInput().props.onChange({target:{value:"er2xr 5128"}}); indexPicker.render();
const rigMatch = indexPicker.find(node=>node.props?.['data-measurement-option']);
check(rigMatch?.props.children[1].props.children.join('').includes('5128'),'Search can distinguish the source rig for one model');
indexPicker.unmount();
console.log(`PASS ${checks} unified Tuning checks: response math, immutable references, full bypass, exact saved playback, stale/cancelled fits, retry, mode drafts, external deletion, one player and mutually exclusive source controls.`);
