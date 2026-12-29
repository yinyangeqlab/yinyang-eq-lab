import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { isPublicAsset, publicAssetBypassPatterns, serveCompanionTrailer } from '../../../infra/pulumi/public-assets.mjs';
import { FITTER_GUIDE_PATH, SHARE_MOTION_FPS, SHARE_SCENE_SHA256, LISTENING_METHODOLOGY_PATH, sharePages, sharePreviewCards, shareStillCards, sharePageFor, shareHtml, shareImageUrl, shareAnimationUrl, shareMetadataFields, isUnfurlCrawler, isPublicAudioFactRoute, previewTitle } from '../../../site/lib/share-pages.mjs';

assert.equal(createHash("sha256").update(readFileSync(new URL('../../share-artwork/ink-print.webp', import.meta.url))).digest("hex"), SHARE_SCENE_SHA256, "Homepage artwork changed: regenerate the still and motion cards, then update SHARE_SCENE_SHA256 and SHARE_ART_REVISION.");

// Every page route in app/ has its own preview entry (or is a documented alias / dynamic route).
const routes = [];
const walk = (dir, base = '') => { for (const e of readdirSync(dir, { withFileTypes: true })) {
  if (e.name === 'api') continue;
  if (e.isDirectory()) walk(`${dir}/${e.name}`, `${base}/${e.name}`);
  else if (e.name === 'page.tsx') routes.push(base || '/'); } };
walk(fileURLToPath(new URL('../../../site/app', import.meta.url)));
const exempt = new Set(['/personal-tuning', '/home']);
for (const route of routes) {
  if (exempt.has(route) || route.includes('[')) continue;
  assert.ok(sharePageFor(route), `no share preview for ${route}`);
}
assert.equal(sharePageFor('/personal-tuning').path, '/preference-tuning');
assert.equal(sharePageFor('/preference-tuning/').path, '/preference-tuning');
assert.equal(sharePageFor('/nope'), null);

// Cards exist, are the documented size class, and stay within public asset rules.
const publicImages = sharePages.filter(page => !page.private && !page.artworkSlug).map(page => shareImageUrl(page).url);
for (const page of sharePages.filter(page => page.artworkSlug)) {
  const artwork = sharePages.find(card => card.slug === page.artworkSlug);
  assert.ok(artwork, `Unrecognized shared artwork for ${page.path}`);
  assert.deepEqual(shareImageUrl(page), shareImageUrl(artwork));
  assert.deepEqual(shareAnimationUrl(page), shareAnimationUrl(artwork));
}
assert.equal(new Set(publicImages).size, publicImages.length, 'Each shareable page has its own preview image');
for (const page of [...sharePages, ...shareStillCards]) {
  if (page.image) {
    assert.ok(existsSync(new URL(`../../../public${page.image.path}`, import.meta.url)), `missing still card for ${page.slug}`);
    assert.ok(isPublicAsset(page.image.path));
    continue;
  }
  assert.ok(existsSync(new URL(`../../../public/share/${page.slug}.jpg`, import.meta.url)), `missing card ${page.slug}`);
  assert.ok(isPublicAsset(`/share/${page.slug}.jpg`));
  assert.ok(page.description.length <= 200, `${page.path} description too long for a preview`);
}
for (const slug of ['blind-research', 'open-comparison', 'rankings']) assert.ok(existsSync(new URL(`../../../public/share/${slug}.jpg`, import.meta.url)));
assert.equal(isPublicAsset('/share/../api/x.jpg'), false);
assert.equal(isPublicAsset('/share/a/b.jpg'), false);
assert.equal(isPublicAsset('/share/card.png'), false);
assert.ok(publicAssetBypassPatterns.includes('!/share/*'));
for (const path of ['/brand-mark.svg', '/brand-header.svg', '/favicon.svg', '/brand-favicon.png', '/brand-yin-yang.png', '/welcome-headphone-carpet.webp', '/welcome-iem-carpet.webp']) {
  assert.ok(existsSync(new URL(`../../../public${path}`, import.meta.url)), `missing public brand asset ${path}`);
  assert.ok(isPublicAsset(path));
  assert.ok(publicAssetBypassPatterns.includes(`!${path}`));
}
assert.equal(isPublicAsset('/private/brand-mark.svg'), false);
const companionPreview = '/android/screens/ui-preview-v4';
for (const theme of ['blue', 'amoled', 'light', 'green']) {
  for (const screen of ['eq', 'presets', 'match', 'compare', 'output', 'audio', 'device', 'usb', 'mixer', 'debug']) {
    const path = `${companionPreview}/${theme}/${screen}.webp`;
    assert.ok(existsSync(new URL(`../../../public${path}`, import.meta.url)), `missing Companion preview ${path}`);
    assert.ok(isPublicAsset(path));
    assert.ok(publicAssetBypassPatterns.includes(`!${path}`));
  }
  assert.ok(isPublicAsset(`/android/screens/${theme}/collection.webp`));
}
assert.equal(isPublicAsset(companionPreview + '/blue/unlisted.webp'), false);
assert.ok(publicAssetBypassPatterns.length + 1 <= 100, 'Cloudflare Worker routing rule limit');
const brand = name => readFileSync(new URL(`../../../public/${name}`, import.meta.url), 'utf8');
assert.equal(brand('favicon.svg'), brand('brand-mark.svg'));
for (const color of ['#db4b5c', '#3f6ac0']) {
  assert.ok(brand('brand-mark.svg').includes(color) && brand('brand-header.svg').includes(color), 'Brand marks share the red and cobalt palette');
}
for (const [name, size] of [['brand-favicon.png', 64], ['brand-yin-yang.png', 180]]) {
  const { width, height, hasAlpha } = await sharp(fileURLToPath(new URL(`../../../public/${name}`, import.meta.url))).metadata();
  assert.deepEqual([width, height, hasAlpha], [size, size, true]);
}

