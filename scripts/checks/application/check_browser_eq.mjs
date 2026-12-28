// Uses the EQ tools in a real browser the way a listener does. ../browser.mjs says how to start it, and names after the
// command run only those flows.
// Every curve and song it opens is made here. A flow fails when a control does nothing, a file is wrong or a page throws.
import assert from "node:assert/strict";
import fs from "node:fs";
import { launch, origin } from "../browser.mjs";

const grid = Array.from({ length: 200 }, (_, i) => 20 * 1000 ** (i / 199));
const bell = (hz, center, db, octaves) => db * Math.exp(-((Math.log2(hz / center) / octaves) ** 2));
const headphone = (n = 0) => hz => 70 + bell(hz, 3000 + 400 * n, 7, 1) + bell(hz, 60, 3 + n, 1.6) - bell(hz, 8000, 4, 0.5);
const target = hz => 70 + bell(hz, 2700, 9, 1.2) + bell(hz, 40, 5, 1.5);
const curveFile = (name, level) => ({ name, mimeType: "text/plain", buffer: Buffer.from(grid.map(hz => `${hz.toFixed(3)}\t${level(hz).toFixed(3)}`).join("\n")) });

/** A stereo song of a few soft tones, or a mono one. */
function song(name, seconds = 12, rate = 44100, channels = 2) {
  const frames = seconds * rate, size = channels * 2, wav = Buffer.alloc(44 + frames * size);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + frames * size, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(channels, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * size, 28); wav.writeUInt16LE(size, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(frames * size, 40);
  for (let i = 0; i < frames; i++) {
    const level = [110, 440, 1760, 7040].reduce((sum, hz, k) => sum + Math.sin(2 * Math.PI * hz * i / rate) * 3000 / (k + 1), 0) * (0.6 + 0.4 * Math.sin(2 * Math.PI * i / rate / 2));
    wav.writeInt16LE(Math.round(level), 44 + i * size); if (channels === 2) wav.writeInt16LE(Math.round(level * 0.9), 46 + i * size);
  }
  return { name, mimeType: "audio/wav", buffer: wav };
}

/** What an EQ text file does at a frequency, worked out from its numbers and not with the site's code. */
function readEq(text) {
  const filters = [...text.matchAll(/^Filter\s+\d+: ON (PK|LSC?|HSC?) Fc ([\d.]+) Hz Gain (-?[\d.]+) dB Q ([\d.]+)/gm)].map(([, type, hz, gain, q]) => ({ type: type.slice(0, 2), hz: +hz, gain: +gain, q: +q }));
  return { filters, preamp: Number(text.match(/^Preamp: (-?[\d.]+) dB/m)?.[1]) };
}
function levelAt(hz, { type, hz: center, gain, q }, rate = 48000) {
  const w0 = 2 * Math.PI * center / rate, cos = Math.cos(w0), alpha = Math.sin(w0) / (2 * q), A = 10 ** (gain / 40), s = 2 * Math.sqrt(A) * alpha, side = type === "LS" ? 1 : -1;
  const [b, a] = type === "PK" ? [[1 + alpha * A, -2 * cos, 1 - alpha * A], [1 + alpha / A, -2 * cos, 1 - alpha / A]]
    : [[A * (A + 1 - side * (A - 1) * cos + s), side * 2 * A * (A - 1 - side * (A + 1) * cos), A * (A + 1 - side * (A - 1) * cos - s)],
      [A + 1 + side * (A - 1) * cos + s, side * -2 * (A - 1 + side * (A + 1) * cos), A + 1 + side * (A - 1) * cos - s]];
  const power = c => { const w = 2 * Math.PI * hz / rate, re = c[0] + c[1] * Math.cos(w) + c[2] * Math.cos(2 * w), im = c[1] * Math.sin(w) + c[2] * Math.sin(2 * w); return re * re + im * im; };
  return 10 * Math.log10(power(b) / power(a));
}
const eqLevel = (eq, hz) => eq.filters.reduce((sum, filter) => sum + levelAt(hz, filter), 0);

const ready = async page => {
  await page.waitForFunction(() => { const node = document.querySelector("main button, main input"); return node && Object.keys(node).some(key => key.startsWith("__reactProps")); }, null, { timeout: 45000 });
  await page.waitForTimeout(400);
};
const open = async (page, path) => { await page.goto(origin + path, { waitUntil: "load", timeout: 60000 }); await ready(page); };
const button = (page, name) => page.getByRole("button", { name, exact: typeof name === "string" });
async function saved(page, click) {
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 15000 }), click()]);
  return { name: download.suggestedFilename(), bytes: Buffer.concat(await (await download.createReadStream()).toArray()) };
}
/** Waits for a value, because pages save and load a moment after the press. */
async function becomes(read, wanted, message) {
  let value; for (let i = 0; i < 40; i++) { value = await read(); if (value === wanted) return; await new Promise(resolve => setTimeout(resolve, 200)); }
  assert.equal(value, wanted, message);
}
const eqs = page => page.evaluate(() => JSON.parse(localStorage.getItem("target-lab-library-eqs-v1") || "[]").map(eq => ({ name: eq.name, filters: eq.filters.length, preamp: eq.preamp })));

