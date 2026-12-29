// Shootout, Research and My Collection navigation on the new theme: the site shell's section row owns the shared
// destinations, marked from the address; Research and collection headers keep only themed
// shortcuts; leaderboard views use the Personal / Blind / Open treatment; the route opens the requested tab and
// view on the first render; the current item in a narrow scrolling row is revealed without moving focus.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import { renderToStaticMarkup } from 'react-dom/server';
import { revealCurrent, revealItem } from '../../../site/lib/reveal-current.ts';

const require = createRequire(import.meta.url), React = require('react');
function load(path, deps = {}, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, require: id => { if (id.endsWith('.css')) return {}; if (id in deps) return deps[id]; assert.ok(!id.startsWith('@/'), `unexpected import ${id}`); return require(id); }, URLSearchParams, ResizeObserver: class {}, MutationObserver: class {}, ...globals });
  return exports;
}
const has = (html, pattern, message) => assert.match(html, pattern, message);
const siteNav = load('site/lib/site-nav.ts', { '@/lib/blind-eq': { BLIND_EQ_COMPARE_PATH: '/eq-compare' }, '@/lib/personal-area': load('site/lib/personal-area.ts') });

// 1. The shell marks the requested section and page from the address itself. The server's HTML cannot know the query
//    string, so it marks nothing at /shootout and keeps an empty page row; everywhere else it is right from the start.
const stub = () => null;
function shell(pathname, search, onServer = false) {
  const AppShell = load('site/components/app-shell.tsx', {
    react: onServer ? React : { ...React, useSyncExternalStore: (_, inBrowser) => inBrowser() },
    'next/navigation': { usePathname: () => pathname, useSearchParams: () => new URLSearchParams(search) },
    '@/components/android-mark': { default: stub },
    '@/components/account-auto-sync': { default: stub }, '@/components/welcome-data-menu': { default: stub },
    '@/lib/release-info': { buildLabel: 'test' }, '@/lib/site-nav': siteNav,
    '@/lib/reveal-current': { revealCurrent() {} }, '@/components/tune-tab-icons': { TUNE_TAB_ICONS: {} },
  }, { window: { location: { search } } }).default;
  return renderToStaticMarkup(React.createElement(AppShell, null, 'page'));
}
const current = html => [...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*aria-current="page"/g)].map(match => match[1].replaceAll('&amp;', '&'));
const cases = [
  ['/shootout', 'tab=rankings', '/music-library', '/shootout?tab=rankings'],
  ['/shootout', 'tab=rankings&view=presets', '/music-library', '/shootout?tab=rankings'],
  ['/shootout', 'tab=rankings&view=practice', '/music-library', '/shootout?tab=rankings'],
  ['/shootout', 'tab=music', '/music-library', '/shootout?tab=rankings'],
  ['/shootout', 'tab=profile', '/you', '/shootout?tab=profile'],
  ['/shootout', 'tab=measurements', '/you', '/shootout?tab=measurements'],
  ['/shootout', 'tab=upload', '/you', '/shootout?tab=upload'],
  ['/shootout', 'tab=eqs', '/you', '/shootout?tab=eqs'],
  ['/wallpapers', '', '/music-library', '/wallpapers'],
  ['/curve-credits', '', '/music-library', '/curve-credits'],
  ['/community-preferences', '', '/music-library', '/community-preferences'],
  ['/glossary', '', '/music-library', '/glossary'],
  ['/glossary/eq-fitting', '', '/music-library', '/glossary'],
  ['/preference-tuning', '', '/preference-tuning/quick', '/preference-tuning'],
  ['/preference-tuning/guided', '', '/preference-tuning/quick', '/preference-tuning/guided'],
];
assert.match(shell('/', ''), /href="\/" data-tab="home" aria-current="page"/);
assert.doesNotMatch(shell('/preference-tuning', ''), /yy-nav-short">Compare</, 'No page in the EQ row shares the Compare tab\'s name');
for (const name of ['yy-tabs', 'yy-tabbar']) {
  const nav = shell('/android', '').match(new RegExp(`<nav class="${name}"[^>]*>(.*?)</nav>`))[1];
  assert.deepEqual([...nav.matchAll(/data-tab="(\w+)"/g)].map(match => match[1]), [...(name === 'yy-tabbar' ? ['home'] : []), 'listen', 'tune', 'graphs', 'library', 'android', 'you'], `${name}: six sections, Home through the brand or bottom tab`);
}
for (const path of ['/android', '/android/trailer']) assert.deepEqual(current(shell(path, '')), ['/android','/android'], path);
// The Compare tab: four cards for a new listener, one click to the last comparison after that, and the cards again from inside one.
assert.equal(siteNav.compareTabHref(null, false), '/listen'); assert.equal(siteNav.compareTabHref('open', false), '/listen?mode=open');
assert.equal(siteNav.compareTabHref('compare', false), '/eq-compare'); assert.equal(siteNav.compareTabHref('open', true), '/listen');
assert.equal(siteNav.lastComparison(), null, 'no storage: Compare opens the cards');
assert.deepEqual(current(shell('/graph-viewer', '')), ['/graph-viewer','/graph-viewer'], 'Graphs has its own tab and no page row');
for (const [path, search, section, page] of cases) {
  const html = shell(path, search), marked = current(html);
  assert.deepEqual(marked.filter(href => href === section).length, 2, `${path}?${search}: top tab and bottom tab both mark ${section}`);
  assert.ok(marked.includes(page), `${path}?${search}: the section row marks ${page} (got ${marked.join(', ')})`);
  assert.equal(marked.filter(href => href !== section).length, 1, `${path}?${search}: exactly one page is current`);
  has(html, new RegExp(`data-alpha-destination="${siteNav.siteTabFor(path, search)}"`));
  const served = shell(path, search, true);
  if (path !== '/shootout') assert.equal(served, html, `${path}: the server's HTML is already right`);
  else { assert.deepEqual(current(served), [], `${path}?${search}: no wrong section first`); has(served, /<nav class="yy-subnav"><\/nav>/, `${path}?${search}: the page row keeps its place`); }
}
const shellSource = readFileSync('site/components/app-shell.tsx', 'utf8');
assert.ok(!shellSource.includes('CurrentSearch') && !shellSource.includes('setSearch'), 'the query is read during render, not copied in an effect');
assert.deepEqual([...shellSource.matchAll(/<Suspense[^>]*>(.*?)<\/Suspense>/gs)].map(match => match[1]), ['<SearchWatcher/>'], 'the bars stay outside Suspense, so they are never built twice and a tab keeps the focus');
assert.ok(shellSource.includes('revealCurrent(shell.current?.querySelector<HTMLElement>(".yy-subnav")'), 'the section row reveals its current page');
const shellCss = readFileSync('site/components/app-shell.css', 'utf8');
has(shellCss, /\.yy-subnav:empty::before \{ content: ""; min-height: 40px; \}/, 'an empty page row is as high as a filled one');
assert.ok(!/\.yy-subnav[^{}]*\{[^}]*flex-wrap/.test(shellCss), 'the section row never wraps onto a second line');
has(shell('/community-preferences', ''), /<a href="\/community-preferences" aria-label="Community Preferences" aria-current="page">.*?<span class="yy-nav-short">Community<\/span>/, 'a shortened section name keeps its full name for screen readers');
has(shellCss, /\n\.yy-shell :is\(\.yy-subnav,\.yy-tabs,\.yy-tabbar\) a\[aria-current=page\] \{\s*background: [^;}]+;[^}]*box-shadow: inset 0 0 0 1px[^}]*font-weight: 650/, 'the current section, page and bottom tab are filled, outlined and bolder, not marked by color alone');
has(shellCss, /\n\.yy-shell \.yy-tabbar a\[aria-current=page\] \{ font-weight: 750; \}/, 'the current bottom tab is bolder than the others'); assert.ok(![...shellCss.matchAll(/a\[aria-current[^{}]*\{([^}]*)\}/g)].some(([, rule]) => /box-shadow: inset (?!0 0 0 1px)|border-(top|left|right|bottom)/.test(rule)), 'no bar on one edge of a current link');
const forced = shellCss.slice(shellCss.indexOf('@media (forced-colors: active) {')); has(forced, /^@media[^{]*\{\s*\.yy-shell :is\(\.yy-subnav,\.yy-tabs,\.yy-tabbar\) a\[aria-current=page\] \{[^}]*background: Highlight; color: HighlightText;/, 'high contrast mode marks the current link too');
has(shellCss.slice(0, shellCss.indexOf('@media (forced-colors: active) {')), /\n\.yy-tabbar a\[data-tab=android\]\[aria-current=page\] \{ color: var\(--yy-mono-ground, light-dark\(#087144, #70e8a1\)\); \}/, 'the current Android tab stays green on phones, outside Mono and high contrast');

// 2. Research pages: the Library row owns Leaderboards / Credits / Community Preferences; the header keeps
//    the page title and themed shortcuts, with the published listening history on Leaderboards only.
const ResearchHeader = load('site/components/research-header.tsx', { '@/lib/share-pages.mjs': { FITTER_GUIDE_PATH: '/guides/eq-fitter' } }).default;
for (const section of ['rankings', 'targets', 'community']) {
  const html = renderToStaticMarkup(React.createElement(ResearchHeader, { section }));
  assert.ok(!html.includes('Research sections'), `${section}: no repeated Research row`);
  for (const href of ['/shootout?tab=rankings', '/curve-credits', '/community-preferences']) assert.ok(!html.includes(`href="${href}"`), `${section}: ${href} is left to the Library row`);
  has(html, /<nav class="yy-shortcuts research-shortcuts" aria-label="Related pages"><a href="\/guides\/eq-fitter">EQ Fitter Benchmark<\/a>/, `${section}: themed shortcuts`);
  assert.equal(html.includes('href="/listeners/yinyangeq"'), section === 'rankings', `${section}: listening history shortcut only on Leaderboards`);
}
for (const [file, names] of [['site/components/research-header.css', ['.research-area-heading nav', '.research-reference-links', '.alpha-collection-links']], ['site/app/alpha.css', ['.alpha-collection-heading nav']], ['site/app/site-light.css', ['.research-area-heading nav', '.alpha-collection-heading nav']]])
  for (const name of names) assert.ok(!readFileSync(file, 'utf8').includes(name), `${file}: no leftover ${name} rule overriding the themed links`);
const kit = readFileSync('site/components/kit/kit.css', 'utf8');
has(kit, /\.yy-shortcuts a \{[^}]*text-decoration: none;/); has(kit, /:is\([^{]*\.yy-shortcuts a\):focus-visible,[^{]*\{[^}]*outline: 2px solid/, 'a real outline, which high contrast mode keeps');

// 3. Leaderboard views and My Collection.
const view = readFileSync('site/app/shootout/shootout-view.tsx', 'utf8');
has(view, /<nav className="yy-segmented rankings-views" aria-label="Leaderboard views" ref=\{rankingsViews\}>/, 'leaderboard views use the Personal / Blind / Open treatment');
for (const [id, label] of [['targets', 'Targets'], ['presets', 'EQ presets'], ['music', 'Music']])
  assert.ok(view.includes(`<Link href="/shootout?tab=rankings&view=${id}" scroll={false} aria-current={rankingsView === "${id}" ? "page" : undefined}>${label}</Link>`), `view ${id} keeps its URL and current state`);
assert.doesNotMatch(view, /href="\/shootout\?tab=rankings&view=practice"/, 'The finder challenge stays out of public leaderboard tabs');
assert.ok(view.includes('useEffect(() => revealCurrent(rankingsViews.current), [rankingsView]);'), 'the current leaderboard view is revealed in a narrow row');
assert.ok(!/PERSONAL_AREA_TABS\.map\(item=><button/.test(view) && !view.includes('onClick={()=>changeSection(item.section)}'), 'My Collection has one set of real links (the You row), not history-replacing buttons');
assert.ok(view.includes('className="collection-page-title"') && !view.includes('Your results, headphones, saved targets and EQs.'), 'collection names the active page once');
assert.ok(current(shell('/my-data','')).includes('/my-data'), 'data remains accessible from You');
assert.equal(siteNav.SITE_TABS.find(tab => tab.id === 'tune').items.at(-1).href, '/ear-tuning', 'the EQ row ends with the Peak & Dip Finder'); assert.ok(current(shell('/ear-tuning', '')).includes('/ear-tuning'), 'the finder page marks itself current in the EQ row');
assert.deepEqual(JSON.parse(JSON.stringify(siteNav.SITE_TABS.find(tab => tab.id === 'you').items.map(item => item.href).filter(href => href.startsWith('/shootout')))), ['/shootout?tab=profile', '/shootout?tab=measurements', '/shootout?tab=upload', '/shootout?tab=eqs'], 'the You row links all four collection pages');
assert.ok(view.includes('useBlindOpenSession(initial)'));
has(readFileSync('site/components/use-blind-open-session.tsx', 'utf8'), /useState<Tab>\(initial\?\.tab \?\? "shootout"\)[\s\S]{0,120}useState<RankingsView>\(initial\?\.rankingsView \?\? "targets"\)/);

// 4. The route hands the requested tab and view to the first render; old bookmarks keep working.
const received = [];
const route = load('site/app/shootout/page.tsx', { '@/lib/personal-area': load('site/lib/personal-area.ts'), '@/lib/share-metadata': { shareMetadata: (path, search) => ({ title: 'shared', path, search }) }, 'next/navigation': { redirect: url => { throw Object.assign(Error('redirect'), { url }); } }, './shootout-view': { default: props => { received.push(props); return null; } } });
async function open(query) { const element = await route.default({ searchParams: Promise.resolve(query) }); element.type(element.props); const initial = received.at(-1)?.initial; return initial && JSON.parse(JSON.stringify(initial)); }
for (const [query, tab, rankingsView] of [
  [{ tab: 'rankings' }, 'rankings', 'targets'], [{ tab: 'rankings', view: 'presets' }, 'rankings', 'presets'], [{ tab: 'rankings', view: 'music' }, 'rankings', 'music'], [{ tab: 'rankings', view: 'practice' }, 'rankings', 'targets'],
  [{ tab: 'rankings', view: 'bogus' }, 'rankings', 'targets'], [{ tab: ['rankings', 'eqs'] }, 'rankings', 'targets'],
  [{ tab: 'profile' }, 'profile', 'targets'], [{ tab: 'measurements' }, 'measurements', 'targets'], [{ tab: 'upload' }, 'upload', 'targets'], [{ tab: 'eqs' }, 'eqs', 'targets'], [{ tab: 'music' }, 'music', 'targets'],
]) assert.deepEqual(await open(query), { tab, rankingsView }, JSON.stringify(query));
await assert.rejects(open({ tab: 'unknown' }), error => error.url === '/listen?mode=blind', 'an unknown tab leaves for /listen'); await assert.rejects(open({ tab: 'unknown', mode: 'open' }), error => error.url === '/listen?mode=open');
for (const [query, title] of [[{ tab: 'rankings' }, 'Leaderboards'], [{ tab: 'rankings', view: 'music' }, 'Music Leaderboard'], [{ tab: 'profile' }, 'Results'], [{ tab: 'measurements' }, 'Headphones'], [{ tab: 'upload' }, 'Targets'], [{ tab: 'eqs' }, 'Saved EQs']]) { const metadata = await route.generateMetadata({ searchParams: Promise.resolve(query) }); assert.equal(metadata.title, `${title} | YinYang EQ`); assert.equal(metadata.search, 'tab=' + query.tab, 'the share card is the one of this tab'); }
await assert.rejects(open({}), error => error.url === '/listen?mode=blind'); await assert.rejects(open({ tab: 'shootout', mode: 'open' }), error => error.url === '/listen?mode=open');

// 5. revealCurrent scrolls only the row: no focus change, no page scroll.
function row(widths, currentIndex, clientWidth, scrollLeft = 0) {
  let left = 0; const items = widths.map((width, index) => { const item = { offsetLeft: 10 + left, offsetWidth: width, current: index === currentIndex }; left += width; return item; });
  return { offsetLeft: 10, clientWidth, scrollWidth: left, scrollLeft, querySelector: () => items.find(item => item.current) ?? null };
}
let r = row([80, 90, 100, 120, 90], 3, 200); revealCurrent(r); assert.equal(r.scrollLeft, 270 + 120 + 24 - 200);
r = row([80, 90, 100, 120, 90], 0, 200, 300); revealCurrent(r); assert.equal(r.scrollLeft, 0);
r = row([80, 90], 1, 400, 0); revealCurrent(r); assert.equal(r.scrollLeft, 0, 'a row that fits is left alone');
r = row([80, 90, 100], 1, 150, 40); revealCurrent(r); assert.equal(r.scrollLeft, 170 + 24 - 150, 'partly hidden item is brought fully into view');
r = row([80, 90, 100], 0, 150); revealItem(r, { offsetLeft: 180, offsetWidth: 100 }); assert.equal(r.scrollLeft, 270 + 24 - 150, 'an item reached by keyboard is revealed');
revealCurrent(null);
assert.ok(!readFileSync('site/lib/reveal-current.ts', 'utf8').match(/focus\(|scrollIntoView|window\.scroll/), 'no focus or page scroll');
console.log(`PASS Shootout navigation: shell marks the requested section and page for ${cases.length} addresses; Research header has no repeated row and themed shortcuts; leaderboard views segmented with their URLs; one set of collection links; route opens the requested tab and view; current item revealed without focus or page scroll.`);
