import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function load(path){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{exports,Response,Request,ReadableStream,URL,ArrayBuffer,DataView,Float32Array,Uint8Array,Number,Math});return exports;}
const {peakColumns,levelColumns,decodePeakLevel,waveformRecordingId}=load('site/lib/waveform-peaks.ts');
const count=10000,minL=new Float32Array(count),maxL=new Float32Array(count),minR=new Float32Array(count),maxR=new Float32Array(count);
maxL[4999]=.9876543;minR[5000]=-.9987654;
const wave={minL,maxL,minR,maxR};
for(const columns of [1,7,128,1000]){const pixels=peakColumns(wave,0,1,columns);assert.equal(Math.max(...Array.from(pixels).filter((_,i)=>i%4===1)),maxL[4999]);assert.equal(Math.min(...Array.from(pixels).filter((_,i)=>i%4===2)),minR[5000]);}
const zoom=peakColumns(wave,.49,.51,100);assert.ok(Math.max(...zoom)>.98&&Math.min(...zoom)<-.99,'Zoom preserves both brief channel peaks');
const bytes=new ArrayBuffer(32),view=new DataView(bytes);[0,.8,-.7,0,-.2,.3,-.4,.5].forEach((n,i)=>view.setFloat32(i*4,n,true));const decoded=decodePeakLevel(bytes);assert.equal(decoded.waveform.minR[0],Math.fround(-.7));assert.equal(decoded.waveform.maxL[1],Math.fround(.3));assert.throws(()=>decodePeakLevel(new ArrayBuffer(17)));view.setFloat32(0,NaN,true);assert.throws(()=>decodePeakLevel(bytes));
assert.equal(waveformRecordingId('/api/listening-audio/library-001'),'library-001');assert.equal(waveformRecordingId('/__local-listening-pool/library-001'),'library-001');assert.equal(waveformRecordingId('/music/shantae/example.flac'),'shantae-example');assert.equal(waveformRecordingId('https://untrusted.invalid/song.wav'),null);
const {serveWaveformPeaks}=load('site/lib/serve-waveform-peaks.ts');const hash='a'.repeat(64),fine=new Uint8Array(32),coarse=new Uint8Array(16);const header=new TextEncoder().encode(JSON.stringify({version:1,sourceSha256:hash,levels:[{offset:1024,count:1,bytes:16},{offset:1040,count:2,bytes:32}]}).padEnd(1024,' '));const asset=new Uint8Array(1072);asset.set(header);asset.set(coarse,1024);asset.set(fine,1040);let reads=[];
const assets={async fetch(request){const range=request.headers.get('Range'),m=/bytes=(\d+)-(\d+)/.exec(range);reads.push(range);return new Response(asset.slice(+m[1],+m[2]+1),{status:206,headers:{'Content-Range':`bytes ${m[1]}-${m[2]}/${asset.length}`}});}};
let response=await serveWaveformPeaks(new Request('https://fixture.invalid/api/listening-waveform/a?bins=2'),hash,assets);assert.equal(response.status,200);assert.equal((await response.arrayBuffer()).byteLength,32);assert.deepEqual(reads,['bytes=0-1023','bytes=1040-1071']);assert.equal(response.headers.get('Cache-Control'),'private, no-store');
reads=[];
response=await serveWaveformPeaks(new Request('https://fixture.invalid/api/listening-waveform/a?bins=4096',{headers:{'x-yinyang-overview-only':'1'}}),hash,assets);
assert.equal(response.headers.get('X-Waveform-Overview'),null,'short source retains full detail');
assert.equal((await response.arrayBuffer()).byteLength,32);
{
 const levels=[{offset:1024,count:128,bytes:2048},{offset:3072,count:2048,bytes:32768},{offset:35840,count:4096,bytes:65536}];
 const content=new Uint8Array(101376);
 content.set(new TextEncoder().encode(JSON.stringify({version:1,sourceSha256:hash,levels}).padEnd(1024,' ')));
 const reduced=await serveWaveformPeaks(new Request('https://fixture.invalid/api/listening-waveform/a?bins=4096',{headers:{'x-yinyang-overview-only':'1'}}),hash,{fetch:async()=>new Response(content)});
 assert.equal(reduced.headers.get('X-Waveform-Overview'),'1');
 assert.equal((await reduced.arrayBuffer()).byteLength,32768);
}
reads=[];response=await serveWaveformPeaks(new Request('https://fixture.invalid/api/listening-waveform/a?bins=999999999'),hash,assets);assert.equal(response.status,400);assert.equal(reads.length,0,'Unbounded requests cannot fetch assets');
response=await serveWaveformPeaks(new Request('https://fixture.invalid/api/listening-waveform/a?bins=1',{method:'HEAD'}),hash,assets);assert.equal(response.body,null);assert.equal(response.headers.get('Content-Length'),'16');
response=await serveWaveformPeaks(new Request('https://fixture.invalid/api/listening-waveform/a'),hash,{fetch:async()=>new Response(new Uint8Array(10))});assert.equal(response.status,503,'Truncated asset metadata fails closed');
reads=[];response=await serveWaveformPeaks(new Request('https://fixture.invalid/api/listening-waveform/a?bins=2'),hash,{fetch:async()=>new Response(asset)});assert.equal(response.status,200);assert.equal((await response.arrayBuffer()).byteLength,32,'Range-ignoring bindings return the exact selected level');
{const bytes=new ArrayBuffer(56),view=new DataView(bytes);[-.5,.6,-.4,.3,.2,.1,0,-.9,.95,-.8,.7,.4,.35,3].forEach((n,i)=>view.setFloat32(i*4,n,true));const v2=decodePeakLevel(bytes,28).waveform;assert.equal(v2.maxL[1],Math.fround(.95));assert.equal(v2.rmsR[0],Math.fround(.1));assert.equal(v2.clip[1],3);assert.throws(()=>decodePeakLevel(new ArrayBuffer(32),28));view.setFloat32(24,5,true);assert.throws(()=>decodePeakLevel(bytes,28),'Unknown clipping flags fail closed');
 assert.equal(levelColumns(wave,0,1,4),null,'Peak-only waveforms draw no RMS');
 const n=1000,levels={...wave,rmsL:new Float32Array(n).fill(.5),rmsR:new Float32Array(n),clip:new Uint8Array(n)};levels.minL=new Float32Array(n);levels.maxL=new Float32Array(n);levels.minR=new Float32Array(n);levels.maxR=new Float32Array(n);levels.clip[777]=2;
 const cols=levelColumns(levels,0,1,10);assert.ok(Math.abs(cols.rms[0]-.5)<1e-6);assert.equal(cols.clip[7],2,'A single clipped bin reaches its pixel column');assert.equal(cols.clip.reduce((a,b)=>a|b,0),2);}
{const v2hash='b'.repeat(64),head=new TextEncoder().encode(JSON.stringify({version:2,sourceSha256:v2hash,levels:[{offset:1024,count:2,bytes:56}]}).padEnd(1024,' ')),file=new Uint8Array(1080);file.set(head);
 const r=await serveWaveformPeaks(new Request('https://fixture.invalid/api/listening-waveform/b?bins=2'),v2hash,{fetch:async()=>new Response(file)});assert.equal(r.status,200);assert.equal(r.headers.get('X-Waveform-Bin-Bytes'),'28');assert.equal((await r.arrayBuffer()).byteLength,56);
 const bad=new TextEncoder().encode(JSON.stringify({version:2,sourceSha256:v2hash,levels:[{offset:1024,count:2,bytes:32}]}).padEnd(1024,' ')),badFile=new Uint8Array(1080);badFile.set(bad);assert.equal((await serveWaveformPeaks(new Request('https://fixture.invalid/api/listening-waveform/b?bins=2'),v2hash,{fetch:async()=>new Response(badFile)})).status,503,'Version 2 levels must hold seven floats per bin');}
