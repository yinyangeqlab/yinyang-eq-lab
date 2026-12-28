// A tab that was opened under update286 stays open after the site is updated. It cannot be updated from here, so whatever it
// finds in the ordinary saved lists it uploads. A result that waits for the listener's answer must not reach the account or
// another browser through it. Runs the unchanged update286 Sync client beside the current one against the real routes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { missingRows, parkMissingRows, settleMissingRows } from '../../../site/lib/account-sync.mjs';
import { syncWorld } from '../../sync-browsers-fixture.mjs';

const TRIALS = 'target-lab-trials', REVIEWS = 'target-lab-browser-reviews', WAITING = 'yinyang-sync-waiting-v1';
const MATCHED = '✓ This browser matches the account', REFUSED = /belongs to another account or was erased\. Local data is unchanged/;
const uuid = () => crypto.randomUUID();
const local = id => ({ id, recorded: false });
const review = (sequence, recordId) => ({ sequence, recordKind: 'browser', recordId, action: 'restore', reason: 'my note' });
const names = (value, id) => JSON.stringify(value).includes(id);

for (const [file, hash] of Object.entries({
  'account-auto-sync.tsx': '60ee9c5a3222a2fa27f386d23f0b8f8d5965757c485ccda9a644d4b1ad05e9fd', 'account-sync-transfer.mjs': 'a5a557b46ee086179482938c724094d65e9a4eacc19a87da848705eb61e0eb15', 'account-sync.mjs': 'c0d307f60ba9f92207c07d8a6714d5089b8a3abcaf6278bd76a87aaedf54645c',
})) assert.equal(createHash('sha256').update(readFileSync('scripts/update286-sync-client/' + file)).digest('hex'), hash, `${file} is the one that update286 shipped`);

/** The three kinds of submitted result. `erase` deletes it in My Data. */
const KINDS = {
  'Open comparison': world => { const id = uuid(); world.submit('run', id); return { id, row: { id, recorded: false, researchRecorded: true, songTitle: 'Marker song' }, erase: () => world.erase('run', id) }; },
  'Open choice': world => { const id = uuid(); world.submit('open', id); return { id, row: { id, recorded: false, researchRecorded: true }, erase: () => world.erase('open', id) }; },
  'ranked result': world => { const id = uuid(), vote = uuid(); world.submit('vote', vote, { run: id }); return { id, row: { id, serverTrialId: vote, recorded: true }, erase: () => world.erase('vote', vote) }; },
};
/** Browser A with a current tab and an update286 tab, browser B, and one synced result. */
async function start(options) {
  const world = await syncWorld(options), a = await world.browser(), b = await world.browser();
  a.save(TRIALS, local('shared'));
  await a.check();
  await b.check();
  return { world, a, b, old: await a.oldTab() };
}
async function onlyInA({ world, a, b }, id, message) {
  assert.ok(!names((await world.account()).values, id), message + ': not in the account');
  assert.ok(!names([...b.values.values()], id), message + ': not in the other browser');
  assert.deepEqual([a.missing(), b.missing()], [[id], []], message + ': only its own browser asks');
}

