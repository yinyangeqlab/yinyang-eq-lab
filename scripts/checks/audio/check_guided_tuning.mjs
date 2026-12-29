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
const g = load('site/lib/guided-tuning.ts'), engine = load('site/lib/guided-tuning-audio.ts'), walk = load('site/lib/guided-walk.ts'), loudness = load('site/lib/passage-loudness.ts');
const near = (actual,expected,tolerance) => assert.ok(Math.abs(actual-expected)<=tolerance, actual+' vs '+expected);
const copy = value => JSON.parse(JSON.stringify(value));
const settings = [{hz:72,gain:4},{hz:1650,gain:-2.5},{hz:10200,gain:3},{hz:300,gain:-1.2}], earlierSettings = settings.slice(0,3);
const otherTry = [{hz:80,gain:1},{hz:1700,gain:-2},{hz:9000,gain:3.3},{hz:300,gain:2.1}];
const target = {mode:'target',name:'Test curve',headphone:'Fixture second',measurementId:'second',targetId:'target-b',sampleRate:48000,
  fit:{method:'joint',bands:20,engine:'joint',engineVersion:'synthetic',fallback:false},filters:[{type:'PK',hz:520,gain:1.8,q:1.1}],preamp:-4,target:[[20,3],[1000,0],[20000,-2]],predicted:[[20,2],[1000,0],[20000,-1]]};
