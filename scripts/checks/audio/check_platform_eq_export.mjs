import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import vm from "node:vm";
import ts from "typescript";

const loaded = new Map();
function load(filename) {
  const path = resolve(filename);
  if (loaded.has(path)) return loaded.get(path).exports;
  const loadedModule = { exports: {} };
  loaded.set(path, loadedModule);
  const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  vm.runInThisContext("(function(module, exports, require){" + outputText + "\n})", { filename: path })(
    loadedModule, loadedModule.exports,
    id => load((id.startsWith("@/") ? resolve("site", id.slice(2)) : resolve(dirname(path), id)) + ".ts"),
  );
  return loadedModule.exports;
}

const { buildPlatformEq, buildQuickQudelixExport, exportPeakDb, platformEqIssue, recommendStackedChannelMatch, recordedEqFormat } = load("site/lib/platform-eq-export.ts");
const { response } = load("site/lib/autoeq.ts");
const { channelMatchIirPreset, channelMatchIirRankings, channelMatchIirText } = load("site/lib/channel-match-export.ts");
const { selectChannelMatchCandidates } = load("site/lib/channel-match-ranking.ts");
const { parseChannelMatchPreset, presetResponse } = load("site/lib/peq-preset.ts");
const pk = (hz, gain, q) => ({ type: "PK", hz, gain, q });
const fit = {
  filters: [pk(120.375, 2.7, 0.91), { type: "LSC", hz: 62, gain: 2.35, q: 0.63 }],
  preamp: -6, bands: 10, method: "precise", priority: "close",
};
const custom = {
  channelMatchMode: "custom",
  channelMatchPreset: { channels: [
    { preampDb: -2.623, filters: [pk(1400, -1.62, 3.15), { type: "HSC", hz: 9700, gain: 0.73, q: 0.64 }] },
    { preampDb: -1.581, filters: [pk(510, 1.05, 0.74)] },
  ] },
};
const match = channelMatchIirPreset(custom, 10);
const settings = { fit, match, model: "5k", mainLimit: 32 };
const build = (destination, contents, patch = {}) => buildPlatformEq({ ...settings, destination, contents, ...patch }, "synthetic-review");
const equal = (actual, expected, tolerance = 1e-8) => assert.ok(Math.abs(actual - expected) <= tolerance, String(actual) + " != " + expected);

// A saved or adjusted preset has no generated method, band count or score.
const adjusted = { filters: fit.filters, preamp: fit.preamp };
for (const destination of Object.keys(load("site/lib/platform-eq-export.ts").EXPORT_DESTINATIONS)) {
  const { files } = build(destination, "main", { fit: adjusted });
  assert.ok(files.length && files.every(file => file.text.length > 0 && !/NaN|undefined/.test(file.text)), destination);
  if (destination === "txt" || destination === "easyeffects") {
    assert.equal((files[0].text.match(/^Filter /gm) || []).length, adjusted.filters.length);
    assert.doesNotMatch(files[0].text, /Preference Tuning Lab|Engine:/);
  }
}

function apoChannels(text) {
  const channels = [{ preampDb: 0, filters: [] }, { preampDb: 0, filters: [] }];
  let indices = [0, 1];
  const ids = [];
  for (const line of text.trim().split(/\r?\n/)) {
    if (!line) continue;
    const [key, value] = line.split(": ");
    if (key === "Channel") indices = value.split(" ").map(side => side === "L" ? 0 : side === "R" ? 1 : -1);
    else if (key === "Preamp") for (const index of indices) channels[index].preampDb += Number.parseFloat(value);
    else {
      assert.match(key, /^Filter \d+$/);
      ids.push(Number(key.split(" ")[1]));
      const [on, type, fc, hz, unit, gainLabel, gain, db, qLabel, q] = value.split(" ");
      assert.deepEqual([on, fc, unit, gainLabel, db, qLabel], ["ON", "Fc", "Hz", "Gain", "dB", "Q"]);
      for (const index of indices) channels[index].filters.push({ type, hz: +hz, gain: +gain, q: +q });
    }
  }
  assert.deepEqual(ids, Array.from({ length: ids.length }, (_, i) => i + 1));
  return channels;
}

