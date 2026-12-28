// A left/right difference in the highest treble must not turn the whole EQ down when Main EQ and Channel Match share a file.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";

const urls = new Map();
function load(path) {
  path = resolve(path);
  if (urls.has(path)) return urls.get(path);
  let code = ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  code = code.replace(/from ["']([^"']+)["']/g, (_all, name) => {
    if (!name.startsWith(".") && !name.startsWith("@/")) return `from ${JSON.stringify(name)}`;
    const file = name.startsWith("@/") ? resolve("site", name.slice(2)) : resolve(path, "..", name);
    return `from ${JSON.stringify(load(file.endsWith(".ts") ? file : file + ".ts"))}`;
  });
  const url = "data:text/javascript;base64," + Buffer.from(code).toString("base64");
  urls.set(path, url);
  return url;
}
const lib = name => import(load(`site/lib/${name}.ts`));
const {
  buildPlatformEq, buildQuickQudelixExport, easedHighsNote, fitChannelMatch, MAX_EASED_HIGHS_RMS_PER_DB, MIN_EASED_HIGHS_GAIN_DB,
  recommendStackedChannelMatch,
} = await lib("platform-eq-export");
const { channelMatchIirRankings } = await lib("channel-match-export");
const { filterResponse, interpolate } = await lib("eq-response");
const { bothEars } = await lib("eq-loudness");

const rate = 48_000;
const frequencies = Array.from({ length: 300 }, (_, i) => Math.min(20_000, 20 * 1000 ** (i / 299)));
const bump = (hz, center, db, width) => db * Math.exp(-((Math.log2(hz / center) / width) ** 2));
/** A headphone whose right side differs from its left by `difference` dB at each frequency. */
const pair = difference => ({
  leftPoints: frequencies.map(hz => [hz, 0]), rightPoints: frequencies.map(hz => [hz, difference(hz)]),
  leftLevelDb: 0, rightLevelDb: 0, channelMatchMode: "auto",
});
const everyday = hz => bump(hz, 300, 1.5, .8) + bump(hz, 5000, -1.5, .4);
const main = (...filters) => ({ filters: filters.map(([hz, gain, q]) => ({ type: "PK", hz, gain, q })), preamp: -12, bands: 10, method: "joint", engine: "joint", priority: "close", sampleRate: rate });
const full = main([100, -8, .7], [17_500, 6, 1.2]);        // Its largest boost is up where the sides differ.
const roomy = main([100, -8, .7], [2500, 8, 1]);           // Its largest boost is far from there.

const beside = (fit, more) => ({ destination: "equalizerapo", contents: "both", model: "5k", mainLimit: 32, fit, ...more });
const request = (match, fit, more) => ({ match, bands: 10, rate, beside: beside(fit), ...more });
const errorOf = (match, preset, low, high) => {
  const right = interpolate(match.rightPoints), [a, b] = preset.channels, left = filterResponse(a.filters, rate), other = filterResponse(b.filters, rate);
  const gaps = frequencies.filter(hz => hz >= low && hz <= high).map(hz => a.preampDb + left(hz) - right(hz) - b.preampDb - other(hz));
  return Math.sqrt(gaps.reduce((sum, gap) => sum + gap ** 2, 0) / gaps.length);
};
const file = (fit, preset, more) => buildPlatformEq({ ...beside(fit, more), match: preset }, "synthetic");

// The wanted behavior, for one difference that costs volume.
const highs = pair(hz => everyday(hz) + bump(hz, 17_500, 6, .12));
/** What Recommended picks when the highs are never eased. */
const whole = recommendStackedChannelMatch({ ...channelMatchIirRankings(highs, 10, rate), heldHighs: undefined }, beside(full));
const eased = fitChannelMatch(request(highs, full));
const before = file(full, whole.preset), after = file(full, eased.preset);
const louder = bothEars(after.loudness) - bothEars(before.loudness);
assert.ok(eased.easedHighsDb >= MIN_EASED_HIGHS_GAIN_DB, "A match that costs the volume is eased above 10 kHz");
assert.ok(louder >= 1, `The file really plays louder: ${louder.toFixed(2)} dB`);
assert.ok(Math.abs(louder - eased.easedHighsDb) < .3, "The page names the gain that the file has");
assert.ok(after.headroomDb >= 2 - 1e-6, "The clipping reserve stays");
assert.ok(errorOf(highs, eased.preset, 100, 10_000) <= errorOf(highs, whole.preset, 100, 10_000) + .06, "The match up to 10 kHz stays as good");
assert.ok(errorOf(highs, eased.preset, 20, 20_000) - errorOf(highs, whole.preset, 20, 20_000) <= 1.5 * MAX_EASED_HIGHS_RMS_PER_DB * eased.easedHighsDb,
  "The highs give up only what the volume is worth");
assert.match(easedHighsNote(eased.easedHighsDb), /eased above 10 kHz, so this plays \d\.\d dB louder/);

// Everything else stays as it was.
const unchanged = (name, options) => assert.equal(fitChannelMatch(options).easedHighsDb, undefined, name);
unchanged("A main EQ with room up there keeps the full match", request(highs, roomy));
unchanged("Sides that differ only below 10 kHz keep the full match", request(pair(hz => bump(hz, 5000, 6, .3)), main([100, -8, .7], [5000, 6, 1.2])));
unchanged("Equal sides need nothing", request(pair(() => 0), full));
unchanged("A priority that the listener chose is not changed", request(highs, full, { priority: "lowestRms" }));
unchanged("Channel Match on its own is not changed", { match: highs, bands: 10, rate });
// A wide difference is worth more than the volume it costs.
unchanged("A match is not given up for a little volume", request(pair(hz => everyday(hz) + bump(hz, 14_500, 7, .45)), main([100, -8, .7], [14_500, 1, .8])));

// Both Qudelix models choose their match on their own paths.
for (const model of ["5k", "5k-plus"]) {
  const choice = buildQuickQudelixExport({ preferred: full, ranked: [full], match: highs, target: frequencies.map(hz => [hz, 0]), model, basename: "synthetic", limits: { mainBands: 10, channelBands: 10 } });
  assert.ok(choice.matchFile && choice.easedHighsDb >= MIN_EASED_HIGHS_GAIN_DB, `Qudelix ${model} files are eased too`);
  const plain = buildQuickQudelixExport({ preferred: full, ranked: [full], match: highs, target: frequencies.map(hz => [hz, 0]), model, basename: "synthetic", limits: { mainBands: 10, channelBands: 10 }, priority: "lowestRms" });
  assert.equal(plain.easedHighsDb, undefined);
  assert.ok(bothEars(choice.loudness) >= bothEars(plain.loudness) + 1, `Qudelix ${model} plays louder`);
}
console.log(`Channel Match in the highs passed: ${eased.easedHighsDb.toFixed(1)} dB louder where it matters, unchanged elsewhere.`);
