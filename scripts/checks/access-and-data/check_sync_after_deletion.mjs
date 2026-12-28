// Deleting a submission in one browser must not touch the unsent results in another, and a deleted result must never come
// back. Runs the real Sync client, conflict manager, routes and deletion code for two or three made-up browsers.
import assert from 'node:assert/strict';
import { syncWorld } from '../../sync-browsers-fixture.mjs';

const TRIALS = 'target-lab-trials', EQS = 'target-lab-library-eqs-v1', MEASUREMENTS = 'target-lab-measurements';
const TARGETS = 'target-lab-private-targets', TOURNAMENTS = 'target-lab-personal-shootouts-v1', REVIEWS = 'target-lab-browser-reviews';
const STARS = 'target-lab-music-shortlist-v1';
const MATCHED = '✓ This browser matches the account', UPDATED = /^Account data updated on this browser/, MATCHED_OR_UPDATED = /matches the account$|^Account data updated on this browser/;
const local = id => ({ id, recorded: false });
const ranked = (run, vote) => ({ id: run, serverTrialId: vote, recorded: true });
const tie = id => ({ id, recorded: false, researchRecorded: true });
const contributed = record => ({ id: 'contributed', researchContributionId: record });
const submitted = (id, record) => ({ id, status: 'pending', visibility: 'public', submissionId: record });
const privateTarget = id => ({ id, status: 'local', visibility: 'private' });

const uuid = () => crypto.randomUUID();
/** A ranked result as the listening page saves it, with its vote and listening run on the server. */
function submitRanked(world, options = {}) {
  const run = uuid(), vote = uuid();
  world.submit('vote', vote, { ...options, run });
  return { run, vote, row: ranked(run, vote) };
}

/** Two browsers in Sync that both hold one contributed measurement and one saved result. */
async function pair(options) {
  const world = await syncWorld(options), record = uuid();
  const desk = await world.browser(), phone = await world.browser();
  world.submit('measurement', record);
  desk.save(TRIALS, local('shared'));
  desk.save(MEASUREMENTS, contributed(record));
  await desk.check();
  await phone.check();
  assert.deepEqual([phone.ids(TRIALS), phone.ids(MEASUREMENTS)], [['shared'], ['contributed']], 'Both browsers start in Sync');
  return { world, desk, phone, record, eraseUnrelated: () => world.erase('measurement', record) };
}
async function settle(...browsers) {
  for (let round = 0; round < 3; round++) for (const browser of browsers) await browser.check();
}
async function everywhere({ world, desk, phone }, section, expected, message) {
  assert.deepEqual((await world.account()).ids(section), expected, message + ' (account)');
  assert.deepEqual(desk.ids(section), expected, message + ' (first browser)');
  assert.deepEqual(phone.ids(section), expected, message + ' (second browser)');
}

{
  // The server is asked about a submission once, when its row is new to the account copy. Ordinary checks ask nothing.
  const { world, desk, phone } = await pair(), questions = browser => browser.uploads.filter(action => action === 'erased').length;
  assert.deepEqual([questions(desk), questions(phone)], [1, 0]);
  desk.save(TRIALS, local('private'));
  await settle(desk, phone);
  assert.deepEqual([questions(desk), questions(phone)], [1, 0], 'No question without a new submission');
  desk.save(TRIALS, submitRanked(world).row);
  await settle(desk, phone);
  assert.deepEqual([questions(desk), questions(phone)], [2, 0], 'One question for a new submission');
}

for (const protectedAccount of [false, true]) {
  // Everything the offline browser had not sent survives an unrelated deletion and reaches the other browser.
  const both = await pair({ protectedAccount }), { world, desk, phone } = both;
  const result = submitRanked(world), run = uuid();
  world.submit('run', run);
  desk.save(TRIALS, local('removed-offline'));
  await desk.check();
  await phone.check();
  phone.online = false;
  phone.remove(TRIALS, 'removed-offline');
  phone.save(TRIALS, local('finished-offline'), result.row, tie(run));
  phone.save(EQS, { id: 'eq-offline' });
  phone.save(TOURNAMENTS, { context: 'tournament-offline' });
  phone.values.set(STARS, '{"song":{"starred":true}}');
  await phone.check();
  await both.eraseUnrelated();
  phone.online = true;
  await phone.check();
  await settle(desk, phone);
  await everywhere(both, TRIALS, ['finished-offline', result.run, run, 'shared'].sort(), 'Unsent results are kept, and one removed offline stays removed');
  await everywhere(both, EQS, ['eq-offline'], 'An unsent EQ is kept');
  await everywhere(both, TOURNAMENTS, ['tournament-offline'], 'An unsent tournament is kept');
  await everywhere(both, MEASUREMENTS, [], 'The deleted measurement is gone');
  assert.equal(desk.values.get(STARS), '{"song":{"starred":true}}', 'An unsent star is kept');
  assert.equal(phone.status, MATCHED);
}