// Variants and private pages.
assert.equal(sharePageFor('/shootout', '?tab=rankings').slug, 'rankings');
assert.equal(sharePageFor('/shootout', '?mode=open').slug, 'open-comparison');
assert.equal(previewTitle(sharePageFor('/shootout', '?tab=rankings')), 'Research Rankings');
assert.equal(sharePageFor('/shootout', '?tab=other').slug, 'shootout');
assert.notEqual(previewTitle(sharePageFor('/shootout', '?tab=rankings')), previewTitle(sharePageFor('/shootout')));
const priv = shareHtml(sharePageFor('/owner-research'));
assert.match(priv, /noindex/);
assert.doesNotMatch(priv, /admin/i, 'private pages must not name themselves');
assert.equal(shareMetadataFields('/owner-research').robots.index, false);
const tuningStill = shareImageUrl(sharePageFor('/preference-tuning'));
assert.deepEqual(shareMetadataFields('/preference-tuning').openGraph.images, [tuningStill]);
assert.deepEqual(shareMetadataFields('/preference-tuning').twitter.images, [tuningStill.url]);
assert.match(shareImageUrl(sharePageFor('/owner-research')).url, /\/share\/private\.jpg\?v=/);
for (const page of sharePages.filter(page => page.private)) {
  assert.equal(shareImageUrl(page).url, shareImageUrl(sharePageFor('/my-data')).url, 'Private pages share one card');
  assert.equal(shareAnimationUrl(page), null);
}
assert.doesNotMatch(priv, /-motion\./);
assert.equal(isPublicAsset('/share/a/b-motion.webp'), false);
assert.equal(isPublicAsset('/share/card.gif'), false);
assert.equal(isPublicAsset('/share/card.webp'), false);
assert.equal(isPublicAsset('/share/../private-motion.avif'), false);

