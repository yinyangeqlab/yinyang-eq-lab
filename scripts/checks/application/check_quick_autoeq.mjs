// Quick AutoEQ: the page is used here as a listener uses it, by its buttons and menus, on made-up curves.
import assert from "node:assert/strict";
import { all, mount, text } from "./workflow-harness.mjs";

const FORMAT_KEY = "yinyang-export-format-v1";
const QUICK = "site/app/preference-tuning/quick-autoeq.tsx";

// Made-up headphones, a target that ten filters reach exactly, and three finished EQs.
const grid = Array.from({ length: 200 }, (_, i) => 20 * 1000 ** (i / 199)), bell = (hz, center, db) => db * Math.exp(-(Math.log2(hz / center) ** 2));
const raw = grid.map(hz => [hz, bell(hz, 3000, 6)]), goal = grid.map(hz => [hz, bell(hz, 2500, 8) + bell(hz, 60, 3)]);
const filters = (count, by = 1) => Array.from({ length: count }, (_, i) => ({ type: i ? "PK" : "LSC", hz: Math.round(60 * 150 ** (i / Math.max(1, count - 1))), gain: +(by * [3, -1, 1.5, 0.5][i % 4]).toFixed(2), q: 1.2 }));
const fit = (method, bands, by) => ({ engine: "joint", engineVersion: "made-up", method, bands, priority: "close", filters: filters(bands, by), preamp: -6, peakBoost: 4, rms: 0, sampleRate: 48000 });
const variants = [fit("joint", 10, 1), fit("joint", 20, 1), fit("louder", 20, 0.4)];
const sides = { leftPoints: raw.map(([hz, db]) => [hz, db + bell(hz, 500, 2)]), rightPoints: raw, leftLevelDb: 0.5, rightLevelDb: 0, channelMatchMode: "auto" };

/** The page with its saving part open, and everything it hands on. */
function quick(more = {}, imports = {}, globals = {}) {
  const log = { files: [], saved: [], recorded: [], generated: [] };
  const made = { variants, raw, target: goal, headphones: "Fixture One", targetName: "Fixture Target", about: { headphones: "Fixture One", target: { name: "Fixture Target" }, tool: "Quick AutoEQ" }, match: undefined, fitter: { method: "joint", bands: 20 }, limits: { mainBands: 20, channelBands: 4 }, isSaved: () => "" };
  const props = {
    ranking: { order: [] }, ready: true, headphones: null, targetId: "flat", busy: false, making: false, progress: 0, message: "", replacesEdits: false, sampleRate: 48000, disclosure: "", advancedHref: "/preference-tuning", compare: null, player: null,
    onGenerate: (...choice) => log.generated.push(choice), onChange() {}, onManualPick() {}, onPick() {}, onCompare() {}, onSampleRate() {},
    onSave: (chosen, recorded) => log.saved.push({ chosen, recorded }), onDownload: (file, chosen) => log.recorded.push({ file, chosen }),
    ...more, result: more.result === null ? null : { ...made, ...more.result },
  };
  const page = mount(QUICK, {
    open: ["QuickSave", "OtherFits"], real: ["@/components/eq-export-controls", "@/components/eq-curve-preview"],
    imports: { "@/components/kit": { Segmented: "segmented", Select: "select", Button: "button" }, "@/components/phone-eq-link": { default: "phone-status", OpenInPhoneEq: "open-in-phone-eq", useAndroidShare: () => false }, ...imports },
    globals: {
      Response, Request, crypto,
      navigator: {}, URL: class extends URL { static createObjectURL(blob) { log.files.push({ blob }); return "blob:fixture"; } static revokeObjectURL() {} },
      document: { querySelector: () => null, addEventListener() {}, removeEventListener() {}, body: { append() {} }, createElement: () => ({ click() { log.files.at(-1).name = this.download; }, remove() {} }) },
      ...globals,
    },
    props,
  });
  page.render();
  /** Changes a menu by its label, as a listener does. */
  const choose = (label, value) => { page.find(node => node.type === "label" && text(node).startsWith(label)).props.children.flat().find(node => node?.type === "select").props.onChange({ target: { value } }); page.render(); page.render(); };
  const press = label => { const button = page.button(label); assert.ok(!button.props.disabled, `${label} can be pressed`); button.props.onClick(); page.render(); };
  const files = () => Promise.all(log.files.splice(0).map(async ({ blob, name }) => ({ name, text: await blob.text() })));
  return { page, log, props, choose, press, files };
}
/** The label of the one download button that names the chosen app. */
const main = page => text(page.find(node => node.type === "button" && /^Download (for |EQ TXT)/.test(text(node).trim()))).trim();
const enabled = (page, label) => !page.button(label).props.disabled;
const twoSided = text => /^(?:Channel: L|CH: 0)$/m.test(text) && /^(?:Channel: R|CH: 1)$/m.test(text);
const filterCount = text => (text.match(/^Filter \d+: ON /gm) ?? []).length;
const settle = async page => { for (let i = 0; i < 20; i++) await Promise.resolve(); page.render(); page.render(); };

