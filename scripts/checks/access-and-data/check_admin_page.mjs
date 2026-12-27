// The admin page in a real browser: local dates in the filters, questions before what cannot be undone, notices that end,
// failed loads that can be tried again, focus in the review form, and what the tables count.
// ../browser.mjs says how to start it. The check answers every request for data itself. No admin session, account or database is involved.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { launch, origin } from '../browser.mjs';

const browser = await launch();

const LISTS = ['target-lab-trials', 'target-lab-measurements', 'target-lab-private-targets', 'target-lab-personal-shootouts-v1'];
const one = randomUUID(), two = randomUUID(), createdAt = Date.parse('2026-12-24T20:00:00Z');
const row = more => ({ id: randomUUID(), accountId: null, browserId: randomUUID(), listenerNickname: null, songTitle: null, songArtist: null, songAlbum: null, headphoneType: 'ie', voterId: 'v', createdAt, ...more });
const run = (testMode, result, ranked = true) => row({ testMode, result, trialId: ranked ? randomUUID() : null, measurementId: null, researchContext: null, targetAId: one, targetBId: two, targetAName: 'One', targetBName: 'Two', intervals: '[]', heardA: 9, heardB: 9, overlapSeconds: 9 });
const records = {
  shootoutFailuresQueryUrl: null, songSuggestions: [], personalChoices: [], communityChoices: [], referenceChoices: [], deletionTotals: [], moderationEvents: [], feedback: [], researchMeasurements: [], preferenceExports: [], musicVotes: [],
  targets: [[one, 'One'], [two, 'Two']].map(([id, name]) => ({ id, name, creator: 'Fixture', status: 'approved', createdAt })),
  votes: Array.from({ length: 30 }, (_, i) => row({ winnerId: one, loserId: two, testMode: 'blind', reasonTags: '[]', otherReason: null, createdAt: i ? createdAt - 3 * 86_400_000 - i * 60_000 : createdAt })),
  openChoices: [run('open', 'tie')],
  listeningRuns: [run('blind', 'a'), run('blind', 'tie'), run('bring', 'tie'), run('open', 'tie', false), run('blind', 'tie', false)],
};
const notice = more => ({ id: 'first', active: true, message: 'Made-up notice', pauseSubmissions: true, lockedFeatures: ['shootouts'], expiresAt: null, enabled: false, ...more });
const quiet = { id: '', active: false, message: '', pauseSubmissions: false, lockedFeatures: [], expiresAt: null, enabled: false };

/** One made-up browser. `server` can be changed while the page is open. */
async function visitor(options, server) {
  const context = await browser.newContext({ locale: 'en-US', serviceWorkers: 'block', ...options }), log = [];
  await context.route(url => /^\/(api|__private)\//.test(url.pathname), async route => {
    const request = route.request(), { pathname, searchParams } = new URL(request.url()), method = request.method();
    log.push(`${method} ${pathname}`);
    const answer = json => route.fulfill({ json }), part = pathname.split('/').at(-1);
    if (server.failing?.includes(part)) return route.fulfill({ status: 503, json: { error: 'Made-up failure.' } });
    if (pathname === '/api/owner-research') return answer(records);
    if (part === 'archive') return answer({ archives: [], planning: { rows: [] }, studies: [], releases: [], accounting: { completed: 0, spentNumerator: '0', spentDenominator: '1', programBound: 1, nextScale: '1', legacyEpsilon: 0 } });
    if (part === 'service-status' || part === 'maintenance') return answer(server.notice ?? quiet);
    if (part === 'invite-system') return answer({ enabled: Boolean(server.invites) });
    if (part === 'invites') return answer({ invites: [{ id: randomUUID(), label: 'Alex', created_at: 1, code_expires_at: 2e9, redeemed_at: 1, session_expires_at: 2e9, revoked_at: null }] });
    if (part === 'admin-session') return answer({ admin: false, expiresAt: null });
    if (part === 'guided') return answer({ sessions: [], deletionTotals: [], next: null });
    if (part === 'target-removals') return answer({ requests: [] });
    if (part === 'community-pilot') {
      const catalog = searchParams.get('catalog');
      if (catalog === 'slow') await new Promise(done => setTimeout(done, 900));
      return answer(method === 'PATCH' ? { ok: true } : { catalogs: [{ id: 'slow', period: '2026-11', headphone_type: 'ie' }, { id: 'quick', period: '2026-12', headphone_type: 'ie' }], analysis: catalog ? { catalog } : null, adaptive: {}, records: [{ kind: 'community', id: randomUUID(), headphone_type: 'ie', excluded: 0 }] });
    }
    return route.fulfill({ status: 403, json: { error: 'Made-up refusal.' } });
  });
  const page = await context.newPage(), questions = [];
  page.setDefaultTimeout(60_000);
  let yes = false;
  page.on('dialog', dialog => { questions.push(dialog.message()); return yes ? dialog.accept() : dialog.dismiss(); });
  return { context, page, log, questions, agree: value => { yes = value; }, changes: () => log.filter(line => !line.startsWith('GET')).length };
}
/** Waits until `read` gives what is expected. */
async function until(read, expected, label) {
  let value;
  for (let i = 0; i < 300; i++) { value = await read(); if (value === expected) return; await new Promise(done => setTimeout(done, 100)); }
  assert.equal(value, expected, label);
}
const openAll = page => page.evaluate(() => document.querySelectorAll('details').forEach(item => { item.open = true; }));

