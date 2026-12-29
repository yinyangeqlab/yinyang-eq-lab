import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import ts from "typescript";
import * as React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { Share2 } from "lucide-react";
import * as share from "../../../site/lib/share-pages.mjs";

const { SITE_ORIGIN, sharePageFor, sharePages, shareHtml, shareImageUrl, shareAnimationUrl, previewTitle } = share;
const aliasDestinations = new Map([
  ["/android/download", "/android"],
  ["/q5k4android", "/android"],
  ["/q5k4android/trailer", "/android/trailer"],
  ["/q5k4android/trailer/portrait", "/android/trailer/portrait"],
  ["/home", "/"],
  ["/personal-tuning", "/preference-tuning"],
  ["/discover", "/shootout?tab=rankings"],
]);
const queryDestinations = new Map([
  ["/android?tour=phone-eq", ["phone-eq", "YYEQ PhoneEQ"]],
  ["/listen?mode=personal", ["personal", "Personal Tournament"]],
  ["/listen?mode=blind", ["blind-research", "Blind Research"]],
  ["/listen?mode=bring", ["blind-research", "Blind Research"]],
  ["/listen?mode=open", ["open-comparison", "Open Comparison"]],
  ["/shootout?mode=blind", ["blind-research", "Blind Research"]],
  ["/shootout?mode=bring", ["blind-research", "Blind Research"]],
  ["/shootout?mode=open", ["open-comparison", "Open Comparison"]],
  ["/shootout?tab=rankings", ["rankings", "Research Rankings"]],
  ["/shootout?tab=measurements", ["private", "Private Page"]],
  ["/shootout?tab=profile", ["private", "Private Page"]],
  ["/shootout?tab=eqs", ["private", "Private Page"]],
  ["/shootout?tab=upload", ["private", "Private Page"]],
  ["/shootout?tab=music", ["song-suggestions", "Song Suggestions"]],
  ["/music-library?view=suggestions", ["song-suggestions", "Song Suggestions"]],
]);

function cardFor(href) {
  const { pathname, search } = new URL(href, SITE_ORIGIN);
  const page = sharePageFor(pathname, search);
  assert.ok(page, `Missing preview for ${href}`);
  return page;
}

function checkDestination(href, expected = href) {
  const page = cardFor(href);
  const destination = SITE_ORIGIN + expected;
  for (const animated of [false, true]) {
    const html = shareHtml(page, { animated });
    assert.ok(html.includes(`<link rel="canonical" href="${destination}">`), href);
    assert.ok(html.includes(`<meta property="og:url" content="${destination}">`), href);
    assert.ok(html.includes(`href="${destination}">Open YinYang EQ</a>`), href);
    assert.ok(!html.includes("fixture-secret"), `Private input echoed by ${href}`);
    const asset = (animated ? shareAnimationUrl(page) : null) ?? shareImageUrl(page);
    assert.ok(html.includes(`<meta property="og:image" content="${asset.url}">`), href);
    if (page.private || page.noIndex) assert.ok(html.includes('content="noindex,nofollow"'), href);
  }
}

for (const { path } of sharePages) checkDestination(path);
for (const [alias, destination] of aliasDestinations) checkDestination(alias, destination);
for (const [destination, [slug, title]] of queryDestinations) {
  const page = cardFor(destination);
  assert.equal(page.slug, slug, destination);
  assert.equal(previewTitle(page), title, destination);
  checkDestination(`${destination}&key=fixture-secret`, destination);
}
checkDestination("/shootout?tab=rankings&mode=open", "/shootout?mode=open");
checkDestination("/shootout?mode=unknown&tab=rankings", "/shootout?tab=rankings");
checkDestination("/shootout?tab=shootout", "/shootout");
checkDestination("/shootout?tab=unknown", "/shootout");
for (const route of ["/android?tour=phone-eq", "/listen?mode=personal", "/listen?mode=blind", "/listen?mode=open"]) {
  const url = new URL(route, SITE_ORIGIN);
  const metadata = share.shareMetadataFields(url.pathname, url.search);
  assert.equal(metadata.alternates.canonical, route);
  assert.equal(metadata.openGraph.url, route);
  assert.deepEqual(metadata.openGraph.images, [shareImageUrl(cardFor(route))]);
}
assert.equal(cardFor("/android?tour=qudelix").slug, "qudelix-companion");
checkDestination("/android?tour=qudelix", "/android?tour=qudelix");
assert.equal(cardFor("/android?tour=unknown").slug, "android");
checkDestination("/my-data?trial=fixture-secret", "/my-data");
checkDestination("/sync-recovery?key=fixture-secret", "/sync-recovery");
checkDestination("/participation?review=1&return_to=fixture-secret", "/participation");
assert.equal(sharePageFor("/does-not-exist"), null);
assert.equal(sharePageFor("/api/my-data"), null);

