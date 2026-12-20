// Optional local build input. Use tag art first, then individually matched release images for each
// recording. No network, original images or audio copies in the source tree.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, openAsBlob, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";
import { build } from "esbuild";

const compiled = await build({
  stdin: { contents: 'export {readAudioFileTags} from "./site/lib/audio-file-tags";export {listeningPool} from "./site/lib/music-catalog"', resolveDir: process.cwd() },
  tsconfig: "site/tsconfig.json", define: { "process.env.NODE_ENV": '"production"' }, bundle: true, write: false, format: "esm",
});
const { readAudioFileTags, listeningPool } = await import("data:text/javascript;base64," + Buffer.from(compiled.outputFiles[0].contents).toString("base64"));
const read = file => JSON.parse(readFileSync("site/data/" + file, "utf8"));
const approved = new Set(Object.values(read("music-artwork.json")).flatMap(entry => entry.recordingUrls));
const media = read("listening-pool-audio-manifest.json");
const root = resolve("dist/client"), dest = resolve("artifacts/recording-covers");
const index = {}, seen = new Set();
mkdirSync(dest, {recursive: true});
let bytes = 0;
const sources = resolve("artifacts/recording-art-sources");
const releases = new Map();
if (existsSync(resolve(sources, "manifest.json"))) {
  for (const entry of JSON.parse(readFileSync(resolve(sources, "manifest.json"), "utf8"))) {
    if (!/^[a-f0-9]{64}$/.test(entry.sha256) || new URL(entry.source).protocol !== "https:") throw Error("Invalid release source");
    for (const url of entry.urls) {
      if (releases.has(url) || !listeningPool.some(track => track.url === url)) throw Error("Unknown or duplicate recording " + url);
      releases.set(url, entry);
    }
  }
}
for (const track of listeningPool) {
  if (approved.has(track.url)) continue;
  const id = track.fileUrl.split("/").pop();
  const entry = media[id];
  const parts = await Promise.all(entry.parts.map(async part => {
    const path = resolve(root, "." + part.path);
    if (!path.startsWith(root + "/music/")) throw Error("Invalid recording path");
    const file = await openAsBlob(path);
    if (file.size !== part.bytes) throw Error("Wrong recording part size");
    return file;
  }));
  const audio = new Blob(parts);
  const { art } = await readAudioFileTags(audio);
  const release = art ? undefined : releases.get(track.url);
  if (!art && !release) continue;
  const digest = createHash("sha256");
  for await (const chunk of audio.stream()) digest.update(chunk);
  if (digest.digest("hex") !== entry.sha256) throw Error("Mismatched recording " + id);
  const image = art ? await art.arrayBuffer() : readFileSync(resolve(sources, release.sha256));
  if (release && createHash("sha256").update(image).digest("hex") !== release.sha256) throw Error("Wrong release art " + id);
  const thumbnail = await sharp(image, {limitInputPixels: 40000000}).rotate()
    .resize(256, 256, {fit:"inside", withoutEnlargement:true}).webp({quality:80}).toBuffer();
  const key = createHash("sha256").update(thumbnail).digest("hex").slice(0,24);
  if (!seen.has(key)) {
    writeFileSync(resolve(dest, key + ".webp"), thumbnail);
    bytes += thumbnail.length;
    seen.add(key);
  }
  index[track.url] = {key, source: release?.source};
}
writeFileSync(resolve(dest, "index.json"), JSON.stringify(index));
console.log("Local recording art", Object.keys(index).length, "recordings,", seen.size, "unique covers,", bytes, "bytes");
