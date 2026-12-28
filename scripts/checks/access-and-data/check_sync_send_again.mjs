// An Open result reaches the server, its answer is lost, and the record is deleted on another device. Sync then asks whether to
// keep the result. "Send again" on the listening page is not an answer to that question: until the server confirms the result, or
// the listener keeps it, neither it nor its review leaves the browser, whichever tab checks first. Runs the page's own code for a
// choice, the current Sync client and the unchanged one of update286 against the real Sync routes.
import assert from 'node:assert/strict';
import { syncWorld } from '../../sync-browsers-fixture.mjs';

const TRIALS = 'target-lab-trials', REVIEWS = 'target-lab-browser-reviews', EQS = 'target-lab-library-eqs-v1', WAITING = 'yinyang-sync-waiting-v1';
const local = id => ({ id, recorded: false });
const review = recordId => ({ sequence: 1, recordKind: 'browser', recordId, action: 'restore', reason: 'my note' });
const names = (value, id) => JSON.stringify(value).includes(id);
const runs = (world, id) => world.sql.prepare('SELECT COUNT(*) count FROM listening_runs WHERE id=?').get(id).count;

/** Browser A with a current tab, an update286 tab and a listening tab whose result waits for an answer, and browser B. */
async function start({ mode = 'open', choice = 2, ...options } = {}) {
  const world = await syncWorld(options), a = await world.browser(), b = await world.browser();
  a.save(TRIALS, local('shared'));
  await a.check();
  await b.check();
  const old = await a.oldTab(), page = a.listen(mode), id = await page.choose(choice, 'unheard', 'unheard');
  assert.deepEqual(a.rows(TRIALS).filter(row => row.id === id).map(row => [row.sent, row.recorded, row.researchRecorded]), [[true, false, false]]);
  a.values.set(REVIEWS, JSON.stringify([review(id)]));
  await world.erase('run', id);
  await a.check();
  await b.check();
  const all = { world, a, b, old, page, id };
  await onlyInA(all, 'before');
  return all;
}
async function onlyInA({ world, a, b, id }, message) {
  assert.ok(!names((await world.account()).values, id), message + ': not in the account');
  assert.ok(!names([...b.values.values()], id), message + ': not in the other browser');
  assert.deepEqual([a.missing(), b.missing()], [[id], []], message + ': its own browser still asks, once');
  assert.deepEqual([a.waiting().trials.length, a.waiting().reviews.length], [1, 1], message + ': the result and its review wait together');
  assert.ok(!names(a.rows(TRIALS), id) && !names(a.rows(REVIEWS), id), message + ': nothing for an old tab to find');
}
/** The same in the account and in both browsers. `state` is null for a result that is gone. */
async function everywhere({ world, a, b, id }, state, message) {
  const account = (await world.account()).values;
  for (const [name, values] of [['account', account], ['A', Object.fromEntries(a.values)], ['B', Object.fromEntries(b.values)]]) {
    const rows = JSON.parse(values[TRIALS] ?? '[]').filter(row => row.id === id), notes = JSON.parse(values[REVIEWS] ?? '[]').filter(row => row.recordId === id);
    assert.deepEqual(rows.map(row => [!!row.recorded, !!row.researchRecorded, !!row.sent]), state ? [state] : [], `${message}: result in ${name}`);
    assert.equal(notes.length, state ? 1 : 0, `${message}: review in ${name}`);
  }
  assert.deepEqual([a.missing(), b.missing(), a.values.has(WAITING)], [[], [], false], message + ': nobody asks any more');
}
const PRIVATE = [false, false, false], CONFIRMED = [false, true, false];
const ORDERS = { 'update286 tab first': ({ old, a, b }) => [old, b, a, b], 'current tab first': ({ old, a, b }) => [a, b, old, b] };
const inOrder = async tabs => { for (const tab of tabs) await tab.check(); };

