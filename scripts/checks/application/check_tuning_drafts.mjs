// Advanced Tuning keeps the listener's work: for each saved EQ, in each browser tab and while typing. It also says why a
// generation stopped, doesn't save the same EQ twice, opens with damaged saved headphones, and hands over a file before its research copy.
// Two tabs keep each other's headphones and snapshots, and an EQ made for one target is never shown for another. Made-up curves only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { all, mount, text } from "./workflow-harness.mjs";

const store = () => { const rows = new Map(); return { rows, getItem: key => rows.get(key) ?? null, setItem: (key, value) => { rows.set(key, String(value)); }, removeItem: key => { rows.delete(key); } }; };
const points = Array.from({ length: 200 }, (_, i) => { const hz = 20 * 1000 ** (i / 199); return [hz, 4 * Math.exp(-(Math.log2(hz / 3000) ** 2))]; });
const headphones = { id: "made-up", name: "Fixture One", device: "Fixture One", type: "ie", rig: "Synthetic", fit: "", notes: "", source: "fixture", origin: "upload", points, createdAt: 1 };
const goal = { id: "goal", name: "Goal", creator: "Made up", points: points.map(([hz, db]) => [hz, db / 2]) };
const COLLECTION = "target-lab-library-eqs-v1", TARGET_DRAFT = "personal-tuning-v1", MODE_DRAFT = "yinyang-personal-sound-drafts-v1";
const savedEq = (id, name, hz) => ({ id, name, source: "Fixture", filters: [{ type: "PK", hz, gain: -3, q: 1 }], preamp: -1.5, createdAt: 1 });
const settle = async page => { for (let i = 0; i < 20; i++) await Promise.resolve(); page.render(); page.render(); };
class Field { constructor(type = "text") { this.type = type; } closest() { return null; } }
class TextArea extends Field {}

/** One browser. Every tab has its own session storage. A made generation waits in `jobs`. */
function browser({ imports = {}, globals = {} } = {}) {
  const local = store(), jobs = [], shared = [];
  const open = async (session, quick = false, props = { visible: true, quick }) => {
    const page = mount("site/app/preference-tuning/editor.tsx", {
      props, open: ["AxisField"],
      imports: {
        "@/lib/music-catalog": { listeningPool: [] },
        "@/lib/eq-candidates": { generateEqCandidates: (_raw, _curve, signal) => new Promise((resolve, reject) => { jobs.push({ resolve, signal }); signal.addEventListener("abort", () => reject(new DOMException("Cancelled", "AbortError"))); }) },
        "./saved-eq-sharing": { useSavedEqSharing: () => ({ dialog: null, share: async record => { shared.push(record); } }) },
        ...imports,
      },
      globals: { crypto, localStorage: local, sessionStorage: session, Element: Field, HTMLElement: Field, HTMLInputElement: Field, HTMLTextAreaElement: TextArea, fetch: async () => ({ ok: true, json: async () => [] }), ...globals },
    });
    await settle(page); return page;
  };
  return { local, jobs, shared, open };
}
const part = (page, id) => { page.find(node => node.props?.["data-tab"] === id).props.onClick(); page.render(); };
const slider = (page, name) => { part(page, "sliders"); return page.find(node => node.type === "input" && node.props.type === "range" && node.props["aria-label"] === `${name} gain`).props; };
const gain = (page, name) => slider(page, name).value;
const set = (page, name, value) => { slider(page, name).onChange({ target: { value: String(value) } }); page.render(); };
const setup = page => page.find(node => node.type === "@/components/sound-setup").props;
const press = (page, key, target = new Field("range"), more = {}) => {
  let taken = false; const event = { key, code: `Key${key.toUpperCase()}`, ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, target, preventDefault() { taken = true; }, stopPropagation() {}, ...more };
  for (const listener of page.events.get("keydown") ?? []) listener(event);
  page.render(); return taken;
};

// 1. Each saved EQ keeps its adjustments, also those beyond the normal range, while the page is open.
{
  const { local, open } = browser(); local.setItem(COLLECTION, JSON.stringify([savedEq("one", "EQ One", 200), savedEq("two", "EQ Two", 4000)]));
  const page = await open(store()); setup(page).onMode("saved"); page.render();
  const choose = id => { setup(page).onPreset(id); page.render(); }, range = () => { part(page, "sliders"); return all(page.find(node => node.props?.className === "pt-range-toggle"), node => node.type === "input")[0].props; };
  choose("one"); range().onChange(); page.render(); set(page, "Bass", 17); choose("two"); assert.equal(gain(page, "Bass"), 0, "a saved EQ not adjusted yet starts at zero");
  range().onChange(); page.render(); assert.equal(range().checked, false); set(page, "Bass", -2);
  choose("one"); assert.equal(gain(page, "Bass"), 17, "the first EQ has its adjustments again"); assert.equal(range().checked, true, "with the range they need"); choose("two"); assert.equal(gain(page, "Bass"), -2);
  setup(page).onMode("stock"); page.render(); assert.equal(gain(page, "Bass"), 0); setup(page).onMode("saved"); page.render(); choose("one"); assert.equal(gain(page, "Bass"), 17, "also after another starting sound");
  page.unmount();
}

// 2. Two tabs, both edited, both reloaded: each has its own tuning. A new tab opens the latest one.
{
  const { open } = browser(), sessions = [store(), store()], tabs = [await open(sessions[0]), await open(sessions[1])];
  set(tabs[0], "Sub", 5); set(tabs[1], "Bass", -3); tabs.forEach(tab => tab.unmount());
  const again = [await open(sessions[0]), await open(sessions[1])];
  assert.deepEqual(again.map(tab => [gain(tab, "Sub"), gain(tab, "Bass")]), [[5, 0], [0, -3]]);
  const fresh = await open(store()); assert.deepEqual([gain(fresh, "Sub"), gain(fresh, "Bass")], [0, -3], "reloading the older tab does not make it the latest");
  for (const tab of [...again, fresh]) tab.unmount();
}