// 1. The EQ tab opens on Quick AutoEQ, and it is the first EQ page.
{
  const { page } = quick({ result: null }), { SITE_TABS } = page.load("site/lib/site-nav.ts"), tab = SITE_TABS.find(row => row.id === "tune");
  assert.equal(tab.href, "/preference-tuning/quick", "The EQ tab opens on Quick AutoEQ"); assert.equal(tab.items[0].label, "Quick AutoEQ", "Quick AutoEQ is the first EQ page");
}

// 2. Generate waits for headphones, a target and a finished pair of files, and hands over exactly what was chosen.
{
  const { page, log, press } = quick({ result: null }), setup = () => page.find(node => typeof node.type === "function" && node.type.name === "TargetSetup").props;
  assert.equal(setup().pairedUpload, true, "Quick AutoEQ takes a left and a right file as well as one file"); assert.ok(!enabled(page, "Generate AutoEQ"), "Nothing chosen, nothing to generate");
  const measurement = { id: "m", name: "Fixture One", type: "ie", points: raw }, target = { id: "t", name: "Fixture Target", points: goal };
  setup().onChange({ mode: "target", measurement, target }); page.render(); assert.ok(enabled(page, "Generate AutoEQ"), "Headphones and a target are enough");
  setup().onPairPendingChange(true); page.render(); assert.ok(!enabled(page, "Generate AutoEQ"), "An unfinished pair blocks Generate AutoEQ");
  setup().onPairPendingChange(false); page.render(); press("Generate AutoEQ"); assert.deepEqual(log.generated.map(([one, other]) => [one.id, other.id]), [["m", "t"]]);
}

