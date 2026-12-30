import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const mod = { exports: {} };
const source = readFileSync("site/lib/glossary.ts", "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, { module: mod, exports: mod.exports });
const { glossaryTerms, searchGlossary } = mod.exports;
const ids = query => Array.from(searchGlossary(query), term => term.id);
// 12 original terms, 38 added on 2026-12-09, Loudness change and Polarity.
const TERM_COUNT = 52;
assert.equal(glossaryTerms.length, TERM_COUNT);
assert.deepEqual(Array.from(glossaryTerms, term => term.title), Array.from(glossaryTerms, term => term.title).sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })));
assert.equal(new Set(ids("")).size, TERM_COUNT, "blank search shows every term once");
assert.equal(new Set(Array.from(glossaryTerms, term => term.id)).size, TERM_COUNT, "term ids are unique");
assert.equal(new Set(Array.from(glossaryTerms, term => term.title.toLowerCase())).size, TERM_COUNT, "term titles are unique");
// terms-reference.tsx sends these old section links to the EQ Fitter Benchmark, so no term may use them as its id.
for (const term of glossaryTerms) {
  assert.match(term.id, /^[a-z][a-z0-9-]*$/, `${term.id}: id is a plain anchor`);
  assert.ok(!["eq-fitting", "eq-fitting-title", "benchmark", "frequency-ranges", "peqdb-optimizer", "listening-preference"].includes(term.id), `${term.id}: id would redirect to the benchmark`);
  assert.ok(term.text.length >= 80 && term.text.length <= 520, `${term.id}: definition length ${term.text.length}`);
  assert.ok(term.related.length >= 3, `${term.id}: has search aliases`);
}
for (const id of ["eq", "frequency-response", "target", "shelf"]) assert.ok(ids("bass").includes(id), `bass finds ${id}`);
assert.ok(ids("preamp").includes("preamp") && ids("clipping").includes("headroom"), "EQ level terms point to each other");
assert.ok(ids("bell").includes("peaking-filter") && ids("Q factor").includes("q"), "filter aliases are searchable");
assert.ok(ids("5128").includes("coupler-711") && ids("Room EQ Wizard").includes("rew"), "measurement aliases are searchable");
assert.ok(ids("Fletcher Munson").includes("equal-loudness") && ids("FLAC").includes("lossless"), "common names find their terms");
assert.ok(ids("Rapid").includes("ranked-rapid") && ids("Bradley Terry").includes("leaderboard"), "site modes and ranking terms are searchable");
assert.ok(ids("recovery code").includes("sync-id") && ids("link another browser").includes("linking-code"), "Sync terms match the Sync & Devices wording");
assert.ok(ids("volume").includes("lufs"), "a plain word finds an abbreviation");
assert.ok(ids("variable bitrate").includes("bitrate"), "full acronym expansions are searchable");
assert.ok(ids("48 kHz").includes("sample-rate"), "a sample-rate example finds its definition");
assert.ok(ids("fit seal").includes("measurement"), "all query words can match a definition");
assert.ok(ids("EQUALIZER").includes("preset"), "search ignores letter case");
assert.ok(ids("  EQ / equalization  ").includes("eq"), "suggestion labels are valid queries");
assert.deepEqual(ids("no-such-term-xyz"), [], "unmatched query returns no false success");
assert.equal(searchGlossary(" ").length, TERM_COUNT);
console.log("PASS: alphabetical, complete glossary results; titles, definitions, aliases, multiple words and empty/no-result queries.");

const { audioFacts, audioFactPath, audioFactTopics, audioFactSources, audioFactSourceIds, findAudioFact } = await import("../../../site/lib/audio-facts.mjs");
const { audioFactCards, formatAudioFactForDiscord } = await import("../../../site/lib/audio-fact-tools.mjs");
const { searchAudioFacts } = await import("../../../site/lib/audio-fact-search.mjs");
const { SITE_ORIGIN, sharePageFor, shareMetadataFields, previewTitle } = await import("../../../site/lib/share-pages.mjs");
const first = query => searchAudioFacts(audioFactCards, query)[0]?.slug;
for (const [query, slug] of [
  ["Why does a poor seal reduce bass?", "iem-seal-and-bass"],
  ["Do all people like Harman?", "harman-target"],
  ["What's the difference between LUFS and dB SPL?", "lufs-vs-peak-level"],
  ["Is higher bitrate always better?", "bitrate-and-lossless"],
  ["Fletcher–Munson", "equal-loudness-curves"],
  ["Can I hear a difference between high resolution and CD quality?", "high-resolution-audio"],
  ["What does ABX prove?", "blind-tests"],
  ["Q bandwidth", "eq-q-and-gain"],
]) assert.equal(first(query), slug, query);
assert.deepEqual(searchAudioFacts(audioFactCards, "nonexistent xylophone"), []);
assert.ok(searchAudioFacts(audioFactCards, "", "Digital audio").every(card => card.topic === "Digital audio"));
assert.deepEqual(searchAudioFacts(audioFactCards, "bitrate", "Headphones & targets"), []);
assert.equal(new Set(audioFacts.map(fact => fact.slug)).size, audioFacts.length);
for (const fact of audioFacts) {
  assert.match(fact.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  assert.ok(audioFactTopics.includes(fact.topic));
  for (const entry of fact.evidence) {
    assert.ok(entry.sources.length > 0 && entry.sources.every(id => Object.hasOwn(audioFactSources, id)), fact.slug);
  }
  assert.ok(fact.related.every(slug => slug !== fact.slug && findAudioFact(slug)), fact.slug);
  const path = audioFactPath(fact.slug);
  const url = SITE_ORIGIN + path;
  const message = formatAudioFactForDiscord(fact, url);
  assert.ok(message.length <= 2000, `${fact.slug}: ${message.length} exceeds standard Discord message length`);
  assert.ok([fact.claim, fact.answer, fact.takeaway, url, ...fact.evidence.map(item => item.text)].every(text => message.includes(text)));
  for (const id of audioFactSourceIds(fact)) assert.ok(message.includes(audioFactSources[id].url), fact.slug);
  assert.equal(previewTitle(sharePageFor(path)), fact.title);
  assert.equal(sharePageFor(path).description, fact.answer);
  const metadata = shareMetadataFields(path);
  assert.equal(metadata.alternates.canonical, path);
  assert.equal(metadata.robots, undefined);
}
console.log("PASS: Audio fact checks natural-language queries, topic filters, citations, canonical previews and complete single-message Discord text.");
