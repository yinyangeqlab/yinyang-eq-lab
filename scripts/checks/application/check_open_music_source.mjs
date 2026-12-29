import vm from 'node:vm';import assert from 'node:assert/strict';import ts from 'typescript';
import { pageSource } from '../page-source.mjs';
const source=pageSource('site/components/music-panel.tsx'),ast=ts.createSourceFile('music-panel.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),functions=[];
function visit(node){if(ts.isFunctionDeclaration(node)&&['clearMusicSource','changeOpenMusicSource'].includes(node.name?.text))functions.push(node.getText(ast));ts.forEachChild(node,visit)}visit(ast);assert.equal(functions.length,2);
function fixture(mode){const state={openMusicSource:mode,openMusicSourceRef:{current:mode},samplesRef:{current:['local-file']},sourceKindRef:{current:'curated'},candidateUrlRef:{current:'pool-id'},measuredLufsRef:{current:-16},curatedFetchRef:{current:5},sourceSerialRef:{current:8},folderSerialRef:{current:0},hashSerialRef:{current:9},urlRef:{current:'blob:fixture'},pair:['a','b'],completedAnswers:['saved'],stops:0,loads:0,resets:0,cancels:0,requests:[],revoked:[]};state.audioRef={current:{pause(){state.stops++},removeAttribute(){},load(){state.loads++}}};state.cancelPassage=()=>state.cancels++;state.resetHeard=()=>state.resets++;state.URL={revokeObjectURL:value=>state.revoked.push(value)};state.chooseRandomSample=(...args)=>state.requests.push(args);
for(const key of ['Meta','BitrateDetails','Duration','PassageOverride','LoopSection','Position','CandidateUrl','MusicVoteMessage','File','Analysis','CuratedPreview','Hashing','SourceError','WaveformZoom','WaveformFocus','LoudnessStatus','OpenMusicSource','SampleChoice','Samples','SampleStatus','ChooserOpen','SongPeaks'])state['set'+key]=value=>state[key[0].toLowerCase()+key.slice(1)]=value;
state.clearedScans=0;
state.engine={current:{headroom:{clear(){state.clearedScans++}}}};
state.markPlaybackStopped=()=>{};vm.createContext(state);vm.runInContext(ts.transpileModule(functions.join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,state);return state;}
const own=fixture('pool');own.loopSection=true;own.changeOpenMusicSource('own');assert.equal(own.loopSection,false);assert.equal(own.stops,1);assert.equal(own.resets,1);assert.equal(own.file,null);assert.equal(own.candidateUrl,null);assert.equal(own.sourceKindRef.current,null);assert.equal(own.openMusicSource,'own');assert.equal(own.requests.length,0);assert.equal(own.curatedFetchRef.current,6);assert.equal(own.hashSerialRef.current,10);assert.equal(own.completedAnswers[0],'saved');assert.equal(own.pair[0],'a');
const pool=fixture('own');pool.changeOpenMusicSource('pool');assert.equal(pool.openMusicSource,'pool');assert.equal(pool.samplesRef.current.length,0);assert.equal(pool.requests.length,1);assert.equal(pool.requests[0][0],'random');assert.equal(pool.requests[0].length,1,'source change must not autoplay');assert.equal(pool.stops,1);
const same=fixture('pool');same.changeOpenMusicSource('pool');assert.equal(same.stops,0);assert.equal(same.requests.length,0);
assert.deepEqual([own.clearedScans,pool.clearedScans,same.clearedScans],[1,1,0],'only a source change cancels the previous scan and releases its decoded audio');
console.log('PASS Open music source: stale file/evidence cleared, pool ignores prior folder, no autoplay, current targets and completed answers preserved, same-source no-op.');

// Exercise the actual sampler's empty-local guard, not a duplicate source model.
const sampler=[];
function findSampler(node){if(ts.isFunctionDeclaration(node)&&node.name?.text==='chooseRandomSample')sampler.push(node.getText(ast));ts.forEachChild(node,findSampler)}findSampler(ast);
assert.equal(sampler.length,1);
let error='',chosen=null;
const local={testModeRef:{current:'open'},openMusicSourceRef:{current:'own'},samplesRef:{current:[]},sampleChoice:'random',beforePlayback:undefined,setSourceError:value=>error=value,setChooserOpen:()=>{}};
vm.createContext(local);vm.runInContext(ts.transpileModule(sampler[0],{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,local);
assert.equal(await local.chooseRandomSample('random',true),false);assert.match(error,/your device/);assert.equal(local.openMusicSourceRef.current,'own');
local.samplesRef.current=[{name:'synthetic-stereo.wav'}];local.sampleIndexRef={current:-1};local.chooseFile=(...args)=>{chosen=args;};local.setSampleStatus=()=>{};
assert.equal(await local.chooseRandomSample('random',false),true);assert.equal(chosen[0].name,'synthetic-stereo.wav');assert.equal(chosen[4],false);
console.log('PASS empty local source never silently loads the pool; a selected local folder still samples normally.');

let emptyPicker=false;
const emptyPool={levelMatchPassage:false,testModeRef:{current:'blind'},openMusicSourceRef:{current:'pool'},sampleChoice:'random',samplesRef:{current:[]},beforePlayback:undefined,curatedFetchRef:{current:0},sourceSerialRef:{current:0},hashSerialRef:{current:0},excludedRecordingIdsRef:{current:[]},includedRecordingIdsRef:{current:[]},curatedQueueRef:{current:[]},curatedMusic:[{url:'synthetic-track'}],fixedReferenceProtocol:false,musicVotesReadyRef:{current:true},musicChoicesRef:{current:{}},rememberedMusicChoices:()=>({}),withoutOwnDownvotes:(tracks,choices)=>{const kept=tracks.filter(track=>choices[track.url]!=='pass');return kept.length?kept:[...tracks];},setSourceError(){},setChooserOpen:value=>emptyPicker=value};
vm.createContext(emptyPool);vm.runInContext(ts.transpileModule(sampler[0],{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,emptyPool);
assert.equal(await emptyPool.chooseRandomSample('random',false),false);assert.equal(emptyPicker,true);
assert.equal(emptyPool.sourceSerialRef.current,0,'a rejected song selection leaves the current source and guard intact');
console.log('PASS an empty eligible playlist reopens the chooser without loading or silently selecting a different song.');