// 3. Every format of the site is offered, and the two download buttons keep the EQ and the Channel Match apart.
{
  const { page, log, choose, press, files } = quick({ result: { match: sides } }), { EXPORT_DESTINATIONS, recordedEqFormat } = page.load("site/lib/platform-eq-export.ts"), { DEFAULT_NAMES } = page.load("site/lib/export-name-settings.ts");
  const offered = all(page.find(node => node.type === "label" && text(node).startsWith("Format")), node => node.type === "option").map(node => node.props.value);
  assert.deepEqual(offered, Object.keys(EXPORT_DESTINATIONS), "Every export format is offered");
  for (const id of ["txt", "equalizerapo", "peace", "easy-effects-json", "easyeffects", "soundsource", "apomac", "qudelix", "phone-eq"]) assert.ok(offered.includes(id), `${id} is a format`);
  for (const format of offered.filter(id => id !== "qudelix")) {
    choose("Format", format); await settle(page); log.saved.length = 0; press(main(page));
    const own = await files(), recorded = log.recorded.splice(0).map(({ file }) => file), eq = [...own, ...recorded];
    assert.equal(eq.length, 1, `${format}: one EQ file`);
    if (own.length) assert.ok(all(page.tree, node => node.type === "@/components/export-name-editor")[0].props.names(DEFAULT_NAMES).includes(own[0].name), `${format}: the file name choices show the name of the file`); assert.equal(log.saved.length, 0, `${format}: a download saves nothing on the site`);
    assert.equal(recorded.length, recordedEqFormat(format, "main") ? 1 : 0, `${format}: a recorded format goes through the editor, which asks for the agreement and keeps the record`);
    press("Keep a copy in My Collection"); assert.equal(log.saved.length, 1, `${format}: a copy is kept when it is asked for`);
    if (recorded.length) assert.equal(log.saved[0].recorded, true, `${format}: a download that is recorded itself needs no second research copy`);
    if (format === "easy-effects-json") assert.equal(JSON.parse(eq[0].text).output["equalizer#0"]["num-bands"], 20);
    else { assert.equal(filterCount(eq[0].text), 20, `${format}: the EQ file holds the EQ`); assert.ok(!twoSided(eq[0].text), `${format}: the EQ file holds the EQ alone`); }
    press("Download Channel Match"); const [match] = await files();
    if (format === "easy-effects-json" || format === "easyeffects") {
      assert.match(match.name, /EasyEffects.*\.json$/);
      assert.equal(JSON.parse(match.text).output["equalizer#0"]["split-channels"], true);
      press("Download EQ + Channel Match (JSON)");
      const [combined] = await files();
      assert.match(combined.name, /EasyEffects.*\.json$/);
      const preset = JSON.parse(combined.text).output;
      assert.deepEqual(preset.plugins_order, ["equalizer#0", "equalizer#1"]);
      assert.equal(preset["equalizer#0"]["num-bands"], 20);
      assert.equal(preset["equalizer#1"]["split-channels"], true);
      assert.equal(log.recorded.length, 0);
      const notes = all(page.tree, node => node.props?.className === "qa-note").map(text);
      assert.ok(notes.some(note => /^Preamp .*, EQ alone$/.test(note)), "The levels of the EQ file say so");
      assert.ok(notes.some(note => /^Loudness change .*, EQ and Channel Match together$/.test(note)), "The combined file has its own level");
    }
    else { assert.ok(twoSided(match.text), `${format}: the Channel Match holds a left and a right side`); assert.ok(filterCount(match.text) <= 20, `${format}: and no Main EQ filters`); }
  }
}

// The page says when the best kind of EQ is missing, but not while the EQs are still being made.
const missing = { result: { variants: variants.map(item => ({ ...item, method: "standard" })) } }, sorry = /All-Band Fit couldn’t be made/;
assert.match(text(quick(missing).page.tree), sorry); assert.doesNotMatch(text(quick({ ...missing, making: true }).page.tree), sorry); assert.doesNotMatch(text(quick().page.tree), sorry);