/** Quick AutoEQ: headphones and a target from files, the finished EQ, its switch, its file and the saved copy. */
async function quick(page) {
  await open(page, "/preference-tuning/quick");
  await page.getByLabel("Import a headphone measurement").setInputFiles(curveFile("My Headphone.txt", headphone()));
  await page.getByLabel("Import target").setInputFiles(curveFile("My Target.txt", target));
  await button(page, "Generate AutoEQ").click();
  await button(page, "Download for Equalizer APO").waitFor({ timeout: 60000 });
  await page.getByLabel("Making the other EQs").waitFor({ state: "detached", timeout: 60000 });

  const toggle = page.getByRole("switch", { name: "EQ", exact: true }), on = () => toggle.getAttribute("aria-checked");
  assert.equal(await on(), "true", "The new EQ starts switched on");
  await toggle.click(); assert.equal(await on(), "false", "The EQ switches off");
  await toggle.click(); assert.equal(await on(), "true", "The EQ switches on again");

  await page.locator(".qa-fits summary").click();
  const selection = page.locator('.qa-fit-row button[aria-pressed="true"]');
  const original = await selection.innerText();
  await page.locator(".qa-listen").first().click();
  const levels = page.getByRole("checkbox", { name: "Match loudness", exact: true });
  assert.equal(await levels.isChecked(), true);
  await levels.uncheck();
  await button(page, "Choose music").first().click();
  await page.locator("dialog[open] input[type=file]").first().setInputFiles(song("Compare.wav"));
  await button(page, "Use song").first().click();
  await button(page, "Get this song ready").click();
  await page.getByRole("group", { name: "Choose the EQ to hear" }).getByRole("button").last().click();
  await page.getByText(/Loudness matching is off/).waitFor();
  await levels.check();
  await button(page, "Close comparison").click();
  assert.equal(await selection.innerText(), original, "Previewing leaves the selected fit alone");
  await page.locator(".qa-fits summary").click();

  const file = await saved(page, () => button(page, "Download for Equalizer APO").click()), eq = readEq(file.bytes.toString("utf8"));
  const bands = Number(file.name.match(/^My-Headphone_My-Target_(\d+)-band_.*\.txt$/)?.[1]);
  assert.ok(bands, `The file is named after the headphones, the target and the filters, not ${file.name}`);
  assert.equal(eq.filters.length, bands, "The file holds as many filters as its name says"); assert.ok(eq.preamp < 0, "The file lowers the level before it boosts");
  const miss = grid.filter(hz => hz <= 10000).map(hz => headphone()(hz) + eqLevel(eq, hz) - target(hz)), middle = miss.reduce((sum, db) => sum + db, 0) / miss.length;
  assert.ok(Math.max(...miss.map(db => Math.abs(db - middle))) < 0.5, "With the numbers in the file, the headphones follow the target within 0.5 dB up to 10 kHz");
  assert.ok(Math.max(...grid.map(hz => eq.preamp + eqLevel(eq, hz))) < 0, "The file never plays above full scale");

  assert.deepEqual(await eqs(page), [], "A download saves nothing on the site"); await button(page, "Keep a copy in My Collection").click(); await page.getByText("Kept in My Collection as").waitFor();
  assert.deepEqual((await eqs(page)).map(row => row.filters), [bands], "The kept copy is in My Collection, with every filter");
  assert.ok(await page.evaluate(() => document.activeElement?.classList.contains("pt-saved-note")), "The keyboard focus moves to the note, not to nothing");

  await open(page, "/eq-compare"); await button(page, /^Load EQ on A/).click();
  await page.locator("[role=dialog] input[type=file], dialog input[type=file]").first().setInputFiles({ name: file.name, mimeType: "text/plain", buffer: file.bytes });
  await button(page, `Load EQ on A, ${file.name.replace(/\.txt$/, "")}`).waitFor();
}