{
  // The browser that deletes keeps its own unsent results as well.
  const both = await pair();
  both.desk.save(EQS, { id: 'eq-just-saved' });
  await both.eraseUnrelated();
  await settle(both.desk, both.phone);
  await everywhere(both, EQS, ['eq-just-saved'], 'The deleting browser keeps its unsent EQ');
}

{
  // A deleted row stays deleted although the offline browser edited it, reviewed it, and saw two deletions at once.
  const world = await syncWorld(), desk = await world.browser(), phone = await world.browser();
  const both = { world, desk, phone }, first = submitRanked(world), second = submitRanked(world);
  desk.save(TRIALS, first.row, second.row, local('kept'));
  desk.values.set(REVIEWS, JSON.stringify([{ sequence: 1, recordId: first.run }, { sequence: 2, recordId: 'kept' }]));
  await desk.check();
  await phone.check();
  phone.online = false;
  phone.save(TRIALS, { ...first.row, notes: 'edited offline' }, local('finished-offline'));
  await phone.check();
  await world.erase('vote', first.vote);
  await desk.check();
  await world.erase('run', second.run);
  phone.online = true;
  await phone.check();
  await settle(desk, phone);
  await everywhere(both, TRIALS, ['finished-offline', 'kept'], 'Edited or not, a deleted result does not return');
  await everywhere(both, REVIEWS, ['kept'], 'The review of a deleted result goes with it');
}

{
  // The deleted record can belong to a result that its browser never sent to the account copy. A measurement or target
  // stays there as the private copy it was before it was contributed.
  const both = await pair(), { world, desk, phone } = both;
  const result = submitRanked(world), run = uuid(), open = uuid(), target = uuid(), measurement = uuid(), kept = uuid();
  world.submit('run', run);
  world.submit('open', open);
  world.submit('target', target);
  world.submit('measurement', measurement);
  world.submit('run', kept);
  phone.online = false;
  phone.save(TRIALS, result.row, tie(run), tie(open), tie(kept), local('finished-offline'));
  phone.save(TARGETS, submitted('target-offline', target), privateTarget('target-private'));
  phone.save(MEASUREMENTS, { id: 'measurement-offline', researchContributionId: measurement });
  phone.values.set(REVIEWS, JSON.stringify([{ sequence: 1, recordId: run }, { sequence: 2, recordId: kept }]));
  await phone.check();
  for (const [kind, id] of [['vote', result.vote], ['run', run], ['open', open], ['target', target], ['measurement', measurement]]) await world.erase(kind, id);
  phone.online = true;
  await phone.check();
  assert.match(phone.status, UPDATED, 'Sync goes on instead of stopping at the deleted result');
  await settle(desk, phone);
  assert.deepEqual(phone.missing(), [result.run, run, open].sort(), 'The browser asks about the results that the server no longer has');
  assert.deepEqual((await world.account()).ids(TRIALS), [kept, 'finished-offline', 'shared'].sort(), 'An unsent result whose record was deleted is not sent');
  assert.deepEqual([phone.ids(REVIEWS), phone.waiting().reviews.map(row => row.recordId)], [[kept], [run]], 'Its review waits with it');
  phone.answer(false);
  await settle(phone, desk);
  await everywhere(both, TRIALS, [kept, 'finished-offline', 'shared'].sort(), 'After "Remove" they are gone');
  for (const browser of [desk, phone]) {
    assert.deepEqual(browser.rows(TARGETS), [privateTarget('target-offline'), privateTarget('target-private')], 'The target is private again');
    assert.deepEqual(browser.rows(MEASUREMENTS), [contributed(both.record), { id: 'measurement-offline' }], 'The measurement is private again');
  }
  await everywhere(both, REVIEWS, [kept], 'The review of an unsent deleted result is not sent');
}

for (const differs of [false, true]) {
  // A browser joins Sync with results of its own. Some were deleted before, and it has no earlier copy that could tell.
  const both = await pair(), { world, desk } = both, phone = await world.browser('/listen');
  const result = submitRanked(world), run = uuid(), kept = submitRanked(world);
  world.submit('run', run);
  phone.save(TRIALS, result.row, tie(run), kept.row, local('own-result'), ...differs ? [{ ...local('shared'), notes: 'phone' }] : []);
  await world.erase('vote', result.vote);
  await world.erase('run', run);
  await phone.open('/account-sync');
  if (differs) {
    assert.deepEqual(phone.conflicts, [TRIALS]);
    assert.deepEqual(phone.missing(), [result.run, run].sort(), 'Deleted results wait apart from the conflict');
    await phone.resolve(TRIALS, 'Keep browser copy');
  }
  await settle(phone, desk);
  assert.deepEqual(phone.missing(), [result.run, run].sort(), 'A new browser asks before it removes anything');
  phone.answer(false);
  await settle(phone, desk);
  await everywhere({ world, desk, phone }, TRIALS, [kept.run, 'own-result', 'shared'].sort(), 'Deleted results do not return with a new browser');
  assert.equal(phone.status, MATCHED);
}

