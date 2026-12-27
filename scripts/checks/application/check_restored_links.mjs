// Pages the top bar's rebuild left without a link (owner, 2026-12-10): the four guides are listed on
// the Glossary. Android and Wallpapers resolve from the shared site navigation.
// Renders the real pages, menu and footer to HTML and reads the links from it; no browser.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { build } from "esbuild";
import postcss from "postcss";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const read = file => readFileSync(path.join(root, file), "utf8");

const bundle = await build({
  stdin: { resolveDir: path.join(root, "site"), contents: `
    export { createElement } from "react";
    export { renderToStaticMarkup } from "react-dom/server";
    export { default as Glossary } from "./app/glossary/page";
    export { default as Wallpapers } from "./app/wallpapers/page";
    export { default as Miscellaneous } from "./app/miscellaneous/page";
    export { default as AccountSync } from "./app/account-sync/page";
    export { default as Footer } from "./components/site-data-footer";
    export { default as Menu } from "./components/welcome-data-menu";
    export { SITE_TABS } from "./lib/site-nav";` },
  bundle: true, platform: "node", format: "cjs", packages: "external", write: false, logLevel: "error", jsx: "automatic",
  alias: { "@": path.join(root, "site") }, tsconfig: path.join(root, "site/tsconfig.json"), loader: { ".css": "empty" },
});
const site = { exports: {} };
new Function("module", "exports", "require", bundle.outputFiles[0].text)(site, site.exports, createRequire(import.meta.url));
const { SITE_TABS, ...parts } = site.exports;
const render = (name, props) => parts.renderToStaticMarkup(parts.createElement(parts[name], props));
const words = html => html.replace(/<[^>]*>/g, "").replaceAll("&amp;", "&").replace(/\s+/g, " ").trim();
/** The elements of one kind that do not contain another of the same kind: their attributes, content and words. */
const elements = (html, tag) => [...html.matchAll(new RegExp(`<${tag}\\b([^>]*)>(.*?)</${tag}>`, "gs"))].map(([, attributes, content]) => ({
  ...Object.fromEntries([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value.replaceAll("&amp;", "&")])), content, words: words(content) }));
const links = html => elements(html, "a").map(({ href, words }) => [href, words]);
const linkTo = (html, href) => links(html).filter(([address]) => address === href).map(([, words]) => words);