const stock = {mode:'stock',name:'Stock',sampleRate:48000,filters:[],preamp:0};
const tries = {method:g.TRIES_METHOD,first:settings,again:otherTry,kept:'first',how:'blind'};
const d = {protocol:g.GUIDED_PROTOCOL,baseline:target,sound:{kind:'noise',seed:867},bands:settings,step:0,tries,stage:'result',chosen:'start',savedId:'fixture-saved',blind:{state:'chosen',differenceLu:.012,rounds:Array.from({length:5},()=>({tunedSide:'B',preferred:'start'}))}};
assert.deepEqual(copy(g.parseDraft(JSON.stringify(d))), d, 'Continue preserves the frozen baseline, both tries and the finished selection, exactly');
assert.equal(g.parseDraft(JSON.stringify({...d,baseline:{...target,filters:[]}})),null);
assert.equal(g.GUIDED_PROTOCOL,'guided-steps-3');for(const protocol of ['guided-steps-1','guided-steps-2'])assert.equal(g.parseDraft(JSON.stringify({...d,protocol})).protocol,protocol,'runs made over a fixed passage or with narrower limits still open under their own name');assert.equal(g.GUIDED_WHEEL_PROTOCOL,'guided-sound-wheel-1');assert.equal(g.GUIDED_BANDS_PROTOCOL,'guided-three-bands-1');
assert.equal(g.parseDraft(JSON.stringify({...d,protocol:'guided-other-1'})),null);
assert.match(g.exactEqText([],-12,'Old',g.GUIDED_BANDS_PROTOCOL),/^# Old\n# guided-three-bands-1\n/);
// Runs saved by the two earlier methods open with their name and settings, a flat fourth band, and no invented tries.
for (const protocol of [g.GUIDED_WHEEL_PROTOCOL,g.GUIDED_BANDS_PROTOCOL]) {
  const {step,tries:_none,...rest} = d, old = {...rest,protocol,bands:earlierSettings,first:earlierSettings,answers:['kept','skipped','kept'],index:2,pass:2,repeat:{used:'first'}};
  const opened = g.parseDraft(JSON.stringify(old));
  assert.deepEqual(copy(opened),{...rest,protocol,bands:[...earlierSettings,{hz:320,gain:0}],step:0});
  assert.deepEqual(copy(g.guidedFilters(opened.bands)).length,3,'the fourth band adds no filter');
  assert.deepEqual(copy(g.parseDraft(JSON.stringify(opened))),copy(opened),'and it opens again after it is saved');
  assert.equal(g.parseDraft(JSON.stringify({...old,stage:'repeat'})).stage,'review');
  assert.equal(g.parseDraft(JSON.stringify({...old,bands:[...earlierSettings.slice(0,2),{hz:100,gain:3}]})),null);
}
assert.equal(g.parseDraft(JSON.stringify({...d,baseline:{...target,localOnly:true}})),null,'source curves must never be serialized on protected targets');
const local = {...target,localOnly:true,target:undefined,predicted:undefined};
assert.equal(g.parseDraft(JSON.stringify({...d,baseline:local})).baseline.target, undefined);
assert.ok(g.parseDraft(JSON.stringify({...d,baseline:stock,sound:{kind:'file',name:'song.wav',digest:'a'.repeat(64)}})));
const midway = {...d,tries:undefined,blind:undefined,chosen:undefined,savedId:undefined,stage:'tune',step:6,first:settings,songChanged:true,headphoneType:'oe'};
assert.deepEqual(copy(g.parseDraft(JSON.stringify(midway))),copy(midway),'a run left in the hidden rounds continues there with its first try');
for (const patch of [{step:10},{step:-1},{step:1.5},{step:undefined},{sound:{kind:'file',name:'song.wav',digest:''}},{protocol:'earlier'},{bands:earlierSettings},{bands:settings.with(1,{hz:120,gain:2})},{bands:settings.with(1,{hz:1650,gain:-2.55})},
  {headphoneType:'earbud'},{songChanged:false},{tries:{...tries,kept:'again'}},{tries:{...tries,kept:'average'}},{tries:{...tries,how:'close'}},{tries:{...tries,method:'other'}},{tries:{...tries,again:otherTry.slice(1)}},{tries:{...tries,first:settings.with(0,{hz:20,gain:0})}}])
  assert.equal(g.parseDraft(JSON.stringify({...d,...patch})),null,JSON.stringify(patch));
assert.equal(g.parseDraft(JSON.stringify({...midway,first:undefined})),null,'the hidden rounds need the first try');
const sharedDraft = {...d,runId:'0f0e2c4a-6b7d-4e1f-9a3b-5c6d7e8f9a0b',shared:{at:1765400000000,signature:'{"x":1}'}};
assert.deepEqual(copy(g.parseDraft(JSON.stringify(sharedDraft))), sharedDraft, 'A recorded run keeps its run ID and what was saved');
for (const patch of [{runId:'not-a-uuid'},{runId:undefined,shared:sharedDraft.shared},{shared:{at:1.5,signature:'x'}},{shared:{at:1,signature:''}}])
  assert.equal(g.parseDraft(JSON.stringify({...sharedDraft,...patch})),null);
// The steps: the whole sound, four bands, the same four with hidden directions, and one choice.
assert.deepEqual(copy(g.PLAN.map(step=>step.kind==='band'?g.REGIONS[step.band].name+' '+step.pass:step.kind)),['overall','Bass 1','Treble 1','Ear gain 1','Mids 1','Bass 2','Treble 2','Ear gain 2','Mids 2','choose']);
assert.deepEqual([g.HIDDEN_FROM,g.CHOOSE_AT],[5,9]);
// Guided and Advanced Tuning share their limits, on the bands, the sliders and both wheels.
const {GAIN_LIMITS,RIM_DB}=load('site/lib/tone-limits.ts'), LIMITS=g.REGIONS.map(region=>region.limit);
assert.deepEqual(copy(GAIN_LIMITS),{sub:12,bass:12,body:6,ear:10,air:6,treble:12});assert.deepEqual(copy(LIMITS),[12,10,12,6]);assert.equal(RIM_DB,8);
{
  const editor=fs.readFileSync('site/app/preference-tuning/editor.tsx','utf8'), {toneGainsAt}=load('site/lib/tone-map.ts');
  assert.deepEqual([...editor.matchAll(/\{ key: "(\w+)", limit: GAIN_LIMITS\.(\w+),/g)].map(([,key,limit])=>[key,limit]),Object.keys(GAIN_LIMITS).map(key=>[key,key]),'every Advanced slider takes its limit from the shared list');
  const place={center:[0,0],spin:0,flip:1,more:false};
  for (const [x,y] of [[0,1],[.6,-.8],[-1,0],[.3,.2]]) { const guided=walk.bandsAt(0,place,g.freshBands(),[x,y]),advanced=toneGainsAt({x,y:-y},0);[advanced.bass,advanced.ear,advanced.treble].forEach((gain,i)=>near(guided[i].gain,gain,.051)); }
}
for (const [i,region] of g.REGIONS.entries()) { const [low,high]=[-99,99].map(gain=>g.quantizeBand(region,region.low,gain).gain);assert.deepEqual([low,high],[-LIMITS[i],LIMITS[i]]);assert.equal(g.validBand({hz:region.low,gain:LIMITS[i]+.1},i),false,'nothing past the limit is accepted'); }
let seed=1;const random=()=>(seed=seed*16807%2147483647)/2147483647;
const dots=[];for(let x=-1;x<=1;x+=.04)for(let y=-1;y<=1;y+=.04)if(Math.hypot(x,y)<=1)dots.push([x,y]);
for (const [step,now] of g.PLAN.entries()) if (now.kind==='band') {
  const i=now.band,region=g.REGIONS[i],ways=new Set();
  for (let turn=0;turn<(now.pass===2?60:12);turn++) {
    const start=settings.with(i,g.quantizeBand(region,region.low*(region.high/region.low)**random(),region.limit*(2*random()-1))),place=walk.enterStep(step,start,random),before=JSON.stringify(start);
    const opens=walk.bandsAt(step,place,start,[0,0]);
    assert.ok(Math.abs(opens[i].gain-start[i].gain)>=(now.pass===2?.85:1.75),'the middle never gives the present sound away');
    for (const dot of [[1,0],[0,1],[-.6,.8],[0,0]]) walk.bandsAt(step,place,start,dot).forEach((band,j)=>{assert.ok(g.validBand(band,j));if(j!==i)assert.deepEqual(copy(band),start[j],'only the band being tuned moves');});
    assert.equal(JSON.stringify(start),before);
    if (now.pass===1) {
      assert.deepEqual([[0,1],[0,-1]].map(dot=>walk.bandsAt(step,place,start,dot)[i].gain),[region.limit,-region.limit],'up is more, over the whole range');
      assert.deepEqual([[-1,0],[1,0]].map(dot=>walk.bandsAt(step,place,start,dot)[i].hz),[region.low,region.high],'across is the frequency, over the whole range');
      assert.deepEqual([place.spin,place.flip],[0,1]);assert.equal(walk.wantsMore(step,place,start,[1,0]),false);
    } else {
      const reached=dots.map(dot=>[dot,walk.bandsAt(step,place,start,dot)[i]]),miss=([,band])=>Math.abs(band.gain-start[i].gain)+3*Math.abs(Math.log2(band.hz/start[i].hz));
      const back=reached.reduce((best,next)=>miss(next)<miss(best)?next:best)[1];
      assert.ok(g.bandGap(i,back,start[i])<=.35,'the first try can be found again by ear');
      const more=reached.reduce((best,next)=>next[1].gain>best[1].gain?next:best)[0];
      ways.add(Math.floor((Math.atan2(more[1],more[0])/Math.PI+1)*2)%4);
      const further=walk.enterStep(step,start,random,place);
      assert.deepEqual([further.spin,further.flip,further.more],[place.spin,place.flip,true],'more room keeps the same hidden directions');
      assert.deepEqual(copy(walk.bandsAt(step,further,start,[0,0])),copy(start),'and begins from exactly the setting that was reached');
    }
  }
  if (now.pass===2) assert.equal(ways.size,4,'more of a band can be in any direction');
}
{ // At the edge of a hidden round there is more room, unless the band is already at its limit.
  const place={center:[0,0],spin:0,flip:1,more:false};
  assert.equal(walk.wantsMore(5,place,settings,[0,1]),true);assert.equal(walk.wantsMore(5,place,settings,[0,.5]),false);
  assert.equal(walk.wantsMore(5,{...place,center:[0,5]},settings,[0,1]),true);assert.equal(walk.wantsMore(5,{...place,center:[0,11]},settings,[0,1]),false);assert.equal(walk.wantsMore(5,{...place,center:[0,11]},settings,[0,-1]),true);assert.equal(walk.wantsMore(9,place,settings,[0,1]),false);
  // The first wheel moves three bands together and leaves the mids and every frequency alone.
  for (const dot of dots.filter((_,i)=>i%7===0)) {
    const next=walk.bandsAt(0,place,settings.map(band=>({...band,gain:0})),dot),{spot}=walk.overallSpot(next);
    near(spot[0],dot[0],.03);near(spot[1],dot[1],.03);assert.equal(next[3].gain,0);assert.deepEqual(copy(next.map(band=>band.hz)),settings.map(band=>band.hz));
  }
  const up=walk.bandsAt(0,place,g.freshBands(),[0,1]);assert.ok(up[1].gain===8&&up[0].gain===-4&&up[2].gain===-4,'up brings voices closer');
  // Wherever the first step begins, its middle is a little away from the present sound and every direction ends at the edge of the wheel.
  for (let turn=0;turn<40;turn++) {
    const start=walk.bandsAt(0,place,g.freshBands(),dots[Math.floor(random()*dots.length)]),begins=walk.enterStep(0,start,random),sound=dot=>walk.overallSpot(walk.bandsAt(0,begins,start,dot)).spot,present=walk.overallSpot(start).spot,opens=sound([0,0]);
    const away=RIM_DB*Math.hypot(opens[0]-present[0],opens[1]-present[1]);assert.ok(Math.hypot(...present)>.7||away>.7&&away<1.7,'the start is off by about 1 dB, but was '+away);
    for (const way of [0,1,2,3,4,5]) near(Math.hypot(...sound([Math.sin(way),Math.cos(way)])),1,.02);
  }
}
// Two tries agree within 1 dB anywhere in the band's response. One of them is kept as it is.
assert.equal(g.CLOSE_DB,1);assert.equal(g.bandGap(0,settings[0],settings[0]),0);near(g.bandGap(1,{hz:1000,gain:3},{hz:1000,gain:0}),3,.05);
assert.ok(g.bandGap(0,{hz:50,gain:5},{hz:240,gain:5})>1,'the same gain at another frequency is another answer');
assert.equal(g.triesAreClose(settings,settings.map((band,i)=>({...band,gain:band.gain+(i%2?.4:-.4)}))),true);assert.equal(g.triesAreClose(settings,otherTry),false);
assert.deepEqual(copy(g.legacyGains(JSON.stringify({protocol:"guided-tune-pilot-2",gains:{sub:0,bass:1,mids:0,ear:-1,treble:2}}))),{sub:0,bass:1,mids:0,ear:-1,treble:2});
assert.deepEqual(copy(g.exactFilters(target,settings,'start')),target.filters);
assert.deepEqual(copy(g.exactFilters(stock,settings,'start')),[]);
assert.deepEqual(copy(g.guidedFilters(g.freshBands())),[]);
assert.deepEqual(copy(g.exactFilters(target,settings)),[
 ...target.filters,{hz:72,gain:4,type:'LSC',q:Math.SQRT1_2},{hz:1650,gain:-2.5,type:'PK',q:.9},{hz:10200,gain:3,type:'HSC',q:Math.SQRT1_2},{hz:300,gain:-1.2,type:'PK',q:.9}
]);
// The three curve downloads: the headphones as measured, the starting target, and that target with the tuning added.
{
  const measured=g.frequencyGrid(400).map(hz=>[hz,6*Math.sin(Math.log2(hz/1000))]),wanted=g.frequencyGrid(300).map(hz=>[hz,-2*Math.log10(hz/1000)]),chain=target.filters;
  const kept={...target,target:g.frequencyGrid().map(hz=>[hz,g.curveAt(wanted,hz)-g.curveAt(wanted,1000)]),predicted:g.frequencyGrid().map(hz=>[hz,g.curveAt(measured,hz)+g.responseAt(hz,chain,48000)])};
  const stored=g.resultCurves(kept,settings),unstored={...target,localOnly:true,target:undefined,predicted:undefined};
  for (const [hz,db] of stored.raw) near(db,g.curveAt(measured,hz),1e-9);
  for (const [i,[hz,db]] of stored.preference.entries()) { near(stored.target[i][1],g.curveAt(wanted,hz)-g.curveAt(wanted,1000),1e-9); near(db-stored.target[i][1],g.responseAt(hz,g.guidedFilters(settings),48000),1e-9); }
  const memory=g.resultCurves(unstored,settings,{raw:[...measured].reverse(),target:wanted.map(([hz,db])=>[hz,db+7])});
  for (const key of ['raw','target','preference']) memory[key].forEach(([hz,db],i)=>{assert.equal(hz,stored[key][i][0]);near(db,stored[key][i][1],.01);});
  for (const empty of [g.resultCurves(unstored,settings),g.resultCurves(stock,settings)]) assert.deepEqual(copy(empty),{},'nothing is offered that is not at hand');
  const file=g.curveText(stored.raw,['Raw response: 1000 3\nTwo lines','Level']),read=load('site/lib/curves.ts').parseCurve(file,false);
  assert.ok(file.startsWith('* Raw response: 1000 3 Two lines\n* Level\n20.000\t'));assert.equal(read.length,241);
  read.forEach(([hz,db],i)=>{near(hz,stored.raw[i][0],.001);near(db,stored.raw[i][1],.001);});
}
const txt = g.exactEqText(g.exactFilters(target,settings),-6.2,'Fixture');
const imported = load('site/lib/music-library-eq.ts').parseLibraryEq;
const importedEq = imported(txt,'Fixture');
assert.deepEqual(copy(importedEq.filters).map(({type,hz,gain,q})=>({type,hz,gain,q})),copy(g.exactFilters(target,settings)));
near(importedEq.preamp,-6.2,.000001);
const flatPortable = g.portableFilters(stock,settings,'start');
const rawNeutral = imported(g.exactEqText(flatPortable,g.finishedPreamp(flatPortable),'Stock baseline'),'Stock');
assert.equal(rawNeutral.preamp, -1.5);
for (const hz of g.frequencyGrid(81)) near(g.responseAt(hz,rawNeutral.filters,48000),0,1e-8);
// The finished EQ is as loud as its own highest boost allows: never above -1 dB at any rate, never more than 1.7 dB below full level.
const finishedPeak=chain=>Math.max(0,...[44100,48000,96000].flatMap(rate=>g.frequencyGrid(2001).map(hz=>g.responseAt(hz,chain,rate))));
for (const base of [stock,target]) for (const gains of [[0,0,0,0],[3,-2,1,-1],[6,6,6,6],LIMITS,LIMITS.map(limit=>-limit),[12,-10,12,-6],[-3,5,-2,2]]) {
  const chain=g.portableFilters(base,settings.map((band,i)=>({hz:band.hz,gain:gains[i]})),'tuned'), level=g.finishedPreamp(chain)+finishedPeak(chain);
  assert.ok(level<=-1&&level>=-1.7,'finished level '+level);
}
for (const choice of ['start','tuned']) {
  const chain=g.portableFilters(target,settings,choice), exactApplied=g.finishedPreamp(chain);
  assert.equal(imported(g.exactEqText(chain,exactApplied,'Target'),'Target').preamp,exactApplied);
}
for (const rate of [32000,44100,48000,96000]) {
  const grid=g.frequencyGrid(141).filter(hz=>hz<rate/2);
  for (const bassHz of [40,105,250]) for (const midHz of [600,1100,4000]) for (const highHz of [4000,7000,12000]) for (const mids of [200,320,500]) {
    const max=g.guidedFilters([bassHz,midHz,highHz,mids].map((hz,i)=>({hz,gain:LIMITS[i]})));
    for (const hz of grid) assert.ok(g.responseAt(hz,max,rate)<=g.GUIDED_HEADROOM_DB+1e-6,'four boosted bands stay inside the headroom');
  }
}
const param=()=>({value:0,setTargetAtTime(next) {this.value=next;}});
const node=()=>({connect(){},disconnect(){},gain:param(),frequency:param(),Q:param()});
let starts=0, completes, lastOffset;
const native=[],gains=[];
audioContext={state:'running',sampleRate:48000,currentTime:0,destination:{},createGain(){const n=node();gains.push(n);return n;},
 createIIRFilter:node,createBiquadFilter(){const n=node();native.push(n);return n;},
 createBufferSource(){return {...node(),start(_when,offset){starts++;lastOffset=offset;},stop(){}};},resume(){return new Promise(resolve=>{completes=resolve;});}};
const tuner=new engine.GuidedTuner(.4);
const pcmContext={sampleRate:48000,createBuffer:(channels,length)=>{const arrays=Array.from({length:channels},()=>new Float32Array(length));return {numberOfChannels:channels,length,duration:length/48000,sampleRate:48000,getChannelData:i=>arrays[i]};}};
const through=(data,{b,a})=>{const out=new Float64Array(data.length);let x1=0,x2=0,y1=0,y2=0;for(let i=0;i<data.length;i++){const x=data[i],y=(b[0]*x+b[1]*x1+b[2]*x2-a[1]*y1-a[2]*y2)/a[0];x2=x1;x1=x;y2=y1;y1=y;out[i]=y;}return out;};
// Pink noise with nothing above hearing, which the level does not follow: an eighth-order low-pass at 13 kHz.
const music=engine.pinkNoise(pcmContext,21,10), cut=2*Math.PI*13000/48000;
for (const channel of [0,1]) { let data=music.getChannelData(channel);for(const q of [.5098,.6013,.9,2.5629]){const alpha=Math.sin(cut)/(2*q),c=Math.cos(cut);data=through(data,{b:[(1-c)/2,1-c,(1-c)/2],a:[1+alpha,-2*c,1-alpha]});}music.getChannelData(channel).set(data); }
tuner.load(music);tuner.setBase(target.filters,target.preamp);tuner.setBands(settings);
let pending=tuner.play();tuner.pause();completes();assert.equal(await pending,false);assert.equal(starts,0,'a late resume after a foreign play never starts');
pending=tuner.play();completes();assert.equal(await pending,true);assert.equal(starts,1);
assert.deepEqual(native.map(n=>[n.type,n.frequency.value,n.gain.value]),[['lowshelf',72,4],['peaking',1650,-2.5],['highshelf',10200,3],['peaking',300,-1.2]]);
tuner.setBands(settings,'start');assert.deepEqual(native.map(n=>n.gain.value),[0,0,0,0]);
const trim=gains.at(-1);near(20*Math.log10(trim.gain.value),tuner.preampDb,1e-9);assert.equal(tuner.matchDb,0,'the starting sound plays at the fixed level');
tuner.setBands(settings,'tuned');assert.deepEqual(native.map(n=>n.gain.value),[4,-2.5,3,-1.2]);
near(20*Math.log10(trim.gain.value),tuner.preampDb+tuner.matchDb,1e-9);
// Matched loudness, checked against a separate measurement: filter the passage itself, weight it with the coefficients printed in ITU-R BS.1770, and compare the power.
const {peqCoefficients}=load('site/lib/autoeq.ts');
const heardPower=filters=>[0,1].reduce((sum,channel)=>{let data=music.getChannelData(channel);for(const filter of filters)data=through(data,peqCoefficients(filter,48000));
  data=through(data,{b:[1.53512485958697,-2.69169618940638,1.19839281085285],a:[1,-1.69065929318241,.73248077421585]});data=through(data,{b:[1,-2,1],a:[1,-1.99004745483398,.99007225036621]});
  return sum+data.subarray(4800).reduce((total,value)=>total+value*value,0);},0);
const startPower=heardPower(target.filters);
for (const bands of [settings,otherTry,g.freshBands().with(0,{hz:250,gain:6}),g.freshBands().with(1,{hz:2200,gain:-6}),g.freshBands().with(3,{hz:320,gain:6})]) {
  tuner.setBands(bands);near(tuner.matchDb,-10*Math.log10(heardPower([...target.filters,...g.guidedFilters(bands)])/startPower),.1);
}
const loudest=[250,600,4000,500].map((hz,i)=>({hz,gain:LIMITS[i]})),quietest=loudest.map(band=>({...band,gain:-band.gain}));
for (const bands of [loudest,quietest]) { tuner.setBands(bands);const peak=Math.max(0,...g.frequencyGrid(241).map(hz=>g.responseAt(hz,[...target.filters,...g.guidedFilters(bands)],48000)));assert.ok(tuner.preampDb+tuner.matchDb+peak<=g.GUIDED_CEILING_DB+.05,'matching never lifts a boost above the ceiling'); }
near(loudness.loudnessChange([[100,1],[1000,3]],[10,0]),10*Math.log10(13/4),1e-9);assert.equal(loudness.loudnessChange([],[]),0);
tuner.setBands(settings,'tuned');
assert.equal(tuner.preampDb,Math.min(target.preamp,g.GUIDED_CEILING_DB)-g.GUIDED_ROOM_DB);
audioContext.currentTime=2.02; near(tuner.time,2,1e-8);
tuner.seek(6); assert.equal(lastOffset,6); assert.equal(tuner.time,6);
audioContext.currentTime=6.04; near(tuner.time,0,1e-8); // the 10-second song starts again at its end
const loop=tuner.loop; tuner.pause(); const paused=tuner.time; audioContext.currentTime+=3; near(tuner.time,paused,1e-8);
assert.equal(tuner.segment,null,'the whole song plays until the listener loops a part');assert.deepEqual(copy(loop),{start:0,end:10});
tuner.seek(30); assert.ok(tuner.time<loop.end && tuner.time>=loop.start,'a seek past the end stays in the song');
// A loop inside a playing song: it plays on when the playhead is inside, starts at the part otherwise, and stays there until it is removed.
tuner.seek(4); pending=tuner.play();completes();await pending; const startsBefore=starts, songMatch=tuner.matchDb;
tuner.setLoop({start:3,end:8.5});assert.equal(starts,startsBefore,'music already inside the part plays on without a restart');near(tuner.time,4,.021);
audioContext.currentTime+=4.5;near(tuner.time,3,1e-6);
tuner.seek(1);assert.equal(tuner.time,3,'a seek outside the part goes to its start');tuner.seek(8.5);assert.equal(tuner.time,3,'its end counts as outside');tuner.seek(6);assert.equal(tuner.time,6);
tuner.setLoop({start:0,end:5});assert.equal(tuner.time,0,'a new part away from the playhead starts at once');assert.equal(lastOffset,0);
tuner.setLoop(null);assert.equal(tuner.segment,null);assert.deepEqual(copy(tuner.loop),{start:0,end:10});assert.equal(tuner.playing,true,'removing the loop plays on');
near(tuner.matchDb,songMatch,1e-9);
tuner.pause();tuner.load(music);assert.equal(tuner.segment,null,'another song starts without a loop');assert.equal(tuner.time,0);
// With the song's peaks known, every setting plays at least as loud as before, and the real peak of the rendered song stays below full scale.
{
  const {songPeakMeter}=load('site/lib/song-peaks.ts'),meter=songPeakMeter(48000),sides=[0,1].map(side=>music.getChannelData(side));
  for(let start=-meter.before;start<music.length;start+=meter.step)meter.add(...sides.map(side=>Float32Array.from({length:meter.size},(_,i)=>side[start+i]??0)));
  const realPeak=filters=>20*Math.log10(Math.max(...sides.map(side=>{let data=side;for(const filter of filters)data=through(data,peqCoefficients(filter,48000));return data.reduce((max,value)=>Math.max(max,Math.abs(value)),0);})));
  const every=[settings,otherTry,loudest,quietest,g.freshBands().with(1,{hz:2200,gain:6})],level=bands=>{tuner.setBands(bands);return tuner.preampDb+tuner.matchDb;},before=every.map(level),match=(tuner.setBands(otherTry),tuner.matchDb);
  tuner.setPeaks(meter.result());
  every.forEach((bands,i)=>{const now=level(bands);assert.ok(now>=before[i]-1e-9,'a measured song is never quieter');assert.ok(realPeak([...target.filters,...g.guidedFilters(bands)])+now<=-1,'the loudest setting stays clear of full scale');});
  tuner.setBands(otherTry);assert.ok(tuner.preampDb>before[0]);near(tuner.matchDb,match,.5);
  tuner.load(music);tuner.setBands(settings,'tuned');near(level(settings),before[0],1e-9);
}
// The blind comparison is matched on a short part itself, and on pieces from the whole of a long one, with room for its highest peak.
const plain=(seconds,rate=100)=>{const arrays=[0,1].map(()=>new Float32Array(seconds*rate).fill(.25));return {numberOfChannels:2,length:seconds*rate,duration:seconds,sampleRate:rate,getChannelData:i=>arrays[i],copyToChannel:(data,i,at=0)=>arrays[i].set(data,at)};};
const pieces={createBuffer:(_channels,length,rate)=>plain(length/rate,rate)};
const shortSong=plain(80),longSong=plain(300);
{const part=engine.comparisonSource(pieces,shortSong,{start:0,end:80});assert.equal(part.buffer,shortSong);assert.deepEqual([part.start,part.end,part.trim],[0,80,1]);}
assert.equal(engine.comparisonSource(pieces,longSong,{start:20,end:60}).buffer,longSong);
for(let i=0;i<longSong.length;i++)for(const c of [0,1])longSong.getChannelData(c)[i]=Math.floor(i/100)/1000;
const whole=engine.comparisonSource(pieces,longSong,{start:0,end:300});
assert.equal(whole.buffer.duration,engine.MATCH_SECONDS);assert.equal(whole.end,engine.MATCH_SECONDS);assert.equal(whole.trim,1);
near(whole.buffer.getChannelData(0)[0],0,1e-6);near(whole.buffer.getChannelData(1).at(-1),.299,1e-6);assert.ok(whole.buffer.getChannelData(0).every((v,i,a)=>!i||v>=a[i-1]),'the pieces keep the order of the song');
longSong.getChannelData(0)[151]=.9;near(engine.comparisonSource(pieces,longSong,{start:0,end:300}).trim,.299/.9,1e-6);
const sourcePcm=[Float32Array.from([-.9,.2,.3,-.4,1,-.5,.6,-.7]),Float32Array.from([.8,-.2,-.3,.4,-1,.5,-.6,.7])];
const waveform=engine.guidedWaveform({sampleRate:2,length:8,numberOfChannels:2,getChannelData:i=>sourcePcm[i]}).waveform;
assert.deepEqual(Array.from(waveform.minL),Array.from(sourcePcm[0]));
assert.deepEqual(Array.from(waveform.maxR),Array.from(sourcePcm[1]));
assert.deepEqual(Array.from(waveform.rmsL),Array.from(sourcePcm[0],Math.abs));
assert.deepEqual(Array.from(waveform.clip),[0,0,0,0,0,0,0,0],'Isolated full-scale peaks are not marked');
const flattened=Float32Array.from([0,1,1,1,0,1.02,0,0]);
const clippedWaveform=engine.guidedWaveform({sampleRate:2,length:8,numberOfChannels:2,getChannelData:i=>i?sourcePcm[1]:flattened}).waveform;
assert.deepEqual(Array.from(clippedWaveform.clip),[0,1,1,1,0,1,0,0],'Clipping detection uses the source samples of the whole song');

const fakeNoise={sampleRate:8000,createBuffer:(channels,length)=>{const arrays=Array.from({length:channels},()=>new Float32Array(length));return {getChannelData:i=>arrays[i]};}};
assert.deepEqual(engine.pinkNoise(fakeNoise,7,.1).getChannelData(0),engine.pinkNoise(fakeNoise,7,.1).getChannelData(0));
assert.notDeepEqual(engine.pinkNoise(fakeNoise,8,.1).getChannelData(0),engine.pinkNoise(fakeNoise,7,.1).getChannelData(0));
const ui=fs.readFileSync('site/app/preference-tuning/guided/guided-tuning.tsx','utf8');
assert.equal(ui.match(/if \(next\.stage === "tune"\) next = \{ \.\.\.next, protocol:GUIDED_PROTOCOL \};/g)?.length,2,'A run tuned again takes the present protocol name');
assert.match(ui,/savedFitter \? \{ method: savedFitter\.method, bands: savedFitter\.bands \} : readDefaultFitter\("tuning"\)/);
// Resume reopens the setup with the original choices and continues only over the same starting sound.
assert.match(ui,/findSavedMeasurement\(b\.measurementId\)/);
assert.match(ui,/restoreTargetId=\{!r \? GUIDED_TARGET_ID : r\.mode === "target" \? r\.targetId : undefined\}/);
assert.match(ui,/setSource\(sourceFor\(run\.sound\)\)/);
assert.match(ui,/Before you continue, choose again:/);
assert.match(ui,/disabled=\{waiting \|\| missing\.length > 0\}/);
assert.match(ui,/if \(!sameStart\(refit, saved\)\) throw Error/);
// Curves of a target that is not stored come only from the same choices still on the page, and never go into a saved EQ.
assert.match(ui,/picked\.measurement\?\.id === baseline\.measurementId \? /);assert.match(ui,/picked\.target\?\.id === baseline\.targetId \? /);
assert.match(ui,/const target = baseline\.localOnly \? undefined : curves\.preference;/);
assert.equal(g.parseDraft(JSON.stringify({...d,baseline:{...target,credit:'Fixture lab (via Catalog)'}})).baseline.credit,'Fixture lab (via Catalog)');
assert.equal(g.parseDraft(JSON.stringify({...d,baseline:{...target,credit:5}})),null);
assert.match(ui,/blind:undefined, chosen:undefined, stage: resume\.stage === "compare" \? "review" : resume\.stage/);
assert.match(fs.readFileSync('site/app/preference-tuning/tuning-baseline-picker.tsx','utf8'),/useState\(value\.target\?\.id \?\? restoreTargetId \?\? ""\)/);
// Sync wording and blind counts with no percentage.
assert.match(ui,/Your session stays on this device\. If you have agreed to take part in research, we also save a private record of each finished run and its settings, without your audio or measurement\. <Link href="\/privacy#privacy-guided-tuning">What we save<\/Link>\. EQs you save to <Link href="\/you">My Collection<\/Link> can sync to your approved devices\./);
assert.match(ui,/<th scope="row">Your tuning<\/th>[\s\S]*<th scope="row">Starting sound<\/th>[\s\S]*<th scope="row">No preference<\/th>/);
assert.doesNotMatch(ui,/%\}|chance|guess|percent/i);
// The saved song is told from another one by its contents. Another song is accepted, but it is written down and clears the blind choice.
assert.match(ui,/const sameSound = .*b\.kind === a\.kind && a\.digest === b\.digest;/);
assert.match(ui,/else if \(sameSound\(sound, resume\.sound\)\) next = \{ \.\.\.resume, baseline:frozen, sound:resume\.sound \};\s*else \{[^}]*next = \{ \.\.\.resume, baseline:frozen, sound, \.\.\.songNote\(resume, sound\), blind:undefined, chosen:undefined,/);
assert.match(ui,/claimTuningPlayback\("guided"\)/);
// A changed song is written down, and the hidden rounds show no curve, value or direction, on screen or to a screen reader.
assert.match(ui,/run\.stage === "tune" && run\.step > 0 && !sameSound\(run\.sound, sound\) \? \{ songChanged: true as const \} : \{\}/);
assert.equal(ui.match(/\.\.\.songNote\(/g)?.length,2);
assert.match(ui,/headphoneType:from\.baseline\.mode === "target" \? from\.baseline\.measurement\?\.type : undefined/,'the headphone type is filled in from the chosen measurement');
const steps=fs.readFileSync('site/app/preference-tuning/guided/guided-tune.tsx','utf8'), pad=fs.readFileSync('site/app/preference-tuning/guided/guided-pad.tsx','utf8');
assert.match(steps,/\{!hidden && <GuidedGraph /);
assert.match(steps,/const value = choosing \? `Version \$\{"AB"\[side\]\}` : hidden \? "Directions hidden" :/);
assert.match(steps,/turn=\{now\.kind === "band" && !hidden \? /);
assert.match(steps,/setFirstIs\(Math\.random\(\) < \.5 \? 0 : 1\)/,'which try is A is drawn at random');
assert.match(steps,/kept: side === firstIs \? "first" : "again", how: "blind"/);
assert.doesNotMatch(steps+pad,/%\}|percent|score|average/i);assert.doesNotMatch(steps+pad,/fetch\(|sendBeacon/);
assert.match(pad,/role=\{active \? "slider" : "img"\}/);assert.match(pad,/"aria-valuetext": value/);
assert.match(ui,/onLoopChange=\{fixedLoop \? undefined : changeLoop\}/, "the blind comparison shows the same waveform, and the loop stays as it was matched");assert.equal(ui.match(/seek=\{jump\} fixedLoop\/>/g)?.length,1);assert.equal(ui.match(/<GuidedSongPlayer /g)?.length,ui.match(/ fixedLoop\/>/g).length+ui.match(/<GuidedSongPlayer (?:(?!fixedLoop)[^\n])*\/>/g).length);
assert.match(ui,/claimTuningPlayback\("blind"\)/);
assert.match(ui,/disabled=\{!both\}/);
assert.match(ui,/new Uint8Array\(BLIND_ROUNDS\)/);
assert.match(ui,/if \(player\.current\?\.playing\)/);
assert.match(ui,/counts\.start>counts\.tuned/);
assert.doesNotMatch(ui,/sendBeacon|preference-exports/);
// The page itself only loads songs. A finished run is recorded by one hook, on the result, with nothing to choose.
assert.deepEqual(ui.match(/fetch\([^,)]*/g),['fetch(track.fileUrl']);
assert.equal(ui.match(/useRecordedRun\(/g)?.length,1);
// Every confirmed answer joins the run's log, a result that is left behind keeps its own record, and only a run's start can ask about the agreement.
assert.match(steps,/const walk = walkOn\(draft\.walk, step, live\);/);assert.equal(steps.match(/, walk \}|\}, walk\)/g)?.length,4);
const logged=g.walkOn(g.walkOn(undefined,0,d.bands),1,d.bands);assert.deepEqual(copy(logged),[{step:0,bands:copy(d.bands)},{step:1,bands:copy(d.bands)}]);
assert.equal(Array.from({length:80}).reduce(walk=>g.walkOn(walk,2,d.bands),[]).length,g.WALK_MAX);
assert.deepEqual(copy(g.parseDraft(JSON.stringify({...d,walk:logged})).walk),copy(logged));
for(const walk of [[{step:10,bands:d.bands}],[{step:1,bands:d.bands.slice(1)}],'x',Array(61).fill(logged[0])])assert.equal(g.parseDraft(JSON.stringify({...d,walk})),null);
assert.match(ui,/draft\.stage === "result" \? \{ \.\.\.newRecord\(\), walk:undefined \} : \{\}/);assert.match(ui,/now\.stage === "result" \? newRecord\(\) : \{\}/);
assert.equal(ui.match(/agreement\.ask\(\(\)=>void begin\(/g)?.length,3);assert.doesNotMatch(ui,/Share this|ResearchShare/);
// The EQ download is the main action on the result, and every download carries the download icon.
assert.match(ui,/<Button weight="primary" onClick=\{\(\)=>\{try\{download\(exportName\(label,"txt"\),noteEqText\(exactEqText\(.*<Download size=\{18\} aria-hidden="true"\/>Download EQ<\/Button>\n\s*<Button disabled=\{!!collectedId\} onClick=\{save\}>/);
assert.match(ui,/<Download size=\{18\} aria-hidden="true"\/>\{row\.label\}<\/Button>/);
// A graphics driver that refuses one of the well's programs gives no well, so the page offers the wheel instead.
{
  const {createWell}=load('site/lib/guided-pad/well.ts'), pad={look:{kind:'well',theme:'dark',paper:false,color:false,turn:0,hidden:false,spokes:0,zoom:1},at:[0,0],still:true,width:0,pixels:0,ball:{x:0,y:0,zoom:1,hue:[1,1,1],lift:0}};
  const well=refused=>{let asked=0;const gl=new Proxy({},{get:(_,name)=>name==='getProgramParameter'?()=>++asked!==refused:/^[A-Z]/.test(name)?name:()=>({})});return createWell({getContext:()=>gl},pad,()=>[0,0,0]);};
  assert.ok(well(0),'a driver that takes every program gives the well');for(const refused of [1,7])assert.equal(well(refused),null);
}
// Exercise the real erasure and replacement functions with independent storage fixtures.
function draftStorage() {
  const values = new Map([[g.DRAFT_KEY, JSON.stringify(d)], [g.LEGACY_DRAFT_KEY, 'legacy-only'], ['unrelated-key', 'keep'], ['guided-tuning-pad', 'wheel'], ['preference-tuning-pad', 'wheel'], ['guided-tuning-well-color', 'on']]);
  return {
    get length() { return values.size; }, key: i => [...values.keys()][i] ?? null,
    getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key),
  };
}
const localStore = draftStorage(), session = draftStorage();
const payload = browserSync.captureSyncPayload(localStore);
for (const key of ['guided-tuning-pad','preference-tuning-pad','guided-tuning-well-color']) assert.equal(Object.hasOwn(payload.values,key), false, 'The look of the control stays on this device');
for (const key of [g.DRAFT_KEY, g.LEGACY_DRAFT_KEY]) {
  assert.equal(Object.hasOwn(payload.values,key), false, 'Neither draft can be captured');
  assert.throws(() => browserSync.validateSyncPayload({version:1, values:{...payload.values,[key]:localStore.getItem(key)}}), /Unsupported browser data/);
}
const siteData = {exports:{}}, sharedData = {exports:{}};
for (const [file, module] of [['site/lib/browser-data.ts', sharedData], ['site/lib/clear-browser-data.ts', siteData]]) vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,
  {module,exports:module.exports,crypto:globalThis.crypto,localStorage:localStore,sessionStorage:session,AbortSignal,navigator:{locks:{request:async(_name,_options,work)=>work()}},
    require(name) { if (name.endsWith('/browser-sync.mjs')) return browserSync; if (name.endsWith('/account-sync-cache.mjs')) return {clearSyncBase}; if (name.endsWith('/account-sync.mjs')) return {}; if (name.endsWith('/browser-data')) return sharedData.exports; throw Error(name); }});
await siteData.exports.clearSiteBrowserData();
for (const store of [localStore,session]) {
  assert.equal(store.getItem(g.DRAFT_KEY), null);
  assert.equal(store.getItem(g.LEGACY_DRAFT_KEY), null);
  assert.equal(store.getItem('unrelated-key'), 'keep');
}
const receiver = draftStorage();
browserSync.replaceSyncStorage(receiver, payload);
assert.equal(receiver.getItem(g.DRAFT_KEY),null);
assert.equal(receiver.getItem(g.LEGACY_DRAFT_KEY),null);
assert.equal(receiver.getItem('unrelated-key'),'keep');
console.log('Guided tuning passed: Resume restores target, measurement and passage or asks again, same-start refit rule, run ID and saved record in the draft, Sync wording, blind counts without a percentage, ten steps with hidden, shuffled second tries, earlier runs upgraded, four exact frequency/gain filters, matched loudness within the headroom, canceled start, blind selection and local output.');
