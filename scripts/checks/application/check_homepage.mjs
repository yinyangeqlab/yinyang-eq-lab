// Homepage facts that live in two files and must agree, and the owner's choices of 2026-12-15. Source-level; no browser.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { existsSync, readFileSync } from "node:fs";
import { elements, has, pixels, styleOf, styleRules } from "../source-reader.mjs";
const read = file => readFileSync(new URL(`../../../site/${file}`, import.meta.url), "utf8");
const home = read("app/home-content.tsx"), css = read("components/first-listen/home.css"), audio = read("components/first-listen/audio.js");
assert.doesNotMatch(read("app/layout.tsx"), /cloudflare:workers|invitesEnabled|env\.DB/, "the shared shell renders independently of the invitation database");
assert.match(read("app/my-data/layout.tsx"), /InviteModeProvider enabled=/, "My Data still receives the current invitation mode");
const shell = read("components/app-shell.css"), shellSource = read("components/app-shell.tsx");

// The strip and the panels scroll clear of the top bar, so both files must use the same bar height (plus its 1px border).
for (const [inside, height] of [["", 56], ["@media (width < 45em)", 48]]) {
  const bar = styleRules(css).filter(rule => rule.inside === inside && "--bar" in rule.values).at(-1);
  assert.equal(pixels(styleOf(shell, ".yy-bar-row", inside)["min-height"]), height); assert.equal(pixels(bar?.values["--bar"]), height + 1, `the page starts under the bar ${inside}`);
}
// The print: a mountain for Sound A, a wave for Sound B and a yin-yang sun (owner, 2026-12-29). Its pictures are masks, so one set serves
// every theme. The page asks early for the two largest, at the same widths as the styles, in the way masks are fetched.
const page = read("app/page.tsx"), ink = read("components/ink-scene.tsx"), inkCss = read("components/ink-scene.css"), maker = readFileSync(new URL("../../generate-ink-scene.py", import.meta.url), "utf8");
assert.match(home, /<InkScene levels=\{liveLevels\} moving=\{running\} \/>/); assert.match(ink, /className="ink-scene" aria-hidden="true"/);
const masks = [...inkCss.matchAll(/url\("\.\/(ink\/[\w-]+\.webp)"\)/g)].map(match => match[1]);
assert.deepEqual(masks.map(name => name.slice(4, -5)).sort(), ["mountain", "wave"].flatMap(side => ["body", "ink"].flatMap(part => ["", "-phone"].map(size => `${side}-${part}${size}`))).sort());
const [full, small] = maker.match(/SIZES = \{"": ([\d.]+), "-phone": ([\d.]+)\}/).slice(1).map(Number);
for (const name of masks) {
  const file = new URL(`../../../site/components/${name}`, import.meta.url), { width, height, hasAlpha } = await sharp(fileURLToPath(file)).metadata(), scale = name.includes("phone") ? small : full;
  assert.ok(hasAlpha, `${name} is a mask`); assert.deepEqual([width, height], [(name.includes("mountain") ? 860 : 856) * scale, 322 * scale].map(Math.round), `${name} fits its box`);
  assert.ok(readFileSync(file).length < 110_000, `${name} stays small`);
}
assert.match(inkCss, /width: calc\(860 \* var\(--u\)\)/); assert.match(inkCss, /width: calc\(856 \* var\(--u\)\)/);
for (const name of ["mountain-ink", "wave-ink", "mountain-ink-phone", "wave-ink-phone"]) {
  const variable = page.match(new RegExp(`import (\\w+) from "@/components/ink/${name}\\.webp\\?url&no-inline"`))?.[1];
  assert.ok(page.includes(`[${variable}, "(width ${name.endsWith("phone") ? "<" : ">="} 45em)"]`), `${name} is asked for early`);
}
assert.match(page, /rel="preload" as="image"[^\n]*crossOrigin="anonymous"/); assert.match(inkCss, /@media \(width < 45em\) \{\s*\.ink-mountain::before/);
// Only the side that plays keeps its color, and only while it plays. The other side's rule names the button that is on.
for (const [on, dimmed] of [["B", "a"], ["A", "b"]]) assert.match(inkCss, new RegExp(`:has\\(#transport\\[data-playing\\]\\):has\\(\\[data-side="${on}"\\]\\[data-sounding\\]\\) > \\.ink-scene \\{\\s*--${dimmed}-now:`));
// Nothing moves at rest: the loop ends with the sound, and Pause Motion or reduced motion never starts it. The sun stands upright, like the logo.
assert.match(ink, /if \(!moving \|\| !button \|\| !box\) return;/); assert.match(ink, /frame = button\.hasAttribute\("data-playing"\) \|\| lit \? requestAnimationFrame\(draw\) : 0;/); assert.doesNotMatch(inkCss, /animation/);
assert.doesNotMatch(ink, /rotate/); assert.match(inkCss, /\.ink-beat \{[^}]*visibility: hidden/); assert.match(inkCss, /\.ink-scene\[data-moving\] > \.ink-land \{ visibility: hidden/);
// While a sound plays, its side rises on the hits and sinks between them. The bass moves the peak, and even the loudest moment fits in the canvas.
const { buildSync } = createRequire(new URL("../../../package.json", import.meta.url))("esbuild");
const beatSource = read("components/ink-beat.ts"), beatCode = buildSync({ stdin: { contents: beatSource, loader: "ts" }, format: "esm", write: false }).outputFiles[0].text;
const { swell, createWater } = await import(`data:text/javascript;base64,${Buffer.from(beatCode).toString("base64")}`), bands = level => new Uint8Array(64).map((_, i) => level(i)), peakOf = (levels, kick = 0) => swell(levels, kick, 1, 101)[66];
const silence = bands(() => 0), loud = bands(() => 255), bass = bands(i => i < 12 ? 255 : 80), treble = bands(i => i > 40 ? 255 : 80);
assert.ok(swell(loud, 1, 0, 101).every(tall => tall === 1), "a side that does not play stays at rest"); assert.ok(peakOf(silence) < .95 && peakOf(bass) > 1.1 && peakOf(treble) < .95, "the bass moves the peak"); assert.ok(peakOf(silence, 1) > peakOf(silence) + .08, "a kick lifts it");
assert.ok(swell(treble, 0, 1, 101)[10] > swell(bass, 0, 1, 101)[10] + .1, "high notes move the low hills");
const headroom = Number(beatSource.match(/HEADROOM = (\d+)/)[1]); assert.ok(inkCss.includes(`top: calc(-${headroom} * var(--u))`) && inkCss.includes(`height: calc(${322 + headroom} * var(--u))`), "the canvas and its style agree");
assert.ok(Math.max(...swell(loud, 1, 1, 101).slice(55)) * 190 < 221 + headroom, "the highest peak, 190 units tall, is not cut off");
// The wave rolls: a beat lifts the crest first and the small waves by the sun after it, the ends of the picture stay in place, and it rests with its sound.
{
  const water = createWater(101), run = (levels, kick, level, steps) => { for (let i = 0; i < steps; i++) water.step(levels, kick, level, 1 / 60); };
  run(loud, 1, 0, 30); assert.ok(water.tall.every(tall => tall === 1) && water.drift.every(drift => Math.abs(drift) === 0), "a wave that does not play stays at rest");
  const beat = createWater(101), quiet = createWater(101), lift = i => beat.tall[i] - quiet.tall[i], seen = [];
  for (let i = 0; i < 60; i++) { beat.step(silence, i < 6 ? 1 : 0, 1, 1 / 60); quiet.step(silence, 0, 1, 1 / 60); seen.push([lift(66), lift(20)]); }
  const top = at => seen.findIndex(row => row[at] === Math.max(...seen.map(each => each[at]))); assert.ok(seen[5][0] > .05 && Math.abs(seen[5][1]) < .02 && top(1) > top(0) + 15, "the swell runs from the crest to the sun");
  let highest = 0; for (let i = 0; i < 600; i++) { water.step(loud, 1, 1, 1 / 60); highest = Math.max(highest, ...water.tall.slice(55)); assert.ok(Math.abs(water.drift[0]) < 1e-6 && Math.abs(water.drift[100]) < 1e-6); }
  assert.ok(highest * 190 < 221 + headroom, "the highest crest is not cut off");
}

// The About page still shows the mountains by night.
const scene = read("components/night-scene.tsx"), engine = read("lib/night-scene.ts"), levels = read("components/first-listen/live-levels.js");
// The music reaches the shader as 64 bands.
assert.match(levels, /LIVE_BANDS = 64;/); assert.match(engine, /gl\.RG8, 64, 1, /); assert.match(engine, /mix\(\.5\/64\., 63\.5\/64\./);
// The mountains are pictures made ahead of time (scripts/generate-mountains.mjs). The painter's sizes must match them, and
// the skyline must cover both sides, or the line and the glow leave the ridge.
const painter = read("lib/night-scene-paint.ts"), ridges = JSON.parse(read("components/mountains/ridges.json"));
const pictures = [...painter.matchAll(/new URL\("\.\.\/(components\/mountains\/[\w-]+\.avif)"/g)].map(match => match[1]);
assert.deepEqual(pictures.map(name => name.split("/").at(-1)), ["coast-a.avif", "coast-b.avif", "mirror-a.avif", "mirror-b.avif"]);
const [, unit, wide, above, high] = painter.match(/const UNIT = (\d+), WIDE = (\d+), ABOVE = (\d+), HIGH = (\d+)/).map(Number);
for (const name of pictures) {
  assert.ok(existsSync(new URL(`../../../site/${name}`, import.meta.url)), `missing ${name}`);
  const { width, height, hasAlpha } = await sharp(fileURLToPath(new URL(`../../../site/${name}`, import.meta.url))).metadata();
  assert.ok(hasAlpha, `${name} has a transparent sky`);
  if (name.includes("coast")) assert.deepEqual([width, height], [wide, high], `${name} matches the painter's sizes`);
}
for (const side of ["a", "b"]) {
  assert.equal(ridges[side].length, 440);
  assert.ok(ridges[side].every(value => value > 0 && value / 4000 * unit <= above), `side ${side}'s skyline fits in its picture`);
}
// Without WebGL 2 the page shows a still of the scene.
assert.match(scene, /dataset\.state = "still"/);
const stills = [...read("components/night-scene.css").matchAll(/url\("\.\/(first-listen\/[\w-]+\.webp)"\)/g)].map(match => match[1]);
const looks = ["night-scene", "day-scene", "mono-scene", "mono-day-scene"];
assert.deepEqual(stills.map(name => name.split("/")[1]), [...looks.map(name => `${name}.webp`), ...looks.map(name => `${name}-phone.webp`)]);
// The picture stays behind the live scene while that fades in. Tied to one state, it left the art blank for half a second.
assert.doesNotMatch(read("components/night-scene.css"), /data-state="still"/, "the picture must not go away when the live scene starts");
for (const name of stills) assert.ok(existsSync(new URL(`../../../site/components/${name}`, import.meta.url)), `missing ${name}`);

// Play first, then choose: the controls start locked, and only the first sound unlocks them.
assert.match(home, /id="sample" data-locked=""/);
for (const side of ["A", "B"]) assert.ok(elements(home, "button").some(element => has(element, { "data-side": side, "aria-pressed": "false", disabled: true })), `sound ${side} starts locked`);
assert.ok(elements(home, "input").some(element => has(element, { id: "seek", disabled: true })));
assert.match(audio, /async function play\(\) \{\s*if \(pending \|\| active\(\)\) return;/);
assert.match(audio, /\n      startVoices\(\);\n      unlock\(\);\n/); assert.equal(audio.match(/\bunlock\(\);/g).length, 1, "nothing else unlocks the choice");
// The sample loops like every other player: a drag chooses the part with the shared rules, and it changes once, when the drag ends.
assert.ok(!home.includes("sample-loop"), "the homepage sample has no Loop button (owner, 2026-12-23)");
assert.match(audio, /else if \(type === 'pointerup'\) \{ loop = null; seekTo\(from\); \}/, "a click ends a dragged loop");
assert.ok(["span", "i", "div", "b"].flatMap(name => elements(home, name)).some(element => has(element, { className: "rail-loop", "aria-hidden": "true", hidden: true })));
assert.match(audio, /import \{ LOOP_BOUNDS, insideLoop \} from '\.\.\/\.\.\/lib\/playback-loop'/);
assert.match(audio, /if \(type === 'pointerup' && range\) setLoop\(range\);/);
// A is the bass tilt and B the treble tilt (scripts/build/first-listen-excerpt.py). The button and the announcement agree.
const label = side => home.match(new RegExp(`data-side="${side}"[^\\n]*?side-eq"><span>([^<]+)</span> <span>([^<]+)</span>`)).slice(1).join(" ").toLowerCase();
const announced = side => audio.match(new RegExp(`${side}: '([^']+)'`))[1];
assert.equal(label("A"), "more bass / less treble"); assert.equal(label("B"), "less bass / more treble");
for (const side of ["A", "B"]) assert.equal(announced(side), label(side).replace(" /", ","), `sound ${side} is announced as its button names it`);

// The EQ panel has two independent links. Compare opens the four cards that explain each comparison (owner, 2026-12-23).
assert.match(home, /id: "find", title: "Compare EQ Targets", href: "\/listen"/);
assert.match(home, /href: "\/preference-tuning\/quick"/);
assert.ok(elements(home, "a").some(element => has(element, { href: "/preference-tuning/guided", "aria-labelledby": "offer-guided" })));
assert.ok(!home.includes("ArrowRight"));
assert.match(home, /<li key=\{id\}>\s*<a className="offer"[^>]*href=\{href\} aria-labelledby=/);
assert.ok(!home.includes("offer-link"), "no separate link text inside a panel");
assert.match(home, /<h2 className="home-next">\s*<a /); assert.ok(elements(home, "a").some(element => has(element, { id: "home-offers-title", href: "#home-offers" })));
assert.match(css, /min-height: calc\(var\(--view-h\) - var\(--next-h\) - var\(--peek\)\);/);
assert.match(css, /:root:not\(\[data-motion=reduced\]\) #first-listen-home \.offers \{\s*animation: home-panels-rise/);
assert.match(engine, /moving && lit && audio.kickAt/);

// The sections sit in the middle of the page: equal space either side of them.
assert.match(shell, /grid-template-columns: minmax\(max-content, 1fr\) auto minmax\(max-content, 1fr\);/);
assert.ok(shellSource.includes("<AccountAutoSync slot={syncSlot}/>"), "account sync shows its state inside Settings");

// One place for the utility controls (owner, 2026-12-23): the bar holds the brand, the tabs and Settings. Sync's state sits in
// the Sync & Devices row, and only the What's New page names a build.
const menu = read("components/welcome-data-menu.tsx"), topbar = read("components/site-topbar.tsx"), footer = read("components/site-data-footer.tsx");
assert.match(shellSource, /<div className="yy-bar-end"><SiteDataMenu pathname=\{pathname\} syncSlot=\{setSyncSlot\}\/>\{helpControl\}<\/div>/);
assert.match(menu, /className="yy-sync-slot" ref=\{syncSlot\}/);
for (const kept of ["Pause Motion", "Sync & Devices", "My Data", "Privacy Notice", "Help & Hotkeys"]) assert.ok(menu.includes(kept), `Settings keeps ${kept}`);
for (const theme of ["light", "dark", "system", "mono"]) assert.ok(menu.includes(`"${theme}"`), `Settings keeps the ${theme} theme`);
for (const [name, source] of Object.entries({ menu, topbar, footer })) assert.ok(!/\{[^{}]*(?:buildLabel|updateLabel|releaseInfo)[^{}]*\}<\//.test(source), `the ${name} shows no build label`);
const notice = read("components/site-beta-notice.tsx");
assert.doesNotMatch(notice, /Active Development|beta version/i);
assert.ok(notice.includes('href="/shortcuts#report-or-request"'), "short footer keeps feedback available");
assert.ok(read("app/shortcuts/page.tsx").includes('id="report-or-request"'), "the notice links to a section that exists");

// Sound A, Play and Sound B in one row, then the scrubber. The note and the tournament are quiet outlined buttons, and an EQ is named on
// its button only once it has been chosen, so the first listen is by ear. A press is not a vote, so nothing says "Prefer".
const quiet = styleOf(css, "#first-listen-home :is(.sample-reveal-toggle, .sample-next)"), pointed = styleOf(css, "#first-listen-home :is(.sample-reveal-toggle, .sample-next):hover");
assert.match(quiet.border, /^1px solid/); assert.deepEqual([quiet.background, quiet["text-decoration"]], ["none", "none"], "both are outlined, with no fill and no underline");
assert.deepEqual([pointed["box-shadow"], pointed.filter], ["none", "none"], "they get no ring or glow on hover");
assert.ok(!/\.sample-(?:next|reveal-toggle)[^{]*\{[^}]*text-decoration[^:]*:\s*underline/.test(css), "neither is underlined");
assert.deepEqual(['data-side="A"', 'id="transport"', 'data-side="B"', 'className="rail"', 'className="credit"'].map(part => home.indexOf(part)).toSorted((a, b) => a - b), ['data-side="A"', 'id="transport"', 'data-side="B"', 'className="rail"', 'className="credit"'].map(part => home.indexOf(part)), "A, Play, B, scrubber, credit");
assert.doesNotMatch(home + audio, /Prefer [AB]/); assert.match(home, /Start at a comfortable volume\./); assert.match(home, /rel="license"[^\n]*Excerpt, EQ applied/);
// The fit example reads as sentences wherever the lines break, and to a screen reader.
assert.match(home, /<strong>0\.006 dB from target<\/strong>\. Thanks to/);
// What the number means and whose measurement it is can be read without a pointer.
assert.match(home, /<small id="fit-example">[\s\S]*?<span>Weighted RMS error before device rounding\. Measurement: Hi End Portable, via AutoEq\.<\/span>\s*<\/small>/);
console.log("Homepage passed: the print's masks, early pictures, colors and rest, the About page's mountain pictures and music bands, play-first choice, EQ names, direct links for both EQ paths, next-section strip, centred sections, one Settings menu and no build labels.");
