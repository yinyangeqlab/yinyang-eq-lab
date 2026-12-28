// My Data clears the browser while Sync is at work. Whatever step the check is at, in a current tab or in one from update286,
// nothing of the saved data may be there afterwards: neither results nor the saved Sync state. If a check never ends, My Data
// says so. The first argument runs one part: steps or stops. Runs the page's own code for clearing and both versions of the Sync client against the real routes.
import assert from 'node:assert/strict';
import { syncWorld } from '../../sync-browsers-fixture.mjs';

const TRIALS = 'target-lab-trials', EQS = 'target-lab-library-eqs-v1', REVIEWS = 'target-lab-browser-reviews', PAUSED = 'yinyang-account-sync-paused';
const SAVED = [TRIALS, EQS, REVIEWS, 'yinyang-sync-waiting-v1', 'yinyang-account-sync-base-v1'];

const part = process.argv[2];
assert.ok(!part || ['steps', 'stops'].includes(part), 'The parts are steps and stops.');

/** A browser with an update286 tab, one unsynced EQ, one new result from B, and one result that was deleted before Sync saw it. */
async function start() {
  const world = await syncWorld(), a = await world.browser(), b = await world.browser(), id = crypto.randomUUID();
  a.save(TRIALS, { id: 'mine', recorded: false });
  await a.check();
  const old = await a.oldTab();
  b.save(TRIALS, { id: 'from B', recorded: false });
  await b.check();
  world.submit('run', id);
  a.save(TRIALS, { id, recorded: false, sent: true });
  await world.erase('run', id);
  a.save(EQS, { id: 'eq', name: 'My EQ' });
  return { world, a, b, old };
}
const left = a => [...SAVED.filter(key => a.values.has(key)), ...a.base() ? ['the saved Sync state'] : []];

let cleared = 0;
if (part !== 'stops') for (const client of ['current', 'update286']) for (const finished of ['all', 'browser-paused']) {
  const names = new Set();
  for (let step = 1, more = true; more; step++) {
    const { a, old } = await start(), tab = client === 'current' ? a : old;
    let steps = 0, clearing = null;
    a.onStep = name => { if (++steps === step) { names.add(name); clearing = Promise.resolve(a.clearData(finished)); clearing.catch(() => {}); } };
    // The check may end with an error once its data is gone. Only what is left counts.
    await tab.check().catch(() => {});
    a.onStep = null;
    more = !!clearing;
    if (!more) continue;
    const at = `${finished}, ${client} tab, cleared at step ${step} (${[...names].at(-1)})`;
    const said = await clearing;
    assert.deepEqual(left(a), [], at);
    assert.equal(said, finished, at);
    if (finished === 'browser-paused') {
      assert.equal(a.values.get(PAUSED), 'true', `${at}: Sync stays paused`);
      for (const each of [a, old]) await each.check();
      assert.deepEqual(left(a), [], `${at}: a later check brings nothing back`);
    }
    cleared++;
  }
  if (client === 'current') for (const name of ['hold older tabs', 'release older tabs', 'older tabs released']) assert.ok(names.has(name), `${finished}: also cleared at "${name}"`);
}

// A check that was already waiting for its turn when the browser was cleared.
if (part !== 'stops') {
  const { a, old } = await start();
  let free;
  const busy = a.locks.request('', () => new Promise(resolve => { free = resolve; }));
  await new Promise(setImmediate);
  const clearing = a.clearData('browser-paused'), checks = [a.check(), old.check()];
  free();
  await Promise.all([busy, clearing, ...checks]);
  assert.deepEqual(left(a), [], 'Checks that waited bring nothing back');
}