// 3. A draft that Sync, an import or My Data put there wins over what a tab kept, in every tab.
{
  const local = store(), tabs = [store(), store()], { registerHooks } = await import("node:module");
  registerHooks({ resolve: (id, context, next) => next(id.startsWith("@/") ? new URL(`../../../site/${id.slice(2)}.ts`, import.meta.url).href : /^\.\.?\/[^.]+$/.test(id) ? `${id}.ts` : id, context) });
  const { keepDraft, readDraft } = await import("../../../site/lib/tuning-draft.ts"), { DRAFT_SESSION_KEY, forgetTab } = await import("../../../site/lib/tab-memory.ts");
  const { isSiteBrowserKey, replaceSyncStorage, SYNC_KEYS } = await import("../../../site/lib/browser-sync.mjs");
  const inTab = (session, storage = local) => { Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true }); Object.defineProperty(globalThis, "sessionStorage", { value: session, configurable: true }); };
  inTab(tabs[0]); assert.equal(readDraft(TARGET_DRAFT), null); keepDraft(TARGET_DRAFT, "a"); inTab(tabs[1]); keepDraft(TARGET_DRAFT, "b");
  inTab(tabs[0]); assert.equal(readDraft(TARGET_DRAFT), "a"); keepDraft(TARGET_DRAFT, "a"); assert.equal(local.getItem(TARGET_DRAFT), "b", "Sync and My Data read the latest edit");
  local.setItem(TARGET_DRAFT, "from another device"); for (const tab of tabs) { inTab(tab); assert.equal(readDraft(TARGET_DRAFT), "from another device"); }
  keepDraft(TARGET_DRAFT, "c"); inTab(tabs[0]); assert.equal(readDraft(TARGET_DRAFT), "c", "an outdated copy stays outdated after the next edit");
  local.removeItem(TARGET_DRAFT); inTab(tabs[1]); assert.equal(readDraft(TARGET_DRAFT), null, "a deleted draft does not come back");
  keepDraft(MODE_DRAFT, "d"); assert.throws(() => { inTab(tabs[1], { ...local, setItem() { throw Error("Full"); } }); keepDraft(MODE_DRAFT, "e"); }, /Full/); inTab(tabs[1]); assert.equal(readDraft(MODE_DRAFT), "e", "a full browser still keeps the draft in the tab");
  tabs[1].setItem(DRAFT_SESSION_KEY, "{broken"); assert.equal(readDraft(MODE_DRAFT), "d");
  for (const key of [...local.rows.keys(), DRAFT_SESSION_KEY]) assert.ok(isSiteBrowserKey(key), `${key} is erased with this browser's data`);
  assert.deepEqual([...local.rows.keys()].filter(key => SYNC_KEYS.includes(key)), [], "the notes about drafts are not synced");
  // The same for a tab that was away and could not be told to forget its copy. The others were told, or never had one.
  for (const [name, replace, left] of [
    ["erased", storage => { for (const key of [...storage.rows.keys()]) if (isSiteBrowserKey(key)) storage.removeItem(key); }, null],
    ["linked", storage => replaceSyncStorage(storage, { version: 1, values: { "target-lab-voter": "11111111-1111-4111-8111-111111111111", [TARGET_DRAFT]: "{\"linked\":1}" } }), "{\"linked\":1}"],
  ]) for (const before of [null, "from before the notes"]) {
    const kept = store(), away = store(); Object.defineProperty(kept, "length", { get: () => kept.rows.size }); kept.key = i => [...kept.rows.keys()][i] ?? null;
    if (before) kept.setItem(TARGET_DRAFT, before);
    inTab(away, kept); keepDraft(TARGET_DRAFT, "old"); assert.equal(readDraft(TARGET_DRAFT), "old"); replace(kept); assert.equal(readDraft(TARGET_DRAFT), left, `${name}: the old copy stays gone`);
    inTab(store(), kept); keepDraft(TARGET_DRAFT, "new"); inTab(away, kept); assert.equal(readDraft(TARGET_DRAFT), "new", `${name}: also after the next edit in another tab`);
    keepDraft(TARGET_DRAFT, "newer"); assert.equal(readDraft(TARGET_DRAFT), "newer");
  }
  inTab(tabs[0]); forgetTab(); assert.equal(tabs[0].rows.size, 0); keepDraft(TARGET_DRAFT, "late"); assert.equal(tabs[0].rows.size, 0, "a page that is closing keeps nothing");
  delete globalThis.localStorage; delete globalThis.sessionStorage;
}

// 4. Undo keys work on the EQ, but not while a number or text is typed, and not in Quick AutoEQ, which has no Undo.
{
  const { local, open } = browser(), session = store(), page = await open(session); set(page, "Bass", 4);
  for (const type of ["number", "text", "search", "url"]) for (const [key, more] of [["z"], ["Z", { shiftKey: true }], ["y"]]) assert.equal(press(page, key, new Field(type), more), false, `${key} in a ${type} box belongs to the browser`);
  assert.equal(gain(page, "Bass"), 4); assert.ok(press(page, "z")); assert.equal(gain(page, "Bass"), 0); assert.ok(press(page, "y")); assert.equal(gain(page, "Bass"), 4); page.unmount();
  local.setItem("target-lab-measurements", JSON.stringify([headphones]));
  const quick = await open(session, true); quick.find(node => node.type?.name === "QuickAutoEq").props.onGenerate(headphones, goal); await settle(quick);
  const draft = local.getItem(TARGET_DRAFT); assert.equal(press(quick, "z"), false); assert.equal(press(quick, "y"), false); assert.equal(local.getItem(TARGET_DRAFT), draft); quick.unmount();
}