function reference(contents, index) {
  const stage = match.channels[index];
  return {
    preampDb: (contents === "match" ? 0 : fit.preamp) + (contents === "main" ? 0 : stage.preampDb),
    filters: [...(contents === "match" ? [] : fit.filters), ...(contents === "main" ? [] : stage.filters)],
  };
}

for (const contents of ["main", "match", "both"]) {
  const apo = build("equalizerapo", contents);
  const mac = build("apomac", contents);
  assert.equal(mac.files[0].text, apo.files[0].text);
  assert.equal(build("peace", contents).files[0].text, apo.files[0].text);
  const decoded = apoChannels(apo.files[0].text);
  assert.equal(apo.attenuationDb, 0);
  for (const [index, stage] of decoded.entries()) {
    const expected = reference(contents, index);
    assert.deepEqual(stage.filters, expected.filters);
    equal(stage.preampDb, expected.preampDb + apo.recoveredDb);
  }
  const easy = build("easy-effects-json", contents);
  const effects = JSON.parse(easy.files[0].text).output;
  assert.equal(effects.plugins_order.length, contents === "both" ? 2 : 1);
  for (const [index, side] of ["left", "right"].entries()) {
    const actual = { filters: [], preampDb: 0 };
    for (const key of effects.plugins_order) {
      const eq = effects[key];
      const bands = Object.values(eq[side]);
      assert.equal(bands.length, eq["num-bands"]);
      assert.equal(eq["split-channels"], contents !== "main" && (contents !== "both" || key.endsWith("#1")));
      actual.preampDb += eq["input-gain"] + eq["output-gain"] + 20 * Math.log10(1 + (index === 0 ? -1 : 1) * eq.balance / 100);
      actual.filters.push(...bands.filter(band => band.type !== "Off").map(band => ({
        type: { Bell: "PK", "Lo-shelf": "LSC", "Hi-shelf": "HSC" }[band.type],
        hz: band.frequency, gain: band.gain, q: band.q,
      })));
    }
    const expected = reference(contents, index);
    equal(actual.preampDb, expected.preampDb + easy.recoveredDb - easy.attenuationDb);
    assert.deepEqual(actual.filters, expected.filters);
    for (const rate of [44100, 48000, 88200, 96000]) for (const hz of [30, 62, 510, 1400, 9700, 20000]) {
      const db = stage => stage.filters.reduce((sum, filter) => sum + response(hz, filter, rate), stage.preampDb);
      equal(db(actual), db(expected) + easy.recoveredDb - easy.attenuationDb);
    }
  }
}

assert.deepEqual(match, parseChannelMatchPreset(channelMatchIirText(custom, 10)));
assert.throws(() => channelMatchIirPreset(custom, 1), /exceeds/);
assert.throws(() => build("equalizerapo", "both", { match: undefined }), /Add paired/);
assert.throws(() => build("soundsource", "both"), /Main EQ only/);
assert.throws(() => build("easyeffects", "match"), /Main EQ only/);
assert.equal(build("phone-eq", "both").files[0].text, build("equalizerapo", "both").files[0].text, "PhoneEQ reads the Equalizer APO text, left and right included");
assert.equal(recordedEqFormat("equalizerapo", "both"), undefined);
assert.equal(recordedEqFormat("equalizerapo", "main"), "equalizerapo");
assert.equal(recordedEqFormat("easy-effects-json", "main"), undefined);
assert.equal(recordedEqFormat("apomac", "main"), undefined);

