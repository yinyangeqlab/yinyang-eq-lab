// Sync with a long history, with results from before a browser was linked, with a conflict in one section only, and in a
// browser that lost its access. The Sync effect, the conflict review and the routes are the real ones.
import assert from 'node:assert/strict';
import { syncWorld } from '../../sync-browsers-fixture.mjs';

const TRIALS = 'target-lab-trials', MEASUREMENTS = 'target-lab-measurements', TARGETS = 'target-lab-private-targets';
const REVIEWS = 'target-lab-browser-reviews', AXIS = 'preference-tuning-axis-v1', ENDED = 'yinyang-account-sync-ended';
const result = (id, more = {}) => ({ id, targetA: 'a', targetB: 'b', result: 'tie', mode: 'open', createdAt: 1, ...more });

{
  // A page of the account copy is filled by size, so a long history arrives in a few requests.
  const world = await syncWorld(), desk = await world.browser();
  desk.save(TRIALS, ...Array.from({ length: 1000 }, (_, index) => result('row-' + index, { notes: 'é"\\'.repeat(20) })));
  await desk.check();
  const phone = await world.browser(), pages = [];
  assert.equal(phone.rows(TRIALS).length, 1000, 'A new browser receives every result');
  assert.ok(phone.reads < 20, `1,000 results took ${phone.reads} requests`);
  // One long entry between short ones: every page stays bounded and nothing is skipped.
  desk.save(MEASUREMENTS, { id: 'long', name: 'Long', notes: 'x'.repeat(2_000_000) });
  await desk.check();
  phone.onPage = page => pages.push(JSON.stringify(page).length);
  await phone.check();
  assert.equal(phone.rows(MEASUREMENTS)[0].notes.length, 2_000_000);
  assert.ok(Math.max(...pages) < 800_000, `The largest answer has ${Math.max(...pages)} characters`);
  assert.ok(pages.length < 25, `${pages.length} answers`);
}

{
  // A browser that shared results before it was linked: those belong to its earlier account and stay in this browser.
  // Everything else goes both ways.
  const world = await syncWorld(), desk = await world.browser(), phone = await world.browser(), earlier = await world.otherAccount();
  const vote = crypto.randomUUID(), run = crypto.randomUUID(), measurement = crypto.randomUUID(), target = crypto.randomUUID();
  world.submit('vote', vote, { account: earlier, run });
  world.submit('measurement', measurement, { account: earlier });
  world.submit('target', target, { account: earlier });
  phone.save(TRIALS, result(run, { recorded: true, serverTrialId: vote }), result('phone-result'));
  phone.save(MEASUREMENTS, { id: 'shared-before', name: 'Shared', researchContributionId: measurement }, { id: 'phone-measurement', name: 'Private' });
  phone.save(TARGETS, { id: 'proposed-before', name: 'Proposed', submissionId: target, points: [] });
  phone.values.set(REVIEWS, JSON.stringify([{ recordId: run, reason: 'Noise outside' }, { recordId: 'phone-result', reason: 'Fine' }]));
  desk.save(TRIALS, result('desk-result'));
  await desk.check();
  await phone.check();
  await desk.check();
  assert.match(phone.status, /matches the account|updated on this browser/);
  assert.deepEqual(phone.ids(TRIALS), [run, 'desk-result', 'phone-result'].sort(), 'The earlier result stays, and the new one arrives');
  assert.deepEqual(desk.ids(TRIALS), ['desk-result', 'phone-result']);
  assert.deepEqual(desk.ids(MEASUREMENTS), ['phone-measurement']);
  assert.deepEqual([phone.ids(MEASUREMENTS), phone.ids(TARGETS)], [['phone-measurement', 'shared-before'], ['proposed-before']]);
  assert.deepEqual([desk.ids(REVIEWS), phone.ids(REVIEWS)], [['phone-result'], ['phone-result', run].sort()], 'The review stays with its result');
  assert.deepEqual((await world.account()).ids(TARGETS), []);

  // It stays this way: nothing is sent again, edits and incoming changes keep the earlier rows.
  phone.uploads.length = 0;
  await phone.check();
  assert.deepEqual(phone.uploads, [], 'Known rows are not asked about again');
  phone.save(TRIALS, { ...phone.rows(TRIALS).find(row => row.id === run), notes: 'edited' });
  desk.save(TRIALS, result('desk-later'));
  await desk.check();
  await phone.check();
  assert.deepEqual(phone.ids(TRIALS), [run, 'desk-result', 'phone-result', 'desk-later'].sort());
  assert.equal(phone.rows(TRIALS).find(row => row.id === run).notes, 'edited');

  // An open tab that writes its older list back loses the mark. The next check sets it again.
  phone.values.set(TRIALS, JSON.stringify(phone.rows(TRIALS).map(({ otherAccount, ...row }) => row)));
  await phone.check();
  assert.match(phone.status, /matches the account/);
  assert.deepEqual(desk.ids(TRIALS), ['desk-later', 'desk-result', 'phone-result']);

  // A mark from an account this browser used before means nothing here: the row is asked about again and syncs.
  const own = { vote: crypto.randomUUID(), run: crypto.randomUUID() };
  world.submit('vote', own.vote, { run: own.run });
  phone.save(TRIALS, result(own.run, { recorded: true, serverTrialId: own.vote, otherAccount: 'an-account-used-before' }));
  await phone.check();
  await desk.check();
  assert.equal('otherAccount' in desk.rows(TRIALS).find(row => row.id === own.run), false, 'It arrives without the mark');
  assert.ok(!desk.ids(TRIALS).includes(run));
}