// 5. The graph's numbers wait for the whole number: Enter or leaving the field applies it, Escape drops it, a step applies at once.
{
  const { local, open } = browser(), page = await open(store());
  // The panel loads when it is opened, so it is drawn here with what the page gives it.
  const shownPanel = () => page.find(node => node.type === "@/components/load-part" && node.props.name === "Graph display").props.props;
  const given = { ...shownPanel() }, panel = mount("site/app/preference-tuning/graph-panels.tsx", { name: "GraphDisplay", props: given, open: ["AxisField"] });
  const input = label => { Object.assign(given, shownPanel()); panel.render(); return all(panel.find(node => node.type?.name === "AxisField" && node.props.label === label), node => node.type === "input")[0].props; }, axis = () => JSON.parse(local.getItem("preference-tuning-axis-v1"));
  const field = label => { const node = { type: "number", value: String(input(label).defaultValue), get valueAsNumber() { return this.value === "" ? NaN : Number(this.value); }, select() {} }; return node; };
  const type = (label, digits) => { const node = field(label); node.value = ""; for (const digit of digits) { node.value += digit; input(label).onChange({ currentTarget: node, target: node, nativeEvent: { inputType: "insertText" } }); page.render(); } return node; };
  const key = (label, node, name) => { let kept = true; input(label).onKeyDown({ key: name, currentTarget: node, preventDefault() {}, stopPropagation() { kept = false; } }); page.render(); return kept; };
  const before = axis().freqMax, end = type("Frequency end", "5000"); assert.equal(end.value, "5000"); assert.equal(axis().freqMax, before, "nothing is applied while typing"); key("Frequency end", end, "Enter"); assert.equal(axis().freqMax, 5000);
  const start = type("Frequency start", "100"); input("Frequency start").onBlur({ currentTarget: start }); page.render(); assert.equal(axis().freqMin, 100);
  const width = type("Width", "5"); key("Width", width, "Enter"); assert.equal(axis().width, 65, "a finished number is kept in range");
  const height = type("Height · 0 = auto", "300"); assert.equal(key("Height · 0 = auto", height, "Escape"), false, "Escape drops the typing and leaves the panel open"); assert.equal(height.value, "0"); assert.equal(key("Height · 0 = auto", height, "Escape"), true, "the next Escape closes the panel"); assert.equal(axis().height, 0);
  for (const [value, inputType] of [["70", undefined], ["71", "insertReplacementText"]]) { const step = field("Width"); step.value = value; input("Width").onChange({ currentTarget: step, target: step, nativeEvent: { inputType } }); page.render(); assert.equal(axis().width, Number(value), "a step applies at once"); }
  const empty = field("Width"); empty.value = ""; input("Width").onBlur({ currentTarget: empty }); assert.equal(empty.value, "71", "an empty field keeps the last number"); page.unmount();
}

// 6. A changed sound stops the generation and says so. The next generation takes the message away.
const variant = (bands, sampleRate = 48000) => ({ method: "standard", bands, sampleRate, priority: "close", engine: "joint", engineVersion: "fixture", filters: [{ type: "PK", hz: 1000 + bands, gain: -2, q: 1 }], preamp: -1.5, rms: 0, peakBoost: 0 });
const notices = page => all(page.tree, node => node.props?.className === "pt-message" && node.props.role === "status").map(text).join(" ");
{
  const { local, jobs, shared, open } = browser(); local.setItem("target-lab-measurements", JSON.stringify([headphones])); local.setItem("target-lab-active-measurement", headphones.id);
  const page = await open(store()); part(page, "export"); page.button("Generate My EQ").props.onClick(); await settle(page); assert.equal(notices(page), "");
  set(page, "Bass", 2); await settle(page); assert.ok(jobs[0].signal.aborted); assert.match(notices(page), /Stopped because the sound changed\. Generate again for the new sound\./);
  page.button("Generate My EQ").props.onClick(); await settle(page); assert.doesNotMatch(notices(page), /Stopped/); jobs[1].resolve([variant(10), variant(20)]); await settle(page); assert.equal(notices(page), "", "a finished generation was not stopped");

  // 7. The same EQ is saved once, also after a reload. Another fit or sample rate is another EQ.
  const results = () => page.find(node => node.type === "@/components/eq-candidate-results").props, names = () => JSON.parse(local.getItem(COLLECTION) ?? "[]");
  const save = fit => { results().onSave(fit); page.render(); return text(results().savedNote(fit)); };
  assert.match(save(variant(10)), /^Kept in My Collection as/); assert.match(save(variant(20)), /^Kept in My Collection as/); assert.match(save(variant(10)), /^Already in My Collection as Fixture One/); assert.equal(names().length, 2, "A, B, then A again");
  assert.match(save(variant(10, 96000)), /^Kept in My Collection as/); assert.equal(names().length, 3); assert.equal(shared.length, 3, "no second research copy"); page.unmount();
  const later = await open(store()); part(later, "export"); const props = later.find(node => node.type === "@/components/eq-candidate-results").props;
  props.onSave(variant(20)); later.render(); assert.equal(names().length, 3, "after a reload"); assert.equal(shared.length, 3); later.unmount();
}
{
  const page = await browser().open(store()), { savedCopy, savedEqFingerprint } = page.load("site/lib/eq-fingerprint.ts"), { inputFingerprint } = page.load("site/lib/shared-setup.ts"), { safeLibraryEq } = page.load("site/lib/music-library-eq.ts");
  const match = { leftPoints: points, rightPoints: points.map(([hz, db]) => [hz, db + 1]), leftLevelDb: 0, rightLevelDb: 0 };
  const eq = { ...savedEq("a", "A", 300), measurementId: "m", sampleRate: 48000 }, rows = [safeLibraryEq(eq)], found = change => savedCopy(rows, { ...eq, ...change })?.id;
  assert.equal(savedEqFingerprint(eq), inputFingerprint([eq.filters, eq.preamp, eq.channelMatch, eq.measurementId]), "the form drafts already hold stays readable");
  assert.equal(found({}), "a"); assert.equal(found({ sampleRate: undefined }), "a", "an EQ without a rate was made for 48 kHz"); assert.equal(found({ preamp: -0.1 }), "a", "the preamp is compared as it would be saved");
  assert.equal(savedCopy([safeLibraryEq({ ...eq, id: "matched", channelMatch: match })], { ...eq, channelMatch: match })?.id, "matched", "the same Channel Match");
  for (const change of [{ sampleRate: 96000 }, { measurementId: "other" }, { preamp: -4 }, { filters: [{ type: "PK", hz: 301, gain: -3, q: 1 }] }, { channelMatch: match }]) assert.equal(found(change), undefined, Object.keys(change)[0]);
  assert.equal(found({ filters: [] }), undefined, "an EQ that cannot be saved is no copy"); page.unmount();
}

