// Three made-up browsers of one account work in random order: they save, edit, contribute, remove and delete, lose the
// connection, close tabs, clear their data and sync. The Sync code, the server and the database schema are the real ones.
// Whatever the order, nothing that was deleted comes back unless the listener keeps it, nothing that was saved is lost, no
// browser asks about a result that was not deleted, and Sync never gets stuck.
// In every third account the browsers also have a tab that was opened under update286. After a deletion such a tab replaces what
// its browser saved with the account copy. That is live today and cannot be changed from here, so exactly that loss is expected,
// and every other one fails.
// Arguments: the first seed and the number of steps, for example "7 5000", and "update286" for such tabs in every account. The
// same arguments repeat the same run.
import assert from 'node:assert/strict';
import { syncWorld } from '../../sync-browsers-fixture.mjs';

const [firstSeed = 1, wantedSteps = 1000] = process.argv.slice(2, 4).map(Number), alwaysMixed = process.argv[4] === 'update286';
const STEPS_PER_ACCOUNT = 45;
const TRIALS = 'target-lab-trials', EQS = 'target-lab-library-eqs-v1', MEASUREMENTS = 'target-lab-measurements', TARGETS = 'target-lab-private-targets';
const SECTIONS = [TRIALS, EQS, MEASUREMENTS, TARGETS];
const PAUSED = 'yinyang-account-sync-paused';
const total = { accounts: 0, steps: 0, deleted: 0, deletedUnsent: 0, withdrawn: 0, oldTabs: 0, kept: 0, dropped: 0, choices: 0, retries: 0, checks286: 0, replaced286: 0 };

let seed = firstSeed;
const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const pick = list => list[Math.floor(random() * list.length)];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** An Open choice whose answer was lost, made with the code of the listening page. "Send again" is offered for it. */
const CHOICE = { name: 'choice', section: TRIALS, kind: 'run' };
/** What a listener can save. `kind` is the submission behind the row. With a `link`, the row also exists without one. */
const FORMS = [
  { name: 'result', section: TRIALS, row: id => ({ id, recorded: false }) },
  { name: 'EQ', section: EQS, row: id => ({ id }) },
  { name: 'vote', section: TRIALS, kind: 'vote', row: (id, record) => ({ id, serverTrialId: record, recorded: true }) },
  { name: 'tie', section: TRIALS, kind: 'run', row: id => ({ id, recorded: false, researchRecorded: true }) },
  { name: 'measurement', section: MEASUREMENTS, kind: 'measurement', link: 'researchContributionId', row: id => ({ id }) },
  { name: 'target', section: TARGETS, kind: 'target', link: 'submissionId', row: id => ({ id, status: 'local', visibility: 'private' }) },
];
const contributed = (item, record) => ({ ...item.row, ...item.form.name === 'target' && { status: 'pending', visibility: 'public' }, [item.form.link]: record });
function privateAgain({ form, row }) {
  const { [form.link]: record, ...rest } = row;
  return record && form.name === 'target' ? { ...rest, status: 'local', visibility: 'private' } : rest;
}