for (const [section, link, kind, extra] of [[MEASUREMENTS, 'researchContributionId', 'measurement', {}], [TARGETS, 'submissionId', 'target', { points: [], status: 'local', visibility: 'private' }]]) for (const page of ['any page', 'Sync & Devices']) {
  // Synced here, then submitted while this browser was disconnected and had another account, then linked again.
  // The account and the other browsers keep their version, and this browser keeps both.
  const world = await syncWorld(), desk = await world.browser(), phone = await world.browser(), record = crypto.randomUUID();
  phone.save(section, { id: 'mine', name: 'My own', ...extra });
  await phone.check();
  await desk.check();
  world.submit(kind, record, { account: await phone.startOver() });
  phone.save(section, { ...phone.rows(section)[0], name: 'Edited', [link]: record });
  await phone.relink();
  if (page === 'Sync & Devices') await phone.review();
  await phone.open('/account-sync');
  await phone.check();
  await desk.check();
  assert.deepEqual([(await world.account()).ids(section), desk.ids(section)], [['mine'], ['mine']], `${kind}, ${page}: nothing is deleted elsewhere`);
  assert.equal(desk.rows(section)[0].name, 'My own');
  const rows = phone.rows(section), submitted = rows.find(row => row[link] === record);
  assert.deepEqual(rows.map(row => row.name).sort(), ['Edited', 'My own'], `${kind}, ${page}: both versions are here`);
  assert.ok(submitted.otherAccount && submitted.id !== 'mine', 'The submitted one has an ID of its own');

  // It is settled: no further copies, and nothing is sent again.
  phone.uploads.length = 0;
  await phone.check();
  assert.deepEqual([phone.uploads, phone.rows(section)], [[], rows]);
}

