// Setting a result aside, answering the question about it and a late confirmation each change up to three saved lists, and a
// browser can close or run out of space between any two of those writes. This check stops after every single write, opens the
// browser again, stops again during the recovery, and goes on until no new state turns up. In every state each result and each
// review must be there in full, and what the listener did not decide stays undecided. Then real tabs with full storage follow.
import assert from 'node:assert/strict';
import * as sync from '../../../site/lib/account-sync.mjs';
import { syncWorld } from '../../sync-browsers-fixture.mjs';

const TRIALS = 'target-lab-trials', REVIEWS = 'target-lab-browser-reviews', WAITING = 'yinyang-sync-waiting-v1', PAUSED = 'yinyang-account-sync-paused';
const LISTS = [TRIALS, REVIEWS, WAITING];
const review = (recordId, sequence = 1) => ({ sequence, recordKind: 'browser', recordId, action: 'restore', reason: `note ${sequence} on ${recordId}` });
const private_ = ({ sent: _, ...row }) => ({ ...row, recorded: false, researchRecorded: false });
const full = () => Object.assign(Error('The quota has been exceeded.'), { name: 'QuotaExceededError' });
const size = values => [...values].reduce((sum, [key, value]) => sum + key.length + value.length, 0);

/** Browser storage with a limit. As in a real browser, a value that shrinks always fits. `refuse` counts writes until one fails. */
function storage(values, limit, refuse = Infinity) {
  const saved = new Map(values), states = [];
  let writes = 0;
  const wrote = () => { states.push(new Map(saved)); };
  return {
    saved, states, get writes() { return writes; },
    getItem: key => saved.get(key) ?? null,
    removeItem(key) { if (saved.delete(key)) wrote(); },
    setItem(key, value) {
      const growth = value.length - (saved.get(key)?.length ?? -key.length);
      if (++writes === refuse || growth > 0 && size(saved) + growth > limit) throw full();
      saved.set(key, value);
      wrote();
    },
  };
}
const read = (values, key) => JSON.parse(values.get(key) ?? (key === WAITING ? '{"trials":[],"reviews":[]}' : '[]'));
const shown = values => LISTS.map(key => values.get(key) ?? '').join('\n');
const attempt = work => { try { work(); return null; } catch (error) { assert.equal(error.name, 'QuotaExceededError', error.stack); return error; } };

const note = 'x'.repeat(5000);
const confirmed = { id: 'confirmed', recorded: true, serverTrialId: 'vote', notes: note }, open = { id: 'open', recorded: false, researchRecorded: true, notes: 'short' };
const sent = { id: 'sent', recorded: false, researchRecorded: false, sent: true, notes: note.slice(0, 900) }, other = { id: 'other', recorded: false, notes: 'unrelated' };
const SETS = { 'one confirmed result': [confirmed], 'one unconfirmed result': [sent], 'three results': [confirmed, sent, open] };
/** The saved data before anything waits, or with some results waiting already. */
function data(rows, waiting = []) {
  const notes = rows => rows.flatMap(row => [review(row.id, 1), review(row.id, 2)]);
  const values = new Map([[TRIALS, JSON.stringify([other, ...rows])], [REVIEWS, JSON.stringify([review('other'), ...notes(rows)])], ['yinyang-extra', 'pad']]);
  if (waiting.length) values.set(WAITING, JSON.stringify({ trials: waiting, reviews: notes(waiting) }));
  return values;
}

const total = { states: 0, runs: 0, refused: 0 };
/**
 * Stop `work` after each write, and the recovery after each of its writes, until every state was seen. `known` are the results the
 * state must hold: each with all versions that are right for it. The recovery is what the next check does first.
 */
