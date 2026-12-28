// A browser holds results that an earlier account submitted and is then linked to another account. Ranked or Open, they belong
// to the account that sent them: neither they nor their reviews may reach the new account or its browsers. Private results and
// other saved data merge as usual. Runs the current Sync client and the unchanged update286 one against the real routes.
import assert from 'node:assert/strict';
import { syncWorld } from '../../sync-browsers-fixture.mjs';

const TRIALS = 'target-lab-trials', REVIEWS = 'target-lab-browser-reviews', EQS = 'target-lab-library-eqs-v1';
const MATCHED = '✓ This browser matches the account', REFUSED = /belongs to another account or was erased\. Local data is unchanged/;
const uuid = () => crypto.randomUUID(), TITLE = 'Marker song';
const names = (value, id) => JSON.stringify(value).includes(id);

/** Results that `account` submitted: `open`, `ranked`, or `unconfirmed`, whose answer was lost although it arrived. */
function submitted(world, account, kinds) {
  return kinds.map(kind => {
    const id = uuid(), vote = uuid();
    if (kind === 'ranked') world.submit('vote', vote, { account, run: id }); else world.submit('run', id, { account });
    return { id, songTitle: TITLE, recorded: kind === 'ranked', ...kind === 'ranked' && { serverTrialId: vote }, ...kind === 'open' && { researchRecorded: true, result: 'tie' }, ...kind === 'unconfirmed' && { researchRecorded: false, sent: true } };
  });
}
const owners = world => JSON.stringify(world.sql.prepare('SELECT record_kind,record_id,subject_id FROM submission_owners ORDER BY 1,2').all());

for (const earlierSync of [false, true]) for (const kinds of [['open'], ['ranked'], ['open', 'ranked'], ['unconfirmed']]) for (const client of ['current', 'update286']) {
  const what = `${kinds.join(' and ')}, earlier Sync ${earlierSync ? 'on' : 'off'}, ${client} client`;
  const world = await syncWorld(), b = await world.browser(), a = await world.browser(), earlier = await a.startOver(earlierSync);
  const rows = submitted(world, earlier, kinds), before = owners(world);
  a.save(TRIALS, { id: 'private', recorded: false }, ...rows);
  a.save(EQS, { id: 'eq', name: 'My EQ' });
  a.values.set(REVIEWS, JSON.stringify([{ sequence: 1, recordId: 'private' }, ...rows.map((row, index) => ({ sequence: index + 2, recordId: row.id }))]));
  await a.open('/my-profile');
  await a.check();
  await a.relink();
  const clean = async message => {
    const account = await world.account();
    for (const [place, found] of [['account', account.values], ['other browser', [...b.values.values()]]]) for (const mark of [TITLE, ...rows.map(row => row.id)]) assert.ok(!names(found, mark), `${what}, ${message}: ${mark} is in the ${place}`);
    assert.deepEqual(rows.filter(row => !a.ids(TRIALS).includes(row.id)), [], `${what}, ${message}: the browser keeps its results`);
    for (const row of rows) assert.ok(a.ids(REVIEWS).includes(row.id), `${what}, ${message}: and their reviews`);
    assert.equal(owners(world), before, `${what}, ${message}: research ownership is unchanged`);
    assert.deepEqual(a.missing(), [], `${what}, ${message}: no question, because nothing was deleted`);
  };
  if (client === 'update286') {
    const old = await a.oldTab();
    await old.check();
    await b.check();
    assert.match(old.status, REFUSED, what);
    await clean('old tab alone');
  }
  // With the current client everything else syncs, also beside an old tab that is refused.
  await a.open('/my-profile');
  await a.check();
  await b.check();
  assert.equal(a.status, MATCHED, what);
  assert.deepEqual([b.ids(TRIALS), b.ids(EQS), b.ids(REVIEWS)], [['private'], ['eq'], ['private']], what);
  await clean('current client');
  b.save(TRIALS, { id: 'from-b', recorded: false });
  a.save(TRIALS, { id: 'from-a', recorded: false });
  for (const browser of [b, a, b]) await browser.check();
  assert.deepEqual(b.ids(TRIALS), ['from-a', 'from-b', 'private'], what);
  await clean('later work');
  // Back at the earlier account they are its own again and sync there.
  if (!earlierSync) continue;
  await a.relink(earlier);
  await a.open('/my-profile');
  await a.check();
  assert.equal(a.status, MATCHED, what);
  assert.ok(!a.rows(TRIALS).some(row => row.otherAccount), `${what}: no mark is left`);
  a.uploads.length = 0;
  await a.check();
  assert.deepEqual([a.uploads, a.rows(TRIALS).filter(row => row.otherAccount)], [[], []], `${what}: settled`);
}

for (const client of ['current', 'update286']) {
  // The earlier account was deleted with everything it submitted. Its results wait for an answer and are not sent.
  const world = await syncWorld(), b = await world.browser(), a = await world.browser(), earlier = await a.startOver(true);
  const rows = submitted(world, earlier, ['open', 'ranked']), ids = rows.map(row => row.id).sort();
  a.save(TRIALS, { id: 'private', recorded: false }, ...rows);
  await world.eraseAccount(earlier);
  await a.relink();
  if (client === 'update286') { const old = await a.oldTab(); assert.match(old.status, REFUSED); assert.ok(!names((await world.account()).values, TITLE)); }
  await a.open('/my-profile');
  await b.check();
  assert.deepEqual([a.missing(), b.ids(TRIALS)], [ids, ['private']]);
  assert.ok(!names([(await world.account()).values, ...b.values.values()], TITLE));
  a.answer(true);
  await a.check();
  await b.check();
  assert.deepEqual([b.ids(TRIALS), b.missing()], [['private', ...ids].sort(), []], 'Kept by the listener, they are private results');
}

{
  // The manager under "Saved data and conflicts" compares the same way.
  const world = await syncWorld(), b = await world.browser(), a = await world.browser(), earlier = await a.startOver(), [row] = submitted(world, earlier, ['open']);
  a.save(TRIALS, row, { id: 'private', recorded: false });
  b.save(TRIALS, { id: 'from-b', recorded: false });
  await b.check();
  await a.relink();
  await a.resolve(TRIALS, 'Combine both copies');
  assert.deepEqual([(await world.account()).ids(TRIALS), a.ids(TRIALS)], [['from-b', 'private'], [row.id, 'from-b', 'private'].sort()]);
}

console.log('PASS an earlier account: its Open, ranked and unconfirmed results and their reviews stay in their browser after linking to another account, with its Sync on or off, for the current and the update286 client. Private results and EQs merge, ownership does not change, and a deleted earlier account is covered. Synthetic SQLite only.');