/** Advanced: a change by keyboard, undo and redo, and the change is still there after a reload. */
async function advanced(page) {
  await open(page, "/preference-tuning"); await page.getByRole("button", { name: "Sliders", exact: true }).click();
  const slider = page.locator("main input[type=range]").first(), value = () => slider.inputValue(), before = await value();
  await slider.focus(); await page.keyboard.press("ArrowUp"); await page.waitForTimeout(700);
  const after = await value(); assert.notEqual(after, before, "The arrow keys move the slider");
  await button(page, "Undo").click(); assert.equal(await value(), before, "Undo takes the change back");
  await button(page, "Redo").click(); assert.equal(await value(), after, "Redo brings it again");
  await page.waitForTimeout(600); await page.reload({ waitUntil: "load" }); await ready(page); await page.getByRole("button", { name: "Sliders", exact: true }).click();
  await becomes(value, after, "The change is still there after a reload");
}

/** Guided: own music, every step by keyboard, and the finished EQ as a file and in My Collection. */
async function guided(page) {
  await open(page, "/preference-tuning/guided"); await button(page, "Choose music").click();
  await page.locator("[role=dialog] input[type=file], dialog[open] input[type=file]").first().setInputFiles(song("Test Song.wav"));
  const use = button(page, "Use song").first(); await use.waitFor(); await use.click();
  await button(page, "Start tuning").click();
  const finish = button(page, "Finish without comparing"), next = page.locator("main .gt-actions button").last();
  for (let step = 0; step < 14 && !await finish.count(); step++) {
    const both = button(page, "Listen to both first");
    if (await both.count()) { await page.waitForTimeout(1700); await button(page, "B").click(); await both.waitFor({ state: "detached" }); }
    else { const play = button(page, "Play music"); if (await play.count()) await play.click(); await page.locator("main .gt-pad").focus(); await page.keyboard.press("ArrowUp"); }
    await page.waitForFunction(() => !document.querySelector("main .gt-actions button:last-child")?.disabled); await next.click(); await page.waitForTimeout(250);
  }
  await button(page, "Finish without comparing").click(); await page.getByRole("heading", { name: "Your EQ" }).waitFor();
  const file = await saved(page, () => page.getByRole("button", { name: /^Download/ }).first().click()), eq = readEq(file.bytes.toString("utf8"));
  assert.ok(eq.filters.length > 0 && eq.filters.length <= 4, `A Guided EQ has one filter for each band that was moved, not ${eq.filters.length}`);
  await button(page, "Save to my collection").click(); await button(page, "Saved").waitFor(); assert.equal((await eqs(page)).length, 1, "The Guided EQ is in My Collection");
}

/** Graph Viewer: four curves that can be told apart, hiding one, an EQ and a saved picture. */
async function graph(page) {
  await open(page, "/graph-viewer"); const names = ["Alpha", "Bravo", "Charlie", "Delta"];
  await page.locator("input[type=file][multiple]").setInputFiles(names.map((name, i) => curveFile(`${name}.txt`, headphone(i))));
  for (const name of names) await button(page, `Remove ${name}`).waitFor();
  const text = () => page.locator("main svg[role=img]").first().getAttribute("aria-label"), list = await text();
  for (const name of names) assert.ok(list.includes(name), `The graph names ${name} for screen readers`);
  await button(page, "Fit EQ").click(); await page.getByRole("switch", { name: /^EQ on / }).waitFor({ timeout: 30000 });
  const file = await saved(page, () => button(page, "Download EQ").click()); assert.ok(readEq(file.bytes.toString("utf8")).filters.length > 0, "The fitted EQ downloads with its filters");
  const picture = await saved(page, () => button(page, "Save image").click());
  assert.match(picture.name, /\.png$/); assert.equal(picture.bytes.subarray(1, 4).toString(), "PNG"); assert.ok(picture.bytes.length > 20000, "The picture is not empty");
  await button(page, "Remove Bravo").click(); await becomes(async () => (await text()).includes("Bravo"), false, "A removed curve leaves the graph");
}