function everyInterruption(values, limit, work, known, message) {
  const seen = new Set(), queue = [];
  const check = (state, when) => {
    const trials = read(state, TRIALS), waiting = read(state, WAITING), notes = [...read(state, REVIEWS), ...waiting.reviews].map(row => JSON.stringify(row));
    for (const [id, versions] of Object.entries(known)) {
      const copies = [...trials, ...waiting.trials].filter(row => row.id === id);
      assert.ok(copies.length, `${message}, ${when}: ${id} is nowhere`);
      for (const copy of copies) assert.ok(versions.some(version => JSON.stringify(version) === JSON.stringify(copy)), `${message}, ${when}: ${id} changed to ${JSON.stringify(copy).slice(0, 160)}`);
      for (const sequence of id === 'other' ? [1] : [1, 2]) assert.ok(notes.includes(JSON.stringify(review(id, sequence))), `${message}, ${when}: review ${sequence} of ${id} is nowhere`);
    }
    if (!seen.has(shown(state))) { seen.add(shown(state)); queue.push(state); }
  };
  const run = (from, action, when) => {
    const whole = storage(from, limit), error = attempt(() => action(whole));
    whole.states.forEach((state, index) => check(state, `${when}, closed after write ${index + 1}`));
    check(whole.saved, `${when}, ${error ? 'refused' : 'finished'}`);
    if (error) total.refused++;
    // Another tab can take the last space at any time, so each write can fail although there seemed to be room.
    for (let refuse = 1; refuse <= whole.writes; refuse++) {
      const broken = storage(from, limit, refuse);
      attempt(() => action(broken));
      broken.states.forEach((state, index) => check(state, `${when}, write ${refuse} failed, closed after write ${index + 1}`));
      check(broken.saved, `${when}, write ${refuse} failed`);
    }
    total.runs++;
  };
  run(values, work, 'first run');
  const states = [];
  while (queue.length) { const state = queue.pop(); states.push(state); run(state, storage => sync.parkMissingRows(storage), 'recovery'); }
  total.states += states.length;
  return states;
}
/** What the listener has after everything went through: each result once, with its reviews beside it. */
function assertTidy(values, { listed, waiting }, message) {
  const trials = read(values, TRIALS), apart = read(values, WAITING), order = rows => rows.map(row => JSON.stringify(row)).sort();
  assert.deepEqual([order(trials), order(apart.trials)], [order([other, ...listed]), order(waiting)], message + ': results');
  const notes = rows => order(rows.flatMap(row => row.id === 'other' ? [review('other')] : [review(row.id, 1), review(row.id, 2)]));
  assert.deepEqual([order(read(values, REVIEWS)), order(apart.reviews)], [notes([other, ...listed]), notes(waiting)], message + ': reviews');
}
const enough = values => storage(values, Infinity);
const room = [0, 40, 200, 1200, 6000, 6400, 12500, Infinity];

for (const [name, rows] of Object.entries(SETS)) for (const spare of room) for (const earlier of [false, true]) {
  // One result can wait already when others are set aside.
  const waiting = earlier ? [{ id: 'earlier', recorded: true, notes: 'waits' }] : [], start = data(rows, waiting), limit = size(start) + spare;
  const ids = new Set(rows.map(row => row.id)), all = [...waiting, ...rows], at = `${name}, ${spare} characters free${earlier ? ', one waits already' : ''}`;
  const unchanged = Object.fromEntries([other, ...all].map(row => [row.id, [row]]));
  const parked = everyInterruption(start, limit, storage => sync.parkMissingRows(storage, ids), unchanged, `Setting aside: ${at}`);
  for (const state of parked) {
    // The next check asks the server again, and with room everything ends up in one place.
    const again = enough(state);
    sync.parkMissingRows(again);
    sync.parkMissingRows(again, ids);
    assertTidy(again.saved, { listed: [], waiting: all }, `Setting aside again: ${at}`);
    assert.deepEqual(sync.missingRows(again).map(row => row.id).sort(), all.map(row => row.id).sort(), at);
  }
  const direct = storage(start, limit), refused = attempt(() => sync.parkMissingRows(direct, ids));
  if (spare === Infinity || spare === 12500) assert.equal(refused, null, at);
  // Room for the longest result is enough for all of them, one group after the other.
  if (spare === 6000) assert.equal(refused, null, at);
  if (spare === 0) assert.ok(refused, at);
  if (refused) {
    assert.match(refused.message, /out of saved-data space.*retained.*Free browser storage/i, 'The message says what happened and what helps');
    if (rows.length === 1) assert.equal(shown(direct.saved), shown(start), at + ': nothing changed');
  } else assertTidy(direct.saved, { listed: [], waiting: all }, at);
}

