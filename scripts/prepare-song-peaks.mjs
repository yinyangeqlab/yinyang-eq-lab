// Measures how high each packaged recording peaks, as a whole and in ranges one octave wide, and how strongly the ear hears
// each sixth of an octave. The players use these numbers to play a song as loud as it can go through any EQ without
// clipping, and to make two EQs equally loud (site/lib/song-peaks.ts).
// Usage: node scripts/prepare-song-peaks.mjs <folder with the packaged public files> [recordings at once]
import { spawn } from "node:child_process";
import { createReadStream, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
registerHooks({ resolve(specifier, context, next) { return next(/^\.\.?\//.test(specifier) && !/\.[a-z]+$/.test(specifier) ? `${specifier}.ts` : specifier, context); } });
const { packSongPeaks, songPeakMeter } = await import("../site/lib/song-peaks.ts");

const [folder, atOnce = "10", only] = process.argv.slice(2), RATE = 48000;
if (!folder) throw Error("Name the folder that holds the packaged public files.");
const manifest = JSON.parse(readFileSync(new URL("../site/data/listening-pool-audio-manifest.json", import.meta.url), "utf8"));

/** One recording, decoded and measured as it streams, so a long one needs no more memory than a short one. */
async function measure(parts) {
  const ffmpeg = spawn("ffmpeg", ["-v", "error", "-i", "pipe:0", "-map", "0:a:0", "-ac", "2", "-ar", String(RATE), "-f", "f32le", "pipe:1"], { stdio: ["pipe", "pipe", "inherit"] });
  const done = new Promise((resolve, reject) => { ffmpeg.on("error", reject); ffmpeg.on("close", code => code ? reject(Error(`ffmpeg ${code}`)) : resolve()); });
  ffmpeg.stdin.on("error", () => {});
  void (async () => {
    for (const part of parts) for await (const chunk of createReadStream(join(folder, part))) if (!ffmpeg.stdin.write(chunk)) await new Promise(resolve => ffmpeg.stdin.once("drain", resolve));
    ffmpeg.stdin.end();
  })();
  const meter = songPeakMeter(RATE), left = new Float32Array(meter.size), right = new Float32Array(meter.size);
  let filled = meter.before, rest = Buffer.alloc(0), heard = 0;
  const flush = () => {
    left.fill(0, filled); right.fill(0, filled); meter.add(left, right);
    left.copyWithin(0, meter.step); right.copyWithin(0, meter.step); filled = Math.max(0, filled - meter.step);
  };
  for await (const chunk of ffmpeg.stdout) {
    const bytes = rest.length ? Buffer.concat([rest, chunk]) : chunk, frames = Math.floor(bytes.length / 8);
    for (let i = 0; i < frames; i++) {
      left[filled] = bytes.readFloatLE(i * 8); right[filled] = bytes.readFloatLE(i * 8 + 4);
      if (++filled === meter.size) flush();
    }
    heard += frames; rest = Buffer.from(bytes.subarray(frames * 8));
  }
  await done;
  while (filled > meter.before) flush();
  if (!heard) throw Error("No audio");
  return packSongPeaks(meter.result());
}

export async function songPeaks(names, count) {
  const waiting = [...names], out = {};
  await Promise.all(Array.from({ length: count }, async () => {
    for (let name; (name = waiting.shift());) out[name] = await measure((manifest[name].parts ?? [manifest[name]]).map(part => part.path));
  }));
  return out;
}

if (only !== undefined) {
  // One share of the recordings, in a process of its own.
  const names = Object.keys(manifest).sort().filter((_, index) => index % Number(atOnce) === Number(only));
  process.stdout.write(JSON.stringify(await songPeaks(names, 1)));
} else {
  const shares = await Promise.all(Array.from({ length: Number(atOnce) }, (_, share) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), folder, atOnce, String(share)], { stdio: ["ignore", "pipe", "inherit"] });
    let text = ""; child.stdout.on("data", chunk => { text += chunk; }); child.on("close", code => code ? reject(Error(`share ${share} failed`)) : resolve(JSON.parse(text)));
  })));
  const all = Object.assign({}, ...shares), names = Object.keys(all).sort();
  writeFileSync(new URL("../site/data/song-peaks.json", import.meta.url), `{\n${names.map(name => `${JSON.stringify(name)}: ${JSON.stringify(all[name])}`).join(",\n")}\n}\n`);
  console.log(`${names.length} recordings`);
}