async function account(protectedAccount, mixed) {
  const world = await syncWorld({ protectedAccount }), browsers = [], items = [], log = [];
  for (const name of ['Desk', 'Phone', 'Tablet']) browsers.push(Object.assign(await world.browser(), { name, tab: [] }));
  const label = item => `${item.form.name} ${item.id.slice(0, 6)}`;
  const holds = (browser, item) => browser.rows(item.section).some(row => row.id === item.id);
  // A confirmed result can still be on its way back to the list while an upload holds the Sync lock.
  const savedRow = (browser, id) => browser.rows(TRIALS).find(row => row.id === id) ?? browser.waiting().trials.find(row => row.id === id);
  const inAccount = async item => JSON.parse((await world.account()).values[item.section] || '[]').find(row => row.id === item.id);
  /** Tabs keep their lists in memory, so a tab that is open now still has this row after it was deleted. */
  function rememberInTab(browser, item) {
    const row = browser.rows(item.section).find(row => row.id === item.id);
    // The listening page never writes an unanswered choice back, see `again`.
    if (row && item.form !== CHOICE && random() < 0.5) browser.tab.push({ item, row });
  }
  /** Only the browser that made an item changes it: two different edits are a conflict, which waits for the listener. */
  const ownItem = (browser, fits = () => true) => pick(items.filter(item => item.by === browser && !item.settled && holds(browser, item) && fits(item)));

  const actions = {
    save(browser) {
      const form = pick([...FORMS, FORMS.at(-1)]), id = crypto.randomUUID(), record = form.kind === 'run' ? id : crypto.randomUUID();
      const item = { id, form, section: form.section, by: browser, edits: 0, row: form.row(id, record) };
      const sent = form.kind && (!form.link || random() < 0.6);
      if (sent) { world.submit(form.kind, record, { run: id }); item.record = record; }
      if (sent && form.link) item.row = contributed(item, record);
      browser.save(item.section, item.row);
      items.push(item);
      return `saves ${label(item)}${form.link && sent ? ' and contributes it' : ''}`;
    },
    edit(browser) {
      const item = ownItem(browser);
      if (!item) return null;
      item.row = { ...item.row, note: ++item.edits };
      browser.save(item.section, item.row);
      return `edits ${label(item)}`;
    },
    contribute(browser) {
      const item = ownItem(browser, item => item.form.link && !item.record);
      if (!item) return null;
      item.record = crypto.randomUUID();
      world.submit(item.form.kind, item.record);
      item.row = contributed(item, item.record);
      browser.save(item.section, item.row);
      return `contributes ${label(item)}`;
    },
    remove(browser) {
      const item = ownItem(browser);
      if (!item) return null;
      item.removed = true;
      browser.remove(item.section, item.id);
      return `removes ${label(item)}`;
    },
    /** My Data deletes the submission and the rows of the account copy that name it. */
    async delete() {
      const item = pick(items.filter(item => item.record && !item.settled));
      if (!item) return null;
      const copy = await inAccount(item), sent = item.form.link ? copy?.[item.form.link] === item.record : !!copy;
      for (const browser of browsers) rememberInTab(browser, item);
      await world.erase(item.form.kind, item.record);
      Object.assign(item, { settled: true, erased: item.record });
      // A browser that has not synced yet cannot tell that something was deleted, so such a choice counts as one that never arrived.
      if (item.form === CHOICE) { item.record = null; item.either = !item.by.base(); if (item.either) item.erased = null; }
      if (!item.form.link) item.deleted = !item.either;
      else if (sent) item.either = true;
      item.row = privateAgain(item);
      total.deleted++;
      if (!sent) total.deletedUnsent++;
      return `deletes ${label(item)} in My Data, ${sent ? 'synced' : 'not synced yet'}`;
    },
    /** A pending target goes back to a private one. Sometimes the answer is lost, and the browser still calls it pending. */
    withdraw(browser) {
      const item = ownItem(browser, item => item.form.name === 'target' && item.record);
      if (!item) return null;
      for (const browser of browsers) rememberInTab(browser, item);
      world.withdraw(item.record);
      Object.assign(item, { settled: true, erased: item.record, row: privateAgain(item) });
      const answered = random() < 0.5;
      if (answered) browser.save(item.section, item.row);
      total.withdrawn++;
      return `withdraws ${label(item)}${answered ? '' : ', but the answer is lost'}`;
    },
    /** A tab that stayed open writes rows back that were deleted since. */
    oldTab(browser) {
      const rows = browser.tab.splice(0).filter(({ item, row }) => item.either || item.deleted || same(privateAgain({ ...item, row }), item.row));
      // A row that an update286 tab had dropped is there again.
      for (const { item, row } of rows) { browser.save(item.section, row); item.removed = false; }
      total.oldTabs += rows.length;
      return rows.length ? `writes back from an old tab: ${rows.map(({ item }) => label(item)).join(', ')}` : null;
    },
    /** The listener answers what happens to results that the server no longer has. */
    async answer(browser) {
      const waiting = items.filter(item => browser.missing().includes(item.id));
      if (!waiting.length) return null;
      const keep = random() < 0.5 && waiting.every(item => browsers.every(other => other === browser || !holds(other, item)));
      await browser.answer(keep);
      total[keep ? 'kept' : 'dropped'] += waiting.length;
      for (const item of waiting) item.deleted = true;
      if (keep) for (const item of waiting) Object.assign(item, { deleted: false, erased: null, by: browser, row: browser.rows(item.section).find(row => row.id === item.id) });
      return `${keep ? 'keeps' : 'removes'} ${waiting.map(label).join(', ')}`;
    },
    connection(browser) {
      browser.online = !browser.online;
      return browser.online ? 'is online' : 'is offline';
    },
    async page(browser) {
      const path = pick(['/listen', '/my-data', '/']);
      await browser.open(path);
      return 'opens ' + path;
    },
    async closeTab(browser) {
      browser.failBase = true;
      await browser.check();
      browser.failBase = false;
      await browser.open('/');
      return 'closes the tab during a check';
    },
    /** My Data clears one browser and pauses its Sync. The account keeps its copy; what was never synced is gone. */
    async clear(browser) {
      browser.clear();
      browser.values.set(PAUSED, 'true');
      browser.tab = [];
      await browser.open('/my-data');
      for (const item of items.filter(item => item.by === browser && !item.deleted)) {
        const kept = await inAccount(item);
        item.removed = !kept;
        if (kept) item.row = item.erased ? privateAgain({ ...item, row: kept }) : kept;
      }
      return 'clears its saved data';
    },
    /** The Resume button is on an account page. A cleared browser does not check the account from an ordinary page. */
    async resume(browser) {
      if (!browser.values.delete(PAUSED)) return null;
      await browser.open('/account-sync');
      return 'resumes Sync';
    },
    async check(browser) {
      const during = random() < 0.25;
      if (during) browser.beforeCommit = () => act(DURING_UPLOAD);
      await browser.check();
      browser.beforeCommit = null;
      return 'checks the account';
    },
  };
  /** The listener chooses in an Open test, and the page hears nothing back. The server has the result, or it never arrived. */
  actions.choose = async browser => {
    const page = browser.listen(), arrived = random() < 0.6 ? 'unheard' : 'lost', id = await page.choose(2, arrived, arrived);
    const item = { id, form: CHOICE, section: TRIALS, by: browser, edits: 0, page, row: browser.rows(TRIALS).find(row => row.id === id) };
    if (arrived === 'unheard') item.record = id;
    items.push(item);
    total.choices++;
    return `chooses ${label(item)}, ${arrived}`;
  };
  /** "Send again". Only a confirmation settles an open question. */
  actions.again = async browser => {
    const item = pick(items.filter(item => item.by === browser && item.page?.again));
    if (!item) return null;
    const asked = browser.missing().includes(item.id), here = asked || holds(browser, item);
    // It was deleted elsewhere, and this browser has not checked since. Sending it now would change it on both sides, and the
    // listener is asked about such a conflict. So only answers that change nothing on the server are used then.
    const noticed = asked || !here || !item.deleted;
    const answer = pick([['lost', 'lost'], [422], [500, 500], ...noticed ? [['unheard', 'unheard'], ['ok', 'ok']] : []]);
    await item.page.sendAgain(...answer);
    if (answer[0] === 'ok' || answer[0] === 'unheard') item.record = item.id;
    if (asked && answer[0] !== 'ok') assert.ok(browser.missing().includes(item.id), `${label(item)}: Send again is no answer`);
    if (here && (asked ? answer[0] === 'ok' : noticed)) Object.assign(item, { deleted: false, erased: null, settled: false, row: savedRow(browser, item.id) });
    total.retries++;
    return `sends ${label(item)} again, ${answer[0]}`;
  };
  /** A tab from before the update checks. If something was deleted since the last check, it takes the account copy as it is. */
  actions.check286 = async browser => {
    const base = browser.base() ?? null, copy = await world.account();
    const mine = items.filter(item => item.by === browser && !item.deleted), row = item => browser.rows(item.section).find(row => row.id === item.id);
    const before = new Map(mine.map(item => [item, row(item)])), waiting = JSON.stringify(browser.waiting());
    // Opening it is its first check.
    if (browser.old) await browser.old.check(); else browser.old = await browser.oldTab(pick(['/listen', '/my-data']));
    total.checks286++;
    assert.equal(JSON.stringify(browser.waiting()), waiting, 'An update286 tab does not touch what waits');
    for (const item of mine) {
      const now = row(item);
      if (same(now, before.get(item))) continue;
      const account = JSON.parse(copy.values[item.section] || '[]').find(row => row.id === item.id);
      assert.ok(same(now, account), `${label(item)} of ${browser.name} changed through an update286 tab, and not to the account copy`);
      if (!base || base.epoch === copy.epoch) continue;
      // As in `clear`: a copy that names a submission that is gone becomes private again with the next check.
      Object.assign(item, now ? { row: item.erased ? privateAgain({ ...item, row: now }) : now, removed: false } : { removed: true });
      total.replaced286++;
    }
    return 'checks in an update286 tab: ' + browser.old.status;
  };
  const DURING_UPLOAD = ['save', 'save', 'edit', 'contribute', 'remove', 'delete', 'delete', 'withdraw', 'oldTab', 'connection', 'choose', 'again'];
  const ANY = [...DURING_UPLOAD, 'save', 'save', 'edit', 'contribute', 'delete', 'withdraw', 'withdraw', 'oldTab', 'answer', 'page', 'closeTab', 'clear', 'resume', 'resume', 'choose', 'again', 'again', ...Array(9).fill('check'), ...mixed ? Array(5).fill('check286') : []];

  async function act(choices) {
    const browser = pick(browsers), done = await actions[pick(choices)](browser);
    total.steps++;
    if (done) log.push(`${browser.name} ${done}`);
    for (const browser of browsers) for (const id of browser.missing()) {
      const item = items.find(item => item.id === id);
      // A choice without an answer may have arrived and been deleted. Only the listener can say.
      if (item.form === CHOICE && !item.record && browser.waiting().trials.some(row => row.id === id && row.sent)) item.deleted = true;
      assert.ok(item.deleted, `${browser.name} asks about ${id}, which was not deleted`);
    }
    const copy = await world.account();
    for (const item of items) if (item.deleted) assert.ok(!copy.ids(item.section).includes(item.id), `${label(item)} was deleted and is in the account copy`);
  }

  const startedWith = seed;
  try {
    for (let step = 0; step < STEPS_PER_ACCOUNT; step++) await act(ANY);
    for (const browser of browsers) {
      browser.online = true;
      browser.values.delete(PAUSED);
      await browser.open('/account-sync');
      // One more result each: Sync still takes new work everywhere.
      const item = { id: crypto.randomUUID(), form: FORMS[0], section: TRIALS, by: browser };
      item.row = FORMS[0].row(item.id);
      browser.save(TRIALS, item.row);
      items.push(item);
    }
    for (let round = 0; round < 5; round++) for (const browser of browsers) await browser.check();
    for (const browser of browsers) {
      const answered = await actions.answer(browser);
      if (answered) log.push(`${browser.name} ${answered}`);
      for (let round = 0; round < 2; round++) for (const other of browsers) await other.check();
    }
    const copy = await world.account();
    for (const browser of browsers) for (const section of SECTIONS)
      assert.equal(browser.values.get(section) ?? '[]', copy.values[section] ?? '[]', `${browser.name} has the same ${section} as the account. ${browser.status}`);
    for (const item of items) {
      const row = JSON.parse(copy.values[item.section] || '[]').find(row => row.id === item.id);
      if (item.erased && row) assert.ok(!JSON.stringify(row).includes(item.form.link ? item.erased : item.id), `${label(item)} still names the deleted submission`);
      if (item.either) continue; // The account copy lost it. A browser that did not know can keep it as a private one.
      if (item.deleted || item.removed) assert.equal(row, undefined, `${label(item)} came back`);
      else assert.deepEqual(row, item.row, `${label(item)} of ${item.by.name} is lost or old`);
    }
  } catch (error) {
    console.log(log.join('\n'));
    console.log(`Repeat with: ${startedWith} ${STEPS_PER_ACCOUNT}${protectedAccount ? ', protected account' : ''}${mixed ? ', update286 tabs' : ''}`);
    throw error;
  }
}

while (total.steps < wantedSteps) {
  await account(total.accounts % 4 === 3, alwaysMixed || total.accounts % 3 === 2);
  total.accounts++;
}
console.log(`PASS Sync in random order: ${total.steps} steps in ${total.accounts} accounts with three browsers each. ${total.deleted} deletions (${total.deletedUnsent} before the row was synced), ${total.kept} deleted results kept and ${total.dropped} removed by the listener, ${total.withdrawn} withdrawn targets, ${total.oldTabs} rows written back by old tabs, ${total.choices} choices without an answer, ${total.retries} sent again, ${total.checks286} checks by update286 tabs (${total.replaced286} rows replaced by the account copy, as before). Nothing else was lost, nothing came back and Sync never got stuck.`);
