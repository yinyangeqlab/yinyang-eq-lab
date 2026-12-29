// Rebuilds the looping share artwork. Requires FFmpeg with libwebp_anim.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rename, rm, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { SHARE_MOTION_FPS, shareAnimationUrl, sharePreviewCards } from "../site/lib/share-pages.mjs";
import sharp from "sharp";
import { openShareScenes } from "./share-scenes/render.mjs";

const publicDir = new URL("../public/", import.meta.url);
const assets = new URL("share/", publicDir);
const scratch = new URL("../artifacts/", import.meta.url);
const slug = process.argv.find(arg => arg.startsWith("--slug="))?.slice(7);
const maxBytes = 5 * 1024 * 1024;

/** The frames of a card, drawn by a few browser pages at the same time and returned in order. */
async function* cardFrames(page, size, count) {
  const scenes = await openShareScenes(size);
  try {
    const cards = await Promise.all(Array.from({ length: 6 }, () => scenes.open(page.slug)));
    for (let start = 0; start < count; start += cards.length) {
      const frames = await Promise.all(cards.slice(0, count - start).map((card, i) => card.draw((start + i) / count)));
      for (const frame of frames) yield await sharp(frame).removeAlpha().raw().toBuffer();
    }
  } finally { await scenes.close(); }
}

async function encodeMotion(name, size, fps, frames) {
  await mkdir(scratch, { recursive: true });
  const temp = await mkdtemp(fileURLToPath(new URL("share-render-", scratch)));
  const output = join(temp, name);
  try {
    // The sound wheel is one large gradient, which lossless files cannot hold within the size limit.
    const ffmpeg = spawn("ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pixel_format", "rgb24",
      "-video_size", `${size.width}x${size.height}`, "-framerate", String(fps), "-i", "pipe:0",
      "-c:v", "libwebp_anim", ...(name.startsWith("preference-tuning") ? ["-lossless", "0", "-quality", "85", "-compression_level", "3"] : ["-lossless", "1", "-compression_level", "2"]), "-loop", "0", output,
    ], { stdio: ["pipe", "ignore", "inherit"] });
    const closed = once(ffmpeg, "close");
    const [written, exited] = await Promise.allSettled([pipeline(Readable.from(frames), ffmpeg.stdin), closed]);
    if (exited.status === "rejected") throw exited.reason;
    if (exited.value[0] !== 0) throw Error(`FFmpeg failed to encode ${name} (${exited.value[0] ?? exited.value[1]}).`);
    if (written.status === "rejected") throw written.reason;
    const { size: bytes } = await stat(output);
    if (bytes >= maxBytes) throw Error(`${name} exceeds the ${maxBytes / 1024 / 1024} MiB preview budget.`);
    await rename(output, new URL(name, assets));
    console.log(`${name} ${Math.round(bytes / 1024)} KiB`);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

await mkdir(assets, { recursive: true });
const pages = sharePreviewCards.filter(page => !slug || page.slug === slug);
if (!pages.length) throw Error("Unknown animated share-card slug.");
for (const page of pages) {
  const { url, width, height, seconds } = shareAnimationUrl(page), size = { width, height };
  await encodeMotion(basename(new URL(url).pathname), size, SHARE_MOTION_FPS, cardFrames(page, size, Math.round(seconds * SHARE_MOTION_FPS)));
}