for (const [name, rows] of Object.entries(SETS)) for (const spare of room) {
  const start = data([], rows), limit = size(start) + spare, ids = rows.map(row => row.id), at = `${name}, ${spare} characters free`;
  // Keep. Until the listener's answer is saved in full, the question can come back, and nothing is gone.
  const versions = Object.fromEntries([[other.id, [other]], ...rows.map(row => [row.id, [row, private_(row)]])]);
  const keep = storage => { sync.settleMissingRows(storage, ids, true); sync.parkMissingRows(storage); };
  for (const state of everyInterruption(start, limit, keep, versions, `Keeping: ${at}`)) {
    const asked = sync.missingRows(enough(state)).map(row => row.id), listed = read(state, TRIALS).map(row => row.id);
    const decided = read(state, WAITING).decided ?? [], reviewed = read(state, REVIEWS).map(row => row.recordId);
    for (const id of ids) {
      assert.ok(asked.includes(id) !== (listed.includes(id) || decided.includes(id)), `${at}: ${id} is either kept or asked about`);
      // An older tab uploads whatever the ordinary lists hold.
      assert.ok(!asked.includes(id) || !listed.includes(id) && !reviewed.includes(id), `${at}: no list shows a part of ${id} before the answer`);
    }
    const again = enough(state);
    sync.parkMissingRows(again);
    sync.settleMissingRows(again, ids, true);
    sync.parkMissingRows(again);
    assertTidy(again.saved, { listed: rows.map(private_), waiting: [] }, `Keeping again: ${at}`);
  }
  // The answer is one write. If that does not fit, nothing changed.
  const answer = storage(start, limit), unsaved = attempt(() => sync.settleMissingRows(answer, ids, true));
  assert.equal(answer.states.length, unsaved ? 0 : 1, at);
  const direct = storage(start, limit), refused = attempt(() => keep(direct));
  if (refused && !unsaved) assert.deepEqual([sync.missingRows(direct), sync.setAsideRows(direct).length + read(direct.saved, TRIALS).length - 1], [[], rows.length], at + ': the answer stays while there is no room to list the results');
  if (spare === 0) assert.ok(refused, at);
  if (spare >= 6000) assert.equal(refused, null, at);
  if (!refused) assertTidy(direct.saved, { listed: rows.map(private_), waiting: [] }, at);

  // Remove needs no room at all, and is done with one write.
  const removed = storage(start, limit);
  sync.settleMissingRows(removed, ids, false);
  assert.equal(removed.states.length, 1, at);
  assertTidy(removed.saved, { listed: [], waiting: [] }, at + ', removed');
  // It also works while a result is still in both places because setting it aside was interrupted.
  const between = enough(data(rows, rows));
  sync.settleMissingRows(between, ids, false);
  for (const state of between.states.slice(0, -1)) assert.ok(ids.every(id => read(state, WAITING).trials.some(row => row.id === id)), at + ': until the last write the result still waits');
  assert.deepEqual(rows.map(row => read(between.saved, WAITING).trials.some(item => item.id === row.id)), rows.map(() => false));

  // A late confirmation puts the result back with its reviews.
  for (const row of rows) {
    const sure = { ...private_(row), recorded: row.recorded, researchRecorded: true }, before = data([], rows);
    const known = Object.fromEntries([[other.id, [other]], ...rows.map(item => [item.id, item === row ? [item, sure] : [item]])]);
    for (const state of everyInterruption(before, limit, storage => { sync.saveSentRow(storage, sure); sync.parkMissingRows(storage); }, known, `Late confirmation of ${row.id}: ${at}`)) {
      const again = enough(state);
      sync.saveSentRow(again, sure);
      sync.parkMissingRows(again);
      assertTidy(again.saved, { listed: [sure], waiting: rows.filter(item => item !== row) }, `Late confirmation again: ${at}`);
    }
  }
}

