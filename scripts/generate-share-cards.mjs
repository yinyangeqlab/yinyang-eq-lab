// Renders the static share cards and provides the same artwork to the motion generator.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { build } from "esbuild";
import { SHARE_IMAGE_SIZE, previewTitle, sharePages, sharePreviewCards, shareStillCards, sharePageFor } from "../site/lib/share-pages.mjs";

const root = new URL("../", import.meta.url);
const out = new URL("public/share/", root);
const W = 1200, H = 630; // Coordinates for the artwork, independent of output size.
const ACCENT = "#f0cc7d", RED = "#ff8691", BLUE = "#86b5ff", TEXT = "#edf7f5", MUTED = "#b2c4c9";
const FONT = "Barlow, DejaVu Sans, sans-serif";
const graph = { x: 32, y: 35, width: 334, height: 97 };
const restPhase = .33;
const fixturePath = process.env.YYEQ_SHARE_BENCHMARK_FIXTURES;
const esc = value => String(value).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const source = name => fileURLToPath(new URL("public/" + name, root));

function wrap(text, size, width, glyphWidth = .54) {
  const limit = Math.floor(width / (size * glyphWidth));
  const lines = [];
  for (const word of text.split(" ")) {
    const last = lines.at(-1);
    if (last && last.length + word.length + 1 <= limit) lines[lines.length - 1] += " " + word;
    else lines.push(word);
  }
  return lines;
}

const gaussian = (t, center, width) => Math.exp(-((t - center) ** 2) / width ** 2);
const xAt = t => graph.x + t * graph.width;
function plot(response, color, width = 5, opacity = 1) {
  const path = Array.from({ length: 73 }, (_, i) => {
    const t = i / 72;
    return `${i ? "L" : "M"}${xAt(t).toFixed(1)} ${response(t).toFixed(1)}`;
  }).join(" ");
  return `<path d="${path}" fill="none" stroke="${color}" stroke-width="${width}" opacity="${opacity}"/>`;
}

const baseline = `<path d="M32 81H366" stroke="${MUTED}" stroke-opacity=".28" stroke-width="2"/>`;
const badge = (x, y, label, color) => `<circle cx="${x}" cy="${y}" r="16" fill="#0d1b24" stroke="${color}" stroke-width="2.5"/><text x="${x}" y="${y + 6}" text-anchor="middle" font-size="17" font-weight="700" fill="${color}">${label}</text>`;
const marker = (x, y, color) => `<circle cx="${x}" cy="${y}" r="14" fill="${color}" opacity=".19"/><circle cx="${x}" cy="${y}" r="6" fill="${color}"/>`;

function compare(progress) {
  const a = t => 93 - 31 * gaussian(t, .45, .27) + 15 * t;
  const b = t => 110 - 47 * gaussian(t, .67, .27) - 8 * t;
  return baseline + plot(a, RED, 4 + 2 * progress, .68 + .32 * progress)
    + plot(b, BLUE, 6 - 2 * progress, 1 - .32 * progress)
    + badge(48, 39, "A", RED) + badge(352, 39, "B", BLUE);
}

