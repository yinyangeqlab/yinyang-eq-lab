// The owner research page names the headphone behind a completed trial (owner, 2026-12-10): from the
// name, device and rig label saved with new trials, or for older trials from a measurement the same
// browser contributed. Synthetic rows only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { registerHooks } from "node:module";
registerHooks({ resolve(specifier, context, next) { return next(/^\.\.?\//.test(specifier) && !/\.[a-z]+$/.test(specifier) ? `${specifier}.ts` : specifier, context); } });
const { isEarSetupCode } = await import("../../../site/lib/ear-setup.ts");
const { contributedMeasurementIndex, runEarSetup, runHeadphone, savedRunHeadphone } = await import("../../../site/lib/run-headphone.ts");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

const browserA = "11111111-1111-4111-8111-111111111111", browserB = "22222222-2222-4222-8222-222222222222";
const local = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", other = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const index = contributedMeasurementIndex([
  { contributorId: browserA, localId: local, name: "Fixture IEM first upload", device: "Fixture", rig: "Fixture 711", createdAt: 1 },
  { contributorId: browserA, localId: local, name: "Fixture IEM", device: "Fixture One", rig: "Fixture 711", createdAt: 2 },
  { contributorId: browserB, localId: other, name: "Fixture Over-Ear", device: "", rig: " ", createdAt: 3 },
  { contributorId: browserB, localId: null, name: "No local ID", device: "x", rig: "y", createdAt: 4 },
]);
assert.equal(index.size, 2, "rows without a local ID are not indexed");
assert.equal(runHeadphone({ voterId: browserA, measurementId: local }, index), "Fixture IEM · Fixture One · Fixture 711", "the newest contribution names the trial");
assert.equal(runHeadphone({ voterId: browserB, measurementId: other }, index), "Fixture Over-Ear", "empty parts are left out");
assert.equal(runHeadphone({ voterId: browserB, measurementId: local }, index), "Unnamed measurement aaaaaaaa", "another browser's measurement with the same ID does not name the trial");
assert.equal(runHeadphone({ voterId: browserA, measurementId: other }, index), "Unnamed measurement bbbbbbbb");
assert.equal(runHeadphone({ voterId: browserA, measurementId: null }, index), "Not recorded");
assert.equal(runHeadphone({ voterId: browserA }, index), "Not recorded");

const page = readFileSync(path.join(root, "site/app/owner-research/page.tsx"), "utf8");
assert.match(page, /\{ key: "headphoneUsed", label: "Headphone used", value: row => runHeadphone\(row, measurementIndex\) \}/);
assert.match(page, /contributedMeasurementIndex\(data\?\.researchMeasurements \?\? \[\]\)/);

// Headphone sides (owner, 2026-12-29): the admin sees who swapped left and right or inverted polarity.
for (const [code, label] of [["normal/original", "Original"], ["swapped/original", "Swapped"], ["normal/right", "Invert right"], ["swapped/both", "Swapped · Invert both"], ["changed", "Changed while listening"]]) {
  assert.ok(isEarSetupCode(code)); assert.equal(runEarSetup(JSON.stringify({ earSetup: code })), label);
}
for (const bad of [undefined, null, "", "not json", "null", "[]", "{}", JSON.stringify({ earSetup: "swapped" }), JSON.stringify({ earSetup: "swapped/left<script>" }), JSON.stringify({ earSetup: { swap: true } })]) assert.equal(runEarSetup(bad), "Not recorded");
assert.equal(page.match(/label: "Headphone sides"/g)?.length, 2, "completed runs and personal choices both show it");

// Trials saved with the name carry it themselves; it wins over a contributed measurement.
const context = fields => JSON.stringify({ protocolVersion: "fixture", ...fields });
assert.equal(runHeadphone({ voterId: browserA, measurementId: local, researchContext: context({ measurementName: "Saved name", measurementDevice: "Saved device", rig: "Saved rig" }) }, index), "Saved name · Saved device · Saved rig");
assert.equal(runHeadphone({ voterId: browserB, measurementId: local, researchContext: context({ measurementName: " Saved name ", rig: "" }) }, index), "Saved name");
assert.equal(runHeadphone({ voterId: browserA, measurementId: local, researchContext: context({ rig: "Old rig" }) }, index), "Fixture IEM · Fixture One · Fixture 711", "an older trial with only a rig label still uses the contribution");
assert.equal(runHeadphone({ voterId: browserB, measurementId: local, researchContext: context({ rig: "Old rig" }) }, index), "Unnamed measurement aaaaaaaa · Old rig");
assert.equal(runHeadphone({ voterId: browserA, measurementId: null, researchContext: context({ rig: "Old rig" }) }, index), "Unnamed measurement · Old rig");
for (const broken of ["", "not json", "[]", "null", "7", JSON.stringify({ measurementName: 7, measurementDevice: {}, rig: null })]) {
  assert.deepEqual(savedRunHeadphone(broken), { name: "", device: "", rig: "" });
  assert.equal(runHeadphone({ voterId: browserA, measurementId: null, researchContext: broken }, index), "Not recorded");
}

const route = readFileSync(path.join(root, "site/app/api/listening-runs/route.ts"), "utf8");
assert.match(route, /\[\["measurementName",80\],\["measurementDevice",120\]\] as const/, "the upload keeps the name and device with the contribution route's limits");
assert.match(route, /if \(value && measurementId\) cleanContext\[key\]=value;/, "a name is kept only with a selected measurement");
const client = readFileSync(path.join(root, "site/components/use-blind-open-session.tsx"), "utf8");
assert.match(client, /measurementName:selectedMeasurement\?\.name,measurementDevice:selectedMeasurement\?\.device,/);
assert.match(readFileSync(path.join(root, "site/app/privacy/page.tsx"), "utf8"), /the selected measurement’s local ID, name, device and rig label,/, "the privacy notice names what a trial keeps");
console.log("run headphone: ok");