for (const [order, tabs] of Object.entries(ORDERS)) for (const protectedAccount of [false, true]) {
  for (const [answer, plan] of Object.entries({
    'no answer': ['lost', 'lost'], 'answers lost on the way back': ['unheard', 'unheard'], 'server errors': [500, 500], 'maintenance': [503, 503], 'a refusal': [422], 'the request limit': [429],
  })) for (const keep of [true, false]) {
    const all = await start({ protectedAccount }), { world, a, b, old, page, id } = all, what = `${order}, ${answer}, ${keep ? 'kept' : 'removed'}`;
    await page.sendAgain(...plan);
    await onlyInA(all, what + ', sent again');
    for (const tab of tabs(all)) { await tab.check(); await onlyInA(all, what); }
    // Other work goes on meanwhile, through both clients.
    a.save(TRIALS, local('from-a'));
    a.save(EQS, { id: 'eq' });
    b.save(TRIALS, local('from-b'));
    await inOrder([...tabs(all), a, old]);
    await onlyInA(all, what + ', beside other work');
    assert.deepEqual([a.ids(TRIALS), b.ids(TRIALS), b.ids(EQS)], [['from-a', 'from-b', 'shared'], ['from-a', 'from-b', 'shared'], ['eq']], what);
    // Asking for more retries changes nothing either.
    if (page.again) { await page.sendAgain('lost', 'lost'); await inOrder(tabs(all)); await onlyInA(all, what + ', sent a third time'); }
    a.answer(keep);
    await inOrder([...tabs(all), ...tabs(all)]);
    await everywhere(all, keep ? PRIVATE : null, what);
    assert.equal(runs(world, id), answer.startsWith('answers lost') ? 1 : 0, what);
  }

  {
    // The server confirms the retry. That settles the question: the result is back with its review, once.
    const all = await start({ protectedAccount }), { world, page, id } = all;
    await page.sendAgain('ok', 'ok');
    assert.match(page.message, /private owner research/);
    await inOrder([...tabs(all), ...tabs(all)]);
    await everywhere(all, CONFIRMED, order + ', confirmed');
    assert.equal(runs(world, id), 1);
  }
  {
    // Two tries without an answer, then one that is confirmed.
    const all = await start({ protectedAccount }), { page } = all;
    await page.sendAgain('lost', 'lost');
    await inOrder(tabs(all));
    await page.sendAgain('lost', 'ok', 'ok');
    await inOrder([...tabs(all), ...tabs(all)]);
    await everywhere(all, CONFIRMED, order + ', confirmed later');
  }

  // The listener answers the question while the retry is on its way. A late answer does not undo that decision.
  for (const keep of [true, false]) for (const [answer, plan, kept] of [
    ['confirmed', ['ok', 'ok'], CONFIRMED], ['refused', [422], PRIVATE], ['lost', ['lost'], PRIVATE], ['confirmed, unheard', ['unheard'], PRIVATE],
  ]) for (const synced of [true, false]) {
    const all = await start({ protectedAccount }), { a, page } = all, what = `${order}, ${keep ? 'kept' : 'removed'} before the retry is ${answer}, ${synced ? 'synced' : 'not synced'} in between`;
    const [first, ...rest] = plan;
    await page.sendAgain(async () => { a.answer(keep); if (synced) await inOrder(tabs(all)); return first; }, ...rest, ...first === 'lost' || first === 'unheard' ? ['lost'] : []);
    await inOrder([...tabs(all), ...tabs(all)]);
    await everywhere(all, keep ? kept : null, what);
  }
  {
    // The question is still open when the late confirmation arrives, and both clients checked in between.
    const all = await start({ protectedAccount }), { page } = all;
    await page.sendAgain(async () => { await inOrder(tabs(all)); await onlyInA(all, order + ', on its way'); return 'ok'; }, 'ok');
    await inOrder([...tabs(all), ...tabs(all)]);
    await everywhere(all, CONFIRMED, order + ', late confirmation');
  }
}

