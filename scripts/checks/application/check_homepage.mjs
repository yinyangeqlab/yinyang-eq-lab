// Homepage facts that live in two files and must agree, and the owner's choices of 2026-12-15. Source-level; no browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = file => readFileSync(new URL(`../../../site/${file}`, import.meta.url), "utf8");
const home = read("app/home-content.tsx"), css = read("components/first-listen/home.css"), audio = read("components/first-listen/audio.js");
const shell = read("components/app-shell.css"), shellSource = read("components/app-shell.tsx");

// The artwork is pinned under the top bar, so both sides must use the same bar height (plus its 1px border).
assert.match(shell, /\.yy-bar-row \{[^}]*min-height: 56px/); assert.match(css, /--bar: 57px;/);
assert.match(shell, /@media \(width < 45em\) \{[\s\S]*?\.yy-bar-row \{ min-height: 48px; \}/); assert.match(css, /@media \(width < 45em\) \{[^}]*--bar: 49px;/);
// The scene arranges itself around the first screen, so the parts it measures must exist under those names.
const scene = read("components/night-scene.tsx"), engine = read("lib/night-scene.ts"), levels = read("components/first-listen/live-levels.js");
const measured = [...scene.matchAll(/querySelector\("\.([\w-]+)"\)/g)].map(match => match[1]);
assert.deepEqual(measured, ["intro", "player", "sample-head"]);
for (const name of measured) assert.match(home, new RegExp(`className="(?:[^"]* )?${name}[ "]`), `the first screen has .${name}`);
// The music reaches the shader as 64 bands.
assert.match(levels, /LIVE_BANDS = 64;/); assert.match(engine, /gl\.RG8, 64, 1, /); assert.match(engine, /mix\(\.5\/64\., 63\.5\/64\./);
// Without WebGL 2 the page shows a still of the scene.
assert.match(scene, /dataset\.state = "still"/); assert.match(css, /\[data-state="still"\] \{[^}]*night-scene\.webp/);

// Play first, then choose: the controls start locked and play() unlocks them.
assert.match(home, /id="sample" data-locked=""/);
for (const control of [/data-side="A" aria-pressed="false" disabled/, /data-side="B" aria-pressed="false" disabled/, /id="seek"[^\n]*disabled/]) assert.match(home, control);
assert.match(audio, /async function play\(\) \{\s*if \(pending \|\| active\(\)\) return;\s*unlock\(\);/);
// A is the bass tilt and B the treble tilt (scripts/build/first-listen-excerpt.py). The button and the announcement agree.
const label = side => home.match(new RegExp(`data-side="${side}"[^\\n]*?side-eq"><span>([^<]+)</span> <span>([^<]+)</span>`)).slice(1).join(" ").toLowerCase();
const announced = side => audio.match(new RegExp(`${side}: '([^']+)'`))[1];
assert.equal(label("A"), "more bass / less treble"); assert.equal(label("B"), "less bass / more treble");
for (const side of ["A", "B"]) assert.equal(announced(side), label(side).replace(" /", ","), `sound ${side} is announced as its button names it`);

// The EQ panel has two independent links. Compare must enter the blind test where votes count.
assert.match(home, /href: listenHref\("blind"\)/);
assert.match(home, /href: "\/preference-tuning\/quick"/);
assert.match(home, /href="\/preference-tuning\/guided" aria-labelledby="offer-guided"/);
assert.ok(!home.includes("ArrowRight"));
assert.match(home, /<li key=\{id\}>\s*<a className="offer"[^>]*href=\{href\} aria-labelledby=/);
assert.ok(!home.includes("offer-link"), "no separate link text inside a panel");
assert.match(home, /<h2 className="home-next"><a id="home-offers-title" href="#home-offers"/);
assert.match(css, /min-height: calc\(var\(--view-h\) - var\(--next-h\) - var\(--peek\)\);/);
assert.match(css, /:root:not\(\[data-motion=reduced\]\) #first-listen-home \.offers \{\s*animation: home-panels-rise/);
assert.match(engine, /moving && lit && audio.kickAt/);

// The sections sit in the middle of the page: equal space either side of them.
assert.match(shell, /grid-template-columns: minmax\(max-content, 1fr\) auto minmax\(max-content, 1fr\);/);
assert.ok(shellSource.includes("<AccountAutoSync slot={syncSlot}/>"), "account sync shows its state beside Settings");
console.log("Homepage passed: pinned artwork sizes, scene measurements and music bands, play-first choice, EQ names, direct links for both EQ paths, next-section strip and centred sections.");
