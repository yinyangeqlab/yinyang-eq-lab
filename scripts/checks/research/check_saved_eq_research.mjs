// EQs saved to My Collection: what is copied for research, for whom, and what never leaves the browser. Synthetic data only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const store=new Map(),localStorage={getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,value)};
const load=(file,deps={},extra={})=>{const mod={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{module:mod,exports:mod.exports,require:id=>{if(id in deps)return deps[id];throw Error(`${file}: ${id}`);},localStorage,crypto,Response,Request,URL,...extra});return mod.exports;};
const same=(a,b,why)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),b,why);
let checks=0;const check=async(name,run)=>{await run();checks++;};
const notice=load('site/lib/saved-eq-notice.ts'),fitters=load('site/lib/fitter-settings.ts'),preset=load('site/lib/peq-preset.ts',new Proxy({},{has:()=>true,get:()=>({})}));
const records=load('site/lib/saved-eq-record.ts',{'@/lib/fitter-settings':fitters,'@/lib/peq-preset':preset});
const FROM=notice.SAVED_EQ_AGREEMENT_FROM;
const record={from:'quick',start:{mode:'target',targetId:'public'},headphone:'Synthetic One',fitter:{method:'joint',bands:10,engineVersion:'x1'},filters:[{type:'PK',hz:100,gain:3,q:1},{type:'HSC',hz:8000,gain:-2,q:.7}],preamp:-4.5,sampleRate:48000,settings:{bass:2},curve:[[20,0],[20000,1]]};
let who,admin;const written=[];
const route=load('site/app/api/preference-exports/route.ts',{
  'cloudflare:workers':{env:{DB:{prepare:sql=>({bind:id=>({first:async()=>{assert.match(sql,/status='approved'/);return id==='public'?{name:'Approved name',creator:'Maker'}:null;}})})}}},
  '@/lib/submission-ownership':{submissionContext:async()=>{if(admin||!who.submissionsEnabled)throw Object.assign(Error('no'),{status:403});return {...who,record:id=>({owner:id})};}},
  '@/lib/autoeq-target-sources':{isSourceAutoEqTarget:id=>id==='autoeq'},
  '@/db':{getDb:()=>({insert:()=>({values:row=>row}),batch:async rows=>written.push(rows)})},'@/db/schema':{preferenceExports:{}},
  '@/lib/fitter-settings':fitters,'@/lib/saved-eq-notice':notice,'@/lib/saved-eq-record':records,
  '@/lib/request-json':{readJsonObject:request=>request.json(),requestInputResponse:error=>error.status?Response.json({},{status:error.status}):null}});
