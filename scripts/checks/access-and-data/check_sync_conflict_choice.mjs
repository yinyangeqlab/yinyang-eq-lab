// A choice in "Saved data and conflicts" settles only the entries that were changed in both copies. Everything else is
// combined, and the page names every entry that a button removes. Real Sync client, conflict manager, routes and database schema.
import assert from 'node:assert/strict';
import { syncWorld } from '../../sync-browsers-fixture.mjs';
import { mergeAccountValues, removedEntries, sectionChoices } from '../../../site/lib/account-sync.mjs';

const TRIALS = 'target-lab-trials', EQS = 'target-lab-library-eqs-v1', STARS = 'target-lab-music-shortlist-v1', REVIEWS = 'target-lab-browser-reviews';
const MATCHED = '✓ This browser matches the account';
const result = (id, rest = {}) => ({ id, recorded: false, ...rest });

/** One result was edited in both browsers. Beside it, each browser has new work, and each removed one older result. */
async function conflict() {
  const world = await syncWorld(), desk = await world.browser(), phone = await world.browser();
  desk.save(TRIALS, result('shared', { otherReason: '' }), result('removed-on-desk', { pairNames: ['Removed', 'On desk'] }), result('removed-on-phone', { pairNames: ['Removed', 'On phone'] }));
  await desk.check();
  await phone.check();
  phone.online = false;
  phone.save(TRIALS, result('shared', { otherReason: 'phone' }), result('phone-1'), result('phone-2'), result('phone-3'));
  phone.remove(TRIALS, 'removed-on-phone');
  await phone.check();
  desk.save(TRIALS, result('shared', { otherReason: 'desk' }), result('desk-1'));
  desk.remove(TRIALS, 'removed-on-desk');
  await desk.check();
  phone.online = true;
  await phone.check();
  assert.deepEqual(phone.conflicts, [TRIALS]);
  return { world, desk, phone };
}
const all = ['desk-1', 'phone-1', 'phone-2', 'phone-3', 'shared'];

for (const [choice, kept] of [['Keep account copy', 'desk'], ['Keep browser copy', 'phone']]) {
  const { world, desk, phone } = await conflict(), asked = [];
  const manager = await phone.review(question => { asked.push(question); return false; });
  const page = manager.text(TRIALS);
  assert.match(page, /1 entry is different in the two copies\. Your choice is only about this entry/);
  assert.match(page, /Account copy: other reason: desk\.Browser copy: other reason: phone\./, 'Both versions can be read');
  assert.match(page, /This browser loses:Removed or On deskThe account and its synced browsers lose:Removed or On phone/, 'Removals can be read');
  const before = [phone.values.get(TRIALS), (await world.account()).values[TRIALS]];
  manager.click(TRIALS, choice);
  assert.equal(asked.length, 1, 'A choice that removes something asks first');
  assert.match(asked[0], /This browser loses:\n- Removed or On desk\n\nThe account and its synced browsers lose:\n- Removed or On phone/);
  assert.deepEqual([phone.values.get(TRIALS), (await world.account()).values[TRIALS]], before, 'Without a yes nothing changes');
  await phone.resolve(TRIALS, choice);
  assert.deepEqual([phone.ids(TRIALS), (await world.account()).ids(TRIALS)], [all, all], 'Work that was not in conflict stays');
  for (let round = 0; round < 2; round++) for (const browser of [phone, desk]) await browser.check();
  for (const browser of [phone, desk]) {
    assert.deepEqual(browser.ids(TRIALS), all);
    assert.equal(browser.rows(TRIALS).find(row => row.id === 'shared').otherReason, kept);
    assert.equal(browser.status, MATCHED);
  }
}

for (const choice of ['Keep account copy', 'Keep browser copy']) {
  // An EQ removed in one browser and edited in the other: the choice can remove it, and the page says so.
  const world = await syncWorld(), desk = await world.browser(), phone = await world.browser();
  desk.save(EQS, { id: 'eq', name: 'Evening EQ', preamp: -3 });
  await desk.check();
  await phone.check();
  phone.online = false;
  phone.save(EQS, { id: 'eq', name: 'Evening EQ', preamp: -6 }, { id: 'new', name: 'New EQ' });
  await phone.check();
  desk.remove(EQS, 'eq');
  await desk.check();
  phone.online = true;
  await phone.check();
  const asked = [], manager = await phone.review(question => { asked.push(question); return true; });
  assert.match(manager.text(EQS), /Evening EQAccount copy: Removed\.Browser copy: Still saved/);
  await manager.press(EQS, choice);
  assert.deepEqual(asked.map(question => question.includes('This browser loses:\n- Evening EQ')), choice === 'Keep account copy' ? [true] : []);
  assert.deepEqual((await world.account()).ids(EQS), choice === 'Keep account copy' ? ['new'] : ['eq', 'new']);
  assert.deepEqual(phone.ids(EQS), choice === 'Keep account copy' ? ['new'] : ['eq', 'new']);
}

