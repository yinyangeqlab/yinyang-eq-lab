// What surrounds a Personal round, in a real browser: the results and their medals, targets set aside, the finalist checks, runs
// that stay on this device, damaged saved data, and the look of the results. personal-saved-run.json is a finished run of four
// targets as an earlier version saved it. listening-browser.mjs says how to start it. Names after the command run only those checks.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SLOW, mentions, pause, press, run, songFile } from '../listening-browser.mjs';
import { checkpointPersonalRun, confirmationComplete, nextPersonalPair, personalFavorite, personalFinalistReadiness, recordPersonalChoice } from '../../../site/lib/personal-shootout.ts';

const KEY = 'target-lab-personal-shootouts-v1', LOOK = 'target-lab-personal-podium-theme-v1', HEADPHONES = 'target-lab-measurements', PLAYBACK = 'target-lab-personal-playback-v1', POOL = 'target-lab-personal-target-pool-v1';
const finished = JSON.parse(readFileSync(new URL('./personal-saved-run.json', import.meta.url), 'utf8')), shapes = ['Bass', 'Presence', 'Warm', 'Deep'];
const [bass, deep, presence, warm] = finished.candidates.map(row => row.id);
const vote = (saved, pair, result = 'a', more = {}) => recordPersonalChoice({ ...saved, pending: pair }, { pair, result, recording: `song-${saved.choices.length}`, start: 0, end: 6, at: saved.choices.length, phase: saved.phase, heardSeconds: [6, 6], matchedPassageRequired: false, matchedPassage: true, ...more });
const empty = { ...finished, choices: [], history: [], phase: 'explore', finalists: [], checkpoint: 20, pending: [bass, warm] };
/** A run that waits at its results. */
const paused = saved => checkpointPersonalRun({ ...saved, pending: nextPersonalPair(saved), paused: true });
const stored = page => page.evaluate(key => JSON.parse(localStorage[key] ?? '[]'), KEY);
const flat = text => text.replace(/\s+/g, ' ').trim();
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).first();
const results = page => page.locator('.personal-results .personal-podium').waitFor(SLOW);
const duel = page => page.waitForFunction(() => document.querySelector('.personal-duel .yy-tile:not(:disabled)'), null, SLOW);
const openRun = async (open, saved, options = {}) => { const result = await open('/listen?mode=personal', { shapes, ...options, storage: { [KEY]: [saved], ...options.storage } }); await result.page.locator('.personal-podium, .personal-duel').first().waitFor(SLOW); return result; };
/** A button of the results works once the page has taken it over. */
const show = async (page, summary) => { const part = page.locator('details.yy-more', { hasText: summary }); await part.locator('summary').first().click(); return part; };
const aside = async (page, name) => (await show(page, 'All sound settings')).locator('.yy-row', { hasText: name }).getByRole('button');
const line = page => page.locator('.personal-results > [role=status]').first().innerText().then(flat);
const awards = page => page.locator('.podium-place').evaluateAll(rows => rows.map(row => [row.querySelector('h3').innerText, row.querySelector('.podium-award').innerText.split(' · ')[1] ?? '']));
const table = page => page.locator('.personal-full-standings tbody tr').evaluateAll(rows => rows.map(row => [row.querySelector('.personal-ranked-target span').innerText, row.querySelector('.personal-place')?.getAttribute('aria-label') ?? '']));
const startRun = async page => {
  await page.waitForFunction(() => document.querySelector('main [data-setup=start]:not(:disabled)'), null, SLOW); await press(page, page.locator('main [data-setup=start]'));
  await page.waitForFunction(() => { [...document.querySelectorAll('button')].find(node => node.innerText.trim() === 'Not now')?.click(); return document.querySelector('.personal-duel .yy-tile:not(:disabled)'); }, null, SLOW);
};
const hearBoth = async page => {
  for (const side of ['a', 'b']) {
    await press(page, page.locator(`.yy-tile[data-tone=${side}]`));
    await page.waitForFunction(call => { const audio = document.querySelector('.yy-deck audio'); if (!audio || audio.paused || audio.seeking) return false; if (window.__from?.call !== call) window.__from = { call, at: audio.currentTime }; return Math.abs(audio.currentTime - window.__from.at) > .2; }, Math.random(), SLOW); await pause(1200);
  }
  await page.waitForFunction(() => document.querySelector('.yy-ballot button')?.disabled === false, null, SLOW);
};
const choose = async (page, name) => { await press(page, name); await button(page, /^(Next pair|See results)$/).waitFor(SLOW); };

