// Fails when a page downloads more than its limit. Reads the finished build only, so it runs next to client-assets.
// Sizes are gzip level 6 in KB of 1,000 bytes. When a change makes a page smaller, lower its limit in the same change.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const LAYOUT_CSS = 50, ONE_SCRIPT = 71, SCRIPTS_PER_PAGE = 100;
const PAGE_SCRIPTS = {
  'app/page.tsx': 260,
  'app/listen/page.tsx': 506, // The address decides between the list of tools and a tool. Both count.
  'app/version/page.tsx': 223,
  'app/glossary/iem-measurement/page.tsx': 221,
  'app/glossary/methodology/page.tsx': 221,
  'app/graph-viewer/page.tsx': 307,
  'app/music-library/page.tsx': 352,
  'app/preference-tuning/guided/page.tsx': 490,
  'app/preference-tuning/page.tsx': 574,
  'app/preference-tuning/quick/page.tsx': 574,
  'app/shootout/page.tsx': 540,
};
// The limits are for a build without the private song covers. With them, the pages that show songs also load the list of covers.
const COVER_LIST = 8, COVERS = 'artifacts/recording-thumbnails/index.json';
// The site layout opens these on the page itself, so the page's own module does not name them.
const EDITOR = 'app/preference-tuning/editor.tsx';
const OPENED_BY_LAYOUT = { 'app/preference-tuning/page.tsx': EDITOR, 'app/preference-tuning/quick/page.tsx': EDITOR };

const client = resolve('dist/client'), server = resolve('dist/server');
const text = path => readFileSync(path, 'utf8');
const { clientEntryUrl, clientReferenceDeps, serverResources } = JSON.parse(
  text(resolve(server, '__vite_rsc_assets_manifest.js')).replace('export default ', '').trim().replace(/;$/, ''));
const serverModules = JSON.parse(text(resolve(server, '.vite/manifest.json')));
const clientModules = JSON.parse(text(resolve(client, '.vite/manifest.json')));
const failures = [];

const sizes = new Map();
function kilobytes(url) {
  if (!sizes.has(url)) sizes.set(url, gzipSync(readFileSync(resolve(client, '.' + url)), { level: 6 }).length / 1000);
  return sizes.get(url);
}
const largest = urls => [...urls].sort((a, b) => kilobytes(b) - kilobytes(a)).slice(0, 3).map(url => `${posix.basename(url)} ${kilobytes(url).toFixed(1)} KB`).join(', ');

/** A chunk and everything it imports statically. A chunk behind import() loads later and is not counted. */
function withImports(url, found = new Set()) {
  if (found.has(url)) return found;
  found.add(url);
  for (const [, path] of text(resolve(client, '.' + url)).matchAll(/(?:\bfrom|\bimport)\s*["'`](\.{1,2}\/[^"'`]+\.js)["'`]/g)) withImports(posix.join(posix.dirname(url), path), found);
  return found;
}

/** The chunks of the client components that a built server module names. */
const named = file => [...text(resolve(server, file)).matchAll(/["'`]([0-9a-f]{12})["'`]/g)].flatMap(([, key]) => clientReferenceDeps[key]?.js[0] ?? []);
const rootLayout = Object.values(serverModules).find(module => module.file.endsWith('.js') && /serverResources\[["'`]app\/layout\.tsx["'`]\]/.test(text(resolve(server, module.file))));
assert.ok(rootLayout, 'The build has a site layout');
const shared = new Set([clientEntryUrl, ...named('index.js'), ...named(rootLayout.file)].flatMap(url => [...withImports(url)]));

/** Every script that a page loads at once: the site's own, the layouts around the page, and the page. */
function pageScripts(page) {
  const folders = page.split('/').slice(0, -1);
  const modules = [page, ...folders.map((_, depth) => folders.slice(0, depth + 1).join('/') + '/layout.tsx')].filter(path => serverModules[path]);
  const scripts = new Set(shared), opened = OPENED_BY_LAYOUT[page];
  for (const url of modules.flatMap(path => named(serverModules[path].file))) withImports(url, scripts);
  if (opened) {
    assert.ok(clientModules[opened], `The build has ${opened}`);
    withImports('/' + clientModules[opened].file, scripts);
  }
  return scripts;
}

const coverKeys = existsSync(COVERS) ? [...new Set(Object.values(JSON.parse(text(COVERS))).map(cover => cover.key))] : [];
const hasCovers = url => coverKeys.length > 0 && coverKeys.every(key => text(resolve(client, '.' + url)).includes(key));

for (const [page, base] of Object.entries(PAGE_SCRIPTS)) {
  assert.ok(serverModules[page], `The build has ${page}`);
  const scripts = pageScripts(page), size = [...scripts].reduce((sum, url) => sum + kilobytes(url), 0);
  const limit = base + ([...scripts].some(hasCovers) ? COVER_LIST : 0);
  console.log(`${page}: ${size.toFixed(1)} of ${limit} KB in ${scripts.size} scripts`);
  if (size > limit) failures.push(`${page} loads ${size.toFixed(1)} KB of scripts, limit ${limit} KB. Largest: ${largest(scripts)}`);
  if (scripts.size > SCRIPTS_PER_PAGE) failures.push(`${page} loads ${scripts.size} scripts, limit ${SCRIPTS_PER_PAGE}. Largest: ${largest(scripts)}`);
}
const chunks = readdirSync(resolve(client, '_next/static/chunks')).filter(name => name.endsWith('.js')).map(name => '/_next/static/chunks/' + name);
for (const url of chunks) if (kilobytes(url) > ONE_SCRIPT) failures.push(`${posix.basename(url)} is ${kilobytes(url).toFixed(1)} KB, limit ${ONE_SCRIPT} KB for one script`);
const styles = serverResources['app/layout.tsx'].css, styleSize = styles.reduce((sum, url) => sum + kilobytes(url), 0);
if (styleSize > LAYOUT_CSS) failures.push(`The styles of every page are ${styleSize.toFixed(1)} KB, limit ${LAYOUT_CSS} KB. Largest: ${largest(styles)}`);

assert.equal(failures.length, 0, '\n' + failures.join('\n'));
console.log(`PASS page downloads: ${Object.keys(PAGE_SCRIPTS).length} pages, ${chunks.length} scripts, shared styles ${styleSize.toFixed(1)} of ${LAYOUT_CSS} KB.`);
