// The homepage's first picture is asked for early, for the listener's own theme and screen and never twice, and the flying
// carpets are drawn on a canvas: moving a rug's strips one by one in the page kept the processor busy in every frame.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = new URL("../../../", import.meta.url), read = name => readFileSync(new URL(`site/${name}`, root), "utf8");

// Every style file comes before the script in public/, so this one has to choose by itself, in the same way.
const pictures = { dark: "night", darkPhone: "night-phone", light: "day", lightPhone: "day-phone" };
function asked({ saved, system = "dark", narrow = false, blocked = false }) {
  const links = [];
  vm.runInNewContext(read("app/early-picture.js"), {
    document: { currentScript: { dataset: pictures }, createElement: () => ({}), head: { append: link => links.push(link) } },
    localStorage: { getItem: () => { if (blocked) throw Error("blocked"); return saved ?? null; } },
    matchMedia: query => ({ matches: query.includes("light") ? system === "light" : query === "(width < 37.5em)" ? narrow : assert.fail(query) }),
  });
  assert.ok(links.length < 2, "one picture at most");
  if (links[0]) assert.deepEqual([links[0].rel, links[0].as], ["preload", "image"]);
  return links[0]?.href;
}
const theme = siteTheme => JSON.stringify({ siteTheme });
assert.equal(asked({}), "night");
assert.equal(asked({ system: "light" }), "day", "a first visit follows the system");
assert.equal(asked({ saved: theme("light") }), "day", "a saved theme goes before the system");
assert.equal(asked({ saved: theme("dark"), system: "light", narrow: true }), "night-phone");
assert.equal(asked({ saved: theme("light"), narrow: true }), "day-phone");
assert.equal(asked({ saved: theme("mono") }), undefined, "black and white has pictures of its own");
assert.equal(asked({ saved: "broken", system: "light" }), "day"); assert.equal(asked({ blocked: true }), "night");
// The styles show the picture that was asked for, at the same width.
const page = read("app/page.tsx"), styles = read("components/night-scene.css");
for (const [data, name] of [["dark", "night-scene"], ["dark-phone", "night-scene-phone"], ["light", "day-scene"], ["light-phone", "day-scene-phone"]]) {
  const variable = page.match(new RegExp(`import (\\w+) from "@/components/first-listen/${name}\\.webp\\?url&no-inline"`))?.[1];
  assert.ok(variable && page.includes(`data-${data}={${variable}}`), `${name} is passed on`); assert.ok(styles.includes(`${name}.webp`));
}
assert.match(styles, /@media \(width < 37\.5em\)/);

// A rug: twenty strips that meet without a step, at every turn, and a wave that ends where it began.
const { buildSync } = createRequire(new URL("package.json", root))("esbuild");
const code = buildSync({ entryPoints: [fileURLToPath(new URL("site/components/welcome-landscape.tsx", root))], bundle: true, format: "cjs", write: false, jsx: "automatic", alias: { "@": fileURLToPath(new URL("site", root)) }, external: ["react", "react/jsx-runtime"], define: { "import.meta.url": JSON.stringify("https://site.test/") } }).outputFiles[0].text;
const strips = [], canvas = (width, height) => { let matrix = []; return { width, height, getContext: () => ({ setTransform: (...values) => { matrix = values; }, clearRect() {}, fillRect() {}, createLinearGradient: () => ({ addColorStop() {} }), drawImage: (...values) => { if (values.length === 9) strips.push({ matrix, x: values[5], width: values[7] }); } }) }; };
const exported = { exports: {} };
vm.runInNewContext(code, { URL, URLSearchParams, module: exported, exports: exported.exports, document: { createElement: () => canvas(0, 0) }, window: {}, require: name => name === "react" ? {} : { jsx() {}, jsxs() {} } });
for (const kind of ["headphones", "iems"]) {
  const paint = exported.exports.createRugPainter(canvas(200, 108), kind, {});
  const draw = turn => { strips.length = 0; paint(turn); return strips.map(strip => ({ ...strip })); };
  for (let turn = 0; turn < 6.28; turn += .4) {
    const drawn = draw(turn); assert.equal(drawn.length, 20);
    for (const [i, { matrix: [across, slope, , , , top], x, width }] of drawn.entries()) {
      const next = drawn[i + 1]; if (!next) continue;
      assert.ok(x + width > next.x, "neighbors overlap");
      const edge = 5 * (i + 1); assert.ok(Math.abs(slope * edge + top - next.matrix[1] * edge - next.matrix[5]) < 1e-6 && across === next.matrix[0], `${kind}: no step at ${edge}`);
    }
  }
  const [start, end] = [draw(0), draw(2 * Math.PI)]; assert.ok(start.every((strip, i) => strip.matrix.every((value, k) => Math.abs(value - end[i].matrix[k]) < 1e-6)));
  assert.ok(start.some((strip, i) => Math.abs(strip.matrix[5] - draw(1)[i].matrix[5]) > .5), "the cloth moves");
}
assert.doesNotMatch(read("components/welcome-landscape.tsx"), /<animate/);
console.log("PASS homepage scene: early first picture for the listener's theme and screen; carpets drawn as twenty joined strips.");
