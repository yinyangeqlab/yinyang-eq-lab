// "Clear saved data in this browser" and "Delete linked data" remove what the site saved, by the start of each key.
// This finds every key that the site writes to localStorage or sessionStorage and holds it against that rule.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { PREFERENCE_STORAGE_KEYS } from '../../../site/lib/account-preferences.mjs';
import { isReplaceableSiteKey, isSiteBrowserKey, SYNC_KEYS } from '../../../site/lib/browser-sync.mjs';

const files = readdirSync('site', { recursive: true }).map(file => path.join('site', file))
  .filter(file => /\.(tsx?|mjs|js)$/.test(file) && !/\.d\.m?ts$|node_modules|(^|\/)(dist|\.next|\.wrangler)\//.test(file)).concat('public/theme-init.js');
const GENERATED_EQ_STORAGE = readFileSync('site/lib/generated-eq-comparison.ts', 'utf8').match(/GENERATED_EQ_STORAGE = "([^"]+)"/)[1];
const trees = new Map(), resolved = new Map(), unresolved = [];
const tree = file => {
  if (!trees.has(file)) trees.set(file, ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true));
  return trees.get(file);
};
const each = (node, visit) => { visit(node); ts.forEachChild(node, child => each(child, visit)); };
const moduleFile = (from, name) => {
  const base = name.startsWith('@/') ? path.join('site', name.slice(2)) : name.startsWith('.') ? path.join(path.dirname(from), name) : '';
  return base && [base, ...['.ts', '.tsx', '.mjs', '.js'].map(end => base + end)].find(file => /\.\w+$/.test(file) && existsSync(file));
};
/** The start of the text that an expression stands for, or null. A value passed into a function is looked up where it is called. */
function starts(node, file, depth = 0) {
  if (!node || depth > 6) return null;
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isTemplateExpression(node)) return node.head.text ? [node.head.text] : starts(node.templateSpans[0].expression, file, depth + 1);
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node)) return starts(node.expression, file, depth + 1);
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) return starts(node.left, file, depth + 1);
  if (ts.isConditionalExpression(node)) { const both = [node.whenTrue, node.whenFalse].map(part => starts(part, file, depth + 1)); return both.every(Boolean) ? both.flat() : null; }
  if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) return returned(node.expression.text, file, depth + 1);
  if (!ts.isIdentifier(node)) return null;
  if (parameterOwner(node)) return passed(node, file, depth + 1);
  const found = [];
  let imported = null;
  each(tree(file), item => {
    if (ts.isVariableDeclaration(item) && ts.isIdentifier(item.name) && item.name.text === node.text && item.initializer) found.push(starts(item.initializer, file, depth + 1));
    if (ts.isImportSpecifier(item) && item.name.text === node.text) imported = [(item.propertyName ?? item.name), moduleFile(file, item.parent.parent.parent.moduleSpecifier.text)];
  });
  if (found.length) return found.every(Boolean) ? found.flat() : null;
  if (imported?.[1]) { let start = null; each(tree(imported[1]), item => { if (ts.isVariableDeclaration(item) && item.name.getText() === imported[0].text) start = starts(item.initializer, imported[1], depth + 1); }); return start; }
  return null;
}
function returned(name, file, depth) {
  let start = null;
  each(tree(file), item => {
    if (ts.isVariableDeclaration(item) && item.name.getText() === name && item.initializer && ts.isArrowFunction(item.initializer) && !ts.isBlock(item.initializer.body)) start = starts(item.initializer.body, file, depth);
    if (ts.isFunctionDeclaration(item) && item.name?.text === name) each(item, part => { if (ts.isReturnStatement(part)) start = starts(part.expression, file, depth); });
    if (ts.isImportSpecifier(item) && item.name.text === name) { const next = moduleFile(file, item.parent.parent.parent.moduleSpecifier.text); if (next) start = returned((item.propertyName ?? item.name).text, next, depth + 1); }
  });
  return start;
}
function parameterOwner(node) {
  let owner = node.parent;
  while (owner && !(ts.isFunctionLike(owner) && owner.parameters.some(parameter => parameter.name.getText() === node.text))) owner = owner.parent;
  return owner;
}
function passed(node, file, depth) {
  const owner = parameterOwner(node);
  const at = owner.parameters.findIndex(parameter => parameter.name.getText() === node.text);
  const holder = ts.isCallExpression(owner.parent) ? owner.parent.parent : owner.parent;
  // Storage with its own error text only hands the key on. Whoever calls its setItem is read below, like every other setItem.
  if (ts.isPropertyAssignment(owner.parent) && owner.parent.name.getText() === 'setItem') return [];
  const name = owner.name?.getText() ?? (ts.isVariableDeclaration(holder) ? holder.name.getText() : null);
  if (!name) return null;
  const shared = new RegExp(`export (async )?(function|const) ${name}\\b`).test(readFileSync(file, 'utf8'));
  const found = [];
  for (const other of files) {
    if (other !== file && !(shared && readFileSync(other, 'utf8').includes(name))) continue;
    each(tree(other), call => { if (ts.isCallExpression(call) && call.expression.getText() === name && call.arguments[at]) found.push(starts(call.arguments[at], other, depth)); });
  }
  return found.length && found.every(Boolean) ? found.flat() : null;
}

for (const file of files) {
  if (!readFileSync(file, 'utf8').includes('.setItem')) continue;
  each(tree(file), node => {
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== 'setItem') return;
    const keys = starts(node.arguments[0], file), place = `${file}: ${node.arguments[0].getText()}`;
    if (keys) for (const key of keys) resolved.set(key, place); else unresolved.push(place);
  });
}

// These go through a list of keys or put back what they read before. Both lists are held against the rule below.
const LISTS = [
  'site/components/admin-test-panel.tsx: key', 'site/components/profile-device-signin.tsx: key',
  'site/lib/account-preferences.mjs: PREFERENCE_STORAGE_KEYS[0]', 'site/lib/account-preferences.mjs: PREFERENCE_STORAGE_KEYS[1]', 'site/lib/account-preferences.mjs: PREFERENCE_STORAGE_KEYS[2]',
  'site/lib/account-sync.mjs: key', 'site/lib/browser-sync.mjs: key',
  'site/components/generated-eq-comparison.tsx: storageKey', // GENERATED_EQ_STORAGE and the account
];
for (const key of [...SYNC_KEYS, ...PREFERENCE_STORAGE_KEYS, GENERATED_EQ_STORAGE]) resolved.set(key, 'list');
assert.deepEqual(unresolved.filter(place => !LISTS.includes(place)), [], 'A key that this check cannot follow: name it as a constant, or add the place to the list after reading it');
assert.deepEqual([...resolved].filter(([key]) => !isSiteBrowserKey(key)), [], 'Every key that the site saves is removed when a listener clears this browser');
for (const key of ['yy-jukebox-stars-v1', 'yy-jukebox-sort', 'yy-waveform-clipping', 'yinyang-display-preferences']) assert.ok([...resolved.keys()].includes(key), key + ' is found');
for (const key of resolved.keys()) if (key.startsWith('yy-')) assert.equal(isReplaceableSiteKey(key), false, key + ' stays when a browser is linked, because Sync does not carry it');
console.log(`PASS storage keys: ${resolved.size} keys that the site saves are all covered by clearing this browser. Linking a browser keeps the Jukebox favorites.`);
