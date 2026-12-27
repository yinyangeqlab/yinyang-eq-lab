import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as nickname from '../../../site/lib/listener-nickname.ts';
import * as names from '../../../site/lib/data-choices.ts';
let index=0;const state=[];
const saves=[];
const props={syncEnabled:false,onSyncChange:value=>{props.syncEnabled=value;},savedActivityMonitoring:false,loadFailed:false,nickname:'',sharedAdmin:false,loading:false,submit:false,shareMusic:false,activityMonitoring:false,personalResearch:false,community:false,busy:false,error:'',returning:false,changed:true,onNicknameChange:value=>{props.nickname=value;},onClose:()=>{},onSubmitChange:value=>{props.submit=value;},onMusicChange:value=>{props.shareMusic=value;},onActivityMonitoringChange:value=>{props.activityMonitoring=value;},onPersonalResearchChange:value=>{props.personalResearch=value;},onCommunityChange:value=>{props.community=value;},onSave:preset=>{saves.push(preset);}};
const jsx=(type,props)=>({type,props:props||{}});
const deps={'react':{useEffect:()=>{},useLayoutEffect:()=>{},useRef:()=>({current:null}),useState:initial=>{const i=index++;return[state[i]??initial,value=>{state[i]=value;}];}},'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:Symbol.for('fragment')},'@/components/kit':{Sheet:'Sheet'},'@/lib/listener-nickname':nickname,'@/lib/data-choices':names,'@/lib/reduced-motion':{scrollMotion:()=>'auto'},'@/lib/account-sync-notice.mjs':{ACCOUNT_SYNC_NOTICE:'Synthetic sync notice'},'@/lib/personal-sharing-notice':{PERSONAL_SHARING_NOTICE:'Synthetic combined notice'},'@/lib/guided-research-notice':{GUIDED_RESEARCH_NOTICE:'Synthetic Guided notice'},'@/lib/saved-eq-notice':{SAVED_EQ_NOTICE:'Synthetic saved EQ notice'},'./comparison-data-settings.css':{},'./agreement-sheet.css':{}};
const context={exports:{},require:name=>{assert.ok(name in deps,name);return deps[name];}};
vm.runInNewContext(ts.transpileModule(readFileSync('site/components/comparison-data-settings.tsx','utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);
const render=()=>{index=0;return context.exports.default(props);};
const nodes=(node,ancestors=[])=>!node||typeof node!=='object'?[]:Array.isArray(node)?node.flatMap(n=>nodes(n,ancestors)):[{node,ancestors},...nodes(node.props?.children,[...ancestors,node])];
const text=node=>node==null||typeof node==='boolean'?'':typeof node!=='object'?String(node):Array.isArray(node)?node.map(text).join(''):text(node.props?.children);
const button=(root,label)=>nodes(root).find(({node})=>node.type==='button'&&text(node)===label)?.node;
props.studies=[{id:'study-open',sealed:0,opted_in:0},{id:'study-sealed',sealed:1,opted_in:0}];props.historical={};props.onHistoricalChange=(id,value)=>{props.historical[id]=value;};
const field=(root,label)=>nodes(root).find(({node})=>node.type==='input'&&node.props['aria-label']===label)?.node;
const footerOf=root=>nodes(root).find(({node})=>node.props.className==='agreement-footer');
const labels=root=>nodes(footerOf(root).node).filter(({node})=>node.type==='button').map(({node})=>text(node));
const help=root=>text(nodes(root).find(({node})=>node.props.id==='agreement-confirm-help')?.node);
const strong=root=>nodes(footerOf(root).node).filter(({node})=>node.type==='button'&&node.props.className==='vote-data-continue').map(({node})=>text(node));
const OPTIONS=['Live Activity Monitoring','Song Details','Personal Test Results','Private Sync'];
props.onHistoricalChange=(id,value)=>{props.historical={...props.historical,[id]:value};};
// A new listener: every choice is off and in view, and Enable all is the highlighted button.
let root=render();
assert.equal(nodes(root).find(({node})=>node.props.className==='agreement-summary').node.props.children.length,3);
for(const label of ['Participation',...OPTIONS]){
 assert.equal(!!field(root,label).props.checked,false,label+' starts off');
 assert.ok(nodes(root).some(({node,ancestors})=>node===field(root,label)&&!ancestors.some(a=>a.type==='details')));
}
assert.ok(!footerOf(root).ancestors.some(node=>node.props.className==='agreement-copy'));
assert.deepEqual(labels(root),['Enable all','Disable all','Confirm']);assert.deepEqual(strong(root),['Enable all']);
assert.match(help(root),/^Everything is off\. Confirm keeps your results and ratings only for you\./);
assert.equal(button(root,'Confirm').props.disabled,false,'Saying no is one press');
// Enable all only flips the switches. Everything it turns on is named before anything is saved.
button(root,'Enable all').props.onClick();root=render();
for(const label of ['Participation',...OPTIONS])assert.equal(field(root,label).props.checked,true,label);
assert.deepEqual([props.submit,props.shareMusic,props.activityMonitoring,props.personalResearch,props.community,props.syncEnabled],[true,true,true,true,true,true]);
assert.equal(props.historical['study-open'],true);assert.notEqual(props.historical['study-sealed'],true,'A sealed study cannot be joined');
assert.deepEqual(saves,[],'Enable all saves nothing');
for(const name of ['Participation','the admin sees your account, pages, tests and times',...OPTIONS,'Earlier Comparisons'])assert.ok(help(root).includes(name),'Named before Confirm: '+name);
assert.deepEqual(strong(root),['Confirm'],'After a choice, Confirm is the highlighted button');
// Disable all turns off every one of them, private Sync included, and saves nothing either.
button(root,'Disable all').props.onClick();root=render();
assert.deepEqual([props.submit,props.shareMusic,props.activityMonitoring,props.personalResearch,props.community,props.syncEnabled],[false,false,false,false,false,false]);
assert.equal(props.historical['study-open'],false);assert.deepEqual(saves,[]);assert.match(help(root),/^Everything is off/);assert.deepEqual(strong(root),['Confirm']);
// Single choices: only what is on is named, and Confirm saves the draft as it stands.
field(root,'Participation').props.onChange({target:{checked:true}});root=render();field(root,'Song Details').props.onChange({target:{checked:true}});root=render();
assert.match(help(root),/these are on: Participation and Song Details\./);assert.doesNotMatch(help(root),/Monitoring|Sync/);
button(root,'Confirm').props.onClick();assert.deepEqual(saves,[undefined],'Confirm saves the switches, never a preset');
// Someone already taking part.
Object.assign(props,{returning:true,changed:false,activityMonitoring:true,personalResearch:true,community:true,syncEnabled:true});root=render();
assert.deepEqual(labels(root),['Enable all','Disable all','Confirm']);assert.equal(button(root,'Confirm').props.disabled,true,'Nothing changed, nothing to confirm');
props.changed=true;field(root,'Participation').props.onChange({target:{checked:false}});
assert.deepEqual([props.submit,props.shareMusic,props.activityMonitoring,props.personalResearch,props.community],[false,false,false,false,false]);
assert.equal(props.syncEnabled,true,'Independent private sync survives withdrawal');
assert.match(help(render()),/these are on: Private Sync\./);
const withdrawal=root=>text(nodes(root).find(({node})=>node.props.id==='agreement-withdraw-help')?.node);
assert.match(withdrawal(render()),/^Every tool keeps working\. New results are no longer shared for research\. Private Sync still keeps a copy on the server/);assert.doesNotMatch(withdrawal(render()),/stay in this browser/);
props.syncEnabled=false;assert.match(withdrawal(render()),/^Every tool keeps working\. New results stay in this browser\./);props.syncEnabled=true;
let closes=0;props.onClose=()=>{closes++;};const sheet=root=>nodes(root).find(({node})=>node.type==='Sheet').node.props;
props.busy=true;props.loading=true;props.closeDisabled=false;root=render();assert.equal(sheet(root).open,true);assert.equal(sheet(root).closeDisabled,false,'Exit remains usable while choices load');sheet(root).onClose();assert.equal(closes,1,'The sheet asks the same way for its button and for Escape');
assert.deepEqual([[false,'Please Take a Moment to Read Before We Begin','Leave without saving'],[true,'Data Agreement & Sharing','Close data agreement without saving']].map(([returning,...names])=>{const saved=props.returning;props.returning=returning;const {title,closeLabel}=sheet(render());props.returning=saved;return[title,closeLabel].join()===names.join();}),[true,true],'The heading and the close button say what they said before');
for(const label of ['Enable all','Disable all','Confirm'])assert.equal(button(root,label).props.disabled,true,label+' waits for the saved choices');
assert.ok(text(root).includes('Loading your choices…'),'Initial loading never claims a save is in progress');
props.closeDisabled=true;props.loading=false;root=render();assert.equal(sheet(root).closeDisabled,true,'Exit is disabled only during a consent write');sheet(root).onClose();assert.equal(closes,1,'Nor does Escape leave then');
// Confirm keeps the keyboard focus while it saves, so it is not disabled, and a second press does nothing.
assert.equal(button(root,'Saving…').props.disabled,false);assert.equal(button(root,'Saving…').props['aria-disabled'],true);
{const before=saves.length;button(root,'Saving…').props.onClick();assert.equal(saves.length,before);}
props.busy=false;props.loadFailed=true;root=render();assert.deepEqual(labels(root),[],'Unknown choices cannot be changed');
let declines=0;props.onDecline=()=>{declines++;};root=render();assert.deepEqual(labels(root),['Continue without sharing']);button(root,'Continue without sharing').props.onClick();assert.equal(declines,1);
// Files need their own rights confirmation, so a file review has no Enable all.
props.submit=true;props.loadFailed=false;props.fileConsent={files:['fixture.csv'],contribute:true,rights:false,onContribute(){}};root=render();
assert.deepEqual(labels(root),['Cancel','Confirm']);assert.equal(button(root,'Confirm').props.disabled,true);
props.fileConsent.rights=true;assert.equal(button(render(),'Confirm').props.disabled,false);
// The hidden test account: Enable all leaves the choices it may not make off, and says so.
Object.assign(props,{fileConsent:undefined,consentTestOnly:true,returning:false,submit:false,shareMusic:false,activityMonitoring:false,personalResearch:false,community:false,syncEnabled:false,historical:{}});
button(render(),'Enable all').props.onClick();root=render();
assert.deepEqual([props.submit,props.shareMusic,props.activityMonitoring,props.personalResearch,props.community,props.syncEnabled],[true,true,false,false,false,false]);assert.deepEqual(props.historical,{});
assert.match(help(root),/This test account can’t turn on the other choices\./);
// Every switch shows its own choice and changes only that one.
{
 const calls=[],log=name=>(...args)=>{calls.push([name,...args]);};
 const quiet={submit:true,returning:true,changed:false,loading:false,busy:false,loadFailed:false,fileConsent:undefined,consentTestOnly:false,sharedAdmin:false,activityMonitoring:false,shareMusic:false,personalResearch:false,community:false,syncEnabled:false,historical:{},nickname:'',publicUsername:'',savedPublicUsername:''};
 Object.assign(props,quiet,{onNicknameChange:log('nickname'),onPublicUsernameChange:log('publicUsername'),onSubmitChange:log('submit'),onMusicChange:log('shareMusic'),onActivityMonitoringChange:log('activityMonitoring'),onPersonalResearchChange:log('personalResearch'),onCommunityChange:log('community'),onSyncChange:log('syncEnabled'),onHistoricalChange:log('study'),onRetry:log('retry')});
 props.studies=['one','two','shut'].map(id=>({id,title:'Study '+id,sealed:id==='shut'?1:0,opted_in:0,mode:'blind',headphone_type:'ie',seal_after:0}));
 const studyFields=root=>nodes(root).filter(({node})=>node.type==='input'&&String(node.props['aria-label']??'').startsWith('Study ')).map(({node})=>node.props['aria-label']);
 for(const [label,...keys] of [['Live Activity Monitoring','activityMonitoring'],['Song Details','shareMusic'],['Personal Test Results','personalResearch','community'],['Private Sync','syncEnabled']]){
  Object.assign(props,quiet,Object.fromEntries(keys.map(key=>[key,true])));
  assert.deepEqual(OPTIONS.filter(option=>field(render(),option).props.checked),[label],'Only this switch is on: '+label);
  Object.assign(props,quiet);calls.length=0;field(render(),label).props.onChange({target:{checked:true}});
  assert.deepEqual(calls,keys.map(key=>[key,true]),'Only this choice changes: '+label);
 }
 assert.deepEqual(studyFields(render()),['Study one','Study two'],'A sealed study is not offered');
 for(const id of ['one','two']){calls.length=0;field(render(),'Study '+id).props.onChange({target:{checked:true}});assert.deepEqual(calls,[['study',id,true]]);}
 calls.length=0;nodes(render()).find(({node})=>node.props.id==='agreement-public-name').node.props.onChange({target:{value:'Name'}});assert.deepEqual(calls,[['publicUsername','Name']]);
 // The public username is saved with the choices, so the line above Confirm says so.
 Object.assign(props,quiet,{submit:false,returning:false,publicUsername:'My_Name'});assert.equal(help(render()),'Everything is off. Confirm also saves your public username.');
 Object.assign(props,{publicUsername:'',savedPublicUsername:'My_Name'});assert.equal(help(render()),'Everything is off. Confirm also removes your public username.');
 // A name that is not allowed is corrected first, except by someone who stops sharing.
 Object.assign(props,quiet,{changed:true,publicUsername:'My_Name',nickname:'Yin Yang fan'});assert.equal(button(render(),'Confirm').props.disabled,true);
 props.submit=false;assert.equal(button(render(),'Confirm').props.disabled,false);
 Object.assign(props,quiet,{loadFailed:true});calls.length=0;button(render(),'Try loading again').props.onClick();assert.deepEqual(calls.map(([name])=>name),['retry']);
}
console.log('PASS choices start off, Enable all and Disable all only flip switches, everything on is named before Confirm, monitoring, independent sync, file rights, withdrawal, loading and errors.');
