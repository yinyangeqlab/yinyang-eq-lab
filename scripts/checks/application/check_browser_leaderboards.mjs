// The leaderboards and Song Suggestions in a real browser: a filled Target Leaderboard can be read on a phone, the
// suggestion form can be read in Light, and every tab has the name of its page as browser title.
// listening-browser.mjs says how to start it. Names after the command run only the checks that contain them.
import assert from 'node:assert/strict';
import { SLOW, focused, run, started } from '../listening-browser.mjs';

// 60 places in one group, some shared, some with a name that needs several lines.
const rows = Array.from({ length: 60 }, (_, i) => ({ id: `row-${i}`, name: i % 4 === 1 ? `A Very Long Target Name That a Listener Typed Without Thinking About Phones ${i}` : `Made Up ${i}`, creator: 'Browser check', wins: 1053, losses: 1037, ties: 114, comparisons: 2204,
  listeners: i % 2 ? 15 : 115, effectiveComparisons: 9, rating: 1600 - i * 5, sd: 224, lower: 1200, upper: 2000, component: 'one', componentSize: 60, componentPlace: i % 3 === 2 ? i : i + 1, componentPairs: 90, componentPossiblePairs: 1770, componentGroups: 115 }));
const view = { voteCount: 66120, participantGroups: 115, uncertainty: '', components: 1, connected: true, placeRule: '', rows }, none = { ...view, rows: [] };
const research = { methodology: 'participant-balanced-fractional-bt-v2', fileMatching: '', reasonCounts: {}, all: view, random: none, bring: none, verified: none };

/** Contrast of every text in the panel with the plain colors behind it. */
const contrasts = (page, panel = '.song-suggestions :not(.primary), .song-suggestion-message') => page.evaluate(panel => {
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = color => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = color; pen.fillRect(0, 0, 1, 1); const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
  const over = (top, below) => below.map((value, i) => top[i] * top[3] + value * (1 - top[3]));
  const light = color => color.map(value => (value /= 255) <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4).reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0);
  return [...document.querySelectorAll(panel)].filter(node => node.checkVisibility() && [...node.childNodes].some(child => child.nodeType === 3 && child.data.trim())).map(node => {
    const behind = []; for (let at = node; at; at = at.parentElement) behind.unshift(getComputedStyle(at).backgroundColor);
    const ground = behind.reduce((below, color) => over(rgba(color), below), [255, 255, 255]), [high, low] = [light(over(rgba(getComputedStyle(node).color), ground)), light(ground)].sort((a, b) => b - a);
    return { text: node.textContent.trim().slice(0, 40), ratio: (high + .05) / (low + .05) };
  });
}, panel);