// The drawing scripts and the page list agree: each card has a scene, and each scene belongs to a card.
const sceneSource = readFileSync(new URL('../../share-scenes/render.mjs', import.meta.url), 'utf8');
const scenes = [...sceneSource.slice(sceneSource.indexOf('SCENE_REST = {'), sceneSource.indexOf('};', sceneSource.indexOf('SCENE_REST = {'))).matchAll(/"?([a-z][a-z-]*)"?: [.\d]+/g)].map(match => match[1]);
assert.deepEqual(scenes.sort(), [...sharePreviewCards, ...shareStillCards].map(page => page.slug).sort());

const openGraphImages = html => [...html.matchAll(/property="og:image" content="([^"]+)"/g)].map(match => match[1]);
assert.equal(new Set(sharePreviewCards.map(page => page.slug)).size, sharePreviewCards.length);
for (const page of sharePreviewCards) {
  const motion = shareAnimationUrl(page);
  assert.ok(motion, `missing motion metadata for ${page.slug}`);
  const path = new URL(motion.url).pathname;
  assert.ok(isPublicAsset(path));
  const card = new URL(`../../../public${path}`, import.meta.url);
  assert.ok(statSync(card).size < 5 * 1024 * 1024, `${page.slug} exceeds the share-card size budget`);
  const metadata = await sharp(fileURLToPath(card)).metadata();
  assert.deepEqual([metadata.format, metadata.width, metadata.height], ['webp', motion.width, motion.height]);
  assert.ok(metadata.pages > 1 && metadata.loop === 0, `${page.slug} must loop multiple frames`);
  assert.ok(metadata.delay.length === metadata.pages && metadata.delay.every(delay => delay >= 16), `${page.slug} must time every frame`);
  // WebP can coalesce consecutive identical rendered frames into one hold.
  const frameMs = 1000 / SHARE_MOTION_FPS;
  let duration = 0;
  for (const delay of metadata.delay) {
    duration += delay;
    const tick = Math.round(duration / frameMs);
    assert.ok(Math.abs(duration - tick * frameMs) <= 1.1, `${page.slug} frame is off the ${SHARE_MOTION_FPS} Hz timeline`);
  }
  assert.ok(Math.abs(duration - motion.seconds * 1000) <= 1.1, `${page.slug} has the wrong loop duration`);
  const firstFrame = await sharp(fileURLToPath(card), { page: 0 }).resize(128, 68).raw().toBuffer();
  const otherFrame = await sharp(fileURLToPath(card), { page: Math.floor(metadata.pages * .45) }).resize(128, 68).raw().toBuffer();
  assert.ok(!firstFrame.equals(otherFrame), `${page.slug} frames must visibly change`);
  const still = shareImageUrl(page);
  const stillMetadata = await sharp(fileURLToPath(new URL('../../../public' + new URL(still.url).pathname, import.meta.url))).metadata();
  assert.deepEqual([stillMetadata.format, stillMetadata.width, stillMetadata.height], ['jpeg', still.width, still.height]);
  assert.equal(stillMetadata.chromaSubsampling, '4:4:4');
  assert.equal(new URL(motion.url).search, new URL(still.url).search);
  assert.ok(new URL(motion.url).searchParams.get('v'), 'New artwork has a distinct cache key');
  assert.deepEqual(openGraphImages(shareHtml(page)), [still.url], `${page.slug} must offer a single still card`);
  const html = shareHtml(page, { animated: true });
  assert.deepEqual(openGraphImages(html), [motion.url], `${page.slug} must offer a single motion card`);
  assert.ok(html.includes(`property="og:image:type" content="${motion.type}"`));
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.doesNotMatch(html, /twitter:image/, 'Discord receives only one image URL');
}
assert.doesNotMatch(previewTitle(sharePageFor('/privacy')), /YinYang EQ$/, 'site name is already shown by og:site_name');

// Escaping: copy is escaped even if it ever contains markup.
const html = shareHtml({ path: '/x', slug: 'x', title: 'A "quoted" <b>', description: "it's <script>" });
assert.doesNotMatch(html, /<script>/); assert.match(html, /&quot;quoted&quot;/);

