// A tab that was opened under update286 stays open after an update and cannot be changed. It syncs on its own, and it can take
// back a pause that the current site set. This check lets such a tab go first at every moment where the current site is not done:
// after a pause without storage space, and after every single write while results are set aside, kept, removed or confirmed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { syncWorld } from '../../sync-browsers-fixture.mjs';

const TRIALS = 'target-lab-trials', REVIEWS = 'target-lab-browser-reviews', PRESETS = 'target-lab-library-eqs-v1', PAUSED = 'yinyang-account-sync-paused';
const uuid = () => crypto.randomUUID(), note = 'a'.repeat(5000);
const review = (recordId, reason = 'marker') => ({ sequence: 1, recordKind: 'browser', recordId, action: 'restore', reason });
const eq = { id: 'eq', name: 'My EQ', source: 'User', filters: [{ type: 'PK', hz: 1000, gain: 1, q: 1 }], preamp: -3 };
const count = (rows, id) => rows.filter(row => (row.id ?? row.recordId) === id).length;
const text = value => JSON.stringify(value);

/** Two browsers with a shared result, and in A an Open result whose answer never came. It was deleted before Sync saw it. */
async function start({ sure = false, spare = Infinity, protectedAccount = false } = {}) {
  const world = await syncWorld({ protectedAccount }), a = await world.browser(), b = await world.browser(), id = uuid();
  a.save(TRIALS, { id: 'shared', recorded: false });
  await a.check();
  await b.check();
  const old = await a.oldTab();
  world.submit('run', id);
  a.save(TRIALS, { id, recorded: false, researchRecorded: sure, ...!sure && { sent: true }, notes: note });
  a.values.set(REVIEWS, text([review(id)]));
  a.save(TRIALS, { id: 'private', recorded: false });
  a.save(PRESETS, eq);
  await world.erase('run', id);
  if (spare !== Infinity) a.fill(spare);
  a.sent.length = b.sent.length = 0;
  return { world, a, b, old, id };
}
/** How often a result and its review are in the account, in B and in the lists of A, and whether A asks. */
async function look({ world, a, b, id }) {
  const account = (await world.account()).values, rows = (values, key) => JSON.parse(values[key] ?? '[]');
  return { account: [count(rows(account, TRIALS), id), count(rows(account, REVIEWS), id)], b: [count(b.rows(TRIALS), id), count(b.rows(REVIEWS), id)], asks: a.missing().includes(id) };
}
/** Nothing of an open question may leave its browser, not even for a moment: neither in a request nor in the account. */
async function assertStaysHere(state, when) {
  const seen = await look(state), { a, b, id } = state;
  assert.deepEqual([seen.account, seen.b], [[0, 0], [0, 0]], `${when}: neither the result nor its review is in the account or in B`);
  assert.ok(![...a.sent, ...b.sent].some(body => body.includes(note) || body.includes(`"recordId\\\\":\\\\"${id}`) || body.includes('marker')), `${when}: no request held any of it`);
}
/** The complete result and its review are still in A, wherever that is. */
function assertWhole({ a, id }, when) {
  const waiting = a.waiting(), results = [...a.rows(TRIALS), ...waiting.trials].filter(row => row.id === id), reviews = [...a.rows(REVIEWS), ...waiting.reviews].filter(row => row.recordId === id);
  assert.ok(results.length && results.every(row => row.notes === note), `${when}: the result is in A in full`);
  assert.ok(reviews.length && reviews.every(row => text(row) === text(review(id))), `${when}: its review is in A in full`);
}
function assertUnrelated({ a }, when) {
  assert.equal(count(a.rows(TRIALS), 'private'), 1, `${when}: the other result is in A`);
  assert.deepEqual(a.rows(PRESETS), [eq], `${when}: the saved EQ is in A`);
}

// The old tab reads its saved Sync state exactly as the published update286 does.
assert.match(readFileSync('scripts/update286-sync-client/account-sync-cache.mjs', 'utf8'), /indexedDB\.open\('yinyang-private-sync', 1\)/);

