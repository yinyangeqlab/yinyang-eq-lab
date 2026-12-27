import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {resolve,dirname} from 'node:path';
import { pageSource } from '../page-source.mjs';
const modules=new Map();
const savedSettings = new Map();
const storage = { getItem: key => savedSettings.get(key) ?? null };
function load(name){name=resolve(name);if(modules.has(name))return modules.get(name);const mod={exports:{}};modules.set(name,mod.exports);vm.runInNewContext(ts.transpileModule(fs.readFileSync(name,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{module:mod,exports:mod.exports,Float32Array,Float64Array,JSON,Math,localStorage:storage,require(id){const path=id.startsWith('@/')?resolve('site',id.slice(2)):resolve(dirname(name),id);return load(path.endsWith('.ts')?path:path+'.ts');}});return mod.exports;}
const settings=load('site/lib/fitter-settings.ts'),core=load('site/lib/autoeq-fit.ts');
const flat=[[20,0],[20000,0]],raw=[[20,4],[1000,0],[20000,-3]],request={raw,targets:[flat,[[20,3],[1000,0],[20000,-2]]],kind:'shootout',sampleRate:48000};
const jointRequest = {...request, method:'joint', bands:20};
assert.doesNotThrow(() => core.validateRequest(jointRequest));
assert.doesNotThrow(() => core.validateRequest({ ...jointRequest, kind: 'export' }));
for (const bands of settings.FIT_BANDS) {
  assert.doesNotThrow(() => core.validateRequest({ ...jointRequest, bands }));
}
assert.throws(() => core.validateRequest({ ...jointRequest, bands: 12 }), /Unsupported EQ request/);
assert.equal(settings.WEB_FIT_CANDIDATE_COUNT, 20);
assert.ok(settings.WEB_FIT_CANDIDATE_COUNT <= settings.MAX_SAVED_FIT_COUNT, 'A full set can be kept');
assert.equal(settings.MAX_SAVED_FIT_COUNT, 25, 'Sets saved with the retired fitters still open');
assert.equal(settings.jointFitterVersion(20), settings.JOINT_FITTER_VERSION);
assert.equal(new Set([5, 10, 20].map(bands => settings.jointFitterVersion(bands))).size, 3, 'Each All-Band algorithm has its own version');
assert.equal(settings.validExportFitter(jointRequest), true);
const savedDefault = (scope, value) => {
  if (value) savedSettings.set(settings.fitterStorage(scope), JSON.stringify(value)); else savedSettings.delete(settings.fitterStorage(scope));
  const { method, bands } = settings.readDefaultFitter(scope);
  return `${method}:${bands}`;
};
for (const scope of ['listening', 'tuning']) {
  assert.equal(savedDefault(scope), 'joint:20');
  for (const method of ['standard', 'precise']) {
    assert.equal(savedDefault(scope, { method, bands: 10 }), 'joint:10', 'A default saved with a retired fitter keeps its band limit');
    assert.equal(settings.validFitter({ method, bands: 10 }), true, 'EQs saved with a retired fitter stay valid');
  }
  assert.equal(savedDefault(scope, { method: 'joint', bands: 15 }), 'joint:15');
  assert.equal(savedDefault(scope, { method: 'peqdb', bands: 10 }), 'peqdb:10');
}
assert.equal(savedDefault('listening', { method: 'peqdb-precise', bands: 10 }), 'joint:20');
assert.ok(!settings.WEB_FIT_METHODS.some(settings.isRetiredMethod));
for (const file of ['site/components/fitter-controls.tsx', 'site/app/preference-tuning/guide.tsx']) {
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /fitterNames\.(standard|precise)|value="(standard|precise)"|Preset Frequencies|Sequential Fit/, `${file} does not offer a retired fitter`);
}
let assertions=0;const check=(value,message)=>{assert.ok(value,message);assertions++;};
for(const method of ['standard','precise'])for(const bands of [5,10,15,20,30]){
 const fits=core.legacyBatch({...request,method,bands},'');
 check(fits.every(f=>f.method===method&&f.bands===bands&&f.filters.length===bands&&f.preamp<=0&&!f.fallbackReason),'Actual configured fitter returns requested bands and explicit provenance without a false fallback label');
 if(bands===10){
  const targets=[[[20,6],[250,6],[251,0],[20000,0]],[[20,0],[20000,0]]],two=core.legacyBatch({...request,method,bands,targets},'');
  check(JSON.stringify(two[0].filters)!==JSON.stringify(two[1].filters)&&targets.every((target,i)=>JSON.stringify(core.legacyBatch({...request,method,bands,targets:[target]},'')[0].filters)===JSON.stringify(two[i].filters)),'A and B of a pair each belong to their own target');
  for(const[kind,room]of[['shootout',1],['export',.5]])check(core.legacyBatch({...request,method,bands,kind,targets},'').every(f=>f.preamp===-Math.ceil((Math.max(0,f.peakBoost)+room)*10)/10),`${kind} keeps ${room} dB free above the highest boost`);
 }
 const provenance=fits.map(f=>({...f,filterCount:f.filters.length}));
 const clean=settings.cleanFitMetadata(provenance);
 check(clean.every(f=>f.method===method&&f.bands===bands),'Both-side provenance survives server allowlisting');
 check(settings.fitterCohort(JSON.stringify({eqFits:clean})).key.startsWith(`${method}:${bands}:legacy:`),'Rankings derive a distinct method/band/engine/version cohort');
}
const base={method:'standard',bands:10,filterCount:10,engine:'legacy',engineVersion:'yinyang-standard-close@listening-fitter-v1',sampleRate:48000,rms:.5,preamp:-4};
check(settings.fitterCohort(JSON.stringify({eqFits:[base,base]})).key===settings.MAIN_FITTER_COHORT,'Main ranking reference has an exact version-bound key');
for(const changes of [{method:'precise'},{bands:30},{engineVersion:'changed'},{sampleRate:44100},{bands:11},{engine:'unrecognized'},{filterCount:11},{rms:NaN},{preamp:1}])assert.throws(()=>settings.cleanFitMetadata([base,{...base,...changes}]));
for(const context of [null,'{bad','{}',JSON.stringify({eqFits:[{bands:10},{bands:10}]})])check(settings.fitterCohort(context).key==='historical','Missing or invalid historical provenance never becomes today’s default');
const joint = { ...base, ...settings.JOINT_FITTER, engine: 'joint', engineVersion: settings.JOINT_FITTER_VERSION, filterCount: 20 };
check(settings.isJointFitPair(settings.cleanFitMetadata([joint, joint])), 'Joint Fit is an exact, versioned 20-band pair');
for (const changes of [{ engine: 'legacy' }, { engineVersion: 'changed' }, { filterCount: 19 }, { bands: 10 }, { sampleRate: 32000 }]) {
  const altered = { ...joint, ...changes };
  assert.throws(() => settings.cleanFitMetadata([altered, altered]));
}
const wav=load('site/lib/channel-match-export.ts');check(wav.autoMatchFilename('Bose Comfort').endsWith('YinYang-AutoMatch-48k.wav'),'Automatic files have an explicit portable name');
check(wav.autoMatchFilename('Model',true).includes('uploaded-channel-match'),'Uploaded corrections cannot be mislabeled as generated AutoMatch');
// Execute the real AudioWorklet, retaining its stereo detector, smoothing and ceiling.
const rate=48000,frames=rate*16;let Processor;
vm.runInNewContext(fs.readFileSync('public/dynamic-range-worklet.js','utf8'),{sampleRate:rate,AudioWorkletProcessor:class{port={postMessage(){}}},registerProcessor(_name,value){Processor=value;},Float32Array,Math});
function process(amount){const processor=new Processor();processor.port.onmessage({data:{amount}});const left=new Float32Array(frames),right=new Float32Array(frames),source=new Float32Array(frames);for(let offset=0;offset<frames;offset+=128){const n=Math.min(128,frames-offset),a=new Float32Array(n),b=new Float32Array(n),out=[new Float32Array(n),new Float32Array(n)];for(let i=0;i<n;i++){const index=offset+i,amplitude=Math.floor(index/(rate*4))%2?.55:.055;a[i]=amplitude*Math.sin(2*Math.PI*1000*index/rate);b[i]=a[i]*.5;source[index]=a[i];}processor.process([[a,b]],[out]);left.set(out[0],offset);right.set(out[1],offset);}return{left,right,source};}
const rms=(data,start,end)=>Math.sqrt(data.slice(start*rate,end*rate).reduce((sum,x)=>sum+x*x,0)/((end-start)*rate));
const results=[0,-.75,.75].map(amount=>{const out=process(amount),contrast=20*Math.log10(rms(out.left,14.5,15.5)/rms(out.left,10.5,11.5));check(out.left.every(Number.isFinite),'Worklet produces finite output');check(out.left.every((x,i)=>Math.abs(out.right[i]-x*.5)<1e-7),'Dynamics preserves stereo balance using linked channel gain');if(amount===0)check(out.left.every((x,i)=>x===out.source[i]),'Zero dynamics is sample-exact bypass');else check(out.left.every(x=>Math.abs(x)<=.98001),'Active dynamics retains its ceiling');return{amount,contrast};});
check(results[1].contrast<results[0].contrast-3,'Compression reduces loud/quiet level contrast');check(results[2].contrast>results[0].contrast+3,'Expansion increases loud/quiet level contrast');
console.log('Dynamics steady-state level contrast:',results);
console.log(`PASS ${assertions} fitter/cohort/channel filename/dynamics assertions plus malformed-provenance rejection cases. Physical audio, Apple devices and perceptual improvement are not certified.`);
const {deepBassBoost,recommendCandidates,fitsWithinBandLimit}=load('site/lib/eq-recommendation.ts');
const candidate=(bands,rms,preamp,q)=>({method:'precise',priority:'close',engine:'legacy',bands,rms,preamp,filters:[{hz:1000,gain:2,q}]});
const fewer=candidate(10,.4,-6,2),closer=candidate(20,.31,-4,3),narrow=candidate(30,.1,-1,9),awards=recommendCandidates([narrow,closer,fewer]);
check(awards.recommended===fewer,'Recommendation prefers fewer bands within the disclosed bounded-Q error tolerance');
check(awards.leastHeadroom===narrow,'Least preamp reduction means closest to zero, not the most negative value');
check(awards.bestError===narrow,'Lowest error is recorded separately from the balanced recommendation');
check(recommendCandidates([])===null,'Empty comparisons have no fabricated recommendation');
const smallBoost = { ...fewer, rms: .52, peakBoost: 4, filters: [{ hz: 45, gain: 3, q: 1 }, { hz: 45, gain: -2, q: 1 }] };
const deepBoost = { ...closer, rms: .30, peakBoost: 8, preamp: -8.5, filters: [{ hz: 45, gain: 4, q: 1 }, { hz: 45, gain: 4, q: 1 }] };
const samePeakAboveBass = { ...deepBoost, filters: [{ hz: 2000, gain: 8, q: 1 }] };
check(Math.abs(deepBassBoost(smallBoost) - 1) < .01, 'Bass boost measures the combined curve after overlapping cuts');
check(Math.abs(deepBassBoost(deepBoost) - 8) < .01, 'Bass boost counts overlapping positive filters together');
const tuningCurves = { raw, target: flat };
const { exportFitRms, levelMatchedExportFit } = load('site/lib/preference-finalize.ts');
const broadAttenuation = [
  { type: 'HSC', hz: 20, gain: -10, q: Math.SQRT1_2 },
  { type: 'LSC', hz: 20000, gain: -10, q: Math.SQRT1_2 },
];
const fixedReference = exportFitRms(flat, flat, broadAttenuation);
const matched = levelMatchedExportFit(flat, flat, broadAttenuation);
check(matched.offset < -10 && matched.rms < fixedReference / 4, 'Tuning separates output-level changes from curve shape');
check(Math.abs(fixedReference ** 2 - (matched.rms ** 2 + matched.offset ** 2)) < 1e-8, 'Level matching leaves frequency-dependent error in the RMS');
const tuning = recommendCandidates([smallBoost, deepBoost], tuningCurves);
check(tuning.recommended === deepBoost && tuning.bestError === deepBoost, 'Tuning defaults to the original lowest-error fit even when deep bass needs a large boost');
check(tuning.lowerBoost === smallBoost, 'A suitable lower-boost fit remains selectable');
check(recommendCandidates([deepBoost, samePeakAboveBass], tuningCurves).lowerBoost === samePeakAboveBass, 'The lower-boost alternative prioritizes deep bass at the same overall boost and error');
check(recommendCandidates([smallBoost], tuningCurves).lowerBoost === null, 'A moderate target match has no duplicate lower-boost alternative');

const constrained = recommendCandidates([deepBoost], tuningCurves);
check(constrained.recommended === deepBoost && constrained.lowerBoost.reducedBoost, 'A boost-heavy set offers a scaled alternative while keeping the full correction selected');
check(deepBassBoost(constrained.lowerBoost) <= 6 && constrained.lowerBoost.peakBoost <= 8, 'The scaled version stays within its boost limits after recomputing the combined curve');
check(constrained.lowerBoost.preamp > deepBoost.preamp && constrained.lowerBoost.preamp === -Math.ceil((constrained.lowerBoost.peakBoost + .5) * 10) / 10, 'The scaled version recalculates its preamp from the reduced boost');
const withFilters = (fit, count) => ({ ...fit, filters: Array.from({ length: count }, () => fit.filters[0]) });
const fits = [withFilters(fewer, 10), withFilters({ ...closer, bands: 15 }, 15), withFilters({ ...closer, rms: .26 }, 20), withFilters({ ...narrow, rms: .22 }, 30)];
check(fitsWithinBandLimit(fits, 10).best === fits[0], "Device limit excludes every fit over ten filters");
check(fitsWithinBandLimit(fits, 15).best === fits[1], "Band-limit winners use strict numerical RMS");
check(fitsWithinBandLimit(fits, 20).best === fits[2], "A close simpler fit does not replace the lowest RMS");
check(fitsWithinBandLimit(fits, 30).best === fits[3], "The full limit recommends the lowest RMS overall");
const { fitsQudelixPlus } = load('site/lib/platform-eq-export.ts');
const plusBest = (channelBands, match, mainBands = 30) => fitsWithinBandLimit(fits.filter(fit => fitsQudelixPlus(fit, { mainBands, channelBands }, match)), mainBands).best;
const uploadedMatch = (left, right) => ({ channelMatchMode: "custom", channelMatchPreset: { channels: [left, right].map(count => ({ preampDb: 0, filters: Array(count).fill({ type: "PK", hz: 1000, gain: 1, q: 1 }) })) } });
check(plusBest(10) === fits[2], "The 5K Plus choice leaves ten Channel Match bands free");
check(plusBest(0) === fits[3] && plusBest(20) === fits[0], "The 5K Plus choice follows the Channel Match limit");
check(plusBest(10, undefined, 15) === fits[1], "The 5K Plus choice stays within the Main EQ limit");
check(plusBest(10, uploadedMatch(4, 15)) === fits[1], "An uploaded match reserves its longer side");
check(!plusBest(32, uploadedMatch(21, 0)), "An uploaded match over the 5K Plus bank has no compatible fit");
const short = withFilters(narrow, 12);
check(fitsWithinBandLimit([...fits, short], 15).best === short, "The export's actual filter count determines compatibility");
check(!fitsWithinBandLimit(fits, 5).best, "No compatible fit is distinct from the overall winner");
const { exportQudelixGuide } = load('site/lib/preference-finalize.ts');
assert.throws(() => exportQudelixGuide(fits[3]), /20 filters/);
assert.match(exportQudelixGuide(short), /at least 12 bands/);
console.log('PASS recommendation balance, independent headroom/error awards, empty results and 30-band hardware-export refusal.');

const referencePage=fs.readFileSync("site/app/community-preferences/page.tsx","utf8"),playerSource=pageSource('site/components/music-panel.tsx');
check(referencePage.includes("<MusicPanel fixedReferenceProtocol"),"Independent community reference study explicitly keeps its original fixed fitter protocol");
check(playerSource.includes("...(fixedReferenceProtocol ? {bands:10 as const} : fitter)"),"Reference requests omit the new method setting, preserving original engine and fallback semantics");