for (const protectedAccount of [false, true]) for (const [kind, make] of Object.entries(KINDS)) for (const keep of [true, false]) {
  const all = await start({ protectedAccount }), { world, a, b, old } = all, result = make(world), what = `${kind}, ${keep ? 'kept' : 'removed'}`;
  a.save(TRIALS, result.row);
  a.values.set(REVIEWS, JSON.stringify([review(1, 'shared'), review(2, result.id)]));
  await result.erase();
  await a.check();
  await b.check();
  await onlyInA(all, result.id, what);
  // The old tab has work of its own, so it uploads both lists.
  a.save(TRIALS, local('from-old-tab'));
  a.values.set(REVIEWS, JSON.stringify([...a.rows(REVIEWS), review(3, 'from-old-tab')]));
  await old.check();
  assert.equal(old.status, MATCHED, what);
  await onlyInA(all, result.id, what + ', after the old tab');
  await b.check();
  assert.deepEqual(b.ids(TRIALS), ['from-old-tab', 'shared'], what + ': the other work of the old tab arrives');
  await onlyInA(all, result.id, what + ', after the other browser');
  // Another browser's work arrives through the old tab, and an unrelated deletion does not take the waiting result with it.
  const other = uuid();
  world.submit('run', other);
  b.save(TRIALS, local('from-b'), { id: other, recorded: false, researchRecorded: true });
  await b.check();
  await old.check();
  assert.ok(a.ids(TRIALS).includes('from-b'));
  await world.erase('run', other);
  await old.check();
  await onlyInA(all, result.id, what + ', after an unrelated deletion');
  // The answer to an upload of the old tab is lost. It tries again.
  a.save(TRIALS, local('offline'));
  a.online = false;
  await old.check();
  a.online = true;
  a.beforeCommit = () => { throw Error('connection lost'); };
  await old.check();
  await old.check();
  assert.equal(old.status, MATCHED, what);
  await onlyInA(all, result.id, what + ', after a retry');

  a.answer(keep);
  for (let round = 0; round < 2; round++) for (const tab of [old, a, b]) await tab.check();
  const expected = ['from-b', 'from-old-tab', 'offline', 'shared', ...keep ? [result.id] : []].sort();
  for (const [name, found] of [['account', (await world.account()).ids(TRIALS)], ['A', a.ids(TRIALS)], ['B', b.ids(TRIALS)]]) assert.deepEqual(found, expected, `${what}: ${name}`);
  assert.deepEqual([a.missing(), b.missing(), a.values.has(WAITING)], [[], [], false], what + ': the question is answered everywhere');
  assert.equal(b.rows(REVIEWS).some(row => row.recordId === result.id), keep, what + ': the review goes where the result goes');
  if (keep) assert.deepEqual(b.rows(TRIALS).filter(row => row.id === result.id).map(row => [row.recorded, row.researchRecorded]), [[false, false]], what + ': as a private result');
}

for (const [kind, make] of Object.entries(KINDS)) {
  // The old tab checks first, before a current tab has seen that the record is gone: the account refuses the row.
  const all = await start(), { world, a, b, old } = all, result = make(world);
  await result.erase();
  for (const tab of [a, b, old]) await tab.check();
  a.save(TRIALS, result.row, local('beside-it'));
  await old.check();
  assert.match(old.status, REFUSED, kind);
  assert.ok(!names((await world.account()).values, result.id), kind);
  assert.deepEqual(a.ids(TRIALS), [result.id, 'beside-it', 'shared'].sort(), 'Nothing leaves the browser');
  await a.check();
  await onlyInA(all, result.id, kind);
  await old.check();
  assert.equal(old.status, MATCHED, 'The old tab goes on once the result waits apart');
  // The old tab writes the row back from its memory. It still waits, once.
  a.save(TRIALS, result.row);
  await old.check();
  assert.match(old.status, REFUSED, kind);
  for (const tab of [a, old, b]) await tab.check();
  await onlyInA(all, result.id, kind + ', written back');
  assert.equal(a.waiting().trials.length, 1);
  assert.deepEqual(b.ids(TRIALS), ['beside-it', 'shared']);
}

