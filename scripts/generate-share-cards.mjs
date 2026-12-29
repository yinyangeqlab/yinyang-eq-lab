// Draws the still link preview cards from the scenes in share-scenes/.
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { SHARE_IMAGE_SIZE, sharePreviewCards, shareStillCards } from "../site/lib/share-pages.mjs";
import { openShareScenes, SCENE_REST } from "./share-scenes/render.mjs";

const out = new URL("../public/share/", import.meta.url);
const only = process.argv.find(arg => arg.startsWith("--slug="))?.slice(7);
const slugs = new Set([...sharePreviewCards, ...shareStillCards].map(page => page.slug));
for (const slug of slugs) if (!(slug in SCENE_REST)) throw new Error("Missing share artwork for " + slug);
if (only && !slugs.has(only)) throw new Error("Unknown generated share-card slug.");

await mkdir(out, { recursive: true });
const scenes = await openShareScenes(SHARE_IMAGE_SIZE), waiting = only ? [only] : [...slugs];
try {
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let slug; slug = waiting.shift();) {
      const card = await scenes.open(slug);
      const jpg = await sharp(await card.draw(SCENE_REST[slug])).removeAlpha().jpeg({ quality: 96, chromaSubsampling: "4:4:4", mozjpeg: true }).toBuffer();
      await card.close();
      // The legacy Discover address shows the Rankings card.
      for (const name of slug === "rankings" ? [slug, "discover"] : [slug]) await writeFile(new URL(`${name}.jpg`, out), jpg);
      console.log(`${slug}.jpg ${Math.round(jpg.length / 1024)} KB`);
    }
  }));
} finally { await scenes.close(); }