for (const [section, kind, row] of [
  [MEASUREMENTS, 'measurement', record => ({ id: 'mine', ...record && { researchContributionId: record } })],
  [TARGETS, 'target', record => record ? submitted('mine', record) : privateTarget('mine')],
]) {
  // Contributed only after it was synced as a private one, and deleted before the browser could send that change.
  const both = await pair(), { world, desk, phone } = both, record = uuid();
  desk.save(section, row());
  await desk.check();
  await phone.check();
  phone.online = false;
  world.submit(kind, record);
  phone.save(section, row(record));
  await phone.check();
  await world.erase(kind, record);
  phone.online = true;
  phone.save(TRIALS, local('later'));
  await settle(phone, desk);
  await everywhere(both, TRIALS, ['later', 'shared'], 'Sync goes on');
  for (const browser of [desk, phone]) assert.deepEqual(browser.rows(section).find(item => item.id === 'mine'), row(), `The ${kind} is private again`);
}

for (const changed of [false, true]) {
  // A withdrawn target is private again, but the account copy names its submission until the browser that withdrew it is back.
  // The account then refuses every upload. The next check finds out why.
  const both = await pair(), { world, desk, phone } = both, target = uuid();
  world.submit('target', target);
  desk.save(TARGETS, submitted('mine', target));
  await desk.check();
  await phone.check();
  desk.online = false;
  world.withdraw(target);
  phone.save(TRIALS, local('later'));
  if (changed) phone.save(TARGETS, privateTarget('another'));
  await phone.check();
  assert.deepEqual((await world.account()).ids(TRIALS), ['shared'], 'The first upload is refused');
  await phone.check();
  assert.equal(phone.uploads.filter(action => action === 'erased').length, 1, 'One question finds the withdrawn target');
  desk.online = true;
  desk.save(TARGETS, privateTarget('mine'));
  await settle(phone, desk);
  await everywhere(both, TRIALS, ['later', 'shared'], 'Sync goes on after a withdrawal');
  for (const browser of [desk, phone]) assert.deepEqual(browser.rows(TARGETS)[0], privateTarget('mine'));
  assert.deepEqual([desk.status, phone.status], [MATCHED, MATCHED]);
}

{
  // A new browser that never held the withdrawn target meets it only in the account copy.
  const both = await pair(), { world, desk } = both, target = uuid();
  world.submit('target', target);
  desk.save(TARGETS, submitted('mine', target));
  await desk.check();
  desk.online = false;
  world.withdraw(target);
  const phone = await world.browser('/listen');
  phone.save(TRIALS, local('new-browser'));
  await phone.open('/account-sync');
  await settle(phone);
  assert.equal(phone.status, MATCHED);
  assert.deepEqual((await world.account()).ids(TRIALS), ['new-browser', 'shared'], 'A withdrawn target does not stop a new browser');
  assert.deepEqual(phone.rows(TARGETS), [privateTarget('mine')]);
}

for (const choice of ['Keep browser copy', 'Keep account copy']) {
  // The target is withdrawn while a conflict in the results waits for the listener. The choice must still work.
  const { world, desk, phone } = await pair(), target = uuid();
  world.submit('target', target);
  desk.save(TARGETS, submitted('mine', target));
  await settle(desk, phone);
  phone.online = false;
  phone.save(TRIALS, { ...local('shared'), notes: 'phone' });
  await phone.check();
  desk.save(TRIALS, { ...local('shared'), notes: 'desk' });
  await desk.check();
  desk.online = false;
  phone.online = true;
  await phone.check();
  assert.equal(String(phone.conflicts), TRIALS);
  world.withdraw(target);
  await phone.resolve(TRIALS, choice);
  await settle(phone);
  assert.equal(phone.conflicts.length, 0);
  assert.equal(JSON.parse((await world.account()).values[TRIALS])[0].notes, choice === 'Keep browser copy' ? 'phone' : 'desk');
}

{
  // Two uploads are refused because another browser was faster. A target withdrawn after that is still found.
  const { world, desk, phone } = await pair(), target = uuid();
  world.submit('target', target);
  desk.save(TARGETS, submitted('mine', target));
  await settle(desk, phone);
  phone.save(TRIALS, local('later'));
  for (const row of ['desk-1', 'desk-2']) {
    phone.beforeCommit = async () => { desk.save(TRIALS, local(row)); await desk.check(); };
    await phone.check();
  }
  phone.beforeCommit = null;
  desk.online = false;
  world.withdraw(target);
  await phone.check();
  await phone.check();
  assert.ok((await world.account()).ids(TRIALS).includes('later'), 'Sync recovers on the same page');
}