{
  // A Blind result goes the same way.
  const all = await start({ mode: 'blind', choice: 0 });
  await all.page.sendAgain('lost', 'lost');
  await inOrder([all.old, all.b, all.a, all.b]);
  await onlyInA(all, 'Blind');
  await all.page.sendAgain('ok', 422);
  await inOrder([all.old, all.b, all.a, all.b]);
  await everywhere(all, CONFIRMED, 'Blind, its record is confirmed');
}
for (const first of ['update286 tab first', 'current tab first']) {
  // Something wrote the unconfirmed result back into the ordinary list, as the page did before. The question is still open, so it is
  // set aside again. If an old tab was faster, it leaves the account and the other browser again.
  const all = await start(), { a, b, old, id } = all;
  a.save(TRIALS, a.waiting().trials[0]);
  assert.deepEqual(a.missing(), [id], 'It is still asked about');
  if (first.startsWith('update286')) { await old.check(); await b.check(); }
  await a.check();
  await b.check();
  await onlyInA(all, first + ', written back');
}
{
  // Another browser kept the same result as a private one: that answer counts here too.
  const all = await start(), { a, id } = all;
  a.save(TRIALS, local(id));
  await inOrder([a, all.b]);
  await everywhere(all, PRIVATE, 'kept elsewhere');
}
{
  // Without a deletion nothing waits. A result that may never have arrived syncs as before, and a retry confirms it everywhere.
  const world = await syncWorld(), a = await world.browser(), b = await world.browser(), page = a.listen();
  a.save(TRIALS, local('shared'));
  await a.check();
  const id = await page.choose(2, 'lost', 'lost');
  await inOrder([a, b]);
  assert.deepEqual(b.rows(TRIALS).filter(row => row.id === id).map(row => row.sent), [true]);
  await page.sendAgain('ok', 'ok');
  await inOrder([a, b]);
  assert.deepEqual([a, b].map(browser => browser.rows(TRIALS).filter(row => row.id === id).map(row => [row.sent, row.researchRecorded])), [[[undefined, true]], [[undefined, true]]]);
  const refused = await a.listen().choose(2, 422);
  await inOrder([a, b]);
  assert.deepEqual(b.rows(TRIALS).filter(row => row.id === refused).map(row => [row.sent, row.researchRecorded]), [[undefined, false]], 'A refused result is a private one');
  assert.deepEqual([a.missing(), b.missing()], [[], []]);
}
for (const [answer, plan, state] of [['a refusal', [422], null], ['no answer', ['lost', 'lost'], null], ['a confirmation', ['ok', 'ok'], CONFIRMED]]) {
  // Sync sets the result aside while its first request is still on the way.
  const world = await syncWorld(), a = await world.browser(), b = await world.browser(), page = a.listen(), other = crypto.randomUUID();
  world.submit('run', other);
  a.save(TRIALS, local('shared'));
  await inOrder([a, b]);
  const [first, ...rest] = plan, all = { world, a, b, old: await a.oldTab(), page };
  await page.choose(2, async () => {
    all.id = a.rows(TRIALS).find(row => row.sent).id;
    a.values.set(REVIEWS, JSON.stringify([review(all.id)]));
    await world.erase('run', other);
    await a.check();
    await onlyInA(all, 'first request on its way');
    return first;
  }, ...rest);
  await inOrder([all.old, b, a, b]);
  if (state) await everywhere(all, state, answer); else await onlyInA(all, answer);
}
{
  // The answer arrives when this browser has no room to put the result back. It keeps waiting with its review, and the page says so.
  const all = await start(), { a, page } = all;
  a.fill(0);
  await page.sendAgain('ok', 'ok');
  assert.equal(page.problem, 'Storage problem');
  await onlyInA(all, 'full storage');
}

console.log('PASS Send again while Sync asks about a result: no answer, a refusal, server errors and lost answers leave the question open for the current and the update286 client in both orders, a confirmation settles it once, and Keep and Remove hold when an answer arrives late. Synthetic SQLite only.');
