// The phone apps' fitter files: version 2 makes the website's All-Band Fit, version 1 keeps what installed apps have. No engine needed.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildSync } from 'esbuild';
import { compileCompanionFitter } from '../../build/companion-fitter.mjs';

const load = code => import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const site = buildSync({ stdin: { resolveDir: resolve('site/lib'), contents: `
  export { createFitRunner } from './autoeq-runner'; export { fitJointEq } from './joint-fit'; export { headroomLimit, limitedTarget } from './headroom-mode';
  export { levelMatchedExportFit } from './preference-finalize'; export { isHeadroomFit } from './fitter-settings';` },
  bundle: true, write: false, format: 'esm', tsconfig: 'site/tsconfig.json' }).outputFiles[0].text;
const { createFitRunner, fitJointEq, headroomLimit, limitedTarget, levelMatchedExportFit, isHeadroomFit } = await load(site);

const assets = mkdtempSync(join(tmpdir(), 'companion-fitter-'));
globalThis.self ??= globalThis;
let apps;
try {
  writeFileSync(join(assets, 'autoeq-wasm.mjs'), "export default async()=>{throw Error('No engine in this check');};");
  writeFileSync(join(assets, 'autoeq-wasm.wasm'), '');
  apps = await Promise.all([1, 2].map(version => load(compileCompanionFitter(assets, version).worker)));
} finally { rmSync(assets, { recursive: true }); }

const curve = shape => Array.from({ length: 160 }, (_, i) => 20 * 1000 ** (i / 159)).map(hz => [hz, shape(Math.log2(hz / 1000))]);
const target = curve(x => 5 / (1 + Math.exp(2 * (x + 3))));
const cases = {
  // The strong bass correction leaves version 1 with boost below 20 Hz that nobody hears.
  bass: { raw: curve(x => 3 * Math.sin(2 * x) - 9 / (1 + Math.exp(4 * (x + 4.6)))), type: 'oe' },
  treble: { raw: curve(x => 2 * Math.sin(2 * x) - 30 * Math.exp(-(((x - 4.1) / .25) ** 2))), type: 'ie' },
};
const website = createFitRunner(async () => { throw Error('No engine in this check'); }, { website: true });
const plain = filters => JSON.parse(JSON.stringify(filters));
let changed = 0;
for (const [name, { raw, type }] of Object.entries(cases)) {
  const [first, second] = await Promise.all(apps.map(app => app.search({ raw, target, type, plus: true, match: null, allBand: true })));
  const limit = headroomLimit(raw, [target]);
  assert.equal(limit !== null, name === 'treble', 'Only the steep treble drop needs headroom mode');
  const scored = limit === null ? target : limitedTarget(raw, target, limit);
  assert.equal('version' in first, false, 'Installed apps get the result they always had');
  assert.equal(second.version, 2);
  assert.equal(second.limit, limit ?? undefined);
  assert.deepEqual(plain(second.target ?? null), limit === null ? null : plain(scored), 'The app can draw the target the fits were scored on');
  for (const bands of [10, 15, 20, 30]) {
    const [older, newer] = [first, second].map(result => result.options.find(fit => fit.method === 'joint' && fit.bands === bands));
    const { results: [expected] } = await website({ raw, targets: [target], kind: 'export', method: 'joint', bands, sampleRate: 48000 });
    assert.equal(isHeadroomFit(expected), limit !== null);
    assert.deepEqual(plain(newer.filters), plain(expected.filters), `${name}, ${bands} bands: version 2 is the website's fit`);
    assert.equal(newer.preamp, expected.preamp);
    assert.equal(newer.rms, levelMatchedExportFit(raw, scored, expected.filters).rms);
    assert.deepEqual(plain(older.filters), plain(fitJointEq(raw, target, 48000, bands, 'original')), `${name}, ${bands} bands: version 1 is unchanged`);
    assert.equal(older.rms, levelMatchedExportFit(raw, target, older.filters).rms);
    changed += JSON.stringify(older.filters) !== JSON.stringify(newer.filters);
  }
  const methods = result => result.options.filter(fit => fit.method !== 'joint' && !fit.labels.includes('Lower boost')).map(({ method, bands, filters }) => ({ method, bands, filters }));
  assert.deepEqual(plain(methods(second)), plain(methods(first)), 'The other methods are the same in both');
}
assert.ok(changed > 0, 'The cases tell the two versions apart');
console.log(`PASS companion fitters: version 2 makes the website's All-Band Fit and headroom mode, version 1 is unchanged (${changed} of 8 fits differ).`);