// 8. Damaged saved headphones never keep Quick or Advanced from opening. The readable ones stay.
for (const [saved, kept] of [["{}", 0], ["null", 0], ["7", 0], ["{broken", 0], [JSON.stringify([null, 3, { id: "no-curve", name: "No curve", type: "ie" }, { ...headphones, id: "no-name", name: undefined }, { ...headphones, id: "empty", points: [] }, headphones]), 1]])
  for (const quick of [false, true]) {
    const { local, open } = browser(); local.setItem("target-lab-measurements", saved); local.setItem("target-lab-active-measurement", headphones.id);
    const page = await open(store(), quick); assert.ok(page.find(node => node.props?.id === "tuning-page"), `${saved} opens`);
    if (!quick) assert.deepEqual(Array.from(all(setup(page).headphones, node => node.type === "@/components/headphone-picker")[0].props.rows, row => row.id), kept ? [headphones.id] : [], `${saved}: what is left`);
    page.unmount();
  }

// 9. An imported target may use an older character set, names the column it used, and leaves the field empty so the same file can be chosen again.
{
  const page = await browser().open(store()); setup(page).onMode("target"); page.render();
  const csv = heading => heading + points.map(([hz, db]) => `\n${hz},${db},${db}`).join("");
  const choose = async bytes => { const field = { value: "C:\\fakepath\\goal.csv", files: [new File([bytes], "goal.csv")] }; all(setup(page).target, node => node.props?.["aria-label"] === "Import a target CSV or TXT")[0].props.onChange({ currentTarget: field }); assert.equal(field.value, "", "the field is empty again"); await new Promise(done => setTimeout(done, 20)); page.render(); return notices(page); };
  assert.match(await choose("not a curve"), /^Add at least 10/);
  assert.equal(await choose(csv("Hz,dB,Phase")), "Target imported and kept in this browser.");
  assert.equal(await choose(Buffer.from(`\ufeff${csv("Hz,Left,Right")}`, "utf16le")), "Target imported and kept in this browser. This file has left and right columns, and only the left one is used.");
  page.unmount();
}

// 10. A download never waits for its research copy: the file is there while the route is still busy, and stays when it answers 503.
{
  const files = [], posts = [], route = {};
  const { open } = browser({
    imports: { "@/components/use-consent-prompt": { sharingAgreed: async () => true }, "@/lib/admin-test-store": { recordAdminTestIfNeeded: async () => false } },
    globals: {
      setTimeout() {}, URL: class extends URL { static createObjectURL(blob) { files.push({ blob }); return "blob:made-up"; } static revokeObjectURL() {} },
      document: { hidden: false, activeElement: null, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, removeEventListener() {}, createElement: () => ({ click() { files.at(-1).name = this.download; } }) },
      fetch: async (url, init) => { if (init?.method !== "POST") return { ok: true, json: async () => [] }; posts.push(url); return new Promise(answer => { route.answer = answer; }); },
    },
  });
  const page = await open(store()); setup(page).onMode("target"); page.render(); part(page, "export");
  all(page.tree, node => node.type === "@base-ui/react/menu/Item" && text(node) === "TXT")[0].props.onClick(); await settle(page);
  assert.equal(files.length, 1); assert.match(files[0].name, /\.txt$/); assert.match(await files[0].blob.text(), /^20\.00\t/m, "the file holds the curve");
  assert.deepEqual(posts, ["/api/preference-exports"]); assert.equal(notices(page), "", "the route has not answered yet");
  route.answer({ ok: false, status: 503 }); await settle(page); assert.equal(files.length, 1); assert.match(notices(page), /^Downloaded\. The research copy was not saved\./);
  // The listener agreed to share, but an imported target is private: its curve downloads and nothing is sent.
  const field = { value: "goal.csv", files: [new File([`Hz,dB${points.map(([hz, db]) => `\n${hz},${db}`).join("")}`], "goal.csv")] };
  all(setup(page).target, node => node.props?.["aria-label"] === "Import a target CSV or TXT")[0].props.onChange({ currentTarget: field }); await new Promise(done => setTimeout(done, 20)); page.render(); assert.match(notices(page), /^Target imported/); part(page, "export");
  for (const item of all(page.tree, node => node.type === "@base-ui/react/menu/Item" && ["TXT", "CSV"].includes(text(node)))) { item.props.onClick(); await settle(page); assert.equal(notices(page), "Downloaded on this device."); }
  assert.equal(files.length, 5, "the target and the adjusted curve, each in both formats"); assert.equal(posts.length, 1, "an imported target is never sent"); page.unmount();
}
const MEASUREMENTS = "target-lab-measurements", SNAPSHOTS = "preference-tuning-snapshots-v1";
const read = (local, key) => JSON.parse(local.getItem(key) ?? "null");
const other = (id, more = {}) => ({ ...headphones, id, name: `Fixture ${id}`, device: `Fixture ${id}`, ...more });
const picker = page => all(setup(page).headphones, node => node.type === "@/components/headphone-picker")[0].props;
const targetPicker = page => all(setup(page).target, node => node.type?.name === "TuningTargetPicker")[0].props;
const tell = (page, key) => { for (const listener of page.events.get("storage") ?? []) listener({ type: "storage", key }); page.render(); page.render(); };
const catalog = { "@/lib/public-measurements": { importCatalogEntry: async entry => entry.wait } };

