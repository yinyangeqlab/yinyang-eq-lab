// The handles of a loop on the waveform, in a real browser: by finger, mouse and keyboard, in a zoomed view and while the
// length of a song changes, and the time scale below the waveform. listening-browser.mjs says how to start it. Names
// after the command run only the checks that contain them.
import assert from 'node:assert/strict';
import { SLOW, focused, pause, press, run, started } from '../listening-browser.mjs';

const slider = (page, name) => page.getByRole('slider', { name, exact: true }).first();
const value = async (page, name) => Number(await slider(page, name).getAttribute('aria-valuenow'));
const songAt = page => page.evaluate(() => document.querySelector('audio').currentTime);
const near = (found, wanted, by, message) => assert.ok(Math.abs(found - wanted) <= by, `${message}: ${found}, not ${wanted}`);
const loops = page => page.evaluate(() => document.querySelector('.loop-toggle').getAttribute('aria-pressed') === 'true');
/** Something the page is still busy with: ask again until it is so. */
async function until(page, wanted, message) { for (const end = Date.now() + 5000; Date.now() < end; await pause(50)) if (await wanted()) return; assert.fail(message); }
const measured = page => page.waitForFunction(() => +document.querySelector('.track-waveform canvas')?.getAttribute('aria-valuemax') > 0, null, SLOW);
/** The waveform in the middle of the window, and where it is. */
async function waveform(page) {
  const canvas = page.locator('.track-waveform canvas').first(); await canvas.evaluate(node => node.scrollIntoView({ block: 'center' })); await pause(200);
  const box = await canvas.boundingBox(); return { ...box, x: at => box.x + box.width * at, middle: box.y + box.height / 2, left: box.x };
}
async function jukebox(open, options) {
  const result = await open('/music-library', options), { page } = result; await started(page); await measured(page);
  await page.waitForFunction(() => document.querySelector('audio').duration > 0, null, SLOW); return result;
}
/** Chooses a loop from `from` to `to`, as parts of the song, by dragging over the waveform. */
async function chooseLoop(page, from, to) {
  const wave = await waveform(page); await page.mouse.move(wave.x(from), wave.middle); await page.mouse.down(); await page.mouse.move(wave.x(to), wave.middle, { steps: 6 }); await page.mouse.up();
  await slider(page, 'Loop end').waitFor(SLOW); await until(page, () => loops(page), 'The loop is on.'); return waveform(page);
}
/** Moves one finger over the screen and lifts it. */
async function fingers(page) {
  const wire = await page.context().newCDPSession(page), touch = (type, touchPoints) => wire.send('Input.dispatchTouchEvent', { type, touchPoints });
  return async (x, y, right = 0, down = 0) => { await touch('touchStart', [{ x, y }]); for (let i = 1; i <= 10 && (right || down); i++) { await touch('touchMove', [{ x: x + right * i / 10, y: y + down * i / 10 }]); await pause(20); } await touch('touchEnd', []); await pause(400); };
}
const handles = page => page.evaluate(() => {
  const at = node => node.getBoundingClientRect(), loop = at(document.querySelector('.wf-selection'));
  return ['start', 'end'].map(side => { const edge = document.querySelector(`.wf-edge-${side}`), line = getComputedStyle(edge, '::before'); return { width: at(edge).width, off: at(edge).left + parseFloat(line.left) + parseFloat(line.width) / 2 - (side === 'start' ? loop.left : loop.right) }; });
});
/** The handle with this name has the focus and can be seen. */
const inHand = (page, name) => page.evaluate(wanted => {
  const node = document.activeElement, box = node.getBoundingClientRect(), wave = document.querySelector('.track-waveform canvas').getBoundingClientRect();
  return node.getAttribute('aria-label') === wanted && getComputedStyle(node).visibility === 'visible' && box.right > wave.left && box.left < wave.right;
}, name);
async function open8(open, options) {
  const result = await open('/listen?mode=open', options), { page } = result;
  await page.waitForFunction(() => { const area = document.querySelector('.yy-play-area'); return area && !area.hidden && document.querySelector('.yy-tile:not(:disabled)'); }, null, SLOW);
  await press(page, /^(Play|Listen to) (Sound A|A: )/); await page.waitForFunction(() => { const audio = document.querySelector('.yy-deck audio'); return audio && !audio.paused && audio.currentTime > .5; }, null, SLOW);
  await press(page, page.locator('.loop-toggle').first()); await slider(page, 'Loop end').waitFor(SLOW);
  for (let i = 0; i < 3; i++) { await press(page, page.getByRole('button', { name: /zoom.*in/i }).first()); await pause(100); }
  return result;
}
const stop = page => page.evaluate(() => document.querySelector('.yy-deck audio').pause());
/** Presses a key many times and reports the first press after which the handle was not in hand. */
async function hold(page, name, key, times) { for (let i = 1; i <= times; i++) { await page.keyboard.press(key); if (!await inHand(page, name)) return `lost after ${i} presses, now ${await focused(page)}`; } return 'in hand'; }
/** The edges of every waveform that is shown and of its time scale. */
const scales = page => page.evaluate(() => [...document.querySelectorAll('.track-waveform')].filter(node => node.offsetParent && node.querySelector('.waveform-ruler')).map(node => ['canvas', '.waveform-ruler'].map(part => { const box = node.querySelector(part).getBoundingClientRect(); return [box.left, box.right].map(Math.round); })));
async function communityPlayer(page) {
  await started(page); await press(page, 'Do ten checks without sharing'); await page.locator('.music-panel').first().waitFor(SLOW);
  await press(page, page.getByRole('button', { name: /^Listen A/ }).first()); await page.waitForFunction(() => document.querySelector('.music-panel audio')?.currentTime > 0 && document.querySelector('.wf-selection'), null, SLOW);
  await press(page, 'Pause music');
}

