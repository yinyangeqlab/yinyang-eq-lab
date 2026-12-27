import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "esbuild";

// Exercise the actual API and import/search logic without real network requests,
// production accounts, or participant data.
const compiled = await build({
  stdin: {
    contents: `
      export { GET } from "./site/app/api/headphone-catalog/route.ts";
      export * from "./site/lib/public-measurements.ts";
      export { prepareSearchGroups, mergeSearchGroups, prepareSearchRows, searchRows } from "./site/lib/search.ts";
      export { env } from "cloudflare:workers";
    `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
  tsconfig: "site/tsconfig.json",
  plugins: [{
    name: "synthetic-maintenance",
    setup(plugin) {
      plugin.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: "env", namespace: "fixture" }));
      plugin.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: "export const env = {};" }));
    },
  }],
});
const lib = await import("data:text/javascript;base64," + Buffer.from(compiled.outputFiles[0].text).toString("base64"));
const { GET, env, catalogSearchFields, catalogSourceLabel, CATALOG_MEASUREMENT_NOTICE, prepareSearchRows, searchRows, importCatalogEntry } = lib;
const catalogs = [
  ["AutoEq", JSON.parse(readFileSync("site/data/autoeq-catalog.json", "utf8"))],
  ["Jay's Audio", JSON.parse(readFileSync("site/data/jaysaudio-catalog.json", "utf8"))],
];
const request = (query = "") => new Request(`https://fixture.invalid/api/headphone-catalog${query}`);
const studioRequest = request("?catalog=peqdb-studio");
const response = await GET(request());
assert.equal(response.status, 200);
assert.equal(response.headers.get("Cache-Control"), "public, max-age=3600");
const { entries } = await response.json();
const expected = catalogs.flatMap(([catalogProvider, catalog]) => catalog.entries.map(entry => ({ ...entry, catalogProvider })));
assert.deepEqual(entries, expected, "Every existing catalog row and original measurement source is unchanged");
for (const [provider, catalog] of catalogs) {
  assert.equal(entries.filter(entry => entry.catalogProvider === provider).length, catalog.entries.length);
}
env.MAINTENANCE_MODE = "true";
assert.equal((await GET(request())).status, 503);
assert.equal((await GET(studioRequest)).status, 503);
delete env.MAINTENANCE_MODE;

const studioResponse = await GET(studioRequest);
assert.equal(studioResponse.status, 200);
assert.match(studioResponse.headers.get("Cache-Control"), /no-cache/);
const studio = await studioResponse.json();
assert.deepEqual(Object.keys(studio), ["graphVersion", "entries", "jaysSourceFiles"]);
assert.equal(studio.graphVersion, "3145035286");
assert.equal(studio.entries.length, 13994);
assert.equal(studio.entries.filter(row => row[0] === "ie").length, 10395);
assert.equal(studio.entries.filter(row => row[0] === "oe").length, 3599);
assert.equal(studio.entries.filter(row => row[3] === "").length, 1464);
assert.ok(studio.entries.every(row => row.length === 4 && row.every(value => typeof value === "string")));
assert.equal(new Set(studio.entries.map(row => JSON.stringify(row))).size, studio.entries.length);
assert.deepEqual(studio.entries[0], ["ie", "PEQdB", "AKG EO-IG955", "(Spinfit W1 - v2)"]);
assert.ok(studio.entries.some(([type, source, model]) => studio.entries.some(([otherType, otherSource, otherModel]) =>
  type === otherType && model === otherModel && source !== otherSource)), "Keep same model from different contributors");
const referenceFields = ([type, source, model, variant]) =>
  [model, source, variant, type === "ie" ? "In-ear" : "Over-ear", "peqdb"];