// 11. A saved headphone is one change to the stored list: what Sync or another tab added stays, also what this page cannot read.
{
  const { local, open } = browser({ imports: catalog }), ids = () => read(local, MEASUREMENTS).map(row => row?.id ?? row), add = async (page, row) => { await picker(page).onImport({ wait: row }); page.render(); };
  local.setItem(MEASUREMENTS, JSON.stringify([other("one", { later: "kept" }), other("two")]));
  const tabs = [await open(store()), await open(store())];
  await add(tabs[0], other("three")); await add(tabs[1], other("four")); assert.deepEqual(ids(), ["one", "two", "three", "four"], "both tabs saved one");
  local.setItem(MEASUREMENTS, JSON.stringify([...read(local, MEASUREMENTS), null, { id: "damaged" }, other("synced")]));
  picker(tabs[0]).onDelete("two"); tabs[0].render(); assert.deepEqual(ids(), ["one", "three", "four", null, "damaged", "synced"], "removing one takes away nothing else");
  assert.deepEqual(Array.from(picker(tabs[0]).rows, row => row.id), ["one", "three", "four", "synced"], "the page shows what is stored now");
  const before = picker(tabs[1]).rows.find(row => row.id === "one"); tell(tabs[1], MEASUREMENTS);
  assert.deepEqual(Array.from(picker(tabs[1]).rows, row => row.id), ["one", "three", "four", "synced"]); assert.equal(picker(tabs[1]).rows.find(row => row.id === "one"), before, "a headphone that did not change is not worked out again");
  const manager = page => page.find(node => node.type === "@/components/measurement-manager").props;
  picker(tabs[1]).onEdit("one"); tabs[1].render(); manager(tabs[1]).onUpdate({ ...other("one"), name: "Renamed" }); tabs[1].render();
  assert.deepEqual([read(local, MEASUREMENTS)[0].name, read(local, MEASUREMENTS)[0].later, ids().length], ["Renamed", "kept", 6], "an edit keeps what a newer page stored with it");
  // A form that finishes late: the headphone it edits was removed meanwhile, and the one it adds goes to the list of now.
  picker(tabs[1]).onEdit("three"); tabs[1].render(); const late = manager(tabs[1]); picker(tabs[1]).onDelete("three"); tabs[1].render(); assert.throws(() => late.onUpdate(other("three")), /removed in another tab/); late.onAdd(other("five")); tabs[1].render();
  assert.deepEqual(ids(), ["one", "four", null, "damaged", "synced", "five"]); for (const tab of tabs) tab.unmount();
}
{
  // A browser that is full keeps the headphone in the tab, and saves it with the next one.
  const { local, open } = browser({ imports: catalog }), keep = local.setItem, page = await open(store()); local.setItem = (key, value) => { if (key === MEASUREMENTS) throw Error("Full"); keep(key, value); };
  await picker(page).onImport({ wait: other("one") }); page.render(); tell(page, null); assert.deepEqual(Array.from(picker(page).rows, row => row.id), ["one"], "still there after Sync"); assert.match(text(page.tree), /Browser storage is unavailable/);
  local.setItem = keep; await picker(page).onImport({ wait: other("two") }); page.render(); assert.deepEqual(read(local, MEASUREMENTS).map(row => row.id), ["one", "two"]); page.unmount();
}

// 12. An import that finishes late: a headphone removed meanwhile stays removed, and the new one goes to the starting sound of now.
{
  const { local, open } = browser({ imports: catalog }), page = await open(store()); local.setItem(MEASUREMENTS, JSON.stringify([other("one"), other("two")])); tell(page, MEASUREMENTS);
  setup(page).onMode("stock"); page.render(); let finish; const wait = new Promise(done => { finish = done; }), importing = picker(page).onImport({ wait });
  picker(page).onDelete("two"); page.render(); setup(page).onMode("target"); page.render(); finish(other("slow")); await importing; await settle(page);
  assert.deepEqual(read(local, MEASUREMENTS).map(row => row.id), ["one", "slow"]); const draft = read(local, MODE_DRAFT); assert.deepEqual([draft.mode, draft.targetMeasurementId, draft.stockMeasurementId], ["target", "slow", ""]);
  // 13. The type already chosen changes nothing. The other one clears the headphones.
  picker(page).onType("ie"); page.render(); assert.equal(picker(page).selectedId, "slow"); picker(page).onType("oe"); page.render(); assert.equal(picker(page).selectedId, ""); page.unmount();
}

// 14. A target file reaches the other tools the first time it is imported, and one that cannot be read stays stored.
{
  const { local, open } = browser(), session = store(), page = await open(session); setup(page).onMode("target"); page.render(); local.setItem("yinyang-personal-imported-targets-v1", JSON.stringify([{ id: "imported:damaged" }]));
  const file = new File([points.map(([hz, db]) => `${hz},${db}`).join("\n")], "My Target.csv"); all(setup(page).target, node => node.props?.["aria-label"] === "Import a target CSV or TXT")[0].props.onChange({ currentTarget: { value: "x", files: [file] } }); await new Promise(done => setTimeout(done, 20)); page.render();
  const { target } = JSON.parse(session.getItem("yinyang-tool-setup-v1")); assert.deepEqual([target.row.name, target.row.privateCopy, target.row.points.length], ["My Target", true, points.length]);
  assert.deepEqual(read(local, "yinyang-personal-imported-targets-v1").map(row => row.name), [undefined, "My Target"]); page.unmount();
}

// 15. Two tabs save, rename and remove snapshots of the same sound without losing one.
const noNames = { globals: { requestAnimationFrame() {}, document: { getElementById: () => null, querySelector: () => null, addEventListener() {}, removeEventListener() {} } } };
{
  const { local, open } = browser(noNames), tabs = [await open(store()), await open(store())], kept = () => Object.fromEntries((Object.values(read(local, SNAPSHOTS))[0]?.rows ?? []).map(row => [row.slot, [row.name, row.settings.bass]]));
  const save = (tab, value) => { set(tab, "Bass", value); part(tab, "export"); tab.find(node => node.props?.className?.includes("pt-snapshot-save")).props.onClick(); tab.render(); };
  const status = tab => text(tab.find(node => node.props?.className === "pt-snapshot-status")), of = (tab, label) => tab.find(node => node.props?.["aria-label"] === label).props;
  save(tabs[0], 3); save(tabs[1], -5); assert.deepEqual(kept(), { A: ["Snapshot A", 3], B: ["Snapshot B", -5] }); assert.match(status(tabs[1]), /as snapshot B\./);
  tell(tabs[0], SNAPSHOTS); assert.equal(all(tabs[0].tree, node => node.props?.className === "pt-slot").length, 2, "the other tab shows both");
  save(tabs[0], 2); assert.deepEqual(Object.keys(kept()), ["A", "B", "C"]); save(tabs[1], 1); assert.match(status(tabs[1]), /All three slots are in use/); assert.deepEqual(kept().C, ["Snapshot C", 2]);
  of(tabs[1], "Remove snapshot A").onClick(); tabs[1].render(); all(tabs[0].tree, node => node.type === "input" && typeof node.props.onBlur === "function" && node.props.maxLength === 24).at(-1).props.onBlur({ currentTarget: { value: "Third" } }); tabs[0].render();
  assert.deepEqual(kept(), { B: ["Snapshot B", -5], C: ["Third", 2] }); for (const tab of tabs) tab.unmount();
}
{
  // When the browser cannot keep them, each tab goes on with its own.
  const { local, open } = browser(noNames), page = await open(store()), keep = local.setItem; local.setItem = (key, value) => { if (key === SNAPSHOTS) throw Error("Full"); keep(key, value); };
  const save = value => { set(page, "Bass", value); part(page, "export"); page.find(node => node.props?.className?.includes("pt-snapshot-save")).props.onClick(); page.render(); };
  save(3); tell(page, null); save(4); assert.equal(all(page.tree, node => node.props?.className === "pt-slot").length, 2); page.unmount();
}