let audioMath;
async function loadAudioMath() {
  audioMath ??= build({
    stdin: {
      contents: `export { fitJointEq } from "./site/lib/joint-fit";
        export { at, fitGrid } from "./site/lib/peqdb-engine";
        export { toneGainsAt, TONE_WORDS } from "./site/lib/tone-map";
        export { presetFilterResponse } from "./site/lib/peq-preset";`,
      resolveDir: fileURLToPath(root),
    },
    bundle: true, write: false, platform: "node", format: "esm",
  }).then(({ outputFiles }) => import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`));
  return audioMath;
}

const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;

async function quickFitMotif() {
  // The public benchmark CSV is sufficient for an accurate summary when the
  // externally held curve fixture isn't present. Never sketch replacement curves.
  if (!fixturePath) {
    const rows = (await readFile(new URL("public/eq-fitting/eq-fitter-web-scores.csv", root), "utf8")).trim().split("\n").map(line => line.split(","));
    const name = "Moondrop Blessing 2", bands = 15;
    const before = Number(rows.find(r => r[2] === name && r[3] === String(bands) && r[6] === "Before EQ")?.[8]);
    const after = Number(rows.find(r => r[2] === name && r[3] === String(bands) && r[6] === `YinYang Joint Fit ${bands}`)?.[8]);
    if (!Number.isFinite(before) || !Number.isFinite(after)) throw new Error("Missing public benchmark scores.");
    return () => `<text x="26" y="42" fill="${TEXT}" font-size="30" font-weight="700">${name}</text>
      <text x="26" y="72" fill="${MUTED}" font-size="22">15 bands · Harman in-ear 2019</text>
      <text x="26" y="123" fill="${MUTED}" font-size="21">Before EQ</text>
      <rect x="26" y="137" width="340" height="17" rx="5" fill="#97afbb"/>
      <text x="26" y="183" fill="${TEXT}" font-size="26">${before.toFixed(2)} dB RMS</text>
      <text x="26" y="230" fill="${ACCENT}" font-size="21">After EQ</text>
      <rect x="26" y="244" width="${340 * after / before}" height="17" rx="4" fill="${ACCENT}"/>
      <text x="26" y="294" fill="${ACCENT}" font-size="37" font-weight="700">${after.toFixed(2)} dB RMS</text>
      <text x="26" y="327" fill="${MUTED}" font-size="19">20 Hz–10 kHz · One benchmark case</text>`;
  }
  const { at, fitGrid, fitJointEq, presetFilterResponse } = await loadAudioMath();
  const { name, targetName, points, target } = JSON.parse(await readFile(fixturePath, "utf8")).find(row => row.name === "Moondrop Blessing 2");
  const bands = 15, rate = 48000, upperHz = 10_000;
  const filters = fitJointEq(points, target, rate, bands);
  const predict = hz => at(points, hz) + filters.reduce((sum, filter) => sum + presetFilterResponse(hz, filter, rate), 0);
  const offset = mean(fitGrid.map(hz => predict(hz) - at(target, hz)));
  const inputOffset = mean(fitGrid.map(hz => at(points, hz) - at(target, hz)));
  const rms = Math.sqrt(mean(fitGrid.filter(hz => hz <= upperHz).map(hz => (predict(hz) - offset - at(target, hz)) ** 2)));
  const scores = (await readFile(new URL("public/eq-fitting/eq-fitter-web-scores.csv", root), "utf8")).split("\n");
  const row = scores.map(line => line.split(",")).find(fields => fields[2] === name && fields[6] === `YinYang Joint Fit ${bands}`);
  if (!row || Math.abs(rms - Number(row[8])) >= .00002) throw new Error("Quick AutoEQ artwork must match the published benchmark case.");
  const snapshot = JSON.parse(await readFile(new URL("site/data/eq-fitter-rankings.json", root), "utf8"));
  const ranked = snapshot.scores.filter(item => item.budget === bands)
    .sort((a, b) => a.medians.rms_20Hz_to_10kHz_db - b.medians.rms_20Hz_to_10kHz_db);
  const rank = ranked.findIndex(item => item.fitter === row[6]) + 1;
  const freq = t => 20 * (upperHz / 20) ** t;
  const targetMid = at(target, 1000);
  const y = spl => 142 - (spl - targetMid) * 4;
  return () => `
    <text x="26" y="40" fill="${TEXT}" font-size="30" font-weight="700">${esc(name)}</text>
    <text x="26" y="67" fill="${MUTED}" font-size="22">${esc(targetName)} · ${bands} bands</text>
    <g transform="translate(0 35)">
      <path d="M32 97H366 M32 129H366 M32 161H366" stroke="#2c3d45" stroke-width="1"/>
      ${plot(t => y(at(points, freq(t)) - inputOffset), "#97afbb", 2, .8)}
      ${plot(t => y(predict(freq(t)) - offset), ACCENT, 5)}
      <g stroke-dasharray="1 7">${plot(t => y(at(target, freq(t))), TEXT, 2)}</g>
    </g>
    <text x="26" y="270" fill="${ACCENT}" font-size="37" font-weight="700">${rms.toFixed(2)} dB RMS</text>
    <text x="26" y="295" fill="${MUTED}" font-size="19">20 Hz–10 kHz · One benchmark case</text>
    <text x="26" y="328" fill="${TEXT}" font-size="18">All-Band Fit · #${rank} median RMS at ${bands} bands</text>
    <path d="M26 220h16" stroke="#97afbb" stroke-width="2"/>
    <text x="49" y="225" fill="${MUTED}" font-size="17">Before EQ</text>
    <path d="M144 220h16" stroke="${ACCENT}" stroke-width="3"/>
    <text x="167" y="225" fill="${ACCENT}" font-size="17">After EQ</text>
    <path d="M251 220h16" stroke="${TEXT}" stroke-width="2" stroke-dasharray="1 5"/>
    <text x="274" y="225" fill="${TEXT}" font-size="17">Target</text>`;
}

// --yy-tone-wheel in kit/theme.css.
const wheelColors = ["#f59d39", "#bfcd3e", "#4ed99a", "#0ecbdb", "#489dff", "#f05cb9"];
function wheelRim(x, y, radius) {
  return Array.from({ length: 96 }, (_, index) => {
    const colorIndex = index / 16;
    const from = wheelColors[Math.floor(colorIndex)], to = wheelColors[(Math.floor(colorIndex) + 1) % wheelColors.length];
    const blend = colorIndex % 1;
    const color = [1, 3, 5].map(offset => Math.round(parseInt(from.slice(offset, offset + 2), 16) * (1 - blend)
      + parseInt(to.slice(offset, offset + 2), 16) * blend));
    const point = step => {
      const angle = step * Math.PI * 2 / 96;
      return `${x + Math.sin(angle) * radius},${y - Math.cos(angle) * radius}`;
    };
    return `<path d="M${x},${y} L${point(index)} A${radius},${radius} 0 0,1 ${point(Math.min(96.5, index + 2.5))} Z" fill="rgb(${color.join(",")})"/>`;
  }).join("");
}

async function soundWheelMotif() {
  const { toneGainsAt, TONE_WORDS, presetFilterResponse } = await loadAudioMath();
  const x = 104, y = 104, radius = 96;
  const wheel = `<defs><radialGradient id="wheel-shade"><stop stop-color="#eeeef2" stop-opacity=".92"/>
    <stop offset=".14" stop-color="#eeeef2" stop-opacity=".78"/><stop offset=".32" stop-color="#eeeef2" stop-opacity=".42"/>
    <stop offset=".5" stop-color="#eeeef2" stop-opacity=".13"/><stop offset=".68" stop-color="#eeeef2" stop-opacity="0"/>
    </radialGradient></defs>${wheelRim(x, y, radius)}<circle cx="${x}" cy="${y}" r="${radius}" fill="url(#wheel-shade)"/>
    ${TONE_WORDS.map((word, index) => {
      const angle = index * Math.PI / 3;
      return `<text x="${x + 72 * Math.sin(angle)}" y="${y - 75 * Math.cos(angle) + 5}" text-anchor="middle"
        font-size="16" font-weight="700" fill="#10141d">${word}</text>`;
    }).join("")}`;
  const base = t => 85 - 18 * gaussian(t, .08, .24) - 39 * gaussian(t, .76, .22) + 20 * gaussian(t, .99, .12);
  const shapes = { bass: { type: "LSC", hz: 105, q: Math.SQRT1_2 }, ear: { type: "PK", hz: 2800, q: .9 }, treble: { type: "HSC", hz: 6500, q: Math.SQRT1_2 } };
  return progress => {
    const spot = { x: -.40 * progress, y: .36 * progress };
    const gains = toneGainsAt(spot, 0);
    const adjusted = t => base(t) - 4.1 * Object.entries(shapes).reduce((sum, [key, shape]) =>
      sum + presetFilterResponse(20 * 1000 ** t, { ...shape, gain: gains[key] }, 48000), 0);
    return `${wheel}
      <path d="M${x} ${y}l-33 30" stroke="#10141d" stroke-opacity=".70" stroke-width="2" stroke-dasharray="3 5"/>
      <circle cx="${x}" cy="${y}" r="5" fill="none" stroke="#10141d" opacity=".7"/>
      <circle cx="${x + spot.x * 82}" cy="${y + spot.y * 82}" r="10" fill="${TEXT}" stroke="#0b0d12" stroke-width="4"/>
      <g transform="translate(209 5)">
        <path d="M32 58H366 M32 86H366 M32 114H366" stroke="#2c3d45" stroke-width="1"/>
        ${plot(base, "#a2b1bc", 3, .8)}
        ${plot(adjusted, ACCENT, 5)}
        <text x="33" y="151" fill="${MUTED}" font-size="18">Starting target</text>
        <text x="210" y="151" fill="${ACCENT}" font-size="18">Adjusted target</text>
      </g>`;
  };
}

async function benchmarkMotif() {
  const snapshot = JSON.parse(await readFile(new URL("site/data/eq-fitter-rankings.json", root), "utf8"));
  const bands = 10, score = row => row.medians.rms_20Hz_to_10kHz_db;
  // The page leaves out the two fitters the site no longer offers.
  const rows = snapshot.scores.filter(row => row.budget === bands && !/^YinYang (Fixed|Movable) Bands$/.test(row.fitter))
    .sort((a, b) => score(a) - score(b)).slice(0, 4);
  if (rows.length !== 4 || rows[0].fitter !== `YinYang Joint Fit ${bands}`) throw new Error("Expected All-Band Fit first in the benchmark snapshot.");
  const left = 24, right = 372, longest = score(rows[3]);
  return () => `
    <text x="${left}" y="38" fill="${ACCENT}" font-size="25" font-weight="700">Target fit error</text>
    <text x="${left}" y="61" fill="${MUTED}" font-size="14">${bands} bands · median RMS to 10 kHz · ${snapshot.fixtureCount} pairs</text>
    ${rows.map((row, index) => {
      const y = 94 + index * 42, first = index === 0, color = first ? TEXT : MUTED, weight = first ? 700 : 400;
      const name = first ? "YinYang All-Band Fit" : row.fitter === "YinYang PEQdB Unsmoothed" ? "YinYang-tuned PEQdB" : row.fitter;
      return `<text x="${left}" y="${y}" fill="${color}" font-size="16" font-weight="${weight}">${esc(name)}</text>
        <text x="${right}" y="${y}" text-anchor="end" fill="${color}" font-size="16" font-weight="${weight}">${score(row).toFixed(3)} dB</text>
        <rect x="${left}" y="${y + 9}" width="${(right - left) * score(row) / longest}" height="8" rx="4" fill="${first ? ACCENT : "#566677"}"/>`;
    }).join("")}`;
}

const motifs = {
  guided() {
    const response = t => 92 - 33 * gaussian(t, .15, .20) + 15 * gaussian(t, .5, .17) - 27 * gaussian(t, .84, .15);
    const regions = [["Bass", .15, RED], ["Presence", .5, ACCENT], ["Treble", .84, BLUE]];
    return baseline + plot(response, TEXT, 4) + regions.map(([label, position, color]) => {
      const x = xAt(position);
      return marker(x, response(position), color)
        + `<text x="${x}" y="132" text-anchor="middle" fill="${MUTED}" font-size="17">${label}</text>`;
    }).join("");
  },
  modes(progress) {
    return ["TOURNAMENT", "BLIND", "OPEN"].map((label, i) => {
      const x = 28 + i * 117;
      const color = [RED, ACCENT, BLUE][i];
      const strength = .22 + .38 * Math.max(0, 1 - Math.abs(progress * 2 - i));
      return `<rect x="${x}" y="41" width="106" height="80" rx="13" fill="${color}" fill-opacity=".09" stroke="${color}" stroke-opacity="${strength}" stroke-width="3"/>
        <circle cx="${x + 53}" cy="65" r="7" fill="${color}" opacity="${.43 + strength}"/>
        <text x="${x + 53}" y="100" text-anchor="middle" fill="${TEXT}" font-size="12" font-weight="700">${label}</text>`;
    }).join("");
  },
  finder(progress) {
    const response = t => 80 - 37 * gaussian(t, .30, .12) + 35 * gaussian(t, .68, .135);
    const x = xAt(.06 + .88 * progress), y = response(.06 + .88 * progress);
    return baseline + plot(response, ACCENT) + marker(xAt(.30), response(.30), RED)
      + marker(xAt(.68), response(.68), BLUE)
      + `<path d="M${x} 24V132" stroke="${ACCENT}" stroke-width="2" opacity=".70"/>` + marker(x, y, TEXT);
  },
  blind: compare,
  embed: compare,
  open(progress) {
    const reference = t => 87 - 26 * gaussian(t, .4, .28) + 12 * t;
    const selected = t => 106 - 42 * gaussian(t, .65, .31) - 16 * t;
    return baseline + plot(reference, RED, 5, .86) + plot(selected, BLUE, 5)
      + marker(xAt(.20 + .60 * progress), selected(.20 + .60 * progress), BLUE);
  },
  bracket(progress) {
    const bracket = "M48 37h88v30h78v21h87M48 71h88v-4M48 103h88v19h78V88M48 137h88v-15";
    return `<path d="${bracket}" fill="none" stroke="${ACCENT}" stroke-opacity=".64" stroke-width="5"/>
      <path d="M48 37h88v30h78v21h87" pathLength="1" fill="none" stroke="${TEXT}" stroke-width="5"
        stroke-dasharray=".15 .85" stroke-dashoffset="${-progress}"/>` + marker(326, 88, ACCENT);
  },
  ranking(progress) {
    return [.86, .71, .58, .45].map((value, i) => `<rect x="46" y="${29 + i * 34}"
      width="${300 * (value + (i % 2 ? -1 : 1) * progress * .05)}" height="19" rx="9"
      fill="${[ACCENT, BLUE, BLUE, RED][i]}" opacity="${1 - i * .12}"/>`).join("");
  },
  library(progress) {
    return [BLUE, ACCENT, RED].map((color, i) => {
      const x = 129 - i * 47;
      return `<g transform="translate(${x} 24)">
        <rect width="115" height="115" rx="9" fill="#09131b" stroke="${color}" stroke-width="3"/>
        ${Array.from({ length: 30 }, (_, j) => `<path transform="rotate(${12*j} 58 58)" d="M58 35V${12 + 9*Math.sin(j*1.6+progress*3)}" stroke="${color}" stroke-width="4"/>`).join("")}
        <circle cx="58" cy="58" r="15" fill="${color}"/><circle cx="58" cy="58" r="4" fill="#09131b"/></g>`;
    }).join("") + `<circle cx="316" cy="82" r="42" fill="${ACCENT}"/><path d="M305 62 L335 82 L305 102Z" fill="#09131b"/>`;
  },
  suggestions(progress, phase) {
    return `<circle cx="327" cy="82" r="36" fill="${ACCENT}"/><path d="M310 82H344 M327 65V99" stroke="#09131b" stroke-width="7"/>` + `<g transform="scale(.75 1)">${
    Array.from({ length: 19 }, (_, i) => {
      const envelope = 12 + 68 * gaussian(i, 9, 6.3);
      const h = envelope * (.55 + .45 * Math.sin(phase * Math.PI * 2 + i * 1.7) ** 2);
      return `<rect x="${37 + i * 17}" y="${82 - h / 2}" width="8" height="${h}" rx="4" fill="${i < 9 ? RED : BLUE}"/>`;
    }).join("")}</g>`;
  },
  community(progress) {
    return baseline + [.42, .73, .32, .63, .51].map((value, i) => {
      const x = 61 + i * 68, y = 118 - value * 100 + (i % 2 ? -1 : 1) * progress * 8;
      return `<path d="M${x} ${y - 19}v38" stroke="${BLUE}" stroke-width="3"/>` + marker(x, y, ACCENT);
    }).join("");
  },
  journal(progress) {
    return baseline + plot(t => 83 + Math.sin(t * 22) * (15 + 12 * progress) * Math.sin(Math.PI * t), BLUE);
  },
  credits(progress) {
    return `<path d="M93 51c-21 0-35 12-35 34v17h40V68H77c2-6 8-10 16-11Zm69 0c-21 0-35 12-35 34v17h40V68h-21c2-6 8-10 16-11Z" fill="${ACCENT}"/>
      <path d="M197 66h142m-142 31h${105 + progress * 26}" stroke="${BLUE}" stroke-width="6"/>`;
  },
  book(progress) {
    return `<path d="M199 58c-33-20-71-24-120-18v76c51-4 84 3 120 23 36-20 69-27 120-23V40c-49-6-87-2-120 18v81"
      fill="none" stroke="${ACCENT}" stroke-width="4"/>
      <path d="M100 66q46-3 75 9m-75 18q46-3 75 9m48-27q29-12 75-9m-75 36q29-12 75-9"
      fill="none" stroke="${BLUE}" stroke-width="4" opacity="${.55 + .45 * progress}"/>`;
  },
  history(progress) {
    return [308, 216, 265].map((width, index) => {
      const y = 33 + index * 42;
      return `<path d="M46 ${y}h${width}" stroke="${MUTED}" stroke-opacity=".28" stroke-width="8"/>
        <path d="M46 ${y}h${width * (.16 + .65 * progress / (index + 1))}" stroke="${ACCENT}" stroke-width="8"/>`;
    }).join("");
  },
  privacy(progress) {
    return `<path d="M199 24l58 22v36c0 25-20 47-58 63-38-16-58-38-58-63V46Z"
      fill="${ACCENT}" fill-opacity="${.09 + progress * .12}" stroke="${ACCENT}" stroke-width="4"/>
      <path d="m174 84 16 16 33-36" fill="none" stroke="${TEXT}" stroke-width="5"/>`;
  },
  keys(progress) {
    return [["SPACE", 53, 112], ["A", 182, 62], ["B", 261, 62]].map(([label, x, width], i) =>
      `<rect x="${x}" y="54" width="${width}" height="58" rx="10" fill="${ACCENT}" fill-opacity="${i === 0 ? .14 : .08 + (i === 1 ? progress : 1 - progress) * .34}" stroke="${ACCENT}" stroke-width="2"/>
        <text x="${x + width / 2}" y="91" fill="${TEXT}" font-size="20" font-weight="700" text-anchor="middle">${label}</text>`).join("");
  },
  version(progress) {
    return `<g fill="none" stroke-width="6"><path d="m128 49-47 35 47 35m142-70 47 35-47 35" stroke="${ACCENT}"/>
      <path d="m216 43-34 83" stroke="${RED}" opacity="${.64 + .36 * progress}"/></g>`;
  },
};

function svg(size, body) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">${body}</svg>`);
}