{
  // Unsent results whose records exist all arrive, also one whose own id the server never had.
  const both = await pair(), { world, phone } = both, ranked = submitRanked(world), older = uuid(), run = uuid();
  world.submit('vote', older);
  world.submit('run', run);
  phone.save(TRIALS, ranked.row, { id: 'older-local-id', recorded: true, serverTrialId: older }, tie(run));
  await settle(phone, both.desk);
  await everywhere(both, TRIALS, [ranked.run, run, 'older-local-id', 'shared'].sort(), 'Every unsent result arrives');
}

{
  // A result saved here while the server answers the question stays, also when a conflict waits.
  const { world, desk, phone } = await pair(), run = uuid();
  world.submit('run', run);
  phone.online = false;
  phone.save(TRIALS, { ...local('shared'), notes: 'phone' }, tie(run));
  await phone.check();
  desk.save(TRIALS, { ...local('shared'), notes: 'desk' });
  await desk.check();
  await world.erase('run', run);
  phone.online = true;
  phone.afterQuestion = () => phone.save(TRIALS, local('saved-meanwhile'));
  await phone.check();
  assert.ok(phone.ids(TRIALS).includes('saved-meanwhile'), 'A result saved during the question is not overwritten');
  await phone.check();
  assert.deepEqual(phone.ids(TRIALS), ['saved-meanwhile', 'shared']);
  assert.deepEqual(phone.missing(), [run], 'The question comes with the next check');
  assert.equal(String(phone.conflicts), TRIALS);
}

{
  // The server lost the account copy, for example after a restore. That is not "delete all": the browsers fill it again.
  const both = await pair(), { world, desk, phone } = both;
  desk.values.set(STARS, '{"song":{"starred":true}}');
  await settle(desk, phone);
  world.loseAccount();
  phone.save(TRIALS, local('later'));
  await settle(phone, desk);
  await everywhere(both, TRIALS, ['later', 'shared'], 'Nothing leaves the browsers when the server lost its copy');
  assert.equal(desk.values.get(STARS), '{"song":{"starred":true}}');
}

{
  // The server lost records that nobody deleted, for example in a restore. Nothing may leave a browser without a question.
  const both = await pair(), { world, desk, phone } = both, first = submitRanked(world), second = submitRanked(world), run = uuid();
  world.submit('run', run);
  phone.online = false;
  phone.save(TRIALS, { ...first.row, notes: 'mine' }, second.row, tie(run), local('unshared'));
  phone.values.set(REVIEWS, JSON.stringify([{ sequence: 1, recordId: first.run }]));
  await phone.check();
  world.sql.exec('DELETE FROM votes; DELETE FROM listening_runs; DELETE FROM comparison_records; DELETE FROM submission_owners WHERE record_kind IN(\'vote\',\'run\')');
  phone.online = true;
  await settle(phone, desk);
  assert.deepEqual(phone.missing(), [first.run, second.run, run].sort());
  assert.deepEqual((await world.account()).ids(TRIALS), ['shared', 'unshared'], 'Everything else syncs while the question waits');
  assert.equal(phone.status, MATCHED);
  const uploads = phone.uploads.length;
  await settle(phone);
  assert.equal(phone.uploads.length, uploads, 'A waiting question sends nothing');
  phone.answer(true);
  await settle(phone, desk);
  await everywhere(both, TRIALS, [first.run, second.run, run, 'shared', 'unshared'].sort(), 'Kept results reach every browser');
  await everywhere(both, REVIEWS, [first.run], 'So does the review');
  for (const row of desk.rows(TRIALS)) assert.ok(row.recorded === false && !row.researchRecorded, 'They are private results');
  assert.equal(desk.rows(TRIALS).find(row => row.id === first.run).notes, 'mine');
  assert.deepEqual(phone.waiting(), { trials: [], reviews: [] });
}

{
  // The server went back to an earlier backup. Results that were synced after it are not read as deleted.
  const both = await pair(), { world, desk, phone } = both, result = submitRanked(world);
  const tables = ['account_browser_sync', 'account_sync_versions', 'account_sync_entries', 'account_sync_parts'];
  const saved = tables.map(table => [table, world.sql.prepare(`SELECT * FROM ${table}`).all()]);
  desk.save(TRIALS, local('after-backup'), result.row);
  await settle(desk, phone);
  await everywhere(both, TRIALS, ['after-backup', result.run, 'shared'].sort(), 'Synced before the restore');
  for (const table of [...tables].reverse()) world.sql.exec(`DELETE FROM ${table}`);
  for (const [table, rows] of saved) for (const row of rows) world.sql.prepare(`INSERT INTO ${table}(${Object.keys(row).join()}) VALUES(${Object.keys(row).map(() => '?').join()})`).run(...Object.values(row));
  world.sql.exec('DELETE FROM votes; DELETE FROM listening_runs');
  await phone.check();
  assert.ok(phone.ids(TRIALS).includes('after-backup'), 'A private result stays');
  assert.deepEqual(phone.missing(), [result.run], 'A shared one waits for an answer');
  phone.answer(true);
  await settle(phone);
  assert.deepEqual((await world.account()).ids(TRIALS), ['after-backup', result.run, 'shared'].sort(), 'The account gets both back');
}

