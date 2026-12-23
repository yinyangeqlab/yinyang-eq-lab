import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
function load(file){const exports={};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports,require});return exports;}
const field=load('site/components/measurement-rig-field.tsx'),Field=field.default;
const options=html=>[...html.matchAll(/<datalist id="([^"]+)">(.*?)<\/datalist>/g)].map(([,id,body])=>({id,values:[...body.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1])}));

assert.deepEqual([...field.rigSuggestions('oe')],['711','KEMAR','5128','EarEqual BCR']);
assert.ok(!field.rigSuggestions('ie').includes('EarEqual BCR'),'EarEqual BCR measures headphones only, so it is not offered for in-ear');
for(const [type,expected] of [['oe',true],['ie',false],[undefined,false]]){
 const html=renderToStaticMarkup(React.createElement(Field,{type,rig:type==='oe'?'EarEqual BCR':undefined})),lists=options(html);
 assert.equal(lists.length,1);
 assert.equal(lists[0].values.includes('EarEqual BCR'),expected,`EarEqual BCR offered for ${type??'default in-ear'}: ${expected}`);
 assert.ok(html.includes(`list="${lists[0].id}"`),'The rig input uses its suggestion list');
 const rigInput=html.match(/<input [^>]*name="rig"[^>]*>/)?.[0]??'';
 for(const attribute of ['required=""','maxLength="120"','placeholder="711, KEMAR, 5128, other…"'])assert.ok(rigInput.includes(attribute),`Rig stays required free text: ${attribute}`);
 assert.ok(!rigInput.includes('type=')||rigInput.includes('type="text"'),'Rig is a text box, not a fixed list');
 assert.match(html,/<select name="type">/);
 assert.equal(html.includes('Examples: 711, KEMAR, 5128, EarEqual BCR.'),expected,'Hint lists EarEqual BCR only for over-ear');
 if(type==='oe')assert.ok(html.includes('value="EarEqual BCR"')&&html.includes('<option value="oe" selected="">'),'An existing over-ear EarEqual BCR measurement keeps its saved values');
}
const manager=readFileSync('site/components/measurement-manager.tsx','utf8');
assert.ok(manager.includes('<MeasurementRigField type={editing?.type} rig={editing?.rig} />'),'The measurement form uses the shared type and rig field');
assert.ok(!/name="rig"/.test(manager)&&!/name="type"/.test(manager),'No second type or rig input remains in the measurement form');
console.log('PASS measurement rig field: EarEqual BCR is suggested for over-ear only, rig stays required free text, and saved type/rig values prefill. Static render only.');