async function adminPage() {
  const server = { notice: notice({ expiresAt: Date.now() + 40_000 }) };
  const { context, page, log, questions, agree, changes } = await visitor({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Tokyo' }, server);
  await context.addInitScript(keys => { if (localStorage.made) return; localStorage.made = '1'; for (const key of keys) localStorage.setItem(key, JSON.stringify([{ id: 'admin', adminTestOnly: true }, { id: 'own' }])); }, LISTS);
  const load = async () => { await page.goto(origin + '/owner-research'); await page.locator('.admin-section-nav').waitFor(); };
  await load();
  const review = page.locator('.admin-review .admin-grid').first(), rows = () => review.getByRole('status').innerText();
  // 20:00 UTC on December 24 is December 25 in Tokyo, and the table shows it so.
  assert.match(await review.locator('tbody time').first().innerText(), /^12\/25\/2026/);
  for (const [day, found] of [['2026-12-25', 1], ['2026-12-24', 0]]) { await review.getByLabel('Filter Submitted').fill(day); await until(rows, `${found} of 30 rows`, `rows on ${day}`); }
  await review.getByLabel('Filter Submitted').fill('');

  const results = page.locator('#research-records .admin-grid').first(), mode = page.locator('#research-records .owner-filters select').nth(1);
  const ties = () => results.locator('tbody tr').first().locator('td').nth(4).innerText();
  for (const [name, count] of [['blind', 1], ['bring', 1], ['open', 1], ['all', 3]]) { await mode.selectOption(name); await until(ties, String(count), `ties, ${name}`); }

  const focused = () => page.evaluate(() => document.activeElement?.textContent ?? '');
  await review.getByRole('button', { name: 'Erase for privacy…' }).first().press('Enter');
  await until(focused, 'Permanently Erase vote', 'the form takes the focus');
  await page.locator('.admin-review-form').getByRole('button', { name: 'Cancel' }).press('Enter');
  await until(focused, 'Erase for privacy…', 'the focus goes back to the button');

  const archive = () => log.filter(line => line.endsWith('/archive')).length;
  assert.equal(archive(), 0, 'a closed archive asks for nothing');
  await openAll(page); await until(archive, 1, 'the open archive asks once');
  const alerts = () => page.getByLabel('Protected statistics archive').getByRole('alert').count(), refresh = page.getByRole('button', { name: 'Refresh archive' });
  server.failing = ['archive']; await refresh.press('Enter'); await until(alerts, 1, 'a failed refresh says so');
  server.failing = []; await refresh.press('Enter'); await until(alerts, 0, 'a good refresh clears it');

  const pilot = page.getByLabel('Community pilot'), shown = async () => (await pilot.locator('summary').last().innerText()) + (await pilot.locator('pre').last().innerText()).replace(/\s/g, '');
  await pilot.getByRole('button', { name: 'Load pilot catalogs' }).press('Enter');
  await pilot.getByRole('button', { name: '2026-11 · ie' }).press('Enter'); await pilot.getByRole('button', { name: '2026-12 · ie' }).press('Enter');
  await page.waitForTimeout(1200);
  const quick = 'Private diagnostics for 2026-12 · ie{"catalog":"quick"}';
  assert.equal(await shown(), quick, 'a slow answer does not replace the catalog chosen last');
  await pilot.getByLabel('Moderation reason').fill('Fixture'); await pilot.getByRole('button', { name: 'Exclude from pilot analysis' }).press('Enter');
  await page.waitForTimeout(500); assert.equal(await shown(), quick, 'the catalog stays open after an exclusion');

  /** A refused question changes nothing, an accepted one does. */
  async function asks(button, question, changed) {
    const before = await changed();
    agree(false); await button.press('Enter'); await page.waitForTimeout(300);
    assert.match(questions.at(-1) ?? '', question); assert.equal(await changed(), before, `${question} refused`);
    agree(true); await button.press('Enter'); await until(async () => await changed() !== before, true, `${question} accepted`); agree(false);
  }
  await asks(page.getByRole('switch', { name: /Invite system/ }), /without a code can no longer/, changes);
  const kept = () => page.evaluate(keys => keys.map(key => JSON.parse(localStorage.getItem(key)).map(item => item.id).join('+')).join(' '), LISTS);
  await asks(page.getByRole('button', { name: 'Clear labeled local tests' }), /1 comparison, 1 headphone measurement, 1 private target, 1 Personal run/, kept);
  assert.equal(await kept(), 'own own own own', 'only what was made as admin goes');

  assert.match(await page.locator('#maintenance-contributions-dependency').innerText(), /paused with Shootouts/);
  const badge = page.locator('.maintenance-live-badge'), message = page.locator('.maintenance-message textarea');
  await message.fill('Still being written');
  assert.equal(await badge.innerText(), 'Live');
  await page.waitForTimeout(Math.max(0, server.notice.expiresAt - Date.now())); server.notice = quiet;
  await until(() => badge.innerText(), 'Off', 'the panel notices that the notice has ended');
  assert.equal(await message.inputValue(), 'Still being written');

  Object.assign(server, { invites: true, failing: ['service-status', 'target-removals', 'guided'] });
  await load();
  await until(() => badge.innerText(), 'Unknown', 'a state that could not be loaded');
  const removals = page.locator('#target-removals');
  assert.ok(!(await removals.innerText()).includes('Loading')); assert.match(await page.locator('#guided-tuning-sessions summary').first().innerText(), /could not load/);
  server.failing = [];
  await page.locator('.service-status-panel').getByRole('button', { name: 'Try again' }).press('Enter'); await until(() => badge.innerText(), 'Off', 'the second try');
  await removals.getByRole('button', { name: 'Try again' }).press('Enter'); await removals.getByText('No open requests.').waitFor();
  await openAll(page);
  await asks(page.getByRole('button', { name: 'Revoke' }), /Alex/, changes);
  await context.close();
}

async function publicNotice() {
  const server = { notice: notice() }, { context, page } = await visitor({ viewport: { width: 375, height: 700 } }, server), popup = page.locator('.service-warning-popup');
  await page.goto(origin + '/about'); await popup.waitFor();
  assert.match(await popup.textContent(), /Unavailable: Shootouts, Shared Uploads & Suggestions\./, 'everything that is paused is named');
  await popup.getByRole('button').click();
  const checked = page.waitForResponse(/\/api\/maintenance/); await page.goto(origin + '/terms'); await checked; await page.waitForTimeout(1500);
  assert.equal(await popup.count(), 0, 'a dismissed notice stays away on the next page');
  server.notice = notice({ id: 'second' }); await page.goto(origin + '/about'); await popup.waitFor();
  await context.close();
}

/** How often an open page asks in the background within ten minutes. */
async function background(path, hidden) {
  const { context, page, log } = await visitor({}, {});
  await page.clock.install();
  if (hidden) await context.addInitScript(() => Object.defineProperty(document, 'visibilityState', { get: () => 'hidden' }));
  await page.goto(origin + path);
  // The notice is asked for once the page runs. A hidden page asks for nothing, so there the time has to do.
  if (hidden) await page.waitForTimeout(12_000); else await until(() => log.includes('GET /api/maintenance'), true, 'the page runs');
  await page.waitForTimeout(1500);
  log.length = 0;
  for (let i = 0; i < 20; i++) { await page.clock.runFor(30_000); await page.waitForTimeout(60); }
  await context.close();
  return ['invite-system', 'admin-session'].map(part => log.filter(line => line.endsWith(part)).length);
}

const [, , ...asked] = await Promise.all([adminPage(), publicNotice(), background('/about', false), background('/my-data', false), background('/my-data', true)]);
assert.deepEqual(asked, [[0, 0], [10, 0], [0, 0]], 'invitation and admin session requests of About, My Data and a hidden My Data');
await browser.close();
console.log('PASS admin page: local days, blind ties, focus, one archive request, questions before what cannot be undone, ended and failed notices, pilot catalogs. Public notice: every pause named, dismissed once. No background requests where nothing uses them.');
