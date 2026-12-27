// Songs, waveforms and wallpapers are kept outside Git. Full packaging uses these checks, so a damaged, swapped or
// missing file stops the release instead of reaching a listening test.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";

const HEADER_BYTES = 1024;
const restoreSongs = "Restore the authorized media for a live rebuild; use --public-only solely for a public clone preview.";
const restoreWaveforms = "Run python3 scripts/prepare-waveform-peaks.py before full packaging.";

/** Every song in the package has exactly the bytes in the manifest. Reads each song once. */
export function verifySongs(client, manifest) {
  for (const [id, asset] of Object.entries(manifest)) {
    const song = createHash("sha256");
    for (const part of asset.parts) {
      const file = resolve(client, "." + part.path);
      if (!file.startsWith(client + "/") || !existsSync(file) || statSync(file).size !== part.bytes) throw new Error(`Incomplete protected media package (${id}). ${restoreSongs}`);
      song.update(readFileSync(file));
    }
    if (song.digest("hex") !== asset.sha256) throw new Error(`Changed protected recording (${id}). ${restoreSongs}`);
  }
}

/** Copies the waveform of every song, after checking that it is complete and made from that song. */
export function packageWaveforms(source, client, manifest) {
  const output = join(client, "__waveform-peaks");
  mkdirSync(output, { recursive: true });
  for (const [id, { sha256 }] of Object.entries(manifest)) {
    const file = join(source, sha256 + ".bin");
    if (!existsSync(file)) throw new Error(`Missing detailed waveform (${id}). ${restoreWaveforms}`);
    const bytes = readFileSync(file);
    let header;
    try { header = JSON.parse(bytes.subarray(0, HEADER_BYTES).toString("utf8")); } catch { header = null; }
    const last = header?.levels?.at(-1);
    if (header?.sourceSha256 !== sha256 || !last || last.offset + last.bytes !== bytes.length) throw new Error(`Damaged detailed waveform (${id}). ${restoreWaveforms}`);
    const target = join(output, sha256 + ".bin");
    if (existsSync(target)) unlinkSync(target);
    copyFileSync(file, target);
  }
}

/** The wallpaper page offers what files.json lists, so each of those files has to be there. */
export function verifyWallpapers(client) {
  const folder = join(client, "wallpapers"), list = join(folder, "files.json");
  if (!existsSync(list)) throw new Error("Missing wallpaper downloads. Restore public/wallpapers before full packaging.");
  const files = Object.entries(JSON.parse(readFileSync(list, "utf8")));
  if (!files.length) throw new Error("The wallpaper list is empty.");
  for (const [name, bytes] of files) {
    const file = join(folder, name);
    if (!existsSync(file) || statSync(file).size !== bytes) throw new Error(`Missing or changed wallpaper: ${name}. Restore public/wallpapers before full packaging.`);
  }
  return files.length;
}
