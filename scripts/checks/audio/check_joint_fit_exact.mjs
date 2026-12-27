// All-Band Fit's search follows its last digit: with a rounding change it can settle on another EQ that is just as close.
// Installed phone apps, saved EQs and votes rely on a version name always meaning the same filters, so speed work must not
// change any of them. These digests come from the code before it was made faster (b508a6b). A change here needs a new version
// name in fitter-settings.ts. `--print` lists the digests of the current code.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';

const urls = new Map();
function load(path) {
  path = resolve(path);
  if (urls.has(path)) return urls.get(path);
  let code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  code = code.replace(/from ["']([^"']+)["']/g, (_all, name) => {
    if (!name.startsWith('.') && !name.startsWith('@/')) return `from ${JSON.stringify(name)}`;
    const file = name.startsWith('@/') ? resolve('site', name.slice(2)) : resolve(path, '..', name);
    return `from ${JSON.stringify(load(file.endsWith('.ts') ? file : file + '.ts'))}`;
  });
  const url = 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
  urls.set(path, url);
  return url;
}
const lib = name => import(load(`site/lib/${name}.ts`));
const { createFitRunner } = await lib('autoeq-runner');
const { fitLouderEq } = await lib('louder-fit');

const curve = shape => Array.from({ length: 300 }, (_, i) => 20 * 1000 ** (i / 299)).map(hz => [hz, shape(Math.log2(hz / 1000))]);
const bump = (octave, center, gain, width) => gain * Math.exp(-(((octave - center) / width) ** 2));
const target = curve(o => bump(o, -5, 6, 1.6) + bump(o, 1.6, 9, .9) - bump(o, 4, 6, .8));
const headphones = {
  // Little deep bass and an uneven treble, like an open over-ear headphone.
  open: curve(o => (o < -3 ? 2.6 * (o + 3) : 0) + bump(o, 1.7, 6, .7) - bump(o, 2.4, 5, .15) + bump(o, 3.1, 4, .2) - bump(o, 4.1, 9, .4)),
  // Too much bass and a missing upper midrange, like a closed one.
  closed: curve(o => bump(o, -3.4, 9, 1.1) - bump(o, -1.5, 4, .5) + bump(o, 1.2, 3, .3) + bump(o, 2.6, 7, .25) - bump(o, 3.6, 3, .3)),
  // Falls away in the top octave, so the site limits its treble (headroom mode).
  rolledOff: curve(o => bump(o, -4, 3, 1.4) + bump(o, 1.5, 8, .8) + bump(o, 2.9, 3, .2) - (o > 3 ? 16 * (o - 3) : 0)),
};
const engine = () => { throw Error('The PEQdB engine is not part of this check.'); };
const website = createFitRunner(engine, { website: true, louder: fitLouderEq }), phone = createFitRunner(engine);
const all = [5, 10, 15, 20, 30];
const cases = [
  ...Object.keys(headphones).flatMap(name => [[name, 'joint', 48_000, all], [name, 'louder', 48_000, all], [name, 'phone', 48_000, all.slice(1)]]),
  ['open', 'joint', 44_100, [10, 20]], ['closed', 'joint', 96_000, [10, 20]], ['closed', 'louder', 44_100, [5, 15]], ['open', 'louder', 96_000, [10]],
];

const digests = {
  'open joint 48000': '573a618eb374 15852adba7c1 887edb4c9711 b4821e5fbd8f 338b0da48a19',
  'open louder 48000': '0e7db0e377b0 a4bbe59dae47 b5dcbcdd2aad cb5b45ca3ffc 0851084229a2',
  'open phone 48000': '8973eed06005 b815a97571b9 eb6921ec071f a1a3ec6ab615',
  'closed joint 48000': '8d6fa5bccf99 f90bedd73fc2 9531c360f7d4 8cae5bb56a87 13652d5e20c0',
  'closed louder 48000': '4a94e9545a53 5ce86eb0a986 c69a1cf0edbc e09f786c4ada 817487f65a21',
  'closed phone 48000': '4c735c9b4656 104e92117794 c70113e301ee ff787aedac06',
  'rolledOff joint 48000': 'f90ecb649752 eb188d252218 d011f3519081 9453a5659f87 57c29952fc80',
  'rolledOff louder 48000': 'c07f372fd45c 9427cc3b6e2f 3b16cf6c1668 883b975eb126 35343fe0601b',
  'rolledOff phone 48000': 'f0796612a3e3 ebb562f0d86d 1e2db7d5edd9 13dd370e9857',
  'open joint 44100': 'cc7c00d42a6b 8d5520c88ca9',
  'closed joint 96000': '141f0b0385e8 c3d8a05a4ac8',
  'closed louder 44100': '15509d55201a a82f535ba5e3',
  'open louder 96000': '4d459f5ff7b5',
};

const found = {}, versions = new Set();
for (const [name, method, sampleRate, bandLimits] of cases) {
  found[`${name} ${method} ${sampleRate}`] = [];
  for (const bands of bandLimits) {
    const { results: [fit] } = await (method === 'phone' ? phone : website)({
      raw: headphones[name], targets: [target], kind: 'export', bands, method: method === 'phone' ? 'joint' : method, sampleRate,
    });
    versions.add(fit.engineVersion);
    found[`${name} ${method} ${sampleRate}`].push(createHash('sha256').update(JSON.stringify([fit.engineVersion, fit.preamp, fit.filters])).digest('hex').slice(0, 12));
  }
}
if (process.argv.includes('--print')) {
  for (const [name, values] of Object.entries(found)) console.log(`  '${name}': '${values.join(' ')}',`);
  console.error([...versions].join('\n'));
} else {
  assert.ok([...versions].some(version => version.includes('headroom')) && [...versions].some(version => version.endsWith('-v2')), 'Full and headroom mode both run');
  for (const [name, values] of Object.entries(found)) assert.equal(values.join(' '), digests[name], `${name}: the filters changed. Same filters need the same operations in the same order; other filters need a new version name.`);
  assert.deepEqual(Object.keys(found), Object.keys(digests));
  console.log(`PASS All-Band Fit and Louder give exactly the filters they gave before the speed work (${Object.values(found).flatMap(values => values).length} fits).`);
}