// `resume`, `closing`, `recovery` or `release` as an argument runs one part, and a second argument the operations, with commas.
const [part, only] = process.argv.slice(2);
let resumes = 0;
if (!part || part === 'resume') for (const protectedAccount of [false, true]) for (const spare of [0, 200, Infinity]) for (const freed of spare === Infinity ? [true] : [false, true])
  for (const reopened of [false, true]) for (const first of ['update286', 'update287']) {
    const state = await start({ spare, protectedAccount }), { world, a, b, old } = state;
    const ample = spare === Infinity, at = `Resume, ${ample ? 'enough' : spare} characters free${freed ? ', then freed' : ''}${reopened ? ', current tab closed' : ''}, ${first} first`;
    await a.check();
    // With enough space the result is set aside, and here the listener pauses.
    if (ample) a.values.set(PAUSED, 'true'); else assert.match(a.status, /paused.*no space/, at);
    await old.check();
    assertWhole(state, at + ', paused');
    assertUnrelated(state, at + ', paused');
    if (freed) a.limit = Infinity;
    // What "Resume this browser" does in both versions.
    a.values.delete(PAUSED);
    const now = () => reopened ? a.open('/my-profile') : a.check();
    // The saved state survives the release. Without it a deletion in another browser could come back.
    const kept = async () => assert.equal(a.base()?.epoch, (await world.account()).epoch, at + ': the saved Sync state belongs to the account copy');
    if (ample) await kept();
    for (const step of first === 'update286' ? [() => old.check(), () => old.check(), () => b.check()] : [now, () => old.check(), () => b.check()]) {
      await step();
      if (step === now && freed) await kept();
      assertWhole(state, at);
      assertUnrelated(state, at);
      await assertStaysHere(state, at);
      resumes++;
    }
    // The stopped tab fails again and again, and its waiting time does not hold up the current one.
    if (first === 'update286') { await old.check(); await (reopened ? a.open('/my-profile') : a.check(3000)); assert.match(a.status, freed ? /matches the account/ : /no space/, at); }
    if (!freed) {
      assert.equal(a.values.get(PAUSED), 'true', at + ': paused again');
      a.limit = Infinity;
      a.values.delete(PAUSED);
      await old.check();
      assertWhole(state, at);
      assertUnrelated(state, at);
      await now();
    }
    for (const tab of [b, old, a, b]) { await tab.check(); await assertStaysHere(state, at + ', settled'); }
    assertWhole(state, at + ', settled');
    assert.ok((await look(state)).asks, at + ': the question is open');
    for (const browser of [a, b]) assert.deepEqual([count(browser.rows(TRIALS), 'private'), browser.rows(PRESETS)], [1, [eq]], at + ': the other work synced');
    // The old tab syncs again too, without a reload.
    a.save(TRIALS, { id: 'later', recorded: false });
    await old.check();
    assert.match(old.status, /matches the account/, at);
    assert.deepEqual((await world.account()).ids(TRIALS), ['later', 'private', 'shared'], at);
    // An entry deleted in B is not brought back by the way the saved state was handled.
    await b.check();
    b.remove(PRESETS, 'eq');
    await b.check();
    await (first === 'update286' ? old : a).check();
    assert.deepEqual([a.rows(PRESETS), (await world.account()).ids(PRESETS)], [[], []], at);
  }

let closed = 0;
const steps = {
  'Set aside': { prepare: async () => {}, act: ({ a }) => a.check() },
  Keep: { prepare: ({ a }) => a.check(), act: async ({ a }) => { await a.answer(true); await a.check(); } },
  Remove: { prepare: ({ a }) => a.check(), act: async ({ a }) => { await a.answer(false); await a.check(); } },
  'Late confirmation': { prepare: ({ a }) => a.check(), act: async ({ world, a, id }) => { world.submit('run', id); await a.confirm({ id, recorded: false, researchRecorded: true, notes: note }); await a.check(); } },
};
/** Everything the listener could decide afterwards still works, and ends in one place. */
async function finish(state, name, at) {
  const { a, b, old } = state;
  a.limit = Infinity;
  a.values.delete(PAUSED);
  for (const tab of [a, b]) await tab.check();
  const seen = await look(state);
  if (seen.asks) {
    // The confirmation did not reach the saved data. The page is gone, so the listener answers.
    await assertStaysHere(state, at + ', recovered');
    assertWhole(state, at + ', recovered');
    await a.answer(name !== 'Remove' && name !== 'Set aside');
  }
  for (const tab of [a, old, b, a, b]) await tab.check();
  const end = await look(state), copies = name === 'Keep' || name === 'Late confirmation' ? 1 : 0;
  assert.deepEqual(end, { account: [copies, copies], b: [copies, copies], asks: false }, `${at}: the end`);
  if (copies) assert.deepEqual(b.rows(TRIALS).filter(row => row.id === state.id).map(row => [row.sent, row.researchRecorded, row.notes === note]), [[undefined, name === 'Late confirmation' && !seen.asks, true]], at);
  assert.deepEqual([a.waiting().trials, count(a.rows(TRIALS), 'private'), a.rows(PRESETS)], [[], 1, [eq]], at);
}
if (!part || part === 'closing') for (const [name, { prepare, act }] of Object.entries(steps)) if (!only || only.split(',').includes(name)) for (const spare of [0, 200, 6000, 100000]) for (const sure of [false, true]) for (const oldFirst of [true, false])
  for (let after = 1; after < 40; after++) {
    const state = await start({ sure }), { a, b, old } = state, at = `${name}, ${spare} characters free, ${sure ? 'confirmed' : 'unconfirmed'}, closed after write ${after}, ${oldFirst ? 'update286' : 'update287'} first`;
    await prepare(state);
    a.fill(spare);
    a.sent.length = 0;
    // The clock hints of Sync are no saved data, and they come between the writes that matter.
    let writes, refused = false;
    writes = await a.closeAfter(after, () => act(state).catch(error => { if (error.name !== 'QuotaExceededError') throw error; refused = true; }));
    const over = writes.length < after, removed = name === 'Remove' && !a.waiting().trials.length;
    // Keep is decided as soon as the question is gone. Before that nothing may leave the browser.
    for (const tab of oldFirst ? [old, b, old] : [a, old, b]) {
      const asked = a.missing().includes(state.id) || a.rows(TRIALS).some(row => row.id === state.id && row.sent);
      if (!removed) assertWhole(state, at);
      assertUnrelated(state, at);
      await tab.check();
      const seen = await look(state);
      if (asked && a.missing().includes(state.id) || removed) await assertStaysHere(state, at);
      assert.equal(seen.account[0], seen.account[1], `${at}: the account has the result and its review, or neither`);
      assert.equal(seen.b[0], seen.b[1], `${at}: B has the result and its review, or neither`);
      assert.ok(seen.account[0] <= 1);
    }
    if (!removed) assertWhole(state, at);
    await finish(state, name, at);
    closed++;
    if (over || refused) break;
  }