// 4. The Qudelix files share one choice of EQ and Channel Match, so they wait until every fit is made. A worker makes the choice.
{
  const preset = { channels: [{ preampDb: 0, filters: [{ type: "PK", hz: 1000, gain: 1, q: 1 }] }, { preampDb: 0, filters: [{ type: "PK", hz: 1000, gain: -1, q: 1 }] }] };
  const waiting = quick({ making: true, result: { match: { channelMatchMode: "custom", channelMatchPreset: preset } } }); waiting.choose("Format", "qudelix");
  assert.ok(!enabled(waiting.page, main(waiting.page)) && !enabled(waiting.page, "Download Channel Match"), "The Qudelix files wait for all fits"); assert.match(text(waiting.page.tree), /Choosing the best EQ for your Qudelix/);
  const download = async ({ page, press, files }) => { press(main(page)); press("Download Channel Match"); return files(); };
  const alone = quick({ result: { match: sides } }); alone.choose("Format", "qudelix"); assert.ok(!enabled(alone.page, main(alone.page)), "The Qudelix files wait for the choice");
  await settle(alone.page); const files = await download(alone), [eq, match] = files;
  assert.match(eq.text, /^TYPE: PEQ/); assert.ok(filterCount(eq.text) <= 10 && filterCount(match.text) <= 20, "A Qudelix 5K has 10 filters, and 10 more for each ear"); assert.ok(twoSided(match.text), "The match file holds both sides");

  // The next headphones may have one side only. The chosen format stays, and the button gives the file the menu names.
  alone.props.result = { ...alone.props.result, match: undefined }; alone.page.render(); await settle(alone.page); alone.press(main(alone.page));
  assert.equal(alone.page.find(node => node.type === "select" && all(node, option => option.props?.value === "qudelix").length).props.value, "qudelix"); assert.match((await alone.files())[0].name, /Qudelix-5K/);

  const workers = [], replies = [], self = { postMessage: reply => replies.push(structuredClone(reply)) };
  // The same worker also fits the Channel Match of the other formats. This part follows the Qudelix choice.
  const Worker = class { postMessage(job) { this.job = structuredClone(job); this.settings = this.job.settings; if (this.settings) workers.push(this); } terminate() { this.stopped = true; } };
  const timers = new Map(), clock = { setTimeout: (run, ms) => { timers.set(timers.size + 1, { run, ms }); return timers.size; }, clearTimeout: id => { if (timers.has(id)) timers.get(id).stopped = true; } };
  const done = quick({ result: { match: sides } }, {}, { Worker, self, ...clock }); done.page.load("site/lib/qudelix.worker.ts");
  const answer = async worker => { self.onmessage({ data: worker.job }); assert.equal(replies[0].started, true, "The worker says first that it runs"); for (const data of replies.splice(0)) worker.onmessage({ data }); await settle(done.page); };
  done.choose("Format", "qudelix"); for (const model of ["5k-plus", "5k", "5k-plus"]) done.choose("Model", model);
  assert.deepEqual(workers.map(worker => [worker.settings.model, !!worker.stopped]), [["5k", true], ["5k-plus", true], ["5k", true], ["5k-plus", false]], "A new choice stops the one before");
  await answer(workers[0]); assert.ok(!enabled(done.page, main(done.page)), "A late answer for the other model is not used");
  await answer(workers[3]); await answer(workers[2]); assert.ok(enabled(done.page, main(done.page)), "A late answer cannot take away the right one"); assert.match((await download(done))[0].name, /5K-Plus/i);
  done.choose("Model", "5k"); assert.ok(!enabled(done.page, main(done.page)), "Files for the other model are not offered while the new ones are made");
  await answer(workers[4]); assert.deepEqual(await download(done), files, "The worker chooses the same files as the page");
  assert.ok(done.log.saved.every(({ chosen }) => variants.some(({ method, bands }) => method === chosen.method && bands === chosen.bands)));

  // A worker whose file never arrives is given up, and the page makes the choice. One that has started may take its time.
  const limits = () => [...timers.values()].filter(timer => !timer.stopped);
  for (const timer of timers.values()) timer.stopped = true;
  done.choose("Model", "5k-plus"); const [limit] = limits(); assert.equal(limits().length, 1); assert.ok(limit.ms >= 10_000, "A slow connection has time to load the worker");
  workers[5].onmessage({ data: { started: true } }); assert.equal(limits().length, 0, "Once the worker runs, nothing stops its calculation"); assert.ok(!workers[5].stopped && !enabled(done.page, main(done.page)));
  done.choose("Model", "5k"); assert.ok(!enabled(done.page, main(done.page))); limits()[0].run(); await settle(done.page);
  assert.ok(workers[6].stopped, "The silent worker is stopped"); assert.deepEqual(await download(done), files, "The page makes the same files itself");
}