const points = Array.from({ length: 25 }, (_, i) => [20 * 1000 ** (i / 24), Math.sin(i / 2)]);
const automatic = channelMatchIirPreset({
  leftPoints: points, rightPoints: points.map(([hz, db], index) => [hz, db + Math.sin(index / 4)]),
  rightLevelDb: 0.7,
}, 3);
assert.ok(automatic.channels.every(channel => channel.filters.length <= 3));
assert.ok(automatic.channels[0].filters.length > 0);
assert.notEqual(automatic.channels[0].preampDb, automatic.channels[1].preampDb);
assert.equal(automatic.channels[0].filters[0].gain, -automatic.channels[1].filters[0].gain);

// Compare the written filters against the measurements independently of the ranking score.
const scoringPoints = Array.from({ length: 161 }, (_, i) => {
  const hz = 100 * 100 ** (i / 160);
  return [hz, 0.35 + 2 * response(hz, pk(530, 2.2, 1.15)) - 2 * response(hz, pk(6700, 1.8, 4.2))];
});
const rankedMatch = { leftPoints: scoringPoints.map(([hz]) => [hz, 0]), rightPoints: scoringPoints };
const { beforeRms, choices } = channelMatchIirRankings(rankedMatch, 3);
const { recommended, lowestRms, lowestPeak, lowestCombined } = choices;
assert.ok(recommended.rms <= Math.min(lowestRms.rms + 0.05, lowestRms.rms + (beforeRms - lowestRms.rms) * 0.05) + 1e-8);
assert.ok(lowestRms.rms < lowestPeak.rms && lowestPeak.peak < lowestRms.peak, "Accuracy and boost rankings can select different filters");
assert.ok(lowestCombined.combined <= Math.min(recommended.combined, lowestRms.combined, lowestPeak.combined) + 1e-8);
assert.deepEqual(channelMatchIirPreset(rankedMatch, 3), recommended.preset, "The automatic default is the guarded recommendation");
for (const [priority, fit] of Object.entries(choices)) {
  const exported = parseChannelMatchPreset(channelMatchIirText(rankedMatch, 3, priority));
  const actual = Math.sqrt(scoringPoints.reduce((sum, [hz, measured]) =>
    sum + (measured + presetResponse(hz, exported, 1, 48000) - presetResponse(hz, exported, 0, 48000)) ** 2, 0) / scoringPoints.length);
  equal(actual, fit.rms, 1e-7);
  assert.deepEqual(exported, fit.preset);
  assert.ok(exported.channels.every(channel => channel.filters.length <= 3));
  assert.ok(exportPeakDb(undefined, exported.channels) <= -1.4 + 1e-7);
}
const tradeoffFixture = scale => {
  const rightPoints = Array.from({ length: 241 }, (_, i) => {
    const hz = 20 * 1000 ** (i / 240);
    return [hz, scale * (0.3 + 2 * response(hz, pk(540, 2.2, 1.15)) - 2 * response(hz, pk(6700, 1.8, 4.2)))];
  });
  return channelMatchIirRankings({ leftPoints: rightPoints.map(([hz]) => [hz, 0]), rightPoints }, 3);
};
const smallSaving = tradeoffFixture(1);
assert.equal(smallSaving.choices.recommended, smallSaving.choices.lowestRms,
  "Keep the most accurate preset when the eligible boost reduction is only about 0.1 dB");
const candidateScore = (rms, peak) => ({ rms, peak, bands: 3, combined: rms + 0.25 * peak });
const accuracy = candidateScore(0.2, 3);
const off = candidateScore(1.6, 0);
const smallHeadroomGain = candidateScore(0.21, 1.51);
const majorHeadroomGain = candidateScore(0.24, 1.5);
const tooMuchMismatch = candidateScore(0.251, 0.2);
assert.equal(selectChannelMatchCandidates([accuracy, smallHeadroomGain], off).choices.recommended, accuracy,
  "Give up accuracy only at the minimum headroom saving or better");
assert.equal(selectChannelMatchCandidates([accuracy, majorHeadroomGain, tooMuchMismatch], off).choices.recommended, majorHeadroomGain,
  "A large headroom gain can justify a very small loss of accuracy");
assert.equal(selectChannelMatchCandidates([accuracy, majorHeadroomGain], candidateScore(0.5, 0)).choices.recommended, accuracy,
  "A large headroom gain still must preserve 95% of the improvement over EQ off");