console.log('PASS waveform peaks (versions 1 and 2, RMS and clipping columns): per-pixel extrema and zoom preserve brief independent-channel peaks, lossless decoding, bounded range serving with streaming compatibility, HEAD and unavailable-detail handling. Synthetic data only.');

// The same File can be handed from the Jukebox to a second preview. A long
// compressed file should remain playable without an optional full decode.
{
 const device = {deviceMemory: 4}, exports = {};
 let decodes = 0;
 const code = ts.transpileModule(readFileSync('site/lib/local-preview-waveform.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 vm.runInNewContext(code, {exports, navigator: device,
   require: () => ({measureSourceWaveform: () => wave}),
   OfflineAudioContext: class { async decodeAudioData() { decodes++; return {}; } },
 });
 const file = {size: 9000000, arrayBuffer: async () => new ArrayBuffer(1)};
 assert.equal(exports.canAnalyzePreview(file, 120), true);
 assert.equal(exports.canAnalyzePreview(file, 420), false);
 device.deviceMemory = 8;
 assert.equal(exports.canAnalyzePreview(file, 420), true);
 assert.equal(exports.canAnalyzePreview(file, 3600), false);
 assert.equal(exports.canAnalyzePreview(file, Infinity), false);
 assert.equal(await exports.localPreviewWaveform(file, () => false), undefined);
 const results = await Promise.all([1,2].map(() => exports.localPreviewWaveform(file, () => true)));
 assert.equal(decodes, 1);
 assert.equal(results[0].waveform, wave);
 assert.equal(results[1], results[0]);
 console.log('PASS duration and memory limits, cancellation and shared preview decode');
}

