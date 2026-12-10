// One Play button across the site (owner's choice A, 2026-12-09): a filled mint circle from
// site/components/play-button.tsx. Source-level check; no browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const read = file => readFileSync(path.join(root, file), "utf8");

const button = read("site/components/play-button.tsx");
assert.match(button, /aria-label=\{playing \? pauseLabel : playLabel\}/, "icon-only button keeps an accessible name");
assert.match(button, /data-playing=\{playing \|\| undefined\}/);
assert.match(button, /type = "button"/);
const css = read("site/components/play-button.css");
assert.match(css, /border-radius: 50%/);
assert.match(css, /background: var\(--yy-accent, #8ee6d4\)/, "mint fill with a fallback for pages without the kit theme");
assert.match(css, /\.yy-playbtn\.yy-playbtn\[data-size="lg"\] \{ --play-size: 64px; \}/);
assert.match(css, /\.yy-playbtn\.yy-playbtn\[data-size="sm"\] \{ --play-size: 32px; \}/);
assert.match(css, /:focus-visible \{ outline: none; box-shadow: 0 0 0 2px/, "visible focus ring");
assert.match(css, /prefers-reduced-motion/);

const users = {
  "site/components/listen/listen-deck.tsx": /<PlayButton size="lg" className="yy-play" data-player-toggle playing=\{isPlaying\}/,
  "site/components/playback-transport.tsx": /<PlayButton className="unified-play" playing=\{playing\} playLabel=\{playLabel\} pauseLabel=\{pauseLabel\}/,
  "site/app/preference-tuning/guided/guided-tuning.tsx": /<PlayButton playing=\{playing\} onClick=\{\(\) => void togglePlay\(\)\}\/>[\s\S]*<PlayButton playing=\{playing\} onClick=\{\(\) => void toggle\(\)\}\/>/,
  "site/app/ear-tuning/page.tsx": /<PlayButton playing=\{playing \|\| starting\} playLabel="Play sound" pauseLabel=\{starting \? "Cancel playback" : "Stop"\}/,
  "site/components/embed-shootout.tsx": /<PlayButton size="sm" playing=\{playing\}/,
};
for (const [file, pattern] of Object.entries(users)) assert.match(read(file), pattern, file);

const transportCss = read("site/components/playback-transport.css");
assert.match(transportCss, /\.unified-transport button:not\(\.yy-playbtn\)\{/, "the transport's generic button rule leaves Play alone");
assert.doesNotMatch(transportCss, /\.unified-play\{[^}]*min-width/, "no leftover pill sizing");

const home = read("site/app/home-content.tsx");
assert.match(home, /import '@\/components\/play-button\.css';/);
assert.match(home, /<button id="transport" className="yy-playbtn" data-size="md" aria-label="Play sample"/);
const homeCss = read("site/components/first-listen/home.css");
assert.doesNotMatch(homeCss, /#transport\{width:44px/, "old outlined homepage circle removed");
assert.doesNotMatch(homeCss, /#transport, \.sample-reveal-toggle/, "light-theme outline rules no longer target Play");
assert.match(read("site/components/first-listen/audio.js"), /toggleAttribute\('data-playing'/, "homepage script still marks playing for the pause icon");

console.log("Play button passed: shared mint circle (lg/md/sm, focus, reduced motion) used by Listen, the shared transport, guided tuning, ear tuning, the embed and the homepage sample.");