{
  // The account copy still names a result whose record is gone. A deletion would have taken it out there, so it stays as a private one.
  const both = await pair(), { world, desk, phone } = both, result = submitRanked(world);
  desk.save(TRIALS, result.row);
  await settle(desk, phone);
  world.sql.exec('DELETE FROM votes; DELETE FROM listening_runs; DELETE FROM submission_owners WHERE record_kind IN(\'vote\',\'run\')');
  desk.save(TRIALS, { ...result.row, notes: 'edited' });
  await settle(desk, phone);
  await settle(desk, phone);
  await everywhere(both, TRIALS, [result.run, 'shared'].sort(), 'It stays in every browser');
  assert.deepEqual([desk.missing(), phone.missing()], [[], []], 'Without a question');
  assert.equal(phone.rows(TRIALS).find(row => row.id === result.run).recorded, false);
}

{
  // The same result waits in two browsers and is kept in one. The other then gets the kept one in place of its own.
  const both = await pair(), { desk, phone } = both, result = submitRanked(both.world);
  await both.world.erase('vote', result.vote);
  for (const browser of [desk, phone]) browser.save(TRIALS, result.row);
  await settle(desk, phone);
  assert.deepEqual([desk.missing(), phone.missing()], [[result.run], [result.run]]);
  desk.answer(true);
  await settle(desk, phone);
  await everywhere(both, TRIALS, [result.run, 'shared'].sort(), 'One entry in every browser');
  assert.deepEqual(phone.missing(), []);
}

for (const deleted of [true, false]) for (const keep of [true, false]) {
  // The server's answer to a finished comparison was lost, so nobody knows whether it arrived.
  const both = await pair(), { world, desk, phone } = both, run = uuid();
  phone.online = false;
  phone.save(TRIALS, { id: run, recorded: false, researchRecorded: false, sent: true });
  if (deleted) world.submit('run', run);
  await phone.check();
  if (deleted) await world.erase('run', run);
  phone.online = true;
  await settle(phone, desk);
  if (!deleted) { await everywhere(both, TRIALS, [run, 'shared'].sort(), 'One that never arrived is an ordinary private result'); continue; }
  assert.deepEqual(phone.missing(), [run], 'One that may have been deleted elsewhere waits for an answer');
  assert.deepEqual(desk.ids(TRIALS), ['shared'], 'It does not come back in other browsers');
  phone.answer(keep);
  await settle(phone, desk);
  await everywhere(both, TRIALS, keep ? [run, 'shared'].sort() : ['shared'], 'The answer counts everywhere');
}

{
  // The answer was lost and the result was synced before it was deleted: then the account knows that it was deleted.
  const both = await pair(), { world, desk, phone } = both, run = uuid();
  world.submit('run', run);
  phone.save(TRIALS, { id: run, recorded: false, researchRecorded: false, sent: true });
  await settle(phone, desk);
  await world.erase('run', run);
  await settle(phone, desk);
  await everywhere(both, TRIALS, ['shared'], 'It leaves every browser without a question');
  assert.deepEqual([desk.missing(), phone.missing()], [[], []]);
}

{
  // A tab that stayed open writes its old list back after Sync took the deleted rows out.
  const both = await pair(), { world, desk, phone } = both, result = submitRanked(world), run = uuid();
  world.submit('run', run);
  desk.save(TRIALS, result.row, tie(run));
  await desk.check();
  await phone.check();
  const openTab = { results: phone.rows(TRIALS), measurements: phone.rows(MEASUREMENTS) };
  for (const [kind, id] of [['vote', result.vote], ['run', run], ['measurement', both.record]]) await world.erase(kind, id);
  await phone.check();
  assert.deepEqual([phone.ids(TRIALS), phone.ids(MEASUREMENTS)], [['shared'], []]);
  phone.save(TRIALS, ...openTab.results, local('next'));
  phone.save(MEASUREMENTS, ...openTab.measurements);
  await settle(phone, desk);
  assert.deepEqual(phone.missing(), [result.run, run].sort(), 'The old tab\'s results wait for an answer');
  assert.deepEqual(desk.ids(TRIALS), ['next', 'shared'], 'Deleted results do not return from an old tab');
  phone.answer(false);
  await settle(phone, desk);
  await everywhere(both, TRIALS, ['next', 'shared'], 'After "Remove" they are gone again');
  for (const browser of [desk, phone]) assert.deepEqual(browser.rows(MEASUREMENTS), [{ id: 'contributed' }], 'A measurement can only return as a private one');
}