// The next result starts with the format chosen last, and so does the next visit. A Qudelix owner never gets the files of another app by default.
{
  const made = quick({ result: { match: sides } }), { page, props, press, files } = made, result = props.result, menu = (page, value) => page.find(node => node.type === "select" && all(node, option => option.props?.value === value).length).props.value, format = page => menu(page, "qudelix");
  assert.deepEqual([format(page), main(page), page.storage.has(FORMAT_KEY)], ["equalizerapo", "Download for Equalizer APO", false], "The first visit starts with Equalizer APO, and nothing is remembered before a choice");
  made.choose("Format", "qudelix"); made.choose("Model", "5k-plus"); await settle(page); assert.equal(main(page), "Download for Qudelix 5K Plus"); press(main(page)); assert.match((await files())[0].name, /Qudelix-5K-Plus/i);
  props.result = null; page.render(); page.render(); props.result = { ...result, headphones: "Fixture Two" }; page.render(); await settle(page);
  assert.deepEqual([format(page), menu(page, "5k-plus"), main(page)], ["qudelix", "5k-plus", "Download for Qudelix 5K Plus"], "The next headphones keep the format and the model"); press(main(page)); assert.match((await files())[0].name, /Qudelix-5K-Plus/i, "The file is the one the menu names");
  const later = async stored => { const next = quick({ result: { match: sides } }, {}, { localStorage: { getItem: key => key === FORMAT_KEY ? stored : null, setItem() { throw Error("quota"); }, removeItem() {} } }); await settle(next.page); return next; };
  const back = await later(page.storage.get(FORMAT_KEY)); assert.deepEqual([format(back.page), main(back.page)], ["qudelix", "Download for Qudelix 5K Plus"], "A later visit too"); back.press(main(back.page)); assert.match((await back.files())[0].name, /Qudelix-5K-Plus/i);
  const away = await later('{"destination":"peace","model":"5k-plus"}'); assert.equal(main(away.page), "Download for Peace"); away.choose("Format", "qudelix"); assert.equal(main(away.page), "Download for Qudelix 5K Plus", "Another app in between does not forget the model");
  for (const broken of ["{", "null", '{"destination":"constructor"}', '{"destination":7}']) assert.equal(format((await later(broken)).page), "equalizerapo", `${broken} is not a format`);
  // Without storage the choice lasts as long as the page.
  const blocked = await later(null); blocked.choose("Format", "peace"); assert.equal(main(blocked.page), "Download for Peace"); const kept = blocked.props.result; blocked.props.result = null; blocked.page.render(); blocked.page.render(); blocked.props.result = kept; blocked.page.render(); await settle(blocked.page); assert.equal(format(blocked.page), "peace");
}

// A copy on the site is only offered: after a download, or from the start for the two apps that load their EQ from it.
{
  const KEEP = "Keep a copy in My Collection", { page, log, props, press, choose } = quick(), offers = () => all(page.tree, node => node.props?.className === "qa-keep").length;
  assert.equal(offers(), 0, "Nothing is offered before the download"); press(main(page)); assert.equal(offers(), 1); assert.match(text(page.tree), /Want to find this EQ here later\?/); assert.equal(log.saved.length, 0);
  choose("Format", "peace"); assert.equal(offers(), 1, "Another format of the same EQ does not take the offer away"); press(KEEP); assert.equal(log.saved.length, 1);
  props.result = { ...props.result, isSaved: () => "Fixture copy" }; page.render(); assert.equal(offers(), 0); assert.match(text(page.tree), /Kept in My Collection as Fixture copy/); press(main(page)); assert.equal(offers(), 0, "An EQ that is kept already is not offered again");
  for (const format of ["qudelix", "phone-eq"]) { const app = quick(); app.choose("Format", format); await settle(app.page); assert.match(text(app.page.tree), /can load this EQ from your copy on this site/); app.press(KEEP); assert.equal(app.log.saved.length, 1, `${format}: a copy needs no download`); }
}

// 5. Without a left and a right measurement there is no Channel Match, and the page says what to do.
{
  const { page } = quick(); assert.ok(!enabled(page, "Download Channel Match")); assert.match(text(page.tree), /Channel Match needs a left and a right measurement/);
  assert.equal(all(page.tree, node => /channel-match-options/.test(String(node.type)) || node.props?.name === "The Channel Match fits").length, 0, "Quick AutoEQ stays automatic and has no Advanced ranking picker");
}

