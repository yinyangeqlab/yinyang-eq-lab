// Renders the mountains behind the homepage and the About page (site/lib/night-scene-paint.ts) from the terrain in
// scripts/mountains/terrain.c. Requires gcc with OpenMP. The pictures it writes are in the repository, so a normal build
// doesn't need this. Afterwards, regenerate the still and the link cards (docs/guides/LINK_PREVIEWS.md).
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import sharp from "sharp";

const run = promisify(execFile), path = name => fileURLToPath(new URL(`../${name}`, import.meta.url));
const out = process.argv.find(arg => arg.startsWith("--out="))?.slice(6) ?? path("site/components/mountains");
await mkdir(path("artifacts"), { recursive: true });
const work = await mkdtemp(path("artifacts/mountains-"));

// A plain greyscale picture: "P5", its size and 255 on three lines, then one byte for each pixel.
async function plane(name) {
  const file = await readFile(join(work, `${name}.pgm`));
  const [head, width, height] = /^P5\n(\d+) (\d+)\n255\n/.exec(file.subarray(0, 64).toString("latin1"));
  return { width: Number(width), height: Number(height), data: file.subarray(head.length) };
}

// One picture holds everything the page needs to color it: direct light in red, light from the sky in green, distance in
// blue, and where there is land.
async function pack(name, side, prefix) {
  const planes = await Promise.all(["key", "sky", "depth", "alpha"].map(part => plane(`${side}-${prefix}${part}`)));
  const { width, height } = planes[0], pixels = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) for (let c = 0; c < 4; c++) pixels[i * 4 + c] = planes[c].data[i];
  const file = join(out, `${name}-${side}.avif`);
  await sharp(pixels, { raw: { width, height, channels: 4 } }).avif({ quality: 62, chromaSubsampling: "4:4:4", effort: 5 }).toFile(file);
  console.log(`${name}-${side}.avif ${width} × ${height}, ${Math.round((await stat(file)).size / 1024)} KiB`);
}

// The top of the range in 4000ths of the picture's unit, evened out over its neighbours, for the line and the glow.
async function skyline(side) {
  const heights = JSON.parse(await readFile(join(work, `${side}-ridges.json`), "utf8")), reach = 3;
  const at = i => heights[Math.min(heights.length - 1, Math.max(0, i))], size = reach * 2 + 1;
  const smooth = heights.map((_, i) => Array.from({ length: size }, (_, k) => at(i + k - reach)).reduce((sum, value) => sum + value, 0) / size);
  return Array.from({ length: Math.ceil(smooth.length / 2) }, (_, i) => Math.round(smooth[i * 2] * 4000));
}

try {
  await mkdir(out, { recursive: true });
  await run("gcc", ["-O3", "-march=native", "-ffast-math", "-fopenmp", path("scripts/mountains/terrain.c"), "-lm", "-o", join(work, "terrain")]);
  await Promise.all([["A", "a"], ["B", "b"]].map(([side, prefix]) => run("./terrain", [side, prefix], { cwd: work, env: { ...process.env, OMP_NUM_THREADS: "6" } })));
  await Promise.all(["a", "b"].flatMap(side => [pack("coast", side, ""), pack("mirror", side, "r")]));
  await writeFile(join(out, "ridges.json"), JSON.stringify({ a: await skyline("a"), b: await skyline("b") }) + "\n");
} finally { await rm(work, { recursive: true, force: true }); }
