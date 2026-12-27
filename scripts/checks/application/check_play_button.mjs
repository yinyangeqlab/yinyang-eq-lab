// One Play button across the site (owner's choice A, 2026-12-09; neutral fill since 2026-12-12): a filled circle from
// site/components/play-button.tsx. Source-level check; no browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { elements, has, pixels, styleOf, styleRules } from "../source-reader.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const read = file => readFileSync(path.join(root, file), "utf8");

const button = read("site/components/play-button.tsx");
assert.match(button, /aria-label=\{playing \? pauseLabel : playLabel\}/, "icon-only button keeps an accessible name");
assert.match(button, /data-playing=\{playing \|\| undefined\}/);
assert.match(button, /type = "button"/);
const css = read("site/components/play-button.css");
const circle = styleOf(css, ".yy-playbtn.yy-playbtn"), ring = styleOf(css, ".yy-playbtn.yy-playbtn.yy-playbtn:focus-visible");
assert.equal(circle["border-radius"], "50%");
assert.deepEqual([circle.background, circle.color], ["var(--yy-text, #f1f3f7)", "var(--yy-bg, #090b10)"], "neutral fill (owner, 2026-12-12) with a fallback for pages without the kit theme");
assert.equal(pixels(styleOf(css, '.yy-playbtn.yy-playbtn[data-size="lg"]')["--play-size"]), 64);
assert.equal(pixels(styleOf(css, '.yy-playbtn.yy-playbtn[data-size="sm"]')["--play-size"]), 32);
assert.match(ring["box-shadow"], /^0 0 0 2px/, "visible focus ring that outranks the site-wide .alpha-app focus outline");
assert.deepEqual([ring.outline, pixels(ring["outline-offset"])], ["2px solid transparent", 2], "an outline where high contrast mode drops the ring");
assert.match(read("site/app/community-preferences/community.css"), /\.community-content button:not\(\.yy-playbtn\):hover:not\(:disabled\)\{/, "the Community hover glow leaves the shared Play circle alone");
assert.match(css, /prefers-reduced-motion/);

const users = {
  "site/components/listen/listen-deck.tsx": [{ size: "lg", className: "yy-play", "data-player-toggle": true, playing: "isPlaying" }],
  "site/app/preference-tuning/editor.tsx": [{ className: "deck-play", playing: "playing", playLabel: "Play Tuning music", pauseLabel: "Pause Tuning music" }],
  "site/app/preference-tuning/guided/guided-tuning.tsx": [{ playing: "playing", onClick: "() => void togglePlay()" }, { playing: "playing", onClick: "() => void toggle()" }],
  "site/app/ear-tuning/page.tsx": [{ playing: "playing || starting", playLabel: "Play sound", pauseLabel: 'starting ? "Cancel playback" : "Stop"' }],
  "site/components/embed-shootout.tsx": [{ size: "sm", playing: "playing" }],
  "site/app/eq-compare/page.tsx": [{ size: "lg", className: "yy-play", playing: "inProgress", disabled: "playDisabled", "aria-describedby": 'playDisabled ? "quick-status" : undefined', playLabel: "`Play with EQ ${nameOf(transportSide)}`", pauseLabel: "Pause playback" }],
  "site/components/music-panel.tsx": [{ className: "deck-play-circle", "data-player-toggle": true, playing: "isPlaying", "aria-keyshortcuts": "Space", playLabel: 'playQueued ? queuedPlayLabel : "Play music"', pauseLabel: "Pause music" }],
};
for (const [file, buttons] of Object.entries(users)) {
  const shown = elements(read(file), "PlayButton");
  for (const attributes of buttons) assert.ok(shown.some(element => has(element, attributes)), `${file}: ${JSON.stringify(attributes)}`);
}

// The Tuning player that stays in view on other pages: only its own two groups of buttons have a shared rule, and Play is a circle.
const dockCss = read("site/app/preference-tuning/tuning-dock.css").replace(/\/\*[\s\S]*?\*\//g, "");
const dockButtons = [...dockCss.matchAll(/[^{};]+(?=\{)/g)].flatMap(([selectors]) => selectors.trim().split(/\s*,\s*(?![^(]*\))/)).filter(selector => /\bbutton\b/.test(selector));
assert.ok(dockButtons.length > 3, "the Tuning player still styles its buttons");
for (const selector of dockButtons) assert.match(selector, /\.tuning-dock-(actions|compare) button|button:not\(\.yy-playbtn\)/, `the Tuning player's generic button rule leaves Play alone: ${selector}`);
assert.ok(styleRules(dockCss).some(({ selectors, values }) => selectors.some(selector => selector.endsWith(".deck-play.yy-playbtn")) && values.width === "var(--play-size)" && values.height === "var(--play-size)"), "Play in the Tuning player is as wide as it is high");
assert.doesNotMatch(dockCss, /\.deck-play[^{}]*\{[^}]*min-width/, "no leftover pill sizing");

const home = read("site/app/home-content.tsx");
assert.match(home, /import '@\/components\/play-button\.css';/);
assert.ok(elements(home, "button").some(element => has(element, { id: "transport", className: "yy-playbtn", "data-size": "lg", "aria-label": "Play sample" })));
const homeCss = read("site/components/first-listen/home.css");
assert.doesNotMatch(homeCss, /#transport\{width:44px/, "old outlined homepage circle removed");
assert.doesNotMatch(homeCss, /#transport, \.sample-reveal-toggle/, "light-theme outline rules no longer target Play");
assert.match(read("site/components/first-listen/audio.js"), /toggleAttribute\('data-playing'/, "homepage script still marks playing for the pause icon");

console.log("Play button passed: shared neutral circle (lg/md/sm, focus, reduced motion) used by Listen, the Tuning player, guided tuning, ear tuning, Personal EQ tuning, the embed, Compare EQs, the Community player and the homepage sample.");

// Play leads every player row (owner, 2026-12-12, "correct placement of play buttons"): on Compare EQs it comes before the song, in the markup too, so focus order matches.
// Compare EQs uses the same player frame as the other Listen modes, which draws its lead in markup order.
assert.match(read("site/components/listen/player-frame.tsx"), /className="yy-deck-lead">\{lead\}\{votes\}</, "The shared frame keeps Play and the song in markup order");
assert.match(read("site/app/eq-compare/page.tsx"), /<PlayButton size="lg" className="yy-play"[^\n]*\n\s*<button type="button" className="yy-song quick-song"/, "Compare EQs: Play comes first in the markup");
assert.ok(elements(read("site/app/preference-tuning/editor.tsx"), "PlayButton").some(element => has(element, { className: "pt-transport-play", id: "saved-eq-listening", playing: "playing", "aria-label": 'playing ? "Pause music" : "Play music"' })), "Personal EQ tuning uses the shared Play button");
assert.match(read("site/app/eq-compare/page.tsx"), /Load an EQ on either side to play\./, "disabled Play explains why");
assert.doesNotMatch(read("site/components/music-panel.tsx"), /className="deck-play"/, "the old player no longer draws its own Play button");
assert.match(read("site/app/globals.css"), /\n\.music-panel-host \.playback-transport > button:not\(\.yy-playbtn\),/, "the old player's button rules leave the shared Play circle alone");
assert.doesNotMatch(read("site/app/globals.css"), /\.music-panel-host \.playback-transport > button,/, "no old-player rule (including the 420 px one) resizes the shared Play circle");