// Crawler detection.
for (const ua of ['Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)', 'Twitterbot/1.0', 'Slackbot-LinkExpanding 1.0', 'facebookexternalhit/1.1', 'TelegramBot (like TwitterBot)', 'WhatsApp/2.23', 'LinkedInBot/1.0'])
  assert.ok(isUnfurlCrawler(ua), ua);
for (const ua of ['Mozilla/5.0 (X11; Linux x86_64) Firefox/130.0', 'Googlebot/2.1', '', null, undefined, 'x'.repeat(700) + 'Discordbot'])
  assert.equal(isUnfurlCrawler(ua), false, String(ua).slice(0, 30));

// The real gate fragments: crawler unfurl, then public shootout routing.
const source = readFileSync(new URL('../../../infra/pulumi/private-gate.mjs', import.meta.url), 'utf8');
const start = source.indexOf('    // Link-preview crawlers'), end = source.indexOf('    const password = env.PRIVATE_ACCESS_PASSWORD;', start);
assert.ok(start > 0 && end > start);
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const gate = new AsyncFunction('request', 'env', 'context', 'app', 'preDatabaseGuard', 'boundedBody', 'sharePageFor', 'shareHtml', 'isUnfurlCrawler', 'isPublicAsset', 'isPublicAudioFactRoute',
  `const url=new URL(request.url),path=url.pathname;${source.slice(start, end)}return null;`);
let forwarded = null;
const app = { fetch: async request => { forwarded = request; return new Response('app'); } };
const run = (path, init = {}, guard = async () => null) => { forwarded = null; return gate(new Request('https://fixture.invalid' + path, init), {}, {}, app, guard, async r => r, sharePageFor, shareHtml, isUnfurlCrawler, isPublicAsset, isPublicAudioFactRoute); };

