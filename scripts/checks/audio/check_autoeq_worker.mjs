// The background EQ worker: a failure costs time instead of All-Band Fit, and Louder doesn't repeat a search that was just made.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mock } from 'node:test';
import ts from 'typescript';

const urls = new Map();
/** `copy` names a separate copy of the modules, which starts without any kept search. */
function load(path, copy) {
  path = resolve(path);
  if (urls.has(copy + path)) return urls.get(copy + path);
  let code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  code = code.replace(/from ["']([^"']+)["']/g, (_all, name) => {
    if (!name.startsWith('.') && !name.startsWith('@/')) return `from ${JSON.stringify(name)}`;
    const file = name.startsWith('@/') ? resolve('site', name.slice(2)) : resolve(path, '..', name);
    return `from ${JSON.stringify(load(file.endsWith('.ts') ? file : file + '.ts', copy))}`;
  });
  const url = 'data:text/javascript;base64,' + Buffer.from(`${code}\n// ${copy}`).toString('base64');
  urls.set(copy + path, url);
  return url;
}
const lib = (name, copy = '') => import(load(`site/lib/${name}.ts`, copy));
const { createAutoEqService } = await lib('autoeq-client');
const { correction } = await lib('autoeq-fit');
const { response } = await lib('autoeq');
const { peakBoost } = await lib('preference-finalize');

const curve = shape => Array.from({ length: 300 }, (_, i) => 20 * 1000 ** (i / 299)).map(hz => [hz, shape(Math.log2(hz / 1000))]);
const bump = (octave, center, gain, width) => gain * Math.exp(-(((octave - center) / width) ** 2));
const raw = curve(o => (o < -3 ? 2.6 * (o + 3) : 0) + bump(o, 1.7, 6, .7) - bump(o, 2.4, 5, .15) + bump(o, 3.1, 4, .2) - bump(o, 4.1, 9, .4));
const target = curve(o => bump(o, -5, 6, 1.6) + bump(o, 1.6, 9, .9) - bump(o, 4, 6, .8));
const request = { raw, targets: [target], kind: 'export', bands: 5, method: 'joint', sampleRate: 48_000 };

// Louder starts from All-Band Fit's search. The work is counted in calls to Math.sinh, so a busy computer changes nothing.
const website = async copy => {
  const { createFitRunner } = await lib('autoeq-runner', copy), { fitLouderEq } = await lib('louder-fit', copy);
  return createFitRunner(() => { throw Error('The PEQdB engine is not part of this check.'); }, { website: true, louder: fitLouderEq });
};
const counted = async (run, method, bands) => {
  const sinh = Math.sinh;
  let work = 0;
  Math.sinh = value => { work++; return sinh(value); };
  try { const { results: [fit] } = await run({ ...request, method, bands }); return { fit, work }; }
  finally { Math.sinh = sinh; }
};
const together = await website('together'), close = {}, louder = {};
for (const bands of [5, 10]) close[bands] = await counted(together, 'joint', bands);
for (const bands of [5, 10]) {
  louder[bands] = await counted(together, 'louder', bands);
  const alone = await counted(await website(`louder ${bands}`), 'louder', bands);
  assert.deepEqual(louder[bands].fit, alone.fit, `${bands} bands: the same EQ with or without All-Band Fit before it`);
  assert.ok(close[bands].work > 0 && louder[bands].work > 0);
  assert.equal(close[bands].work + louder[bands].work, alone.work, `${bands} bands: Louder repeats nothing All-Band Fit has just done`);
}
// Headroom mode limits boost outside 20 Hz to 20 kHz, so it makes its own search, also for the same curves.
const headroom = async copy => (await lib('joint-fit', copy)).fitJointEq(raw, target, request.sampleRate, 5, 'headroom');
const limited = await headroom('together');
assert.deepEqual(limited, await headroom('headroom'));
assert.notDeepEqual(limited, close[5].fit.filters);

// The score and the preamp use the same sums as response(), to the last digit.
for (const { fit } of [close[5], close[10], louder[10]]) {
  const gain = hz => fit.filters.reduce((sum, filter) => sum + response(hz, filter, request.sampleRate), 0);
  const left = correction(raw, target, 'export').map(([hz, db]) => db - gain(hz)), level = left.reduce((sum, db) => sum + db, 0) / left.length;
  assert.equal(fit.rms, Math.sqrt(left.reduce((sum, db) => sum + (db - level) ** 2, 0) / left.length));
  assert.equal(fit.peakBoost, Math.max(peakBoost(fit.filters), ...Array.from({ length: 4097 }, (_, i) => gain(20 * 1000 ** (i / 4096)))));
}