const primary = lib.prepareSearchGroups(entries, catalogSearchFields);
const secondary = lib.prepareSearchGroups(studio.entries, referenceFields);
for (const query of ["", "HD 600", "Moondrop"]) {
  const a = primary(query, () => true), b = secondary(query, () => true);
  const combined = lib.mergeSearchGroups(a, b);
  assert.equal(combined.length, a.flat().length + b.flat().length);
  assert.deepEqual(combined.filter(Array.isArray), b.flat());
  assert.deepEqual(combined.filter(row => !Array.isArray(row)), a.flat());
  if (query === "Moondrop") {
    for (const hit of combined.slice(0, 30)) assert.match(Array.isArray(hit) ? hit[2] : hit.name, /moondrop/i);
  }
  assert.ok(combined.slice(0, 6).some(Array.isArray));
  assert.ok(combined.slice(0, 6).some(row => !Array.isArray(row)));
}
assert.deepEqual(lib.mergeSearchGroups([[], ["partial"]], [["exact"], ["other"]]), ["exact", "partial", "other"]);
assert.deepEqual(lib.mergeSearchGroups([["offline"]], []), ["offline"]);
const searchReferences = prepareSearchRows(studio.entries, referenceFields);
for (const query of ["peqdb", "AKG EO-IG955", "Jay’s Audio 64 Audio U4S foam", "LCD-MX4", "no-matching-model-8d1ac"]) {
  const expected = searchRows(studio.entries, query, referenceFields);
  assert.deepEqual(searchReferences(query, () => true), expected);
  assert.deepEqual(searchReferences(query, row => row[0] === "oe"), expected.filter(row => row[0] === "oe"));
}
const { graphVersion, revision, entries: sourceFiles } = studio.jaysSourceFiles;
assert.equal(graphVersion, studio.graphVersion);
assert.match(revision, /^[0-9a-f]{40}$/);
assert.equal(sourceFiles.length, 312);
const studioRows = new Set(studio.entries.map(row => JSON.stringify(row)));
const pairs = new Map(catalogs[1][1].entries.map(row => [row.path, row]));
assert.equal(new Set(sourceFiles.map(([model, variant]) => JSON.stringify([model, variant]))).size, sourceFiles.length);
for (const [model, variant, stem] of sourceFiles) {
  assert.ok(variant && studioRows.has(JSON.stringify(["ie", "Jay's Audio", model, variant])));
  assert.ok(stem && !/[/\\]/.test(stem));
  const pair = pairs.get(`data/audio_db/${stem} L.txt`);
  assert.ok(pair && pair.leftPath === pair.path && pair.rightPath === `data/audio_db/${stem} R.txt`);
  assert.equal(pair.repository, "JaysAudio/JaysAudio.github.io");
  assert.equal(pair.type, "ie");
  assert.equal(pair.source, "Jay's Audio");
}
assert.ok(sourceFiles.some(([model, variant]) => model === "64 AUDIO U4S" && variant === "m12 (Foam)"));
assert.ok(!sourceFiles.some(([model]) => model === "7HZ SALNOTES ZERO:2"));

const synthetic = { name: "Synthetic headphone", type: "oe", path: "synthetic.csv", sha: "fixture", source: "Example reviewer", catalogProvider: "Example index", rig: "Example rig" };
assert.equal(catalogSourceLabel(synthetic), "Example reviewer (via Example index)");
assert.equal(catalogSourceLabel({ ...synthetic, catalogProvider: synthetic.source }), synthetic.source);
assert.equal(catalogSourceLabel({ ...synthetic, catalogProvider: undefined }), synthetic.source);
for (const query of ["Synthetic headphone", "Example reviewer", "Example index", "Example rig", "Synthetic reviewer"]) {
  assert.equal(searchRows([synthetic], query, catalogSearchFields)[0], synthetic);
}
assert.deepEqual(searchRows([synthetic], "not present", catalogSearchFields), []);
assert.match(CATALOG_MEASUREMENT_NOTICE, /Credit.*measurement sources/);
assert.match(CATALOG_MEASUREMENT_NOTICE, /may be inaccurate/);

