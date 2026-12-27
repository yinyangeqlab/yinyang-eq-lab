// /shootout sends a browser that just got its session back to the page it asked for, and never to another site.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('../../../site/app/shootout/page.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const page = { exports: {} };
const redirect = url => { throw Object.assign(Error('redirect'), { url }); };
new Function('require', 'module', 'exports', code)(name => name === 'next/navigation' ? { redirect } : name === 'react/jsx-runtime' ? { jsx: (type, props) => ({ type, props }) } : {}, page, page.exports);
const target = async query => { try { return (await page.exports.default({ searchParams: Promise.resolve(query) })).props.initial.tab; } catch (error) { if (!error.url) throw error; return error.url; } };

for (const [query, expected] of [
  [{ return_to: '/account-sync' }, '/account-sync'], [{ return_to: '/my-data?view=choices' }, '/my-data?view=choices'], [{ return_to: ['/account-sync', '//example.com'] }, '/account-sync'],
  [{}, '/listen?mode=blind'], [{ mode: 'open' }, '/listen?mode=open'], [{ tab: 'rankings', return_to: '/account-sync' }, 'rankings'],
  ...['//example.com', '/\\example.com', '/\t/example.com', '/.//example.com', '/a/..//example.com', '/%2e//example.com', 'https://example.com', 'example.com', 'javascript:alert(1)', ''].map(value => [{ return_to: value }, '/listen?mode=blind']),
]) assert.equal(await target(query), expected, JSON.stringify(query));
console.log('Return address: 16 cases passed.');