{
  // Reviews that wait without their result go back to the list, and are not dropped with the last answer.
  const stray = enough(new Map([[TRIALS, '[]'], [WAITING, JSON.stringify({ trials: [open], reviews: [review('open'), review('gone')] })]]));
  sync.settleMissingRows(stray, ['open'], false);
  sync.parkMissingRows(stray);
  assert.deepEqual([read(stray.saved, REVIEWS), stray.getItem(WAITING), stray.getItem(TRIALS)], [[review('gone')], null, '[]']);
}

// Real tabs. A browser without room for setting a result aside stops syncing, for update286 tabs too, and says why. With room again it asks.
for (const spare of [0, 200]) for (const protectedAccount of [false, true]) {
  const world = await syncWorld({ protectedAccount }), a = await world.browser(), b = await world.browser(), what = `${spare} characters free`;
  a.save(TRIALS, { id: 'shared', recorded: false });
  await a.check();
  await b.check();
  const old = await a.oldTab(), page = a.listen(), id = await page.choose(2, 'unheard', 'unheard');
  a.save(TRIALS, { ...a.rows(TRIALS).find(row => row.id === id), notes: note });
  a.values.set(REVIEWS, JSON.stringify([review(id)]));
  await world.erase('run', id);
  a.fill(spare);
  const before = shown(a.values), nowhereElse = async when => {
    assert.ok(!JSON.stringify([(await world.account()).values, ...b.values]).includes(id), `${what}, ${when}: only in its own browser`);
  };
  await a.check();
  assert.equal(shown(a.values), before, what + ': nothing changed');
  assert.match(a.status, /^Automatic sync is paused on this browser\. .*no space.*Free/, what);
  for (const tab of [old, b, a, old, b]) { await tab.check(); await nowhereElse('paused'); }
  assert.match(a.status, /no space.*Free/, what + ': the reason stays');
  await a.open('/my-profile');
  assert.match(a.status, /no space.*Free/, what + ': also after a reload');
  // Resumed without more room: it stops again before anything leaves the browser.
  a.values.delete(PAUSED);
  await a.check();
  assert.equal(a.values.get(PAUSED), 'true');
  assert.equal(shown(a.values), before);
  a.limit = Infinity;
  a.values.delete(PAUSED);
  for (const tab of [a, old, b]) await tab.check();
  await nowhereElse('with room again');
  assert.deepEqual([a.missing(), a.waiting().reviews.length], [[id], 1], what);
  // The listener's own pause has no such reason.
  a.values.set(PAUSED, 'true');
  await a.check();
  assert.doesNotMatch(a.status, /no space/);
  a.values.delete(PAUSED);
  a.answer(true);
  for (const tab of [old, a, b, a]) await tab.check();
  assert.deepEqual(b.rows(TRIALS).filter(row => row.id === id).map(row => [row.sent, row.researchRecorded, row.notes.length]), [[undefined, false, 5000]], what);
  assert.equal(b.rows(REVIEWS).length, 1);
}

console.log(`PASS interrupted and refused writes: ${total.states} states after ${total.runs} runs, each closed or refused at every write and again during recovery, ${total.refused} of them without enough space. No result or review was lost, doubled or decided without the listener. Full storage pauses Sync for current and update286 tabs.`);
