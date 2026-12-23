// The selected cover thumbnails are kept outside Git, so a build without them still succeeds and shows blank
// covers. Full owner packaging uses this check to refuse that build. Public clones skip it.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const restore = "Copy the approved thumbnails to artifacts/recording-thumbnails, then build again before full packaging.";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");

/** Checks that every selected recording has a staged thumbnail, and that the built client contains each image. */
export function verifyRecordingThumbnails(root, client) {
  const selection = JSON.parse(readFileSync(join(root, "scripts/recording-thumbnails.json"), "utf8"));
  const selected = Object.values(selection).flatMap(entry => entry.recordings);
  const folder = join(root, "artifacts/recording-thumbnails");
  const indexFile = join(folder, "index.json");
  if (!existsSync(indexFile)) throw new Error(`Missing music cover thumbnails. ${restore}`);
  const index = JSON.parse(readFileSync(indexFile, "utf8"));
  if (JSON.stringify(Object.keys(index).sort()) !== JSON.stringify([...selected].sort())) {
    throw new Error(`Music cover thumbnails do not match scripts/recording-thumbnails.json. ${restore}`);
  }
  const media = join(client, "_next/static/media");
  const built = new Set(existsSync(media)
    ? readdirSync(media).filter(name => name.endsWith(".webp")).map(name => sha(readFileSync(join(media, name)))) : []);
  const keys = new Set(Object.values(index).map(entry => entry.key));
  for (const key of keys) {
    const file = join(folder, `${key}.webp`);
    const digest = existsSync(file) ? sha(readFileSync(file)) : "";
    if (!digest.startsWith(key)) throw new Error(`Missing or changed music cover thumbnail: ${key}.webp. ${restore}`);
    if (!built.has(digest)) throw new Error(`The application build does not contain music cover thumbnail ${key}.webp. ${restore}`);
  }
  return { images: keys.size, recordings: selected.length };
}