const headlines = {
  "listen": [
    "Compare",
    "Switch sounds on the same song. Pick your favorite by ear."
  ],
  "software-licenses": [
    "Software Licenses",
    "See the code behind your EQ."
  ],
  "eq-compare": [
    "A/B EQs",
    "Two presets. One passage. Which sounds better?"
  ],
  "shootout": [
    "Target Shootout",
    "Hear two hidden tunings. Pick one to reveal the curves."
  ],
  "personal": [
    "Personal Tournament",
    "Build your own ranking, one matchup at a time."
  ],
  "preference-tuning": [
    "Advanced Tuning",
    "Shape the curve by ear. Fine-tune up to 30 bands."
  ],
  "graph-viewer": [
    "Graph Viewer",
    "Overlay headphones, targets and EQs. Align them anywhere."
  ],
  "ear-tuning": [
    "Peak & Dip Finder",
    "Find the frequency behind a harsh or hollow sound."
  ],
  "community": [
    "Community Preferences",
    "See which tunings listeners choose in blind tests."
  ],
  "music-library": [
    "Jukebox",
    "Browse by cover. Loop a passage. Listen with your EQ."
  ],
  "curve-credits": [
    "Credits",
    "Meet the creators behind the curves and music."
  ],
  "privacy": [
    "Privacy Notice",
    "Choose what stays local and what you share."
  ],
  "terms": [
    "Terms of Use",
    "Your music, your presets and your rights."
  ],
  "glossary-guides": [
    "EQ Glossary",
    "From gain to Q, learn what each control changes."
  ],
  "audio-facts": [
    "Audio Fact Checks",
    "What does the evidence say about headphone sound?"
  ],
  "listening-methodology": [
    "How We Test",
    "Follow a measurement from target fit to blind vote."
  ],
  "eq-fitter-benchmark-all-band": [
    "EQ Fitter Benchmark",
    "See how closely each method matches the target."
  ],
  "shortcuts": [
    "Playback Keys",
    "Switch between sounds without leaving the music."
  ],
  "about": [
    "About the Lab",
    "A listening lab for finding your own sound."
  ],
  "version": [
    "Release Notes",
    "See what changed in the lab."
  ],
  "journal": [
    "Listening Journal",
    "Explore published listening notes and gear."
  ],
  "share-shootout": [
    "Create a Shootout",
    "Pick two to four targets and share a blind test."
  ],
  "blind-research": [
    "Blind Research",
    "Vote by ear before the targets are revealed."
  ],
  "open-comparison": [
    "Open Comparison",
    "Choose both targets and hear the difference."
  ],
  "rankings": [
    "Research Rankings",
    "See how targets fare in blind comparisons."
  ],
  "song-suggestions": [
    "Suggest a Song",
    "What track brings out the difference?"
  ],
  "shared-shootout": [
    "Blind Shootout",
    "Put on headphones and choose A or B."
  ],
  "private": [
    "Private Page",
    "Open YinYang EQ to continue."
  ],
  "guided-personal-eq": [
    "Guided Personal EQ",
    "Drag to where it sounds best, then compare blind."
  ],
  "quick-autoeq": [
    "Quick AutoEQ",
    "Match your headphones to a target in seconds."
  ]
};
// Large product demonstrations. The generic blind player uses no target data.
const label = (x,y,text,size=22,color=TEXT,weight=600) =>
  `<text x="${x}" y="${y}" font-weight="${weight}" font-size="${size}" fill="${color}">${esc(text)}</text>`;
