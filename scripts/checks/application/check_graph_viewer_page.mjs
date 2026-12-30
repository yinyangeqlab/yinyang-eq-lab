// Graph Viewer page: what it draws, reads out and focuses, in color and in Mono. Runs the real page with made-up curves.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
registerHooks({ resolve(specifier, context, next) { return next(specifier.startsWith("@/") ? new URL(`../../../site/${specifier.slice(2)}.ts`, import.meta.url).href : /^\.\.?\//.test(specifier) && !/\.[a-z]+$/.test(specifier) ? `${specifier}.ts` : specifier, context); } });
const { all, mount, text } = await import("./workflow-harness.mjs");
const { createFitRunner } = await import("../../../site/lib/autoeq-runner.ts");
const image = await import("../../../site/lib/graph-image.ts");
/** How often every line, shape and number was worked out. */
let drawings = 0;
const runner = createFitRunner(() => { throw Error("not used"); }, { website: true });

const file = (name, shape) => { const body = Array.from({ length: 120 }, (_, i) => { const hz = 20 * 1000 ** (i / 119); return `${hz.toFixed(3)} ${(80 + shape(Math.log2(hz / 1000))).toFixed(4)}`; }).join("\n"), bytes = new TextEncoder().encode(body); return { name, size: bytes.length, arrayBuffer: async () => bytes.buffer }; };
const phone = (n, by = n) => file(`Phone ${n}.txt`, octave => by * octave), target = file("Aim target.txt", octave => Math.sin(octave)), eq = { name: "Bass.txt", size: 60, arrayBuffer: async () => new TextEncoder().encode("Preamp: -6 dB\nFilter 1: ON PK Fc 100 Hz Gain 6 dB Q 1").buffer };
const settle = async page => { for (let i = 0; i < 40; i++) await new Promise(setImmediate); page.render(); page.render(); };

async function open(files, theme, { saved = [], session = new Map() } = {}) {
  const focused = [], frames = [], html = { dataset: theme ? { siteTheme: theme } : {} };
  const page = mount("site/app/graph-viewer/page.tsx", {
    open: ["GraphPlot", "Inspect", "Reader", "ReadHz", "Sample", "RowLevel", "Values", "FitEq"],
    imports: { "@/lib/graph-image": { ...image, lineTags: (...rest) => { drawings++; return image.lineTags(...rest); } }, "@/components/kit": Object.fromEntries(["Button", "Segmented", "Select", "Switch"].map(name => [name, name])), "./autoeq-client": { fitAutoEqAsync: async request => (await runner(request)).results }, "@/lib/public-measurements": { importCatalogEntry: async row => row }, "@/lib/tuning-target-options": { loadTuningTargets: async () => [], recommendedTuningTargets: () => [], tuningTargetOptions: () => [] } },
    globals: {
      crypto, structuredClone, ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: fn => { frames.push(fn); return frames.length; }, cancelAnimationFrame() {},
      localStorage: { getItem: key => key === "target-lab-measurements" ? JSON.stringify(saved) : null, setItem() {}, removeItem() {} },
      sessionStorage: { getItem: key => session.get(key) ?? null, setItem: (key, value) => session.set(key, value), removeItem: key => session.delete(key) },
      document: { documentElement: html, activeElement: null, getElementById: id => all(page.tree, node => node.props?.id === id).length ? { focus: () => focused.push(id) } : null, querySelector: () => null, addEventListener() {}, removeEventListener() {} },
    },
  });
  page.focused = focused; page.frames = () => { while (frames.length) frames.shift()(); };
  page.add = async files => { page.find(node => node.type === "input" && node.props.type === "file").props.onChange({ target: { files, value: "" } }); await settle(page); };
  page.lines = () => all(page.tree, node => node.type === "path" && node.props.fill === "none"); page.marks = () => all(page.tree, node => node.type === "path" && node.props.className === "graph-mark");
  page.numbers = () => all(page.tree, node => node.props?.className === "graph-tag").map(node => Number(text(node))).sort((a, b) => a - b);
  page.reader = () => page.find(node => node.props?.className === "graph-reader").props;
  page.levels = () => all(page.tree, node => node.props?.className === "graph-level").map(text);
  page.press = label => { page.find(node => ["button", "Button"].includes(node.type) && (node.props["aria-label"] ?? text(node).trim()) === label).props.onClick({}); page.render(); };
  page.rows = () => all(page.tree, node => node.type === "li" && node.props["data-curve"]); page.names = () => page.rows().map(row => text(all(row, node => node.props?.className === "graph-name")[0]).replace(/, number.*/, ""));
  page.field = label => all(page.tree, node => typeof node.type === "function" && node.type.name === "NumberField" && node.props.label === label)[0]?.props;
  page.compare = () => all(page.tree, node => node.props?.["aria-label"] === "Levels, or differences from one curve")[0]?.props; page.relativeTo = name => { page.compare().onChange({ target: { value: page.rows()[page.names().indexOf(name)].props["data-curve"] } }); page.render(); };
  page.notes = () => all(page.tree, node => node.props?.className === "graph-note").map(text).join("\n");
  await settle(page); frames.splice(0).forEach(fn => fn()); await settle(page); if (files.length) await page.add(files); return page;
}

// 1. Every row that is drawn has one number at the end of its line, also with left and right apart.
for (const theme of [undefined, "light", "mono"]) {
  const page = await open([phone(1), phone(2), phone(3), file("Pair L.txt", octave => octave), file("Pair R.txt", octave => -octave), target], theme), rows = () => all(page.tree, node => node.type === "li" && node.props["data-curve"]);
  assert.deepEqual(page.lines().map(node => node.props.strokeDasharray).filter(Boolean), ["12 5"], "only the target is dashed");
  assert.equal(rows().length, 5); assert.equal(page.lines().length, 6); assert.deepEqual(page.numbers(), [1, 2, 3, 4, 5]);
  const colors = new Set(page.lines().map(node => node.props.stroke)), pickers = all(page.tree, node => node.props?.["data-color-button"] !== undefined).length, samples = all(rows(), node => node.type === "polygon");
  if (theme === "mono") {
    assert.deepEqual([...colors].sort(), ["var(--yy-mono-line)", "var(--yy-text)"], "every line is white, or black on a white ground, and a right side is gray");
    assert.equal(page.lines().filter(node => node.props.stroke === "var(--yy-mono-line)").length, 1); assert.deepEqual(page.marks().map(node => node.props.color).sort(), page.lines().map(node => node.props.stroke).sort(), "a shape has the color of its line"); assert.equal(pickers, 0, "Mono has no colors to choose"); assert.equal(page.marks().length, 6);
    const look = node => `${node.props["data-hollow"]} ${node.props.points}`, own = rows().map(row => look(all(row, node => node.type === "polygon")[0])); assert.equal(samples.length, 7, "each row and both of its sides"); assert.equal(new Set(own.slice(1)).size, 4, "headphones have different shapes");
  } else { assert.equal(colors.size, 6, "five rows, and a right side with its own shade"); assert.equal(pickers, 5); assert.equal(page.marks().length + samples.length, 0); }
  page.unmount();
}
{ const page = await open([target, eq]); assert.deepEqual(page.lines().map(node => node.props.strokeDasharray).filter(Boolean), ["12 5"], "an EQ is solid"); page.unmount(); }
{ const page = await open([phone(1)]); assert.deepEqual(page.numbers(), [], "a single curve needs no number"); page.unmount(); }

// 2. The slider reads out the levels it stops at, and the table has a column for each line.
{
  const page = await open([phone(1), phone(2)]);
  assert.equal(page.reader()["aria-valuetext"], "1.00 kHz. Phone 1 75.0 dB; Phone 2 75.0 dB");
  page.reader().onChange({ target: { value: String(page.reader().value + 12) } }); page.render(); assert.equal(page.reader()["aria-valuetext"], "2.00 kHz. Phone 1 76.0 dB; Phone 2 77.0 dB", "twelve steps are an octave");
  const table = page.find(node => node.type === "table"); assert.equal(all(table, node => node.type === "th" && node.props.scope === "col").length, 3); assert.equal(all(table, node => node.type === "th" && node.props.scope === "row").length, 10); assert.equal(all(table, node => node.type === "td").length, 20);
  // Pointing reads other levels, and works out no line again.
  const before = drawings, plot = page.find(node => node.type === "svg" && node.props.role === "img");
  plot.props.onPointerMove({ buttons: 0, pointerType: "mouse", clientX: 40, currentTarget: { getBoundingClientRect: () => ({ left: 0 }) } });
  page.render();
  assert.match(page.reader()["aria-valuetext"], /^20 Hz\. /); assert.equal(drawings, before); page.unmount();
}

// 3. A curve that was moved reads 0 once the others are relative to it, and Match brings another one to it.
{
  const page = await open([phone(1), phone(2)]), field = label => page.find(node => typeof node.type === "function" && node.type.name === "NumberField" && node.props.label === label).props;
  page.press("Adjust Phone 1"); field("Move Phone 1 up or down").onChange(10); page.render(); assert.deepEqual(page.levels(), ["85.0 dB", "75.0 dB"]);
  const choice = page.find(node => node.props?.["aria-label"] === "Levels, or differences from one curve"), id = all(choice, node => node.type === "option")[1].props.value;
  choice.props.onChange({ target: { value: id } }); page.render(); assert.deepEqual(page.levels(), ["0.0 dB", "−10.0 dB"]);
  page.press("Adjust Phone 2"); page.press("Match at 1.00 kHz"); assert.deepEqual(page.levels(), ["0.0 dB", "0.0 dB"]); page.unmount();
}

// 4. An EQ made for one side is not shown as the EQ of both, and the button keeps the focus while it has nothing to do.
{
  const page = await open([file("Pair L.txt", octave => 3 * Math.sin(octave)), target]), button = () => page.find(node => node.type === "Button" && /^(Fit EQ|Fitting…|Fitted|Use this EQ)$/.test(text(node)));
  page.press("Fit EQ"); assert.equal(text(button()), "Fitting…"); assert.equal(button().props["aria-disabled"], true); assert.equal(button().props.disabled, undefined, "a disabled button would lose the focus");
  for (let i = 0; i < 200 && text(button()) !== "Fitted"; i++) await settle(page);
  assert.equal(text(button()), "Fitted"); assert.equal(button().props["aria-disabled"], true); assert.equal(button().props.disabled, undefined);
  await page.add([file("Pair R.txt", octave => -3 * Math.sin(octave))]); assert.equal(text(button()), "Fit EQ"); assert.equal(button().props["aria-disabled"], undefined); assert.equal(all(page.tree, node => node.props?.className === "graph-fit-result")[0].props.children, undefined, "no result is claimed for both sides");
  page.unmount();
}

// 5. Undo hands the focus to a curve that is back, and says so.
for (const [theme, control] of [[undefined, "color"], ["mono", "adjust"]]) {
  const page = await open([phone(1), phone(2)], theme); page.press("Remove Phone 2"); page.frames(); page.focused.length = 0;
  const id = all(page.tree, node => node.type === "li" && node.props["data-curve"])[0].props["data-curve"]; page.press("Undo"); page.frames();
  const back = all(page.tree, node => node.type === "li" && node.props["data-curve"]).find(row => row.props["data-curve"] !== id); assert.deepEqual(page.focused, [`${control}-${back.props["data-curve"]}`]);
  assert.equal(text(page.find(node => node.props?.className === "graph-spoken")), "Phone 2 is back"); page.unmount();
}
// The words need a live region that was on the page before them, also on an empty graph, and that was empty.
{
  const page = await open([phone(1), phone(2)]), said = () => all(page.tree, node => node.props?.className === "graph-spoken").map(text);
  for (let i = 0; i < 2; i++) { page.press("Remove Phone 2"); assert.deepEqual(said(), [""]); page.press("Undo"); assert.deepEqual(said(), ["Phone 2 is back"]); }
  page.press("Clear graph"); assert.equal(page.lines().length, 0); assert.deepEqual(said(), [""]); page.press("Undo"); assert.deepEqual(said(), ["2 curves are back"]); page.unmount();
}

// 6. A comparison needs two curves. However they leave, the graph goes back to levels, and Undo brings the comparison back.
{
  const session = new Map(), page = await open([phone(1), phone(2), phone(3)], undefined, { session });
  page.relativeTo("Phone 2"); page.field("Lowest level shown").onChange(-6); page.render(); page.press("Remove Phone 1"); page.render(); assert.ok(page.compare().value, "two are left to compare");
  page.press("Remove Phone 3"); page.render(); assert.deepEqual([page.compare(), page.field("Level the curves meet at").value, page.levels()], [undefined, 75, ["75.0 dB"]]);
  page.press("Undo"); page.render(); assert.deepEqual([page.names(), page.levels(), page.field("Lowest level shown").value], [["Phone 2", "Phone 3"], ["0.0 dB", "0.0 dB"], -6]); page.unmount();
  // A graph kept with a comparison that has nothing left to compare.
  const kept = { ...(await import("../../../site/lib/graph-list.ts")), ...(await import("../../../site/lib/graph-session.ts")) }, entries = kept.addCurves([], [{ kind: "headphone", name: "Alone", points: [[20, 1], [1000, 2], [20000, 3]] }]);
  const { GRAPH_SESSION_KEY } = await import("../../../site/lib/tab-memory.ts");
  session.clear(); session.set(GRAPH_SESSION_KEY, kept.packGraph({ entries, align: { kind: "hz", hz: 1000 }, level: 75, levels: [-9, 9], frequencies: "full", baselineId: entries[0].id, held: 1000, type: null, eqOn: "", front: "target", checked: [] }));
  const again = await open([], undefined, { session }); assert.deepEqual([again.names(), again.levels(), again.field("Highest level shown").value > 75], [["Alone"], ["75.0 dB"], true]); again.unmount();
}
// An EQ that was compared with leaves the list by itself when a headphone arrives.
{
  const page = await open([target, eq]); page.relativeTo("Bass"); page.field("Lowest level shown").onChange(-10); page.render(); await page.add([phone(1)]); page.render();
  assert.deepEqual([page.compare().value, page.levels()], ["", ["75.0 dB", "75.0 dB"]]); assert.doesNotMatch(page.notes(), /outside this view/); page.unmount();
}

// 7. Undo brings back the curves, and leaves what was chosen since alone.
{
  const page = await open([phone(1), phone(2), phone(3)]); page.press("Remove Phone 3"); page.field("Lowest frequency shown").onChange(200); page.render(); page.relativeTo("Phone 1"); page.field("Highest level shown").onChange(30); page.render();
  all(page.rows()[1], node => node.props?.className?.includes("graph-grip"))[0].props.onKeyDown({ key: "ArrowUp", preventDefault() {} }); page.render(); page.press("Undo"); page.render();
  assert.deepEqual([page.names(), page.field("Lowest frequency shown").value, page.field("Highest level shown").value, page.levels()], [["Phone 2", "Phone 1", "Phone 3"], 200, 30, ["0.0 dB", "0.0 dB", "0.0 dB"]]); assert.ok(page.compare().value);
  // A cleared graph loses its view too, so that comes back with the curves.
  page.press("Clear graph"); page.render(); page.press("Undo"); page.render(); assert.deepEqual([page.rows().length, page.field("Lowest frequency shown").value, page.field("Highest level shown").value, !!page.compare().value], [3, 200, 30, true]);
  page.press("Clear graph"); page.render(); page.field("Lowest frequency shown").onChange(300); page.render(); page.press("Undo"); page.render(); assert.deepEqual([page.rows().length, page.field("Lowest frequency shown").value], [3, 300]); page.unmount();
}

// 8. In Mono a curve keeps its shape when the order changes or another curve leaves.
{
  const page = await open([phone(1), phone(2), phone(3)], "mono"), shapes = () => Object.fromEntries(page.names().map((name, i) => { const mark = all(page.rows()[i], node => node.type === "polygon")[0]; return [name, `${mark.props["data-hollow"]} ${mark.props.points}`]; })), first = shapes();
  all(page.rows()[2], node => node.props?.className?.includes("graph-grip"))[0].props.onKeyDown({ key: "ArrowUp", preventDefault() {} }); page.render(); assert.deepEqual(page.names(), ["Phone 1", "Phone 3", "Phone 2"]); assert.deepEqual(shapes(), first);
  page.press("Remove Phone 1"); page.render(); delete first["Phone 1"]; assert.deepEqual(shapes(), first); page.unmount();
}

// The numbers follow the pointer: the highest curve first, and only while pointing. Bass, Mids and Treble show their part of the range.
{
  const page = await open([phone(1), phone(2)]), plot = () => page.find(node => node.type === "svg" && node.props.role === "img").props, box = () => all(page.tree, node => node.props?.className === "graph-readout");
  const point = clientX => { plot().onPointerMove({ buttons: 0, pointerType: "mouse", clientX, currentTarget: { getBoundingClientRect: () => ({ left: 0 }) } }); page.render(); }, dots = () => all(page.tree, node => node.props?.className === "graph-dot").length;
  assert.deepEqual([box().length, dots()], [0, 2]); point(700); assert.equal(text(box()[0]).replace(/[^12]*$/, "").match(/^2/)?.[0], "2", "the higher curve is first"); point(60); assert.match(text(box()[0]), /^1/); plot().onPointerLeave(); page.render(); assert.equal(box().length, 0);
  const parts = () => page.find(node => node.type === "Segmented" && node.props.label === "Frequencies shown").props, shown = () => ["Lowest", "Highest"].map(end => page.field(`${end} frequency shown`).value), top = page.field("Highest level shown").value;
  parts().onChange("bass"); page.render(); assert.deepEqual([parts().value, ...shown()], ["bass", 20, 250]); assert.ok(page.field("Highest level shown").value < top, "with the levels the curves need there");
  page.field("Lowest frequency shown").onChange(40); page.render(); assert.equal(parts().value, "", "a typed range is none of them"); page.press("Reset view"); assert.deepEqual([parts().value, ...shown(), page.field("Highest level shown").value], ["full", 20, 20000, top]); page.unmount();
}

// 9. A headphone that is there already is said to be there, and chosen for EQs. Undo stays on offer.
{
  const row = (name, by, extra) => ({ id: name, name, device: name, type: "ie", rig: "711", fit: "", notes: "", source: `${name}.txt`, origin: "upload", createdAt: 0, points: Array.from({ length: 50 }, (_, i) => [20 * 1000 ** (i / 49), by * Math.sin(i)]), ...extra }), saved = [row("One", 1), row("Two", 2)];
  const page = await open([], undefined, { saved }), search = () => page.find(node => node.type === "@/components/headphone-picker").props, choose = id => { search().onSelect(id); page.render(); }, forEqs = () => page.find(node => node.props?.children?.[0]?.props?.children === "Headphone").props.children[1].props.value;
  choose("One"); choose("Two"); await page.add([phone(1)]); page.press("Remove Phone 1"); page.render(); const [one, two] = page.rows().map(row => row.props["data-curve"]); assert.equal(forEqs(), two);
  choose("One"); assert.deepEqual([page.names(), forEqs()], [["One", "Two"], one]); assert.match(page.notes(), /^One is already on the graph\.$/m); assert.match(page.notes(), /Removed Phone 1\. Undo/);
  // A catalog headphone is compared with the graph as it is once it has loaded.
  const far = row("Far", 3, { origin: "imported", source: "https://example.com/far.csv" }), { onImport } = search(); await onImport(far); page.render(); await onImport({ ...far, id: "again" }); page.render(); assert.deepEqual(page.names(), ["One", "Two", "Far"]); assert.match(page.notes(), /^Far is already on the graph\.$/m); page.unmount();
}

// 10. As a target, a headphone shows no numbers of the EQ it had. Pressing a row leaves the focus to the browser, which finishes a typed number.
{
  const page = await open([phone(1), eq]); assert.equal(all(page.tree, node => node.props?.className === "graph-eq").length, 1); assert.match(page.notes(), /[Ll]oudness/);
  page.press("Adjust Phone 1 with EQ"); page.find(node => node.props?.["aria-label"] === "What Phone 1 is").props.onChange({ target: { value: "target" } }); page.render();
  assert.equal(all(page.tree, node => node.props?.className === "graph-eq").length, 0); assert.doesNotMatch(page.notes(), /[Ll]oudness/); await page.add([target]);
  let kept = true; page.rows()[0].props.onPointerDown({ target: { closest: () => null }, button: 0, pointerId: 1, pointerType: "mouse", currentTarget: { parentElement: { children: [{}, {}] } }, preventDefault() { kept = false; } }); assert.ok(kept); page.unmount();
}
console.log("PASS Graph Viewer page: numbers and shapes on the lines, levels read out and in the table, a moved baseline, Fit EQ for one and both sides, the focus after Undo, what Undo leaves alone, comparisons that lose a curve, numbers beside the pointer, parts of the range, shapes that stay, and headphones added twice");
