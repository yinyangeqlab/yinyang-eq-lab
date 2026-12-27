// What a listener sees and where the keyboard focus is after a consent or deletion action in My Data and the data
// choices form: accepted, refused, offline, changed elsewhere, full browser storage, and a second tab. Also the names
// of the choices, the sharing line in You, the privacy contents, and the order of the headings.
// ../browser.mjs says how to start it. The check answers every API request itself, so no account or database is involved.
import assert from 'node:assert/strict';
import { VOTE_DATA_NOTICE_VERSION } from '../../../site/lib/vote-data-notice.ts';
import { ACTIVITY_MONITORING_NOTICE_VERSION } from '../../../site/lib/activity-monitoring.ts';
import { launch, origin } from '../browser.mjs';


const CHOICES = {
  syncEnabled: false, historicalStudies: [], protectedAccount: false, nickname: '', publicUsername: '',
  submissionsEnabled: true, agreementVersion: VOTE_DATA_NOTICE_VERSION, agreedAt: 1_790_000_000_000,
  shareMusic: false, personalResearchEnabled: false, communityEnabled: false,
  activityMonitoringEnabled: false, activityMonitoringVersion: null, activityLogs: [], activityLogLimit: 500,
  sharedAdmin: false, testOnly: false, consentTestOnly: false,
  records: Array.from({ length: 12 }, (_, i) => ({ kind: 'vote', id: `made-up-${i}`, title: `Vote ${i}`, createdAt: 1_790_000_000_000 - i })),
};
const LOST = 'The site could not be reached. Check your connection';
const DELETE_BUTTON = 'Permanently delete', PAUSED = 'yinyang-account-sync-paused', MONITORING = 'yinyang-activity-monitoring';

/** One made-up browser. `server` can be changed while the page is open; `full` names storage keys that refuse a write. */
async function visitor(browser, width, { data = {}, server: start = {}, stored = {}, full = [] } = {}) {
  const context = await browser.newContext({ viewport: { width, height: width < 500 ? 812 : 900 }, serviceWorkers: 'block' });
  const server = { load: 200, save: 200, data: { ...CHOICES, ...data }, sent: [], bodies: [], loads: 0, ...start };
  await context.route(url => url.pathname.startsWith('/api/'), async route => {
    const request = route.request(), refused = { error: 'Made-up refusal.' };
    const { pathname } = new URL(request.url());
    if (server.other?.[pathname]) return route.fulfill({ json: server.other[pathname] });
    if (pathname !== '/api/my-data') return route.fulfill({ status: Number(server.load) > 200 ? server.load : 403, json: refused });
    if (request.method() === 'GET') {
      if (!new URL(request.url()).search) server.loads++;
      await server.wait;
      if (server.load === 'offline') return route.abort('internetdisconnected');
      return route.fulfill({ status: server.load, json: server.load === 200 ? server.data : refused });
    }
    server.sent.push(request.method()); server.bodies.push(request.postDataJSON());
    if (server.save === 'offline') return route.abort('internetdisconnected');
    return route.fulfill({ status: server.save, json: server.save === 200 ? { ok: true } : refused });
  });
  await context.addInitScript(({ stored, full }) => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) { if (full.includes(key)) throw new DOMException('full', 'QuotaExceededError'); return write.call(this, key, value); };
    if (sessionStorage.getItem('check-prepared')) return;
    write.call(sessionStorage, 'check-prepared', '1');
    for (const [key, value] of Object.entries(stored)) write.call(localStorage, key, value);
  }, { stored, full });
  const open = async path => {
    const page = await context.newPage(); page.setDefaultTimeout(60_000); await page.goto(origin + path);
    // Before the page's own scripts have taken over, a click or a key does nothing.
    await page.waitForFunction(() => { const node = document.querySelector('main button'); return node && Object.keys(node).some(key => key.startsWith('__react')); });
    return page;
  };
  return { context, server, open, close: () => context.close() };
}
const read = (page, key) => page.evaluate(key => localStorage.getItem(key), key);
const focused = page => page.evaluate(() => {
  const element = document.activeElement;
  return { text: (element.textContent || element.getAttribute('aria-label') || '').trim(), tag: element.tagName, result: element.classList.contains('data-result'), inside: !!element.closest('[role=dialog]') };
});
const focusOn = (page, selector) => page.waitForFunction(selector => document.activeElement?.matches(selector), selector);
/** Opens a confirmation in My Data, types the asked words and confirms. */
async function remove(page, opener, words) {
  await page.getByRole('button', { name: opener }).first().click();
  await page.locator('.data-confirm input').last().fill(words);
  await page.getByRole('button', { name: DELETE_BUTTON }).click();
}
const clearBrowser = page => remove(page, 'Clear saved data in this browser…', 'CLEAR THIS BROWSER');
const myData = async guest => { const page = await guest.open('/my-data'); await page.locator('.data-records article').first().waitFor(); return page; };
/** The message after the reload: shown, focused, and not repeated by another reload. */
async function finished(page, expected) {
  await page.waitForFunction(text => document.querySelector('.data-result')?.textContent.includes(text), expected);
  await focusOn(page, '.data-result');
  assert.equal(new URL(page.url()).search, '', 'the address no longer says that something was cleared');
}