const post=async body=>{written.length=0;return (await route.POST(new Request('https://fixture.test/api/preference-exports',{method:'POST',body:JSON.stringify({exportKind:'saved-eq',noticeVersion:notice.SAVED_EQ_NOTICE_VERSION,acknowledged:false,record,...body})}))).status;};
await check('A covered listener’s save is stored once with its owner, under the approved target name',async()=>{
  who={submissionsEnabled:true,agreedAt:FROM};admin=false;
  assert.equal(await post(),201);assert.equal(written.length,1);const [row,owner]=written[0];
  same([row.exportKind,row.targetName,row.targetCreator,row.measurementName,row.method,row.bands],['saved-eq','Approved name','Maker','Synthetic One','joint',10]);
  assert.equal(owner.owner,row.id);same(JSON.parse(row.filters),record.filters);assert.match(row.contents,/^Preamp: -4\.50 dB\nFilter 1: ON PK Fc 100 Hz Gain 3 dB Q 1\nFilter 2: ON HSC/);
  assert.equal(JSON.parse(row.settings).noticeVersion,notice.SAVED_EQ_NOTICE_VERSION);
  assert.equal(await post({record:{...record,start:{mode:'stock'},fitter:null,name:'My private name',channelMatch:{left:[1]}}}),201);
  assert.equal(written[0][0].targetName,'Headphones as they are');assert.equal(written[0][0].method,null);assert.doesNotMatch(JSON.stringify(written[0]),/private name|channelMatch/,'unlisted fields are dropped');
});
await check('An earlier agreement needs the one-time yes; no agreement, admin and test accounts are refused',async()=>{
  for(const agreedAt of [FROM-1,0,null]){who={submissionsEnabled:true,agreedAt};assert.equal(await post(),403);assert.equal(written.length,0);assert.equal(await post({acknowledged:true}),201);assert.equal(await post({acknowledged:'yes'}),403);}
  who={submissionsEnabled:false,agreedAt:FROM};assert.equal(await post({acknowledged:true}),403);
  who={submissionsEnabled:true,agreedAt:FROM};admin=true;assert.equal(await post({acknowledged:true}),403);admin=false;assert.equal(written.length,0);
});
await check('Targets that are not public, old pages and malformed EQs are refused',async()=>{
  for(const targetId of ['private','autoeq','imported:1',''])assert.equal(await post({record:{...record,start:{mode:'target',targetId}}}),400,targetId);
  assert.equal(await post({noticeVersion:'old'}),400);
  for(const bad of [null,[],{...record,filters:[]},{...record,filters:Array(41).fill(record.filters[0])},{...record,filters:[{type:'PK',hz:100,gain:40,q:1}]},{...record,filters:[{type:'AP',hz:100,gain:1,q:1}]},{...record,curve:[[20,0]]},{...record,preamp:3},{...record,from:'guided'},{...record,settings:{x:'y'.repeat(2001)}},{...record,fitter:{method:'made-up',bands:10}}]){assert.equal(await post({record:bad}),400,JSON.stringify(bad)?.slice(0,80));assert.equal(written.length,0);}
});
const visit=(me,fail=false)=>{
  let slot=0;const slots=[],sent=[],jsx=(type,props)=>({type,props});
  const react={useRef:value=>(slots[slot]??={current:value},slots[slot++]),useState:first=>{const at=slot++;slots[at]??={value:first};return [slots[at].value,next=>{slots[at].value=next;}];}};
  const mod=load('site/app/preference-tuning/saved-eq-sharing.tsx',{react,'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},'@/components/kit':{Sheet:'Sheet',Button:'Button'},'@/components/use-consent-prompt':{savedChoices:async()=>me},'@/lib/saved-eq-notice':notice},
    {fetch:async(url,init)=>{sent.push(JSON.parse(init.body));if(fail)throw Error('offline');return Response.json({});}});
  const draw=()=>{slot=0;return mod.useSavedEqSharing();};
  return {sent,draw,save:value=>draw().share(value),press:label=>draw().dialog.props.actions.props.children.find(button=>button.props.children===label).props.onClick()};
};
await check('Earlier participants are asked once after a save, and only a yes sends what they saved',async()=>{
  const me={submissionsEnabled:true,agreedAt:1000};
  store.clear();const no=visit(me);await no.save(record);assert.ok(no.draw().dialog);assert.equal(no.sent.length,0);no.press('Not now');assert.equal(no.draw().dialog,null);await no.save(record);assert.equal(no.draw().dialog,null,'asked once');assert.equal(no.sent.length,0);
  store.clear();const yes=visit(me);await yes.save(record);await yes.save({...record,from:'advanced'});yes.press('Agree');assert.equal(yes.sent.length,2,'both saves made while it was open');assert.ok(yes.sent.every(body=>body.acknowledged===true&&body.exportKind==='saved-eq'));await yes.save(record);assert.equal(yes.sent.length,3);
  const later=visit({...me,agreedAt:2000});await later.save(record);assert.ok(later.draw().dialog,'another agreement does not inherit the yes');
});
await check('Nothing is asked or sent for private EQs or people who do not take part, and a failed copy stays quiet',async()=>{
  store.clear();const covered={submissionsEnabled:true,agreedAt:FROM};
  for(const [me,value] of [[covered,null],[null,record],[{},record],[{...covered,submissionsEnabled:false},record],[{...covered,sharedAdmin:true},record],[{...covered,testOnly:true},record]]){const page=visit(me);await page.save(value);assert.equal(page.sent.length,0);assert.equal(page.draw().dialog,null);}
  const down=visit(covered,true);await down.save(record);assert.equal(down.sent.length,1);assert.equal(down.sent[0].acknowledged,false);
});
await check('The page copies an EQ only after it is saved, and only for a public target',()=>{
  const editor=readFileSync('site/app/preference-tuning/editor.tsx','utf8');
  assert.match(editor,/if \(soundMode !== "stock" && \(!base\?\.id \|\| !isPublic\(base\.id\)\)\) return null;/);assert.match(editor,/const isPublic = \(id: string\) => !isSourceAutoEqTarget\(id\) && \(id === "flat" \|\| approvedTargets\.current\.some/);
  assert.match(editor,/if \(!recorded\) void savedEqSharing/);const quick=readFileSync('site/app/preference-tuning/quick-autoeq.tsx','utf8');assert.match(quick,/hasDownloaded\(!qudelix && !!eq\.recorded\)/);assert.match(quick,/onSave\(saveFit, downloaded && got\.recorded\)/,'a recorded download is not copied a second time');
  for(const [save,share] of [['saveLibraryEq({ id: crypto.randomUUID(), name, fitter:','savedEqRecord(variant, variant)'],['saveLibraryEq(eq, { refuseIfFull: true })','savedEqRecord(eq))']]){const at=editor.indexOf(save);assert.ok(at>0&&editor.indexOf(share,at)>at,save);}
});
await check('The agreement and the privacy page name saved EQs',()=>{
  const privacy=readFileSync('site/app/privacy/page.tsx','utf8'),box=readFileSync('site/components/comparison-data-settings.tsx','utf8');
  assert.match(box,/EQs you save to My Collection/);assert.match(box,/\{SAVED_EQ_NOTICE\}/);assert.match(privacy,/id="privacy-saved-eqs"/);assert.match(privacy,/SAVED_EQ_AGREEMENT_FROM/);
  for(const text of [/its filters and preamp/,/the public target it was made for/,/nothing is sent/,/Your headphone measurement, Channel Match, music and the name of the EQ are not sent/,/delete it in My Data/])assert.match(notice.SAVED_EQ_NOTICE,text);
});
console.log(`${checks} saved EQ research checks passed.`);
