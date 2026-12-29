// Draws the cards in scenes.tsx in Chromium. The measured curves stay outside Git: set YYEQ_SHARE_BENCHMARK_FIXTURES to the benchmark's fixtures.json.
import { readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build } from "esbuild";

const root = new URL("../../", import.meta.url);
/** The moment each still picture shows. */
export const SCENE_REST = {
  "quick-autoeq": .6, "preference-tuning": .17, "graph-viewer": 0, welcome: 0, listen: .1, shootout: .45, "blind-research": .45, personal: .45, "shared-shootout": .45,
  "open-comparison": .45, "eq-compare": .45, "ear-tuning": .42, "eq-fitter-benchmark-all-band": 0, "music-library": 0, "song-suggestions": 0, "guided-personal-eq": 0,
  android: 0, "phone-eq": 0, "qudelix-companion": 0, miscellaneous: 0, wallpapers: 0, community: 0, rankings: 0, "share-shootout": 0, "curve-credits": 0, privacy: 0, terms: 0,
  "software-licenses": 0, version: 0, about: 0, journal: 0, "glossary-guides": 0, "audio-facts": 0, "listening-methodology": 0, shortcuts: 0, private: 0,
};
const TYPES = { ".svg": "image/svg+xml", ".ttf": "font/ttf", ".png": "image/png", ".webp": "image/webp" };

/** The homepage song as the player sees it: 150 columns of its outline, and its spectrum in 72 steps from 20 Hz to 20 kHz, read
 * 30 times a second with the analyser's settings (2,048 samples, Blackman window, -100 to -30 dB) and the player's own attack and release. */
async function readSong() {
  const rate = 48000, size = 2048, fps = 30, bands = 72, columns = 150;
  const { stdout } = await promisify(execFile)("ffmpeg", ["-v", "error", "-i", fileURLToPath(new URL("public/sample-assets/a.flac", root)), "-ac", "1", "-ar", String(rate), "-f", "f32le", "-"], { encoding: "buffer", maxBuffer: 1 << 26 });
  const pcm = new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length)), seconds = pcm.length / rate;
  const peaks = Array.from({ length: columns }, (_, i) => pcm.subarray(i * pcm.length / columns, (i + 1) * pcm.length / columns).reduce((peak, value) => Math.max(peak, Math.abs(value)), 0));
  const loudest = Math.max(...peaks), blackman = Array.from({ length: size }, (_, i) => .42 - .5 * Math.cos(2 * Math.PI * i / size) + .08 * Math.cos(4 * Math.PI * i / size));
  const reading = (end, bin) => {
    let re = 0, im = 0;
    for (let i = 0; i < size; i++) { const value = (pcm[end - size + i] ?? 0) * blackman[i], turn = 2 * Math.PI * bin * i / size; re += value * Math.cos(turn); im -= value * Math.sin(turn); }
    return Math.max(0, Math.min(1, (20 * Math.log10(Math.hypot(re, im) / size + 1e-9) + 100) / 70));
  };
  const levels = Array(bands).fill(0);
  const spectrum = Array.from({ length: Math.round(seconds * fps) }, (_, frame) => {
    for (let i = 0; i < bands; i++) {
      const bin = Math.round(20 * 1000 ** (i / (bands - 1)) * size / rate), end = Math.round(frame / fps * rate);
      const energy = (reading(end, bin) + reading(end, Math.max(0, bin - 1)) + reading(end, bin + 1)) / 3;
      levels[i] += (energy - levels[i]) * (1 - Math.exp(-1 / fps / (energy > levels[i] ? .035 : .17)));
    }
    return levels.map(level => Number(level.toFixed(4)));
  });
  return { seconds, peaks: peaks.map(peak => Number((peak / loudest).toFixed(4))), spectrum };
}
let song;

export async function openShareScenes(size) {
  const fixturePath = process.env.YYEQ_SHARE_BENCHMARK_FIXTURES, playwright = process.env.BROWSER_CHECK_PLAYWRIGHT;
  if (!fixturePath || !playwright) throw new Error("Set YYEQ_SHARE_BENCHMARK_FIXTURES and BROWSER_CHECK_PLAYWRIGHT to draw these cards. They show measured curves and never invented ones.");
  const fixtures = JSON.parse(await readFile(fixturePath, "utf8"));
  song ??= await readSong();
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL("scenes.tsx", import.meta.url))], bundle: true, write: false, outdir: "out", format: "esm", jsx: "automatic", conditions: ["style"], logLevel: "error",
    tsconfig: fileURLToPath(new URL("site/tsconfig.json", root)), loader: { ".webp": "dataurl" },
    // An address such as "/brand-mark.svg" is served from public/. Pictures next to the code go into the bundle.
    plugins: [{ name: "public", setup: ({ onResolve }) => onResolve({ filter: /^\/[^?]*\.(ttf|woff2|svg|png|webp|jpg)/ }, ({ path }) => ({ path, external: true })) }],
    define: { "process.env.NODE_ENV": '"production"' }, nodePaths: [fileURLToPath(new URL("node_modules", root))],
  });
  const [script, style] = [".js", ".css"].map(kind => outputFiles.find(file => file.path.endsWith(kind)).text);
  const { chromium } = await import(playwright);
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_CHECK_EXECUTABLE ?? "/usr/bin/chromium" });
  const context = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: size.width / 1200, colorScheme: "dark" });
  await context.addInitScript(({ fixtures, song }) => { window.shareFixtures = fixtures; window.shareSong = song; localStorage.setItem("preference-tuning-pad", "wheel"); }, { fixtures, song });
  await context.route("**/*", async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/") return route.fulfill({ contentType: "text/html", body: '<!doctype html><html data-site-theme="dark" lang="en"><link rel="stylesheet" href="/scene.css"><div id="root"></div><script type="module" src="/scene.js"></script></html>' });
    if (pathname === "/scene.js") return route.fulfill({ contentType: "text/javascript", body: script });
    if (pathname === "/scene.css") return route.fulfill({ contentType: "text/css", body: style });
    const body = await readFile(new URL(`public${pathname}`, root)).catch(() => null);
    return body ? route.fulfill({ contentType: TYPES[extname(pathname)] ?? "application/octet-stream", body }) : route.abort();
  });
  async function open(slug) {
    const page = await context.newPage();
    const failed = new Promise((_, reject) => page.once("pageerror", reject));
    failed.catch(() => {});
    await page.goto("http://share.localhost/");
    await Promise.race([failed, page.waitForFunction(() => window.drawShareCard, null, { timeout: 10_000 })]);
    await page.evaluate(async slug => { window.drawShareCard(slug, 0); await document.fonts.ready;
      // "scripts/package-static-assets.mjs" restores the site's font.
      if (![...document.fonts].some(font => font.family.includes("YinYang UI") && font.status === "loaded")) throw new Error("The site font is missing from public/sample-assets.");
    }, slug);
    await page.waitForTimeout(400);
    return { close: () => page.close(), async draw(phase) {
      await page.evaluate(([slug, phase]) => { window.drawShareCard(slug, phase); return new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))); }, [slug, phase]);
      return page.screenshot({ type: "png" });
    } };
  }
  return { open, close: () => browser.close() };
}