// 16. A band beyond the normal range keeps the ±20 dB range on, after a reload and after another starting sound.
{
  const { open } = browser(), session = store(), wide = page => { part(page, "sliders"); return all(page.find(node => node.props?.className === "pt-range-toggle"), node => node.type === "input")[0].props; };
  let page = await open(session); setup(page).onMode("stock"); page.render(); wide(page).onChange(); page.render(); set(page, "Bass", 16); page.unmount();
  page = await open(session); assert.deepEqual([gain(page, "Bass"), wide(page).checked], [16, true]);
  setup(page).onMode("target"); page.render(); wide(page).onChange(); page.render(); assert.equal(wide(page).checked, false); setup(page).onMode("stock"); page.render(); assert.deepEqual([gain(page, "Bass"), wide(page).checked], [16, true]); page.unmount();
}

// 17. Resetting the EQ keeps finished EQs, which belong to the sound it goes back to. Undo is only offered where it exists.
{
  const { local, jobs, open } = browser(), RESULTS = "yinyang-generated-eq-results-v1:tuning"; local.setItem(MEASUREMENTS, JSON.stringify([headphones])); local.setItem("target-lab-active-measurement", headphones.id);
  const props = { visible: true, quick: false }, page = await open(store(), false, props), results = () => all(page.tree, node => node.type === "@/components/eq-candidate-results").length;
  part(page, "export"); page.button("Generate My EQ").props.onClick(); await settle(page); jobs[0].resolve([variant(10)]); await settle(page); assert.equal(results(), 1);
  const reset = () => { page.find(node => node.props?.title === "Reset EQ" && node.props.className === "pt-reset").props.onClick(); page.render(); all(page.find(node => node.props?.title === "Reset EQ Edits?").props.actions, node => text(node) === "Reset EQ edits")[0].props.onClick(); page.render(); part(page, "export"); };
  set(page, "Bass", 3); part(page, "export"); assert.equal(results(), 0, "they are not the EQs of the changed sound"); reset(); assert.equal(results(), 1); assert.ok(local.getItem(RESULTS));
  assert.match(notices(page), /Use Undo/); props.quick = true; page.render(); page.render(); assert.doesNotMatch(page.find(node => node.type?.name === "QuickAutoEq").props.message, /Undo/); page.unmount();
}

// 18. The ranking is only asked for while the page is shown, and a request that failed is not told as a fact.
{
  let calls = 0, answer = () => ({ ok: false, status: 503 }); const props = { visible: true, quick: false }, { open } = browser({ globals: { fetch: async url => /view=tuning/.test(url) ? (calls++, answer()) : { ok: true, json: async () => [] } } });
  const page = await open(store(), false, props), focus = () => { for (const listener of page.events.get("focus") ?? []) listener({ type: "focus" }); }; setup(page).onMode("target"); page.render();
  assert.equal(calls, 1); assert.equal(targetPicker(page).ranking.failed, true); focus(); await settle(page); assert.equal(calls, 2);
  const list = mount("site/app/preference-tuning/target-picker.tsx", { props: { targets: [goal], selected: null, onSelect() {}, ranking: targetPicker(page).ranking } }), sorted = () => text(list.find(node => node.props?.className === "pt-sort-status"));
  list.find(node => node.type === "@base-ui/react/menu/RadioGroup").props.onValueChange("rank"); list.render(); assert.equal(sorted(), "Ranking unavailable. Showing A–Z."); list.unmount();
  props.visible = false; page.render(); focus(); await settle(page); assert.equal(calls, 2, "nothing while another page is shown");
  answer = () => ({ ok: true, json: async () => ({ rows: [{ id: goal.id, name: goal.name, rank: 1 }], earlier: false }) }); props.visible = true; page.render(); await settle(page); assert.equal(calls, 3, "once on return"); assert.equal(targetPicker(page).ranking.failed, undefined);
  answer = () => ({ ok: false }); focus(); await settle(page); assert.deepEqual([targetPicker(page).ranking.rows.length, targetPicker(page).ranking.failed], [1, undefined], "the last ranking stays"); page.unmount();
}

