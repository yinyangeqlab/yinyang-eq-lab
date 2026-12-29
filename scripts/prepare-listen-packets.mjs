import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { once } from "node:events";
import assert from "node:assert/strict";
import { listenMp3 } from "../site/lib/listening-audio.ts";
import { flacPacketSize } from "../site/lib/listen-headroom-flac.ts";

// Run from the repository root with the folder containing the packaged public files.
// Store packet boundaries and range hashes only. There are no samples or EQs in this table.
const [folder] = process.argv.slice(2);
if (!folder) throw Error("Supply the packaged public folder.");
const read = name => JSON.parse(readFileSync("site/data/" + name + ".json", "utf8"));
const manifest = read("listening-pool-audio-manifest"), peaks = read("song-peaks");
const block = 4 * 1024 * 1024;
const hash = bytes => createHash("sha256").update(bytes).digest("hex");

// Align checks to local observer messages, never to extra network reads.
// Keep the old bridging points for slower links that need more runway.
function openingCuts(bytes, positions, lossless) {
  const cuts = positions.map(end => {
    const slice = end <= 1024 * 1024 ? 65536 : end <= block ? 131072 : 524288;
    return Math.ceil(end / slice) * slice;
  });
  if (lossless && bytes > 6 * block) cuts.push(...[5, 6, 7, 10].map(n => n * 1024 * 1024));
  const limit = bytes > 6 * block ? 3 * block : block;
  return [...new Set(cuts.filter(n => n < Math.min(limit, bytes) && n % block))].sort((a, b) => a - b);
}