const trebleCandidate = (rms, gain) => ({
  ...candidateScore(rms, gain),
  preset: { channels: [1, -1].map(side => ({ preampDb: -gain - 0.5, filters: [pk(13000, side * gain, 3)] })) },
});
const closestStack = trebleCandidate(0.10, 7);
const slightTrade = trebleCandidate(0.11, 1);
const worseTrade = trebleCandidate(0.14, 0);
const stackRankings = {
  beforeRms: 0.15,
  choices: { recommended: closestStack },
  stackCandidates: [closestStack, slightTrade, worseTrade],
  refineStack: () => [],
};
const stackSelection = { destination: "qudelix", contents: "both", model: "5k-plus", mainLimit: 10 };
const selectStacked = filter => recommendStackedChannelMatch(stackRankings, {
  ...stackSelection, fit: { ...fit, filters: [filter], preamp: -10 },
});
assert.equal(selectStacked(pk(13000, 9, 3)), slightTrade,
  "Recover several dB where the two stages boost the same region, within the absolute accuracy window");
assert.equal(selectStacked(pk(160, 9, 3)), closestStack,
  "Keep the closest match where the same standalone boost reduction adds negligible stacked headroom");

const withinCap = trebleCandidate(0.125, 2);
const overCap = trebleCandidate(0.123, 2.1);
const capReference = {
  choices: { recommended: worseTrade },
  stackCandidates: [worseTrade, withinCap, overCap],
  refineStack: () => [],
};
const capRankings = {
  ...stackRankings,
  stackCandidates: [closestStack],
  attenuationReference: () => capReference,
};
const overlappingMain = { ...stackSelection, fit: { ...fit, filters: [pk(13000, 9, 3)], preamp: -10 } };
assert.equal(recommendStackedChannelMatch(capRankings, overlappingMain), withinCap,
  "Allow a fit at the 2 dB stacked limit while rejecting a closer fit over the limit");
const separateMain = { ...stackSelection, fit: { ...fit, filters: [pk(160, 9, 3)], preamp: -10 } };
assert.equal(recommendStackedChannelMatch(capRankings, separateMain), closestStack,
  "Keep the closest match when its boost does not consume more than 2 dB of stacked gain");

const alreadyMatched = channelMatchIirRankings({ leftPoints: points, rightPoints: points }, 3);
assert.equal(alreadyMatched.choices.recommended.rms, 0);
assert.ok(alreadyMatched.choices.recommended.preset.channels.every(channel => channel.preampDb === 0 && !channel.filters.length));
assert.deepEqual(channelMatchIirPreset(custom, 10, "lowestCombined"), match, "Ranking keeps the exact uploaded settings");


const highShelf = { type: "HSC", hz: 19900, gain: 12, q: 0.707106 };
const boost = { filters: [highShelf], preamp: -1 };
const boosted = build("equalizerapo", "both", { fit: { ...fit, ...boost } });
const protectedChannels = apoChannels(boosted.files[0].text);
assert.ok(boosted.attenuationDb > 5);
assert.ok(exportPeakDb(undefined, protectedChannels) <= -2 + 1e-8);
equal(protectedChannels[0].preampDb - protectedChannels[1].preampDb, match.channels[0].preampDb - match.channels[1].preampDb);

