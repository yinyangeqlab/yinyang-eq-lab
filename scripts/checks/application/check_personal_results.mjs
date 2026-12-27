// Opens the Personal results in a real browser and measures whether every word can be read, in each site theme and results
// look. ../listening-browser.mjs says how to start it.
import assert from 'node:assert/strict';
import { SLOW, press, run } from '../listening-browser.mjs';
import { checkpointPersonalRun, nextPersonalPair, recordPersonalChoice } from '../../../site/lib/personal-shootout.ts';

const KEY = 'target-lab-personal-shootouts-v1';
/** Starts a run, answers 20 pairs in storage and opens its results. */
async function results(open, theme) {
  const { page } = await open('/listen?mode=personal', { theme, shapes: ['Bass', 'Presence', 'Warm', 'Deep'] }), start = page.locator('main [data-setup=start]');
  await page.waitForFunction(() => document.querySelector('main [data-setup=start]:not(:disabled)'), null, SLOW); await press(page, start);
  await page.waitForFunction(key => { const later = [...document.querySelectorAll('button')].find(node => node.innerText.trim() === 'Not now'); if (later) later.click(); return localStorage[key]; }, KEY, SLOW);
  let [saved] = await page.evaluate(key => JSON.parse(localStorage[key]), KEY); const order = saved.candidates.map(row => row.id);
  for (let i = 0; i < 20; i++) { const [a, b] = saved.pending; saved = recordPersonalChoice(saved, { pair: [a, b], result: order.indexOf(a) < order.indexOf(b) ? 'a' : 'b', recording: `song-${i}`, start: 0, end: 6, at: i, phase: 'explore', heardSeconds: [6, 6] }); saved.pending = nextPersonalPair(saved); }
  await page.evaluate(([key, value]) => { localStorage[key] = JSON.stringify([value]); }, [KEY, checkpointPersonalRun({ ...saved, paused: true })]);
  await page.reload(); await page.locator('.personal-podium').waitFor(SLOW); return page;
}
/** Words with less contrast to the color behind them than 4.5 to 1. Pictures are left out. */
const faint = page => page.evaluate(() => {
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true }), found = [];
  const color = value => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = value; pen.fillRect(0, 0, 1, 1); const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
  const light = rgb => { const [r, g, b] = rgb.map(value => (value /= 255) <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  for (const node of document.querySelectorAll('.personal-podium *')) {
    if (node.closest('svg, select') || !node.getClientRects().length || ![...node.childNodes].some(child => child.nodeType === 3 && child.data.trim())) continue;
    let back = [0, 0, 0], solid = 0;
    for (let at = node; at && solid < .99; at = at.parentElement) { const [r, g, b, a] = color(getComputedStyle(at).backgroundColor), part = a * (1 - solid); back = [back[0] + r * part, back[1] + g * part, back[2] + b * part]; solid += part; }
    const [low, high] = [light(color(getComputedStyle(node).color).slice(0, 3)), light(back)].sort((a, b) => a - b), ratio = (high + .05) / (low + .05);
    if (ratio < 4.5) found.push(`"${node.innerText.slice(0, 40)}" ${ratio.toFixed(2)}`);
  }
  return [...new Set(found)];
});

await run(Object.fromEntries(['light', 'dark', 'mono'].map(theme => [`Personal results: every word can be read, ${theme}`, async open => {
  const page = await results(open, theme);
  for (const look of ['sport', 'game', 'grove']) { await page.locator('.podium-heading select').selectOption(look); await page.locator(`.personal-podium[data-theme=${look}]`).waitFor(SLOW); assert.deepEqual(await faint(page), [], look); }
}])), { atOnce: 2 });
