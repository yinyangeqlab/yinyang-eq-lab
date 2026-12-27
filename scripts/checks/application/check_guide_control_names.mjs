// The guides name controls as the pages show them, and link to a comparison directly instead of through its old address.
// Source-level check; no browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const read = file => readFileSync(path.join(root, file), "utf8");

const guide = read("site/app/glossary/iem-measurement/page.tsx");
const quickFit = guide.match(/<p>\s*For a quick fit,[\s\S]*?<\/p>/)?.[0];
assert.ok(quickFit, "the IEM guide explains the quick fit");
const names = [...quickFit.matchAll(/<strong>([^<]+)<\/strong>/g)].map(match => match[1].replace(/\s+/g, " "));
assert.deepEqual(names, ["Add a measurement", "L", "R"], "the quick fit names the step and its two file buttons");
const picker = read("site/app/preference-tuning/tuning-baseline-picker.tsx");
for (const name of names) assert.ok(picker.includes(`"${name}"`), `Quick AutoEQ shows ${name}`);
assert.match(picker, /step\(2, "Add a measurement"/, "adding a measurement is step 2");

const methodology = read("site/app/glossary/methodology/page.tsx");
const fitters = read("site/lib/fitter-settings.ts");
for (const name of ["All-Band Fit", "PEQdB Standard", "PEQdB Precise"]) {
  assert.ok(fitters.includes(`: "${name}"`), `${name} is a fitter's name`);
  assert.match(methodology, new RegExp(name.replace(" ", "\\s+")), `Methodology names ${name}`);
}

for (const file of ["site/app/glossary/methodology/page.tsx", "site/components/autoeq-target-library.tsx", "site/components/results-profile.tsx"])
  assert.doesNotMatch(read(file), /["']\/shootout(?:\/personal|\?mode=)/, `${file} links to /listen directly`);

console.log("Guide control names and links passed.");
