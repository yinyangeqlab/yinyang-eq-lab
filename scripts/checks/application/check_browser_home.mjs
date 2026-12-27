// The homepage sample in a real browser with high contrast colors, where backgrounds and shadows are replaced: which sound
// is on, how far it is and which part repeats must still be seen. And on a phone, where a button takes the hint's place:
// what is said and shown about the sample stays. listening-browser.mjs says how to start it.
import assert from 'node:assert/strict';
import { SLOW, run, started } from '../listening-browser.mjs';

await run({ ...Object.fromEntries(['dark', 'light', 'mono'].map(theme => [`high contrast, ${theme}: the sound that is on, the position and the loop can be seen`, async open => {
  const { page } = await open('/', { theme }); await started(page); await page.emulateMedia({ forcedColors: 'active' });
  await page.locator('#transport').focus(); await page.keyboard.press('Enter'); await page.locator('#transport[data-playing]').waitFor(SLOW); await page.mouse.move(2, 2); await page.waitForTimeout(400);
  const look = side => page.locator(`.channels [data-side=${side}]`).evaluate(node => { const { backgroundColor, color } = getComputedStyle(node); return `${color} on ${backgroundColor}`; });
  const playing = await look('A'), silent = await look('B'); assert.notEqual(playing, silent, 'The sound that is on looks different.');
  await page.locator('.channels [data-side=B]').press('Enter'); await page.waitForTimeout(400); assert.deepEqual([await look('A'), await look('B')], [silent, playing], 'The mark moves to the other sound.');
  await page.locator('#seek').focus(); await page.keyboard.press('['); for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight'); await page.keyboard.press(']'); await page.locator('#sample .rail-loop').waitFor(SLOW);
  const edges = await page.evaluate(() => { const width = (selector, part) => { const style = getComputedStyle(document.querySelector('#sample ' + selector), part); return style.borderTopStyle === 'solid' ? parseFloat(style.borderTopWidth) : 0; }; return [width('.rail-bar'), width('.rail-bar i'), width('.rail-bar', '::after'), width('.rail-loop')]; });
  assert.ok(edges.every(width => width >= 1), `The bar, its line, its dot and the loop have borders: ${edges}`);
}])),
  'phone: the sample still says what plays and what failed after a sound was chosen': async open => {
    const { page } = await open('/', { width: 375 }); await started(page); const status = page.locator('#sample-status'), shown = () => status.evaluate(node => getComputedStyle(node).visibility);
    await page.locator('#transport').focus(); await page.keyboard.press('Enter'); await page.locator('#transport[data-playing]').waitFor(SLOW); await page.locator('.channels [data-side=A]').press('Enter'); await page.locator('#sample-reveal-toggle').waitFor(SLOW);
    assert.equal(await shown(), 'visible', 'A screen reader hears what plays.'); assert.notEqual(await status.innerText(), '');
    // Just after Play the button ignores a press, so that a double click does not stop what it started.
    await page.waitForTimeout(700); await page.locator('#transport').press('Enter'); await page.locator('#transport:not([data-playing])').waitFor(SLOW);
    await page.evaluate(() => { AudioBufferSourceNode.prototype.start = () => { throw new Error('refused'); }; }); await page.locator('#transport').press('Enter');
    await page.locator('#sample-status:not(.sr-only)').waitFor(SLOW); const [message, button, hint] = await page.evaluate(() => ['#sample-status', '#sample-reveal-toggle', '.sample-head p:not([id])'].map(name => { const node = document.querySelector(name), { top, bottom, height } = node.getBoundingClientRect(); return { top, bottom, height, seen: getComputedStyle(node).visibility }; }));
    assert.ok(message.seen === 'visible' && message.height > 10, 'The failure is shown.'); assert.equal(hint.seen, 'hidden'); assert.ok(message.top >= button.bottom || message.bottom <= button.top, 'The failure does not lie over the button.');
  },
});
console.log('The homepage sample can be used in high contrast colors, and on a phone it keeps saying what plays.');