{
  // A row in the account copy from before the server checked Open results. It stays valid for both clients, or every upload would fail.
  const { world, a, b, old } = await start(), id = uuid(), later = uuid(), elsewhere = await world.otherAccount();
  world.submit('run', id);
  a.save(TRIALS, { id, recorded: false, researchRecorded: true });
  await a.check();
  // The made-up copy gets there under its own account. The real one was submitted by another account from the start.
  world.sql.prepare('DELETE FROM submission_owners WHERE record_id=?').run(id);
  world.sql.prepare("INSERT INTO submission_owners(record_kind,record_id,subject_id,session_hash) SELECT 'run',?,subject_id,token_hash FROM privacy_sessions WHERE subject_id=?").run(id, elsewhere.subject_id);
  a.save(TRIALS, { ...local('shared'), notes: 'edited' });
  await old.check();
  assert.equal(old.status, MATCHED);
  b.save(TRIALS, local('from-b'));
  await b.check();
  await a.check();
  for (const ids of [(await world.account()).ids(TRIALS), a.ids(TRIALS), b.ids(TRIALS)]) assert.deepEqual(ids, [id, 'from-b', 'shared'].sort());
  // The server has no owner for a very early submission. Nobody else claims it, so it syncs as before.
  world.submit('run', later);
  world.sql.prepare('DELETE FROM submission_owners WHERE record_id=?').run(later);
  a.save(TRIALS, { id: later, recorded: false, researchRecorded: true });
  await a.check();
  await b.check();
  assert.ok(b.ids(TRIALS).includes(later));
  assert.deepEqual([a.missing(), a.rows(TRIALS).some(row => row.otherAccount)], [[], false]);
}

{
  // The server's answer arrives after the result was set aside. The page then saves it as confirmed, and it syncs with its review.
  const { world, a, b } = await start(), id = uuid(), other = uuid();
  world.submit('run', other);
  a.save(TRIALS, { id, recorded: false, researchRecorded: false, sent: true });
  a.values.set(REVIEWS, JSON.stringify([review(1, id)]));
  await world.erase('run', other);
  await a.check();
  assert.deepEqual(a.missing(), [id]);
  world.submit('run', id);
  a.save(TRIALS, { id, recorded: false, researchRecorded: true });
  assert.deepEqual(a.missing(), [], 'It is not asked about any more');
  await a.check();
  await b.check();
  assert.deepEqual([b.ids(TRIALS), b.ids(REVIEWS), a.values.has(WAITING)], [[id, 'shared'].sort(), [id], false]);
}

{
  // Setting a result aside needs room for a second copy until the first one can go. Without it, nothing changes.
  const storage = spare => {
    const values = new Map(), used = () => [...values].reduce((sum, [key, value]) => sum + key.length + value.length, 0);
    let limit = Infinity;
    return { values, fill: () => { limit = used() + spare; }, getItem: key => values.get(key) ?? null, removeItem: key => values.delete(key),
      setItem(key, value) { if (used() - (values.has(key) ? key.length + values.get(key).length : 0) + key.length + value.length > limit) throw Object.assign(Error('full'), { name: 'QuotaExceededError' }); values.set(key, value); } };
  };
  const long = { id: 'long', recorded: true, notes: 'x'.repeat(5000) }, rows = [local('kept'), long], reviews = [review(1, 'kept'), review(2, 'long')];
  for (const spare of [6000, 200, 0]) {
    const full = storage(spare);
    full.setItem(TRIALS, JSON.stringify(rows));
    full.setItem(REVIEWS, JSON.stringify(reviews));
    full.fill();
    const before = [...full.values];
    if (spare < 6000) { assert.throws(() => parkMissingRows(full, new Set(['long'])), { name: 'QuotaExceededError' }); assert.deepEqual([...full.values].sort(), before.sort()); continue; }
    assert.equal(parkMissingRows(full, new Set(['long'])), true);
    assert.deepEqual(missingRows(full), [long]);
    assert.deepEqual(JSON.parse(full.getItem(TRIALS)), [local('kept')]);
    settleMissingRows(full, ['long'], true);
    parkMissingRows(full);
    assert.deepEqual(JSON.parse(full.getItem(TRIALS)).map(row => row.id), ['kept', 'long']);
    assert.deepEqual([JSON.parse(full.getItem(REVIEWS)), full.getItem(WAITING)], [reviews, null]);
  }
}

console.log('PASS open update286 tabs: a result that waits for an answer, ranked or Open, and its review stay in their browser through uploads, unrelated deletions and retries of an unchanged update286 client. Both answers work, other work keeps syncing, and the account refuses a deleted result that an old tab sends first. Synthetic SQLite only.');
