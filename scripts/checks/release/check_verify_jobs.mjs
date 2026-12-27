// npm run verify -- --jobs N: the same results in the same order as one at a time, the longest suites first,
// and a changed source file still stops the run. Uses a small made-up project; no suite of this one runs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseOptions, runVerification } from '../../verify.mjs';

const project = mkdtempSync(join(tmpdir(), 'yinyang-verify-jobs-'));
const started = () => readFileSync(join(project, 'artifacts/started'), 'utf8').trim().split('\n');
// Every suite notes its start, so a suite can wait for another one or see which ones run beside it.
const suites = {
  pass: '',
  fail: 'process.exitCode = 7;',
  hang: 'await new Promise(() => setInterval(() => {}, 1000));',
  'meet-a': 'await other("meet-b");',
  'meet-b': 'await other("meet-a");',
  change: 'await other("hang"); writeFileSync("changed.txt", "changed");',
  touch: 'utimesSync("package.json", new Date(), new Date());',
  'peqdb-package': 'if (running().length > 1) process.exitCode = 1; await sleep(150); if (running().length > 1) process.exitCode = 1;',
};
const helpers = id => `import { appendFileSync, existsSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
const sleep = ms => new Promise(done => setTimeout(done, ms)), running = () => readdirSync('artifacts/running');
const other = async id => { while (!existsSync('artifacts/seen-' + id)) await sleep(10); };
appendFileSync('artifacts/started', '${id}\\n'); writeFileSync('artifacts/seen-${id}', ''); writeFileSync('artifacts/running/${id}', '');
process.on('exit', () => rmSync('artifacts/running/${id}'));
`;
try {
  mkdirSync(join(project, 'scripts'));
  for (const name of ['.nvmrc', 'package.json']) copyFileSync(name, join(project, name));
  writeFileSync(join(project, '.gitignore'), 'artifacts/\n');
  for (const [id, body] of Object.entries(suites)) writeFileSync(join(project, `scripts/${id}.mjs`), helpers(id) + body + '\n');
  execFileSync('git', ['init', '--quiet'], { cwd: project });

  const entry = (id, extra = {}) => ({ id, path: `scripts/${id}.mjs`, runtime: 'node', args: [], profile: 'public', timeoutMs: 20000, requires: [], owner: 'tooling', scope: 'Made-up suite', ...extra });
  const verify = async (entries, options = {}) => {
    rmSync(join(project, 'artifacts'), { recursive: true, force: true });
    mkdirSync(join(project, 'artifacts/running'), { recursive: true });
    const printed = [], { report, reportPath } = await runVerification(project, { schemaVersion: 1, suites: entries }, entries, { ...options, onResult: result => printed.push(result.id) });
    assert.deepEqual(JSON.parse(readFileSync(reportPath, 'utf8')).suites, report.suites, 'The saved report is the final one');
    assert.deepEqual(report.suites.map(suite => suite.id), entries.map(suite => suite.id), 'The report keeps the order of the list');
    return { report, printed, statuses: report.suites.map(suite => suite.status) };
  };

  const registry = { suites: [entry('pass')] };
  assert.equal(parseOptions([], registry).jobs, 1, 'One at a time unless asked');
  assert.equal(parseOptions(['--jobs', '8'], registry).jobs, 8);
  for (const wrong of [['--jobs'], ['--jobs', '0'], ['--jobs', '1.5'], ['--jobs', '33'], ['--jobs', 'all'], ['--jobs', '--list']]) assert.throws(() => parseOptions(wrong, registry), /--jobs needs a number/);

  const mixed = [entry('hang', { timeoutMs: 700 }), entry('pass'), entry('fail'), entry('touch', { requires: ['missing-input'] })];
  const single = await verify(mixed), several = await verify(mixed, { jobs: 3 });
  assert.deepEqual(single.statuses, ['timeout', 'passed', 'failed', 'blocked']);
  assert.deepEqual(several.statuses, single.statuses, 'Side by side gives the same results');
  assert.deepEqual([single.printed, several.printed], [mixed.map(suite => suite.id), mixed.map(suite => suite.id)], 'Results are printed in the order of the list');
  assert.deepEqual([single.report.status, several.report.status, several.report.sourceUnchanged], ['failed', 'failed', true]);

  const together = [entry('peqdb-package', { timeoutMs: 60000 }), entry('meet-a'), entry('meet-b'), entry('touch', { timeoutMs: 30000 })];
  const met = await verify(together, { jobs: 2 });
  assert.deepEqual([met.report.status, met.report.error], ['passed', undefined], 'Suites run side by side, and a file with a new time but the same content is no change');
  assert.equal(started()[3], 'peqdb-package', 'The suite that writes into the source tree runs alone, at the end');
  await verify([entry('pass'), entry('fail'), entry('touch', { timeoutMs: 50000 }), entry('meet-a', { timeoutMs: 40000 }), entry('meet-b', { timeoutMs: 40000 })], { jobs: 2 });
  assert.deepEqual([started().slice(0, 2).sort(), started().slice(3).sort()], [['meet-a', 'touch'], ['fail', 'pass']], 'The longest suites start first');

  const changed = await verify([entry('hang'), entry('change'), entry('pass', { timeoutMs: 10000 })], { jobs: 2 });
  assert.deepEqual(changed.statuses, ['interrupted', 'passed', 'not-run'], 'A changed source file stops the suites that run and those that wait');
  assert.deepEqual([changed.report.status, changed.report.sourceUnchanged], ['failed', false]);
  assert.match(changed.report.error, /^Source changed during change; verification stopped$/);
  rmSync(join(project, 'changed.txt'));

  const controller = new AbortController(), interrupted = verify([entry('hang'), entry('meet-a'), entry('pass', { timeoutMs: 10000 })], { jobs: 2, signal: controller.signal });
  while (!(() => { try { return started().length === 2; } catch { return false; } })()) await new Promise(done => setTimeout(done, 10));
  controller.abort();
  assert.deepEqual((await interrupted).statuses, ['interrupted', 'interrupted', 'not-run'], 'Ctrl+C stops every suite');
} finally { rmSync(project, { recursive: true, force: true }); }
console.log('PASS verify --jobs: same results and order as one at a time, longest first, one suite alone, and a changed source or an interruption stops the run.');