await run({
  'Results: the podium and the table give the same medals, also in a run saved earlier': async open => {
    const { page } = await openRun(open, finished); await results(page);
    const podium = await awards(page), rows = await table(page); assert.deepEqual(podium.map(row => row[0]), ['Made Up Warm', 'Made Up Deep', 'Made Up Presence']);
    assert.deepEqual(rows.map(([name, place]) => [name, place.split(' · ')[1] ?? '']).filter(row => row[1]), podium); assert.deepEqual(rows.map(row => row[1].split(' · ')[0]), ['Place 1', 'Place 2', 'Place 3', 'Place 4']); assert.equal(rows[3][0], 'Made Up Bass', 'The target without checks follows the finalists.');
    await page.locator('.podium-heading select').selectOption('game'); await page.locator('.arcade-score-row').first().waitFor(SLOW);
    assert.deepEqual(await page.locator('.arcade-score-row').evaluateAll(list => list.map(row => [row.querySelector('h4').innerText, row.querySelector('small').innerText.split(' · ')[1]])), podium);
  },
  'Set aside: a target that is no finalist leaves the result alone, a finalist is asked about and brings it back': async open => {
    const { page } = await openRun(open, finished), asked = []; let answer = false; page.on('dialog', dialog => { asked.push(dialog.message()); void (answer ? dialog.accept() : dialog.dismiss()); }); await results(page);
    const other = await aside(page, 'Made Up Bass'), title = () => page.locator('.podium-heading h2').innerText(), medals = await awards(page);
    for (let press = 0; press < 2; press++) { await other.click(); await pause(500); assert.equal(await title(), 'Your Favorites So Far'); assert.deepEqual(await awards(page), medals); }
    assert.deepEqual(asked, []); let [saved] = await stored(page); assert.deepEqual([saved.phase, saved.finalists, saved.excluded], ['confirm', finished.finalists, []]);
    const finalist = page.locator('details.yy-more .yy-row', { hasText: 'Made Up Deep' }).getByRole('button');
    await finalist.click(); await pause(400); assert.match(asked[0], /Made Up Deep.*finalist checks end.*Restore/s); assert.equal(await title(), 'Your Favorites So Far', 'No keeps the result.');
    answer = true; await finalist.click(); await page.getByRole('heading', { name: 'Your Personal Ranking So Far' }).waitFor(SLOW); assert.equal((await stored(page))[0].phase, 'explore');
    await page.reload(); await results(page); await (await aside(page, 'Made Up Deep')).click(); await page.getByRole('heading', { name: 'Your Favorites So Far' }).waitFor(SLOW); assert.deepEqual(await awards(page), medals); assert.match(await line(page), /favorite: Made Up Warm/i); assert.equal(asked.length, 2);
    [saved] = await stored(page); assert.equal(personalFavorite(saved), personalFavorite(finished)); assert.deepEqual([saved.choices.length, saved.pending, saved.paused], [12, null, true]);
  },
  'Set aside: after Explore, a former finalist that comes back leaves the run exploring': async open => {
    const { page } = await openRun(open, finished), asked = []; page.on('dialog', dialog => { asked.push(dialog.message()); void dialog.accept(); }); await results(page);
    await button(page, /^Explore/).click(); await duel(page); await press(page, 'Pause and see results'); await results(page); const finalist = await aside(page, 'Made Up Deep');
    for (const excluded of [[deep], []]) { await finalist.click(); await pause(500); const [saved] = await stored(page); assert.deepEqual([saved.phase, saved.finalists, saved.excluded], ['explore', [], excluded]); assert.ok(saved.pending); }
    assert.deepEqual(asked, []); assert.equal(await page.locator('.podium-heading h2').innerText(), 'Your Personal Ranking So Far');
  },
  'Finalist checks: a finished check is not offered again and leaves the run as it is': async open => {
    // The saved run would now check another third target. More votes of the present one make the finalists the same again.
    const { page: other } = await openRun(open, checkpointPersonalRun({ ...vote(finished, [bass, presence]), pending: null, paused: true })); await results(other); assert.equal(await button(other, /^Check top 3/).isEnabled(), true, 'Other finalists can be checked.');
    const again = checkpointPersonalRun({ ...vote(vote(finished, [presence, bass]), [presence, bass]), pending: null, paused: true });
    assert.ok(confirmationComplete(again) && personalFinalistReadiness(again).ids.every(id => again.finalists.includes(id)));
    const { page } = await openRun(open, again); await results(page); const before = JSON.stringify(await stored(page)); assert.equal(await button(page, /^Check top 3/).isDisabled(), true); assert.match(await line(page), /checks are finished/i); assert.equal(JSON.stringify(await stored(page)), before);
    // Checks that are complete from before leave nothing to hear: their result returns, and the run stays at its results.
    const { page: later } = await openRun(open, { ...paused({ ...again, phase: 'explore', finalists: [] }), history: [] }); await results(later); await button(later, /^Check top 3/).click(); await later.getByRole('heading', { name: 'Your Favorites So Far' }).waitFor(SLOW);
    const [saved] = await stored(later); assert.deepEqual([saved.phase, saved.paused, saved.pending], ['confirm', true, null]); await (await aside(later, 'Made Up Bass')).click(); await pause(700); assert.equal(await later.locator('.personal-duel').count(), 0, 'The results stay open.');
  },
  'Finalist checks: the button counts the targets that are checked and names the one left out': async open => {
    let saved = { ...empty, candidates: finished.candidates.filter(row => row.id !== deep) }; for (let round = 0; round < 3; round++) for (const pair of [[bass, warm], [presence, warm], [bass, presence]]) saved = vote(saved, pair);
    const three = { shapes: ['Bass', 'Presence', 'Warm'] }, { page } = await open('/listen?mode=personal', three); await startRun(page); const [base] = await stored(page);
    await page.evaluate(([key, value]) => { localStorage[key] = JSON.stringify([value]); }, [KEY, paused({ ...saved, context: base.context })]); await page.reload(); await results(page);
    const check = button(page, /^Check top/); assert.equal(await check.innerText(), 'Check top 2 on other music'); assert.match(flat(await page.locator('.personal-results').innerText()), /Made Up Warm is left out of the checks/);
    await check.click(); await duel(page); const [now] = await stored(page); assert.deepEqual([...now.finalists].sort(), [bass, presence]); assert.match(flat(await page.locator('.yy-panel, aside').first().innerText()), /0 of 2 finalist checks/); assert.deepEqual(await mentions(page, ['Made Up', 'check-']), [], 'No name shows before a vote.');
  },
  'Finalist checks: a finalist that slips to fourth during its checks is not called left out': async open => {
    // Made-up votes, drawn until one of the three finalists has a lower score than the fourth target while its checks still run.
    let seed = 7, slipped; const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, saved = { ...finished, choices: [], history: [], phase: 'explore', finalists: [], checkpoint: 20 };
    for (let turn = 0; turn < 400 && !slipped; turn++) {
      const taste = Object.fromEntries(finished.candidates.map(row => [row.id, random() * 2])), next = one => ({ ...one, pending: nextPersonalPair(one, random) }), go = one => next(vote(one, one.pending, random() < 1 / (1 + Math.exp(taste[one.pending[1]] - taste[one.pending[0]])) ? 'a' : 'b'));
      let at = next(saved); for (let i = 0; i < 20; i++) at = go(at); const lead = personalFinalistReadiness(at); if (!lead.ready || lead.ids.length < 3) continue;
      at = next({ ...at, phase: 'confirm', finalists: lead.ids, checkpoint: 40 }); while (at.pending && !slipped) { at = go(at); const now = personalFinalistReadiness(at); if (at.pending && now.ready && at.finalists.some(id => !now.ids.includes(id))) slipped = at; }
    }
    assert.ok(slipped, 'Such a run is found.'); const { page } = await openRun(open, { ...slipped, paused: false }); await duel(page); await press(page, 'Pause and see results'); await results(page); assert.doesNotMatch(flat(await page.locator('.personal-results').innerText()), /left out of the checks/);
  },
  'Finalist checks: a file that was already used for the pair is named before the vote': async open => {
    const checks = { ...finished, finalists: [warm, deep], choices: finished.choices.filter(choice => choice.phase === 'explore'), history: [], paused: false, music: { mode: 'upload', ids: [] } }; checks.pending = nextPersonalPair(checks);
    const { page } = await openRun(open, checks), file = songFile('beat', 60), words = () => page.locator('.personal-duel').innerText().then(flat); assert.match(await words(), /need at least two different songs/);
    for (const round of [0, 1]) {
      await page.locator('.personal-duel').waitFor(SLOW); await page.locator('dialog[open]').waitFor(SLOW); // Without a song the Music sheet opens by itself.
      await page.locator('dialog[open] input[type=file]:not([webkitdirectory])').first().setInputFiles(file); await pause(800); await page.keyboard.press('Escape'); await duel(page); await hearBoth(page); assert.equal(/already used/.test(await words()), round === 1); assert.deepEqual(await mentions(page, ['Made Up', 'check-']), [], 'No name shows before a vote.');
      await choose(page, 'Prefer A'); assert.match(flat(await page.locator('.yy-panel, aside').first().innerText()), /1 of 2 finalist checks/); await press(page, 'Next pair');
    }
  },
  'EQ settings: the menu names the target the EQs are for, and only heard targets are offered': async open => {
    const { page } = await openRun(open, paused(vote(empty, [presence, warm], 'tie'))); await results(page); const part = await show(page, 'Make EQ settings'), menu = page.getByLabel('Make EQ settings for'); await part.getByText(/EQs for/).first().waitFor(SLOW);
    for (const id of [null, warm, presence]) { if (id) await menu.selectOption(id); await pause(400); const name = await menu.evaluate(node => node.selectedOptions[0].text); assert.match(flat(await part.innerText()), new RegExp(`EQs for ${name}`)); }
    assert.equal(await menu.locator('option').count(), 2); assert.match(flat(await page.locator('.personal-podium').innerText()), /1 tie(?!s)/);
    const { page: skipped } = await openRun(open, paused(vote(empty, [presence, warm], 'skip'))); await results(skipped); await pause(500); assert.equal(await skipped.getByText('Make EQ settings').count(), 0); assert.equal(await button(skipped, /^Check /).innerText(), 'Check finalists on other music');
  },
  'Sharing: a run with a private target says that it stays here, also after a run that was sent': async open => {
    const on = { enabled: true, token: 'check', testOnly: false, ownerProfile: false }, points = Array.from({ length: 121 }, (_, i) => [+(20 * 1000 ** (i / 120)).toFixed(3), i < 40 ? 3 : 0]);
    const { page, server } = await open('/listen?mode=personal', { shapes: ['Bass', 'Warm'], storage: { 'target-lab-private-targets': [{ id: 'mine', name: 'My own', points, status: 'private', createdAt: 1 }] }, answers: { 'GET /api/personal-research': on, 'GET /api/community-preferences/personal': on, 'POST /api/personal-research': { ok: true }, 'POST /api/community-preferences/personal': { ok: true } } });
    const sent = () => server.sent.filter(row => /personal/.test(row.call)).length, status = page.locator('[data-submission]'), said = () => page.locator('main').innerText().then(flat);
    await startRun(page); await hearBoth(page); await choose(page, 'Prefer A'); await status.first().getByText(/Private research: saved · Community: saved/).waitFor(SLOW); assert.equal(sent(), 2);
    await page.evaluate(key => { localStorage[key] = JSON.stringify({ mode: 'custom', ids: ['mine', 'check-bass', 'check-warm'] }); window.dispatchEvent(new Event('yinyang-data-changed')); }, POOL); await page.locator('.yy-sharing-row').waitFor(SLOW);
    assert.match(flat(await page.locator('.yy-sharing-row').innerText()), /stays? on this device because of/i); assert.doesNotMatch(flat(await page.locator('.yy-sharing-row').innerText()), /sent to Private research and Community|Community on/);
    await startRun(page); assert.equal(await status.count(), 0); assert.doesNotMatch(await said(), /Community on|Community: saved/); await hearBoth(page); await choose(page, 'Prefer A'); await pause(800); assert.equal(await status.count(), 0); assert.doesNotMatch(await said(), /Community on|Community: saved/); assert.equal(sent(), 2);
  },
  'Sharing: a late answer for one run leaves the status of another run alone': async open => {
    const on = { enabled: true, token: 'check', testOnly: false, ownerProfile: false }; let answer = null, posts = 0;
    const { page } = await open('/listen?mode=personal', { shapes: ['Bass', 'Warm', 'Deep'], answers: { 'GET /api/personal-research': on, 'POST /api/personal-research': { ok: true } },
      server: { 'personal-research': async (route, request) => { if (request.method() !== 'POST' || posts++) return false; answer = () => route.fulfill({ status: 201, json: { ok: true } }); return true; } } });
    const status = page.locator('[data-submission]').first(), round = async () => { await startRun(page); await hearBoth(page); await choose(page, 'Prefer A'); };
    await round(); await status.getByText(/Sending to Private research/).waitFor(SLOW);
    await page.evaluate(key => { localStorage[key] = JSON.stringify({ mode: 'custom', ids: ['check-bass', 'check-warm'] }); window.dispatchEvent(new Event('yinyang-data-changed')); }, POOL); await page.locator('.yy-sharing-row').waitFor(SLOW);
    await round(); await status.getByText(/Private research: saved/).waitFor(SLOW); await answer(); await pause(1000); assert.match(flat(await status.innerText()), /Private research: saved/); assert.equal(posts, 2);
  },
  'Damaged data: one bad headphone row or playback setting leaves the runs and the other headphones': async open => {
    const { page } = await openRun(open, finished); await results(page); const good = await page.evaluate(key => JSON.parse(localStorage[key]), HEADPHONES), bad = { ...good[0], id: 'bad', rig: '' };
    await page.evaluate(([key, value, playback]) => { localStorage[key] = JSON.stringify(value); localStorage[playback] = '{"loudnessTarget":'; }, [HEADPHONES, [bad, ...good], PLAYBACK]); await page.reload(); await results(page); assert.equal(await page.locator('main [role=alert]').count(), 0); assert.equal((await stored(page)).length, 1);
    await page.locator('[data-setup=change]').first().click(); const setup = page.locator('dialog[open]'); assert.match(flat(await setup.innerText()), /1 saved headphone could not be read/); assert.match(flat(await setup.innerText()), /playback settings could not be read/); await page.keyboard.press('Escape');
    assert.equal((await page.evaluate(key => JSON.parse(localStorage[key]), HEADPHONES)).length, 2, 'The damaged row stays stored.');
    await page.evaluate(() => window.dispatchEvent(new Event('yinyang-data-changed'))); await pause(600); assert.equal(await page.getByText(/this comparison was stopped/).count(), 0);
    await page.evaluate(key => { localStorage[key] = '[{"id":"cut'; }, HEADPHONES); await page.reload(); await page.locator('[data-setup=runs]').waitFor(SLOW); assert.match(flat(await page.locator('main').innerText()), /saved headphones could not be read/); assert.equal(await page.locator('main [role=alert]').count(), 0);
  },
  'A run with 500 choices says how to go on': async open => {
    let saved = empty; while (saved.choices.length < 500) saved = vote(saved, [[bass, warm], [presence, warm], [deep, warm]][saved.choices.length % 3]);
    const { page } = await openRun(open, { ...saved, paused: false, checkpoint: 520, pending: [bass, warm] }); await duel(page); await button(page, 'Skip this pair').click(); await page.locator('main [role=alert]').waitFor(SLOW);
    const text = flat(await page.locator('main [role=alert]').innerText()); assert.match(text, /500 comparisons.*Export it.*delete it.*Change setup.*Saved runs/); assert.equal((await stored(page))[0].choices.length, 500);
  },
  'Buttons that repeat in a list say what they belong to': async open => {
    const { page } = await openRun(open, finished), asked = []; page.on('dialog', dialog => { asked.push(dialog.message()); void dialog.dismiss(); }); await results(page); await show(page, 'All sound settings');
    for (const { name } of finished.candidates) await page.getByRole('button', { name: new RegExp(`^(Set aside|Restore) ${name}$`) }).waitFor(SLOW);
    await page.locator('[data-setup=change]').first().click(); for (const word of ['Export', 'Delete']) await page.locator('dialog[open]').getByRole('button', { name: new RegExp(`^${word} Test Headphones .*12 comparisons`) }).waitFor(SLOW);
    await page.locator('dialog[open]').getByRole('button', { name: /^Delete / }).click(); assert.match(asked[0], /Test Headphones .*12 comparisons/); assert.equal((await stored(page)).length, 1);
  },
  'Results look: Setup and the results menu show the same choice at once': async open => {
    const { page } = await openRun(open, finished); await results(page); const podium = page.locator('.personal-podium'), change = page.locator('[data-setup=change]').first();
    await change.click(); await page.locator('.theme-tile[data-theme=grove] input').check({ force: true }); await page.locator('.personal-podium[data-theme=grove]').waitFor({ ...SLOW, state: 'attached' }); await page.keyboard.press('Escape'); assert.equal(await podium.locator('.podium-heading select').inputValue(), 'grove');
    await podium.locator('select').first().selectOption('game'); assert.equal(await page.evaluate(key => localStorage[key], LOOK), 'game'); await change.click(); assert.equal(await page.locator('.theme-tile[data-theme=game] input').isChecked(), true); await page.keyboard.press('Escape');
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; }); await podium.locator('select').first().selectOption('sport'); await page.locator('.personal-podium[data-theme=sport]').waitFor(SLOW);
  },
  'Retro Arcade: every word is large enough and stays inside its column': async open => {
    const { page } = await openRun(open, finished, { width: 320, height: 800, storage: { [LOOK]: 'game' } }); await results(page);
    for (const width of [320, 375, 1280]) {
      await page.setViewportSize({ width, height: 900 }); await pause(300);
      const found = await page.evaluate(() => {
        const small = [], wide = [], box = document.querySelector('.arcade-scores').getBoundingClientRect(), walk = document.createTreeWalker(document.querySelector('.arcade-scores'), NodeFilter.SHOW_TEXT);
        for (let node; node = walk.nextNode();) { const text = node.data.trim(), at = node.parentElement; if (!text || at.closest('svg') || !at.getClientRects().length) continue; const least = at.matches('.arcade-bottomline, .arcade-score-row small') ? 12 : 11, size = parseFloat(getComputedStyle(at).fontSize); if (size < least) small.push(`${text} ${size}`); const range = document.createRange(); range.selectNodeContents(node); const { left, right } = range.getBoundingClientRect(); if (left < box.left || right > box.right) wide.push(text); }
        for (const row of document.querySelectorAll('.arcade-score-row, .arcade-score-columns')) { const cells = [...row.children].map(cell => { const range = document.createRange(); range.selectNodeContents(cell); return range.getBoundingClientRect(); }); if (cells.some((cell, i) => i && cell.width && cell.left < cells[i - 1].right - .5)) wide.push('overlap: ' + row.innerText.replace(/\s+/g, ' ').slice(0, 60)); }
        return { small, wide };
      });
      assert.deepEqual(found, { small: [], wide: [] }, `${width} px`);
    }
  },
  ...Object.fromEntries(['dark', 'light', 'mono'].map(theme => [`Results look: the tile with the keyboard focus has the site's ring, ${theme}`, async open => {
    const { page } = await openRun(open, finished, { theme }); await results(page); await page.locator('[data-setup=change]').first().click(); const tile = page.locator('.theme-tile[data-theme=sport]');
    const ring = () => tile.evaluate(node => { const style = getComputedStyle(node); return style.outlineStyle === 'solid' ? parseFloat(style.outlineWidth) : 0; }); assert.equal(await ring(), 0);
    await page.locator('#setup-runs').evaluate(() => { const list = [...document.querySelectorAll('dialog[open] :is(button, input, select, a[href], summary)')].filter(node => node.getClientRects().length && !node.disabled); list[list.findIndex(node => node.name === 'personal-results-theme') - 1].focus(); }); await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.name), 'personal-results-theme'); assert.equal(await ring(), 2);
  }])),
}, { atOnce: 3 });
console.log('Personal results, finalist checks, sharing words, damaged data and the look of the results work in the browser.');
