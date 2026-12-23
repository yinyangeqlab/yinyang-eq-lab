// One Play button across the site (owner's choice A, 2026-12-09; neutral fill since 2026-12-12): a filled circle from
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
assert.match(css, /background: var\(--yy-text, #f1f3f7\); color: var\(--yy-bg, #090b10\)/, "neutral fill (owner, 2026-12-12) with a fallback for pages without the kit theme");
assert.match(css, /\.yy-playbtn\.yy-playbtn\[data-size="lg"\] \{ --play-size: 64px; \}/);
assert.match(css, /\.yy-playbtn\.yy-playbtn\[data-size="sm"\] \{ --play-size: 32px; \}/);
assert.match(css, /\.yy-playbtn\.yy-playbtn\.yy-playbtn:focus-visible \{ outline: none; box-shadow: 0 0 0 2px/, "visible focus ring that outranks the site-wide .alpha-app focus outline");
assert.match(read("site/app/community-preferences/community.css"), /\.community-content button:not\(\.yy-playbtn\):hover:not\(:disabled\)\{/, "the Community hover glow leaves the shared Play circle alone");
assert.match(css, /prefers-reduced-motion/);

const users = {
  "site/components/listen/listen-deck.tsx": /<PlayButton size="lg" className="yy-play" data-player-toggle playing=\{isPlaying\}/,
  "site/components/playback-transport.tsx": /<PlayButton className="unified-play" playing=\{playing\} playLabel=\{playLabel\} pauseLabel=\{pauseLabel\}/,
  "site/app/preference-tuning/guided/guided-tuning.tsx": /<PlayButton playing=\{playing\} onClick=\{\(\) => void togglePlay\(\)\}\/>[\s\S]*<PlayButton playing=\{playing\} onClick=\{\(\) => void toggle\(\)\}\/>/,
  "site/app/ear-tuning/page.tsx": /<PlayButton playing=\{playing \|\| starting\} playLabel="Play sound" pauseLabel=\{starting \? "Cancel playback" : "Stop"\}/,
  "site/components/embed-shootout.tsx": /<PlayButton size="sm" playing=\{playing\}/,
  "site/app/eq-compare/page.tsx": /<PlayButton size="lg" className="yy-play" playing=\{inProgress\} disabled=\{playDisabled\} aria-describedby=\{playDisabled \? "quick-status" : undefined\} playLabel=\{`Play with EQ \$\{nameOf\(transportSide\)\}`\} pauseLabel="Pause playback"/,
  "site/components/music-panel.tsx": /<PlayButton className="deck-play-circle" data-player-toggle playing=\{isPlaying\} aria-keyshortcuts="Space" playLabel=\{playQueued \? queuedPlayLabel : "Play music"\} pauseLabel="Pause music"/,
};
for (const [file, pattern] of Object.entries(users)) assert.match(read(file), pattern, file);

const transportCss = read("site/components/playback-transport.css");
assert.match(transportCss, /\.unified-transport button:not\(\.yy-playbtn\)\{/, "the transport's generic button rule leaves Play alone");
assert.doesNotMatch(transportCss, /\.unified-play\{[^}]*min-width/, "no leftover pill sizing");

const home = read("site/app/home-content.tsx");
assert.match(home, /import '@\/components\/play-button\.css';/);
assert.match(home, /<button id="transport" className="yy-playbtn" data-size="lg" aria-label="Play sample"/);
const homeCss = read("site/components/first-listen/home.css");
assert.doesNotMatch(homeCss, /#transport\{width:44px/, "old outlined homepage circle removed");
assert.doesNotMatch(homeCss, /#transport, \.sample-reveal-toggle/, "light-theme outline rules no longer target Play");
assert.match(read("site/components/first-listen/audio.js"), /toggleAttribute\('data-playing'/, "homepage script still marks playing for the pause icon");

console.log("Play button passed: shared neutral circle (lg/md/sm, focus, reduced motion) used by Listen, the shared transport, guided tuning, ear tuning, Personal EQ tuning, the embed, Compare EQs, the Community player and the homepage sample.");

// Play leads every player row (owner, 2026-12-12, "correct placement of play buttons"): on Compare EQs it comes before the song, in the markup too, so focus order matches.
// Compare EQs uses the same player frame as the other Listen modes, which draws its lead in markup order.
assert.match(read("site/components/listen/player-frame.tsx"), /className="yy-deck-lead">\{lead\}\{votes\}</, "The shared frame keeps Play and the song in markup order");
assert.match(read("site/app/eq-compare/page.tsx"), /<PlayButton size="lg" className="yy-play"[^\n]*\n\s*<button type="button" className="yy-song quick-song"/, "Compare EQs: Play comes first in the markup");
assert.match(read("site/app/preference-tuning/editor.tsx"), /<PlayButton className="pt-transport-play" id="saved-eq-listening" playing=\{playing\} aria-label=\{playing \? "Pause music" : "Play music"\}/, "Personal EQ tuning uses the shared Play button");
assert.match(read("site/app/eq-compare/page.tsx"), /Load an EQ on either side to play\./, "disabled Play explains why (Codex R2)");
assert.doesNotMatch(read("site/components/music-panel.tsx"), /className="deck-play"/, "the old player no longer draws its own Play button");
assert.match(read("site/app/globals.css"), /\n\.music-panel-host \.playback-transport > button:not\(\.yy-playbtn\),/, "the old player's button rules leave the shared Play circle alone");
assert.doesNotMatch(read("site/app/globals.css"), /\.music-panel-host \.playback-transport > button,/, "no old-player rule (including the 420 px one) resizes the shared Play circle");