let workers = [], blocked = false;
/** Stands in for the worker. It keeps what it is asked, and answers when told to. */
function makeWorker() {
  if (blocked) throw Error('Workers are blocked.');
  const worker = {
    asked: [], closed: false,
    postMessage(message) { this.asked.push(message); },
    terminate() { this.closed = true; },
    answer() {
      assert.equal(this.closed, false, 'This worker is still needed');
      const { id, request } = this.asked.shift();
      this.onmessage({ data: { id, results: [{ joint: close, louder }[request.method][5].fit] } });
    },
  };
  workers.push(worker);
  return worker;
}
const LIMIT = 20_000, IDLE = 30_000, stopped = /^Error: The EQ engine stopped\. Reload the page to try again\.$/;
let level = 0;
/** Another level each time, so no answer comes from the kept ones. */
const ask = (method = 'joint') => { level++; return { ...request, method, raw: raw.map(([hz, db]) => [hz, db + level]) }; };
const start = () => { workers = []; return createAutoEqService(makeWorker, LIMIT, IDLE); };
const failures = {
  'stops answering': () => mock.timers.tick(LIMIT),
  'reports an error': () => workers.at(-1).onerror(),
  'sends something unreadable': () => workers.at(-1).onmessageerror(),
};
mock.timers.enable({ apis: ['setTimeout'] });

for (const [name, fail] of Object.entries(failures)) {
  // Everything that waits for a failed worker is asked again, and PEQdB's fits keep their older fitter.
  const service = start(), fits = [service.fit(ask()), service.fit(ask('peqdb-precise')), service.fit(ask('louder'))];
  fail();
  assert.deepEqual(workers.map(worker => worker.closed), [true, false], `A worker that ${name} is replaced`);
  assert.deepEqual(workers[1].asked.map(({ request }) => request.method), ['joint', 'louder']);
  assert.equal((await fits[1])[0].engine, 'legacy');
  workers[1].answer(); workers[1].answer();
  assert.deepEqual((await Promise.all([fits[0], fits[2]])).map(([fit]) => fit), [close[5].fit, louder[5].fit]);
  const older = service.fit(ask('peqdb-precise'));
  assert.equal(workers[1].asked.length, 0, 'PEQdB is not tried again until reload');
  assert.equal((await older)[0].engine, 'legacy');

  // An answer starts the count again. Two failures in a row end it, for Louder as well.
  for (let i = 0; i < 3; i++) { const fit = service.fit(ask()); fail(); workers.at(-1).answer(); await fit; }
  const last = service.fit(ask()), made = workers.length;
  fail(); fail();
  await assert.rejects(last, stopped);
  for (const method of ['joint', 'louder']) await assert.rejects(service.fit(ask(method)), stopped);
  assert.equal(workers.length, made + 1, 'After two failures in a row no other worker is started');
  assert.ok(workers.every(worker => worker.closed));
  service.dispose();

  // A failure while only PEQdB waits says nothing about All-Band Fit.
  const other = start(), peqdb = other.fit(ask('peqdb-precise'));
  fail();
  assert.equal((await peqdb)[0].engine, 'legacy');
  const fit = other.fit(ask()); fail(); workers.at(-1).answer(); await fit;
  other.dispose();
}

// A browser that blocks workers says so at once.
blocked = true;
const none = start();
await assert.rejects(none.fit(ask()), stopped);
assert.equal((await none.fit(ask('peqdb-precise')))[0].engine, 'legacy');
none.dispose();
blocked = false;

// Another request is no sign of life, so it doesn't extend the limit.
const stuck = start(), early = stuck.fit(ask()); mock.timers.tick(LIMIT - 1); const late = stuck.fit(ask()); mock.timers.tick(1);
assert.equal(workers.length, 2); workers[1].answer(); workers[1].answer(); await Promise.all([early, late]); stuck.dispose();
// The limit is for one answer. A list that takes longer in all is still being worked on.
const slow = start(), list = Array.from({ length: 4 }, () => slow.fit(ask()));
for (let i = 0; i < 4; i++) { mock.timers.tick(LIMIT - 1); workers[0].answer(); }
assert.equal((await Promise.all(list)).length, 4);
// The answer to a cancelled fit also shows that the worker is going.
const cancelled = new AbortController(), dropped = slow.fit(ask(), cancelled.signal), next = slow.fit(ask());
mock.timers.tick(LIMIT - 1); cancelled.abort();
await assert.rejects(dropped, { name: 'AbortError' });
workers[0].answer(); mock.timers.tick(LIMIT - 1); workers[0].answer(); await next;
// It stays open for the next fit, and closes when none comes.
mock.timers.tick(IDLE - 1); const soon = slow.fit(ask()); mock.timers.tick(LIMIT - 1); workers[0].answer(); await soon;
assert.deepEqual([workers.length, workers[0].closed], [1, false]);
mock.timers.tick(IDLE);
assert.equal(workers[0].closed, true);
// Leaving the page while a failed worker's fit is made again stops that too.
const leaving = new AbortController(), unwanted = slow.fit(ask(), leaving.signal);
mock.timers.tick(LIMIT); leaving.abort();
await assert.rejects(unwanted, { name: 'AbortError' });
assert.deepEqual(workers.map(worker => worker.closed), [true, true, true]);
slow.dispose();
mock.timers.reset();
console.log('PASS EQ worker: a failed one is replaced once, slow lists finish, two failures in a row say so, and Louder reuses All-Band Fit\'s search.');