// 19. When the AutoEQ for a target fails, the one made for the target before is gone: no prediction and no file under the new name.
// The page says so only then, not before the first one starts or while one is being made.
const param = () => ({ value: 0, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {} }), node = () => ({ connect(to) { return to; }, disconnect() {}, frequency: param(), gain: param(), Q: param() });
let silent = true; class Audio extends EventTarget { constructor() { super(); if (silent) throw Error("No audio yet."); } state = "running"; sampleRate = 48000; currentTime = 0; destination = {}; createDynamicsCompressor = () => ({ ...node(), threshold: {}, knee: {}, ratio: {}, attack: {}, release: {} }); createGain = node; createBiquadFilter = node; createIIRFilter = node; createMediaElementSource = node; createAnalyser = node; createConvolver = node; createChannelSplitter = node; createChannelMerger = node; createBuffer = (_sides, length) => ({ getChannelData: () => new Float32Array(length), copyToChannel() {} }); resume() { return Promise.resolve(); } close() { return Promise.resolve(); } }
{
  let broken = false, wait; const fitAutoEqAsync = async () => { await wait; if (broken) throw Error("The EQ engine stopped."); return [variant(10)]; };
  const { local, open } = browser({ imports: { "@/lib/autoeq-client": { fitAutoEqAsync } }, globals: { AudioContext: Audio, fetch: async url => ({ ok: true, json: async () => /api\/targets/.test(url) ? [goal, { ...goal, id: "second", name: "Second", points }] : [] }) } });
  local.setItem(MEASUREMENTS, JSON.stringify([headphones])); local.setItem("target-lab-active-measurement", headphones.id); const page = await open(store()); setup(page).onMode("target"); page.render();
  const choose = async id => { targetPicker(page).onSelect(id); page.render(); for (let i = 0; i < 20; i++) await Promise.resolve(); page.render(); }, current = () => all(page.tree, item => item.type === "@/components/eq-export-controls" && item.props.title === "Current EQ").length, hint = () => all(page.tree, item => item.props?.className === "pt-finalize-hint").map(text).join(" ");
  const predicted = () => !!all(page.tree, item => Array.isArray(item.props?.overlays))[0].props.overlays.find(curve => curve.key === "after").points;
  const waiting = "Current EQ: Wait for the selected headphone fit before saving.";
  part(page, "export"); await choose("second"); assert.deepEqual([current(), hint()], [0, waiting], "before the first fit has started"); silent = false;
  await choose("goal"); assert.deepEqual([current(), hint(), predicted()], [1, "", true]);
  broken = true; await choose("second"); assert.deepEqual([current(), hint(), predicted()], [0, "Current EQ: The AutoEQ for this target could not be made. Reload the page to try again.", false]); assert.match(notices(page), /The EQ engine stopped/);
  let go; wait = new Promise(resolve => { go = resolve; }); broken = false; await choose("goal"); assert.deepEqual([current(), hint()], [0, waiting], "while the next one is made"); go(); await choose("goal"); assert.deepEqual([current(), hint(), predicted()], [1, "", true], "the next one that works is shown"); page.unmount();
}

// 20. A folder of songs: equal names show their folder, Shuffle folder goes by the file, and a folder without songs says so and changes nothing.
{
  const file = (path, type = "audio/wav") => Object.assign(new File(["x"], path.split("/").at(-1), { type }), { webkitRelativePath: path }), { open } = browser(), page = await open(store()); part(page, "music");
  const choose = files => { page.find(node => node.props?.webkitdirectory === "").props.onChange({ target: { value: "x", files } }); page.render(); }, list = () => all(page.tree, node => node.props?.["aria-label"] === "Choose a track from the folder")[0], songs = () => all(list(), node => node.type === "option").slice(1).map(text), playing = () => list().props.value;
  choose([file("Album/cover.txt", "text/plain")]); assert.equal(list(), undefined); assert.match(notices(page), /No songs found in that folder\. Choose one with MP3/);
  choose([file("Album/cover.txt", "text/plain"), file("Album/Disc 1/01 Intro.wav"), file("Album/Disc 2/01 Intro.wav"), file("Album/Disc 2/02 End.wav")]); assert.deepEqual(songs(), ["Disc 1/01 Intro.wav", "Disc 2/01 Intro.wav", "02 End.wav"]); assert.doesNotMatch(notices(page), /No songs/);
  for (let i = 0, before = playing(); i < 30; i++, before = playing()) { page.button("Shuffle folder").props.onClick(); page.render(); assert.notEqual(playing(), before, "never the same song again"); }
  const before = playing(); choose([file("Other/notes.txt", "text/plain")]); assert.deepEqual([songs().length, playing()], [3, before]); assert.match(notices(page), /No songs found/); page.unmount();
}

// 21. On the sound wheel, only the keys that move something begin an undo step, and shortcuts such as Alt+Left stay with the browser.
{
  const calls = [], wheel = mount("site/app/preference-tuning/personal-tone-map.tsx", { props: { bass: 0, ear: 0, treble: 0, pins: [], startName: "Start", disabled: false, onChange: () => calls.push("change"), onBegin: () => calls.push("begin"), onEnd: () => calls.push("end") }, imports: { "./guided/guided-pad": { default: "guided-pad", PadLooks: "pad-looks" } }, globals: { localStorage: { getItem: key => key === "preference-tuning-pad" ? "wheel" : null, setItem() {} } } });
  const disc = wheel.find(node => node.props?.className === "pt-wheel-disc").props, lift = wheel.find(node => node.props?.["aria-label"] === "Relaxed to energetic").props, key = (name, more = {}) => ({ key: name, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, preventDefault: () => calls.push("taken"), stopPropagation() {}, ...more }), told = () => calls.splice(0);
  for (const name of ["Control", "z", "Tab", "Shift"]) { lift.onKeyDown(key(name)); lift.onKeyUp(key(name)); assert.deepEqual(told(), [], name); }
  for (const name of ["ArrowUp", "ArrowLeft", "Home", "End", "PageUp", "PageDown"]) { lift.onKeyDown(key(name)); lift.onKeyUp(key(name)); assert.deepEqual(told(), ["begin", "end"], name); }
  for (const held of ["altKey", "ctrlKey", "metaKey"]) for (const name of ["ArrowLeft", "Home"]) { disc.onKeyDown(key(name, { [held]: true })); assert.deepEqual(told(), [], `${held} ${name}`); }
  for (const more of [{}, { shiftKey: true }]) { disc.onKeyDown(key("ArrowLeft", more)); assert.deepEqual(told(), ["taken", "begin", "change"]); } wheel.unmount();
}