// A check that never ends, and saved Sync state that cannot be cleared. Node would end while only the waiting time is left.
const awake = setInterval(() => {}, 1000);
if (part !== 'steps') for (const problem of ['busy', 'broken']) {
  const begin = async () => {
    const state = await start();
    if (problem === 'busy') void state.a.locks.request('', () => new Promise(() => {}));
    else state.a.breakBase = true;
    return state.a;
  };
  const kept = await begin(), before = JSON.stringify([...kept.values]);
  await assert.rejects(kept.clearData('browser', 50), problem === 'busy' ? /still running, so nothing was cleared/ : /Existing results are unchanged|unavailable/);
  assert.equal(JSON.stringify([...kept.values]), before, `${problem}: nothing was cleared`);
  const gone = await begin();
  assert.equal(await gone.clearData('all', 50), 'all-unfinished', `${problem}: My Data says that something may be left`);
  assert.deepEqual(SAVED.filter(key => gone.values.has(key)), [], `${problem}: what can go is gone`);
}
// Results without the saved Sync state would look new to the next check. So either everything goes or nothing does: when the time
// runs out at any step of the clearing, and when the database fails at any point of it. The EQ was deleted in B meanwhile.
const late = () => Object.assign(Error('late'), { name: 'TimeoutError' });
let halves = 0;
if (part !== 'steps') for (const held of [false, true]) for (const problem of ['late', 'broken once', 'broken from there on']) for (let at = 0, more = true; more; at++) {
  const world = await syncWorld(), a = await world.browser(), b = await world.browser(), limit = new AbortController(), where = `${problem} at ${at}${held ? ', older tabs stopped, with a leftover copy' : ''}`;
  a.save(EQS, { id: 'eq', name: 'My EQ' });
  for (const tab of [a, b]) await tab.check();
  b.remove(EQS, 'eq');
  await b.check();
  if (held) { await a.holdOlder(); a.values.set('yinyang-account-sync-base-v1', JSON.stringify(a.base())); }
  a.values.set(PAUSED, 'true');
  const before = JSON.stringify([...a.values]);
  let count = 0;
  const hit = () => problem === 'broken from there on' ? count++ >= at : count++ === at;
  if (problem === 'late') a.onStep = () => { if (hit()) limit.abort(late()); };
  else a.breakBase = hit;
  const said = await a.clearData('browser-paused', limit.signal).catch(error => error);
  await a.locks.request('', () => {});
  a.onStep = null;
  a.breakBase = false;
  more = count > at;
  if (said === 'browser-paused') assert.deepEqual(left(a), [], `${where}: it said that everything is gone`);
  else assert.deepEqual([problem !== 'late', JSON.stringify([...a.values]), !!a.base()], [true, before, true], `${where}: nothing was cleared, also not the saved Sync state`);
  if (more) halves++;
  a.values.delete(PAUSED);
  for (const tab of [a, b, a]) await tab.check();
  assert.deepEqual([a.rows(EQS), b.rows(EQS), (await world.account()).ids(EQS)], [[], [], []], `${where}: the EQ that was deleted in B stays deleted`);
}
assert.ok(part === 'steps' || halves >= 12, 'The clearing was stopped at every step');
// The limit ends while it waits. The page says that Sync is paused only if there was room to save that.
if (part !== 'steps') for (const room of [true, false]) {
  const { a } = await start(), limit = new AbortController();
  if (room) a.values.set(PAUSED, 'true');
  void a.locks.request('', () => new Promise(() => {}));
  const before = [JSON.stringify([...a.values]), JSON.stringify(a.base())], clearing = a.clearData('browser-paused', limit.signal);
  setTimeout(() => limit.abort(late()), 5);
  const said = (await clearing.catch(error => error)).message;
  assert.match(said, /nothing was cleared/);
  assert.equal(/paused/.test(said), room, 'It says that Sync is paused only if it is');
  assert.deepEqual([JSON.stringify([...a.values]), JSON.stringify(a.base())], before, 'Nothing was cleared');
}
clearInterval(awake);
console.log(`PASS clearing the browser during Sync: ${cleared} times, once at every step of a check, in current and update286 tabs, and stopped ${halves} times halfway. Nothing was left or came back, and My Data says so when it cannot finish.`);