/** Peak & Dip Finder: one practice round by ear buttons, a marked peak and its file. */
async function finder(page) {
  await open(page, "/ear-tuning");
  await button(page, /^Mark peak at/).click(); await button(page, /^Mark dip at/).click();
  const file = await saved(page, () => button(page, "Download EQ TXT").click()), eq = readEq(file.bytes.toString("utf8"));
  assert.deepEqual(eq.filters.map(filter => Math.sign(filter.gain)).sort(), [-1, 1], "A marked peak is cut and a marked dip is lifted");
}
/** A saved EQ with a left and right correction plays with it, on a mono song and on a test tone. The left ear gets 6 dB more. */
async function ears(page) {
  const flat = db => grid.map(hz => [hz, db]), eq = { id: "pair", name: "EQ Pair", filters: [{ type: "PK", hz: 200, gain: -3, q: 1 }], preamp: -1, source: "Fixture", rating: 0, createdAt: 1, channelMatch: { leftPoints: flat(70), rightPoints: flat(76) } };
  await seed(page.context(), "target-lab-library-eqs-v1", [eq]);
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to instanceof AudioDestinationNode) {
        const both = this.context.createGain(), split = this.context.createChannelSplitter(2); both.channelCount = 2; both.channelCountMode = "explicit"; connect.call(this, both); connect.call(both, split);
        window.earMeters = [0, 1].map(ear => { const meter = this.context.createAnalyser(); meter.fftSize = 32768; connect.call(split, meter, ear); return meter; });
      }
      return connect.call(this, to, ...rest);
    };
  });
  /** How much louder the left ear is, in dB, once both have a sound. */
  const difference = () => page.evaluate(() => { const [left, right] = (window.earMeters ?? []).map(meter => { const data = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(data); return Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length); }); return left && right ? Math.round(200 * Math.log10(left / right)) / 10 : `left ${left}, right ${right}`; });
  await open(page, "/ear-tuning"); await page.locator("summary", { hasText: "Reference sound" }).click();
  await page.getByLabel("Use a saved EQ").check(); await page.locator(".ear-base select").first().selectOption("pair");
  await page.getByText("You hear it with the EQ").waitFor();
  const player = page.locator('[data-ear-player="finder"]'), stop = player.getByRole("button", { name: "Stop", exact: true }), listen = async name => {
    await player.getByRole("button", { name: "Play sound", exact: true }).click();
    const start = page.getByRole("dialog").getByRole("button", { name: /start|continue|understand|listen/i }).first(); await Promise.race([start.click(), stop.waitFor()]);
    await becomes(difference, 6, `${name}: the left ear gets 6 dB more`);
    await button(page, "Raw headphones").click(); await becomes(difference, 0, `${name}: without the EQ both ears are equal`);
    await button(page, "Reference EQ").click(); await becomes(difference, 6, `${name}: and with it again`);
    await stop.click(); await becomes(() => page.evaluate(() => { const data = new Float32Array(1024); window.earMeters[0].getFloatTimeDomainData(data); return Math.max(...data.map(Math.abs)); }), 0, `${name}: Stop leaves nothing`);
  };
  await listen("A test tone");
  await player.getByRole("group", { name: "Sound source" }).getByRole("button", { name: /music/i }).click(); await player.locator(".ear-music button").first().click();
  await page.locator("[role=dialog] input[type=file], dialog[open] input[type=file]").first().setInputFiles(song("Mono Song.wav", 12, 44100, 1)); await button(page, "Use song").first().click();
  await listen("A mono song");
}

/** The bass gain in the sliders of Advanced Tuning, as a number that can be typed over. */
const sliders = page => page.getByRole("button", { name: "Sliders", exact: true }).click();
const gain = (page, band = 0) => page.locator("main .pt-tone-value input").nth(band);
async function setGain(page, db, band = 0) { await sliders(page); await gain(page, band).fill(String(db)); await gain(page, band).press("Enter"); await becomes(async () => Number(await gain(page, band).inputValue()), db, "The typed gain is taken"); }
const seed = (context, key, value) => context.addInitScript(([key, value]) => { if (localStorage.getItem(key) === null) localStorage.setItem(key, value); }, [key, JSON.stringify(value)]);

