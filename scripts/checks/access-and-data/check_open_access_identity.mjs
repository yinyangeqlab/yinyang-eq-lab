import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';
import { abuseBindings } from '../../../infra/pulumi/abuse-controls.mjs';
import { isPublicAsset, isOpenSiteDownload, publicAssetBypassPatterns } from '../../../infra/pulumi/public-assets.mjs';

// Open access (invitations off) must give a browser an identity only when that
// browser opens a page. Exercise the real private gate against the real
// migrations in transactional SQLite. Only the application renderer and the
// static asset binding are stubbed. Synthetic data only; no network.
const sql = new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys=ON');
for (const file of readdirSync(new URL('../../../site/drizzle/', import.meta.url)).filter(f => f.endsWith('.sql')).sort()) sql.exec(readFileSync(new URL('../../../site/drizzle/' + file, import.meta.url), 'utf8'));
class Statement {
  constructor(query, args = []) { this.query = query; this.args = args; }
  bind(...args) { return new Statement(this.query, args); }
  async first() { return sql.prepare(this.query).get(...this.args) || null; }
  async all() { return { results: sql.prepare(this.query).all(...this.args) }; }
  async run() { return { meta: { changes: Number(sql.prepare(this.query).run(...this.args).changes) } }; }
}
const DB = { prepare: q => new Statement(q), batch: async statements => { sql.exec('BEGIN'); try { const out = []; for (const s of statements) out.push(await s.run()); sql.exec('COMMIT'); return out; } catch (e) { sql.exec('ROLLBACK'); throw e; } } };
const limiterCalls = [], limiterKeys = [];
const limiterAllows = {};
const assetPaths = [];
const env = {
  DB, PRIVATE_ACCESS_PASSWORD: crypto.randomUUID() + crypto.randomUUID(), ABUSE_RATE_SECRET: crypto.randomUUID() + crypto.randomUUID(),
  ASSETS: { fetch: async request => { assetPaths.push(new URL(request.url).pathname); return new Response('asset'); } },
};
for (const binding of abuseBindings) env[binding.name] = { limit: async ({ key }) => { limiterCalls.push(binding.name); limiterKeys.push([binding.name, key]); return { success: limiterAllows[binding.name] ?? true }; } };