{
  // Two different graph heights must not hold back results.
  const world = await syncWorld(), desk = await world.browser(), phone = await world.browser();
  desk.values.set(AXIS, '{"height":12}');
  desk.save(TRIALS, result('first'));
  await desk.check();
  phone.values.set(AXIS, '{"height":24}');
  phone.save(TRIALS, result('phone-1'));
  await phone.check();
  assert.deepEqual(phone.conflicts, [AXIS]);
  assert.deepEqual((await world.account()).ids(TRIALS), ['first', 'phone-1'], 'The new result is sent');
  assert.deepEqual(phone.ids(TRIALS), ['first', 'phone-1'], 'and the other one arrives');
  assert.deepEqual([phone.values.get(AXIS), (await world.account()).values[AXIS]], ['{"height":24}', '{"height":12}'], 'Both copies of the setting stay');

  // It is not sent again while nothing changes.
  phone.uploads.length = 0;
  await phone.check();
  assert.deepEqual([phone.uploads, phone.conflicts], [[], [AXIS]]);

  // A later edit back to an earlier value is not taken for agreement.
  const both = await syncWorld(), one = await both.browser(), two = await both.browser();
  one.values.set(AXIS, '{"height":0}');
  await one.check();
  await two.check();
  one.values.set(AXIS, '{"height":300}');
  await one.check();
  two.values.set(AXIS, '{"height":24}');
  two.save(TRIALS, result('two'));
  await two.check();
  assert.deepEqual(two.conflicts, [AXIS]);
  assert.deepEqual((await both.account()).ids(TRIALS), ['two']);
  two.values.set(AXIS, '{"height":0}');
  await two.check();
  assert.equal(two.values.get(AXIS), '{"height":300}', 'Unchanged since the last sync, so the account copy arrives');
  assert.deepEqual(two.conflicts, []);

  // The listener’s choice ends it.
  await phone.resolve(AXIS, 'Keep browser copy');
  await phone.check();
  await desk.check();
  assert.deepEqual([phone.conflicts, desk.values.get(AXIS)], [[], '{"height":24}']);
}

{
  // A browser that lost its access says so on every page until the listener has read it, and sends nothing there.
  const world = await syncWorld(), phone = await world.browser();
  await phone.open('/shootout');
  phone.save(TRIALS, result('before'));
  await phone.check();
  phone.signOut();
  phone.save(TRIALS, result('after'));
  await phone.check();
  assert.match(phone.status, /^Sync has stopped on this browser/);
  const reads = phone.reads;
  await phone.open('/music-library');
  assert.equal(phone.reads, reads, 'No refused request on ordinary pages');
  assert.match(phone.status, /^Sync has stopped on this browser/);
  assert.equal(phone.values.get(ENDED), 'true');
  phone.signIn();
  await phone.open('/account-sync');
  assert.equal(phone.values.get(ENDED), undefined);
  assert.deepEqual((await world.account()).ids(TRIALS), ['after', 'before']);

  // Paused and signed out: at most one refused report.
  phone.signOut();
  phone.values.set('yinyang-account-sync-paused', 'true');
  phone.reports = 0;
  await phone.open('/version');
  for (let turn = 0; turn < 20; turn++) await phone.tick(3000);
  assert.ok(phone.reports <= 1, `${phone.reports} reports in a minute`);
  await phone.open('/music-library');
  assert.ok(phone.reports <= 1, 'and none on the next page');
  assert.doesNotMatch(phone.status, /account copy/);
}

{
  // Disconnected from another browser: the site gives this one a new account before Sync is refused even once.
  const world = await syncWorld(), phone = await world.browser();
  await phone.open('/my-profile');
  phone.save(TRIALS, result('kept-here'));
  await phone.check();
  await phone.startOver();
  for (const page of ['/account-sync', '/glossary', '/my-profile']) {
    await phone.open(page);
    assert.match(phone.status, /^Sync has stopped on this browser/, page);
  }
  assert.deepEqual(phone.ids(TRIALS), ['kept-here'], 'Its results stay');
  // Dismissed: ordinary pages stay quiet, also after another visit to Sync & Devices.
  phone.values.delete(ENDED);
  await phone.open('/account-sync');
  phone.status = '';
  await phone.open('/glossary');
  assert.equal(phone.status, '');
}

{
  // Sync turned off in the data choices of the same account is the listener's own choice.
  const world = await syncWorld(), phone = await world.browser();
  await phone.open('/my-profile');
  await world.setSync(false);
  await phone.open('/account-sync');
  assert.match(phone.status, /^Account sync is off/);
  await world.setSync(true);
  await phone.open('/glossary');
  assert.match(phone.status, /matches the account/);
}

console.log('PASS Sync: long histories, results from an earlier account, a conflict in one section, lost access.');