/** Work in Advanced Tuning stays: with two saved EQs, in two tabs, and after Quick AutoEQ has replaced it. */
async function kept(page) {
  const context = page.context(), eq = (id, name, hz) => ({ id, name, filters: [{ type: "PK", hz, gain: -3, q: 1 }], preamp: -1, headphone: "My Headphone", source: "Fixture", rating: 0, createdAt: 1 });
  await seed(context, "target-lab-library-eqs-v1", [eq("one", "EQ One", 200), eq("two", "EQ Two", 4000)]);
  await open(page, "/preference-tuning");
  const start = async name => { await page.getByRole("button", { name: "Headphones", exact: true }).click(); await page.getByLabel("EQ source").getByRole("button", { name: "Saved EQ", exact: true }).click(); await page.locator("main select").filter({ has: page.locator("option", { hasText: name }) }).selectOption({ label: name }); };
  await start("EQ One"); await setGain(page, 4); await start("EQ Two"); await sliders(page); assert.equal(Number(await gain(page).inputValue()), 0, "Another saved EQ starts without the change");
  await start("EQ One"); await sliders(page); assert.equal(Number(await gain(page).inputValue()), 4, "The change to the first saved EQ is still there");
}
async function tabs(page) {
  await open(page, "/preference-tuning"); const second = await page.context().newPage(); await open(second, "/preference-tuning");
  await setGain(page, 5); await setGain(second, -3, 1); await page.waitForTimeout(700);
  for (const tab of [page, second]) { await tab.reload({ waitUntil: "load" }); await ready(tab); await sliders(tab); }
  await becomes(async () => Number(await gain(page).inputValue()), 5, "The first tab keeps its own tuning"); await becomes(async () => Number(await gain(second, 1).inputValue()), -3, "The second tab keeps its own tuning");
  await second.close();
}
async function replaced(page) {
  const make = async () => { await button(page, "Generate AutoEQ").click(); await button(page, "Download for Equalizer APO").waitFor({ timeout: 60000 }); };
  const go = async (name, path) => { await page.getByRole("link", { name }).first().click(); await page.waitForURL(url => url.pathname === path); await ready(page); };
  await open(page, "/preference-tuning/quick");
  await page.getByLabel("Import a headphone measurement").setInputFiles(curveFile("My Headphone.txt", headphone())); await page.getByLabel("Import target").setInputFiles(curveFile("My Target.txt", target)); await make();
  await go("Advanced Tuning", "/preference-tuning"); await setGain(page, 5);
  await go("Quick AutoEQ", "/preference-tuning/quick"); await page.getByText("Undo there brings them back").waitFor(); await make();
  await go("Advanced Tuning", "/preference-tuning"); await sliders(page); await becomes(async () => Number(await gain(page).inputValue()), 0, "Quick AutoEQ replaced the adjustments");
  await button(page, "Undo").click(); await becomes(async () => Number(await gain(page).inputValue()), 5, "Undo brings the adjustments back, as Quick AutoEQ says");
}