const box = (x,y,w,h,fill,r=12) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const reviewRows = {
  privacy: ["Your choices","Listening history","Research participation","Sync & Devices"],
  private: ["Private Page","Your account","Saved EQs","Listening history"],
  terms: ["Terms of Use","Music and permissions","Sharing your EQ","Research choices"],
  "software-licenses": ["Open source","PEQdB","Licenses","Source code"],
  version: ["YinYang EQ","Release Notes","Source code","Report a bug"],
  "glossary-guides": ["EQ Glossary","Gain  ·  Level in dB","Q  ·  Filter width","Hz  ·  Frequency"],
  "audio-facts": ["Audio Fact Checks","Headphones & targets","Digital audio","Loudness & listening"],
  "listening-methodology": ["Listening tests","Match the target","Compare A and B","Review the votes"],
  "curve-credits": ["Credits","Target curves","Music","Cover images"],
  shortcuts: ["Playback Keys","Space     Play or pause","A / B       Switch sound","← / →      Seek"],
  journal: ["Listening Journal","Listening notes","Comparisons","Equipment"],
  about: ["YinYang EQ","Listen blind","Create an EQ","Measure your IEMs"],
  community: ["Community Preferences","Personal tournaments","Randomized sample","How to read the results"],
  rankings: ["Research Rankings","Blind comparisons","Target preferences","How scores work"],
};
function wave(progress,offset=0) {
  return Array.from({length:76},(_,i)=>{
    const height=8+64*(.2+.8*Math.sin(i*.17+offset)**2)*(.38+.62*Math.cos(i*2.32)**2);
    return box(26+i*5,83-height/2,3.5,height,i<12+progress*49?ACCENT:"#607481",1.75);
  }).join("");
}
function demo(page,progress,phase) {
  const rows=reviewRows[page.slug];
  if(rows) {
    const art = page.slug === "glossary-guides" ? motifs.finder : page.slug === "audio-facts" ? motifs.guided : motifs[page.kind];
    return label(24,41,rows[0],24)+`<g transform="translate(44 44) scale(.86)">${art(progress,phase)}</g>`+
      rows.slice(1).map((text,i)=>box(20,191+52*i,390,46,i===0?"#33291a":"#1c212d",8)+label(36,222+52*i,text,20,i===0?ACCENT:TEXT)).join("");
  }
  if(page.kind==="library"||page.kind==="suggestions"){
    return label(22,40,page.kind==="library"?"Jukebox":"Song Suggestions",26)+
      `<g transform="translate(16 51)">${motifs[page.kind](progress,phase)}</g>
       <g transform="translate(0 169) scale(1 .76)">${wave(progress,1)}</g>`+
      box(22,288,385,51,ACCENT,24)+label(95,321,page.kind==="library"?"▶   Play with EQ":"＋  Suggest a song",22,"#2a1c05");
  }
  if(page.kind==="graphs"){
    const rise = (t, depth, peak) => 92 - 34 * gaussian(t, .7, peak) - depth * (1 - t) ** 3 + 30 * gaussian(t, 1, .13);
    return label(24,42,"Graph Viewer",26)+`<g transform="translate(0 72) scale(1.08)"><path d="M32 35H366 M32 67H366 M32 99H366 M32 131H366" stroke="#2c3d45"/>
      <path d="M220 28V138" stroke="${TEXT}" stroke-width="2" stroke-dasharray="3 5" opacity=".6"/>
      <g stroke-dasharray="0.1 9" stroke-linecap="round">${plot(t => rise(t, 26, .17), ACCENT, 5)}</g>${plot(t => rise(t, -22, .15) + 5 * Math.sin(t * 38) * t ** 3, "#5ed3bd", 4)}</g>`+
      label(26,258,"20 Hz",17,MUTED)+label(342,258,"20 kHz",17,MUTED)+box(22,286,385,50,"#233345")+label(52,319,"Headphones     Targets     EQs",20);
  }
  if(page.kind==="finder")return label(24,42,"Peak & Dip Finder",26)+
    `<g transform="translate(0 56) scale(1.08)">${motifs.finder(progress)}</g>`+
    label(26,254,"20 Hz",17,MUTED)+label(342,254,"20 kHz",17,MUTED)+box(22,286,385,50,"#233345")+label(52,319,"Tone       Pink noise       Music",20);
  if(page.kind==="bracket")return label(24,42,"Personal tournament",26)+
    `<g transform="translate(0 60) scale(1.09)">${motifs.bracket(progress)}</g>`+label(23,266,"Which do you prefer?",21)+choices(progress);
  if(page.slug==="share-shootout")return label(24,42,"Create a blind test",26)+
    ["Target 1","Target 2","Add target"].map((name,i)=>box(22,70+i*62,386,52,"#1c2532")+label(42,104+i*62,name,22)+label(364,104+i*62,i===2?"+":"✓",25,ACCENT)).join("")+
    box(22,286,386,52,ACCENT,26)+label(154,320,"Share link",23,"#2a1c05")+`<circle cx="${120+progress*5}" cy="312" r="6" fill="#2a1c05"/>`;
  if (page.kind === "open" || page.slug === "eq-compare" || page.slug === "listen") {
    const [title, art, caption] = page.slug === "listen" ? ["Compare", motifs.modes, "Choose a listening mode"]
      : page.slug === "eq-compare" ? ["A/B EQs", compare, "Switch between presets"]
      : ["Open comparison", motifs.open, "Choose two targets"];
    return label(24,43,title,27) + `<g transform="translate(16 53)">${art(progress)}</g>` +
      label(25,247,caption,22,ACCENT) + choices(progress);
  }
  const head = "Blind comparison";
  return label(24,43,head,27)+`<g transform="translate(0 36)">${wave(progress)}</g>`+
    box(26,171,378,4,"#4d5560")+box(26,171,60+progress*240,4,ACCENT)+
    `<circle cx="${86+progress*240}" cy="173" r="8" fill="${ACCENT}"/>`+
    label(25,230,"Same passage",20,MUTED)+label(283,230,"↻   Loop",20,ACCENT)+choices(progress);
}
function choices(progress){
  return ["A","B"].map((letter,i)=>box(22+i*198,282,188,59,i?"#253c6a":"#642435",29)+
    label(60+i*198,319,"Sound "+letter,23)+`<circle cx="${46+i*198}" cy="311" r="${4+6*(i?progress:1-progress)}" fill="${i?BLUE:RED}"/>`).join("");
}