{
  // Removed in one browser and edited in another is a conflict, also when something else was deleted in between.
  const both = await pair(), { desk, phone } = both;
  desk.save(EQS, { id: 'eq', name: 'First' });
  await desk.check();
  await phone.check();
  phone.online = false;
  phone.save(EQS, { id: 'eq', name: 'Tuned for two hours' });
  await phone.check();
  desk.remove(EQS, 'eq');
  await desk.check();
  await both.eraseUnrelated();
  phone.online = true;
  await phone.check();
  assert.deepEqual(phone.conflicts, [EQS]);
  assert.deepEqual(phone.rows(EQS), [{ id: 'eq', name: 'Tuned for two hours' }], 'The edited EQ waits for a choice');
}

{
  // After "Delete linked data" nothing that was synced before returns, edited or not. Unsent results stay.
  const both = await pair({ protectedAccount: true }), { world, desk, phone } = both;
  desk.values.set(STARS, '{"song":{"starred":true}}');
  await desk.check();
  await phone.check();
  phone.online = false;
  phone.save(TRIALS, { ...local('shared'), notes: 'edited offline' }, local('finished-offline'));
  phone.values.set(STARS, '{"song":{"starred":true},"next":{"starred":true}}');
  await phone.check();
  await both.eraseUnrelated();
  world.emptyAccount();
  phone.online = true;
  await phone.check();
  assert.equal(phone.conflicts.length, 0);
  await settle(phone, desk);
  await everywhere(both, TRIALS, ['finished-offline'], 'Only the unsent result is left');
  await everywhere(both, MEASUREMENTS, [], 'The measurement is gone');
  assert.deepEqual([phone.values.get(STARS), desk.values.get(STARS)], [undefined, undefined]);
}

{
  // A result recorded by another account still exists. It stays in its browser and everything else syncs.
  const both = await pair(), { world, desk, phone } = both;
  const foreign = submitRanked(world, { account: await world.otherAccount() });
  phone.online = false;
  phone.save(TRIALS, foreign.row, local('finished-offline'));
  await phone.check();
  await both.eraseUnrelated();
  phone.online = true;
  await phone.check();
  assert.match(phone.status, MATCHED_OR_UPDATED);
  assert.deepEqual(phone.ids(TRIALS), ['finished-offline', foreign.run, 'shared'].sort(), 'Nothing is removed from this browser');
  await desk.check();
  assert.deepEqual((await world.account()).ids(TRIALS), ['finished-offline', 'shared'], 'Only the result of this account is sent');
}

for (const choice of ['Keep account copy', 'Keep browser copy']) {
  // Two different edits of one result pause Sync after a deletion. Neither choice may bring the deleted row back or drop
  // the unsent result beside it.
  const world = await syncWorld(), desk = await world.browser(), phone = await world.browser(), deleted = submitRanked(world);
  desk.save(TRIALS, { ...local('shared'), notes: '' }, deleted.row);
  desk.save(EQS, { id: 'eq-deleted-elsewhere' }, { id: 'eq' });
  await desk.check();
  await phone.check();
  phone.online = false;
  phone.save(TRIALS, { ...local('shared'), notes: 'phone' }, local('finished-offline'));
  phone.save(EQS, { id: 'eq-offline' });
  await phone.check();
  desk.save(TRIALS, { ...local('shared'), notes: 'desk' });
  desk.remove(EQS, 'eq-deleted-elsewhere');
  await desk.check();
  await world.erase('vote', deleted.vote);
  phone.online = true;
  await phone.check();
  assert.deepEqual(phone.conflicts, [TRIALS], 'Only the section with two edits needs a choice');
  assert.deepEqual(phone.ids(TRIALS), ['finished-offline', 'shared'], 'The deleted row leaves before the choice');
  await phone.resolve(TRIALS, choice);
  await settle(phone, desk);
  const keptHere = choice === 'Keep browser copy';
  await everywhere({ world, desk, phone }, TRIALS, ['finished-offline', 'shared'], choice);
  assert.equal(desk.rows(TRIALS).find(row => row.id === 'shared').notes, keptHere ? 'phone' : 'desk');
  await everywhere({ world, desk, phone }, EQS, ['eq', 'eq-offline'], 'Other sections still merge from the last synced copy');
  assert.equal(phone.status, MATCHED);
}

{
  // The manager can be used while automatic Sync is paused in this browser. It then removes the deleted rows itself.
  const world = await syncWorld(), desk = await world.browser(), phone = await world.browser(), deleted = submitRanked(world), run = uuid();
  desk.save(TRIALS, local('shared'), deleted.row);
  await desk.check();
  await phone.check();
  phone.values.set('yinyang-account-sync-paused', 'true');
  world.submit('run', run);
  phone.save(TRIALS, local('finished-offline'), tie(run));
  await world.erase('vote', deleted.vote);
  await world.erase('run', run);
  await phone.resolve(TRIALS, 'Combine both copies');
  assert.deepEqual((await world.account()).ids(TRIALS), ['finished-offline', 'shared'], 'The deleted rows are not sent');
  assert.deepEqual(phone.missing(), [run], 'The one that was never synced waits for an answer');
  phone.answer(false);
  phone.values.delete('yinyang-account-sync-paused');
  await settle(phone, desk);
  await everywhere({ world, desk, phone }, TRIALS, ['finished-offline', 'shared'], 'The deleted rows stay deleted');
}

