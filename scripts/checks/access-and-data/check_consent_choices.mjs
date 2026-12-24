import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as nickname from '../../../site/lib/listener-nickname.ts';
let index=0;const state=[];
const saves=[];
const props={syncEnabled:false,onSyncChange:value=>{props.syncEnabled=value;},savedActivityMonitoring:false,loadFailed:false,nickname:'',sharedAdmin:false,loading:false,submit:false,shareMusic:false,activityMonitoring:false,personalResearch:false,community:false,busy:false,error:'',returning:false,changed:true,onNicknameChange:value=>{props.nickname=value;},onClose:()=>{},onSubmitChange:value=>{props.submit=value;},onMusicChange:value=>{props.shareMusic=value;},onActivityMonitoringChange:value=>{props.activityMonitoring=value;},onPersonalResearchChange:value=>{props.personalResearch=value;},onCommunityChange:value=>{props.community=value;},onSave:preset=>{saves.push(preset);}};
const jsx=(type,props)=>({type,props:props||{}});
const deps={'react':{useEffect:()=>{},useRef:()=>({current:null}),useState:initial=>{const i=index++;return[state[i]??initial,value=>{state[i]=value;}];}},'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:Symbol.for('fragment')},'lucide-react':{X:()=>null},'@/lib/listener-nickname':nickname,'@/lib/account-sync-notice.mjs':{ACCOUNT_SYNC_NOTICE:'Synthetic sync notice'},'@/lib/personal-sharing-notice':{PERSONAL_SHARING_NOTICE:'Synthetic combined notice'},'@/lib/guided-research-notice':{GUIDED_RESEARCH_NOTICE:'Synthetic Guided notice'},'@/lib/saved-eq-notice':{SAVED_EQ_NOTICE:'Synthetic saved EQ notice'},'./comparison-data-settings.css':{}};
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
let closes=0;props.onClose=()=>{closes++;};const exit=root=>nodes(root).find(({node})=>node.props.className==='agreement-close').node;
props.busy=true;props.loading=true;props.closeDisabled=false;root=render();assert.equal(exit(root).props.disabled,false,'Exit remains usable while choices load');exit(root).props.onClick();nodes(root).find(({node})=>node.props.role==='dialog').node.props.onKeyDown({key:'Escape',preventDefault(){},stopPropagation(){}});assert.equal(closes,2,'Button and Escape use the same close action');
for(const label of ['Enable all','Disable all','Confirm'])assert.equal(button(root,label).props.disabled,true,label+' waits for the saved choices');
assert.ok(text(root).includes('Loading your choices…'),'Initial loading never claims a save is in progress');
props.closeDisabled=true;props.loading=false;root=render();assert.equal(exit(root).props.disabled,true,'Exit is disabled only during a consent write');nodes(root).find(({node})=>node.props.role==='dialog').node.props.onKeyDown({key:'Escape',preventDefault(){},stopPropagation(){}});assert.equal(closes,2);
assert.equal(button(root,'Saving…').props.disabled,true);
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
console.log('PASS choices start off, Enable all and Disable all only flip switches, everything on is named before Confirm, monitoring, independent sync, file rights, withdrawal, loading and errors.');
