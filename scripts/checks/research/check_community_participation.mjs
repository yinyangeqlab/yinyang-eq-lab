// Community participation: rig names, the
// sharing switch, saved progress, picks at the end of a block and the invite after Listen results.
// The server side (picks, rig catalogs, consent token) is exercised in check_community_reference.mjs.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
function load(file,deps={}){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:name=>name in deps?deps[name]:require(name),encodeURIComponent});return exports;}

// Rig names: one name per rig, "unknown" for labels that name none, different hardware kept apart.
const rig=load('site/lib/reference-rig.ts');
for(const [label,name] of Object.entries(rig.RIG_NAMES)){
 assert.equal(label,label.trim().replace(/\s+/g,' ').toLowerCase(),`Table spellings are already normalized: ${label}`);
 assert.equal(rig.RIG_NAMES[name],name,`Every name maps to itself: ${name}`);
}
assert.deepEqual([...new Set(Object.values(rig.RIG_NAMES))].sort(),['5128','711','gras 43ac','unknown'],'Only the owner-reviewed names exist');
for(const separate of ['kb501x + 711','kb006x + 711','gras 45bc','gras 45bc-10','gras 43ag','gras ra0045','hms ii.3','earequal bcr','kemar'])assert.equal(rig.referenceRig(separate),separate,`${separate} keeps its own catalog`);
for(const none of [undefined,null,'','   ','Unspecified','Rig not listed by source'])assert.equal(rig.referenceRig(none),rig.UNKNOWN_RIG,String(none));
for(const bad of [42,{},'x'.repeat(121),'711\u0007'])assert.equal(rig.referenceRig(bad),null,'Unusable labels are refused, not guessed');

// The sharing status box sends people back to the page they came from.
const status=load('site/components/personal-sharing-status.tsx',{'@/lib/personal-sharing-notice':{personalSharingLabel:()=>'Off'},'@/lib/data-choices':load('site/lib/data-choices.ts'),'@/lib/sharing-choice':{sharingDeclined:()=>false}}).default;
assert.ok(renderToStaticMarkup(React.createElement(status)).includes('return_to=%2Fshootout%2Fpersonal'),'Default return page is unchanged');
assert.ok(renderToStaticMarkup(React.createElement(status,{returnTo:'/community-preferences'})).includes('return_to=%2Fcommunity-preferences'),'The Community page gets its own return link');
assert.ok(readFileSync('site/components/data-choices-editor.tsx','utf8').includes("'/community-preferences'"),'The data choices form accepts the Community page as a return page');
assert.ok(readFileSync('site/components/community-sharing.tsx','utf8').includes('returnTo={returnTo}'));

// The invite line after finished Blind and Personal results.
const parts=load('site/components/listen/listen-parts.tsx',{'lucide-react':{Check:()=>null,Lock:()=>null},'@/components/target-curve':{default:()=>null},'@/components/listener-name':load('site/components/listener-name.tsx',{'@/lib/browser-data':{notifySharingChoicesChanged(){}},'@/lib/request-error':load('site/lib/request-error.ts')}),'@/lib/graph-theme':{graphColor:()=>''},'@/components/kit':{Button:()=>null,Surface:()=>null},'@/lib/site-nav':{listenHref:()=>'',LISTEN_MODES:[]}});
const invite=renderToStaticMarkup(React.createElement(parts.CommunityInvite));
assert.ok(invite.includes('href="/community-preferences"')&&invite.includes('Try ten blind checks on your own headphones'),invite);
const blind=readFileSync('site/components/listen/blind-open-listen.tsx','utf8'),personal=readFileSync('site/components/listen/personal-listen.tsx','utf8');
assert.ok(/<StageNote title="Your Results"[\s\S]{0,700}<CommunityInvite\/>/.test(blind),'Blind results show the invite');
assert.ok(personal.includes('{!sampleRun && tested.length > 0 && <CommunityInvite/>}'),'Personal results show the invite, but not on sample results');

// The Community page.
const page=readFileSync('site/app/community-preferences/page.tsx','utf8');
assert.ok(!page.includes('Optional Personal research sharing must be enabled'),'The old detour to the data choices form is gone');
assert.ok(page.includes("{permission.state === 'ready' && !permission.enabled && !permission.testOnly && <div className=\"community-permission\">"),'The switch shows only when sharing is known to be off, and never for test accounts');
assert.ok(page.includes('<summary>What is shared</summary><p>{COMMUNITY_NOTICE}</p>'),'The full Community notice stays one click away');
assert.ok(/if \(!current\?\.enabled\) \{\s*const response = await fetch\('\/api\/community-preferences\/personal', \{ method: 'PATCH'/.test(page),'Turning sharing on is sent only when it is off, so an open block keeps its consent');
assert.ok(page.includes('async function turnOn() { await consent.ask(() => void enableSharing()); }'),'People who have not agreed see the data agreement first');
assert.ok(page.includes("const finished = reference?.complete ? reference : !reference && saved?.value?.complete ? saved.value : null;")&&page.includes('{finished && <section className="community-picks"'),'Picks appear only for a finished block');
assert.ok(page.includes('<CommunitySharing onChange={permissionChanged} returnTo="/community-preferences"/>'));
assert.ok(page.includes("localStorage.setItem(ACTIVE_MEASUREMENT, measurement.id)")&&page.includes('if (rows.some(row => row?.id === active)) setMeasurementId(active);'),'The setup used is preselected next time');
assert.equal(page.split("fetch('/api/targets?view=list')").length,3,'Checks without sharing and the preview load the curves without the ranking');
assert.ok(!page.includes("fetch('/api/targets')")&&page.includes('onCancel={reminder.dismiss}'),'The listening reminder can be closed without starting playback');
assert.ok(page.includes('<summary>How the checks work</summary><p>Ten assignments are fixed before your answers.'),'The method details are kept');

console.log('PASS community participation: rig names (one name per rig, unknown rigs share a catalog, different hardware kept apart), sharing status return link, invite after Blind and Personal results, sharing switch only when off and sent only when off, picks only for a finished block, preselected setup, method details kept.');
