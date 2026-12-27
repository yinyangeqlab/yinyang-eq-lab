// Splits the stored song outlines into small packs, so a page loads the song it shows and not all of them.
//   node scripts/prepare-song-outlines.mjs [--check]
// Reads site/data/{listening-pool-waveforms,music-waveforms,waveform-levels}.json. Run it again after any of them changes.
// Writes site/data/song-outlines/NN.json (eight songs each: outline and levels) and site/data/song-strokes.json, which
// holds the 48 strokes of each song's wheel as one hexadecimal digit a stroke, 0 to 15, against the song's own peak.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
const data = new URL("../site/data/", import.meta.url), read = name => JSON.parse(readFileSync(new URL(name, data), "utf8"));
const levels = read("waveform-levels.json"), outlines = {};
for (const [url, outline] of Object.entries({ ...read("music-waveforms.json"), ...read("listening-pool-waveforms.json") })) {
  const local = /^\/(?:__local-listening-pool|api\/listening-audio)\/([\w-]+)$/.exec(url), shantae = /^\/music\/shantae\/([\w-]+)\./.exec(url);
  const id = local ? local[1] : shantae && `shantae-${shantae[1]}`;
  if (id) outlines[id] = outline;
}
const ids = Object.keys(levels).sort();
for (const id of ids) if (!outlines[id]) throw new Error(`${id} has levels but no outline`);
for (const id of Object.keys(outlines)) if (!levels[id]) throw new Error(`${id} has an outline but no levels`);

function strokes(outline) {
  const bytes = Buffer.from(outline, "base64"), bins = bytes.length / 4;
  const peaks = Array.from({ length: 48 }, (_, i) => {
    let peak = 0;
    for (let bin = Math.floor(i * bins / 48); bin < Math.floor((i + 1) * bins / 48); bin++)
      for (let part = 0; part < 4; part++) peak = Math.max(peak, (part % 2 ? 1 : -1) * bytes.readInt8(bin * 4 + part) / 127);
    return peak;
  });
  const top = Math.max(.01, ...peaks);
  return peaks.map(peak => Math.round(peak / top * 15).toString(16)).join("");
}

const files = { "song-strokes.json": Object.fromEntries(ids.map(id => [id, strokes(outlines[id])])) };
for (let at = 0; at < ids.length; at += 8)
  files[`song-outlines/${String(at / 8).padStart(2, "0")}.json`] = Object.fromEntries(ids.slice(at, at + 8).map(id => [id, [outlines[id], levels[id]]]));
const folder = new URL("song-outlines/", data), old = existsSync(folder) ? readdirSync(folder).map(name => `song-outlines/${name}`) : [];
const extra = old.filter(name => !files[name]), text = name => JSON.stringify(files[name]) + "\n";
if (process.argv.includes("--check")) {
  const wrong = [...extra, ...Object.keys(files).filter(name => !existsSync(new URL(name, data)) || readFileSync(new URL(name, data), "utf8") !== text(name))];
  if (wrong.length) { console.error(`Not up to date: ${wrong.join(", ")}`); process.exit(1); }
  console.log(`${ids.length} songs in ${Object.keys(files).length - 1} packs are up to date`);
} else {
  mkdirSync(folder, { recursive: true });
  for (const name of extra) rmSync(new URL(name, data));
  for (const name of Object.keys(files)) writeFileSync(new URL(name, data), text(name));
  console.log(`${ids.length} songs in ${Object.keys(files).length - 1} packs`);
}
