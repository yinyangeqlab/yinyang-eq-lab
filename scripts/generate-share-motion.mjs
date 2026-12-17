// Rebuilds the looping share artwork. Requires FFmpeg with libwebp_anim.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { SHARE_IMAGE_SIZE, SHARE_MOTION_FPS, SHARE_MOTION_SECONDS, shareAnimationUrl, sharePreviewCards } from "../site/lib/share-pages.mjs";
import { encodeShareStill, prepareShareCard } from "./generate-share-cards.mjs";

const publicDir = new URL("../public/", import.meta.url);
const assets = new URL("share/", publicDir);
const scratch = new URL("../artifacts/", import.meta.url);
const slug = process.argv.find(arg => arg.startsWith("--slug="))?.slice(7);
const stillOnly = process.argv.includes("--still-only");
const maxBytes = 5 * 1024 * 1024;

async function* cardFrames(page, size) {
  const render = await prepareShareCard(page, size);
  const count = Math.round(SHARE_MOTION_SECONDS * SHARE_MOTION_FPS);
  for (let index = 0; index < count; index++) {
    yield await render(.16 + index / count).removeAlpha().raw().toBuffer();
  }
}

async function encodeMotion(name, size, frames) {
  await mkdir(scratch, { recursive: true });
  const temp = await mkdtemp(fileURLToPath(new URL("share-render-", scratch)));
  const output = join(temp, name);
  try {
    const ffmpeg = spawn("ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pixel_format", "rgb24",
      "-video_size", `${size.width}x${size.height}`, "-framerate", String(SHARE_MOTION_FPS), "-i", "pipe:0",
      "-c:v", "libwebp_anim", "-lossless", "1", "-compression_level", "2", "-loop", "0", output,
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
  if (stillOnly) {
    const render = await prepareShareCard(page, SHARE_IMAGE_SIZE);
    await writeFile(new URL(`${page.slug}.jpg`, assets), await encodeShareStill(render()));
  } else {
    const { url, width, height } = shareAnimationUrl(page);
    const size = { width, height };
    await encodeMotion(basename(new URL(url).pathname), size, cardFrames(page, size));
  }
}
