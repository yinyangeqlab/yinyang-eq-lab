// Exercise the actual route and a private local R2 binding. No cloud account needed.
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const catalog = JSON.parse(readFileSync("site/data/peqdb-studio-catalog.json"));
const key = "studio-v1-" + catalog.graphVersion + ".bin";
// CI has only the public index. Generate a valid fixture for every row there.
// An explicit file path instead checks the exact private release candidate.
function syntheticPack() {
  const buffer = Buffer.alloc(catalog.entries.length * 1568);
  for (const [i, [kind, ...fields]] of catalog.entries.entries()) {
    const row = buffer.subarray(i * 1568, (i + 1) * 1568);
    const keyHash = createHash("sha256").update(JSON.stringify([kind.toUpperCase(), ...fields])).digest();
    for (let j = 0; j < 384; j++) row.writeFloatLE((i % 100) + j / 100, 32 + j * 4);
    createHash("sha256").update(keyHash).update(row.subarray(32)).digest().copy(row);
  }
  return buffer;
}
const bytes = process.argv[2] ? readFileSync(process.argv[2]) : syntheticPack();
assert.equal(bytes.length, catalog.entries.length * 1568);
if (process.argv[2]) assert.equal(createHash("sha256").update(bytes).digest("hex"), "e5def8ea0dcabac62532ae4d3443dcfddece5aa4a6508c49dc351eed5091339c");
const output = await build({
  stdin: { contents: 'import {GET} from "./site/app/api/headphone-catalog/route.ts"; export default {fetch:GET}', resolveDir:process.cwd() },
  tsconfig:"site/tsconfig.json", bundle:true, format:"esm", external:["cloudflare:workers"], write:false,
});
const mf = new Miniflare(convertV4MiniflareOptions({
  modules:true, script:output.outputFiles[0].text, compatibilityDate:"2026-05-15",
  r2Buckets:["STUDIO_GRAPHS"], cf:false,
  ratelimits:{MEDIA_LISTENER_LIMIT:{namespace_id:"80105",simple:{limit:300,period:60}}},
}));
try {
  const bucket = await mf.getR2Bucket("STUDIO_GRAPHS");
  const endpoint = "https://fixture.invalid/api/headphone-catalog?catalog=peqdb-studio";
  const direct = async () => (await (await mf.dispatchFetch(endpoint)).json()).direct;
  const get = row => mf.dispatchFetch(endpoint + "&version=" + catalog.graphVersion + "&row=" + row);
  assert.equal(await direct(), undefined);
  await bucket.put(key, bytes.subarray(0, 1568));
  assert.equal(await direct(), undefined);
  assert.equal((await get(0)).status, 503);
  await bucket.put(key, bytes);
  assert.equal(await direct(), true);
  const rows = new Set([0, catalog.entries.length - 1, catalog.entries.findIndex(row => /[^\x00-\x7f]/.test(row.join("")))]);
  const sources = new Set();
  catalog.entries.forEach(([kind, source], i) => {
    if (!sources.has(kind + source)) rows.add(i);
    sources.add(kind + source);
  });
  for (const row of rows) {
    const response = await get(row);
    assert.equal(response.status, 200);
    const points = (await response.text()).split("\n");
    assert.equal(points.length, 384);
    points.forEach((point, i) => {
      const [hz, db] = point.split(" ").map(Number);
      assert.equal(db, bytes.readFloatLE(row * 1568 + 32 + i * 4));
      assert.ok(Math.abs(hz / (20 * 1000 ** (i / 383)) - 1) < 1e-9, `Point ${i} is at its own frequency, not ${hz} Hz`);
    });
  }
  await bucket.delete(key);
  assert.equal(await direct(), undefined);
  assert.equal((await get(0)).status, 503);
  console.log("PASS Studio local R2, missing and truncated packs, " + rows.size + " full curves and withdrawal.");
} finally {
  await mf.dispose();
}