const discord = { 'User-Agent': 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)' };
for (const path of [...sharePages.map(page => page.path), '/personal-tuning', '/shootout?mode=blind', '/shootout?mode=open', '/shootout?tab=rankings', '/android?tour=phone-eq', '/listen?mode=personal', '/listen?mode=blind', '/listen?mode=open']) {
  const response = await run(path, { headers: discord });
  assert.equal(response.status, 200, path); assert.equal(forwarded, null, 'crawler preview must not reach the app'); assert.match(response.headers.get('Content-Type'), /text\/html/);
  assert.equal(response.headers.get('Vary'), 'User-Agent');
  assert.match(response.headers.get('Cache-Control'), /\bprivate\b/, 'Shared HTTP caches must not mix crawler variants');
  const url = new URL(path, 'https://fixture.invalid');
  const page = sharePageFor(url.pathname, url.search);
  assert.deepEqual(openGraphImages(await response.text()), [(shareAnimationUrl(page) ?? shareImageUrl(page)).url]);
}
for (const agent of ['Slackbot-LinkExpanding 1.0', 'Twitterbot/1.0', 'facebookexternalhit/1.1']) {
  const response = await run('/ear-tuning', { headers: { 'User-Agent': agent } });
  assert.deepEqual(openGraphImages(await response.text()), [shareImageUrl(sharePageFor('/ear-tuning')).url]);
}
const refreshedPreviews = [
  ['/terms', 'Terms of Use', '/share/terms.jpg'],
  ['/wallpapers', 'Wallpapers', '/share/wallpapers.jpg'],
  ['/miscellaneous', 'Miscellaneous', '/share/miscellaneous.jpg'],
  ['/glossary/audio-facts', 'Audio Fact Checks', '/share/audio-facts.jpg'],
  ['/glossary/methodology', 'Listening and EQ Methodology', '/share/listening-methodology.jpg'],
  ['/', 'YinYang EQ', '/share/welcome.jpg'],
  [FITTER_GUIDE_PATH, 'EQ Fitter Benchmark', '/share/eq-fitter-benchmark-all-band.jpg'],
  ['/preference-tuning/guided', 'Guided Personal EQ', '/share/guided-personal-eq.jpg'],
  ['/preference-tuning/quick', 'Quick AutoEQ', '/share/quick-autoeq.jpg'],
];
for (const [path, title, assetPath] of refreshedPreviews) {
  const page = sharePageFor(path);
  const image = shareImageUrl(page);
  assert.equal(previewTitle(page), title);
  const motion = shareAnimationUrl(page);
  assert.equal(Boolean(motion), path === '/preference-tuning/quick', `${path} animation`);
  assert.equal(new URL(image.url).pathname, assetPath);
  const filename = fileURLToPath(new URL('../../../public' + assetPath, import.meta.url));
  const jpeg = await sharp(filename).metadata();
  assert.deepEqual([jpeg.format, jpeg.width, jpeg.height], ['jpeg', image.width, image.height]);
  assert.ok(statSync(filename).size < 5 * 1024 * 1024);
  const metadata = shareMetadataFields(path);
  assert.deepEqual(metadata.openGraph.images, [image]);
  assert.deepEqual(metadata.twitter.images, [image.url]);
  for (const headers of [discord, { 'User-Agent': 'Slackbot-LinkExpanding 1.0' }]) {
    const response = await run(path + '?run=fixture-secret', { headers });
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.equal(forwarded, null);
    assert.equal(response.headers.get('X-Robots-Tag'), page.noIndex ? 'noindex, nofollow' : null);
    assert.deepEqual(openGraphImages(html), [headers === discord && motion ? motion.url : image.url]);
    assert.ok(html.includes(`property="og:url" content="https://yinyangeq.com${path}"`));
    assert.doesNotMatch(html, /fixture-secret/);
  }
}
assert.ok(existsSync(new URL('../../../public/share/eq-fitter-benchmark.jpg', import.meta.url)), 'Posts that already use the old chart still load it');
assert.doesNotMatch(readFileSync(new URL('../../../site/components/eq-fitting-guide.tsx', import.meta.url), 'utf8'), /share\/eq-fitter-benchmark\.jpg|Original chart/, 'The guide no longer links the old chart');
const phoneShare = sharePageFor("/android", "?tour=phone-eq");
assert.equal(previewTitle(phoneShare), "YYEQ PhoneEQ");
assert.equal(shareAnimationUrl(phoneShare), null);
const phoneImage = shareImageUrl(phoneShare);
const phoneJPEG = await sharp(fileURLToPath(new URL('../../../public' + new URL(phoneImage.url).pathname, import.meta.url))).metadata();
assert.deepEqual([phoneJPEG.format, phoneJPEG.width, phoneJPEG.height], ['jpeg', phoneImage.width, phoneImage.height]);
for (const headers of [discord, { 'User-Agent': 'Slackbot-LinkExpanding 1.0' }]) {
  const response = await run('/android?tour=phone-eq&key=fixture-secret', { headers });
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.deepEqual(openGraphImages(html), [phoneImage.url]);
  assert.match(html, /property="og:url" content="https:\/\/yinyangeq.com\/android\?tour=phone-eq"/);
  assert.doesNotMatch(html, /fixture-secret/);
}
const guidedPath = '/preference-tuning/guided';
assert.deepEqual(shareMetadataFields(guidedPath).robots, { index: false, follow: false });
assert.equal(await run(guidedPath), null, 'Ordinary Guided Personal EQ visits follow the normal access path');
assert.equal(await run(guidedPath, { method: 'POST', headers: discord }), null);
for (const method of ['GET', 'HEAD']) assert.equal((await run(FITTER_GUIDE_PATH, { method })).status, 200);
assert.equal(await run(FITTER_GUIDE_PATH, { method: 'POST' }), null, 'Only read requests bypass admission for the guide');
assert.equal(await run(`${FITTER_GUIDE_PATH}/private`), null, 'Only the standalone guide path is public');
assert.equal(previewTitle(sharePageFor('/glossary')), 'Glossary');

