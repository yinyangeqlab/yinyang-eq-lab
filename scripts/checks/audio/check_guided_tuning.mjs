// Synthetic Guided tuning regression. Runs the release filter model and playback controller with no network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

import * as browserSync from '../../../site/lib/browser-sync.mjs';
import {clearSyncBase} from '../../../site/lib/account-sync-cache.mjs';

let audioContext;
const cache = new Map();
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file);
  const mod = { exports: {} };
  cache.set(file, mod.exports);
  const compiled = ts.transpileModule(fs.readFileSync(file,'utf8'), {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
  vm.runInNewContext(compiled.outputText, {
    module: mod, exports:mod.exports, crypto:globalThis.crypto, Float32Array, Float64Array, Uint8Array, Math, Number, Array, Object, AudioContext:class {constructor() {return audioContext;}},
    require(name) {return load((name.startsWith('@/') ? path.resolve('site',name.slice(2)) : path.resolve(path.dirname(file),name))+'.ts');},
  });
  return mod.exports;
}
const g = load('site/lib/guided-tuning.ts'), engine = load('site/lib/guided-tuning-audio.ts');
const near = (actual,expected,tolerance) => assert.ok(Math.abs(actual-expected)<=tolerance, actual+' vs '+expected);
const copy = value => JSON.parse(JSON.stringify(value));
const settings = [{hz:72,gain:4},{hz:1650,gain:-2.5},{hz:10200,gain:3}];
const target = {mode:'target',name:'Test curve',headphone:'Fixture second',measurementId:'second',targetId:'target-b',sampleRate:48000,
  fit:{method:'joint',bands:20,engine:'joint',engineVersion:'synthetic',fallback:false},filters:[{type:'PK',hz:520,gain:1.8,q:1.1}],preamp:-4,target:[[20,3],[1000,0],[20000,-2]],predicted:[[20,2],[1000,0],[20000,-1]]};
const stock = {mode:'stock',name:'Stock',sampleRate:48000,filters:[],preamp:0};
const d = {protocol:g.GUIDED_PROTOCOL,baseline:target,sound:{kind:'noise',seed:867},bands:settings,answers:['kept','skipped','kept'],pass:2,first:settings,index:2,stage:'result',chosen:'start',savedId:'fixture-saved',blind:{state:'chosen',differenceLu:.012,rounds:Array.from({length:5},()=>({tunedSide:'B',preferred:'start'}))}};
assert.deepEqual(copy(g.parseDraft(JSON.stringify(d))), d, 'Continue preserves the frozen baseline and finished selection, exactly');
assert.equal(g.parseDraft(JSON.stringify({...d,baseline:{...target,filters:[]}})),null);
assert.equal(g.GUIDED_PROTOCOL,'guided-sound-wheel-1');assert.equal(g.GUIDED_BANDS_PROTOCOL,'guided-three-bands-1');
assert.equal(g.parseDraft(JSON.stringify({...d,protocol:g.GUIDED_BANDS_PROTOCOL})).protocol,g.GUIDED_BANDS_PROTOCOL,'A run saved by the band-by-band method still opens and keeps its name');
assert.equal(g.parseDraft(JSON.stringify({...d,protocol:'guided-other-1'})),null);
assert.match(g.exactEqText([],-12,'Old',g.GUIDED_BANDS_PROTOCOL),/^# Old\n# guided-three-bands-1\n/);
assert.equal(g.parseDraft(JSON.stringify({...d,baseline:{...target,localOnly:true}})),null,'source curves must never be serialized on protected targets');
const local = {...target,localOnly:true,target:undefined,predicted:undefined};
assert.equal(g.parseDraft(JSON.stringify({...d,baseline:local})).baseline.target, undefined);
assert.ok(g.parseDraft(JSON.stringify({...d,baseline:stock,sound:{kind:'file',name:'song.wav',digest:'a'.repeat(64)}})));
for (const patch of [{index:3},{sound:{kind:'file',name:'song.wav',digest:''}},{protocol:'earlier'},{bands:g.changeBand(settings,1,{hz:120,gain:2})},{first:null,pass:2}]) {
  assert.equal(g.parseDraft(JSON.stringify({...d,...patch})),null);
}
const sharedDraft = {...d,runId:'0f0e2c4a-6b7d-4e1f-9a3b-5c6d7e8f9a0b',shared:{at:1765400000000,signature:'{"x":1}'}};
assert.deepEqual(copy(g.parseDraft(JSON.stringify(sharedDraft))), sharedDraft, 'A shared run keeps its run ID and what was shared');
for (const patch of [{runId:'not-a-uuid'},{runId:undefined,shared:sharedDraft.shared},{shared:{at:1.5,signature:'x'}},{shared:{at:1,signature:''}}])
  assert.equal(g.parseDraft(JSON.stringify({...sharedDraft,...patch})),null);
assert.deepEqual(copy(g.legacyGains(JSON.stringify({protocol:"guided-tune-pilot-2",gains:{sub:0,bass:1,mids:0,ear:-1,treble:2}}))),{sub:0,bass:1,mids:0,ear:-1,treble:2});
assert.deepEqual(copy(g.exactFilters(target,settings,'start')),target.filters);
assert.deepEqual(copy(g.exactFilters(stock,settings,'start')),[]);
assert.deepEqual(copy(g.guidedFilters(g.freshBands())),[]);
assert.deepEqual(copy(g.exactFilters(target,settings)),[
 ...target.filters,{hz:72,gain:4,type:'LSC',q:Math.SQRT1_2},{hz:1650,gain:-2.5,type:'PK',q:.9},{hz:10200,gain:3,type:'HSC',q:Math.SQRT1_2}
]);
const txt = g.exactEqText(g.exactFilters(target,settings),-6.2,'Fixture');
const imported = load('site/lib/music-library-eq.ts').parseLibraryEq;
const importedEq = imported(txt,'Fixture');
assert.deepEqual(copy(importedEq.filters).map(({type,hz,gain,q})=>({type,hz,gain,q})),copy(g.exactFilters(target,settings)));
near(importedEq.preamp,-6.2,.000001);
const flatPortable = g.portableFilters(stock,settings,'start');
const rawNeutral = imported(g.exactEqText(flatPortable,stock.preamp-g.GUIDED_HEADROOM_DB,'Stock baseline'),'Stock');
assert.equal(rawNeutral.preamp, -12);
for (const hz of g.frequencyGrid(81)) near(g.responseAt(hz,rawNeutral.filters,48000),0,1e-8);
const exactApplied = target.preamp-g.GUIDED_HEADROOM_DB;
for (const choice of ['start','tuned']) {
  const chain=g.portableFilters(target,settings,choice);
  assert.equal(imported(g.exactEqText(chain,exactApplied,'Target'),'Target').preamp,exactApplied);
}
for (const r of g.REGIONS) for (const pos of [0,.13,.5,.93,1]) {
  const hz = g.positionHz(r,pos);
  near(g.hzPosition(r,hz),pos,.008);
  assert.ok(hz>=r.low && hz<=r.high);
}
for (const rate of [32000,44100,48000,96000]) {
  const grid=g.frequencyGrid(141);
  for (const bassHz of [40,105,250]) for (const midHz of [600,1100,4000]) for (const highHz of [4000,7000,12000]) {
    const max=g.guidedFilters([{hz:bassHz,gain:6},{hz:midHz,gain:6},{hz:highHz,gain:6}]);
    for (const hz of grid.filter(hz=>hz<rate/2)) assert.ok(g.responseAt(hz,max,rate)<=g.GUIDED_HEADROOM_DB+1e-6);
  }
}
const param=()=>({value:0,setTargetAtTime(next) {this.value=next;}});
const node=()=>({connect(){},disconnect(){},gain:param(),frequency:param(),Q:param()});
let starts=0, completes, lastOffset;
const native=[];
audioContext={state:'running',sampleRate:48000,currentTime:0,destination:{},createGain:node,
 createIIRFilter:node,createBiquadFilter(){const n=node();native.push(n);return n;},
 createBufferSource(){return {...node(),start(_when,offset){starts++;lastOffset=offset;},stop(){}};},resume(){return new Promise(resolve=>{completes=resolve;});}};
const tuner=new engine.GuidedTuner(.4);
tuner.load({numberOfChannels:2,length:480000,duration:10,sampleRate:48000});tuner.setBase(target.filters,target.preamp);tuner.setBands(settings);
let pending=tuner.play();tuner.pause();completes();assert.equal(await pending,false);assert.equal(starts,0,'a late resume after a foreign play never starts');
pending=tuner.play();completes();assert.equal(await pending,true);assert.equal(starts,1);
assert.deepEqual(native.map(n=>[n.type,n.frequency.value,n.gain.value]),[['lowshelf',72,4],['peaking',1650,-2.5],['highshelf',10200,3]]);
tuner.setBands(settings,'band-off',1);assert.deepEqual(native.map(n=>n.gain.value),[4,0,3]);
tuner.setBands(settings,'start');assert.deepEqual(native.map(n=>n.gain.value),[0,0,0]);
tuner.setBands(settings,'tuned');assert.deepEqual(native.map(n=>n.gain.value),[4,-2.5,3]);
assert.equal(tuner.preampDb,target.preamp-g.GUIDED_HEADROOM_DB);
audioContext.currentTime=2.02; near(tuner.time,2,1e-8);
tuner.seek(6); assert.equal(lastOffset,6); assert.equal(tuner.time,6);
audioContext.currentTime=6.04; near(tuner.time,0,1e-8); // the original 10-second passage wraps
const loop=tuner.loop; tuner.pause(); const paused=tuner.time; audioContext.currentTime+=3; near(tuner.time,paused,1e-8);
tuner.seek(30); assert.ok(tuner.time<loop.end && tuner.time>=loop.start); assert.deepEqual(tuner.loop,loop);
const sourcePcm=[Float32Array.from([-.9,.2,.3,-.4,1,-.5,.6,-.7]),Float32Array.from([.8,-.2,-.3,.4,-1,.5,-.6,.7])];
const waveform=engine.guidedPassageWaveform({sampleRate:2,length:8,numberOfChannels:2,getChannelData:i=>sourcePcm[i]}, {start:1,end:3}).waveform;
assert.deepEqual(Array.from(waveform.minL),Array.from(sourcePcm[0].slice(2,6)));
assert.deepEqual(Array.from(waveform.maxR),Array.from(sourcePcm[1].slice(2,6)));
assert.deepEqual(Array.from(waveform.rmsL),Array.from(sourcePcm[0].slice(2,6),Math.abs));
assert.deepEqual(Array.from(waveform.clip),[0,0,0,0],'Isolated full-scale peaks are not marked');
const flattened=Float32Array.from([0,1,1,1,0,1.02,0,0]);
const clippedWaveform=engine.guidedPassageWaveform({sampleRate:2,length:8,numberOfChannels:2,getChannelData:i=>i?sourcePcm[1]:flattened},{start:1,end:3}).waveform;
assert.deepEqual(Array.from(clippedWaveform.clip),[1,1,0,1],'Clipping detection uses source samples outside the passage boundary');

const fakeNoise={sampleRate:8000,createBuffer:(channels,length)=>{const arrays=Array.from({length:channels},()=>new Float32Array(length));return {getChannelData:i=>arrays[i]};}};
assert.deepEqual(engine.pinkNoise(fakeNoise,7,.1).getChannelData(0),engine.pinkNoise(fakeNoise,7,.1).getChannelData(0));
assert.notDeepEqual(engine.pinkNoise(fakeNoise,8,.1).getChannelData(0),engine.pinkNoise(fakeNoise,7,.1).getChannelData(0));
const ui=fs.readFileSync('site/app/preference-tuning/guided/guided-tuning.tsx','utf8');
assert.equal(ui.match(/if \(next\.stage === "tune"\) next = \{ \.\.\.next, protocol:GUIDED_PROTOCOL \};/g)?.length,2,'A run tuned again takes the sound wheel protocol name');
assert.match(ui,/savedFitter \? \{ method: savedFitter\.method, bands: savedFitter\.bands \} : readDefaultFitter\("tuning"\)/);
// Resume reopens the setup with the original choices and continues only over the same starting sound.
assert.match(ui,/findSavedMeasurement\(b\.measurementId\)/);
assert.match(ui,/restoreTargetId=\{r\?\.mode === "target" \? r\.targetId : undefined\}/);
assert.match(ui,/setSource\(sourceFor\(run\.sound\)\)/);
assert.match(ui,/Before you continue, choose again:/);
assert.match(ui,/disabled=\{busy \|\| missing\.length > 0\}/);
assert.match(ui,/if \(!sameStart\(refit, saved\)\) throw Error/);
assert.match(ui,/blind:undefined, chosen:undefined, stage: resume\.stage === "compare" \? "review" : resume\.stage/);
assert.match(fs.readFileSync('site/app/preference-tuning/tuning-baseline-picker.tsx','utf8'),/useState\(value\.target\?\.id \?\? restoreTargetId \?\? ""\)/);
// Sync wording and blind counts with no percentage.
assert.match(ui,/This session stays on this device unless you share it for research\. EQs you save to <Link href="\/you">My collection<\/Link> can sync to your approved devices\./);
assert.match(ui,/<th scope="row">Your tuning<\/th>[\s\S]*<th scope="row">Starting sound<\/th>[\s\S]*<th scope="row">No preference<\/th>/);
assert.doesNotMatch(ui,/%\}|chance|guess|percent/i);
assert.match(ui,/original\.digest !== desc\.digest/);
assert.match(ui,/claimTuningPlayback\("guided"\)/);
assert.match(ui,/displayOnly=\{!seek\}/, "blind comparison shows the same source waveform without modifying the fixed passage");
assert.match(ui,/claimTuningPlayback\("blind"\)/);
assert.match(ui,/disabled=\{!both\}/);
assert.match(ui,/new Uint8Array\(BLIND_ROUNDS\)/);
assert.match(ui,/if \(player\.current\?\.playing\)/);
assert.match(ui,/counts\.start>counts\.tuned/);
assert.doesNotMatch(ui,/sendBeacon|preference-exports/);
// The only request Guided tuning sends is the explicit research share, from its own button.
assert.deepEqual(ui.match(/fetch\([^,)]*/g),['fetch(track.fileUrl','fetch("/api/guided-research"']);
assert.match(ui,/onClick=\{\(\) => void share\(\)\}/);
// Exercise the real erasure function and serialized gate client with two independent storage fixtures.
function draftStorage() {
  const values = new Map([[g.DRAFT_KEY, JSON.stringify(d)], [g.LEGACY_DRAFT_KEY, 'legacy-only'], ['unrelated-key', 'keep']]);
  return {
    get length() { return values.size; }, key: i => [...values.keys()][i] ?? null,
    getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key),
  };
}
const localStore = draftStorage(), session = draftStorage();
const payload = browserSync.captureSyncPayload(localStore);
for (const key of [g.DRAFT_KEY, g.LEGACY_DRAFT_KEY]) {
  assert.equal(Object.hasOwn(payload.values,key), false, 'Neither draft can be captured');
  assert.throws(() => browserSync.validateSyncPayload({version:1, values:{...payload.values,[key]:localStore.getItem(key)}}), /Unsupported browser data/);
}
const siteData = {exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('site/lib/browser-data.ts','utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,
  {module:siteData,exports:siteData.exports,crypto:globalThis.crypto,localStorage:localStore,sessionStorage:session,
    require(name) { if (name.endsWith('/browser-sync.mjs')) return browserSync; if (name.endsWith('/account-sync-cache.mjs')) return {clearSyncBase}; throw Error(name); }});
siteData.exports.clearSiteBrowserData();
for (const store of [localStore,session]) {
  assert.equal(store.getItem(g.DRAFT_KEY), null);
  assert.equal(store.getItem(g.LEGACY_DRAFT_KEY), null);
  assert.equal(store.getItem('unrelated-key'), 'keep');
}
const receiver = draftStorage(), gate = vm.createContext({document:{getElementById:()=>null,querySelectorAll:()=>[]},TextEncoder,receiver,payload});
vm.runInContext(browserSync.browserSyncScript(), gate);
vm.runInContext('replaceSyncStorage(receiver,payload)', gate);
assert.equal(receiver.getItem(g.DRAFT_KEY),null);
assert.equal(receiver.getItem(g.LEGACY_DRAFT_KEY),null);
assert.equal(receiver.getItem('unrelated-key'),'keep');
console.log('Guided tuning passed: Resume restores target, measurement and passage or asks again, same-start refit rule, run ID and share state in the draft, Sync wording, blind counts without a percentage, three exact frequency/gain filters, bypass isolation, fixed headroom, canceled start, blind selection and local output.');
