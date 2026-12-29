// Measure each packaged recording's true peak, octave peaks and loudness spectrum.
// Usage: node scripts/prepare-song-peaks.mjs <folder with the packaged public files> [recordings at once]
// Append --profiles filters.json to emit a separate fixed-EQ peak table on stdout instead.
// The input is a JSON array of ordered PEQ chains. Supply only approved, non-personal filters.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { createReadStream, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
registerHooks({ resolve(specifier, context, next) { return next(/^\.\.?\//.test(specifier) && !/\.[a-z]+$/.test(specifier) ? `${specifier}.ts` : specifier, context); } });
const { packSongPeaks, songPeakMeter } = await import("../site/lib/song-peaks.ts");
const { scanTruePeak } = await import("../site/lib/listen-headroom.ts");

const { listenPeakStream } = await import("../site/lib/listen-headroom-stream.ts");
const { CATALOG_VERSION, listenProfileKey } = await import("../site/lib/listen-headroom-catalog.ts");
const args = process.argv.slice(2), profilesAt = args.indexOf("--profiles");
const profileArgs = profilesAt < 0 ? [] : args.splice(profilesAt, 2);
const profiles = profileArgs.length ? JSON.parse(readFileSync(profileArgs[1], "utf8")) : null;
if (profilesAt >= 0 && (!Array.isArray(profiles) || !profiles.length || !profiles.every(Array.isArray)
  || new Set(profiles.map(listenProfileKey)).size !== profiles.length)) throw Error("Provide separate, unique EQ chains.");
const [folder, atOnce = "10", only] = args, RATE = 48000;
if (!folder) throw Error("Name the folder that holds the packaged public files.");
if (!Number.isInteger(Number(atOnce)) || Number(atOnce) < 1 || Number(atOnce) > 32) throw Error("Use 1 to 32 processes.");
const manifest = JSON.parse(readFileSync(new URL("../site/data/listening-pool-audio-manifest.json", import.meta.url), "utf8"));

/** One recording, decoded and measured as it streams, so a long one needs no more memory than a short one. */
async function measure(recording) {
  const streams = profiles?.map(filters => listenPeakStream(filters, RATE));
  const ffmpeg = spawn("ffmpeg", ["-v", "error", "-threads", "1", "-i", "pipe:0", "-map", "0:a:0", "-ac", "2", "-ar", String(RATE), "-f", "f32le", "pipe:1"], { stdio: ["pipe", "pipe", "inherit"] });
  const done = new Promise((resolve, reject) => { ffmpeg.on("error", reject); ffmpeg.on("close", code => code ? reject(Error(`ffmpeg ${code}`)) : resolve()); });
  const digest = createHash("sha256");
  const input = pipeline((async function* () {
    for (const part of recording.parts ?? [recording]) for await (const chunk of createReadStream(join(folder, part.path))) {
      digest.update(chunk);
      yield chunk;
    }
  })(), ffmpeg.stdin);
  const finished = Promise.all([done, input]);
  finished.catch(() => ffmpeg.kill());
  const meter = streams ? { size: 32768, before: 0, step: 32768 } : songPeakMeter(RATE);
  const left = new Float32Array(meter.size), right = new Float32Array(meter.size);
  let filled = meter.before, rest = Buffer.alloc(0), heard = 0, truePeak48 = 0;
  const flush = () => {
    if (streams) {
      for (const stream of streams) stream.append(left.subarray(0, filled), right.subarray(0, filled));
      filled = 0;
      return;
    }
    left.fill(0, filled); right.fill(0, filled); meter.add(left, right);
    // The meter overlaps blocks. Use that context on both sides of every boundary.
    for (const channel of [left, right]) truePeak48 = scanTruePeak(channel, meter.before, meter.before + meter.step, truePeak48);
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
  await finished;
  if (rest.length || digest.digest("hex") !== recording.sha256) throw Error("The packaged recording does not match its manifest.");
  while (filled > meter.before) flush();
  if (!heard) throw Error("No audio");
  if (streams) return streams.map(stream => Math.ceil(2000 * Math.log10(Math.max(1e-6, stream.finish()))));
  return packSongPeaks({ ...meter.result(), truePeak48, frames48: heard });
}

export async function songPeaks(names, count) {
  const waiting = [...names], out = {};
  await Promise.all(Array.from({ length: count }, async () => {
    for (let name; (name = waiting.shift());) out[name] = await measure(manifest[name]);
  }));
  return out;
}

if (only !== undefined) {
  // One share of the recordings, in a process of its own.
  const names = Object.keys(manifest).sort().filter((_, index) => index % Number(atOnce) === Number(only));
  process.stdout.write(JSON.stringify(await songPeaks(names, 1)));
} else {
  // Limit the lifetime of a decoder group and validate every result before replacing the catalog.
  const partitions = Math.min(32, Object.keys(manifest).length);
  const shares = Array(partitions), waiting = [...shares.keys()];
  async function readShare(share) {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), folder, String(partitions), String(share), ...profileArgs], { stdio: ["ignore", "pipe", "inherit"] });
    let text = "";
    child.stdout.on("data", chunk => { text += chunk; });
    await new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("close", (code, signal) => code === 0 ? resolve() : reject(Error(`Partition ${share} failed (${signal ?? code}).`)));
    });
    return JSON.parse(text);
  }
  await Promise.all(Array.from({ length: Number(atOnce) }, async () => {
    while (waiting.length) {
      const share = waiting.shift();
      shares[share] = await readShare(share);
    }
  }));
  const all = Object.assign({}, ...shares), names = Object.keys(all).sort();
  if (names.length !== Object.keys(manifest).length) throw Error("Incomplete recording set.");
  if (profiles) {
    const rows = Object.fromEntries(names.map(name => [manifest[name].sha256, all[name]]));
    process.stdout.write(JSON.stringify({ version: CATALOG_VERSION, rate: RATE, profiles: profiles.map(listenProfileKey), rows }));
  } else {
    writeFileSync(new URL("../site/data/song-peaks.json", import.meta.url), `{\n${names.map(name => `${JSON.stringify(name)}: ${JSON.stringify(all[name])}`).join(",\n")}\n}\n`);
    console.log(`${names.length} recordings`);
  }
}
