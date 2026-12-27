// Makes a part of a page, and then the frame around every page, fail in a real browser, and reads what a visitor sees then:
// in all looks, wide and on a phone, after a script file is missing, and inside another site. frame-browser.mjs says how to start it.
import assert from 'node:assert/strict';
import { LOOKS, SLOW, origin, pause, run } from '../frame-browser.mjs';

/** Gives a component a new state that throws while it is drawn. It is the first one above `selector` that can hold it. */
const breakPart = (page, selector) => page.evaluate(selector => {
  // A development server puts its own report over the page.
  new MutationObserver(() => document.getElementById('__vinext_dev_error_overlay_root')?.remove()).observe(document, { childList: true, subtree: true });
  const node = document.querySelector(selector), key = Object.keys(node).find(name => name.startsWith('__reactFiber$'));
  for (let part = node[key]; part; part = part.return) if (typeof part.type === 'function') for (let hook = part.memoizedState; hook?.queue !== undefined; hook = hook.next) if (hook.queue?.dispatch && hook.queue.lastRenderedReducer?.length === 2) {
    hook.queue.dispatch(() => { throw new Error('planted by the check'); }); return;
  }
  throw new Error(`Nothing above ${selector} can fail.`);
}, selector);
const look = page => page.evaluate(() => {
  const button = document.querySelector('main button'), rgb = text => text.match(/[\d.]+/g).slice(0, 3).map(Number), of = (node, name) => rgb(getComputedStyle(node)[name]);
  const light = color => { const [r, g, b] = color.map(value => (value /= 255) <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; }, ratio = (a, b) => { const [low, high] = [light(a), light(b)].sort((x, y) => x - y); return (high + .05) / (low + .05); };
  const shell = document.querySelector('.yy-shell'), ground = of(shell ?? document.body, 'backgroundColor');
  return { theme: document.documentElement.dataset.siteTheme ?? 'dark', ground, words: ratio(of(document.querySelector('h1'), 'color'), ground), second: ratio(of(document.querySelector('main p'), 'color'), ground), button: button.getBoundingClientRect().height, wide: document.documentElement.scrollWidth - innerWidth, focus: document.activeElement?.tagName, alert: document.querySelector('[role=alert]')?.innerText };
});
const GROUND = { dark: '0,0,0 9,11,16', light: '243,245,248', mono: '0,0,0', 'mono-white': '255,255,255' };

const failing = (selector, words, framed) => async open => {
  for (const name of Object.keys(LOOKS)) for (const width of [1440, 375]) {
    const page = await open('/glossary', { look: name, width }), where = `${name} ${width}`; await page.waitForSelector(selector, SLOW);
    if (name === 'mono-white' && !await page.evaluate(() => document.documentElement.dataset.monoGround)) { await page.context().close(); continue; }
    await breakPart(page, selector); await page.getByRole('heading', { name: words }).waitFor(SLOW); await pause(200); const found = await look(page);
    assert.equal(await page.locator('.yy-tabs a').count(), framed ? 7 : 0, `${where}: the menu`); assert.equal(await page.locator('h1').count(), 1, where);
    assert.equal(found.theme, name.replace('-white', ''), where); assert.ok(GROUND[name].split(' ').includes(String(found.ground)), `${where}: the page is ${found.ground}.`);
    assert.ok(found.words >= 7 && found.second >= 4.5, `${where}: ${JSON.stringify(found)}`); assert.equal(found.focus, 'H1', `${where}: the focus`); assert.match(found.alert, /Try again/); assert.ok(found.button >= 44 && found.wide <= 0, `${where}: ${JSON.stringify(found)}`);
    assert.equal(await page.locator('main a[href="/"]').innerText(), 'Home');
    if (width === 375) { await page.getByRole('button', { name: 'Try again' }).click(); await page.waitForSelector(selector, SLOW); assert.equal(await page.getByRole('heading', { name: words }).count(), 0, `${where}: Try again`); assert.equal((await page.evaluate(() => document.documentElement.dataset.siteTheme ?? 'dark')), found.theme, `${where}: the theme after Try again`); }
    await page.context().close();
  }
};
await run({
  'A part of a page fails: the frame stays, and Try again draws the page once more': failing('main input', 'This Page Stopped Working', true),
  'The frame itself fails: a page of its own in the same look': failing('.yy-bar', 'YinYang EQ Stopped Working', false),
  'A script file is missing: Try again brings the page back once the file is there': async open => {
    for (const [file, words] of [['listen-chooser', 'This Page Stopped Working'], ['site-chrome', 'YinYang EQ Stopped Working']]) {
      const page = await open('/version'); let missing = true, asked = 0;
      await page.route(url => url.pathname.includes(file) && !url.pathname.endsWith('.css'), route => { asked++; return missing ? route.fulfill({ status: 404, body: '' }) : route.continue(); });
      await page.goto(origin + '/listen', { waitUntil: 'commit' });
      await page.getByRole('heading', { name: words }).waitFor(SLOW).catch(() => assert.fail(`${file}: no error page after ${asked} requests that failed`));
      await page.evaluate(() => document.getElementById('__vinext_dev_error_overlay_root')?.remove()); missing = false; await page.getByRole('button', { name: 'Try again' }).click(); await page.getByRole('heading', { name: words }).waitFor({ state: 'detached', ...SLOW }); await page.waitForSelector('.yy-bar', SLOW); await page.waitForSelector('.yy-mode-art', { state: 'attached', ...SLOW });
    }
  },
  'It fails inside another site: that page keeps its focus and its place': async open => {
    const page = await open('/version'); await page.route('**/another-site', route => route.fulfill({ contentType: 'text/html', body: '<input autofocus><p style="height:200vh"></p><iframe src="/glossary" width="600" height="600"></iframe>' }));
    for (const [selector, words] of [['main input', 'This Page Stopped Working'], ['.yy-bar', 'YinYang EQ Stopped Working']]) {
      await page.goto(origin + '/another-site'); const inner = await (await page.waitForSelector('iframe')).contentFrame(); await inner.waitForSelector(selector, { state: 'attached', ...SLOW }); await inner.waitForFunction(selector => Object.keys(document.querySelector(selector)).some(key => key.startsWith('__react')), selector, SLOW);
      await page.focus('input'); await breakPart(inner, selector); await inner.getByRole('heading', { name: words }).waitFor({ state: 'attached', ...SLOW }); await pause(200); await page.keyboard.type('abc');
      assert.deepEqual(await page.evaluate(() => [document.activeElement.tagName, document.querySelector('input').value, scrollY]), ['INPUT', 'abc', 0], words);
    }
  },
});
