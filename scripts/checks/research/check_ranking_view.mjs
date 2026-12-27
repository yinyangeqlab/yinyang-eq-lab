import {searchRows} from '../../../site/lib/search.ts';
import * as scoring from '../../../site/lib/preference-ranking.ts';
import {approvedEqModels} from '../../../site/data/approved-eq-models.ts';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import {renderToStaticMarkup} from 'react-dom/server';
import { pageSource } from '../page-source.mjs';

const require=createRequire(import.meta.url);
function load(path, dependencies={}) {
 const exports={};
 const code=ts.transpileModule(pageSource(path),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 vm.runInNewContext(code,{exports,require:id=>dependencies[id]??require(id)});
 return exports;
}
const eqRankings=load('site/lib/eq-rankings.ts',{'./preference-ranking':scoring,'../data/approved-eq-models':{approvedEqModels}});
const EqPresetRankings=load('site/components/eq-preset-rankings.tsx',{
 '@/lib/eq-rankings':eqRankings,
 '@/components/eq-preset-reactions':{default:()=>null},
}).default;
const preset=id=>({id,name:id});
const pair=(a,b,winsA,winsB,ties=0)=>({a,b,winsA,winsB,ties});
const models=[
 {id:'desktop',name:'Synthetic Headphone',type:'oe',presets:['Desk A','Desk B','Desk C'].map(preset),pairs:[pair('Desk A','Desk B',7,2,1)]},
 {id:'portable',name:'Synthetic IEM',type:'ie',presets:['IEM A','IEM B'].map(preset),pairs:[pair('IEM A','IEM B',0,0,4)]},
];

// Render the actual page fragment against deliberately different protocol and
// headphone cohorts. No database or participant records are used.
const page=pageSource(new URL('../../../site/app/shootout/page.tsx',import.meta.url));
const pageAst=ts.createSourceFile('page.tsx',page,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const rankingBranches=[];
function findRanking(node) {
 const expression = ts.isJsxExpression(node) && node.expression;
 if (expression && ts.isBinaryExpression(expression) &&
     expression.left.getText(pageAst) === 'tab === "rankings" && rankingsView === "targets"' &&
     expression.right.getText(pageAst).includes('const view =')) {
  rankingBranches.push(expression.right.getText(pageAst));
 }
 ts.forEachChild(node, findRanking);
}
findRanking(pageAst);assert.equal(rankingBranches.length,1,'Find the actual ranking body rather than a navigation/eyebrow branch');
const expression=rankingBranches[0];
const problem=page.match(/^const focusHeadingAfter = .*?^function ResearchProblem\(.*?^}/ms)?.[0];
assert.ok(problem,'The message for loading and failure is found.');
const source=`${problem}\nexport function ranking({research,rankProtocol,rankMode,rankType,researchLoading=research===null,researchError="",rankQuery="",setRankMode=()=>{},setRankProtocol=()=>{}}) { const setRankQuery=()=>{},refresh=()=>{},setRankType=()=>{}; return (${expression}); }`;
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const componentContext=vm.createContext({exports:{},require:createRequire(import.meta.url)});vm.runInContext(ts.transpileModule(readFileSync("site/components/ranking-change-explanation.tsx","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,componentContext);
const context=vm.createContext({rankingGroups:load('site/lib/ranking-groups.ts').rankingGroups,searchRows,targets:[],isCatalogAutoEqTarget:()=>true,exports:{},require,useState:require('react').useState,RankingChangeExplanation:componentContext.exports.default,rankingDeviceFilters:eqRankings.rankingDeviceFilters,EqPresetRankings:props=>EqPresetRankings({...props,models}),ArrowRight:require("lucide-react").ArrowRight});
vm.runInContext(compiled,context);
const modes=['all','random','bring','verified'];
function rows(preferences,ties){
 const total=preferences+ties;
 return [
  {id:'a',name:'Alpha',creator:'Fixture',rating:1500,sd:30,wins:preferences,losses:0,ties,comparisons:total,listeners:2},
  {id:'b',name:'Beta',creator:'Fixture',rating:1500,sd:30,wins:0,losses:preferences,ties,comparisons:total,listeners:2},
 ];
}
function cohort(offset){
 const categories=Object.fromEntries(modes.map((mode,i)=>[mode,{ie:rows(offset+i,2),oe:rows(offset+i+5,3)}]));
 return {...Object.fromEntries(modes.map((mode,i)=>[mode,{rows:rows(offset+i+14,5),voteCount:0}])),categories};
}
const research={...cohort(20),freeListening:cohort(30),protocols:{current:cohort(1),legacy:cohort(10)}};
const plain=s=>s.replace(/<[^>]*>/g,'').replace(/&#x27;/g,"'").replace(/&amp;/g,'&');
let cases=0;
for(const protocol of ['all','current','legacy','free'])for(const type of ['all','ie','oe'])for(const mode of modes){
 const view=protocol==='free'?research.freeListening:protocol==='all'?research:research.protocols[protocol];
 const markup=renderToStaticMarkup(context.exports.ranking({research,rankProtocol:protocol,rankMode:mode,rankType:type}));
 const expected=key=>(type==='all'?view[key].rows:view.categories[key][type])[0].comparisons;
 const countPill=plain(markup.match(/<span class="count-pill"[^>]*>(.*?)<\/span>/s)?.[1]??'');
 assert.equal(countPill,`${expected(mode)} comparisons`,`${protocol}/${type}/${mode} main count includes ties`);
 const buttons=[...markup.matchAll(/<button[^>]*>(.*?)<\/button>/gs)].map(m=>plain(m[1]));
 assert.ok(!buttons.some(text=>/curated|original.*songs|selected songs/i.test(text)),'Historical 20-song filter is absent');
 assert.ok(buttons.includes(`Same file across listeners · ${expected('verified')} comparisons`),`${protocol}/${type}/${mode} same-file count`);
 assert.ok(!markup.includes('owner-curated tracks configured')&&!markup.includes('after 5 seconds per side count'));
 assert.ok(markup.includes('Target Leaderboard')&&!markup.includes('EQ preset rankings'),'EQ presets have their own tab');
 // Other views sit in a closed disclosure unless one is chosen; the method text is kept under the list.
 assert.equal(/<details class="ranking-target-options" open="">/.test(markup),protocol!=='all'||mode!=='all',`${protocol}/${mode} More views open state`);
 assert.equal(markup.includes('Back to the default view'),protocol!=='all'||mode!=='all');
 assert.ok(markup.indexOf('class="ranking-list"')<markup.indexOf('<summary>About these results</summary>'),'method text follows the list');
 for(const kept of ['Bradley–Terry','Research Subsets','participant group','Authenticated account ownership'])assert.ok(markup.includes(kept),`research text kept: ${kept}`);
 assert.equal(markup.includes('ITU-R BS.1116-3'),protocol==='current');
 assert.ok(!/<details[^>]*>(?:(?!<\/details>).)*<details/s.test(markup.replace(/<details class="ranking-awaiting"[\s\S]*?<\/details>/,'')),'no disclosure nested inside another');
 if(mode==='verified')assert.ok(markup.includes('re-encoding or changing embedded tags can change the hash'));
 cases++;
}
// A tie-only cohort must show one comparison, not zero wins or two target rows.
const one=cohort(0);one.categories.verified.ie=rows(0,1);
const singular=renderToStaticMarkup(context.exports.ranking({research:{...research,protocols:{...research.protocols,current:one}},rankProtocol:'current',rankMode:'verified',rankType:'ie'}));
assert.ok(singular.includes('1 comparison</span>'));
assert.ok(singular.includes('Same file across listeners · 1 comparison</button>'));
const loading=renderToStaticMarkup(context.exports.ranking({research:null,rankProtocol:'current',rankMode:'all',rankType:'oe'}));
// Before the results are there, and after they failed to load, no number is shown: 0 would be a result.
assert.ok(!/\d comparisons?</.test(loading),'no count while loading');
assert.ok(loading.includes('Loading…</span>')&&loading.includes('Loading research results')&&!loading.includes('Try again'));
const unavailable=renderToStaticMarkup(context.exports.ranking({research:null,researchLoading:false,researchError:'Not loaded.',rankProtocol:'all',rankMode:'all',rankType:'all'}));
assert.ok(!/\d comparisons?</.test(unavailable)&&!unavailable.includes('count-pill'),'no count after a failure');
assert.ok(unavailable.includes('<span role="alert">Not loaded.</span>')&&unavailable.includes('>Try again</button>'));
const reloading=renderToStaticMarkup(context.exports.ranking({research:{...research,all:{rows:[],voteCount:0},random:research.random},researchLoading:true,rankProtocol:'all',rankMode:'random',rankType:'all'}));
assert.ok(/\d comparisons?<\/span>/.test(reloading),'older results keep their count while newer ones load');
// The view with fewer votes than matched and earlier tests together says which EQ fits it counts.
const matched=plain(renderToStaticMarkup(context.exports.ranking({research,rankProtocol:'current',rankMode:'all',rankType:'all'}))).replace(/\s+/g,' ');
assert.ok(matched.includes('played with the site’s main EQ fits')&&matched.includes('Matched comparisons made with other fits count only in All blind tests.'));
console.log(`Ranking view: ${cases} actual page renders verify protocol/headphone filters, main and same-file counters including ties; tie-only singular, loading and failed states passed.`);

// Exercise the actual saved-view restoration branch for old curated selections.
const restore=page.match(/if \(localStorage\.getItem\("target-lab-ranking-layout-v2"\).*?setRankMode\(saved\.rankMode\); else setRankMode\("all"\);/s)?.[0];
assert.ok(restore);
for(const [savedMode,expected] of [['curated','all'],['verified','verified'],['random','random'],['bring','bring'],['all','all'],['unknown','all']]) {
 let restored;vm.runInNewContext(restore,{saved:{rankMode:savedMode},localStorage:{getItem:()=> 'true'},setRankMode:value=>{restored=value;}});assert.equal(restored,expected);
}
console.log('Removed historical view safely restores to All blind votes; valid saved views remain available.');

// The All results default uses the same pooled order as the Android catalog.
assert.match(page,/const \[rankProtocol,setRankProtocol\]=useState<[^>]+>\("all"\)/);
const withEarlier = {
 ...research,
 all: {rows: rows(7, 0).reverse(), voteCount: 7},
 protocols:{...research.protocols,legacy:{...cohort(40),all:{rows:rows(2,0),voteCount:2}}},
};
const defaults = {research: withEarlier, rankProtocol: 'all', rankMode: 'all', rankType: 'all'};
const changes = [];
const setters = {
 setRankProtocol: protocol => changes.push(protocol),
 setRankMode: mode => changes.push(mode),
};
function findButtons(node) {
 if (Array.isArray(node)) return node.flatMap(findButtons);
 if (node?.type === 'button' && typeof node.props?.onClick === 'function') return [node.props];
 return node?.props ? findButtons(node.props.children) : [];
}
const textOf = node => Array.isArray(node) ? node.map(textOf).join('') : typeof node === 'string' || typeof node === 'number' ? String(node) : node?.props ? textOf(node.props.children) : '';
const findButton = (props, label) => findButtons(context.exports.ranking({...props, ...setters})).find(button => textOf(button.children).startsWith(label));

const defaultMarkup = renderToStaticMarkup(context.exports.ranking(defaults));
assert.ok(defaultMarkup.includes('7 comparisons</span>'));
assert.ok(defaultMarkup.includes('All blind tests · all music'));
assert.ok(defaultMarkup.indexOf('<strong>Beta</strong>') < defaultMarkup.indexOf('<strong>Alpha</strong>'));
assert.ok(!defaultMarkup.includes('id="ranking-fitter"'));
assert.ok(!defaultMarkup.includes('<details class="ranking-target-options" open'), 'More views starts closed on the default view');
assert.ok(!defaultMarkup.includes('Earlier results') && !defaultMarkup.includes('ranking-cohort-shortcuts'), 'the duplicate shortcut row is gone');
for (const option of ['All blind tests','Matched A/B passage','Earlier tests','Free Listening · Rapid Shootout']) assert.ok(defaultMarkup.includes(`>${option}</option>`));
const earlier = {...defaults, rankProtocol: 'legacy'};
assert.ok(renderToStaticMarkup(context.exports.ranking(earlier)).includes('2 comparisons</span>'));
let focused = false;
findButton(earlier, 'Back to the default view').onClick({currentTarget: {closest: () => ({querySelector: () => ({focus: () => { focused = true; }})})}});
assert.ok(focused, 'focus moves to More views before the reset button disappears');
assert.deepEqual(changes.splice(0), ['all', 'all']);
findButton(defaults, 'Listening Pool').onClick();
assert.deepEqual(changes.splice(0), ['random']);
assert.equal(findButton(defaults, 'Back to the default view'), undefined);
console.log('All blind tests preserves API order; More views and the reset button select subsets and return to the default.');

// Three tabs: targets, EQ presets and music. The Peak & Dip Finder's ear-training challenge is no longer listed here; the device filter serves both rankings.
const view = readFileSync('site/app/shootout/shootout-view.tsx', 'utf8');
assert.match(view, /href="\/shootout\?tab=rankings&view=targets"[^>]*>Targets<\/Link>\s*<Link href="\/shootout\?tab=rankings&view=presets"[^>]*>EQ presets<\/Link>\s*<Link href="\/shootout\?tab=rankings&view=music"[^>]*>Music<\/Link>\s*<\/nav>/);
assert.doesNotMatch(view, /view=practice|Peak and Dip challenge/);
assert.match(view, /\{rankingsView !== "music" && <div className="ranking-device-filter">/);
assert.match(view, /\{rankingsView === "presets" && <div className="rankings-deck"><div className="rankings-columns rankings-single"><EqPresetRankings device=\{rankType\}\/><\/div><\/div>\}/);
assert.match(view, /onRankingsViewChange\(view === "presets" \|\| view === "music" \? view : "targets"\)/);
console.log('Leaderboard tabs: targets, EQ presets and music, with one device filter for the first two.');

const failed=renderToStaticMarkup(context.exports.ranking({research:null,rankProtocol:'current',rankMode:'all',rankType:'oe',researchLoading:false,researchError:'Synthetic unavailable'}));assert.ok(failed.includes('Synthetic unavailable')&&failed.includes('Try again')&&!failed.includes('No comparisons match'),'Failed reads never pretend research is empty');

const [headphone,iem]=eqRankings.eqRankingsForDevice(models,'all');
assert.deepEqual(Array.from(headphone.ranked,row=>[row.name,row.rank]),[['Desk A',1],['Desk B',2]]);
assert.deepEqual(Array.from(iem.ranked,row=>row.rank),[1,1],'Model ranks start independently and exact ties share rank');
assert.deepEqual(Array.from(headphone.awaiting,row=>row.name),['Desk C']);
const published = renderToStaticMarkup(EqPresetRankings({device:'all'}));
assert.ok(published.includes('Awaiting comparisons') && published.includes('Arya Stealth Personal EQ v3') && published.includes('by trudenpa'));
assert.ok(!published.includes('Synthetic Headphone') && !published.includes('Synthetic IEM'),'Synthetic comparisons stay out of the shipped catalog');
const disconnected={...models[0],presets:[...models[0].presets,preset('Desk D')],pairs:[...models[0].pairs,pair('Desk C','Desk D',3,0)]};
assert.equal(eqRankings.eqRankingsForDevice([disconnected],'all')[0].needsConnection,true);
assert.throws(()=>eqRankings.eqRankingsForDevice([{...models[0],pairs:[pair('Desk A','IEM B',5,0)]}],'all'),/Invalid published comparison/);
assert.throws(()=>eqRankings.eqRankingsForDevice([{...models[0],pairs:[...models[0].pairs,pair('Desk B','Desk A',2,7,1)]}],'all'),/Invalid published comparison/);
console.log('EQ rankings preserve independent model orders, ties and awaiting entries, with cross-model and duplicate comparisons rejected.');

// Comparison groups in the rendered leaderboard (handoff 2026-12-11, phase 2). Rows come from the real ranker.
{
  const T=['A','B','C','D'].map(id=>({id,name:'Target '+id,creator:'Fixture'}));
  const v=(id,voterId,winnerId,loserId,extra={})=>({id,voterId,winnerId,loserId,...extra});
  const wrap=result=>{const cohortOf=rows=>({...Object.fromEntries(modes.map(mode=>[mode,{rows,voteCount:0}])),categories:Object.fromEntries(modes.map(mode=>[mode,{ie:rows,oe:rows}]))});const c=cohortOf(result.rows);return {...c,freeListening:c,protocols:{current:c,legacy:c}};};
  const render=(result,extra={})=>renderToStaticMarkup(context.exports.ranking({research:wrap(result),rankProtocol:'all',rankMode:'all',rankType:'all',...extra}));
  const numbers=markup=>[...markup.matchAll(/<span class="rank-number"[^>]*>(.*?)<\/span>.*?<strong>(.*?)<\/strong>/gs)].map(m=>m[2]+' '+plain(m[1]));
  const split=render(scoring.rankPreferences(T,[v('1','p','A','B'),v('2','q','C','D')]));
  assert.deepEqual(numbers(split),['Target A 01','Target B 02','Target C 01','Target D 02'],'The example shows two groups, each ranked 1 and 2');
  assert.ok(split.includes('No comparisons connect these groups'),'Separate groups are explained');
  assert.equal((split.match(/<h3 class="ranking-group-title">/g)||[]).length,2);
  assert.ok(plain(split).includes('2 targets · 1 of 1 target pairs compared · 1 participant group (an account, or a browser for older records)'),'Coverage and participant groups per group');
  assert.ok(plain(split).includes('Pooled: matched A/B passage and earlier tests together'),'Pooled scope is stated');
  assert.ok(plain(render(scoring.rankPreferences(T,[v('1','p','A','B')]),{rankProtocol:'current'})).includes('Matched A/B passage only'),'Matched scope is stated');
  const bridged=render(scoring.rankPreferences(T,[v('1','p','A','B'),v('2','q','C','D'),v('3','r','B','C')]));
  assert.deepEqual(numbers(bridged).map(n=>n.slice(-2)),['01','02','03','04']);
  assert.ok(!bridged.includes('No comparisons connect')&&!bridged.includes('ranking-group-title'),'One connected group needs no group headings');
  // Search hides rows without renumbering places or groups.
  const searched=render(scoring.rankPreferences(T,[v('1','p','A','B'),v('2','q','C','D')]),{rankQuery:'Target D'});
  assert.deepEqual(numbers(searched),['Target D 02'],'Search keeps the place');
  assert.ok(searched.includes('Group 2')&&!searched.includes('Group 1<'),'Search keeps group numbers');
  // A symmetric cycle: equal scores share a place, marked as shared.
  const cycle=render(scoring.rankPreferences(T,[v('1','p','A','B'),v('2','q','B','C'),v('3','r','C','A')]));
  assert.deepEqual(numbers(cycle),['Target A =01','Target B =01','Target C =01']);assert.ok(cycle.includes('aria-label="Shared place 1"'));
  // An older payload without group fields shows no places at all.
  const older=render({rows:rows(3,1)});
  assert.equal(numbers(older).length,0,'Older payloads get no numbered places');
  assert.ok(older.includes('aria-label="No place"')&&older.includes('doesn’t say which targets were compared'),'Older payloads explain why places are missing');
  // Uncertainty is explained separately from shared places.
  assert.ok(plain(split).includes('Places and uncertainty are separate'));
  console.log('PASS leaderboard groups: separate groups ranked 1 and 2 with an explanation, bridges join, search keeps places, shared places marked, older payloads unnumbered, scope and coverage shown.');
}
