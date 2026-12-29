const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),assert=require('node:assert/strict');
const m={exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('site/lib/listening-audio.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:m,exports:m.exports,Request,Response,Headers,ReadableStream,TransformStream,URL});
const {serveListeningAudio}=m.exports;
const bytes=Buffer.from(Array.from({length:103},(_,i)=>i)),sizes=[30,40,33];let offset=0;
const parts=new Map(sizes.map((size,i)=>{const data=bytes.subarray(offset,offset+size);offset+=size;return ['/part'+i,data]}));
const asset={bytes:103,sha256:'verified-source-hash',mime:'audio/wav',parts:sizes.map((bytes,i)=>({path:'/part'+i,bytes}))};let fetches=0;
const binding={fetch:async request=>{fetches++;return new Response(parts.get(new URL(request.url).pathname))}};
const request=(headers={},method='GET')=>new Request('https://example.test/api/listening-audio/song',{headers,method});
(async()=>{
 const billed=[];
 const refuse=async n=>{billed.push(n);return new Response(null,{status:429});};
 for(const [headers,method,status] of [[{},'HEAD',200],[{Range:'bytes=300-'},'GET',416],[{Range:'bytes=-9'},'GET',429],[{Range:'bytes=5-12'},'GET',429],[{Range:'bytes=0-1','If-Range':'other'},'GET',429]]){
   assert.equal((await serveListeningAudio(request(headers,method),asset,binding,refuse)).status,status);
 }
 assert.deepEqual(billed,[9,8,103]);assert.equal(fetches,0);
 await serveListeningAudio(request({Range:'bytes=500-','Sec-Fetch-Dest':'audio'}),{...asset,bytes:80*1024*1024},binding,refuse);
 assert.equal(billed.at(-1),4*1024*1024);
 assert.equal(fetches,0);
 let r=await serveListeningAudio(request({},'HEAD'),asset,binding);assert.equal(r.status,200);assert.equal(r.headers.get('content-length'),'103');assert.equal(fetches,0);assert.equal(r.headers.get('cache-control'),'private, no-store');
 r=await serveListeningAudio(request(),asset,binding);assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes);
 for(const [range,start,end] of [['bytes=0-9',0,9],['bytes=28-33',28,33],['bytes=29-71',29,71],['bytes=-6',97,102],['bytes=100-',100,102],['bytes=0-999',0,102]]){
  const before=fetches;r=await serveListeningAudio(request({Range:range}),asset,binding);assert.equal(r.status,206);assert.equal(r.headers.get('content-range'),`bytes ${start}-${end}/103`);assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes.subarray(start,end+1));if(range==='bytes=0-9')assert.equal(fetches-before,1);
 }
 // Exercise asset stores that honor Range, as well as the 200 fallback above.
 const ranged={fetch:async request=>{const data=parts.get(new URL(request.url).pathname),[a,b]=request.headers.get('Range').slice(6).split('-').map(Number);return new Response(data.subarray(a,b+1),{status:206,headers:{'Content-Range':`bytes ${a}-${b}/${data.length}`}})}};
 r=await serveListeningAudio(request({Range:'bytes=29-71'}),asset,ranged);assert.equal(r.status,206);assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes.subarray(29,72));
 for(const range of ['bytes=103-','bytes=50-10','bytes=0-1,4-5','bytes=-0','bytes=','bytes=9999999999999999999999-'])assert.equal((await serveListeningAudio(request({Range:range}),asset,binding)).status,416);
 for(const [tag,status] of [['"other"',200],['"verified-source-hash"',206]]){r=await serveListeningAudio(request({Range:'bytes=0-1','If-Range':tag}),asset,binding);assert.equal(r.status,status);assert.deepEqual(Buffer.from(await r.arrayBuffer()),status===200?bytes:bytes.subarray(0,2));}
 // Synthetic parts model a large leading ID3 tag, then a range spanning
 // the end of the first stored part. Only the requested payload is billed.
 const manifest=JSON.parse(fs.readFileSync('site/data/listening-pool-audio-manifest.json','utf8'));
 const [hash,payload]=Object.values(manifest).map(a=>[a.sha256,m.exports.listenMp3(a.sha256)]).find(([,p])=>p);
 const mp3={...asset,sha256:hash,mime:'audio/mpeg',bytes:payload.offset+bytes.length,
   parts:asset.parts.map((p,i)=>({...p,bytes:p.bytes+(i===0?payload.offset:0)}))};
 const compact=(headers={},method='GET')=>new Request(m.exports.listenStreamUrl(request().url,hash),{method,headers});
 const tag='"'+payload.sha256+'"';
 r=await serveListeningAudio(compact({},'HEAD'),mp3,binding);
 assert.equal(r.headers.get('etag'),tag);assert.equal(r.headers.get('content-length'),'103');
 assert.equal(r.headers.get('x-listening-content-length'),'103');
 r=await serveListeningAudio(request({},'HEAD'),mp3,binding);
 assert.equal(r.headers.get('etag'),'"'+hash+'"');assert.equal(+r.headers.get('content-length'),mp3.bytes);
 const prior=fetches;
 assert.equal((await serveListeningAudio(compact({Range:'bytes=103-'}),mp3,binding)).status,416);
 assert.equal((await serveListeningAudio(compact({Range:'bytes=20-50'}),mp3,binding,refuse)).status,429);
 assert.equal(fetches,prior);assert.equal(billed.at(-1),31);
 parts.set('/part0',Buffer.concat([Buffer.alloc(payload.offset,0xff),parts.get('/part0')]));
 for(const store of [binding,ranged]){
   for(const [range,start,end] of [['bytes=0-2',0,2],['bytes=25-76',25,76],['bytes=-9',94,102]]){
     r=await serveListeningAudio(compact({Range:range,'If-Range':tag}),mp3,store);
     assert.equal(r.status,206);assert.equal(r.headers.get('content-range'),`bytes ${start}-${end}/103`);
     assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes.subarray(start,end+1));
   }
   r=await serveListeningAudio(compact({Range:'bytes=0-1','If-Range':'"'+hash+'"'}),mp3,store);
   assert.equal(r.status,200);assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes);
 }
 console.log('Private audio passed: originals, audio-only MP3, billing, HEAD, cross-part ranges, ETag and invalid ranges.');
})().catch(error=>{console.error(error);process.exitCode=1});