const cutHeavy = {
  ...fit, method: "joint", preamp: -0.5,
  filters: [{ type: "LSC", hz: 16200, gain: -15, q: 0.6 }, { type: "HSC", hz: 75, gain: -12, q: 0.7 }],
};
const { MUSIC_SPECTRUM } = load("site/lib/music-spectrum.ts");
/** The loudness change of one ear, worked out here from the filters the file holds. */
const loudAt = stage => 10 * Math.log10(MUSIC_SPECTRUM.reduce((sum, [hz, share]) => sum + share * 10 ** (dbAt(stage, hz, 48000) / 10), 0) / MUSIC_SPECTRUM.reduce((sum, [, share]) => sum + share, 0));
const dbAt = (stage, hz, rate) => stage.filters.reduce((db, filter) => db + response(hz, filter, rate), stage.preampDb);
for (const contents of ["main", "both"]) {
  const selection = { ...settings, contents, destination: "easy-effects-json", fit: cutHeavy };
  const normalized = buildPlatformEq(selection, "normalized");
  assert.ok(normalized.recoveredDb > 5);
  assert.equal(normalized.mainPreampDb, -0.5);
  assert.ok(normalized.headroomDb >= 2 - 1e-8 && normalized.headroomDb < 2.1);
  const after = JSON.parse(normalized.files[0].text).output;
  equal(after[after.plugins_order.at(-1)]["output-gain"], normalized.recoveredDb);
  for (const side of ["left", "right"]) assert.deepEqual(Object.values(after["equalizer#0"][side]).map(band => (
    { type: { "Lo-shelf": "LSC", "Hi-shelf": "HSC" }[band.type], hz: band.frequency, q: band.q, gain: band.gain }
  )), cutHeavy.filters);
  if (contents === "both") {
    const matchOnly = JSON.parse(build("easy-effects-json", "match").files[0].text).output["equalizer#0"];
    assert.deepEqual({ ...after["equalizer#1"], "output-gain": 0 }, matchOnly, "post-EQ gain preserves Channel Match");
  }
  for (const index of [0, 1]) {
    const ear = contents === "both" ? match.channels[index] : { preampDb: 0, filters: [] };
    const stage = { preampDb: cutHeavy.preamp + ear.preampDb, filters: [...cutHeavy.filters, ...ear.filters] };
    equal(normalized.loudness[index], loudAt(stage) + normalized.recoveredDb);
    for (const rate of [44100, 48000, 88200, 96000]) {
      const frequencies = [0, rate / 2, ...Array.from({ length: 1801 }, (_, k) => 20 * (rate / 40) ** (k / 1800))];
      assert.ok(frequencies.every(hz => dbAt(stage, hz, rate) + normalized.recoveredDb <= -2 + 1e-6));
    }
  }
}
const standaloneTxt = build("txt", "main", { fit: cutHeavy });
assert.equal(standaloneTxt.recoveredDb, 0.5);
assert.match(standaloneTxt.files[0].text, /Preamp: 0\.0 dB/);
const pairedApo = build("equalizerapo", "both", { fit: cutHeavy });
assert.ok(pairedApo.recoveredDb > standaloneTxt.recoveredDb);
for (const [index, stage] of apoChannels(pairedApo.files[0].text).entries()) {
  equal(pairedApo.loudness[index], loudAt(stage));
  equal(stage.preampDb, cutHeavy.preamp + match.channels[index].preampDb + pairedApo.recoveredDb);
}
const jointBoost = build("easy-effects-json", "both", { fit: { ...cutHeavy, ...boost } });
assert.ok(jointBoost.attenuationDb > 0 && jointBoost.headroomDb >= 2 - 1e-8);
assert.equal(jointBoost.recoveredDb, 0);
for (const method of ["standard", "precise", "peqdb", "peqdb-smoothed", "peqdb-standard", "peqdb-precise"]) {
  equal(build("easy-effects-json", "both", { fit: { ...cutHeavy, method } }).recoveredDb,
    build("easy-effects-json", "both", { fit: cutHeavy }).recoveredDb);
}

const mainThirty = { ...fit, filters: Array.from({ length: 30 }, (_, i) => pk(80 + i * 60, -1, 0.9)), bands: 30 };
const macThirty = build("soundsource", "main", { fit: mainThirty }).files[0].text;
assert.ok(macThirty.startsWith("Preamp: "));
assert.equal(macThirty.split("\n").filter(line => line.startsWith("Filter ")).length, 30);
assert.match(build("soundsource", "main").files[0].text, / ON LS Fc 62 Hz/);
assert.match(build("soundsource", "main", { fit: { ...fit, filters: [highShelf], preamp: -15 } }).files[0].text, / ON HS Fc 19900 Hz/);

