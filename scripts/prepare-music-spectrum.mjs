// Writes the average spectrum of the site's own music, used to estimate how much louder or quieter an EQ makes music.
// Every recording counts the same, whatever its level or length. Only the average over all of them is kept.
// Usage: node scripts/prepare-music-spectrum.mjs <folder with the packaged public files> [recordings at once]
import { spawn } from "node:child_process";
import { createReadStream, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
registerHooks({ resolve(specifier, context, next) { return next(/^\.\.?\//.test(specifier) && !/\.[a-z]+$/.test(specifier) ? `${specifier}.ts` : specifier, context); } });
const { passageEnergy } = await import("../site/lib/passage-loudness.ts");

const [folder, atOnce = "12"] = process.argv.slice(2), RATE = 48000;
if (!folder) throw Error("Name the folder that holds the packaged public files.");
const manifest = JSON.parse(readFileSync(new URL("../site/data/listening-pool-audio-manifest.json", import.meta.url), "utf8"));

async function decode(parts) {
  const ffmpeg = spawn("ffmpeg", ["-v", "error", "-i", "pipe:0", "-map", "0:a:0", "-ac", "2", "-ar", String(RATE), "-f", "f32le", "pipe:1"], { stdio: ["pipe", "pipe", "inherit"] });
  const chunks = [], done = new Promise((resolve, reject) => { ffmpeg.on("error", reject); ffmpeg.on("close", code => code ? reject(Error(`ffmpeg ${code}`)) : resolve()); });
  ffmpeg.stdout.on("data", chunk => chunks.push(chunk)); ffmpeg.stdin.on("error", () => {});
  for (const part of parts) for await (const chunk of createReadStream(join(folder, part))) if (!ffmpeg.stdin.write(chunk)) await new Promise(resolve => ffmpeg.stdin.once("drain", resolve));
  ffmpeg.stdin.end(); await done;
  const bytes = Uint8Array.from(Buffer.concat(chunks)), frames = Math.floor(bytes.length / 8), samples = new Float32Array(bytes.buffer, 0, frames * 2);
  const channels = [new Float32Array(frames), new Float32Array(frames)];
  for (let i = 0; i < frames; i++) { channels[0][i] = samples[i * 2]; channels[1][i] = samples[i * 2 + 1]; }
  return { sampleRate: RATE, length: frames, numberOfChannels: 2, getChannelData: channel => channels[channel] };
}

const names = Object.keys(manifest).sort(), each = {};
await Promise.all(Array.from({ length: Number(atOnce) }, async () => {
  for (let name; (name = names.shift());) {
    const asset = manifest[name], audio = await decode((asset.parts ?? [asset]).map(part => part.path));
    const energy = passageEnergy(audio, { start: 0, end: audio.length / RATE }), total = energy.reduce((sum, [, power]) => sum + power, 0);
    if (total > 0) each[name] = energy.map(([hz, power]) => [hz, power / total]);
  }
}));
const songs = Object.values(each), sums = new Map();
for (const song of songs) for (const [hz, share] of song) {
  const key = Math.round(12 * Math.log2(hz)), row = sums.get(key) ?? { share: 0, moment: 0 };
  row.share += share; row.moment += share * hz; sums.set(key, row);
}
const bands = [...sums].sort(([a], [b]) => a - b).map(([, { share, moment }]) => [Number((moment / share).toFixed(1)), Number((share / songs.length).toPrecision(4))]);
writeFileSync(new URL("../site/lib/music-spectrum.ts", import.meta.url), `/** Made by scripts/prepare-music-spectrum.mjs. Do not edit by hand. */
import type { PassageEnergy } from "./passage-loudness";

/** The average spectrum of this many recordings on the site, each brought to the same loudness first. */
export const MUSIC_RECORDINGS = ${songs.length};
/** Each band's share of the loudness, as the ear counts it (ITU-R BS.1770). */
export const MUSIC_SPECTRUM: PassageEnergy = [
${Array.from({ length: Math.ceil(bands.length / 6) }, (_, row) => "  " + bands.slice(row * 6, row * 6 + 6).map(band => `[${band.join(", ")}]`).join(", ") + ",").join("\n")}
];
`);
if (process.env.EACH) writeFileSync(process.env.EACH, JSON.stringify(each));
console.log(`${songs.length} recordings, ${bands.length} bands`);