// A range must match the requested row, including Unicode and variant.
const index = studio.entries.findIndex(row => /[^\x00-\x7f]/.test(row.join("")));
assert.ok(index >= 0);
const [kind, reviewer, model, variant] = studio.entries[index];
const sha = data => createHash("sha256").update(data).digest();
const identity = sha(JSON.stringify([kind.toUpperCase(), reviewer, model, variant]));
const data = Buffer.alloc(384 * 4);
for (let i = 0; i < 384; i++) data.writeFloatLE(Math.sin(i / 50), i * 4);
const payload = Buffer.concat([sha(Buffer.concat([identity, data])), data]);
const size = studio.entries.length * payload.length;
const query = (row, version = graphVersion) => request(`?catalog=peqdb-studio&version=${version}&row=${row}`);
assert.equal((await GET(query(index))).status, 503);
let read;
let storageAttempts = 0;
env.STUDIO_GRAPHS = { head:async()=>{storageAttempts++;}, get:async()=>{storageAttempts++;} };
for (const limiter of [undefined, {limit:async()=>({success:false})}, {limit:async()=>{throw Error("offline");}}]) {
  env.MEDIA_LISTENER_LIMIT = limiter;
  assert.equal((await (await GET(studioRequest)).json()).direct, undefined);
  const response = await GET(query(index));
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "60");
}
assert.equal(storageAttempts, 0);
env.MEDIA_LISTENER_LIMIT = {limit:async()=>({success:true})};
for (const head of [async () => null, async () => ({ size: size - 1 }), async () => { throw Error("offline"); }]) {
  env.STUDIO_GRAPHS = { head };
  assert.equal((await (await GET(studioRequest)).json()).direct, undefined);
}
env.STUDIO_GRAPHS = {
  head: async () => ({ size }),
  get: async (key, options) => {
    read = [key, options.range];
    return { size, arrayBuffer: async () => Uint8Array.from(payload).buffer };
  },
};
assert.equal((await (await GET(studioRequest)).json()).direct, true);
for (const invalid of ["", "-1", "1.5", studio.entries.length]) assert.equal((await GET(query(invalid))).status, 404);
assert.equal((await GET(query(index, "old"))).status, 409);
env.MAINTENANCE_MODE = "true";
assert.equal((await GET(query(index))).status, 503);
delete env.MAINTENANCE_MODE;
assert.equal(read, undefined);
const selected = await GET(query(index));
assert.equal(selected.status, 200);
assert.deepEqual(read, [`studio-v1-${graphVersion}.bin`, { offset: index * 1568, length: 1568 }]);
assert.match(selected.headers.get("Cache-Control"), /private, no-store/);
assert.equal((await selected.text()).split("\n").length, 384);
assert.equal((await GET(query(index - 1))).status, 503);
const curve = Array.from({ length: 12 }, (_, i) => `${100 * (i + 1)},${i}`).join("\n");
const originalFetch = globalThis.fetch;
try {
  const entry = { ...synthetic, name: model, type: kind, source: reviewer, catalogProvider: "PEQdB Studio",
    studio: { row: index, version: graphVersion, link: "https://peqdb.com/studio/" } };
  globalThis.fetch = async url => GET(new Request(new URL(url, "https://fixture.invalid")));
  const imported = await importCatalogEntry(entry);
  assert.equal(imported.points.length, 384);
  assert.deepEqual([imported.points[0][0], Math.round(imported.points.at(-1)[0])], [20, 20000], "An imported curve runs from 20 Hz to 20 kHz");
  assert.equal(imported.notes, `Imported from ${reviewer} (via PEQdB Studio).`);
  assert.ok(!imported.leftPoints && !imported.rightPoints);
  payload[77] ^= 1;
  assert.equal((await GET(query(index))).status, 503);
  delete env.STUDIO_GRAPHS;
  globalThis.fetch = async () => new Response(curve);
  await assert.rejects(importCatalogEntry(entry), /incomplete/);
  for (const [status, message] of [[503, /isn’t available right now/], [429, /in a minute/], [500, /try again/i]]) {
    globalThis.fetch = async () => new Response(null, { status });
    await assert.rejects(importCatalogEntry(entry), message);
  }
  globalThis.fetch = async () => new Response(curve);
  for (const row of [synthetic, { ...synthetic, leftPath: "synthetic.csv", rightPath: "synthetic-right.csv" }]) {
    const measurement = await importCatalogEntry(row);
    assert.equal(measurement.name, "Synthetic headphone · Example reviewer");
    assert.equal(measurement.notes, "Imported from Example reviewer (via Example index).");
    assert.ok(measurement.points.length >= 10);
    if (row.rightPath) assert.ok(measurement.leftPoints && measurement.rightPoints);
  }
} finally { globalThis.fetch = originalFetch; }

for (const path of ["site/components/headphone-picker.tsx", "site/app/eq-compare/picker.tsx"]) {
  const source = readFileSync(path, "utf8");
  assert.match(source, /prepareSearchGroups\([^;]*catalogSearchFields\)/);
  assert.match(source, /<PeqdbStudioSearch groups=\{groups\}/);
  assert.match(source, /\{CATALOG_MEASUREMENT_NOTICE\}/);
}
const mixed = readFileSync("site/components/peqdb-studio-search.tsx", "utf8");
assert.match(mixed, /catalogSourceLabel\(match\)/);
// Choosing a headphone loads it here. The only links are a reviewer's original files, inside a closed "Sources" section.
assert.deepEqual([...mixed.matchAll(/<a\b[^>]*?href=\{([a-zA-Z]+)/g)].map(match => match[1]), ["jaysFileLink"], "No result may link to PEQdB Studio");
assert.equal(mixed.match(/<a\b/g).length, 1);
assert.match(mixed, /catalogSourceLabel\(\{ source, catalogProvider: provider \}\)/);
console.log(`PASS: ${entries.length} existing entries and ${studio.entries.length} distinct Studio references; maintenance gate, source credit, and synthetic mono/paired imports.`);
