// Quick AutoEQ says that Undo in Advanced Tuning brings back the adjustments it replaces. The site menu loads Advanced as a new page, so this check does too.
import assert from "node:assert/strict";
import { all, mount } from "./workflow-harness.mjs";

// One browser tab: both stores outlive the pages. Made-up curves only.
const store = () => { const rows = new Map(); return { rows, getItem: key => rows.get(key) ?? null, setItem: (key, value) => { rows.set(key, String(value)); }, removeItem: key => { rows.delete(key); } }; };
const points = Array.from({ length: 200 }, (_, i) => { const hz = 20 * 1000 ** (i / 199); return [hz, 4 * Math.exp(-(Math.log2(hz / 3000) ** 2))]; });
const headphones = { id: "made-up", name: "Fixture One", device: "Fixture One", type: "ie", rig: "Synthetic", fit: "", notes: "", source: "fixture", origin: "upload", points, createdAt: 1 };
const goal = id => ({ id, name: `Target ${id}`, creator: "Made up", points: points.map(([hz, db]) => [hz, db / 2]) });
const settle = async page => { for (let i = 0; i < 20; i++) await Promise.resolve(); page.render(); page.render(); };

function tab() {
  const local = store(), session = store();
  local.setItem("target-lab-measurements", JSON.stringify([headphones])); local.setItem("target-lab-active-measurement", headphones.id);
  const open = async quick => {
    const page = mount("site/app/preference-tuning/editor.tsx", { props: { visible: true, quick }, imports: { "@/lib/music-catalog": { listeningPool: [] } }, globals: { crypto, localStorage: local, sessionStorage: session, fetch: async () => ({ ok: true, json: async () => [] }) } });
    await settle(page); return page;
  };
  /** A listener's visit to one page. Leaving it ends everything that is only in memory. */
  return async (quick, visit) => { const page = await open(quick); try { return await visit(page); } finally { page.unmount(); } };
}
const history = page => { const [undo, redo] = all(page.find(node => node.props?.["aria-label"] === "Tuning history"), node => node.type === "button").map(node => node.props); return { undo, redo }; };
const sliders = page => { page.find(node => node.props?.["data-tab"] === "sliders").props.onClick(); page.render(); };
const gain = (page, name) => page.find(node => node.type === "input" && node.props.type === "range" && node.props["aria-label"] === `${name} gain`).props;
const set = (page, name, value) => { gain(page, name).onChange({ target: { value: String(value) } }); page.render(); };
const generate = async (page, id) => { page.find(node => typeof node.type === "function" && node.type.name === "QuickAutoEq").props.onGenerate(headphones, goal(id)); await settle(page); };
const adjust = async page => { sliders(page); set(page, "Bass", 5); set(page, "Mids & ear gain", -4); };

// 1. Adjust, Quick, generate, menu to Advanced: Undo is there and brings both gains back.
{
  const visit = tab(); await visit(false, adjust); await visit(true, page => generate(page, "a"));
  await visit(false, page => {
    sliders(page); assert.deepEqual([gain(page, "Bass").value, gain(page, "Mids & ear gain").value], [0, 0], "Quick replaced the adjustments");
    assert.equal(history(page).undo.disabled, false, "Undo is available after the page load"); history(page).undo.onClick(); page.render();
    assert.deepEqual([gain(page, "Bass").value, gain(page, "Mids & ear gain").value], [5, -4]);
    assert.equal(history(page).redo.disabled, false); history(page).redo.onClick(); page.render(); assert.equal(gain(page, "Bass").value, 0, "Redo goes back to the new EQ");
  });
}
// 2. A second EQ in Quick, also after a reload there, does not lose the adjustments of before the first.
{
  const visit = tab(); await visit(false, adjust); await visit(true, page => generate(page, "a")); await visit(true, page => generate(page, "b"));
  await visit(false, page => { sliders(page); history(page).undo.onClick(); page.render(); assert.equal(gain(page, "Bass").value, 5); });
}
// 3. Once there are new adjustments, an older tuning does not come back out of nowhere.
{
  const visit = tab(); await visit(false, adjust); await visit(true, page => generate(page, "a")); await visit(false, page => { sliders(page); set(page, "Treble", 2); set(page, "Treble", 0); });
  await visit(false, page => assert.equal(history(page).undo.disabled, true));
}
// 4. Nothing was adjusted, so there is nothing to bring back.
{
  const visit = tab(); await visit(true, page => generate(page, "a")); await visit(false, page => assert.equal(history(page).undo.disabled, true));
}
console.log("Quick AutoEQ: Undo in Advanced brings the replaced adjustments back after a page load.");