async function index(id) {
  const item = manifest[id], source = Buffer.concat(item.parts.map(part => readFileSync(join(folder, part.path))));
  assert.equal(source.length, item.bytes);
  assert.equal(hash(source), item.sha256);
  const payload = listenMp3(item.sha256);
  const bytes = source.subarray(payload?.offset ?? 0);
  if (payload) {
    assert.equal(item.mime, "audio/mpeg");
    assert.equal(source.toString("ascii", 0, 3), "ID3");
    assert.ok([3, 4].includes(source[3]) && !(source[5] & 0x10));
    const size = source.subarray(6, 10);
    assert.ok(size.every(n => n < 128));
    assert.equal(10 + size.reduce((n, b) => 128 * n + b, 0), payload.offset);
    assert.equal(hash(bytes), payload.sha256);
  }
  const probe = spawn("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_packets",
    "-show_entries", "packet=size,pos,duration:stream=sample_rate,channels,codec_name", "-of", "compact=p=0", "pipe:0"],
    { stdio: ["pipe", "pipe", "inherit"] });
  const done = once(probe, "close");
  probe.stdin.end(bytes);
  let text = "";
  probe.stdout.setEncoding("utf8");
  for await (const s of probe.stdout) text += s;
  assert.equal((await done)[0], 0);
  const packets = text.trim().split("\n").filter(Boolean);
  const meta = packets.pop(), rate = Number(meta.match(/sample_rate=(\d+)/)[1]), codec = meta.match(/codec_name=(\w+)/)[1];
  assert.match(meta, /channels=2/);
  const start = Number(packets[0].match(/pos=(\d+)/)[1]);
  const skip = Number(packets[0].match(/:skip_samples=(\d+)/)?.[1] ?? 0);
  const sizes = [], positions = [];
  const lossless = codec === "flac" || codec === "pcm_s24le";
  // Allow for decoder delay, a resampler block and a complete true-peak
  // window. The player independently checks actual lead against both clocks.
  const checkpoints = lossless ? [9.9, 11.8, 13.6, 16, 18, 20.25, 22, 24, 27, 31] : [9.9, 12.75, 17, 26, 39];
  let end = start, samples = -skip, discard = 0;
  for (const line of packets) {
    const [, duration, size, pos] = line.match(/duration=(\d+)\|size=(\d+)\|pos=(\d+)/);
    if (+pos !== end) throw Error("offset " + pos + " vs " + end);
    samples += codec === "mp3" ? 1152 : codec === "aac" ? 1024 : +duration;
    discard += Number(line.match(/:discard_padding=(\d+)/)?.[1] ?? 0);
    sizes.push(+size);
    end += +size;
    if (positions.length < checkpoints.length && samples >= checkpoints[positions.length] * rate) positions.push(end);
  }
  samples -= discard;
  const delta = samples * 48000 / rate - peaks[id].at(-1);
  assert.ok([44100, 48000].includes(rate) && Math.abs(delta) <= 1 && end <= bytes.length, id);
  const cuts = openingCuts(bytes.length, positions, lossless);
  if (payload) {
    assert.equal(codec, "mp3");
    assert.ok(cuts.length && ["Xing", "Info"].some(tag => bytes.subarray(0, start).includes(tag)), id);
  }
  const boundaries = [...cuts];
  for (let at = block; at < bytes.length; at += block) boundaries.push(at);
  boundaries.sort((a, b) => a - b);
  // One-block files already have their complete SHA-256 as the table key.
  const hashes = boundaries.length ? Buffer.from([...boundaries, bytes.length].map((to, i) =>
    hash(bytes.subarray(boundaries[i - 1] ?? 0, to))).join(""), "hex").toString("base64") : "";
  // Store the usually empty trailer instead of repeating the length, and
  // encode the aligned checkpoints in KiB. Keep every digest at full size.
  const entry = { codec, rate, bytes: bytes.length, start, tail: bytes.length - end || undefined,
    skip, samples, discard: discard || undefined, cutsKiB: cuts.map(n => n / 1024), hashes };
  if (codec === "mp3") {
    let p = start;
    for (const size of sizes) {
      const br = [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320][bytes[p + 2] >> 4];
      const length = Math.floor(144000 * br / rate) + ((bytes[p + 2] >> 1) & 1);
      assert.ok(bytes[p] === 255 && (bytes[p + 1] & 254) === 250 && length === size, id);
      p += length;
    }
  } else if (codec === "aac") {
    const p = bytes.indexOf("stsz") + 16;
    assert.ok(sizes.every((size, i) => bytes.readUInt32BE(p + i * 4) === size));
    entry.table = p;
    assert.equal(bytes.readUInt16BE(bytes.indexOf("esds") + 39), 0x1210);
    assert.equal(rate, 44100);
    assert.ok(p >= 16 && p + sizes.length * 4 <= start);
  } else if (codec === "flac") {
    assert.equal(bytes.toString("ascii", 0, 4), "fLaC");
    assert.equal(bytes.readUInt32BE(4) & 0x7fffffff, 34);
    // The earlier index shipped two bytes per FLAC frame to every phone.
    // Accept only recordings whose exact boundaries can be read locally.
    let p = start;
    sizes.forEach((n, i) => {
      assert.ok(n > 0 && n <= 65535);
      assert.equal(bytes.readUInt16BE(p), 0xfff8);
      assert.equal(flacPacketSize(bytes, p, i, end - p), n, id + " frame " + i);
      p += n;
    });
    assert.equal(p, end);
  } else {
    assert.equal(codec, "pcm_s24le");
    assert.equal(end - start, samples * 6);
  }
  return entry;
}
const entries = {}, names = Object.keys(manifest).sort(), jobs = [...names];
await Promise.all(Array.from({ length: 4 }, async () => {
  while (jobs.length) {
    const id = jobs.shift();
    entries[id] = await index(id);
  }
}));
// Group similar rows to reduce the compressed size of the mobile worker.
names.sort((a, b) => {
  const x = entries[a], y = entries[b];
  return x.codec < y.codec ? -1 : x.codec > y.codec ? 1 : x.rate - y.rate || x.bytes - y.bytes;
});
const rows = names.map(id => JSON.stringify(Buffer.from(manifest[id].sha256, "hex").toString("base64")) + ": " + JSON.stringify(entries[id]));
writeFileSync("site/data/listen-packets.json", "{\n" + rows.join(",\n") + "\n}\n");
console.log("Verified packet boundaries and decoded frame counts for", names.length, "recordings.");