// 6. Louder keeps its place while it is being made, so the buttons below stay still.
{
  const aim = page => all(page.tree, node => node.type === "segmented" && node.props.label === "Aim for"), louder = page => aim(page)[0].props.options.find(option => option.value === "louder");
  const making = quick({ making: true, result: { variants: variants.slice(1, 2) } }).page; assert.equal(aim(making).length, 1); assert.equal(louder(making).disabled, true);
  const choices = [], compared = [];
  const ready = quick({ onCompare: () => compared.push(true), onManualPick: key => choices.push(key) }).page; assert.equal(aim(ready).length, 1); assert.equal(louder(ready).disabled, false);
  const previews = all(ready.tree, node => node.props?.className === "pt-btn qa-listen");
  assert.equal(previews.length, variants.length - 1);
  for (const preview of previews) {
    preview.props.onClick();
    ready.render();
    const dialog = ready.find(node => node.props?.quick && node.props?.variants);
    assert.equal(dialog.props.variants.length, 2);
    assert.notEqual(dialog.props.variants[0].method + dialog.props.variants[0].bands, dialog.props.variants[1].method + dialog.props.variants[1].bands);
    dialog.props.onClose();
    ready.render();
  }
  assert.equal(compared.length, previews.length);
  assert.deepEqual(choices, [], "Listening alone never selects a different fit");
}
{
  const picked = [], { page, props, press, choose } = quick({ onManualPick: key => { picked.push(key); props.pick = key; } }), dialog = () => all(page.tree, node => node.props?.quick && node.props?.variants)[0]?.props;
  const aim = () => page.find(node => node.type === "segmented" && node.props.label === "Aim for").props.value, take = index => { dialog().onChoose(dialog().variants[index]); page.render(); page.render(); };
  press("Listen to Closest match and Louder"); take(1); assert.equal(aim(), "louder"); assert.match(picked.at(-1), /^louder:/);
  press("Listen to Closest match and Louder"); take(0); assert.deepEqual([picked.at(-1), aim()], [undefined, "close"], "The closest match is the best fit, not a pick of one's own"); assert.doesNotMatch(text(page.tree), /Your pick|Back to best fit/);
  const row = name => page.find(node => node.type === "button" && node.props["aria-pressed"] !== undefined && text(node).includes(name)).props;
  row("Best Main EQ").onClick(); assert.equal(picked.at(-1), undefined, "Nor is the best fit in the list");
  // A 5K Plus may start from another fit, so the best Main EQ is a choice of its own there.
  choose("Format", "qudelix"); choose("Model", "5k-plus"); row("Best Main EQ").onClick(); assert.match(picked.at(-1), /^joint:/);
  page.render(); press("Listen to Closest match and Louder"); take(0); assert.equal(picked.at(-1), undefined, "Aim for means the best fit for every device");

  // Another tab takes the headphones away while the window is open. The next result starts without it.
  press("Listen to Closest match and Louder"); assert.ok(dialog()); const { result } = props;
  props.result = null; page.render(); page.render(); props.result = { ...result, headphones: "Fixture Two" }; page.render(); page.render(); assert.equal(dialog(), undefined, "The window of the last result stays closed");
}

// 7. The page shares one editor with Advanced Tuning, so music and the result carry over.
{
  const props = { pathname: "/preference-tuning/quick" }, session = mount("site/components/tuning-session.tsx", { props, imports: { "next/dynamic": { default: () => "tuning-editor" } } });
  const editor = () => { session.render(); return session.find(node => node.type === "tuning-editor").props; };
  assert.deepEqual([editor().visible, editor().quick], [true, true]); props.pathname = "/preference-tuning"; assert.deepEqual([editor().visible, editor().quick], [true, false]);
  props.pathname = "/listen"; assert.deepEqual([editor().visible, editor().quick], [false, false], "The editor stays while other pages are open");
}