const methodologyGuide = sharePageFor(LISTENING_METHODOLOGY_PATH);
assert.equal(previewTitle(methodologyGuide), 'Listening and EQ Methodology');
const methodologyPreview = await (await run(LISTENING_METHODOLOGY_PATH, { headers: discord })).text();
assert.ok(methodologyPreview.includes(`property="og:url" content="https://yinyangeq.com${LISTENING_METHODOLOGY_PATH}"`));
for (const method of ['GET', 'HEAD']) assert.equal((await run(LISTENING_METHODOLOGY_PATH, { method })).status, 200);
assert.equal(await run(LISTENING_METHODOLOGY_PATH, { method: 'POST' }), null);
assert.equal(await run(`${LISTENING_METHODOLOGY_PATH}/private`), null);

const measurementPath = '/glossary/iem-measurement';
const measurementPage = sharePageFor(measurementPath);
const measurementStill = shareImageUrl(measurementPage);
const measurementAsset = new URL(measurementStill.url);
assert.equal(previewTitle(measurementPage), 'Your First IEM Measurement with a 711 Coupler');
assert.equal(measurementAsset.pathname, '/share/iem-measurement-guide.jpg');
assert.equal(shareAnimationUrl(measurementPage), null);
assert.deepEqual(shareMetadataFields(measurementPath).openGraph.images, [measurementStill]);
const measurementJpeg = await sharp(fileURLToPath(new URL('../../../public' + measurementAsset.pathname, import.meta.url))).metadata();
assert.deepEqual([measurementJpeg.format, measurementJpeg.width, measurementJpeg.height], ['jpeg', measurementStill.width, measurementStill.height]);
for (const headers of [discord, { 'User-Agent': 'Slackbot-LinkExpanding 1.0' }, { 'User-Agent': 'Twitterbot/1.0' }]) {
  const response = await run(measurementPath, { headers });
  assert.equal(response.status, 200);
  assert.equal(forwarded, null, 'The guide share preview does not reach the app');
  const html = await response.text();
  assert.deepEqual(openGraphImages(html), [measurementStill.url]);
  assert.ok(html.includes('property="og:image:type" content="image/jpeg"'));
  assert.ok(html.includes(`property="og:url" content="https://yinyangeq.com${measurementPath}"`));
}

assert.match(await (await run('/shootout?mode=open', { headers: discord })).text(), /open-comparison-motion\.webp/);
for (const [path, slug] of [['/shootout?tab=rankings', 'rankings'], ['/my-data', 'private']]) {
  const page = sharePageFor(new URL(path, 'https://yinyangeq.com').pathname, new URL(path, 'https://yinyangeq.com').search);
  assert.equal(page.slug, slug);
  assert.deepEqual(openGraphImages(await (await run(path, { headers: discord })).text()), [shareImageUrl(page).url], `${path} has a still card in Discord too`);
}
assert.equal((await run('/preference-tuning', { method: 'HEAD', headers: discord })).status, 200);
assert.equal(await run('/preference-tuning', { method: 'POST', headers: discord }), null, 'crawler shortcut is read-only');
assert.equal(await run('/preference-tuning'), null, 'ordinary visitors still hit the gate');
assert.equal(await run('/api/my-data', { headers: discord }), null, 'API routes are never answered as previews');
assert.equal(await run('/music/private.mp3', { headers: discord }), null);
assert.equal(isPublicAsset('/wallpapers/yinyang-eq-landscape-4k.mp4'), false, 'wallpaper downloads follow normal site access');
assert.equal(await run('/wallpapers/files.json', { headers: discord }), null, 'wallpaper downloads do not use crawler admission');