const qudelix = build("qudelix", "both");
assert.equal(qudelix.files.length, 2);
assert.match(qudelix.files[1].text, /Channel: L\r\nPreamp: -2\.6 dB/);
assert.match(qudelix.files[1].text, /Channel: R\r\nPreamp: -1\.6 dB/);
assert.equal(qudelix.files[1].text.match(/Filter \d+:/g).length, 20);
assert.match(qudelix.files[0].text, /Fc 120 Hz Gain 2\.7 dB Q 0\.91015625/);
assert.throws(() => build("qudelix", "both", { fit: mainThirty }), /10 Main EQ/);
assert.throws(() => build("qudelix", "both", { fit: mainThirty, model: "5k-plus" }), /28 Main EQ/);
assert.equal(build("qudelix", "main", { fit: mainThirty, model: "5k-plus" }).files[0].text.match(/Filter \d+: ON/g).length, 30);
const layered = build("qudelix", "both", { fit: { ...mainThirty, filters: mainThirty.filters.slice(0, 12) }, model: "5k-plus" });
assert.equal(layered.files[0].text.match(/Filter \d+: ON/g).length, 10);
assert.equal(layered.files[1].text.match(/Filter \d+: ON/g).length, 7);
const layeredPreamp = [...layered.files[1].text.matchAll(/CH: ([01])\r\nPreamp: ([-\d.]+) dB/g)].map(row => +row[2]);
assert.equal(layeredPreamp.length, 2);
equal(layeredPreamp[1] - layeredPreamp[0], 1);
assert.equal(platformEqIssue({ ...settings, contents: "match", destination: "qudelix", mainLimit: 1 }), undefined);
const mainTwenty = { ...mainThirty, filters: mainThirty.filters.slice(0, 20), bands: 20 };
const mainTen = { ...mainThirty, filters: mainThirty.filters.slice(0, 10), bands: 10 };
const tenPerEar = { channelMatchMode: "custom", channelMatchPreset: { channels: [
  { preampDb: -2, filters: Array.from({ length: 10 }, (_, i) => pk(200 + i * 80, -1, 1)) },
  { preampDb: -1, filters: Array.from({ length: 10 }, (_, i) => pk(240 + i * 80, -1, 1)) },
] } };
const quickSettings = { preferred: mainThirty, ranked: [mainThirty, mainTwenty, mainTen], model: "5k-plus", limits: { mainBands: 30, channelBands: 32 }, basename: "quick-autoeq" };
const plusPair = buildQuickQudelixExport({ ...quickSettings, match: tenPerEar });
assert.equal(plusPair.fit, mainTwenty, "The 30-band preference leaves no room for the pair; choose the compatible 20-band fit");
assert.match(plusPair.mainFile.filename, /20band-.*-5k-plus-usr\.txt$/);
assert.equal(plusPair.mainFile.text.match(/Filter \d+: ON/g).length, 10);
assert.equal(plusPair.matchFile.text.match(/Filter \d+: ON/g).length, 40, "Each SPK bank holds 10 shared filters and 10 independent filters");
assert.equal(plusPair.matchIssue, undefined);
assert.match(plusPair.matchFile.filename, /20band-.*-5k-plus-spk\.txt$/);
const classicPair = buildQuickQudelixExport({ ...quickSettings, model: "5k", match: tenPerEar });
assert.equal(classicPair.fit, mainTen);
assert.equal(classicPair.matchFile.text.match(/Filter \d+: ON/g).length, 20);
const plusSingle = buildQuickQudelixExport(quickSettings);
assert.equal(plusSingle.fit, mainThirty);
assert.equal(plusSingle.matchFile, undefined);
const autoPair = buildQuickQudelixExport({ ...quickSettings, match: {
  leftPoints: points, rightPoints: points.map(([hz, db], index) => [hz, db + Math.sin(index / 4)]),
} });
assert.equal(autoPair.matchIssue, undefined, "An automatic match uses the device limit even with a website limit of 32");
assert.ok(autoPair.matchFile.text.match(/Filter \d+: ON/g).length > 0);
assert.ok(Number.isFinite(autoPair.matchRms.recommended) && Number.isFinite(autoPair.matchRms.wideband),
  "Automatic paired exports report both channel mismatch scores even without a Main EQ target score");