function* sourceFiles(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) yield* sourceFiles(new URL(`${entry.name}/`, directory));
    else if (/\.tsx?$/.test(entry.name)) yield new URL(entry.name, directory);
  }
}

const linkedPages = new Set();
for (const directory of ["site/app", "site/components", "site/lib"]) {
  for (const file of sourceFiles(new URL(`../../../${directory}/`, import.meta.url))) {
    const ast = ts.createSourceFile(file.pathname, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
    function visit(node) {
      const href = (ts.isJsxAttribute(node) || ts.isPropertyAssignment(node)) && node.name.getText(ast) === "href" && node.initializer;
      const value = href && (ts.isJsxExpression(href) ? href.expression : href);
      if (value && ts.isStringLiteralLike(value) && value.text.startsWith("/")) {
        const url = new URL(value.text, SITE_ORIGIN);
        const asset = new URL(`../../../public${url.pathname}`, import.meta.url);
        if (url.origin === SITE_ORIGIN && !/^\/(?:api|vendor)\//.test(url.pathname) && !/\.[^/]+$/.test(url.pathname)
          && !statSync(asset, { throwIfNoEntry: false })?.isFile()) {
          cardFor(url);
          linkedPages.add(url.pathname + url.search);
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
  }
}
assert.ok(linkedPages.size > 20, "The link audit must cover navigation and in-page links");

function loadSource(file, dependencies) {
  const source = readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  const requireFixture = name => {
    assert.ok(Object.hasOwn(dependencies, name), `Missing dependency fixture ${name} for ${file}`);
    return dependencies[name];
  };
  new Function("require", "exports", outputText)(requireFixture, exports);
  return exports;
}

for (const [file, path] of [["site/app/discover/page.tsx", "/discover"], ["site/app/personal-tuning/page.tsx", "/personal-tuning"]]) {
  const { default: route } = loadSource(file, { "next/navigation": { redirect(url) { throw new Error(url); } } });
  assert.throws(route, { message: aliasDestinations.get(path) }, `Preview must match the redirect for ${path}`);
}

// The shared Phone EQ URL must render a download/installation landing page, not
// the Qudelix hero. Exercise the real server page and real share-button markup.
const androidShareButtons = loadSource("site/app/android/share-button.tsx", {
  "react": React, "react/jsx-runtime": jsxRuntime, "lucide-react": { Share2 }, "@/lib/share-pages.mjs": share,
});
// Run the actual handler with a synthetic navigator. No clipboard, OS share
// sheet or production page is touched by this test.
const statusUpdates = [];
const syntheticControls = loadSource("site/app/android/share-button.tsx", {
  "react": { useState: initial => [initial, value => statusUpdates.push(value)] },
  "react/jsx-runtime": jsxRuntime, "lucide-react": { Share2 }, "@/lib/share-pages.mjs": share,
});
const shareElement = syntheticControls.SharePhoneEq();
assert.equal(shareElement.props.url, SITE_ORIGIN + share.PHONE_EQ_SHARE_PATH);
const shareControl = shareElement.type(shareElement.props);
const click = shareControl.props.children[0].props.onClick;
const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
try {
  let copied, shared;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { share: async info => { shared = info; } } });
  await click();
  assert.equal(shared.url, SITE_ORIGIN + share.PHONE_EQ_SHARE_PATH);
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { clipboard: { writeText: async url => { copied = url; } } } });
  await click();
  assert.equal(copied, SITE_ORIGIN + share.PHONE_EQ_SHARE_PATH);
  assert.equal(statusUpdates.at(-1), "copied");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { clipboard: { writeText: async () => { throw new Error("blocked"); } } } });
  await click();
  assert.equal(statusUpdates.at(-1), "manual");
} finally {
  if (oldNavigator) Object.defineProperty(globalThis, "navigator", oldNavigator);
  else delete globalThis.navigator;
}
const android = loadSource("site/app/android/page.tsx", {
  "react/jsx-runtime": jsxRuntime,
  "@/components/companion-app-brand": { phoneEqIconSrc: "/android/phone-eq.png", DownloadAppManager: () => null },
  "@/lib/share-metadata": { shareMetadata: share.shareMetadataFields }, "./style.css": {},
  "./trailer-player": { TrailerPlayer: () => null }, "./gallery": { CompanionGallery: () => null },
  "./share-button": androidShareButtons,
});
const phoneQuery = { searchParams: Promise.resolve({ tour: "phone-eq" }) };
const phonePageHtml = renderToStaticMarkup(await android.default(phoneQuery));
assert.match(phonePageHtml, /<h1 id="phone-eq-title"/);
assert.match(phonePageHtml, /Download PhoneEQ/);
assert.match(phonePageHtml, /Share PhoneEQ/);
assert.match(phonePageHtml, /Android 13 or newer/);
assert.match(phonePageHtml, /Set Up Shizuku/);
assert.doesNotMatch(phonePageHtml, /companion-hero/);
assert.equal((await android.generateMetadata(phoneQuery)).openGraph.url, share.PHONE_EQ_SHARE_PATH);
const fullAndroidPageHtml = renderToStaticMarkup(await android.default({ searchParams: Promise.resolve({}) }));
assert.match(fullAndroidPageHtml, /<h1 id="companion-title"/);
assert.match(fullAndroidPageHtml, /href="\/android\?tour=phone-eq"/);
assert.match(fullAndroidPageHtml, /Share PhoneEQ/);
assert.match(fullAndroidPageHtml, /Share app features/);