/** Someone who agreed to share: an imported target stays on the device, and with a public one the file arrives even when the research copy cannot be saved. */
async function outage(page) {
  const agreementVersion = /VOTE_DATA_NOTICE_VERSION\s*=\s*["']([^"']+)/.exec(fs.readFileSync(new URL("../../../site/lib/vote-data-notice.ts", import.meta.url), "utf8"))[1]; let copies = 0;
  await page.route("**/api/my-data?view=choices", route => route.fulfill({ json: { syncEnabled: false, submissionsEnabled: true, agreementVersion, agreedAt: Date.now(), sharedAdmin: false, testOnly: false, consentTestOnly: false } }));
  await page.route("**/api/preference-exports", route => { copies++; return route.fulfill({ status: 503, json: { error: "Exports are unavailable." } }); });
  await page.route("**/api/targets?view=list", route => route.fulfill({ json: [{ id: "public", name: "Public Target", creator: "Made up", description: "", curveKind: "original", rating: 1500, status: "approved", headphoneType: "oe", referenceSystem: "Unknown", submissionKind: "target", points: grid.map(hz => [hz, target(hz)]) }] }));
  const generated = async () => { await button(page, "Generate AutoEQ").click(); await button(page, "Download for Equalizer APO").waitFor({ timeout: 60000 }); await page.getByLabel("Making the other EQs").waitFor({ state: "detached", timeout: 60000 }); };
  const download = async () => { const file = await saved(page, () => button(page, "Download for Equalizer APO").click()); assert.ok(readEq(file.bytes.toString("utf8")).filters.length > 0, "The file arrives without the research copy"); };
  await open(page, "/preference-tuning/quick"); await page.getByLabel("Import a headphone measurement").setInputFiles(curveFile("My Headphone.txt", headphone())); await page.getByLabel("Import target").setInputFiles(curveFile("My Target.txt", target));
  await generated(); await download(); await page.getByText("Downloaded on this device.").waitFor(); assert.equal(copies, 0, "An imported target is private: nothing is sent");
  await button(page, "Change").first().click(); await button(page, "Show targets").first().click(); await page.getByRole("option", { name: /Public Target/ }).first().click();
  await generated(); await download(); await page.getByText(/research copy was not saved/i).waitFor(); assert.equal(copies, 1, "With a public target the research copy is tried once");
}

/** The measurement form says when only one of two columns is used, and is empty again after a save. */
async function form(page) {
  const both = { name: "Both Sides.csv", mimeType: "text/csv", buffer: Buffer.from("Frequency (Hz),Left (dB),Right (dB)\n" + grid.map(hz => `${hz.toFixed(3)},${headphone()(hz).toFixed(3)},${headphone(1)(hz).toFixed(3)}`).join("\n")) };
  const zones = () => page.locator(".measurement-drop .drop-zone").evaluateAll(list => list.map(zone => zone.textContent)), attached = () => page.locator(".measurement-drop input").evaluateAll(list => list.reduce((sum, input) => sum + input.files.length, 0));
  await open(page, "/shootout?tab=measurements"); await button(page, "Add measurement").click();
  for (const [name, value] of [["name", "Made Up"], ["device", "Made Up"], ["rig", "711"]]) await page.locator(`input[name=${name}]`).fill(value);
  await page.keyboard.press("Escape"); await page.locator("input[name=leftFile]").setInputFiles(both); await page.locator("input[name=rightFile]").setInputFiles(curveFile("Right Side.txt", headphone(1)));
  await page.getByText("only the left one is used").waitFor(); assert.equal(await attached(), 2);
  await button(page, "Save measurement").click(); await page.locator(".measurement-collection-list").getByText("Made Up").first().waitFor();
  await button(page, "Add measurement").click(); assert.equal(await attached(), 0); assert.doesNotMatch((await zones()).join(" "), /Both Sides|Right Side|only the/, "The next form does not name files that are not attached");
}

/** Guided asks before a new tuning takes the place of a result that is not saved, and can save it first. */
async function restart(page) {
  const bands = [[105, 3], [2200, 0], [7000, 0], [320, 0]].map(([hz, gain]) => ({ hz, gain }));
  await seed(page.context(), "guided-tuning-three-bands-v1", { protocol: "guided-steps-2", baseline: { mode: "stock", name: "Stock headphones", filters: [], preamp: 0, sampleRate: 48000 }, sound: { kind: "noise", seed: 7 }, bands, stage: "result", step: 0, runId: "11111111-0000-4000-8000-000000000000" });
  await open(page, "/preference-tuning/guided"); await button(page, "Start now").click();
  const question = page.getByRole("dialog", { name: "Start a new tuning?" }); await question.waitFor(); assert.equal((await eqs(page)).length, 0);
  await button(question, "Go back").click(); await question.waitFor({ state: "hidden" }); await button(page, "Open saved result").waitFor();
  await button(page, "Start now").click(); await button(question, "Save and start").click(); await question.waitFor({ state: "hidden" });
  await becomes(async () => (await eqs(page)).length, 1, "The result is in My Collection before the new tuning starts");
}

/** With the system's high contrast colors the chosen headphone type and its focus ring can be told from the other one. */
async function contrast(page) {
  await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" });
  for (const path of ["/preference-tuning/quick", "/preference-tuning/guided"]) {
    await open(page, path); if (path.endsWith("guided")) await page.getByRole("button", { name: "Match a target" }).click();
    const chosen = page.locator(".headphone-type-switch button[aria-pressed=true]").first(), other = page.locator(".headphone-type-switch button[aria-pressed=false]").first(); await chosen.waitFor();
    const look = item => item.evaluate(node => { const { backgroundColor, color, outlineStyle, outlineColor, outlineWidth } = getComputedStyle(node); return { backgroundColor, color, outline: outlineStyle !== "none" && parseFloat(outlineWidth) >= 2 && outlineColor }; });
    assert.notEqual((await look(chosen)).backgroundColor, (await look(other)).backgroundColor, `${path}: the chosen type has its own fill`);
    await chosen.focus(); await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab"); const focused = await look(page.locator(":focus"));
    assert.ok(focused.outline && focused.outline !== focused.backgroundColor, `${path}: the focus ring shows on the fill`);
  }
}

/** Every sample request of the library gets the made-up song, in the parts the browser asks for. */
async function madeUpLibrary(page) {
  const { buffer } = song("library.wav");
  await page.route(/\/(api\/listening-audio|__local-listening-pool)\//, route => {
    const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range || ""), start = range ? +range[1] : 0, end = range?.[2] ? Math.min(+range[2], buffer.length - 1) : buffer.length - 1;
    return route.fulfill({ status: range ? 206 : 200, contentType: "audio/wav", headers: { "Accept-Ranges": "bytes", ...(range ? { "Content-Range": `bytes ${start}-${end}/${buffer.length}` } : {}) }, body: buffer.subarray(start, end + 1) });
  });
}
const sounding = page => page.evaluate(() => [...document.querySelectorAll("audio")].some(item => !item.paused && item.currentTime > .1)), started = page => page.evaluate(() => window.started);

