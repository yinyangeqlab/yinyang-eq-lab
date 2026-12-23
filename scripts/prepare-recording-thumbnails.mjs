// Use only individually selected images from an offline preview. The source
// pack can contain withdrawn recordings and must never be bundled directly.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const selection = JSON.parse(readFileSync("scripts/recording-thumbnails.json"));
const dir = "artifacts/recording-thumbnails";
const source = process.argv[2];
if (!source) throw new Error("Supply a local recording-covers input directory.");
const catalog = new Set(["music-candidates", "listening-pool-local"].flatMap(name =>
  JSON.parse(readFileSync("site/data/" + name + ".json")).map(row => row.url)));
// Recordings used by permission need an entry that names the artist who allowed the cover.
const byPermission = new Map(JSON.parse(readFileSync("site/data/permission-music.json")).map(row => [row.url, row.artist]));
for (const art of Object.values(JSON.parse(readFileSync("site/data/music-artwork.json")))) {
  for (const url of art.recordingUrls) catalog.delete(url);
}
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const thumbnails = new Map(), index = {};
for (const [digest, { recordings, source: release, credit, permission }] of Object.entries(selection)) {
  if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error("Invalid image digest");
  const bytes = readFileSync(join(source, digest.slice(0, 24) + ".webp"));
  if (sha(bytes) !== digest) throw new Error("Changed cover " + digest);
  const image = await sharp(bytes, { limitInputPixels: 256 * 256 })
    .resize(96, 96, { fit: "inside", withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
  const key = sha(image).slice(0, 24);
  thumbnails.set(key + ".webp", image);
  for (const url of recordings) {
    if (!(permission ? byPermission.get(url) === permission && byPermission.delete(url) : catalog.delete(url)) || new URL(release ?? url).protocol !== "https:") throw new Error("Invalid recording " + url);
    index[url] = { key, source: release, credit };
  }
}
if (existsSync(dir) && readdirSync(dir).some(name => name !== "index.json" && !thumbnails.has(name))) {
  throw new Error("Unexpected old thumbnails. Stage in a fresh build directory.");
}
mkdirSync(dir, { recursive: true });
for (const [name, image] of thumbnails) writeFileSync(join(dir, name), image);
writeFileSync(join(dir, "index.json"), JSON.stringify(index));
console.log(thumbnails.size, "thumbnails for", Object.keys(index).length, "recordings");