// Drive the real hook with a deterministic timer and two independent consumers.
{
 const calls=[],timers=new Set(),exports={};
 let now=0,throttle=false,coarse=true,overview=false;
 const tick=async ms=>{
   await new Promise(resolve=>setImmediate(resolve));
   now+=ms;
   for(const t of [...timers])if(t.at<=now){timers.delete(t);t.fn();}
   await new Promise(resolve=>setImmediate(resolve));
 };
 let drawn=null;
 const react={useState:v=>v===null?[drawn,change=>{drawn=typeof change==='function'?change(drawn):change;}]:[v,()=>{}],useEffect:fn=>{react.cleanup=fn();}};
 const browser={matchMedia:()=>({matches:coarse}),clearTimeout:t=>timers.delete(t),
   setTimeout(fn,ms){const t={fn,at:now+ms};timers.add(t);return t;}};
 const fetch=async(url,{signal,priority})=>{
   calls.push({url,signal,priority});
   if(throttle)return new Response(null,{status:429,headers:{'Retry-After':'2'}});
   if(overview)return new Response(new ArrayBuffer(512*16),{headers:{'X-Waveform-Overview':'1','Retry-After':'60'}});
   const bins=Number(url.split('=')[1]);
   return new Response(new ArrayBuffer(bins*16));
 };
 const code=ts.transpileModule(readFileSync('site/components/use-waveform-peaks.ts','utf8'),{
   compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}
 }).outputText;
 vm.runInNewContext(code,{exports,fetch,window:browser,navigator:{deviceMemory:8},AbortController,
   Date:{now:()=>now,parse:Date.parse},require:name=>name==='react'?react:{waveformRecordingId,decodePeakLevel}});
 function show(id,bins=512){
   exports.useWaveformPeaks('/api/listening-audio/'+id,bins);
   return react.cleanup;
 }
 const skip=show('skip');await tick(100);skip();await tick(50);
 assert.equal(calls.length,0);
 const one=show('shared',4096),two=show('shared');
 await tick(150);one();two();
 assert.equal(calls.length,1);
 assert.equal(calls[0].priority,'low');
 for(const id of ['a','b','c','d','shared']){const stop=show(id);await tick(150);stop();}
 assert.equal(calls.length,5,'revisit uses higher-resolution detail after four other songs');
 throttle=true;
 const leaving=show('limited');await tick(150);leaving();
 const current=show('current');await tick(1999);
 assert.equal(calls.length,6,'cooldown survives switching songs');
 throttle=false;await tick(1);current();
 assert.match(calls.at(-1).url,/current\?bins/);
 throttle=true;
 const retry=show('retry');await tick(150);await tick(2000);await tick(3000);retry();
 assert.equal(calls.length,9,'only one automatic retry after repeated throttling');
 throttle=false;
 for(const id of ['large1','large2','large3','large1']){const stop=show(id,131072);await tick(150);stop();}
 assert.equal(calls.length,13,'coarse pointer cache holds only two 2 MiB arrays');
 coarse=false;
 for(const id of ['large4','large5','large1']){const stop=show(id,131072);await tick(150);stop();}
 assert.equal(calls.length,15,'desktop budget retains larger details');
 const low=show('pressure',2048);await tick(150);low();
 overview=true;
 const zoomIn=show('pressure',8192);await tick(150);
 assert.equal(drawn.bins,2048,'zoom keeps already displayed detail during pressure');
 overview=false;await tick(59999);assert.equal(calls.length,17);
 await tick(1);assert.equal(calls.length,18,'limited overview is not cached as full resolution');zoomIn();
 console.log('PASS waveform debounce, shared requests, memory limits, resolution reuse and bounded retries');
}