/** Music Library: an EQ made there from saved headphones is kept, plays with a library song, and switches off while it plays. */
async function library(page) {
  await madeUpLibrary(page);
  await seed(page.context(), "target-lab-measurements", [{ id: "lib", name: "Library Phones", device: "Library Phones", type: "oe", rig: "Made up", points: grid.map(hz => [hz, headphone()(hz)]), createdAt: 1 }]);
  await open(page, "/music-library"); await button(page, /^Listening EQ/).click();
  await page.locator(".headphone-type-switch button", { hasText: "Over-Ear" }).first().click(); await page.getByLabel("Find your headphone model").fill("Library Phones");
  await page.locator("#listening-eq button", { hasText: "Library Phones" }).first().click(); await page.locator("#library-target").selectOption({ index: 1 });
  await button(page, "Create EQ").click(); await page.getByText("EQ ready").first().waitFor({ timeout: 30000 });
  const [eq] = await eqs(page); assert.ok(eq.filters > 1 && eq.preamp < 0, "The EQ made in the Library is in My Collection"); assert.match(eq.name, /^Library Phones · /);
  await page.locator(".jb-play").first().click(); await becomes(() => sounding(page), true, "The song plays through the EQ");
  const on = page.getByLabel("Enable EQ"); assert.equal(await on.isChecked(), true); await on.click(); assert.equal(await on.isChecked(), false); assert.equal(await sounding(page), true, "Switching the EQ off does not stop the song");
  await page.locator(".jb-play").first().click(); await becomes(() => sounding(page), false, "Pause stops it");
}

/** A/B EQs: Stop while the loudness is still being worked out means that nothing starts afterwards. */
async function stopped(page) {
  await page.addInitScript(() => {
    const Real = window.Worker, waiting = [], { start } = AudioBufferSourceNode.prototype; window.started = 0;
    AudioBufferSourceNode.prototype.start = function (...when) { if (this.context instanceof AudioContext) window.started++; return start.apply(this, when); };
    window.letWorkersGo = () => { window.go = true; waiting.splice(0).forEach(send => send()); return waiting.length; }; window.held = waiting;
    window.Worker = class extends Real { postMessage(...message) { if (window.go) super.postMessage(...message); else waiting.push(() => super.postMessage(...message)); } };
  });
  await madeUpLibrary(page); await seed(page.context(), "target-lab-measurements", [{ id: "made", name: "Made Phones", device: "Made Phones", type: "oe", rig: "Made up", points: grid.map(hz => [hz, headphone()(hz)]), createdAt: 1 }]);
  await open(page, "/eq-compare"); const eq = (gain, name) => ({ name, mimeType: "text/plain", buffer: Buffer.from(`Preamp: -6 dB\nFilter 1: ON PK Fc 1000 Hz Gain ${gain} dB Q 1\n`) });
  await button(page, "Choose headphones").click(); await page.locator("dialog[open] button", { hasText: "Made Phones" }).first().click(); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  for (const [side, gain] of [["A", 5], ["B", -5]]) {
    await button(page, new RegExp(`^Load EQ on ${side}`)).click(); const box = page.locator("dialog[open]").first();
    await box.locator("input[type=file]").first().setInputFiles(eq(gain, `Made ${side}.txt`)); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  }
  const remind = button(page, "I’m ready to listen"); await button(page, "Listen to A").click(); if (await remind.count()) await remind.click();
  await page.waitForFunction(() => window.held.length > 0); await button(page, /^(Stop|Pause)/).first().click();
  await page.evaluate(() => window.letWorkersGo()); await page.waitForTimeout(2500); assert.equal(await started(page), 0, "Nothing starts after Stop");
  await button(page, "Listen to B").click(); await becomes(async () => await started(page) > 0, true, "Listening works again afterwards");
}