await run({
  async 'a finger scrolls the page from a loop, and moves the loop only sideways'(open) {
    const { page } = await jukebox(open, { width: 375, height: 740, touch: true }), swipe = await fingers(page), top = () => page.evaluate(() => Math.round(scrollY));
    let wave = await waveform(page); await swipe(wave.x(.2), wave.middle, wave.width * .6); await until(page, () => loops(page), 'A finger can choose a loop.');
    for (const [what, at] of [['the loop', async () => wave.x(.5)], ['an edge', async () => wave.x(.8)], ['the label', async () => { const box = await page.locator('.wf-chip').first().boundingBox(); return box.x + box.width / 2; }]]) {
      wave = await waveform(page); const before = [await top(), await songAt(page), await value(page, 'Loop start'), await value(page, 'Loop end')], y = what === 'the label' ? (await page.locator('.wf-chip').first().boundingBox()).y + 10 : wave.middle;
      await swipe(await at(), y, 2, -120); assert.ok(await top() > before[0] + 40, `A swipe that starts on ${what} scrolls the page.`);
      assert.deepEqual([await songAt(page), await value(page, 'Loop start'), await value(page, 'Loop end')], before.slice(1), `A swipe that starts on ${what} leaves the song and the loop alone.`);
    }
    for (const { width, off } of await handles(page)) { assert.ok(width >= 28, `An edge is ${width} px wide.`); near(off, 0, .6, 'The line is on the edge of the loop'); }
    const length = +await page.locator('.track-waveform canvas').first().getAttribute('aria-valuemax');
    wave = await waveform(page); await swipe(wave.x(.4), wave.middle); near(await songAt(page), length * .4, 2, 'A tap in a loop goes there');
    const was = [await value(page, 'Loop start'), await value(page, 'Loop end')];
    await swipe(wave.x(.5), wave.middle, -wave.width * .1); near(await value(page, 'Loop start'), was[0] - length * .1, 2, 'A sideways drag moves the loop'); near(await value(page, 'Loop end') - await value(page, 'Loop start'), was[1] - was[0], .1, 'and keeps its length');
    await swipe(wave.x(.7) + 10, wave.middle, wave.width * .1); near(await value(page, 'Loop end'), was[1], 3, 'A sideways drag moves one edge'); near(await value(page, 'Loop start'), was[0] - length * .1, 2, 'and not the other');
    // At the end of the page there is nothing to scroll, so the browser leaves the swipe to the waveform.
    await page.evaluate(() => { document.documentElement.style.overflow = 'hidden'; }); wave = await waveform(page); const at = await songAt(page); await swipe(wave.x(.5), wave.middle, 0, -60); assert.equal(await songAt(page), at, 'A swipe on a page that cannot scroll does not move the song.');
  },
  async 'a finger that scrolls leaves a fixed passage alone'(open) {
    const { page } = await open('/community-preferences', { width: 375, height: 740, touch: true }); await communityPlayer(page);
    const swipe = await fingers(page), passage = () => page.locator('.wf-selection').first().getAttribute('aria-label'), was = await passage(), box = await (async () => { await waveform(page); return page.locator('.wf-edge-end').first().boundingBox(); })(), top = await page.evaluate(() => scrollY);
    await swipe(box.x + box.width / 2, box.y + box.height / 2, 14, -140); assert.ok(await page.evaluate(() => scrollY) > top + 40, 'The page scrolls.'); assert.equal(await passage(), was);
  },
  async 'mouse and keyboard move the loop'(open) {
    const { page } = await jukebox(open); await chooseLoop(page, .3, .5); const wave = await waveform(page), length = +await page.locator('.track-waveform canvas').first().getAttribute('aria-valuemax');
    for (const { width, off } of await handles(page)) { assert.equal(width, 24); near(off, 0, .6, 'The line is on the edge of the loop'); }
    const drag = async (x, y, by) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + by, y, { steps: 5 }); await page.mouse.up(); await pause(200); };
    await drag(wave.x(.5), wave.middle, wave.width * .1); near(await value(page, 'Loop end'), length * .6, 1, 'The edge follows the mouse');
    await drag(wave.x(.45), wave.middle, wave.width * .1); near(await value(page, 'Loop start'), length * .4, 1, 'The loop follows the mouse');
    const chip = await page.locator('.wf-chip').first().boundingBox(); await drag(chip.x + chip.width / 2, chip.y + chip.height / 2, -wave.width * .1);
    near(await value(page, 'Loop start'), length * .3, 1, 'The label moves the loop'); assert.equal(await focused(page), 'Move loop', 'The label hands the focus to the handle that does the same.');
    const names = []; await page.locator('.track-waveform canvas').first().focus(); for (let i = 0; i < 4; i++) { await page.keyboard.press('Tab'); names.push(await focused(page)); }
    assert.deepEqual(names.slice(0, 3), ['Move loop', 'Loop start', 'Loop end']); assert.ok(!/\d:\d\d\.\d\d/.test(names[3]), `The label is no Tab stop: ${names[3]}`);
    await page.evaluate(() => { window.__stopped = []; addEventListener('keydown', event => window.__stopped.push(event.defaultPrevented)); });
    for (const name of ['Move loop', 'Loop start', 'Loop end']) {
      await slider(page, name).focus(); const was = await value(page, name);
      for (const keys of ['Alt+ArrowLeft', 'Control+ArrowLeft', 'Meta+ArrowLeft']) { await page.evaluate(() => { window.__stopped = []; }); await slider(page, name).dispatchEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true, [{ Alt: 'altKey', Control: 'ctrlKey', Meta: 'metaKey' }[keys.split('+')[0]]]: true }); assert.deepEqual([await value(page, name), await page.evaluate(() => window.__stopped)], [was, [false]], `${keys} on ${name} belongs to the browser.`); }
      await page.keyboard.press('ArrowLeft'); near(await value(page, name), was - .5, .01, name); await page.keyboard.press('Shift+ArrowRight'); near(await value(page, name), was + 1.5, .01, name);
    }
  },
  async 'a zoomed view moves with the handle in use'(open) {
    const { page } = await open8(open); await stop(page);
    await slider(page, 'Loop end').focus(); assert.equal(await hold(page, 'Loop end', 'ArrowRight', 60), 'in hand'); const end = await value(page, 'Loop end'); assert.ok(end > 30, 'The loop is longer than the view.');
    // The window loses the focus for a moment, the handle does not.
    await page.evaluate(() => { const node = document.activeElement; node.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); }); await pause(100); assert.ok(await inHand(page, 'Loop end'));
    await page.keyboard.press('Shift+Tab'); assert.ok(await inHand(page, 'Loop start') || await inHand(page, 'Move loop'), `Shift and Tab go to the next handle, not to ${await focused(page)}`);
    await slider(page, 'Move loop').focus(); assert.equal(await hold(page, 'Move loop', 'Shift+ArrowRight', 30), 'in hand');
    assert.equal(await hold(page, 'Move loop', 'Shift+ArrowLeft', 30), 'in hand');
    await page.keyboard.press('Tab'); if (await focused(page) !== 'Loop start') await slider(page, 'Loop start').focus(); await page.keyboard.press('ArrowRight'); assert.equal(await hold(page, 'Loop start', 'Shift+ArrowRight', 12), 'in hand'); assert.equal(await hold(page, 'Loop start', 'Shift+ArrowLeft', 12), 'in hand');
  },
  async 'a zoomed view keeps the handle in use while the song turns the page'(open) {
    const { page } = await open8(open, { seconds: 64 }); await slider(page, 'Loop end').focus();
    // A view shows eight seconds; the loop is longer, so the song leaves the view and comes back.
    assert.equal(await hold(page, 'Loop end', 'Shift+ArrowRight', 6), 'in hand'); for (let i = 0; i < 40; i++) { await pause(250); assert.ok(await inHand(page, 'Loop end'), `The handle is there after ${i / 4} seconds, not ${await focused(page)}.`); }
    assert.ok(await page.evaluate(() => !document.querySelector('.yy-deck audio').paused), 'The song plays.');
    // Without a handle in use the view follows the song again.
    await press(page, page.locator('.loop-toggle').first()); await page.waitForFunction(() => { const line = document.querySelector('.waveform-playhead'); return getComputedStyle(line).visibility === 'visible'; }, null, SLOW);
  },
  async 'a click goes where it was aimed after the view moved with a handle'(open) {
    const { page } = await open8(open); await stop(page); await slider(page, 'Loop end').focus(); assert.equal(await hold(page, 'Loop end', 'ArrowRight', 60), 'in hand');
    for (const [what, y] of [['waveform', '.track-waveform canvas'], ['time scale', '.waveform-ruler']]) {
      await slider(page, 'Loop end').focus(); await page.keyboard.press('ArrowRight'); const wave = await waveform(page), row = await page.locator(y).first().boundingBox(), x = wave.x(.35);
      await page.mouse.move(x, wave.middle); const wanted = (await page.locator('.waveform-seek-time').first().innerText()).split(':').reduce((sum, part) => sum * 60 + +part, 0);
      await page.mouse.click(x, row.y + row.height * (what === 'waveform' ? .2 : .15)); await until(page, async () => Math.abs(await songAt(page) - wanted) < .3, `A click on the ${what} goes to ${wanted}, not ${await songAt(page)}.`);
    }
  },
  async 'a press that ends beside the waveform gives the zoomed view back to the song'(open) {
    const { page } = await open8(open); await stop(page); const line = () => page.evaluate(() => getComputedStyle(document.querySelector('.waveform-playhead')).visibility);
    for (const row of ['.track-waveform canvas', '.waveform-ruler']) {
      await slider(page, 'Loop end').focus(); assert.equal(await hold(page, 'Loop end', 'Shift+ArrowRight', 20), 'in hand'); await until(page, async () => await line() === 'hidden', 'The view is with the handle, away from the song.');
      const wave = await waveform(page), box = await page.locator(row).first().boundingBox(), scale = await page.locator('.waveform-ruler').first().boundingBox(), x = wave.x(.96), at = await songAt(page);
      await page.mouse.move(x, box.y + box.height * .2); await page.mouse.down(); await pause(100); assert.equal(await line(), 'hidden', 'The view does not move under a press.');
      await page.mouse.move(x, scale.y + scale.height + 60, { steps: 6 }); await page.mouse.up(); await until(page, async () => await line() === 'visible', `After a press on ${row} the view is with the song.`); assert.equal(await songAt(page), at);
      for (let i = 0; i < 2; i++) { await press(page, page.locator('.loop-toggle').first()); await pause(200); }
    }
  },
  async 'a handle follows the mouse in a zoomed view that moved with it'(open) {
    const { page } = await open('/listen?mode=personal'); await page.waitForFunction(() => [...document.querySelectorAll('main button')].some(node => node.innerText.trim() === 'Start' && !node.disabled), null, SLOW);
    await press(page, page.locator('main').getByRole('button', { name: 'Start', exact: true })); const later = page.getByRole('button', { name: 'Not now', exact: true }).first(), ready = () => page.waitForFunction(() => { const area = document.querySelector('.yy-play-area'); return area && !area.hidden && document.querySelector('.yy-tile:not(:disabled)'); }, null, SLOW);
    await Promise.race([later.waitFor(SLOW).then(() => press(page, later)), ready()]); await ready();
    await page.getByLabel('Require the same passage on both sides').first().evaluate(node => node.click()); await page.locator('.wf-selection').first().waitFor(SLOW);
    // The passage is drawn at random. At the end of the song it could not be made longer, and five seconds is the shortest it may be.
    await slider(page, 'Move comparison passage').focus(); for (let i = 0; i < 12 && await value(page, 'Passage end') > 180; i++) { await page.keyboard.press('Shift+ArrowLeft'); await pause(50); }
    assert.ok(await value(page, 'Passage end') <= 180, 'The passage has room to grow.');
    const part = await page.locator('.wf-move').first().boundingBox(); await page.mouse.click(part.x + part.width / 2, part.y + 20);
    for (let i = 0; i < 4; i++) { await press(page, page.getByRole('button', { name: /zoom.*in/i }).first()); await pause(100); }
    await slider(page, 'Passage end').focus(); assert.equal(await hold(page, 'Passage end', 'ArrowRight', 12), 'in hand');
    const edge = page.locator('.wf-edge-end').first(), wave = await waveform(page), was = await edge.boundingBox(), end = await value(page, 'Passage end'), second = wave.width / (+await page.locator('.track-waveform canvas').first().getAttribute('aria-valuemax') / 16), x = was.x + was.width / 2, y = was.y + 20;
    await page.mouse.move(x, y); await page.mouse.down();
    for (const by of [-.1, .05]) { await page.mouse.move(x + wave.width * by, y, { steps: 5 }); await pause(100); near((await edge.boundingBox()).x - was.x, wave.width * by, 2, 'The handle is under the pointer'); }
    // Beyond the view the handle waits at its edge, and the view follows after the release.
    await page.mouse.move(x + wave.width * .15, y, { steps: 5 }); await pause(100); assert.ok(await inHand(page, 'Passage end'), 'The handle stays in hand beyond the view.');
    await page.mouse.up(); await pause(200); near(await value(page, 'Passage end') - end, wave.width * .15 / second, .1, 'The passage has the length that was drawn'); assert.ok(await inHand(page, 'Passage end'));
  },
  async 'a loop dragged out of a zoomed view does not leave the view behind'(open) {
    // Loop on in the middle of the song and 16x, so that there is room to take the whole loop out of the view.
    const { page } = await open8(open); await stop(page); for (let i = 0; i < 3; i++) await press(page, page.getByRole('button', { name: /zoom.*out/i }).first());
    await press(page, page.locator('.loop-toggle').first()); const whole = await waveform(page); await page.mouse.click(whole.x(.5), whole.middle); await pause(300); await press(page, page.locator('.loop-toggle').first()); await slider(page, 'Loop end').waitFor(SLOW);
    for (let i = 0; i < 4; i++) { await press(page, page.getByRole('button', { name: /zoom.*in/i }).first()); await pause(100); }
    const wave = await waveform(page), part = await page.locator('.wf-selection').first().boundingBox(), y = part.y + part.height * .4, x = Math.min(part.x + part.width, wave.x(1)) - 30, before = await value(page, 'Loop end');
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(wave.left - 60, y, { steps: 12 }); await pause(150); assert.equal(await page.locator('.wf-selection').count(), 1, 'The loop waits at the edge while it is dragged.'); await page.mouse.up(); await pause(300);
    await page.mouse.click(wave.x(.5), wave.middle); await pause(300); await slider(page, 'Loop end').focus(); assert.ok(await value(page, 'Loop end') !== before, 'The loop was moved.');
    assert.equal(await hold(page, 'Loop end', 'Shift+ArrowRight', 14), 'in hand');
  },
  async 'a part marked while the length of the song changes is not left behind'(open) {
    let go; const gate = new Promise(resolve => { go = resolve; }), result = await open('/miscellaneous'), { page } = result;
    await page.route(/listening-audio|__local-listening-pool|music\/shantae/, async route => { await gate; await route.fallback(); });
    await page.goto(new URL('/music-library', page.url()).href, SLOW); await started(page); await measured(page);
    const wave = await waveform(page), length = () => page.locator('.track-waveform canvas').first().getAttribute('aria-valuemax'), listed = await length();
    await page.mouse.move(wave.x(.3), wave.middle); await page.mouse.down(); await page.mouse.move(wave.x(.4), wave.middle, { steps: 4 }); assert.equal(await page.locator('.wf-selection').count(), 1);
    go(); await until(page, async () => await length() !== listed, 'The file has another length than the list.'); await page.mouse.up(); await pause(300);
    assert.deepEqual([await loops(page), await page.locator('.wf-selection').count(), await songAt(page)], [false, 0, 0], 'No mark, no loop and no jump.');
  },
  async 'the time scale has the edges of the waveform'(open) {
    for (const width of [1280, 375]) {
      const { page } = await open('/community-preferences', { width }); await communityPlayer(page);
      for (const [wave, scale] of await scales(page)) assert.deepEqual(scale, wave, `Community Preferences at ${width} px`);
      await waveform(page); const place = await page.evaluate(() => { const label = [...document.querySelectorAll('.waveform-ruler b')].find(node => node.textContent !== '0:00'), box = label?.getBoundingClientRect(); return label && [label.textContent, box.left + box.width / 2, box.top - 3]; });
      // On a phone the label of the passage can take the place of every time but the first.
      if (!place) { assert.equal(width, 375, 'The scale has times.'); continue; }
      const [text, x, y] = place; await page.mouse.click(x, y); const [minutes, seconds] = text.split(':').map(Number); await until(page, async () => Math.abs(await songAt(page) - minutes * 60 - seconds) < 1, `A click on ${text} went to ${await songAt(page)}.`);
    }
  },
  async 'the small Tuning player folds with a plain sign and has one scale'(open) {
    const { page } = await open('/preference-tuning'); await started(page); await press(page, page.locator('.jb-launch').first());
    const use = page.locator('.jb-use').first(); await use.waitFor(SLOW); await page.waitForFunction(() => !document.querySelector('.jb-use')?.disabled, null, SLOW); await press(page, use); await measured(page);
    // A link can load the whole page in a development preview, which ends the music, so only the address changes here.
    await page.evaluate(() => history.pushState({}, '', '/graph-viewer')); const fold = page.locator('.edge-panel-toggle').first(); await fold.waitFor(SLOW);
    const state = () => fold.evaluate(node => [node.getAttribute('aria-expanded'), node.getAttribute('aria-label'), node.title, node.innerText.trim()]);
    assert.deepEqual(await state(), ['false', 'Show Tuning player · paused', 'Show Tuning player · paused', '']);
    for (const width of [1280, 375]) {
      await page.setViewportSize({ width, height: 900 }); await press(page, fold); await page.locator('.tuning-dock .waveform-ruler').waitFor(SLOW); await pause(300);
      assert.deepEqual(await state(), ['true', 'Hide Tuning player', 'Hide Tuning player', '−']);
      const shown = (await scales(page)).at(-1); assert.deepEqual(shown[1], shown[0], `The small Tuning player at ${width} px`);
      await press(page, fold, 'Space'); assert.equal((await state())[0], 'false');
    }
  },
}, { atOnce: 3 });
console.log('PASS loop handles by finger, mouse and keyboard, a zoomed view that keeps the handle in use, no mark left behind, and a time scale that fits its waveform. Made-up songs only.');