function textArt(page, size) {
  if (page.kind === "home") return svg(size, `
    <defs><linearGradient id="sky" x2="0" y2="1">
      <stop stop-color="#070e12" stop-opacity=".62"/><stop offset=".4" stop-color="#070e12" stop-opacity="0"/>
    </linearGradient></defs>
    <rect width="${W}" height="${H}" fill="url(#sky)"/>
    <text x="600" y="148" text-anchor="middle" font-size="82" font-weight="700" fill="${TEXT}">Find Your Sound</text>`);
  const feature = headlines[page.slug === "discover" ? "rankings" : page.slug];
  if (feature) {
    const [heading, sub] = feature;
    const lines = wrap(heading, 69, 532, .58);
    const start = 310 - lines.length*40;
    return svg(size, `
      <defs><linearGradient id="shade"><stop stop-color="#040914" stop-opacity=".96"/><stop offset=".37" stop-color="#040914" stop-opacity=".72"/><stop offset=".68" stop-color="#040914" stop-opacity=".1"/></linearGradient></defs>
      <rect width="1200" height="630" fill="url(#shade)"/>
      ${label(150,89,"YinYang EQ",32)}
      ${lines.map((line,i)=>label(60,start+74*i,line,69,i===0?TEXT:ACCENT,700)).join("")}
      ${wrap(sub,34,480,.56).map((line,i)=>label(64,start+74*lines.length+i*43,line,34,"#e0eaf3",400)).join("")}`);
  }
  const title = page.private ? "Private Page" : previewTitle(page);
  const tagline = page.private ? "Open YinYang EQ to continue." : page.tagline;
  const wide = ["soundWheel", "guided", "phoneEq", "androidApps", "qudelixApps", "quickFit", "embed"].includes(page.kind);
  const titleSize = wide ? 68 : 78;
  const lines = wrap(title, titleSize, wide ? 475 : 605, .54);
  const titleY = 260 - (lines.length - 1) * 28;
  const copyY = titleY + (lines.length - 1) * titleSize * 1.04 + 60;
  return svg(size, `
    <defs>
      <linearGradient id="shade"><stop stop-color="#070e12" stop-opacity=".97"/>
        <stop offset=".27" stop-color="#070e12" stop-opacity=".86"/><stop offset=".62" stop-color="#070e12" stop-opacity=".18"/>
        <stop offset="1" stop-color="#070e12" stop-opacity="0"/></linearGradient>
      <linearGradient id="floor" x2="0" y2="1"><stop offset=".52" stop-color="#070e12" stop-opacity="0"/>
        <stop offset="1" stop-color="#070e12" stop-opacity=".78"/></linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#shade)"/><rect width="${W}" height="${H}" fill="url(#floor)"/>
    <text x="150" y="88" font-weight="600" font-size="32" fill="${TEXT}">YinYang EQ</text>
    ${lines.map((line, i) => `<text x="66" y="${titleY + i * titleSize * 1.04}" font-weight="700" font-size="${titleSize}" fill="${TEXT}">${esc(line)}</text>`).join("")}
    ${wrap(tagline, 38, wide ? 460 : 495).map((line, i) => `<text x="69" y="${copyY + i * 45}" font-size="38" fill="${MUTED}">${esc(line)}</text>`).join("")}
  `);
}