await run({
  'a filled leaderboard on a phone: whole place numbers, no text under 12 px': async open => {
    for (const width of [375, 320]) {
      const { page } = await open('/shootout?tab=rankings', { width, answers: { 'GET /api/research': research } }); await page.locator('.ranking-row').first().waitFor(SLOW);
      const seen = await page.evaluate(() => {
        const texts = [...document.querySelectorAll('.rankings-deck *')].filter(node => node.checkVisibility() && [...node.childNodes].some(child => child.nodeType === 3 && child.data.trim())), line = node => { const words = document.createRange(); words.selectNodeContents(node); return new Set([...words.getClientRects()].map(box => Math.round(box.top))).size; };
        return { rows: document.querySelectorAll('.ranking-row').length, small: [...new Set(texts.filter(node => parseFloat(getComputedStyle(node).fontSize) < 12).map(node => node.className || node.tagName))], broken: [...document.querySelectorAll('.rank-number')].filter(node => line(node) > 1).map(node => node.textContent), wide: document.documentElement.scrollWidth - innerWidth };
      });
      assert.deepEqual(seen, { rows: 60, small: [], broken: [], wide: 0 }, `${width} px`);
    }
  },
  'a filled leaderboard in Light: every text has a contrast of 4.5 or more': async open => {
    const { page } = await open('/shootout?tab=rankings', { theme: 'light', answers: { 'GET /api/research': research } }); await page.locator('.ranking-row').first().waitFor(SLOW);
    const list = await contrasts(page, '.rankings-columns *'); assert.ok(list.length > 200, 'The rows are measured.'); assert.deepEqual([...new Set(list.filter(row => row.ratio < 4.5).map(row => `${row.text} ${row.ratio.toFixed(2)}`))].slice(0, 6), []);
  },
  'no number while the leaderboard loads or after it failed, and Try again keeps the focus': async open => {
    let answer; const next = () => new Promise(resolve => { answer = resolve; });
    const { page } = await open('/shootout?tab=rankings', { server: { research: async route => { await route.fulfill(await next()); return true; } } }), pill = page.locator('.ranking-cohort-context .count-pill'), counts = () => page.locator('.target-rankings-panel').innerText().then(text => text.match(/\d+ comparisons?/g));
    const answered = async value => { while (!answer) await new Promise(resolve => setTimeout(resolve, 50)); const give = answer; answer = null; give(value); };
    await pill.waitFor(SLOW); assert.equal(await pill.innerText(), 'Loading…'); assert.equal(await counts(), null, 'Nothing is counted while loading.');
    await answered({ status: 503, json: {} }); const again = page.locator('.ranking-list').getByRole('button', { name: 'Try again' }); await again.waitFor(SLOW); assert.equal(await counts(), null, 'Nothing is counted after a failure.'); assert.equal(await pill.count(), 0);
    await again.focus(); await page.keyboard.press('Enter'); await page.locator('.ranking-list [aria-disabled="true"]').waitFor(SLOW); assert.equal(await focused(page), 'Try again');
    await answered({ status: 503, json: {} }); await page.locator('.ranking-list [role="alert"]').waitFor(SLOW); assert.equal(await focused(page), 'Try again', 'The focus stays after a second failure.');
    await page.keyboard.press('Enter'); await answered({ json: research }); await page.locator('.ranking-row').first().waitFor(SLOW); await page.waitForFunction(() => document.activeElement?.id === 'target-rankings-title', null, SLOW); assert.match(await pill.innerText(), /^66120 comparisons$/);
  },
  'the list under Based on target closes when Tab leaves it, and a choice still works': async open => {
    const { page } = await open('/shootout?tab=upload'); await started(page); await page.locator('.target-add-button').click(SLOW); await page.getByLabel('Modified from an existing target').check(SLOW); const search = page.getByLabel('Based on target'), list = page.locator('#parent-target-results');
    await search.focus(); await list.waitFor(SLOW); const results = await list.getByRole('button').count(); assert.ok(results > 0); for (let i = 0; i < results; i++) { await page.keyboard.press('Tab'); assert.equal(await list.count(), 1, 'Inside the list it stays open.'); }
    await page.keyboard.press('Tab'); assert.equal(await list.count(), 0, 'It closes behind the last result.'); assert.notEqual(await focused(page), 'nothing');
    await search.click(); const first = list.getByRole('button').first(), name = await first.locator('strong').innerText(); await first.click(); assert.equal(await search.inputValue(), name); assert.equal(await list.count(), 0);
  },
  'a refused target file says why beside the button, on a computer and a phone, and the next file clears it': async open => {
    const rows = Array.from({ length: 12 }, (_, i) => 100 * (i + 1)), file = (name, lines) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(['Frequency,SPL', ...lines].join('\n')) });
    for (const [width, height] of [[1280, 900], [375, 812]]) {
      const { page } = await open('/shootout?tab=upload', { width, height }); await started(page); await page.locator('.target-add-button').click(SLOW);
      const form = page.locator('#target-editor form'), choose = form.locator('input[type=file]'), button = form.getByRole('button', { name: 'Try privately' }), problem = form.getByRole('alert');
      await form.getByLabel('Target name').fill('Made-up check'); await form.getByLabel('Creator or Source').fill('Browser check'); await choose.setInputFiles(file('unclear.csv', rows.map(hz => `${hz},2,6,4`))); await button.click(SLOW); await problem.waitFor(SLOW);
      assert.match(await problem.innerText(), /^The commas in this file could separate columns or mark decimals\./); const [said, press] = [await problem.boundingBox(), await button.boundingBox()];
      assert.ok(said.y >= 0 && said.y + said.height <= height, `${width}: the reason is in view.`); assert.ok(press.y - said.y - said.height >= 0 && press.y - said.y - said.height < 40, `${width}: the reason is right above the button.`);
      assert.equal(await page.getByText('The commas in this file').count(), 1, 'It is said once.'); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}: nothing is cut off.`);
      await choose.setInputFiles(file('ordinary.csv', rows.map((hz, i) => `${hz},${70 + i / 2}`))); assert.equal(await problem.count(), 0, 'A new file starts without the old reason.');
      await choose.setInputFiles({ name: 'large.csv', mimeType: 'text/csv', buffer: Buffer.alloc(200_001, '1') }); assert.equal(await problem.innerText(), 'Target file exceeds 200 KB.'); assert.equal(await button.isDisabled(), true);
    }
  },
  'a target file from a Windows tool is read, one with two sides says which is used, and a program is refused': async open => {
    const rows = Array.from({ length: 12 }, (_, i) => 100 * (i + 1)), { page } = await open('/shootout?tab=upload'); await started(page); await page.locator('.target-add-button').click(SLOW);
    const form = page.locator('#target-editor form'), choose = form.locator('input[type=file]'), button = form.getByRole('button', { name: 'Try privately' }), problem = form.getByRole('alert'), note = form.locator('.file-label small');
    await form.getByLabel('Target name').fill('Made-up sides'); await form.getByLabel('Creator or Source').fill('Browser check');
    await choose.setInputFiles({ name: 'program.csv', mimeType: 'text/csv', buffer: Buffer.from([80, 75, 3, 4, 0, 0]) }); await problem.waitFor(SLOW); assert.equal(await problem.innerText(), 'This isn’t a text file. Use a TXT or CSV export.'); assert.equal(await button.isDisabled(), true);
    const text = ['Hz,Left,Right', ...rows.map((hz, i) => `${hz},${70 + i / 2},${60 - i}`)].join('\n');
    await choose.setInputFiles({ name: 'sides.csv', mimeType: 'text/csv', buffer: Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]) });
    await note.getByText('This file has left and right columns, and only the left one is used.').waitFor(SLOW); assert.equal(await problem.count(), 0); await button.click(SLOW);
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('target-lab-private-targets') || '[]').some(row => row.name === 'Made-up sides'), null, SLOW);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('target-lab-private-targets')).find(row => row.name === 'Made-up sides').points), rows.map((hz, i) => [hz, i / 2 - 4.5]), 'The left column, against 1 kHz.');
  },
  'My Collection: the parts of the results add up, and Clear filters hands the focus on': async open => {
    const trials = Array.from({ length: 30 }, (_, i) => ({ id: `t${i}`, createdAt: Date.now() - i * 1000, mode: 'blind', sessionId: 's', pair: ['check-bass', 'check-presence'], pairNames: ['Made Up Bass', 'Made Up Presence'], result: 'a', winnerId: 'check-bass', loserId: 'check-presence', heardA: 5, heardB: 5, overlapSeconds: 5, recorded: i < 12, researchRecorded: i >= 12 && i < 21, measurementId: '00000000-0000-4000-8000-000000000001' }));
    const { page } = await open('/shootout?tab=profile', { storage: { 'target-lab-trials': trials } }); await started(page); await page.locator('.results-diagnostics > summary').click(SLOW);
    assert.match(await page.locator('.results-diagnostics p').first().innerText(), /^30 saved trials · 12 ranking submissions · 9 saved for research · 9 other saved trials\.$/);
    await page.locator('.collection-result-filters select').first().selectOption('blind'); await page.getByRole('button', { name: 'Clear filters' }).focus(); await page.keyboard.press('Enter');
    assert.equal(await page.getByRole('button', { name: 'Clear filters' }).count(), 0); assert.equal(await page.evaluate(() => document.activeElement === document.querySelector('.collection-result-filters select')), true, 'The first list has the focus.');
  },
  'Song Suggestions in Light: every text has a contrast of 4.5 or more': async open => {
    const { page } = await open('/shootout?tab=music', { theme: 'light', answers: { 'GET /api/suggestions': [{ id: 'one', title: 'A Made Up Song', artist: 'Somebody', album: '', recordingId: '', note: 'Listen to the bass.' }], 'POST /api/suggestions': { ok: true } } });
    await page.locator('.suggestion').waitFor(SLOW); await page.getByLabel('Song title').fill('A Song'); await page.getByLabel('Artist', { exact: true }).fill('Somebody'); await page.getByRole('button', { name: 'Suggest song' }).click(SLOW); await page.locator('.song-suggestion-message').waitFor(SLOW);
    const list = await contrasts(page); for (const text of ['Try a Familiar Track.', 'A Made Up Song', 'Listen to the bass.', 'Song suggestion added.']) assert.ok(list.some(row => row.text === text), `${text} is measured.`);
    assert.deepEqual(list.filter(row => row.ratio < 4.5), []);
  },
  'browser titles name the page, private tabs keep the neutral card, an unknown tab opens Compare': async open => {
    const { page } = await open('/shootout?tab=rankings'), card = () => page.locator('meta[property="og:title"]').getAttribute('content');
    for (const [query, title, shared] of [['rankings', 'Leaderboards', 'Research Rankings'], ['rankings&view=music', 'Music Leaderboard', 'Research Rankings'], ['music', 'Song Suggestions', 'Song Suggestions'], ['profile', 'Results', 'Private Page'], ['measurements', 'Headphones', 'Private Page'], ['upload', 'Targets', 'Private Page'], ['eqs', 'Saved EQs', 'Private Page']]) {
      await page.goto(new URL('/shootout?tab=' + query, page.url()).href, SLOW); assert.equal(await page.title(), `${title} | YinYang EQ`, query); assert.equal(await card(), shared, query);
    }
    for (const [query, mode] of [['unknown', 'blind'], ['unknown&mode=open', 'open']]) { await page.goto(new URL('/shootout?tab=' + query, page.url()).href, SLOW); assert.equal(new URL(page.url()).pathname + new URL(page.url()).search, '/listen?mode=' + mode); }
  },
});
console.log('Leaderboards and Song Suggestions can be read, and every tab has its own title.');