const id = "k7m2q9xwab";
const sharedTitle = "Synthetic blind shootout";
let userAgent = "";
const shareMetadata = loadSource("site/lib/share-metadata.ts", {
  "next/headers": { headers: async () => new Headers({ "user-agent": userAgent }) },
  "./share-pages.mjs": share,
});
const dependencies = {
  "@/lib/share-pages.mjs": share,
  "@/lib/share-metadata": shareMetadata,
  "@/lib/embed-store": { getShootout: async key => key === id ? { title: sharedTitle, targetIds: ["a", "b"] } : null },
  "@/components/embed-shootout": {},
  "@/components/embed-results": {},
  "react/jsx-runtime": {},
};
const dynamicRoutes = [
  ["site/app/s/[id]/page.tsx", `/s/${id}`, sharedTitle, share.sharedShootoutCard],
  ["site/app/embed/[id]/page.tsx", `/embed/${id}`, "Blind Shootout", share.sharedShootoutCard],
  ["site/app/s/[id]/results/page.tsx", `/s/${id}/results`, "Private Page", share.privateShareCard],
];
for (const [file, path, title, card] of dynamicRoutes) {
  const { generateMetadata } = loadSource(file, dependencies);
  for (const animated of [false, true]) {
    userAgent = animated ? "Discordbot/2.0" : "Slackbot-LinkExpanding 1.0";
    const metadata = await generateMetadata({ params: Promise.resolve({ id }) });
    const asset = (animated ? shareAnimationUrl(card) : null) ?? shareImageUrl(card);
    assert.equal(metadata.alternates.canonical, path);
    assert.equal(metadata.openGraph.url, path);
    assert.equal(metadata.openGraph.title, title);
    assert.equal(metadata.twitter.title, title);
    assert.deepEqual(metadata.openGraph.images, [asset]);
    // A moving card is the only picture offered, so Discord does not show the still beside it.
    assert.deepEqual(metadata.twitter.images, animated && shareAnimationUrl(card) ? [] : [asset.url]);
    if (card.private) {
      assert.equal(metadata.referrer, "no-referrer");
      assert.ok(!JSON.stringify(metadata).includes(sharedTitle));
    }
  }
}

const { generateMetadata: sharedMetadata } = loadSource("site/app/s/[id]/page.tsx", dependencies);
const missing = await sharedMetadata({ params: Promise.resolve({ id: "doesntexst" }) });
assert.equal(missing.openGraph.title, "Shootout Not Found");
assert.deepEqual(missing.openGraph.images, []);
assert.deepEqual(missing.twitter.images, []);
assert.deepEqual(missing.robots, { index: false, follow: false });

// Discord fetches crawler HTML before loading the MP4 independently.
const trailerPath = "/android/trailer";
for (const [path, movie, width, height] of [
  [trailerPath, "/android/companion-btfo-landscape.mp4", 1920, 1080],
  [trailerPath + "/portrait", "/android/companion-btfo.mp4?v=yyeq5k", 720, 1280],
]) {
  const page = sharePageFor(path);
  const html = shareHtml(page, { animated: true });
  const videoUrl = SITE_ORIGIN + movie;
  const metadata = share.shareMetadataFields(path);
  assert.equal(page.path, path);
  assert.equal(metadata.alternates.canonical, path);
  assert.equal(metadata.openGraph.videos[0].url, videoUrl);
  assert.deepEqual([page.video.width, page.video.height], [width, height]);
  assert.ok(html.includes(`<link rel="canonical" href="${SITE_ORIGIN}${path}">`));
  assert.ok(html.includes(`property="og:url" content="${SITE_ORIGIN}${path}"`));
  assert.ok(html.includes(`property="og:video" content="${videoUrl}"`));
  assert.ok(html.includes('property="og:type" content="video.other"'));
  assert.ok(html.includes('property="og:video:type" content="video/mp4"'));
  for (const field of ["width", "height"]) {
    assert.equal(page.image[field], page.video[field]);
    for (const type of ["image", "video"]) assert.ok(html.includes(`property="og:${type}:${field}" content="${page.video[field]}"`));
  }
}
assert.ok(!shareHtml(sharePageFor("/android"), { animated: true }).includes('property="og:video"'));

console.log(`PASS share-preview destinations, ${linkedPages.size} distinct internal links and ${dynamicRoutes.length} dynamic routes.`);