// Main EQ and automatic Channel Match share a budget. Check the rounded *pair*, not just the displayed Main score.
const flatTarget = Array.from({ length: 241 }, (_, i) => [20 * 1000 ** (i / 240), 0]);
const candidate = (bands, gain) => ({
  ...fit, bands, filters: Array.from({ length: bands }, (_, i) => pk(i ? 400 + i * 140 : 160, i ? 0 : gain, 1)),
});
const common30 = candidate(30, 5), common20 = candidate(20, 4.9), common15 = candidate(15, 4.8), common10 = candidate(10, 4.7);
const paired = (difference, extra = {}) => {
  const side = sign => flatTarget.map(([hz], i) => [hz, -response(hz, common30.filters[0]) + sign * difference(hz, i)]);
  return buildQuickQudelixExport({
    ...quickSettings, preferred: common30, ranked: [common30, common20, common15, common10], target: flatTarget,
    match: { leftPoints: side(1), rightPoints: side(-1) }, ...extra,
  });
};
const matched = paired(() => 0);
assert.equal(matched.fit, common30, "Identical ears can use all 30 filters for the shared response");
assert.equal(matched.score.count, 0);
assert.equal(matched.score.mismatch, 0);
assert.ok(matched.score.rms < .01);
const simpleGap = hz => response(hz, pk(160, 3, 1.2));
const simple = paired(simpleGap);
assert.equal(simple.fit, common20, "Spend spare slots on Main when only a simple channel correction is needed");
assert.ok(simple.score.count > 0 && simple.score.count <= 10);
assert.equal(simple.matchRms.wideband, simple.score.mismatch, "The wideband readout uses the existing paired mismatch score");
assert.ok(Number.isFinite(simple.matchRms.recommended));
const expectedSimple = channelMatchIirPreset({
  leftPoints: flatTarget.map(([hz]) => [hz, -response(hz, common30.filters[0]) + simpleGap(hz)]),
  rightPoints: flatTarget.map(([hz]) => [hz, -response(hz, common30.filters[0]) - simpleGap(hz)]),
}, 10, "recommended", true);
const writtenSimple = parseChannelMatchPreset(simple.matchFile.text.replace(/^TYPE: PEQ\s*/, ""));
for (const side of [0, 1]) {
  const actual = writtenSimple.channels[side].filters.slice(10);
  const wanted = expectedSimple.channels[side].filters;
  assert.equal(actual.length, wanted.length);
  actual.forEach((filter, index) => {
    assert.equal(filter.hz, wanted[index].hz);
    equal(filter.gain, wanted[index].gain);
    equal(filter.q, wanted[index].q, 1e-8);
  });
}
equal(writtenSimple.channels[0].preampDb - writtenSimple.channels[1].preampDb,
  expectedSimple.channels[0].preampDb - expectedSimple.channels[1].preampDb);

const smallTrebleGap = hz => response(hz, pk(8000, 0.15, 1));
const bestTarget = paired(smallTrebleGap, { ranked: [common30] });
const closeTarget = candidate(20, 4.8);
const preferredBalance = paired(smallTrebleGap, { ranked: [common30, closeTarget] });
assert.equal(preferredBalance.fit, closeTarget, "Prefer more matching when it substantially improves a region at little cost to the target");
assert.equal(preferredBalance.balancePreferred, true);
assert.ok(preferredBalance.score.count > 0 && preferredBalance.score.rms > bestTarget.score.rms);
assert.ok(preferredBalance.score.rms - bestTarget.score.rms <= 0.02);
assert.ok(bestTarget.score.worstOctave - preferredBalance.score.worstOctave >= 0.1);
const costlyTarget = candidate(20, 4.5);
assert.equal(paired(smallTrebleGap, { ranked: [common30, costlyTarget] }).fit, common30,
  "Keep the closest target fit when the channel improvement costs too much");