{
  // Changes that fit together have one answer. A section that is not a list is chosen whole, and its losses are named.
  const world = await syncWorld(), desk = await world.browser(), phone = await world.browser();
  desk.values.set(STARS, '{"one":{"starred":true}}');
  await desk.check();
  await phone.check();
  phone.values.set('yinyang-account-sync-paused', 'true');
  phone.save(EQS, { id: 'phone', name: 'Phone EQ' });
  phone.values.set(STARS, '{"one":{"starred":false},"phone":{"starred":true}}');
  desk.save(EQS, { id: 'desk', name: 'Desk EQ' });
  desk.values.set(STARS, '{"one":{"starred":null},"desk":{"starred":true}}');
  await desk.check();
  const manager = await phone.review();
  assert.deepEqual(manager.buttons(EQS), ['Combine both copies']);
  assert.match(manager.text(EQS), /No entry is removed\./);
  assert.deepEqual(manager.buttons(STARS), ['Keep account copy', 'Keep browser copy']);
  assert.match(manager.text(STARS), /cannot be combined\. Your choice applies to the whole section/);
  assert.match(manager.text(STARS), /This browser loses:onephone/);
  assert.match(manager.text(STARS), /The account and its synced browsers lose:onedesk/);
  await manager.press(EQS, 'Combine both copies');
  assert.deepEqual([phone.ids(EQS), (await world.account()).ids(EQS)], [['desk', 'phone'], ['desk', 'phone']]);
  await phone.resolve(STARS, 'Keep browser copy');
  assert.equal((await world.account()).values[STARS], phone.values.get(STARS));
}

{
  // Something is deleted between reading the page and pressing the button: the page has to be read again.
  const { world, phone } = await conflict(), run = crypto.randomUUID();
  world.submit('run', run);
  phone.save(TRIALS, { ...result(run), researchRecorded: true });
  const manager = await phone.review();
  await world.erase('run', run);
  manager.click(TRIALS, 'Keep browser copy');
  for (let tries = 0; tries < 500 && !manager.message(); tries++) await new Promise(resolve => setTimeout(resolve, 2));
  assert.match(manager.message(), /Reload the comparison before choosing/);
  assert.ok(phone.ids(TRIALS).includes('phone-1'));
}

{
  // Any three copies of a list: a choice never drops a row that only one side changed, and it matches automatic Sync elsewhere.
  let seed = 11;
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  let conflicts = 0;
  for (let run = 0; run < 4000; run++) {
    const lists = [[], [], []];
    for (const id of ['a', 'b', 'c', 'd', 'e']) for (const list of lists) if (random() < 0.7) list.push({ id, note: Math.floor(random() * 2) });
    const [base, local, remote] = lists.map(list => JSON.stringify(list)), choices = sectionChoices(base, local, remote);
    const auto = mergeAccountValues({ [EQS]: base }, { [EQS]: local }, { [EQS]: remote });
    if (choices.merged !== undefined) { assert.deepEqual([auto.conflicts, auto.values[EQS]], [[], choices.merged]); continue; }
    conflicts++;
    assert.deepEqual(auto.conflicts, [EQS]);
    for (const side of ['account', 'browser']) {
      const kept = new Map(JSON.parse(choices[side]).map(row => [row.id, JSON.stringify(row)]));
      for (const id of ['a', 'b', 'c', 'd', 'e']) {
        const [before, mine, theirs] = lists.map(list => JSON.stringify(list.find(row => row.id === id)));
        const expected = mine === before ? theirs : theirs === before || mine === theirs ? mine : side === 'account' ? theirs : mine;
        assert.equal(kept.get(id), expected);
      }
      assert.deepEqual(removedEntries(local, choices[side]).map(row => row.id), lists[1].map(row => row.id).filter(id => !kept.has(id)));
    }
  }
  assert.ok(conflicts > 1000);
  const reviews = [1, 2].map(sequence => JSON.stringify([{ sequence, recordId: 'x' }]));
  assert.deepEqual(sectionChoices('[]', ...reviews), { account: reviews[1], browser: reviews[0] }, REVIEWS + ' has no row IDs, so it is chosen whole');
  assert.deepEqual(sectionChoices(undefined, '[]', undefined), { account: undefined, browser: '[]' });
}

console.log('PASS conflict choice: only entries changed in both copies follow the choice, everything else is combined, removals are named on the page and confirmed, and a change after reading asks for a reload.');