const CASES = {
  async 'a refused deletion explains itself beside its button'(browser, width) {
    for (const save of [500, 'offline']) {
      const guest = await visitor(browser, width, { server: { save } }), page = await myData(guest);
      await page.locator('.data-records button').nth(6).click();
      await page.locator('.data-confirm input').last().fill('DELETE');
      for (let press = 0; press < 2; press++) {
        await page.getByRole('button', { name: DELETE_BUTTON }).click();
        const alert = page.locator('.data-confirm [role=alert]'); await alert.waitFor();
        if (save === 'offline') assert.equal(await alert.innerText(), `${LOST}, then check your submitted data before trying again.`);
        await focusOn(page, '.data-confirm .data-danger');
        const box = await alert.boundingBox();
        assert.ok(box.y >= 0 && box.y + box.height <= page.viewportSize().height, 'the reason is on screen');
      }
      assert.equal(guest.server.sent.length, 2, 'the focused button tries again');
      assert.equal(await page.getByRole('button', { name: 'Try loading again' }).count(), 0, 'nothing failed to load');
      await guest.close();
    }
  },
  async 'a cleared browser says so once, also in the other tab'(browser, width) {
    const guest = await visitor(browser, width), page = await myData(guest), other = await myData(guest);
    await clearBrowser(page);
    await finished(page, 'This browser’s saved site data was cleared. Server submissions were not changed.');
    await finished(other, 'This browser was cleared in another tab.');
    assert.equal(await read(page, PAUSED), null, 'a browser without Sync gets no pause');
    await page.reload(); await page.locator('.data-records article').first().waitFor();
    assert.equal(await page.locator('.data-result').count(), 0, 'a reload does not repeat it');
    await guest.close();
  },
  async 'deleting everything ends with its result, not with an error'(browser, width) {
    const guest = await visitor(browser, width), page = await myData(guest);
    guest.server.load = 401;
    await remove(page, 'Delete linked data and sign out…', 'DELETE ALL MY DATA');
    await finished(page, 'Data linked to this sign-in was deleted');
    await page.locator('main [role=status]', { hasText: 'Loading your data' }).waitFor({ state: 'detached' });
    assert.equal(await page.locator('main [role=alert]').count(), 0);
    await guest.close();
  },
  async 'clearing pauses Sync, also when My Data did not load'(browser, width) {
    for (const [name, options, paused] of [
      ['Sync on', { data: { syncEnabled: true } }, 'true'],
      ['not loaded, used Sync before', { server: { load: 500 }, stored: { 'yinyang-account-sync-known': 'true' } }, 'true'],
      ['not loaded, a saved Sync copy', { server: { load: 500 }, stored: { 'yinyang-account-sync-base-v1': '{"values":{}}' } }, 'true'],
      ['not loaded, paused before', { server: { load: 500 }, stored: { [PAUSED]: 'true' } }, 'true'],
      ['not loaded, never used Sync', { server: { load: 500 } }, null],
    ]) {
      const guest = await visitor(browser, width, options), page = options.server ? await guest.open('/my-data') : await myData(guest);
      if (options.server) await page.getByRole('button', { name: 'Try loading again' }).waitFor();
      await clearBrowser(page);
      await finished(page, paused ? 'Automatic sync is paused here' : 'Server submissions were not changed');
      assert.equal(await read(page, PAUSED), paused, name);
      await guest.close();
    }
  },
  async 'a finished deletion is not reported as failed when storage is full'(browser, width) {
    const guest = await visitor(browser, width, { full: ['yinyang-sharing-event'] }), page = await myData(guest);
    await remove(page, 'Delete submission…', 'DELETE');
    await page.locator('.data-result', { hasText: 'permanently deleted' }).waitFor(); await focusOn(page, '.data-result');
    assert.equal(await page.locator('.data-confirm').count(), 0);
    await guest.close();
  },
  async 'My Data tells the truth about the tools and Sync after a withdrawal'(browser, width) {
    for (const syncEnabled of [true, false]) {
      const guest = await visitor(browser, width, { data: { submissionsEnabled: false, syncEnabled } }), page = await myData(guest), text = await page.locator('main').innerText();
      assert.match(text, /After withdrawal every listening tool keeps working\./); assert.doesNotMatch(text, /closes listening-tool access/);
      assert.equal(/New results stay in this browser\./.test(text), !syncEnabled); assert.equal(/Private Sync still keeps a copy on the server/.test(text), syncEnabled);
      await guest.close();
    }
  },
  async 'a refused save keeps the keyboard inside the data choices form'(browser, width) {
    for (const save of [500, 409, 'offline']) {
      const guest = await visitor(browser, width, { server: { save } }), page = await guest.open('/participation?review=1&return_to=/my-data');
      const dialog = page.getByRole('dialog'), confirm = dialog.getByRole('button', { name: 'Confirm' });
      await dialog.getByRole('switch', { name: 'Song Details' }).focus(); await page.keyboard.press('Space');
      await confirm.focus(); await page.keyboard.press('Enter');
      await dialog.getByRole('alert').waitFor();
      if (save === 'offline') assert.equal(await dialog.getByRole('alert').innerText(), `${LOST}, then check your choices before trying again.`);
      await focusOn(page, save === 409 ? 'dialog h2' : '.vote-data-continue');
      for (const key of ['Tab', 'Shift+Tab']) for (let press = 0; press < 22; press++) {
        await page.keyboard.press(key);
        // After its last control a dialog hands the focus to the browser's own bar, which reads as the body here.
        const now = await focused(page); assert.ok(now.inside || now.tag === 'BODY', `${save}: ${key} reaches nothing behind the form, not ${now.text}`);
      }
      await page.keyboard.press('Escape'); await page.waitForURL('**/my-data');
      await guest.close();
    }
  },
  async 'the data choices form closes only when asked, and never while it saves'(browser, width) {
    let answer; const guest = await visitor(browser, width, { server: { save: 500 } }), page = await guest.open('/participation?review=1&return_to=/my-data');
    const dialog = page.getByRole('dialog'), song = dialog.getByRole('switch', { name: 'Song Details' });
    await song.waitFor(); await focusOn(page, 'dialog h2'); assert.equal((await focused(page)).text, 'Data Agreement & Sharing', 'the heading is read first');
    await song.click(); await page.mouse.click(3, 450);
    assert.equal(await song.isChecked(), true, 'a press beside the form keeps the choices');
    await guest.context.route('**/api/my-data', async route => { await new Promise(resolve => { answer = resolve; }); await route.fallback(); });
    await dialog.getByRole('button', { name: 'Confirm' }).click(); await dialog.getByRole('button', { name: 'Saving…' }).waitFor();
    for (let press = 0; press < 3; press++) await page.keyboard.press('Escape');
    await page.waitForTimeout(300); assert.ok(page.url().includes('/participation')); assert.ok(await dialog.isVisible(), 'it stays open until the answer is there');
    answer(); await dialog.getByRole('alert').waitFor(); assert.equal(await song.isChecked(), true);
    await page.keyboard.press('Escape'); await page.waitForURL('**/my-data');
    assert.equal(guest.server.sent.length, 1, 'closing sends nothing'); await guest.close();
  },
  async 'closing the data choices form returns the keyboard to the button that opened it'(browser, width) {
    for (const [path, name] of [['/listen?mode=blind', 'Review and start'], ['/listen?mode=open', 'Review and start'], ['/shootout?tab=measurements', 'Data & sharing choices'], ['/you', 'Review']]) {
      // A narrow screen has no such button on that page.
      if (width < 500 && path.startsWith('/shootout')) continue;
      const guest = await visitor(browser, width, { data: { submissionsEnabled: false, agreementVersion: null, agreedAt: null, records: [] }, server: { other: { '/api/listen-session': { ok: true } } } });
      const page = await guest.open(path), form = page.locator('.agreement-sheet dialog'), opener = page.getByRole('button', { name, exact: true });
      // Listen asks by itself on the first visit.
      if (path.startsWith('/listen')) { await form.locator('.yy-sheet-close').click(); await form.waitFor({ state: 'detached' }); }
      for (const way of ['Escape', 'the close button']) {
        await opener.focus(); await page.keyboard.press('Enter'); await focusOn(page, 'dialog h2');
        if (way === 'Escape') await page.keyboard.press('Escape'); else { await form.locator('.yy-sheet-close').focus(); await page.keyboard.press('Enter'); }
        await form.waitFor({ state: 'detached' }); await page.waitForTimeout(300);
        assert.equal((await focused(page)).text, name, `${path}, ${way}`);
      }
      await guest.close();
    }
  },
  async 'My Data restores the monitoring choice this browser lost'(browser, width) {
    for (const [on, stored] of [[true, {}], [false, { [MONITORING]: 'true' }], [false, {}]]) {
      const guest = await visitor(browser, width, { stored, server: { other: { '/api/activity': { ok: true } } }, data: { activityMonitoringEnabled: on, activityMonitoringVersion: on ? ACTIVITY_MONITORING_NOTICE_VERSION : null } });
      const sent = []; guest.context.on('request', request => { if (new URL(request.url()).pathname === '/api/activity') sent.push(request.postDataJSON().eventType); });
      const page = await myData(guest); await page.waitForTimeout(500);
      assert.equal(await read(page, MONITORING), on ? 'true' : null, `account ${on ? 'on' : 'off'}`);
      if (on) assert.deepEqual(sent, ['page_view'], 'what My Data shows as On is sent, once');
      const before = sent.length; await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await page.waitForTimeout(500);
      assert.equal(sent.length, before, 'loading again sends nothing more'); await guest.close();
    }
  },
  async 'the listening reminder after the sharing question keeps the page behind it out of reach'(browser, width) {
    const points = Array.from({ length: 60 }, (_, i) => [20 * 1000 ** (i / 59), Math.sin(i / 9) * 2]), off = { enabled: false, token: null, testOnly: false };
    const targets = ['A', 'B', 'C'].map(name => ({ id: `made-up-${name}`, name: `Made-up target ${name}`, creator: 'Check', description: '', curveKind: 'original', parentTargetId: null, points, headphoneType: 'oe', createdAt: 1_790_000_000_000 }));
    // The parts of the page that a press in their middle reaches. Behind an open dialog the press lands on the dialog.
    const reached = page => page.evaluate(() => ['main.yy-listen', 'header.yy-bar', 'nav.yy-tabbar'].filter(name => {
      const node = document.querySelector(name), box = node.getBoundingClientRect(), x = box.left + box.width / 2, y = Math.max(box.top, 0) + Math.min(box.height, 40) / 2;
      return box.width > 0 && node.contains(document.elementFromPoint(x, y));
    }));
    for (const share of [true, false]) {
      const guest = await visitor(browser, width, {
        data: { submissionsEnabled: false, agreementVersion: null, agreedAt: null, records: [] },
        server: { other: { '/api/targets': targets, '/api/personal-research': off, '/api/community-preferences': off, '/api/community-preferences/personal': off, '/api/listen-session': { ok: true } } },
        stored: {
          'target-lab-measurements': JSON.stringify([{ id: 'made-up-1', name: 'Made-up OE', device: 'Made-up OE', rig: 'KB5000', type: 'oe', points, createdAt: 1_790_000_000_000 }]),
          'target-lab-active-measurement': 'made-up-1',
        },
      });
      const page = await guest.open('/listen?mode=personal'), question = page.locator('.agreement-sheet dialog'), reminder = page.locator('dialog[open] h2', { hasText: 'Before You Listen' });
      const free = async () => { await page.waitForFunction(() => !document.querySelector('main.yy-listen').inert && !document.querySelector('dialog:modal')); assert.ok((await reached(page)).includes('header.yy-bar'), 'The page can be used again.'); };
      await question.locator('.yy-sheet-close').click(); await question.waitFor({ state: 'detached' });
      await free();
      await page.getByRole('button', { name: 'Start', exact: true }).click();
      if (share) await page.getByRole('switch', { name: 'Participation' }).click();
      await page.getByRole('button', { name: 'Confirm' }).click(); await question.waitFor({ state: 'detached' }); await reminder.waitFor();
      // Long enough for the closed question to have tidied up after itself.
      await page.waitForTimeout(500);
      assert.deepEqual(await reached(page), [], `${share ? 'saved' : 'declined'}: nothing behind the reminder can be reached`);
      await reminder.click();
      // After its last control the browser's own bar has its turn, which the page sees as no focus at all.
      let inside = 0;
      for (let press = 0; press < 12; press++) {
        await page.keyboard.press('Tab');
        const at = await page.evaluate(() => document.activeElement.closest('dialog[open]') ? 'reminder' : document.activeElement === document.body ? 'browser' : document.activeElement.outerHTML.slice(0, 120));
        assert.ok(at === 'reminder' || at === 'browser', `Tab reaches nothing behind the reminder: ${at}`); if (at === 'reminder') inside++;
      }
      assert.ok(inside >= 8, 'Tab goes round in the reminder');
      await page.getByRole('button', { name: 'I’m ready to listen' }).click(); await reminder.waitFor({ state: 'detached' });
      await free();
      await guest.close();
    }
  },
  async 'the form stops nothing halfway when storage is full'(browser, width) {
    const guest = await visitor(browser, width, { stored: { [MONITORING]: 'true' }, full: [MONITORING, 'yinyang-sharing-event'] });
    const page = await guest.open('/participation?review=1&return_to=/my-data'), dialog = page.getByRole('dialog');
    await dialog.getByRole('switch', { name: 'Participation' }).click();
    await dialog.getByRole('button', { name: 'Confirm' }).click(); await page.waitForURL('**/my-data?participation=off');
    assert.equal(await read(page, MONITORING), null, 'a choice that could not be stored as off is removed');
    await guest.close();
  },
  async 'turning Participation off sends only what was changed here'(browser, width) {
    const guest = await visitor(browser, width, { data: { syncEnabled: true, nickname: 'Made-up name' } });
    for (const sync of [false, true]) {
      const page = await guest.open('/participation?review=1&return_to=/my-data'), dialog = page.getByRole('dialog');
      await dialog.getByRole('switch', { name: 'Participation' }).click();
      if (sync) await dialog.getByRole('switch', { name: 'Private Sync' }).click();
      await dialog.getByRole('button', { name: 'Confirm' }).click(); await page.waitForURL('**/my-data?participation=off');
      const body = guest.server.bodies.at(-1);
      assert.equal(body.submissionsEnabled, false); assert.equal(body.syncEnabled, sync ? false : undefined); assert.equal(body.nickname, undefined);
      await page.close();
    }
    await guest.close();
  },
  async 'My Data loads again for its own data only, and quietly'(browser, width) {
    const guest = await visitor(browser, width), page = await myData(guest), { server } = guest;
    const other = await guest.context.newPage(); await other.goto(origin + '/privacy'); await page.waitForTimeout(1500);
    await page.evaluate(() => {
      window.announced = 0;
      new MutationObserver(() => { if (document.querySelector('main').textContent.includes('Loading your data')) window.announced++; }).observe(document.querySelector('main'), { childList: true, subtree: true });
    });
    const during = async run => { const before = server.loads; await run(); await page.waitForTimeout(700); return server.loads - before; };
    const write = (key, value) => other.evaluate(([key, value]) => localStorage.setItem(key, value), [key, value]);
    assert.equal(await during(async () => { for (let i = 0; i < 5; i++) await write('yinyang-made-up-timing', String(i)); }), 0, 'another key loads nothing');
    assert.equal(await during(() => write('target-lab-trials', JSON.stringify([{ id: 'made-up', device: 'Made-up OE', pairNames: ['A', 'B'], createdAt: 1 }]))), 0, 'a saved result needs no server');
    await page.locator('.data-browser-trial').waitFor();
    assert.equal(await during(() => write('yinyang-sharing-event', 'kept:1')), 1, 'a change elsewhere loads once');
    assert.equal(await during(() => page.evaluate(() => window.dispatchEvent(new Event('focus')))), 1, 'coming back loads once');
    assert.equal(await page.evaluate(() => window.announced), 0, 'and none of it is announced as loading');
    server.load = 'offline'; await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    assert.equal(await page.locator('main > div[role=alert] p').innerText(), `${LOST} and try again.`);
    server.load = 200; await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.locator('main > div[role=alert]').waitFor({ state: 'detached' });
    await guest.close();
  },
  async 'You says what it knows about sharing, and can ask again'(browser, width) {
    let answer; const guest = await visitor(browser, width, { server: { load: 500, wait: new Promise(resolve => { answer = resolve; }) } });
    const page = await guest.context.newPage(); page.setDefaultTimeout(60_000); await page.goto(origin + '/you');
    const row = page.locator('.you-controls .yy-row'), says = text => page.waitForFunction(text => document.querySelector('.you-controls .yy-row small')?.textContent === text, text);
    await says('Checking…'); assert.equal(await row.getByRole('button').count(), 0); answer();
    await says('Could not be loaded');
    await row.getByRole('button', { name: 'Try again' }).focus(); await page.keyboard.press('Enter'); await says('Could not be loaded');
    guest.server.load = 200; guest.server.data.personalResearchEnabled = guest.server.data.communityEnabled = true;
    await page.keyboard.press('Enter'); await says('On · Blind and Open · Personal Test Results');
    assert.equal((await focused(page)).text, 'Change', 'the keyboard stays on the button');
    await guest.close();
  },
  async 'the same choices have the same names everywhere'(browser, width) {
    const guest = await visitor(browser, width), form = await guest.open('/participation?review=1');
    await form.getByRole('switch', { name: 'Participation' }).waitFor();
    const names = await form.getByRole('dialog').locator('.agreement-option strong').allInnerTexts();
    assert.equal(names.length, 5);
    const page = await myData(guest); assert.deepEqual(await page.locator('.data-saved-choices dt').allInnerTexts(), names);
    await page.goto(origin + '/privacy'); const text = await page.locator('main').innerText();
    for (const name of names) assert.ok(text.includes(name), name);
    const contents = await page.locator('.privacy-contents a').evaluateAll(links => links.map(link => [link.textContent, link.hash.slice(1)]));
    assert.deepEqual(contents, await page.locator('main > section[id]').evaluateAll(sections => sections.map(section => [section.querySelector('h2').textContent, section.id])), 'the contents name every section');
    assert.equal(await page.locator('main > section:not([id])').count(), 1, 'only the summary above them has no entry');
    await guest.close();
  },
  async 'rules for the protected account are shown only to it'(browser, width) {
    for (const protectedAccount of [false, true]) {
      const guest = await visitor(browser, width, { data: { protectedAccount } }), page = await myData(guest);
      assert.equal(/YinYangEQ history/.test(await page.locator('main').innerText()), protectedAccount);
      const form = await guest.open('/participation?review=1');
      // The dialog opens before the choices have loaded.
      await form.getByRole('switch', { name: 'Participation' }).waitFor();
      assert.equal(/YinYangEQ account history/.test(await form.getByRole('dialog').textContent()), protectedAccount);
      await guest.close();
    }
  },
  async 'headings do not skip a level'(browser, width) {
    const guest = await visitor(browser, width);
    for (const path of ['/my-data', '/sync-recovery', '/privacy']) {
      const page = await guest.context.newPage(); await page.goto(origin + path);
      if (path === '/my-data') { await page.locator('.data-records article').first().waitFor(); assert.equal(await page.locator('#data-browser-id h3').count(), 1); }
      const levels = await page.locator('main :is(h1, h2, h3, h4)').evaluateAll(all => all.map(heading => Number(heading.tagName[1])));
      assert.equal(levels[0], 1); levels.forEach((level, i) => assert.ok(i === 0 || level - levels[i - 1] <= 1, `${path}: ${levels.join(' ')}`));
      await page.close();
    }
    await guest.close();
  },
  async 'damaged saved results do not hide the page that deletes them'(browser, width) {
    for (const [saved, shown] of [['[{"id":"x","createdAt":1}]', /Unknown headphone · Unknown targets · /], ['[{"id":"x","pairNames":["A","B"]}]', /A \/ B · Unknown date/], ['{}', null], ['null', null], ['[null]', null]]) {
      const guest = await visitor(browser, width, { stored: { 'target-lab-trials': saved } }), page = await myData(guest);
      await page.getByRole('button', { name: 'Clear saved data in this browser…' }).waitFor();
      const rows = page.locator('.data-browser-trial span'), notice = page.locator('#data-browser [role=alert]');
      if (shown) { assert.match(await rows.innerText(), shown); assert.equal(await notice.count(), 0); }
      else { assert.equal(await rows.count(), 0); assert.match(await notice.innerText(), /could not be read/); }
      await guest.close();
    }
  },
  async 'a public username follows the other tab, and unsaved text stays'(browser, width) {
    const guest = await visitor(browser, width, { data: { publicUsername: 'Old_Name' } }), page = await myData(guest), other = await myData(guest);
    const field = tab => tab.getByRole('textbox', { name: 'Public username' }), shows = (tab, name) => tab.waitForFunction(name => document.querySelector('#listener-public-name').value === name, name);
    const change = async name => { guest.server.data.publicUsername = name; await field(page).fill(name); await page.locator('.yy-public-name button').first().click(); await page.getByText(name ? 'Username saved.' : 'Public name removed.').waitFor(); };
    await change('New_Name'); await shows(other, 'New_Name');
    assert.equal(await page.getByText('Username saved.').count(), 1, 'the tab that saved keeps its message');
    await change(''); await shows(other, '');
    await field(other).fill('Half_typed'); await change('Third_Name'); await other.waitForTimeout(700);
    assert.equal(await field(other).inputValue(), 'Half_typed'); await guest.close();
  },
  async 'ranked scores can be withdrawn alone'(browser, width) {
    const guest = await visitor(browser, width, { data: { rankedScores: true, publicUsername: 'My_Name' } }), page = await myData(guest), sent = [];
    let status = 503;
    await guest.context.route('**/api/ear-practice', route => { sent.push(route.request().method()); return status === 200 ? route.fulfill({ json: { ok: true } }) : route.fulfill({ status, json: { error: 'Made-up refusal.' } }); });
    const open = page.getByRole('button', { name: 'Withdraw ranked scores…' }), confirm = page.getByRole('button', { name: 'Delete ranked scores' });
    await open.focus(); await page.keyboard.press('Enter'); await page.waitForFunction(() => document.activeElement?.textContent === 'Delete ranked scores');
    await page.getByRole('button', { name: 'Cancel' }).first().click(); await page.waitForFunction(() => document.activeElement?.textContent === 'Withdraw ranked scores…');
    assert.deepEqual(sent, [], 'opening and cancelling sends nothing');
    await page.keyboard.press('Enter'); await confirm.click(); await page.locator('.yy-public-name [role=alert]', { hasText: 'Made-up refusal.' }).waitFor();
    status = 200; guest.server.data.rankedScores = false; await confirm.click();
    await page.getByText('Your ranked scores were withdrawn.').waitFor(); assert.deepEqual(sent, ['DELETE', 'DELETE']);
    assert.equal((await focused(page)).text, 'Your ranked scores were withdrawn.');
    await page.reload(); await page.locator('.data-records article').first().waitFor(); assert.equal(await open.count(), 0, 'nothing is offered without scores');
    await guest.close();
  },
  async 'a name on the form neither blocks a withdrawal nor is published unseen'(browser, width) {
    const guest = await visitor(browser, width, { data: { nickname: 'Yin Yang fan' } }), page = await guest.open('/participation?review=1&return_to=/my-data'), dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Disable all' }).click(); await dialog.getByRole('textbox', { name: 'Username' }).first().fill('ab');
    await dialog.getByText('Confirm also saves your public username.').waitFor();
    await guest.context.route('**/api/my-data', route => route.request().method() === 'PATCH' ? route.fulfill({ json: { ok: true, notSaved: ['public username'] } }) : route.fallback());
    await dialog.getByRole('button', { name: 'Confirm' }).click();
    await page.locator('.data-result', { hasText: 'The new name was not saved, because it is not allowed or already taken.' }).waitFor(); await focusOn(page, '.data-result');
    assert.equal(new URL(page.url()).search, '?participation=off'); await guest.close();
    const fresh = await visitor(browser, width, { data: { submissionsEnabled: false, agreementVersion: null, agreedAt: null } }), form = (await fresh.open('/participation')).getByRole('dialog');
    await form.getByText('Everything is off. Confirm keeps your results and ratings only for you.').waitFor();
    await form.getByRole('textbox', { name: 'Username' }).first().fill('My_Name');
    await form.getByText('Everything is off. Confirm also saves your public username.').waitFor(); await fresh.close();
  },
  async 'deleting one result from My results says why it cannot, and keeps the keyboard'(browser, width) {
    const row = recorded => JSON.stringify([{ id: 'made-up-row', createdAt: 1_790_000_000_000, pair: ['a', 'b'], pairNames: ['A', 'B'], winnerId: 'a', winnerName: 'A', loserName: 'B', recorded, type: 'oe', measurementName: 'Made-up OE', device: 'Made-up OE', rig: null, heardA: 5, heardB: 5, overlapSeconds: 5, songTitle: 'Made-up' }]);
    for (const [recorded, reason] of [[false, /kept only in this browser\. Nothing was deleted\./], [true, /No copy linked to this sign-in was found/]]) {
      const guest = await visitor(browser, width, { stored: { 'target-lab-trials': row(recorded) } }), page = await guest.open('/shootout?tab=profile');
      const actions = page.locator('.trial-data-actions').first(), button = actions.getByRole('button', { name: 'Delete from server and browser…' });
      await actions.waitFor({ state: 'attached' });
      await page.evaluate(() => { for (const details of document.querySelectorAll('details')) details.open = true; });
      const press = async () => { await button.focus(); await page.keyboard.press('Enter'); }, says = text => actions.getByRole('alert').filter({ hasText: text }).waitFor();
      await press(); await says(reason); assert.equal((await focused(page)).text, 'Delete from server and browser…');
      guest.server.load = 'offline'; await press(); await says(LOST); guest.server.load = 200;
      guest.server.data.records = [{ kind: 'run', id: 'made-up-row', title: 'Made up', createdAt: 1 }];
      await press(); await focusOn(page, '.trial-data-actions input');
      await actions.getByRole('button', { name: 'Cancel' }).click(); assert.equal((await focused(page)).text, 'Delete from server and browser…');
      await press(); await focusOn(page, '.trial-data-actions input'); await page.keyboard.type('DELETE'); guest.server.save = 'offline';
      await actions.getByRole('button', { name: 'Permanently delete submission' }).click(); await says(`${LOST}, then check My Data before trying again.`);
      await guest.close();
    }
  },
  async 'a long history opens 50 at a time, one row per comparison, and a result finds its submission'(browser, width) {
    const at = 1_790_000_000_000, records = Array.from({ length: 120 }, (_, i) => [{ kind: 'vote', id: `answer-${i}`, title: `Preferred: Made-up ${i}`, createdAt: at - i * 1000 },
      { kind: 'run', id: `run-${i}`, trialId: `answer-${i}`, title: `Made-up ${i}`, createdAt: at - i * 1000 }]).flat();
    const saved = [{ id: 'run-100', serverTrialId: 'answer-100', createdAt: at, pair: ['a', 'b'], pairNames: ['A', 'B'], winnerId: 'a', winnerName: 'A', loserName: 'B', recorded: true, type: 'oe', device: 'Made-up OE' }];
    const guest = await visitor(browser, width, { data: { records }, stored: { 'target-lab-trials': JSON.stringify(saved) } }), page = await myData(guest);
    const rows = page.locator('.data-records article'), count = page.locator('#data-submissions p[tabindex]'), search = page.getByLabel('Find a submission');
    assert.equal(await rows.count(), 50); assert.equal(await count.innerText(), 'Showing 50 of 120 submissions.');
    await page.locator('#data-submissions').getByRole('button', { name: 'Show 50 more' }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('.data-records article')].indexOf(document.activeElement) === 50);
    await search.fill(new Date(at).toLocaleDateString()); await count.filter({ hasText: 'Showing 50 of 120 matching submissions.' }).waitFor();
    await search.fill('createdAt'); await count.filter({ hasText: /^0 matching submissions\.$/ }).waitFor();
    await page.locator('.data-browser-trial a').click(); await page.waitForURL('**/my-data?trial=answer-100&kind=vote');
    await count.filter({ hasText: /^1 matching submission\.$/ }).waitFor(); await focusOn(page, '#data-submissions p');
    const box = await rows.first().boundingBox(); assert.ok(box.y > 0 && box.y < page.viewportSize().height, 'the found submission is on the screen');
    await guest.close();
  },
  async 'blocked browser storage leaves the account pages open'(browser, width) {
    const guest = await visitor(browser, width);
    await guest.context.addInitScript(() => { for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { get() { throw new DOMException('blocked', 'SecurityError'); } }); });
    for (const [path, heading] of [['/account-sync', 'Sync & Devices'], ['/sync-recovery', 'Recover Your Sync Account'], ['/profile-access', 'Sign Into YinYangEQ']]) {
      const page = await guest.context.newPage(), errors = []; page.on('pageerror', error => errors.push(error.message));
      await page.goto(origin + path); await page.getByText('Allow site storage, then retry.').first().waitFor();
      assert.equal(await page.locator('h1').first().innerText(), heading); assert.deepEqual(errors, [], path); await page.close();
    }
    await guest.close();
  },
  async 'a lost phone approval does not show the browser’s own error'(browser, width) {
    const guest = await visitor(browser, width);
    await guest.context.route('**/api/companion/grants', route => route.abort('internetdisconnected'));
    const page = await guest.open(`/companion-link#key=${'a'.repeat(64)}&at=${Date.now()}`);
    await page.getByRole('button', { name: 'Approve connection' }).click();
    await page.locator('main > [role=alert]', { hasText: `${LOST}, then check the app on your phone before trying again.` }).waitFor({ timeout: 10_000 });
    await guest.close();
  },
};

const browser = await launch();
const only = process.argv.slice(2), failures = [];
let passed = 0;
try {
  const waiting = [375, 1440].flatMap(width => Object.entries(CASES).filter(([name]) => (!only.length || only.some(word => name.includes(word)))).map(([name, run]) => ({ name, run, width })));
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      try { await next.run(browser, next.width); passed++; }
      catch (error) { failures.push(`${next.name}, ${next.width} px: ${String(error?.message ?? error).split('\n')[0]}`); }
    }
  }));
} finally { await browser.close(); }
for (const failure of failures) console.log('FAILED ' + failure);
assert.equal(failures.length, 0, `${failures.length} of ${failures.length + passed} cases failed.`);
console.log(`PASS ${passed} cases at 375 and 1440 px: failed and finished deletions, a cleared browser in two tabs, the Sync pause, full storage, refused and lost saves in the data choices form, the focus after closing it, the listening reminder after it, what a withdrawal sends, quiet loading, damaged saved results, names in two tabs, withdrawn ranked scores, reasons in My results, long histories, blocked storage, the sharing line in You, one set of names, the privacy contents and the headings. Made-up answers only.`);
