// Pages the top bar's rebuild left without a link (owner, 2026-12-10): the four guides are listed on
// the Glossary, and Android apps and Wallpapers are in the settings menu and on the You page.
// Source-level check; no browser.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const read = file => readFileSync(path.join(root, file), "utf8");

const glossary = read("site/app/glossary/page.tsx");
assert.match(glossary, /<nav className="glossary-guides" aria-labelledby="glossary-guides-title">/, "the guide list is a labelled navigation region");
for (const guide of ["methodology", "iem-measurement", "audio-facts", "eq-fitting"]) {
  assert.ok(glossary.includes(`href="/glossary/${guide}"`), `Glossary links to the ${guide} guide`);
  assert.ok(existsSync(path.join(root, "site/app/glossary", guide, "page.tsx")), `${guide} page exists`);
}
assert.match(read("site/app/glossary/style.css"), /\.glossary-guides ul\{display:flex;flex-wrap:wrap/, "the list wraps on narrow screens");

const menu = read("site/components/welcome-data-menu.tsx");
assert.match(menu, /\{ href: "\/android", label: "Android apps", Icon: Smartphone, color: "blue" \}/);
assert.match(menu, /\{ href: "\/miscellaneous#wallpapers", label: "Wallpapers", Icon: ImageIcon, color: "violet" \}/);
// One Sync entry (owner, 2026-12-09): the menu and footer open Sync & devices, and that page links the
// browser linking step. /sync stays, because the linking code screen tells the other browser to open it.
assert.match(menu, /\{ href: "\/account-sync", label: "Sync & devices", Icon: Laptop, color: "mint" \}/);
assert.ok(!menu.includes('"/sync"') && !menu.includes("Browser sync"), "the settings menu has one Sync entry");
const footer = read("site/components/site-data-footer.tsx");
assert.ok(footer.includes('<a href="/account-sync">Sync &amp; devices</a>') && !footer.includes('href="/sync"'), "the footer links Sync & devices");
assert.ok(read("site/app/account-sync/page.tsx").includes('<a href="/sync">Link another browser</a>'), "Sync & devices links the browser linking step");
// Short footer on tool pages (owner, 2026-12-12). It must keep the legal links and both licence attributions,
// and the reference pages that carry the full footer must not match the tool-page rule.
const compactFooter = footer.slice(footer.indexOf("function CompactFooter"), footer.indexOf("export default function SiteDataFooter"));
for (const kept of ['<SiteBetaNotice />', '<a href="/privacy">Privacy notice</a>', '<a href="/terms">Terms of use</a>', '<a href="/software-licenses">Software licenses · PEQdB</a>', '<a href="/about">About us</a>', '<a href="/version">Version &amp; release notes', '/LICENSE`}>Apache 2.0</a>', '/LICENSE_SCOPE.md`}>Reuse &amp; licensing</a>', 'AutoEQ engine: © 2026 PEQdB Inc. · LGPL-3.0-or-later.'])
  assert.ok(compactFooter.includes(kept), `the short footer keeps ${kept}`);
const toolPage = new RegExp(footer.match(/const TOOL_PAGE = \/(.+)\/;/)[1]);
for (const route of ["/listen", "/shootout", "/shootout/personal", "/preference-tuning/guided", "/ear-tuning", "/music-library", "/you", "/my-data", "/account-sync"]) assert.ok(toolPage.test(route), `${route} gets the short footer`);
for (const route of ["/", "/home", "/about", "/privacy", "/terms", "/version", "/software-licenses", "/curve-credits", "/glossary", "/glossary/methodology", "/android", "/shortcuts", "/community-preferences", "/younger"]) assert.ok(!toolPage.test(route), `${route} keeps the full footer`);
assert.ok(read("site/components/site-chrome.tsx").includes("{!comparison && <SiteDataFooter pathname={pathname} />}"), "the page chrome tells the footer which page it is on");
assert.match(read("site/lib/browser-pairing.mjs"), /if \(path==='\/sync'\)/, "the /sync route still exists");
const you = read("site/app/you/page.tsx");
for (const href of ["/glossary", "/android", "/miscellaneous#wallpapers"]) assert.ok(you.includes(`href: "${href}"`), `You page links to ${href}`);

assert.ok(existsSync(path.join(root, "site/app/android/page.tsx")));
assert.match(read("site/components/welcome-wallpapers.tsx"), /id="wallpapers"/, "the Wallpapers link has a target on the Miscellaneous page");
console.log("restored links: ok");
