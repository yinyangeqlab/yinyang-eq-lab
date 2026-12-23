import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
function load(file,imports=require){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require:imports});return exports;}
const rigs=load('site/lib/measurement-rig.ts');
const field=load('site/components/measurement-rig-field.tsx',id=>id==='@/lib/measurement-rig'?rigs:id.endsWith('.css')?{}:require(id)),Field=field.default;
const names=text=>[...field.matchingRigs(text)].map(rig=>rig.name),all=['711','KEMAR','5128','EarEqual BCR'];

assert.deepEqual(names(''),all,'An empty box shows every rig');
assert.deepEqual(names('kemar'),all,'After a choice the whole list is offered again');
assert.deepEqual(names('ear eq'),[]);
assert.deepEqual(names('eareq'),['EarEqual BCR'],'Typing narrows the list');
assert.deepEqual(names('My own rig'),[],'Another name matches nothing and stays as typed');
for(const rig of ['EarEqual BCR','earequal bcr','Ear Equal BCR','EarEqual-BCR, rev 2'])assert.ok(rigs.isOverEarOnlyRig(rig),`${rig} is over-ear only`);
for(const rig of ['','711','KEMAR','5128','EarEqual','BCR'])assert.ok(!rigs.isOverEarOnlyRig(rig),`${rig||'An empty rig'} allows both types`);

const render=props=>renderToStaticMarkup(React.createElement(Field,props));
for(const [props,selected,locked] of [[{},'ie',false],[{type:'oe',rig:'KEMAR'},'oe',false],[{type:'ie',rig:'My coupler'},'ie',false],[{type:'oe',rig:'EarEqual BCR'},'oe',true],[{type:'ie',rig:'earequal bcr'},'oe',true]]){
 const html=render(props),input=html.match(/<input [^>]*name="rig"[^>]*>/)?.[0]??'',inEar=html.match(/<option value="ie"[^>]*>/)?.[0]??'',about=JSON.stringify(props);
 for(const attribute of ['required=""','maxLength="120"','role="combobox"','aria-expanded="false"'])assert.ok(input.includes(attribute),`Rig stays a required text box with a list: ${attribute}`);
 assert.ok(!/readonly|disabled/i.test(input),'The rig can always be edited');
 assert.ok(input.includes(`value="${props.rig??''}"`),`Saved rig stays in the box: ${about}`);
 assert.match(html,new RegExp(`<option value="${selected}"[^>]*selected=""`),`Device type ${selected}: ${about}`);
 assert.equal(inEar.includes('disabled=""'),locked,`In-Ear is ${locked?'off':'available'}: ${about}`);
 assert.equal(html.includes('so Device type is set to Over-Ear'),locked,`The reason is shown only when it applies: ${about}`);
 assert.equal([...html.matchAll(/role="option"/g)].length>0,props.rig!=='My coupler');
}
const manager=readFileSync('site/components/measurement-manager.tsx','utf8'),route=readFileSync('site/app/api/research-measurements/route.ts','utf8');
assert.ok(manager.includes('<MeasurementRigField type={editing?.type} rig={editing?.rig} onPick={invalidateApproval} />'),'The measurement form uses the shared field, and picking a rig clears an earlier file approval');
assert.ok(!/name="rig"/.test(manager)&&!/name="type"/.test(manager),'No second type or rig input remains in the measurement form');
assert.ok(manager.includes('if (row.type !== "oe" && isOverEarOnlyRig(row.rig)) throw new Error(OVER_EAR_ONLY_RIG);'),'Saving refuses EarEqual BCR with In-Ear');
assert.ok(route.includes('if (type !== "oe" && isOverEarOnlyRig(metadata.rig)) throw new RequestInputError(OVER_EAR_ONLY_RIG, 400);'),'The server refuses EarEqual BCR with In-Ear');
console.log('PASS measurement rig field: list filters, any rig can be typed, and EarEqual BCR is over-ear only in the form, on save and on the server. Static render only.');