assert.equal(paired(hz => response(hz, pk(8000, 0.03, 1)), { ranked: [common30, closeTarget] }).fit, common30,
  "Keep the closest target fit when the channel improvement is too small");
const complexGap = (_, i) => 3 * Math.sin(i / 3) + 2 * Math.sin(i / 1.7);
const complex = paired(complexGap);
assert.equal(complex.fit, common10, "A complex imbalance merits more slots for channel correction");
assert.ok(complex.score.count > 15 && complex.score.count <= 20);
const limited = paired(complexGap, { limits: { mainBands: 20, channelBands: 10 } });
assert.ok(limited.score.count <= 10 && limited.fit.filters.length <= 20);
assert.ok(complex.score.rms < limited.score.rms && complex.score.mismatch < limited.score.mismatch);
const fixed = paired(complexGap, { preferred: common15, manual: true });
assert.equal(fixed.fit, common15);
assert.ok(fixed.score.count <= 15);
const levelOnly = paired(() => 0, { match: { leftPoints: flatTarget, rightPoints: flatTarget, leftLevelDb: 3, rightLevelDb: -2 } });
assert.ok(levelOnly.score.mismatch < 1e-6, "The two preamps compensate the original level difference even with no match filters");
assert.match(levelOnly.matchFile.text, /CH: 0\r\nPreamp:/);
const noMatch = paired(complexGap, { limits: { mainBands: 30, channelBands: 0 } });
assert.ok(noMatch.mainFile && !noMatch.matchFile && noMatch.matchIssue);
assert.equal(buildQuickQudelixExport({ ...quickSettings, match: tenPerEar, target: flatTarget }).matchFile.text, plusPair.matchFile.text, "Never refit an uploaded match");
assert.equal(paired(complexGap, { model: "5k" }).fit, common10, "Classic 5K keeps its independent ten-band banks");


const phonePreset = build("phone-eq", "both", { fit: mainThirty }).files[0].text;
assert.equal(apoChannels(phonePreset)[0].filters.length, 32);
assert.doesNotMatch(phonePreset, /^TYPE:/m, "PhoneEQ text does not contain the Qudelix-only header");

const qudelixLimit = { ...fit, preamp: -24, filters: [pk(1000, 11.5, 1), pk(1000, 11.8, 1)] };
const withinLimit = build("qudelix", "main", { fit: qudelixLimit });
equal(withinLimit.headroomDb, 0.7, 1e-6);
assert.match(withinLimit.files[0].text, /Preamp: -24\.0 dB/);
assert.throws(() => build("qudelix", "main", { fit: { ...qudelixLimit, filters: [pk(1000, 12, 1), pk(1000, 12, 1)] } }), /needs more headroom/);

if (process.argv[2]) {
  mkdirSync(process.argv[2], { recursive: true });
  for (const contents of ["main", "match", "both"]) {
    for (const destination of ["equalizerapo", "easy-effects-json", "qudelix"]) {
      for (const file of build(destination, contents).files) writeFileSync(resolve(process.argv[2], file.filename), file.text);
    }
    for (const file of build("qudelix", contents, { model: "5k-plus" }).files) {
      writeFileSync(resolve(process.argv[2], file.filename), file.text);
    }
  }
  const mac = build("soundsource", "main", { fit: mainThirty }).files[0];
  writeFileSync(resolve(process.argv[2], mac.filename.replace("-soundsource.txt", "-30band-soundsource.txt")), mac.text);
  const macShelf = build("soundsource", "main").files[0];
  writeFileSync(resolve(process.argv[2], macShelf.filename), macShelf.text);
}
console.log("PASS platform EQ export structure, routing, preamps, headroom, and Qudelix layouts on asymmetric fixtures");