const scenes = new Map();
export function encodeShareStill(frame) {
  return frame.jpeg({ quality: 96, chromaSubsampling: "4:4:4", mozjpeg: true }).toBuffer();
}

export async function prepareShareCard(page, size = SHARE_IMAGE_SIZE) {
  // Use the same still artwork that the homepage shows with reduced motion.
  if (!scenes.has(size.width)) {
    scenes.set(size.width, sharp(fileURLToPath(new URL("scripts/share-artwork/mountain-lake.webp", root)))
      .resize(size.width, size.height, { fit: "cover" }).toBuffer());
  }
  const logo = await sharp(source("brand-header.svg"))
    .resize(Math.round(92 * size.width / W)).png().toBuffer();
  const { data: background, info } = await sharp(await scenes.get(size.width)).composite([
    { input: textArt(page, size) },
    ...(page.kind === "home" ? [] : [{ input: logo, left: Math.round(55 * size.width / W), top: Math.round(47 * size.height / H) }]),
  ]).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (page.kind === "androidApps" || page.kind === "qudelixApps") {
    const scale = size.width / W;
    const inputs = page.kind === "androidApps"
      ? [["android/screens/phone-eq/home.webp", 205, 680, 120], ["android/qudelix-5k-cutout.webp", 190, 918, 158], ["android/qudelix-5k-plus-cutout.webp", 190, 918, 340]]
      : [["android/qudelix-5k-cutout.webp", 270, 621, 215], ["android/qudelix-5k-plus-cutout.webp", 270, 890, 215]];
    const assets = await Promise.all(inputs.map(async ([name, width, x, y]) => ({
      input: await sharp(source(name)).resize(Math.round(width * scale)).png().toBuffer(),
      left: Math.round(x * scale), top: Math.round(y * scale),
    })));
    return () => sharp(background, { raw: info }).composite(assets);
  }
  if (page.kind === "phoneEq") {
    const ratio = size.width / W;
    const screenshots = await Promise.all(["home", "create-eq"].map(async (name, i) => ({
      input: await sharp(source(`android/screens/phone-eq/${name}.webp`)).resize(Math.round(218 * ratio)).png().toBuffer(),
      left: Math.round((665 + i * 245) * ratio), top: Math.round(112 * ratio),
    })));
    return () => sharp(background, { raw: info }).composite(screenshots);
  }
  if (page.kind === "guided") {
    // Guided tuning's own well, drawn by site/lib/guided-pad with the ball on its way to Crisp.
    const { TONE_WORDS } = await loadAudioMath(), ratio = size.width / W, x = 872, y = 318, wide = 600, tall = 576;
    const well = await sharp(fileURLToPath(new URL("scripts/share-artwork/guided-well.webp", root))).resize(Math.round(wide * ratio)).png().toBuffer();
    const words = TONE_WORDS.map((word, i) => {
      const angle = i * Math.PI / 3, side = Math.round(Math.sin(angle) * 2), near = word === "Crisp";
      return `<text x="${x + side * 100}" y="${y - Math.cos(angle) * (side ? 246 : 243) + 9}" text-anchor="${side > 0 ? "start" : side ? "end" : "middle"}" font-size="${near ? 31 : 26}" font-weight="${near ? 700 : 600}"
        fill="${TEXT}" stroke="#040914" stroke-opacity=".6" stroke-width="5" stroke-linejoin="round" paint-order="stroke">${word}</text>`;
    }).join("");
    const dusk = svg(size, `<defs><radialGradient id="dusk"><stop offset=".5" stop-color="#040914" stop-opacity=".38"/><stop offset="1" stop-color="#040914" stop-opacity="0"/></radialGradient></defs>
      <ellipse cx="${x}" cy="${y}" rx="400" ry="345" fill="url(#dusk)"/>`);
    return () => sharp(background, { raw: info }).composite([
      { input: dusk }, { input: well, left: Math.round((x - wide / 2) * ratio), top: Math.round((y - tall / 2) * ratio) }, { input: svg(size, words) },
    ]);
  }
  if (page.kind === "wallpaper" || page.kind === "extras") {
    const ratio = size.width / W;
    const displays = [[675, 338, 440, 244], [1022, 295, 138, 295]];
    const screens = await Promise.all(displays.map(async ([x,y,w,h], index) => ({
      input: await sharp(index && page.kind === "extras" ? source("android/screens/phone-eq/home.webp") : await scenes.get(size.width))
        .resize(Math.round(w * ratio), Math.round(h * ratio)).extend({ top: 5, bottom: 5, left: 5, right: 5, background: TEXT }).png().toBuffer(),
      left: Math.round(x * ratio), top: Math.round(y * ratio),
    })));
    return () => sharp(background, { raw: info }).composite(screens);
  }
  if (headlines[page.slug] || page.slug === "discover") {
    if (page.slug === "discover") page = { ...page, slug: "rankings" };
    const wheel = page.kind === "soundWheel";
    const benchmark = page.kind === "benchmark";
    const render = wheel ? await soundWheelMotif()
      : benchmark ? await benchmarkMotif() : page.kind === "quickFit" ? await quickFitMotif() : null;
    const width = wheel ? 604 : render ? 396 : 430;
    const height = wheel ? 220 : benchmark ? 252 : 362;
    const zoom = wheel ? 560/width : benchmark ? 1.27 : 1.16;
    const x = 1150-width*zoom, y = 335-height*zoom/2;
    return (phase=restPhase) => {
      const progress = .5-.5*Math.cos(phase*Math.PI*2);
      const content = render ? render(progress,phase) : demo(page,progress,phase);
      return sharp(background,{raw:info}).composite([{input:svg(size,`
        <g transform="translate(${x} ${y}) scale(${zoom})" stroke-linecap="round" stroke-linejoin="round">
        <rect x="-6" y="-6" width="${width+12}" height="${height+12}" rx="24" fill="#07090f" stroke="#566677" stroke-width="1.5"/>
        ${box(0,0,width,height,"#10141e",19)}${content}</g>`)}]);
    };
  }
  if (page.kind === "home") return () => sharp(background, { raw: info });
  throw new Error("Missing share artwork for " + page.slug);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await mkdir(out, { recursive: true });
  // The legacy Discover image URL now points to the Rankings artwork.
  const pages = [
    ...sharePreviewCards,
    ...sharePages.filter(page => page.stillOnly),
    ...shareStillCards,
    { ...sharePageFor("/discover"), slug: "discover" },
  ].filter(page => !page.image || page.image.path === `/share/${page.slug}.jpg`);
  const slug = process.argv.find(arg => arg.startsWith("--slug="))?.slice(7);
  if (slug && !pages.some(page => page.slug === slug)) throw new Error("Unknown generated share-card slug.");
  const done = new Set();
  for (const page of pages) {
    if (done.has(page.slug) || (slug && page.slug !== slug)) continue;
    done.add(page.slug);
    const render = await prepareShareCard(page);
    const jpg = await encodeShareStill(render());
    await writeFile(new URL(`${page.slug}.jpg`, out), jpg);
    console.log(`${page.slug}.jpg ${Math.round(jpg.length / 1024)} KB`);
  }
}