const glossary = render("Glossary"), guides = elements(glossary, "nav").find(nav => nav.class?.split(" ").includes("glossary-guides"));
assert.ok(guides, "the guide list is a navigation region");
assert.ok(elements(glossary, "h2").some(heading => heading.id === guides["aria-labelledby"] && heading.words === "Guides"), "the guide list is labelled by its heading");
assert.ok(!("hidden" in guides) && !("aria-hidden" in guides) && !("style" in guides), "the guide list is not hidden");
assert.deepEqual(links(guides.content).map(([href]) => href).sort(), ["audio-facts", "eq-fitting", "iem-measurement", "methodology"].map(guide => `/glossary/${guide}`), "Glossary links to the four guides");
for (const [href, name] of links(guides.content)) {
  assert.ok(name, `${href} has a name`);
  assert.ok(existsSync(path.join(root, "site/app", href, "page.tsx")), `${href} page exists`);
}
const list = {};
for (const file of readdirSync(path.join(root, "site"), { recursive: true }).filter(file => file.endsWith(".css") && !/(^|\/)(node_modules|\.next|\.vinext)\//.test(file)))
  postcss.parse(read(path.join("site", file))).walkRules(/\.glossary-guides/, rule => rule.walkDecls(({ prop, value }) => {
    assert.ok(!(prop === "display" && value === "none") && !(prop === "visibility" && value !== "visible") && !(prop === "opacity" && Number.parseFloat(value) === 0), `${file} hides the guide list: ${rule.selector}`);
    if (rule.selectors.includes(".glossary-guides ul")) list[prop] = value;
  }));
assert.deepEqual([list.display, list["flex-wrap"]], ["flex", "wrap"], "the list wraps on narrow screens");

const menu = render("Menu", { pathname: "/" });
const android = SITE_TABS.find(tab => tab.id === "android");
assert.deepEqual([android?.label, android?.href], ["Android", "/android"]);
assert.ok(SITE_TABS.some(tab => tab.items.some(item => item.label === "Wallpapers" && item.href === "/wallpapers")), "the site navigation lists Wallpapers");
// One Sync entry (owner, 2026-12-09): the menu and footer open Sync & Devices, and that page links the
// browser linking step. /sync stays, because the linking code screen tells the other browser to open it.
assert.deepEqual([linkTo(menu, "/account-sync"), linkTo(menu, "/sync")], [["Sync & Devices"], []], "the settings menu has one Sync entry");
assert.ok(!menu.includes("Browser sync"), "the settings menu has one Sync entry");
const fullFooter = render("Footer", { pathname: "/" });
assert.deepEqual([linkTo(fullFooter, "/account-sync"), linkTo(fullFooter, "/sync")], [["Sync & Devices"], []], "the footer links Sync & Devices");
assert.deepEqual(linkTo(render("AccountSync"), "/sync"), ["Link another browser"], "Sync & Devices links the browser linking step");
// Short footer on tool pages (owner, 2026-12-12). It must keep the legal links and both licence attributions,
// and the reference pages that carry the full footer must not match the tool-page rule.
const isShort = html => html.startsWith("<footer") && /^[^>]* data-compact=/.test(html);
const shortFooter = render("Footer", { pathname: "/listen" });
assert.ok(shortFooter.includes('class="site-beta-notice"'), "the short footer keeps the development notice");
assert.deepEqual(linkTo(shortFooter, "/sync"), [], "the short footer has no second Sync entry");
for (const [href, name] of [["/privacy", "Privacy Notice"], ["/terms", "Terms of Use"], ["/software-licenses", "Software Licenses · PEQdB"], ["/about", "About Us"], ["/version", "Version & Release Notes"]])
  assert.deepEqual(linkTo(shortFooter, href), [name], `the short footer keeps ${name}`);
for (const [file, name] of [["LICENSE", "Apache 2.0"], ["LICENSE_SCOPE.md", "Reuse & licensing"]])
  assert.ok(links(shortFooter).some(([href, words]) => href.endsWith("/" + file) && words === name), `the short footer keeps ${name}`);
assert.ok(shortFooter.includes("AutoEQ engine: © 2026 PEQdB Inc. · LGPL-3.0-or-later."), "the short footer keeps the PEQdB licence");
for (const route of ["/listen", "/shootout", "/shootout/personal", "/preference-tuning/guided", "/ear-tuning", "/music-library", "/you", "/my-data", "/account-sync"]) assert.ok(isShort(render("Footer", { pathname: route })), `${route} gets the short footer`);
for (const route of ["/", "/home", "/about", "/privacy", "/terms", "/version", "/software-licenses", "/curve-credits", "/glossary", "/glossary/methodology", "/android", "/shortcuts", "/community-preferences", "/younger"]) assert.ok(!isShort(render("Footer", { pathname: route })), `${route} keeps the full footer`);
assert.ok(read("site/components/site-chrome.tsx").includes("{!comparison && <SiteDataFooter pathname={pathname} />}"), "the page chrome tells the footer which page it is on");
assert.match(read("site/lib/browser-pairing.mjs"), /if \(path==='\/sync'\)/, "the /sync route still exists");
assert.ok(existsSync(path.join(root, "site/app/android/page.tsx")));
assert.ok(existsSync(path.join(root, "site/app/wallpapers/page.tsx")));
assert.ok(elements(render("Wallpapers"), "section").some(section => section.class === "welcome-wallpapers"), "the Wallpapers page shows the gallery");
assert.ok(elements(render("Miscellaneous"), "section").some(section => section.id === "wallpapers"), "legacy anchors still work");
console.log("restored links: ok");