// 8. Quick listening has one EQ switch, and off also takes the channel correction away. In Advanced Tuning the correction has its own switch.
const headphones = { id: "pair", name: "Fixture One", device: "Fixture One", type: "ie", rig: "Synthetic", fit: "", notes: "", source: "fixture", origin: "upload", points: raw, ...sides, createdAt: 1 };
const editor = async props => {
  const saved = new Map([["target-lab-measurements", JSON.stringify([headphones])], ["target-lab-active-measurement", headphones.id]]);
  const page = mount("site/app/preference-tuning/editor.tsx", { props, imports: { "@/lib/music-catalog": { listeningPool: [] }, "@/components/eq-export-controls": { default: "export-controls", channelMatchSource: () => "" } }, globals: { crypto, localStorage: { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key) }, fetch: async () => ({ ok: true, json: async () => [] }) } });
  await settle(page); return page;
};
{
  const page = await editor({ quick: true, visible: true }), listening = () => page.find(node => typeof node.type === "function" && node.type.name === "QuickAutoEq").props.compare;
  const switches = () => all(listening(), node => node.props.role === "switch"); assert.equal(switches().length, 1, "Quick listening has one EQ toggle"); assert.equal(switches()[0].props["aria-checked"], true);
  switches()[0].props.onClick(); page.render(); assert.equal(switches()[0].props["aria-checked"], false); assert.match(text(listening()), /EQ is off\. You.re hearing the original sound\./, "Quick EQ off also bypasses channel correction");
  switches()[0].props.onClick(); page.render(); assert.equal(switches()[0].props["aria-checked"], true);
}
{
  const page = await editor({ quick: false, visible: true }), options = () => page.find(node => node.props?.name === "The Channel Match fits").props.props, controls = () => page.find(node => node.type === "export-controls").props;
  const eq = page.find(node => node.props?.role === "switch" && node.props["aria-label"] === "EQ"); eq.props.onClick(); page.render(); assert.match(text(page.tree), /EQ is off\. Channel match is on\./);
  page.find(node => node.props?.["data-tab"] === "export").props.onClick(); page.render(); assert.equal(options().priority, "recommended");
  options().onChange("lowestPeak"); page.render(); assert.deepEqual([options().priority, controls().matchPriority], ["lowestPeak", "lowestPeak"], "The chosen Channel Match fit is the one that is downloaded");
}

// 9. The Channel Match fits are compared when opened, and each choice gives its own file.
{
  const options = mount("site/components/channel-match-options.tsx", { props: { match: sides, bands: 4, priority: "recommended", sampleRate: 48000, onChange() {} } }), { CHANNEL_MATCH_PRIORITIES } = options.load("site/lib/channel-match-ranking.ts");
  assert.match(text(options.tree), /^Compare Channel Match fits/); assert.equal(all(options.tree, node => node.type === "option").length, 0, "Nothing is worked out while it is closed");
  options.tree.props.onToggle({ currentTarget: { open: true } }); options.render(); assert.deepEqual(all(options.tree, node => node.type === "option").map(node => node.props.value), Object.keys(CHANNEL_MATCH_PRIORITIES));
}

// 10. A left and a right file keep both sides and their relative levels, and the EQ is fitted to their average.
{
  const { page } = quick({ result: null }), { pairedMeasurement } = page.load("site/lib/file-measurement.ts"), { at } = page.load("site/lib/channel-balance.ts");
  const side = (name, level) => ({ name, points: grid.map(hz => [hz, level + bell(hz, 3000, level)]) }), pair = pairedMeasurement(side("Fixture L.txt", 4), side("Fixture R.txt", 1), "ie", "pair");
  assert.ok(Math.abs(pair.leftLevelDb - pair.rightLevelDb - at(side("", 4).points, 1000) + at(side("", 1).points, 1000)) < 1e-9, "The difference in level between the sides is kept");
  const from1k = points => at(points, 3000) - at(points, 1000); assert.ok(Math.abs(from1k(pair.leftPoints) - from1k(side("", 4).points)) < 1e-6 && Math.abs(from1k(pair.rightPoints) - from1k(side("", 1).points)) < 1e-6);
  assert.ok(from1k(pair.points) > from1k(pair.rightPoints) && from1k(pair.points) < from1k(pair.leftPoints), "The fitted curve lies between the two sides");
}