{
  // A new result during the upload survives. So does an edit of a result that is being uploaded.
  const both = await pair(), { desk, phone } = both;
  phone.online = false;
  phone.save(TRIALS, { ...local('finished-offline'), notes: '' });
  await phone.check();
  await both.eraseUnrelated();
  phone.online = true;
  phone.beforeCommit = () => phone.save(TRIALS, { ...local('finished-offline'), notes: 'edited' }, local('during-upload'));
  await phone.check();
  await settle(phone, desk);
  await everywhere(both, TRIALS, ['during-upload', 'finished-offline', 'shared'], 'Work during an upload is kept');
  assert.equal(desk.rows(TRIALS).find(row => row.id === 'finished-offline').notes, 'edited');
  await everywhere(both, MEASUREMENTS, [], 'The deleted measurement stays deleted');
}

{
  // A second deletion while the upload is running: the upload is refused, and the next check asks again.
  const both = await pair(), { world, desk, phone } = both, result = submitRanked(world);
  phone.online = false;
  phone.save(TRIALS, result.row, local('finished-offline'));
  await phone.check();
  await both.eraseUnrelated();
  phone.online = true;
  phone.beforeCommit = () => world.erase('vote', result.vote);
  await phone.check();
  assert.match(phone.status, /Retrying safely/);
  await settle(phone, desk);
  assert.deepEqual(phone.missing(), [result.run]);
  phone.answer(false);
  await settle(phone, desk);
  await everywhere(both, TRIALS, ['finished-offline', 'shared'], 'A record deleted during the upload does not come back');
}

{
  // The tab closes after the browser was updated and before that was noted. The next visit continues from there.
  const both = await pair(), { desk, phone } = both;
  phone.online = false;
  phone.save(TRIALS, local('finished-offline'));
  await phone.check();
  await both.eraseUnrelated();
  phone.online = true;
  phone.failBase = true;
  await phone.check();
  assert.match(phone.status, /This tab was closed/);
  phone.save(TRIALS, local('next-visit'));
  await phone.open('/my-profile');
  await settle(phone, desk);
  await everywhere(both, TRIALS, ['finished-offline', 'next-visit', 'shared'], 'Nothing is lost');
  await everywhere(both, MEASUREMENTS, [], 'Nothing comes back');
}

{
  // A listening page is not changed under the listener. Sync waits for a safe page and does not download every 3 seconds.
  const both = await pair(), { world, desk, phone } = both;
  await phone.open('/listen');
  await both.eraseUnrelated();
  phone.save(TRIALS, local('finished-here'));
  await phone.check();
  assert.match(phone.status, /Open Sync settings to apply them safely/);
  assert.deepEqual(phone.ids(MEASUREMENTS), ['contributed'], 'The open page keeps its data');
  const { reads } = phone;
  for (let tick = 0; tick < 9; tick++) await phone.check(3000);
  assert.equal(phone.reads, reads, 'A waiting browser does not read the account again at once');
  phone.save(TRIALS, local('finished-next'));
  await phone.check(3000);
  assert.equal(phone.reads, reads + 1, 'A new result is checked at once');
  assert.deepEqual((await world.account()).ids(TRIALS), ['shared']);
  await phone.open('/account-sync');
  await settle(phone, desk);
  await everywhere(both, TRIALS, ['finished-here', 'finished-next', 'shared'], 'The results arrive from the next safe page');
  await everywhere(both, MEASUREMENTS, [], 'The deleted measurement is gone');
}


for (const protectedAccount of [false, true]) {
  // Before the epoch had a second part, deleting one submission replaced all of it. That is still one deletion, not "delete all".
  const both = await pair({ protectedAccount }), { world, desk, phone } = both;
  desk.save(EQS, { id: 'renamed', name: 'First' }, { id: 'removed' }, { id: 'kept' });
  desk.values.set(STARS, '{"song":{"starred":true}}');
  await settle(desk, phone);
  phone.online = false;
  phone.save(EQS, { id: 'renamed', name: 'Second' }, { id: 'new' });
  phone.remove(EQS, 'removed');
  phone.save(TRIALS, local('finished-offline'));
  phone.values.set(STARS, '{"song":{"starred":true},"next":{"starred":true}}');
  await phone.check();
  await both.eraseUnrelated();
  world.sql.exec('UPDATE account_browser_sync SET epoch=lower(hex(randomblob(16))); UPDATE owner_account_sync SET epoch=lower(hex(randomblob(16)))');
  phone.online = true;
  await phone.check();
  assert.deepEqual([...phone.conflicts], [], 'Nothing was changed on both sides');
  await settle(phone, desk);
  await everywhere(both, EQS, ['kept', 'new', 'renamed'], 'Offline changes to EQs are kept');
  assert.equal(desk.rows(EQS).find(row => row.id === 'renamed').name, 'Second');
  await everywhere(both, TRIALS, ['finished-offline', 'shared'], 'The unsent result is kept');
  await everywhere(both, MEASUREMENTS, [], 'The deleted measurement is gone');
  for (const browser of [desk, phone]) assert.deepEqual(JSON.parse(browser.values.get(STARS)), { song: { starred: true }, next: { starred: true } }, 'An unsent star is kept');
}