// The tab closes, and the tab that finishes its work closes too, after each of its own writes.
let twice = 0;
if (!part || part === 'recovery') for (const [name, { prepare, act }] of Object.entries(steps)) if (!only || only.split(',').includes(name)) for (const spare of [100000]) for (let after = 1, more = true; more; after++)
  for (let again = 1, left = true; left; again++) {
    const state = await start(), { a, b, old } = state, at = `${name}, ${spare} characters free, closed after write ${after}, then after write ${again} of the recovery`;
    await prepare(state);
    a.fill(spare);
    a.sent.length = 0;
    const first = await a.closeAfter(after, () => act(state).catch(error => { if (error.name !== 'QuotaExceededError') throw error; }));
    if (first.length < after) { more = false; break; }
    const removed = name === 'Remove' && !a.waiting().trials.length;
    a.limit = Infinity;
    a.values.delete(PAUSED);
    const second = await a.closeAfter(again, () => a.check());
    left = second.length === again;
    for (const tab of [old, b]) {
      const asked = a.missing().includes(state.id);
      if (!removed) assertWhole(state, at);
      assertUnrelated(state, at);
      await tab.check();
      const seen = await look(state);
      if (asked || removed) await assertStaysHere(state, at);
      assert.equal(seen.account[0], seen.account[1], `${at}: the account has the result and its review, or neither`);
      assert.equal(seen.b[0], seen.b[1], `${at}: B has the result and its review, or neither`);
    }
    await finish(state, name, at);
    twice++;
  }

