// Fixes for what the local real-session test of Listen found (docs/reviews/2026-12-08-listen-real-session-test.md):
// the Blind ballot stayed locked after A and B were each played through with their own buttons, the one-time
// Personal question was asked right after the full data choices form had been saved, the headphone type switch
// showed a stray shape inside Listen sheets, and page text showed through the top bar.
// Source and synthetic values only; no network, account or production data.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function load(file,globals={}){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:()=>({}),...globals});return exports;}

// 1. A 5-second passage heard in full must count as 5 seconds on each side.
const listening=load('site/lib/listening.ts');
const passage={start:39.417,end:44.417};
// What the browser reports: the first position after the seek is a few milliseconds past the passage start.
const late=[{side:0,start:39.425,end:44.417,rate:1},{side:1,start:39.426,end:44.417,rate:1}];
assert.ok(listening.selectedPassageProgress(listening.selectedPassageIntervals(late,passage)).every(seconds=>seconds<5),'the fixture reproduces the shortfall');
const counted=late.map(row=>({...row,start:passage.start}));
assert.deepEqual([...listening.selectedPassageProgress(listening.selectedPassageIntervals(counted,passage))],[5,5]);
assert.equal(listening.intervalStats(listening.selectedPassageIntervals(counted,passage)).overlapSeconds,5);
const engine=readFileSync('site/components/use-music-engine.tsx','utf8');
const slack=Number(/export const PASSAGE_START_SLACK = ([\d.]+);/.exec(engine)?.[1]);
assert.ok(slack>0&&slack<=.1,'only the seek-to-first-position gap is counted, not real listening time');
const startInterval=engine.slice(engine.indexOf('function startInterval()'),engine.indexOf('useEffect',engine.indexOf('function startInterval()')));
assert.match(startInterval,/const fromPassageStart = !run && levelMatchPassage && !!passage && audio\.currentTime >= passage\.start && audio\.currentTime - passage\.start <= PASSAGE_START_SLACK;/);
assert.match(startInterval,/const start = run\?\.pendingStart \? run\.range\.start : fromPassageStart \? passage\.start : audio\.currentTime;/);
// Nothing is counted while playback is silent, hidden, paused, seeking or before the EQ is ready: those returns come first.
assert.ok(startInterval.indexOf('fitReady === false')<startInterval.indexOf('fromPassageStart')&&startInterval.indexOf('audio.paused || audio.seeking')<startInterval.indexOf('fromPassageStart'));

// 2. Saving the full data choices form answers the Personal question, so Listen does not ask it again.
const choices=load('site/lib/participation-choices.ts');
assert.equal(choices.PERSONAL_SHARE_ASKED,'yinyang-personal-share-asked');
const editor=readFileSync('site/components/data-choices-editor.tsx','utf8');
const saved=editor.indexOf("if(!response.ok)throw Error(result.error||'Your choices were not saved.');"),marked=editor.indexOf("if(returning&&participating){try{localStorage.setItem(PERSONAL_SHARE_ASKED,'1');}catch{");
assert.ok(saved>0&&marked>saved,'marked only after the save succeeded, and only for a listener who had already agreed');
assert.ok(editor.indexOf('if(response.status===409)')<saved,'a refused stale save marks nothing');
const sheet=readFileSync('site/components/consent-sheet.tsx','utf8');
assert.match(sheet,/localStorage\.getItem\(PERSONAL_SHARE_ASKED\) !== "1"/);
assert.match(sheet,/localStorage\.setItem\(PERSONAL_SHARE_ASKED, "1"\)/);
assert.ok(!/"yinyang-personal-share-asked"/.test(sheet)&&!/yinyang-personal-share-asked/.test(editor),'one definition of the key');

// 3. Inside Listen sheets the old overlay shape is hidden and the chosen type is marked on its button.
const css=readFileSync('site/components/listen/listen.css','utf8');
assert.match(css,/\.yy-legacy \.headphone-type-active-shape \{ display: none; \}/);
assert.match(css,/\.yy-legacy \.headphone-type-switch button\[aria-pressed="true"\] \{[^}]*background:/);
assert.match(css,/\.yy-legacy \.headphone-type-switch button:focus-visible \{[^}]*var\(--yy-focus\)/);
const picker=readFileSync('site/components/headphone-picker.tsx','utf8');
assert.match(picker,/data-headphone-type="ie"[^>]*aria-pressed=\{headphoneType === "ie"\}/);assert.match(picker,/data-headphone-type="oe"[^>]*aria-pressed=\{headphoneType === "oe"\}/);

// 4. The sticky top bar is solid, so text scrolling under it cannot be read through it.
const bar=/\.yy-bar \{[^}]*\}/.exec(readFileSync('site/components/app-shell.css','utf8'))?.[0]??'';
assert.match(bar,/position: sticky; top: 0;/);assert.match(bar,/background: var\(--yy-bg\);/);
assert.ok(!/transparent|backdrop-filter|rgba?\(|\/ ?0?\.\d/.test(bar.replace(/\/\*[\s\S]*?\*\//g,'')),'no see-through top bar');
console.log('Listen test fixes: passage start counting, Personal question after a saved form, headphone type switch and top bar passed.');