for (const waiting of ['paused', 'after an error']) for (const section of [TRIALS, STARS]) {
  // After "delete all" the listener settles one section before Sync ran here. The other sections still lose what was erased.
  const both = await pair({ protectedAccount: true }), { world, desk, phone } = both;
  desk.save(EQS, { id: 'erased', name: 'Erased EQ' });
  desk.values.set(STARS, '{"erased":{"starred":true}}');
  await settle(desk, phone);
  phone.save(TRIALS, local('finished-here'));
  const hold = () => phone.values.set(...waiting === 'paused' ? ['yinyang-account-sync-paused', 'true'] : ['yinyang-account-sync-retry-at', String(world.clock + 36e5)]);
  hold();
  await world.deleteLinkedData();
  await world.recreate();
  await desk.relink();
  desk.clear();
  desk.save(EQS, { id: 'new', name: 'New EQ' });
  desk.save(TRIALS, local('new-result'));
  desk.values.set(STARS, '{"new":{"starred":true}}');
  await desk.check();
  await phone.relink();
  await phone.resolve(section, section === TRIALS ? 'Combine both copies' : 'Keep account copy');
  if (section === STARS) phone.values.set(STARS, '{"new":{"starred":true},"later":{"starred":true}}');
  phone.values.delete('yinyang-account-sync-paused');
  phone.values.delete('yinyang-account-sync-retry-at');
  await phone.check();
  if (section === STARS) {
    // Changed again after the choice: the listener is asked, and nothing is dropped without a word.
    assert.deepEqual([...phone.conflicts], [STARS]);
    await phone.resolve(STARS, 'Keep browser copy');
    await settle(phone, desk);
    for (const browser of [desk, phone]) assert.deepEqual(JSON.parse(browser.values.get(STARS)), { new: { starred: true }, later: { starred: true } }, 'A star set after the choice is kept');
  }
  await settle(phone, desk);
  await everywhere(both, EQS, ['new'], `The erased EQ does not return through another section (${waiting})`);
  await everywhere(both, TRIALS, ['finished-here', 'new-result'], 'The unsent result arrives');
  await everywhere(both, MEASUREMENTS, [], 'The erased measurement does not return');
  assert.ok(![desk, phone].some(browser => browser.values.get(STARS).includes('erased')), 'The erased star does not return');
  assert.equal(phone.status, MATCHED);
}

for (const refilled of [false, true]) {
  const both = await pair({ protectedAccount: true }), { world, desk, phone } = both;
  desk.save(EQS, { id: 'old', name: 'Original' });
  await settle(desk, phone);
  phone.online = false;
  phone.save(EQS, { id: 'old', name: 'Renamed offline' });
  phone.save(TRIALS, local('finished-offline'));
  await phone.check();
  const previous = world.subject;
  await world.deleteLinkedData();
  assert.equal((await world.account()).epoch, undefined, 'The original Sync row was deleted');
  await world.recreate();
  assert.notEqual(world.subject, previous);
  await desk.relink();
  desk.clear();
  if (refilled) {
    desk.save(EQS, { id: 'new', name: 'Replacement' });
    await desk.check();
    assert.deepEqual((await world.account()).ids(EQS), ['new']);
    // A later deletion of one submission does not hide the full one.
    const later = uuid();
    world.submit('measurement', later);
    await world.erase('measurement', later);
  }
  await phone.relink();
  phone.online = true;
  await phone.check();
  assert.equal(phone.conflicts.length, 0);
  await settle(phone, desk);
  await everywhere(both, EQS, refilled ? ['new'] : [], 'The deleted EQ stays gone after recreation');
  await everywhere(both, TRIALS, ['finished-offline'], 'The unsent result reaches the recreated account');
}

console.log('PASS Sync after a deletion: unsent results, EQs, tournaments and stars stay and arrive. Deleted results leave every browser, edited or not. If a browser cannot know that a result was deleted, it asks before removing it, keeps it out of the account until then, and both answers work, also after a restore or a lost answer from the server. Contributed measurements and targets become private again; a withdrawn target does not stop Sync. Conflicts, paused browsers, edits during an upload, a closed tab, a listening page and "delete all" are covered. Synthetic SQLite only.');