// The browser closes while the stopped tabs are released. B then deletes the EQ before any tab of A has checked again, so only
// the saved Sync state of A says that the EQ was deleted and is not new.
let releases = 0;
const RELEASE = ['yinyang-account-sync-base-v1', 'release older tabs', 'older tabs released'];
if (!part || part === 'release') for (const name of ['Set aside', 'Keep']) for (const first of ['update286', 'update287', 'update287 reopened']) {
  let interrupted = 0;
  for (let after = 1, more = true; more; after++) {
    const state = await start(), { world, a, b, old } = state, { prepare, act } = steps[name];
    await prepare(state);
    const writes = await a.closeAfter(after, () => act(state));
    more = writes.length === after;
    if (!more || !RELEASE.includes(writes.at(-1))) continue;
    const at = `${name}, closed after write ${after} (${writes.at(-1)}), EQ deleted in B, ${first} first`;
    if (writes.at(-1) === 'older tabs released') assert.ok(a.base(), at + ': the new database has the saved state from its first moment');
    await b.check();
    assert.deepEqual(b.rows(PRESETS), [eq], at);
    b.remove(PRESETS, 'eq');
    await b.check();
    assert.deepEqual((await world.account()).ids(PRESETS), [], at);
    await (first === 'update286' ? old.check() : first === 'update287' ? a.check() : a.open('/my-profile'));
    assert.deepEqual((await world.account()).ids(PRESETS), [], `${at}: the EQ stays deleted in the account`);
    for (const tab of [a, old, b]) await tab.check();
    assert.deepEqual([a.rows(PRESETS), b.rows(PRESETS), (await world.account()).ids(PRESETS)], [[], [], []], `${at}: the end`);
    assert.match(old.status, /matches the account/, at);
    assert.equal(a.values.has('yinyang-account-sync-base-v1'), false, `${at}: no second copy of the saved state is left`);
    if (writes.at(-1) === 'release older tabs') interrupted++;
    releases++;
  }
  assert.ok(interrupted, `${name}, ${first} first: a release was interrupted`);
}
// Without room for the second copy nothing is deleted. The old tab stays stopped, and Sync goes on in the current one.
if (!part || part === 'release') {
  const state = await start(), { world, a, b, old } = state, at = 'No room to release';
  await a.check(); // The result is set aside, so what is left to do needs no room.
  await a.answer(false);
  await a.hold();
  a.fill(0);
  a.remove(TRIALS, 'private');
  await a.check();
  assert.match(a.status, /matches the account/, at);
  assert.equal(a.base()?.epoch, (await world.account()).epoch, at + ': the saved Sync state is still there');
  await b.check();
  assert.deepEqual(b.rows(PRESETS), [eq], at);
  b.remove(PRESETS, 'eq');
  await b.check();
  await old.check();
  assert.match(old.status, /Saved sync state could not be read/, at + ': the old tab is still stopped');
  await a.check();
  assert.deepEqual([a.rows(PRESETS), (await world.account()).ids(PRESETS)], [[], []], at);
  a.limit = Infinity;
  await a.check();
  await old.check();
  assert.match(old.status, /matches the account/, at + ': released once there is room');
}
// Account Sync and My Data read the saved state without the lock. Such a page can make the new database before the release does.
if (!part || part === 'release') for (const first of ['update286', 'update287', 'update287 reopened']) {
  const state = await start(), { world, a, b, old } = state, at = `Another page reads during the release, ${first} first`, reads = [];
  a.whileReleasing = () => { reads.push(a.readBase()); };
  await a.check();
  a.whileReleasing = null;
  assert.ok(reads.length, at + ': it read during the release');
  await Promise.all(reads);
  assert.equal(a.base()?.epoch, (await world.account()).epoch, at + ': the saved Sync state is still there');
  await b.check();
  b.remove(PRESETS, 'eq');
  await b.check();
  await (first === 'update286' ? old.check() : first === 'update287' ? a.check() : a.open('/my-profile'));
  assert.deepEqual((await world.account()).ids(PRESETS), [], `${at}: the EQ stays deleted in the account`);
  for (const tab of [a, old, b]) await tab.check();
  assert.deepEqual([a.rows(PRESETS), b.rows(PRESETS), (await world.account()).ids(PRESETS)], [[], [], []], `${at}: the end`);
}
// A second copy that a closed tab left behind must not keep a nearly full browser from syncing what fits without it.
if (!part || part === 'release') {
  let left = 0;
  for (let after = 1, more = true; more; after++) {
    const world = await syncWorld(), a = await world.browser(), b = await world.browser(), id = uuid(), at = `Closed after write ${after}, nearly full`;
    for (let i = 0; i < 20; i++) a.save(TRIALS, { id: 'saved' + i, recorded: false, notes: note });
    await a.check();
    await b.check();
    world.submit('run', id);
    a.save(TRIALS, { id, recorded: false, sent: true, notes: note });
    await world.erase('run', id);
    const writes = await a.closeAfter(after, () => a.check());
    more = writes.length === after;
    if (!a.values.has('yinyang-account-sync-base-v1')) continue;
    left++;
    a.save(TRIALS, { id: 'unsynced', recorded: false });
    a.fill(0);
    for (let i = 0; i < 8; i++) b.save(TRIALS, { id: 'new' + i, recorded: false, notes: note });
    await b.check();
    await a.open('/my-profile');
    await a.check();
    assert.match(a.status, /matches the account/, at);
    assert.equal(a.rows(TRIALS).length, 29, at + ': every result is here');
    assert.deepEqual(a.missing(), [id], at + ': the question is still open');
    assert.equal(a.values.has('yinyang-account-sync-base-v1'), false, at + ': the second copy is gone');
  }
  assert.ok(left >= 3, 'The second copy was left behind at every step of the release');
}

console.log(`PASS an open update286 tab against unfinished work of the current site: ${resumes} checks after Resume and ${closed} tabs closed after one of their writes, ${twice} more closed again during the recovery, and ${releases} while they released that tab. Nothing that waits for an answer left its browser, results and reviews stayed together, and unrelated results and EQs synced.`);
