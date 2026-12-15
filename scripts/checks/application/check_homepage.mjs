// Homepage facts that live in two files and must agree, and the owner's choices of 2026-12-15. Source-level; no browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = file => readFileSync(new URL(`../../../site/${file}`, import.meta.url), "utf8");
const home = read("app/home-content.tsx"), css = read("components/first-listen/home.css"), audio = read("components/first-listen/audio.js");
const shell = read("components/app-shell.css"), shellSource = read("components/app-shell.tsx");

// The artwork is pinned under the top bar, so both sides must use the same bar height (plus its 1px border).
assert.match(shell, /\.yy-bar-row \{[^}]*min-height: 56px/); assert.match(css, /--bar: 57px;/);
assert.match(shell, /@media \(width < 45em\) \{[\s\S]*?\.yy-bar-row \{ min-height: 48px; \}/); assert.match(css, /@media \(width < 45em\) \{[^}]*--bar: 49px;/);
const panorama = home.match(/const panoramaQuery = '([^']+)'/)[1];
assert.ok(css.includes(`@media ${panorama} {`), "the ultrawide artwork switches at the same size in the component and the stylesheet");

// Play first, then choose: the controls start locked and play() unlocks them.
assert.match(home, /id="sample" data-locked=""/);
for (const control of [/data-side="A" aria-pressed="false" disabled/, /data-side="B" aria-pressed="false" disabled/, /id="seek"[^\n]*disabled/]) assert.match(home, control);
assert.match(audio, /async function play\(\) \{\s*if \(pending \|\| active\(\)\) return;\s*unlock\(\);/);
// A is the bass tilt and B the treble tilt (scripts/build/first-listen-excerpt.py). The button and the announcement agree.
const label = side => home.match(new RegExp(`data-side="${side}"[^\\n]*?side-eq"><span>([^<]+)</span> <span>([^<]+)</span>`)).slice(1).join(" ").toLowerCase();
const announced = side => audio.match(new RegExp(`${side}: '([^']+)'`))[1];
assert.equal(label("A"), "more bass / less treble"); assert.equal(label("B"), "less bass / more treble");
for (const side of ["A", "B"]) assert.equal(announced(side), label(side).replace(" /", ","), `sound ${side} is announced as its button names it`);

// Each panel is one link, and the strip that leads to them is the last thing on the first screen.
assert.match(home, /<li key=\{id\}>\s*<a className="offer"[^>]*href=\{href\} aria-labelledby=/);
assert.ok(!home.includes("offer-link"), "no separate link text inside a panel");
assert.match(home, /<h2 className="home-next"><a id="home-offers-title" href="#home-offers"/);
assert.match(css, /min-height: calc\(var\(--view-h\) - var\(--next-h\)\);/);

// The sections sit in the middle of the page: equal space either side of them.
assert.match(shell, /grid-template-columns: minmax\(max-content, 1fr\) auto minmax\(max-content, 1fr\);/);
assert.ok(shellSource.includes("<AccountAutoSync slot={syncSlot}/>"), "account sync shows its state beside Settings");
console.log("Homepage passed: pinned artwork sizes, play-first choice, EQ names, whole-panel links, next-section strip and centred sections.");