// 22. With EQ off, a snapshot still plays: pressing it turns EQ on. Dynamics says what it waits for.
{
  const { open } = browser(noNames), page = await open(store()), slot = () => page.find(node => node.props?.className === "pt-slot").props, press = props => { props.onClick(); page.render(); }, now = () => text(page.find(node => node.props?.id === "pt-listening-status"));
  setup(page).onMode("stock"); page.render(); set(page, "Bass", 3); part(page, "export"); press(page.find(node => node.props?.className?.includes("pt-snapshot-save")).props); set(page, "Bass", 5); part(page, "export");
  press(page.button("EQ on").props); assert.match(now(), /EQ is off/); assert.equal(slot().disabled, false); press(slot()); assert.match(now(), /Hearing Snapshot A/); assert.equal(slot()["aria-pressed"], true);
  part(page, "music"); const reason = page.find(node => node.props?.["aria-label"] === "Dynamics: show or hide the adjustment slider").props; assert.ok(reason.disabled); assert.equal(text(page.find(node => node.props?.id === reason["aria-describedby"])), "Choose a song and press Play to enable dynamics."); page.unmount();
}

// 23. The instructions name the shared limit of additional graph points.
{
  const source = readFileSync("site/app/preference-tuning/editor.tsx", "utf8"), limit = Number(/const BAND_LIMIT = (\d+);/.exec(source)[1]) - (/const GAIN_CONTROLS[^=]*= \[([^]*?)\n\];/.exec(source)[1].match(/key:/g).length);
  assert.match(source, /FOCUSED_FILTER_LIMIT = BAND_LIMIT - GAIN_CONTROLS\.length;/); assert.match(readFileSync("site/app/preference-tuning/guide.tsx", "utf8"), new RegExp(`Added points appear in Filters, where you can edit or remove them. There is room for ${limit}\\.`));
}
// 24. What is saved and downloaded for a target is the headphone fit and the adjustments, with both sides of the Channel Match.
{
  const made = variant(10), files = [], twoEars = { ...headphones, leftPoints: points.map(([hz, db]) => [hz, db + hz / 9000]), rightPoints: points.map(([hz, db]) => [hz, db - hz / 9000]), channelMatchMode: "auto" };
  const real = mount("site/components/sound-setup.tsx", { props: { mode: "stock", presets: [], onMode() {}, onPreset() {} } }).load("site/lib/channel-match-export.ts");
  const { local, open } = browser({ imports: { "@/lib/autoeq-client": { fitAutoEqAsync: async () => [made] }, "@/lib/channel-match-export": { ...real, downloadLocalFile: (...file) => files.push(file) } , "@/components/eq-export-controls": { default: "@/components/eq-export-controls", channelMatchSource: () => "Made up" } }, globals: { AudioContext: Audio, fetch: async url => ({ ok: true, json: async () => /api\/targets/.test(url) ? [goal] : [] }) } });
  local.setItem(MEASUREMENTS, JSON.stringify([twoEars])); local.setItem("target-lab-active-measurement", headphones.id); const page = await open(store()); setup(page).onMode("target"); page.render();
  targetPicker(page).onSelect("goal"); await settle(page); set(page, "Bass", 3); await settle(page); part(page, "export");
  const panel = all(page.tree, item => item.type === "@/components/eq-export-controls" && item.props.title === "Current EQ")[0].props, rows = filters => filters.map(row => [row.type ?? "PK", row.hz, row.gain, row.q].join());
  const expected = [...rows(made.filters), `LSC,105,3,${Math.SQRT1_2}`]; panel.save.onSave(); panel.exact.onDownload();
  const [kept] = JSON.parse(local.getItem(COLLECTION)); assert.deepEqual(rows(kept.filters), expected, "the saved EQ is the fit and the adjustment");
  assert.deepEqual([...files.at(-1)[1].matchAll(/ON (\S+) Fc (\S+) Hz Gain (\S+) dB Q (\S+)/g)].map(row => row.slice(1).join()), expected, "and so is the TXT");
  assert.deepEqual([kept.channelMatch?.leftPoints, kept.channelMatch?.rightPoints], [twoEars.leftPoints, twoEars.rightPoints], "both sides are saved with it"); page.unmount();
}

// 25. Headphones chosen in another tool are saved with the EQ that needs them. During an edit, a choice made elsewhere is offered and changes nothing.
{
  const from = (row, turn) => JSON.stringify({ turn, headphone: { from: "graph", turn, row }, seen: {} }), SETUP = readFileSync("site/lib/tab-memory.ts", "utf8").match(/SETUP_SESSION_KEY = "([^"]+)"/)[1];
  const { local, open } = browser(), session = store(), props = { visible: true, quick: false }; session.setItem(SETUP, from(headphones, 1));
  const page = await open(session, false, props), ids = () => JSON.parse(local.getItem(MEASUREMENTS) ?? "[]").map(row => row.id); await settle(page);
  const chosen = () => page.find(node => node.type === "@/components/headphone-picker").props.selectedId, offer = () => all(page.tree, node => node.type === "@/components/setup-offer")[0];
  assert.deepEqual([chosen(), ids()], [headphones.id, []], "headphones from another tool are used, not saved yet");
  part(page, "export"); all(page.tree, item => item.type === "@/components/eq-export-controls")[0].props.save.onSave(); await settle(page);
  assert.equal(JSON.parse(local.getItem(COLLECTION))[0].measurementId, headphones.id); assert.deepEqual(ids(), [headphones.id], "saving the EQ saves its headphones");
  set(page, "Bass", 2); props.visible = false; await settle(page); session.setItem(SETUP, from({ ...headphones, id: "other", name: "Fixture Two", device: "Fixture Two" }, 9)); props.visible = true; await settle(page); await settle(page);
  assert.equal(offer()?.props.setup.headphone.name, "Fixture Two", "the other choice is offered"); assert.deepEqual([chosen(), gain(page, "Bass")], [headphones.id, 2], "and nothing changes by itself");
  offer().props.onUse(); await settle(page); assert.deepEqual([chosen(), offer(), gain(page, "Bass")], ["other", undefined, 2]); page.unmount();
}
console.log("Tuning drafts: saved EQs, tabs, Sync, undo keys, graph numbers, a stopped generation, saving twice, damaged headphones, importing a target, downloads, saved headphones and snapshots in two tabs, late imports, the gain range, a reset, the ranking, a failed fit, song folders, wheel keys, snapshots with EQ off and the correction limit passed.");