// Shootout routes: public, guarded, identity stripped, and nothing broader.
const dirty = { Cookie: '__Host-yinyangeq_owner=forged', Authorization: 'Bearer owner', 'oai-authenticated-user-id': 'owner', 'x-yinyang-data-session': 'forged' };
for (const [path, method] of [['/s/k7m2q9xwab', 'GET'], ['/s/k7m2q9xwab/card.png', 'GET'], ['/s/k7m2q9xwab/results', 'GET'], ['/embed/k7m2q9xwab', 'GET'], ['/share-shootout', 'GET'], ['/api/embed-shootouts', 'POST'], ['/api/embed-shootouts/k7m2q9xwab', 'GET'], ['/api/embed-shootouts/k7m2q9xwab/votes', 'POST']]) {
  const response = await run(path, { method, headers: dirty, body: method === 'POST' ? '{}' : undefined });
  assert.equal(response?.status, 200, `${method} ${path}`);
  for (const name of ['cookie', 'authorization', 'oai-authenticated-user-id', 'x-yinyang-data-session']) assert.equal(forwarded.headers.get(name), null, `${name} stripped on ${path}`);
}
const managing = await run('/api/embed-shootouts/k7m2q9xwab/results', { method: 'GET', headers: { ...dirty, Authorization: 'Bearer ' + 'A'.repeat(43) } });
assert.equal(managing.status, 200);
assert.equal(forwarded.headers.get('authorization'), 'Bearer ' + 'A'.repeat(43), 'manage key reaches only the results endpoint');
assert.equal(forwarded.headers.get('cookie'), null);
assert.equal((await run('/s/k7m2q9xwab', { method: 'POST', body: '{}' })), null, 'shootout pages are read-only');
for (const path of ['/s/short', '/s/k7m2q9xwab/extra', '/embed/k7m2q9xwab/card.png.x', '/api/embed-shootouts/k7m2q9xwab/other', '/api/embed-shootouts/../my-data', '/s/K7M2Q9XWAB'])
  assert.equal(await run(path), null, `${path} must stay gated`);
const limitedResponse = new Response('slow down', { status: 429 });
assert.equal(await run('/api/embed-shootouts', { method: 'POST', body: '{}' }, async () => limitedResponse), limitedResponse, 'edge burst protection runs before the app');
assert.equal(forwarded, null);
console.log('PASS share previews: every page route has a preview, cards exist, crawlers get public copy only, shootout routes are public yet guarded and stripped of identity, and other routes stay gated.');

const eq = shareMetadataFields('/eq-compare');
assert.equal(eq.openGraph.title, 'A/B EQs');
assert.deepEqual(eq.robots, { index: false, follow: false });
for (const [agent, artwork] of [[discord['User-Agent'], 'eq-compare-motion.webp'], ['Slackbot-LinkExpanding 1.0', 'eq-compare.jpg']]) {
  const response = await run('/eq-compare', { headers: { 'User-Agent': agent } });
  assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  const body = await response.text();
  assert.match(body, /property="og:title" content="A\/B EQs"/);
  assert.match(body, /noindex,nofollow/);
  assert.equal(new URL(openGraphImages(body)[0]).pathname, `/share/${artwork}`);
}
console.log('PASS A/B EQs has dedicated previews and remains noindex.');

for (const path of ["/android/companion-tour.mp4", "/android/companion-btfo.mp4", "/android/companion-btfo-hd.mp4", "/android/companion-btfo-landscape.mp4"]) {
  assert.ok(isPublicAsset(path));
  assert.ok(!publicAssetBypassPatterns.includes("!" + path));
}
for (const path of ["/android/companion-btfo.mp4?v=yyeq5k", "/android/companion-btfo-landscape.mp4"]) {
  const movie = "https://yinyangeq.com" + path;
  const binding = { async fetch(request) {
    assert.equal(request.headers.get("range"), null);
    assert.equal(request.url, movie);
    return new Response(request.method === "HEAD" ? null : "012345", { headers: { ETag: '"movie"' } });
  } };
  for (const [range, status, bounds, text] of [
    ["bytes=0-1", 206, "bytes 0-1/6", "01"], ["bytes=3-", 206, "bytes 3-5/6", "345"],
    ["bytes=-2", 206, "bytes 4-5/6", "45"], ["bytes=8-", 416, "bytes */6", ""],
    ["bytes=0-1,4-5", 200, null, "012345"]
  ]) {
    const res = await serveCompanionTrailer(new Request(movie, {headers:{ Range: range }}), binding);
    assert.equal(res.status, status);
    assert.equal(res.headers.get("Content-Range"), bounds);
    assert.equal(await res.text(), text);
  }
}