/** The hidden comparison of generated EQs, by keyboard: no name shows, a vote needs both sides heard, one press counts once, and the focus is never lost. */
async function hidden(page) {
  await open(page, "/preference-tuning/quick");
  await page.getByLabel("Import a headphone measurement").setInputFiles(curveFile("My Headphone.txt", headphone())); await page.getByLabel("Import target").setInputFiles(curveFile("My Target.txt", target));
  await button(page, "Generate AutoEQ").click(); await button(page, "Download for Equalizer APO").waitFor({ timeout: 60000 }); await page.getByLabel("Making the other EQs").waitFor({ state: "detached", timeout: 60000 });
  await page.getByRole("link", { name: "All fits & export" }).click(); await button(page, /blind$/).first().click();
  const box = page.locator("dialog[open].generated-eq-dialog"), press = async name => { const item = box.getByRole("button", { name, exact: typeof name === "string" }).first(); await item.focus(); await page.keyboard.press("Enter"); };
  const focused = () => page.evaluate(() => document.activeElement === document.body ? "nothing" : document.activeElement?.textContent.trim()), count = async () => Number((await box.locator(".eq-progress").innerText()).match(/(\d+) comparisons?/)[1]);
  await press("Clear selection"); for (const at of [0, 3]) await box.locator("input[type=checkbox]").nth(at).check();
  await press(/^Hide names/); await becomes(focused, "Compare 2 generated EQ results", "Starting moves the focus to the heading");
  await page.route(/\/(api\/listening-audio|__local-listening-pool)\//, route => route.fulfill({ status: 404 }));
  await press(/^Choose music/i); await page.keyboard.press("Escape"); await page.waitForTimeout(300); assert.ok(await box.isVisible(), "Escape in Music closes only Music");
  await press(/^Choose music/i); await button(page, "Use song").first().click(); await press("Get this song ready"); await box.getByText(/could not be loaded/).waitFor(); await becomes(focused, "Get this song ready", "A song that cannot load leaves the focus on the button");
  await press(/^Change music|^Choose music/i); await page.locator("input[type=file][accept*=audio]").last().setInputFiles(song("song.wav")); await button(page, "Use song").first().click();
  await box.getByRole("button", { name: /^Change music. Now: song/ }).waitFor(); await press("Get this song ready"); await becomes(focused, "Play A", "Once the song is ready the focus is on Play");
  assert.doesNotMatch(await box.innerHTML(), /All-Band Fit|\d+ bands/, "No name of an EQ is in the page"); assert.equal(await box.getByRole("button", { name: "Prefer A" }).isDisabled(), true, "Votes wait until both are heard");
  await press("Play A"); await page.waitForTimeout(1500); await press(/^B(?![a-z])/); await box.locator("#generated-vote-help").waitFor({ state: "detached" });
  await press("Prefer A"); await page.keyboard.press("Enter"); await becomes(count, 1, "Two quick presses count once"); assert.match(await focused(), /1 comparison/, "The progress line takes the focus");
  await press(/^End comparison/); await becomes(focused, "No Confirmed Leading Result Within This Set", "The result gets the focus"); assert.match(await box.innerText(), /All-Band Fit/, "The names are shown at the end");
}

const flows = { library, stopped, hidden, quick, guided, advanced, graph, finder, ears, form, restart, contrast, kept, tabs, replaced, outage };
const only = process.argv.slice(2), browser = await launch("--autoplay-policy=no-user-gesture-required");
const queue = Object.entries(flows).filter(([name]) => !only.length || only.includes(name)), failed = [];
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [name, flow] = next, began = Date.now(), context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, serviceWorkers: "block" }), page = await context.newPage(), errors = []; page.setDefaultTimeout(12000);
    page.on("pageerror", error => errors.push(String(error.message || error).slice(0, 200)));
    try { await flow(page); assert.deepEqual(errors, [], "The pages throw nothing"); console.log(`ok   ${name}  ${((Date.now() - began) / 1000).toFixed(1)} s`); }
    catch (error) { failed.push(name); console.error(`FAIL ${name}  ${error.message}\n     page errors: ${JSON.stringify(errors)}`); if (process.env.BROWSER_CHECK_PICTURES) await page.screenshot({ path: `${process.env.BROWSER_CHECK_PICTURES}/${name}.png` }).catch(() => {}); }
    await context.close();
  }
}));
await browser.close();
assert.deepEqual(failed, [], "These flows failed");
