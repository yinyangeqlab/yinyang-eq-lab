import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {createRequire} from 'node:module';
import {renderToStaticMarkup} from 'react-dom/server';
import {intervalStats, selectedPassageIntervals, selectedPassageProgress} from '../../../site/lib/listening.ts';
import { pageSource } from '../page-source.mjs';

// Execute the player's real timing handlers with controlled media time. No wall
// clock or checkbox state is needed to measure selected source coverage.
const {earSetupCode,readEarSetup}=await import('../../../site/lib/ear-setup.ts');
const source=pageSource('site/components/music-panel.tsx');
const ast=ts.createSourceFile('panel.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),handlers=new Map();
function visit(node){if(ts.isFunctionDeclaration(node)&&node.name)handlers.set(node.name.text,node.getText(ast));ts.forEachChild(node,visit);}visit(ast);
const names=['closeInterval','startInterval','snapshotIntervals','heardNow','resetHeard','noteSetup'];
const code=ts.transpileModule(names.map(name=>handlers.get(name)).join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
function harness(required,freeListening=false){
  const state={required,freeListening,levelMatchPassage:false,matchedPlayback:{current:{enabled:false,volume:1}},volume:1,document:{visibilityState:'visible'},intervalStats,selectedPassageIntervals,selectedPassageProgress,engine:{current:{context:{state:'running'}}},
    audioRef:{current:{paused:false,seeking:false,currentTime:0,playbackRate:1}},
    intervalsRef:{current:[]},activeRef:{current:null},sideRef:{current:0},heardRef:{current:[0,0]},
    lastPlaybackPosition:{current:0},passageRunRef:{current:null},heardSetup:{current:''},earSetupCode,readEarSetup,passageRef:{current:{start:10,end:15}},
    onHeardRef:{current:value=>state.display=[...value]},cancelPassage(){},setPassageDone(){}};
  const context=vm.createContext(state);
  vm.runInContext(code,context);
  return {state,audio:state.audioRef.current,run:expression=>{const value=vm.runInContext(expression,context);return value===undefined?undefined:JSON.parse(JSON.stringify(value));}};
}
{
 const h=harness(false);h.state.engine.current.context.state='interrupted';h.audio.currentTime=10;h.run('startInterval()');h.audio.currentTime=12;
 assert.deepEqual(h.run('heardNow()'),[0,0],'A moving native media clock cannot earn listening credit while the context is interrupted');
 h.state.engine.current.context.state='running';h.run('startInterval()');h.audio.currentTime=14;
 assert.deepEqual(h.run('heardNow()'),[2,0],'Listening credit starts at the actual resumed media position');
}
for(const required of [false,true]){
  const h=harness(required);
  h.run('startInterval()');
  h.audio.currentTime=9;
  assert.deepEqual(h.run('heardNow()'),[0,0],'Audio before selection gets no credit');
  h.audio.currentTime=12;
  assert.deepEqual(h.run('heardNow()'),[2,0],'Only intersection with the green selection counts');
  h.audio.currentTime=30;
  assert.deepEqual(h.run('heardNow()'),[5,0],'Playback beyond selection cannot exceed five seconds');
  h.run('closeInterval()');
  assert.deepEqual(h.run('snapshotIntervals()'),[{side:0,start:10,end:15,rate:1}]);
  assert.deepEqual(h.state.display,[5,0]);
  // The active media position is unchanged while buffering: polling adds nothing.
  h.state.sideRef.current=1;h.audio.currentTime=10;h.run('startInterval()');h.audio.currentTime=11;
  for(let i=0;i<100;i++)assert.deepEqual(h.run('heardNow()'),[5,1]);
  h.run('closeInterval()');
  // Replaying the same one-second fragment does not manufacture five-second coverage.
  for(let i=0;i<8;i++){h.audio.currentTime=10;h.run('startInterval()');h.audio.currentTime=11;h.run('closeInterval()');}
  assert.deepEqual(h.run('heardNow()'),[5,1]);
  // A seek must not earn the skipped audio, including a poll before onSeeking closes it.
  h.audio.currentTime=11;h.run('startInterval()');h.audio.seeking=true;h.audio.currentTime=40;
  assert.deepEqual(h.run('heardNow()'),[5,1]);
  h.run('closeInterval(lastPlaybackPosition.current)');h.audio.seeking=false;h.run('startInterval()');h.audio.currentTime=45;
  assert.deepEqual(h.run('heardNow()'),[5,1]);h.run('closeInterval()');
  // Finish the unheard part, then keep playing past it on B.
  h.audio.currentTime=11;h.run('startInterval()');h.audio.currentTime=25;h.run('closeInterval()');
  assert.deepEqual(h.run('heardNow()'),[5,5]);
  assert.equal(h.run('intervalStats(snapshotIntervals()).overlapSeconds'),5);
  // Moving the green region recalculates coverage; the old region never qualifies it.
  h.state.passageRef.current={start:50,end:55};
  assert.deepEqual(h.run('heardNow()'),[0,0]);
  assert.equal(h.run('intervalStats(snapshotIntervals()).overlapSeconds'),0);
  h.state.passageRef.current={start:13,end:18};
  assert.deepEqual(h.run('heardNow()'),[5,5],'Already heard portions of the new selection remain valid');
  h.state.passageRef.current=null;
  assert.deepEqual(h.run('heardNow()'),[0,0]);
  h.run('resetHeard()');assert.deepEqual(h.run('intervalsRef.current'),[]);assert.deepEqual(h.state.display,[0,0]);
}
{
 const h=harness(false,true);
 h.run('startInterval()');h.audio.currentTime=2;h.run('closeInterval()');
 h.state.sideRef.current=1;h.run('startInterval()');h.audio.currentTime=3;
 assert.deepEqual(h.run('heardNow()'),[0,0],'Selected-passage meters still exclude playback outside the selection');
 assert.deepEqual(h.run('snapshotIntervals(true)'),[
   {side:0,start:0,end:2,rate:1},
   {side:1,start:2,end:3,rate:1},
 ],'Free listening credits both versions outside the selected passage');
}
{
 const h=harness(true);
 h.state.levelMatchPassage=true;
 h.state.matchedPlayback.current={enabled:true,volume:1};
 h.audio.currentTime=10;h.run("startInterval()");h.audio.currentTime=12;
 assert.deepEqual(h.run("heardNow()"),[0,0],"A ranked round without a level match earns no listening credit");
 h.state.matchedPlayback.current.match={start:10,end:15};
 h.state.document.visibilityState="hidden";h.state.passageRunRef.current={pendingStart:true,range:{start:10,end:15}};
 h.run("startInterval()");h.audio.currentTime=13;
 h.state.document.visibilityState="visible";h.run("startInterval()");h.audio.currentTime=15;
 assert.deepEqual(h.run("heardNow()"),[2,0],"Ranked playback before audibility is not silently credited");
}
// Longer Personal selections still have a five-second meter, but matched source
// overlap is evaluated within that selection, never elsewhere in the song.
const long=[{side:0,start:10,end:15,rate:1},{side:1,start:15,end:20,rate:1}];
assert.deepEqual(selectedPassageProgress(selectedPassageIntervals(long,{start:10,end:20})),[5,5]);
assert.equal(intervalStats(selectedPassageIntervals(long,{start:10,end:20})).overlapSeconds,0);
assert.deepEqual(selectedPassageIntervals(long,{start:NaN,end:20}),[]);
console.log('PASS real player handlers: selected-only timing, five-second cap, both requirement states, stalls, repeats, seeks, selection changes, resets, and matched overlap');

const require=createRequire(import.meta.url),fixtureModule={exports:{}};
const choices=await import('../../../site/lib/data-choices.ts');
const meterSource=ts.transpileModule(readFileSync('site/components/matched-passage-control.tsx','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
vm.runInNewContext(meterSource,{module:fixtureModule,exports:fixtureModule.exports,require:name=>name.endsWith('.css')?{}:name==='@/lib/data-choices'?choices:require(name)});
for(const required of [false,true])for(const [seconds,shown] of [[-1,'0.0'],[0,'0.0'],[2.35,'2.3'],[4.999,'4.9'],[5,'5.0'],[12,'5.0'],[NaN,'0.0']]){
 const markup=renderToStaticMarkup(fixtureModule.exports.MatchedPassageMeter({side:'A',seconds,required,qualified:false}));
 assert.ok(markup.includes(`${shown} / 5 sec`),markup);
 assert.match(markup,/A listening time in selected passage/);
}
console.log('PASS rendered counters in both states: bounded values and no premature rounding to 5.0 seconds');
