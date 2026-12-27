import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import * as nickname from '../../../site/lib/listener-nickname.ts';
import {ACCOUNT_SYNC_NOTICE} from '../../../site/lib/account-sync-notice.mjs';
import {PERSONAL_SHARING_NOTICE} from '../../../site/lib/personal-sharing-notice.ts';
import * as dataChoices from '../../../site/lib/data-choices.ts';
import * as requestError from '../../../site/lib/request-error.ts';
const require=createRequire(import.meta.url);
function load(file){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:name=>name==='@/lib/listener-nickname'?nickname:name==='@/lib/account-sync-notice.mjs'?{ACCOUNT_SYNC_NOTICE}:name==='@/lib/personal-sharing-notice'?{PERSONAL_SHARING_NOTICE}:name==='@/lib/guided-research-notice'?{GUIDED_RESEARCH_NOTICE:'Synthetic Guided notice'}:name==='@/lib/saved-eq-notice'?{SAVED_EQ_NOTICE:'Synthetic saved EQ notice'}:name==='@/lib/data-choices'?dataChoices:name==='@/lib/reduced-motion'?{scrollMotion:()=>'auto'}:name==='@/lib/request-error'?requestError:name==='@/components/kit'?{Sheet:props=>props.children}:name.endsWith('.css')?{}:require(name)});return exports.default;}
const Panel=load('site/components/listener-nickname-panel.tsx'),Dialog=load('site/components/comparison-data-settings.tsx');
const props={personalResearch:false,community:false,onPersonalResearchChange(){},onCommunityChange(){},savedActivityMonitoring:false,loadFailed:false,sharedAdmin:false,loading:false,onNicknameChange(){},submit:false,shareMusic:false,activityMonitoring:false,busy:false,error:'',returning:false,changed:false,onClose(){},onSubmitChange(){},onMusicChange(){},onActivityMonitoringChange(){},onSave(){}};
for(const name of ['Yin Yang EQ Labs','YinYeng','Sound Owl'])for(const Component of [Panel,Dialog]){
 const html=renderToStaticMarkup(React.createElement(Component,Component===Panel?{initialNickname:name}:{...props,nickname:name}));assert.ok(html.includes(nickname.NICKNAME_BRAND_RULE));assert.ok(html.includes('mailto:yinyangeqlab@gmail.com'));
 if(name==='Sound Owl'){assert.ok(!html.includes('Nickname flagged:'));assert.ok(!html.includes('aria-invalid="true"'));}
 else{assert.ok(html.includes(nickname.NICKNAME_BRAND_FLAG));assert.ok(html.includes('role="alert"'));assert.ok(html.includes('aria-invalid="true"'));}
}
console.log('PASS both actual nickname forms render the brand rule/contact link, flag exact/near matches accessibly and leave ordinary names unflagged.');