const maintenanceSource = ts.transpileModule(readFileSync('site/lib/maintenance-options.ts', 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const here = path => JSON.stringify(new URL(path, import.meta.url).href);
const gateSource = readFileSync(new URL('../../../infra/pulumi/private-gate.mjs', import.meta.url), 'utf8')
  .replace(/import\s*\{readServiceStatus\}\s*from ["']\.\/service-status\.mjs["'];/, 'const readServiceStatus=async()=>globalThis.fixtureStatus??({active:false});')
  .replace(/from ["']\.\/maintenance-options\.mjs["']/g, 'from ' + JSON.stringify('data:text/javascript;base64,' + Buffer.from(maintenanceSource).toString('base64')))
  .replace('import { invitesEnabled, testerSubject } from "./invite-settings.mjs";', `import {invitesEnabled,testerSubject} from ${here('../../../site/lib/invite-settings.mjs')};`)
  .replace('import { browserPairing, linkedTester } from "./browser-pairing.mjs";', `import {browserPairing,linkedTester} from ${here('../../../site/lib/browser-pairing.mjs')};`)
  .replace('import { sharePageFor, shareHtml, isUnfurlCrawler, isPublicAudioFactRoute } from "./share-pages.mjs";', `import {sharePageFor,shareHtml,isUnfurlCrawler,isPublicAudioFactRoute} from ${here('../../../site/lib/share-pages.mjs')};`)
  .replace('import { withMediaLength } from "./media-response.mjs";', `import {withMediaLength} from ${here('../../../site/lib/worker-media-response.mjs')};`)
  .replace('import { serveWorkerMedia } from "./media-route.mjs";', 'const serveWorkerMedia=async()=>new Response("media");')
  .replace('import app from "./index.js";', `const app={fetch:request=>Response.json({subject:request.headers.get('oai-authenticated-user-id'),session:request.headers.get('x-yinyang-data-session')})};`)
  .replace(/from ["'](\.\/[^"']+)["']/g, (_, relative) => 'from ' + here('../../../infra/pulumi/' + relative.slice(2)));
const gate = (await import('data:text/javascript;base64,' + Buffer.from(gateSource).toString('base64'))).default;

const origin = 'https://fixture.test';
const page = { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Site': 'none', 'Sec-Fetch-User': '?1' };
const linked = { ...page, 'Sec-Fetch-Site': 'same-origin' };
const crossSite = { ...page, 'Sec-Fetch-Site': 'cross-site' };
const script = { 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'script', 'Sec-Fetch-Site': 'same-origin' };
const image = { 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'image', 'Sec-Fetch-Site': 'same-origin' };
const font = { 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Dest': 'font', 'Sec-Fetch-Site': 'same-origin' };
const inAppFetch = { 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Site': 'same-origin', RSC: '1' };
const crawler = { 'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', Accept: 'text/html' };
const send = (path, headers = {}, jar = '', init = {}) => gate.fetch(new Request(origin + path, { ...init, headers: { 'CF-Connecting-IP': '192.0.2.80', ...(jar ? { Cookie: jar } : {}), ...headers } }), env, {});
const rows = () => ['private_tester_invites', 'privacy_accounts', 'privacy_sessions'].map(table => sql.prepare(`SELECT count(*) n FROM ${table}`).get().n);
const cookies = response => response.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
const unchanged = async (label, action) => {
  const before = rows(); const response = await action();
  assert.deepEqual(rows(), before, label + ': creates no identity rows');
  assert.equal(response.headers.getSetCookie().length, 0, label + ': sets no cookie');
  return response;
};

// Invitations are off when no setting row exists (open access by default).
assert.equal(sql.prepare('SELECT count(*) n FROM site_access_settings').get().n, 0);

// 1. Clients that never open a page create nothing.
// Unsigned Sync keeps its existing "link this browser" page.
for (const headers of [{}, crawler, inAppFetch]) assert.equal((await unchanged('unsigned /sync', () => send('/sync', headers))).status, 200);
for (const path of ['/shootout', '/shootout/personal', '/music-library', '/preference-tuning', '/account-sync', '/wp-login.php', '/.env', '/does-not-exist']) {
  for (const headers of [{}, crawler]) {
    const response = await unchanged('no-metadata GET ' + path, () => send(path, headers));
    assert.equal(response.status, 200, path);
    const html = await response.text();
    assert.match(html, /<meta name="robots" content="noindex,nofollow">/);
    assert.match(html, new RegExp(`<form method="post" action="/access\\?return_to=${encodeURIComponent(path).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}">`), path + ' offers an explicit continue form');
  }
}
for (const [label, path, headers] of [
  ['in-app page fetch', '/music-library?_rsc=fixture', inAppFetch], ['image', '/eq-presets/fixture.png', image], ['worklet script', '/dynamic-range-worklet.js', script],
  ['unlisted engine file', '/vendor/peqdb-autoeq/other.js', inAppFetch], ['unlisted guide', '/guides/iem-measurement/unlisted.pdf', inAppFetch], ['iframe', '/shootout', { ...page, 'Sec-Fetch-Dest': 'iframe' }],
]) {
  const response = await unchanged(label, () => send(path, headers));
  assert.equal(response.status, 401, label + ' gets no identity and no private content');
  assert.equal(response.headers.get('cache-control'), 'no-store');
}
for (const internal of ['/music/listening-pool-chunks/fixture/000.bin','/__waveform-peaks/fixture.bin']) {
  assert.equal((await unchanged('internal media', () => send(internal, inAppFetch))).status, 404);
}
assert.equal((await unchanged('withdrawn direct audio', () => send('/music/shantae/1948514459.flac', inAppFetch))).status, 404);
for (const [label, path, headers, status] of [['API', '/api/trials', inAppFetch, 401], ['protected media', '/music/shantae/fixture.flac', { 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'audio' }, 401], ['HEAD', '/shootout', page, 303]]) {
  assert.equal((await unchanged(label, () => send(path, headers, '', label === 'HEAD' ? { method: 'HEAD' } : {}))).status, status, label);
}
// /my-data stays viewable without an identity, as before.
assert.deepEqual(await (await unchanged('my-data without navigation', () => send('/my-data', inAppFetch))).json(), { subject: null, session: null });

// 2. Files that public pages load need no identity at all. They are served by
// the Worker, so the static asset routing (bypass list) is unchanged.
const tourRoot = 'public/android/screens/theme-tour';
const baselineScreens = readdirSync(tourRoot + '/yinyangeq').filter(file => file.endsWith('.webp')).sort();
assert.equal(baselineScreens.length, 25, 'all 25 Companion panels are available');
const tourThemes = ['dark', 'light', 'mono', 'mono-white', 'yinyangeq', 'blue', 'amoled', 'soft-light', 'green'];
const gallery = readFileSync('site/app/android/gallery.tsx', 'utf8');
assert.deepEqual([...gallery.matchAll(/\{ id: "([a-z-]+)", name:/g)].map(match => match[1]), tourThemes);
assert.deepEqual([...gallery.matchAll(/group: "[^"]+", id: "([a-z0-9-]+)"/g)].map(match => match[1] + '.webp').sort(), baselineScreens);
for (const theme of tourThemes) {
  const files = readdirSync(tourRoot + '/' + theme);
  assert.deepEqual(files.filter(file => file.endsWith('.webp')).sort(), baselineScreens, theme + ' has every panel');
  const captures = baselineScreens.map(file => createHash('sha256').update(readFileSync(tourRoot + '/' + theme + '/' + file)).digest('hex'));
  assert.equal(new Set(captures).size, baselineScreens.length, theme + ' shows a distinct image for each panel');
  for (const file of files) assert.ok(isPublicAsset(`/android/screens/theme-tour/${theme}/${file}`), theme + '/' + file);
}
const rejectedScreens = [
  '/sample-assets/guide-figure-03.webp', '/sample-assets/unlisted.webp',
  '/android/screens/manager.png', '/android/screens/theme-tour/mono/unlisted.webp',
  '/android/screens/theme-tour/other/main-eq.webp', '/android/screens/theme-tour/blue/unlisted.webp',
  '/android/screens/theme-tour/blue/nested/main-eq.webp', '/android/screens/theme-tour/other/main-eq.png',
  '/android/screens/theme-tour/blue/main-eq.jpg', '/android/screens/theme-tour/blue/../../private.png',
  '/android/screens/feature-tour/blue/main-eq.png', '/android/screens/phone-eq/unlisted.webp',
];
for (const path of rejectedScreens) assert.equal(isPublicAsset(path), false, path);
const phoneScreens = ['/android/screens/manager.webp', '/android/screens/phone-eq/home.webp', '/android/screens/phone-eq/create-eq.webp'];
for (const path of phoneScreens) assert.ok(existsSync('public' + path), path + ' exists');
const pageFiles = [
  '/sample-assets/guide-figure-02.webp', '/sample-assets/guide-figure-04.webp',
  '/sample-assets/guide-figure-16.webp', '/sample-assets/wallpaper-swatch.webp',
  ...phoneScreens, '/android/screens/theme-tour/blue/main-eq.png', '/android/screens/theme-tour/blue/main-eq.webp',
  '/theme-init.js', '/fonts/public-sans/bold-latin-dace7416.woff2', '/fonts/public-sans/OFL.txt',
  '/android/qudelix-5k-cutout.webp', '/android/qudelix-5k-plus-cutout.webp',
];
for (const path of pageFiles) {
  assert.ok(isPublicAsset(path), path + ' is public');
  assert.ok(!publicAssetBypassPatterns.some(pattern => pattern === '!' + path), path + ' stays Worker-routed');
  assetPaths.length = 0;
  const response = await unchanged('public page file ' + path, () => send(path + '?v=fixture', path.endsWith('.js') ? script : path.endsWith('.woff2') ? font : image));
  assert.equal(await response.text(), 'asset'); assert.deepEqual(assetPaths, [path]);
}
// Wallpaper downloads follow normal site access: not public assets, but they
// need no identity while the site is open (any request kind, including a download navigation).
for (const path of ['/wallpapers/files.json', '/wallpapers/usage.txt', '/wallpapers/yinyang-eq-landscape-4k.mp4', '/wallpapers/yinyang-eq-flying-gear-1080p.jpg', '/wallpapers/yinyang-eq-landscape-set.zip']) {
  assert.equal(isPublicAsset(path), false, path + ' is not a public asset'); assert.ok(isOpenSiteDownload(path));
  for (const [headers, init] of [[inAppFetch, {}], [image, {}], [page, {}], [crawler, {}], [image, { method: 'HEAD' }]]) {
    assetPaths.length = 0;
    const response = await unchanged('open-site download ' + path, () => send(path, headers, '', init));
    assert.equal(response.status, 200); assert.deepEqual(assetPaths, [path]);
  }
}
for (const path of ['/wallpapers', '/wallpapers/', '/wallpapers/nested/file.jpg', '/wallpapers/files.json.bak', '/wallpapers/Upper.JPG', '/wallpapers/x.exe']) {
  assert.equal(isOpenSiteDownload(path), false, path + ' is not a wallpaper download');
}
// The PEQdB engine, its licences and its source archive follow the same rule,
// so a script or download manager can fetch the source without an identity.
// They are exactly the files the gate routes as static assets.
const enginePaths = ['autoeq-wasm.mjs', 'autoeq-wasm.wasm', 'LICENSE', 'COPYING', 'RUNTIME-NOTICES.txt', 'source.tar.gz'].map(name => '/vendor/peqdb-autoeq/' + name);
const gateEngineList = readFileSync(new URL('../../../infra/pulumi/private-gate.mjs', import.meta.url), 'utf8').match(/const peqdbAssetPaths = new Set\((\[[^\]]*\])\.map\(name => "\/vendor\/peqdb-autoeq\/" \+ name\)\);/);
assert.ok(gateEngineList, 'the gate still names its static engine files');
assert.deepEqual(JSON.parse(gateEngineList[1]).map(name => '/vendor/peqdb-autoeq/' + name).sort(), [...enginePaths].sort(), 'open-site engine downloads match the gate\'s static engine files');
for (const path of enginePaths) {
  assert.equal(isPublicAsset(path), false, path + ' is not a public asset'); assert.ok(isOpenSiteDownload(path), path + ' is an open-site download');
  for (const [headers, init] of [[{}, {}], [crawler, {}], [script, {}], [inAppFetch, {}], [page, {}], [crossSite, {}], [{}, { method: 'HEAD' }]]) {
    assetPaths.length = 0;
    const response = await unchanged('open-site engine download ' + path, () => send(path, headers, '', init));
    assert.equal(response.status, 200, path); assert.deepEqual(assetPaths, [path]);
  }
}
for (const path of ['/vendor/peqdb-autoeq/', '/vendor/peqdb-autoeq/other.js', '/vendor/peqdb-autoeq/COPYING/extra', '/vendor/peqdb-autoeq/source.tar.gz.bak', '/vendor/peqdb-autoeq/license', '/vendor/peqdb-autoeq/companion-v1.json', '/vendor/peqdb-autoeq/companion-v2.json', '/vendor/peqdb-autoeq/../peqdb-autoeq/LICENSE', '/vendor/LICENSE']) {
  assert.equal(isOpenSiteDownload(path), false, path + ' is not an engine download');
}
// The phone apps fetch their fitter files without an identity.
for (const path of ['companion-v1.json', 'companion-v1.mjs', 'companion-v2.json', 'companion-v2.mjs'].map(name => '/vendor/peqdb-autoeq/' + name)) {
  assetPaths.length = 0;
  assert.equal((await unchanged('companion fitter ' + path, () => send(path))).status, 200, path); assert.deepEqual(assetPaths, [path]);
}
for (const path of ['companion-v3.json', 'companion-v2.mjs.map'].map(name => '/vendor/peqdb-autoeq/' + name)) {
  assetPaths.length = 0;
  await unchanged('other companion file ' + path, () => send(path)); assert.deepEqual(assetPaths, [], path + ' has no exception');
}
assert.equal((await unchanged('engine POST', () => send('/vendor/peqdb-autoeq/LICENSE', inAppFetch, '', { method: 'POST' }))).status, 401, 'only GET and HEAD are served');
for (const path of ['/wallpapers/nested/file.jpg', '/music/shantae/fixture.flac', '/vendor/peqdb-autoeq/autoeq-wasm.wasm', '/fonts/public-sans/other.woff2', '/dynamic-range-worklet.js', '/eq-presets/fixture.json']) {
  assert.equal(isPublicAsset(path), false, path + ' stays private');
}

// 3. Crossing from another site never replaces an identity: the browser
// withholds SameSite=Strict cookies, so the gate re-enters from this origin.
const beforeBounce = rows();
const bounce = await send('/shootout?mode=open', crossSite);
assert.deepEqual(rows(), beforeBounce, 'cross-site navigation creates no identity rows');
assert.equal(bounce.status, 200);
assert.match(await bounce.text(), /<meta http-equiv="refresh" content="0">/);
assert.equal(bounce.headers.get('cache-control'), 'no-store');
assert.deepEqual(bounce.headers.getSetCookie(), ['__Host-yinyangeq_entry=1; Max-Age=30; Path=/; Secure; HttpOnly; SameSite=Lax'], 'only the short re-entry marker, never an identity');

// 4. A real first page visit creates exactly one identity.
limiterCalls.length = 0;
const first = await send('/shootout', page);
assert.equal(first.status, 200);
assert.deepEqual(rows(), [1, 1, 1], 'one invite, one account and one data session');
assert.ok(limiterCalls.includes('WRITE_IP_LIMIT'), 'new identities use the existing per-IP write limiter');
const visitor = await first.json(), jar = cookies(first);
assert.match(visitor.subject, /^browser:/);
assert.match(jar, /__Host-yinyangeq_tester=/); assert.match(jar, /__Host-yinyangeq_data=/);
for (const flags of first.headers.getSetCookie()) assert.match(flags, /; Secure; HttpOnly; SameSite=Strict$/);

// 5. Existing visitors with cookies keep working for every kind of request.
for (const [label, path, headers] of [['page', '/music-library', linked], ['no-metadata page', '/preference-tuning', {}], ['in-app fetch', '/shootout/personal?_rsc=fixture', inAppFetch], ['cross-site arrival that still carries cookies', '/my-data', crossSite], ['API', '/api/trials', inAppFetch]]) {
  const response = await unchanged('existing visitor ' + label, () => send(path, headers, jar));
  assert.equal(response.status, 200, label);
  assert.equal((await response.json()).subject, visitor.subject, label + ' keeps the same identity');
}
// The same-origin re-entry after a cross-site bounce restores the visitor.
assert.equal((await (await unchanged('bounced re-entry', () => send('/shootout?mode=open', linked, jar))).json()).subject, visitor.subject);

// 6. Browsers without Fetch Metadata can start a session explicitly.
const form = { 'Content-Type': 'application/x-www-form-urlencoded' };
const start = (returnTo, headers = {}, cookieJar = '') => send('/access?return_to=' + encodeURIComponent(returnTo), { ...form, ...headers }, cookieJar, { method: 'POST', body: '' });
for (const [label, headers] of [['cross-site origin', { Origin: 'https://attacker.test' }], ['cross-site metadata', { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'navigate' }], ['same-site sibling', { 'Sec-Fetch-Site': 'same-site' }], ['null origin', { Origin: 'null' }]]) {
  assert.equal((await unchanged('continue form from ' + label, () => start('/music-library', headers))).status, 403, label);
}
const kept = await unchanged('continue form with an existing identity', () => start('/music-library', { Origin: origin }, jar));
assert.equal(kept.status, 303); assert.equal(kept.headers.get('location'), '/music-library');
const started = await start('/music-library?mode=open', { Origin: origin });
assert.equal(started.status, 303); assert.equal(started.headers.get('location'), '/music-library?mode=open');
assert.deepEqual(rows(), [2, 1, 1], 'the continue form creates the access identity');
const legacyJar = cookies(started);
const legacy = await send('/music-library', {}, legacyJar);
assert.deepEqual(rows(), [2, 2, 2], 'its first page view adds the account and data session, as before');
assert.notEqual((await legacy.json()).subject, visitor.subject);
// Old browsers that omit Origin on a same-origin form still work; unsafe return paths are not followed.
const noOrigin = await start('//attacker.test/path', {});
assert.equal(noOrigin.status, 303); assert.equal(noOrigin.headers.get('location'), '/');
assert.deepEqual(rows(), [3, 2, 2]);
// A browser that still reports the re-entry as cross-site proceeds once instead of looping.
const reentry = await send('/shootout', crossSite, '__Host-yinyangeq_entry=1');
assert.equal(reentry.status, 200); assert.match((await reentry.json()).subject, /^browser:/);
assert.deepEqual(rows(), [4, 3, 3]);

// 7. New identities are bounded per network (60 a minute, the existing write
// limiter), even with forged page headers, on a counter separate from submissions.
assert.deepEqual(abuseBindings.find(b => b.name === 'WRITE_IP_LIMIT').simple, { limit: 60, period: 60 });
limiterKeys.length = 0;
await send('/api/trials', { ...inAppFetch, 'Content-Type': 'application/json' }, jar, { method: 'POST', body: '{}' });
await send('/shootout', page);
const writeKeys = limiterKeys.filter(([name]) => name === 'WRITE_IP_LIMIT').map(([, key]) => key);
assert.equal(writeKeys.length, 2); assert.notEqual(writeKeys[0], writeKeys[1], 'new visitors never use up the submission budget');
assert.deepEqual(rows(), [5, 4, 4]);
limiterAllows.WRITE_IP_LIMIT = false;
const limited = await unchanged('rate-limited page visit', () => send('/shootout', page));
assert.equal(limited.status, 429); assert.equal(limited.headers.get('retry-after'), '60'); assert.match(await limited.text(), /Please wait a minute/);
assert.equal((await unchanged('rate-limited continue form', () => start('/shootout', { Origin: origin }))).status, 429);
delete limiterAllows.WRITE_IP_LIMIT;
assert.equal(abuseBindings.length, 6, 'no new abuse binding');
assert.deepEqual(abuseBindings.map(b => b.name), ['ADMISSION_LIMIT', 'SIGNIN_LIMIT', 'WRITE_IP_LIMIT', 'WRITE_LISTENER_LIMIT', 'MEDIA_LISTENER_LIMIT', 'READ_LISTENER_LIMIT']);

// 8. The admin never receives a listener identity.
const ownerLogin = await send('/admin-login', { ...form, Origin: origin }, '', { method: 'POST', body: new URLSearchParams({ password: env.PRIVATE_ACCESS_PASSWORD }) });
assert.equal(ownerLogin.status, 303);
const ownerJar = cookies(ownerLogin);
const listenerRows = () => [sql.prepare('SELECT count(*) n FROM private_tester_invites').get().n, sql.prepare("SELECT count(*) n FROM privacy_accounts WHERE subject_id LIKE 'browser:%'").get().n];
const beforeAdmin = listenerRows();
// The admin keeps its existing 'owner' data session; it never gets a browser identity.
assert.equal((await (await send('/shootout', page, ownerJar)).json()).subject, 'owner');
assert.equal((await start('/shootout', { Origin: origin }, ownerJar)).status, 303);
assert.deepEqual(listenerRows(), beforeAdmin, 'admin visits create no listener identity');

// The gate names the pages a maintenance lock closes, so a page on the maintenance list alone would stay open.
const lockedPage = async (path, lockedFeatures, jar = '') => {
  globalThis.fixtureStatus = { active: true, pauseSubmissions: lockedFeatures.length > 0, lockedFeatures, message: 'Notice' };
  try { const response = await send(path, page, jar); return [response.status, response.headers.get('X-YinYang-Maintenance-Feature')]; } finally { delete globalThis.fixtureStatus; }
};
const eqTools = ['/preference-tuning', '/preference-tuning/quick', '/preference-tuning/guided', '/personal-tuning', '/ear-tuning', '/graph-viewer'];
for (const path of eqTools) {
  for (const url of [path, path + '/']) assert.deepEqual(await lockedPage(url, ['preferenceTuning']), [503, 'preferenceTuning'], `${url} closes with EQ Tools`);
  for (const locks of [[], ['shootouts'], ['listeningPool']]) assert.deepEqual(await lockedPage(path, locks), [200, null], `${path} stays open with ${locks}`);
  assert.deepEqual(await lockedPage(path, ['preferenceTuning'], ownerJar), [200, null], `the admin still opens ${path}`);
}
assert.deepEqual(await lockedPage('/eq-compare', ['preferenceTuning']), [200, null], 'A/B EQs is under Compare and stays open');

// 9. Invitation mode is unchanged: no automatic identities, the form redeems codes.
sql.exec('INSERT INTO site_access_settings(id,invites_enabled) VALUES(1,1)');
for (const headers of [page, crossSite, {}, inAppFetch]) {
  const response = await unchanged('invitation mode', () => send('/shootout', headers));
  assert.equal(response.status, 303); assert.equal(response.headers.get('location'), origin + '/access?return_to=%2Fshootout');
}
assert.equal((await unchanged('invitation form without a code', () => start('/shootout', { Origin: origin }))).status, 403);
// Wallpapers return to normal invitation access.
assetPaths.length = 0;
assert.equal((await unchanged('wallpaper while invitations are on', () => send('/wallpapers/files.json', inAppFetch))).status, 303);
assert.deepEqual(assetPaths, []);
for (const path of enginePaths) assert.equal((await unchanged('engine file while invitations are on', () => send(path, {}))).status, 303, path);
assert.deepEqual(assetPaths, []);
assert.equal((await unchanged('open identity while invitations are on', () => send('/api/trials', inAppFetch, jar))).status, 401);
sql.close();
console.log('PASS open-access identities: only a browser page visit (or the explicit continue form) creates one; crawlers, scanners, subresources, in-app fetches, HEAD, API and media create none; public page files need no identity; wallpapers and the PEQdB engine, licences and source download without one while the site is open; cross-site arrivals keep existing identities; per-network limit of 60 a minute on the existing write limiter; admin and invitation mode unchanged. Synthetic SQLite only.');