// 11. PhoneEQ receives text through Android's share list. The button is there only where that works.
{
  const eq = { name: "Fixture EQ", filters: filters(3), preamp: -6 }, shared = [], path = "site/components/phone-eq-link.tsx", open = navigator => mount(path, { name: "OpenInPhoneEq", props: { eq }, globals: { navigator } });
  assert.equal(open({ userAgent: "Linux", share() {} }).tree, null); assert.equal(open({ userAgent: "Android" }).tree, null, "No share list, no button");
  const page = open({ userAgent: "Android", share: async data => shared.push(data) }), { phoneEqText } = page.load("site/lib/phone-eq-text.ts"); page.button("Open in PhoneEQ").props.onClick(); await Promise.resolve();
  assert.deepEqual(shared.map(({ title, text }) => [title, text]), [["Fixture EQ", phoneEqText(eq)]]); assert.equal(filterCount(shared[0].text), 3);
}

// 12. A linked YYEQ 5K never counts as a linked PhoneEQ, and a paused phone or a paused Sync does not count at all.
{
  const status = async (app, reply) => { const page = mount("site/components/phone-eq-link.tsx", { props: { app, saved: true }, globals: { navigator: { userAgent: "Linux" }, fetch: async () => ({ ok: true, json: async () => reply }) } }); await settle(page); return text(page.tree); };
  const phone = (app, active = true) => ({ app, active, name: "Fixture phone", browser: "Laptop" });
  assert.match(await status("phone-eq", { syncing: true, linked: [phone("phone-eq")] }), /PhoneEQ is linked on Fixture phone/); assert.match(await status("qudelix", { syncing: true, linked: [phone("qudelix")] }), /YYEQ 5K is linked on Fixture phone/);
  for (const reply of [{ syncing: true, linked: [phone("qudelix")] }, { syncing: true, linked: [phone("phone-eq", false)] }, { syncing: false, linked: [phone("phone-eq")] }]) assert.doesNotMatch(await status("phone-eq", reply), /is linked/);
}

// 13. The list of phones reads one account's rows, changes nothing and hands out no link credential. check_sync_recovery.mjs runs it against a real database.
{
  const queries = [], row = { challenge: "secret-challenge", access_hash: "secret-access", session_hash: "secret-session", app: "phone-eq", name: "Fixture phone", linked_at: 1, browser: "Laptop", reachable: 1 };
  const DB = { prepare: sql => ({ bind: (...values) => { queries.push({ sql, values }); return { all: async () => ({ results: [row] }), first: async () => ({ enabled: 1 }) }; } }) };
  const { page } = quick({ result: null }, { "cloudflare:workers": { env: { DB } }, "@/lib/account-sync-identity": { accountSyncIdentity: async () => ({ subject_id: "listener-1", deviceId: "device-1", deviceSyncEnabled: true }) }, "@/lib/account-sync-permission": { accountSyncPermission: async () => ({ enabled: true }) } });
  const reply = await page.load("site/app/api/companion/grants/route.ts").GET(new Request("https://fixture.test/api/companion/grants")), body = await reply.text();
  assert.equal(reply.status, 200); assert.equal(JSON.parse(body).linked[0].name, "Fixture phone"); assert.doesNotMatch(body, /secret/, "No link credential leaves the server");
  assert.ok(queries.length && queries.every(({ sql, values }) => /^\s*SELECT/i.test(sql) && values.includes("listener-1")), "Looking for a phone reads one account and changes nothing");
}
console.log("PASS Quick AutoEQ: default EQ page, a download button that names its app, the last format remembered, a copy only when asked for, choices before Generate, every format, separate EQ and Channel Match downloads, recorded downloads, Qudelix files after all fits, one shared editor, the EQ switch, Channel Match choices, left and right files, PhoneEQ text and the private phone list.");
