// Uses the frame around every page the way a visitor does, in a real browser, by click and by keyboard: the menus, Settings,
// the theme choice, the phone tab bar, larger browser text, high contrast, print, a wrong address and slow loading.
// frame-browser.mjs says how to start it. Names after the command run only the checks that contain them.
import assert from 'node:assert/strict';
import { LOOKS, SLOW, choose, origin, pause, ready, run } from '../frame-browser.mjs';

const PHONE = { width: 375, height: 667, hasTouch: true };
const summary = page => page.locator('.site-settings-menu > summary').first();
const menuOpen = page => page.evaluate(() => document.querySelector('.site-settings-menu').open);
const theme = page => page.evaluate(() => document.documentElement.dataset.siteTheme ?? 'dark');
const themeIs = (page, wanted) => page.waitForFunction(name => (document.documentElement.dataset.siteTheme ?? 'dark') === name, wanted, { timeout: 5000 }).catch(async () => assert.fail(`The page shows ${await theme(page)} instead of ${wanted}.`));
const stored = page => page.evaluate(() => JSON.parse(localStorage['yinyang-display-preferences'] ?? '{}'));
const focused = page => page.evaluate(() => { const node = document.activeElement; return node === document.body ? 'nothing' : (node.getAttribute('aria-label') ?? node.innerText ?? node.value ?? '').trim() || node.tagName; });
const option = (page, value) => page.locator(`.site-theme-options input[value=${value}]`);
/** What high contrast mode draws: a see-through fill is the color of the page there, whatever its value says. */
const drawn = (page, selector, part = null) => page.locator(selector).evaluateAll((nodes, piece) => nodes.map(node => {
  const sample = document.body.appendChild(document.createElement('i')); sample.style.background = 'Canvas'; const canvas = getComputedStyle(sample).backgroundColor.match(/[\d.]+/g).slice(0, 3).join(); sample.remove();
  const color = text => { const [r, g, b, a = '1'] = text.match(/[\d.]+/g), rgb = [r, g, b].join(); return +a === 0 || rgb === canvas ? 'page' : rgb; }, style = getComputedStyle(node, piece);
  return `fill ${color(style.backgroundColor)}, letters ${color(style.color)}, edge ${style.borderTopStyle === 'none' ? 'none' : color(style.borderTopColor)}, weight ${style.fontWeight}`;
}), part);

await run({
  'Settings: opens by click, closes by Escape with the focus on its button, and by a click beside it': async open => {
    const page = await open('/version'); await summary(page).click(); assert.ok(await menuOpen(page), 'A click opens it.');
    await page.keyboard.press('Tab'); await page.keyboard.press('Escape'); assert.ok(!await menuOpen(page), 'Escape closes it.'); assert.match(await focused(page), /^Settings/);
    await summary(page).click(); await page.mouse.click(300, 500); assert.ok(!await menuOpen(page), 'A click beside it closes it.');
  },
  'Settings: works by keyboard alone and closes when the focus leaves it': async open => {
    const page = await open('/version'); await summary(page).focus(); await page.keyboard.press('Enter'); assert.ok(await menuOpen(page));
    await page.keyboard.press('Tab'); await page.keyboard.press('ArrowRight'); await themeIs(page, await theme(page)); assert.ok((await stored(page)).siteTheme, 'An arrow key chooses the next theme.');
    const seen = []; for (let step = 0; step < 12 && await menuOpen(page); step++) { await page.keyboard.press('Tab'); seen.push(await focused(page)); }
    for (const name of ['Sync & Devices', 'My Data', 'Privacy Notice', 'Help & Hotkeys']) assert.ok(seen.some(text => text.startsWith(name)), `${name} is not reached. Reached: ${seen.join(', ')}`);
    assert.ok(!await menuOpen(page), 'It closes when the focus leaves it.');
  },
  'Settings: everything in it can be reached on a small phone': async open => {
    for (const [path, width, height, text] of [['/you', 320, 420], ['/listen', 320, 568], ['/listen', 667, 375], ['/listen', 320, 568, 32]]) {
      const page = await open(path, { ...PHONE, width, height, text, look: 'mono' }); await summary(page).click(); await page.locator('.site-settings-panel').evaluate(panel => panel.scrollTo(0, panel.scrollHeight)); await pause(150);
      const covered = await page.locator('.site-settings-panel a').last().evaluate(link => { const { left, right, top, bottom } = link.getBoundingClientRect(); return [[left + 4, top + 3], [right - 4, bottom - 3]].map(([x, y]) => document.elementFromPoint(x, y)).filter(node => !link.contains(node)).map(node => node?.closest('a, nav')?.innerText.trim() ?? 'outside the screen'); });
      assert.deepEqual(covered, [], `${path} at ${width} x ${height}: this lies over the last entry`);
    }
  },
  'Settings: shows what is saved while the page is still loading, and can go back to System': async open => {
    const page = await open('/version', { look: 'mono', preferences: { motion: 'reduced' } }), waiting = [], motion = page.locator('.site-motion-option input'); let hold = true;
    await page.route('**/*.js*', route => hold && !route.request().url().includes('theme-init') ? new Promise(done => waiting.push(done)).then(() => route.continue()) : route.continue());
    await page.goto(origin + '/listen', { waitUntil: 'commit' }); await summary(page).click(SLOW); await pause(200); assert.ok(await option(page, 'mono').isChecked(), 'Mono is marked.'); assert.ok(await motion.isChecked(), 'Pause Motion is marked.');
    await option(page, 'system').check({ force: true }); await motion.uncheck({ force: true }); hold = false; for (const go of waiting) go();
    await page.waitForFunction(() => !document.querySelector('.site-settings-menu').hasAttribute('data-early-settings'), null, SLOW); await pause(500);
    const kept = await stored(page); assert.deepEqual([kept.siteTheme, kept.motion], ['system', 'auto']); assert.ok(await option(page, 'system').isChecked()); assert.ok(!await motion.isChecked()); await themeIs(page, 'dark');
  },
  'Keyboard: what has the focus is never behind the top bar, also when going back': async open => {
    for (const [path, width, height] of [['/version', 1280, 700], ['/curve-credits', 812, 375], ['/glossary', 1280, 700]]) {
      const page = await open(path, { width, height }); await page.evaluate(() => { const all = [...document.querySelectorAll('main :is(a[href],button,summary,input)')].filter(node => node.getClientRects().length && !node.disabled); all[Math.min(all.length - 1, 40)].focus(); });
      for (let step = 0; step < 25; step++) {
        await page.keyboard.press('Shift+Tab'); await pause(20);
        const hidden = await page.evaluate(() => { const node = document.activeElement, bar = document.querySelector('.site-topbar, .yy-bar').getBoundingClientRect(), box = node.getBoundingClientRect(); return node.closest('main') && box.top >= 0 - box.height && box.bottom <= bar.bottom + 1 ? node.innerText.slice(0, 40) || node.tagName : ''; });
        assert.equal(hidden, '', `${path} at ${width}: this is behind the bar`);
      }
    }
  },
  'Settings: what is chosen while the page is still loading stays chosen': async open => {
    const page = await open('/version'), waiting = []; let hold = true; await page.evaluate(() => { localStorage['yinyang-update-seen'] = '1'; });
    await page.route('**/*.js*', route => hold && !route.request().url().includes('theme-init') ? new Promise(done => waiting.push(done)).then(() => route.continue()) : route.continue());
    await page.goto(origin + '/listen', { waitUntil: 'commit' }); await summary(page).click(SLOW); await option(page, 'light').check({ force: true }); await page.locator('.site-motion-option input').check({ force: true }); await themeIs(page, 'light');
    hold = false; for (const go of waiting) go(); await page.waitForFunction(() => !document.querySelector('.site-settings-menu').hasAttribute('data-early-settings'), null, SLOW); await pause(500);
    assert.ok(await menuOpen(page), 'It stays open.'); assert.ok(await option(page, 'light').isChecked()); assert.ok(await page.locator('.site-motion-option input').isChecked()); assert.equal(await theme(page), 'light');
    const { siteTheme, motion } = await stored(page); assert.deepEqual([siteTheme, motion], ['light', 'reduced']); assert.equal(await page.evaluate(() => localStorage['yinyang-update-seen']), '1', 'The new update still counts as unread.');
  },

  'Theme: every choice shows at once, stays after a reload and reaches another open page': async open => {
    const page = await open('/version'), other = await page.context().newPage(); await other.goto(origin + '/share-shootout', { waitUntil: 'load' }); await other.waitForSelector('.site-settings-menu', SLOW); await pause(500);
    for (const value of ['light', 'mono', 'dark']) {
      await summary(page).click(); await option(page, value).check({ force: true }); await themeIs(page, value); await themeIs(other, value); await page.keyboard.press('Escape');
      await page.reload({ waitUntil: 'commit' }); await page.waitForSelector('.yy-bar', SLOW); assert.equal(await theme(page), value, 'After a reload the first paint has the theme.'); await ready(page); await pause(300);
    }
  },
  'Theme: Mono offers a black or a white background, and only Mono does': async open => {
    const page = await open('/version'), other = await page.context().newPage(), ground = tab => tab.evaluate(() => getComputedStyle(document.body).backgroundColor), choice = page.getByRole('group', { name: 'Background' }); await other.goto(origin + '/share-shootout', { waitUntil: 'load' }); await other.waitForSelector('.site-settings-menu', SLOW);
    await summary(page).click(); for (const value of ['light', 'dark']) { await option(page, value).check({ force: true }); assert.equal(await choice.count(), 0, `${value} has no such choice.`); }
    await option(page, 'mono').check({ force: true }); await choice.waitFor(); assert.equal(await ground(page), 'rgb(0, 0, 0)', 'Black is the first choice.');
    await page.keyboard.press('Tab'); await page.keyboard.press('ArrowRight'); await page.waitForFunction(() => document.documentElement.dataset.monoGround === 'white', null, SLOW); assert.equal((await stored(page)).monoGround, 'white', 'It can be chosen by keyboard and is saved.');
    await other.waitForFunction(() => document.documentElement.dataset.monoGround === 'white', null, SLOW); for (const tab of [page, other]) assert.equal(await ground(tab), 'rgb(255, 255, 255)');
    await page.reload({ waitUntil: 'commit' }); await page.waitForSelector('.yy-bar', SLOW); assert.equal(await ground(page), 'rgb(255, 255, 255)', 'After a reload the first paint is white.'); await ready(page); await pause(300);
    await summary(page).click(); await option(page, 'dark').check({ force: true }); await pause(300); assert.equal(await ground(page), 'rgb(9, 11, 16)', 'Dark is not touched by it.');
    await option(page, 'mono').check({ force: true }); await pause(300); assert.equal(await ground(page), 'rgb(255, 255, 255)', 'Mono remembers it.');
    assert.match(await page.locator('img[src^="/brand-mark.svg"]').first().evaluate(node => getComputedStyle(node).backgroundImage), /stroke='%23000'/, 'The logo has a black edge on white.');
  },
  'Theme: System follows the browser, also on a page that stands alone': async open => {
    for (const path of ['/version', '/share-shootout']) {
      const page = await open(path, { scheme: 'light' }); await themeIs(page, 'light'); await pause(400); await page.emulateMedia({ colorScheme: 'dark' }); await themeIs(page, 'dark');
    }
  },
  'Theme: the color of the phone browser bar follows the choice': async open => {
    const page = await open('/version', { look: 'light' }), color = () => page.evaluate(() => [...document.querySelectorAll('meta[name=theme-color]')].map(node => node.content));
    const light = await color(); assert.equal(light.length, 1, `Found ${light.length} colors.`); await choose(page, 'dark'); assert.notDeepEqual(await color(), light); assert.equal((await color()).length, 1);
  },
  'Pause Motion: set before the first paint, on every kind of page': async open => {
    for (const path of ['/', '/share-shootout']) {
      const page = await open(path, { preferences: { motion: 'reduced' }, reducedMotion: 'no-preference' });
      await page.context().addInitScript(() => new MutationObserver((_, watcher) => { if (document.body) { window.motionAtBody = document.documentElement.dataset.motion ?? 'none'; watcher.disconnect(); } }).observe(document, { childList: true, subtree: true }));
      await page.reload({ waitUntil: 'load' }); assert.equal(await page.evaluate(() => window.motionAtBody), 'reduced', `${path} starts its animations first.`);
    }
  },

  'Menu: every section and page link leads somewhere and is marked there': async open => {
    const page = await open('/version'), tabs = await page.$$eval('.yy-brand, .yy-tabs a', nodes => nodes.map(node => node.getAttribute('href'))), visited = new Set(); assert.equal(tabs.length, 7);
    for (const tab of tabs) {
      await page.goto(origin + tab, { waitUntil: 'load' }); await page.waitForSelector('.yy-brand[aria-current=page], .yy-tabs a[aria-current=page]', SLOW);
      for (const href of await page.$$eval('.yy-subnav a', nodes => nodes.map(node => node.getAttribute('href')))) if (!visited.has(href)) {
        visited.add(href); const answer = await page.goto(origin + href, { waitUntil: 'load' }); assert.ok(answer.ok(), `${href} answers ${answer.status()}.`);
        await page.waitForFunction(() => document.querySelectorAll('.yy-subnav a[aria-current=page]').length === 1, null, SLOW).catch(() => assert.fail(`${href} is not marked in its row.`));
      }
    }
    for (const path of ['/glossary/eq-fitting', '/shootout?tab=music']) { await page.goto(origin + path, { waitUntil: 'load' }); await page.waitForFunction(() => document.querySelectorAll('.yy-subnav a[aria-current=page]').length === 1, null, SLOW).catch(() => assert.fail(`${path} marks no page in its row.`)); }
  },
  'Menu: the first drawing marks the right section, and nothing jumps': async open => {
    const page = await open('/shootout?tab=rankings'), html = await (await fetch(origin + '/shootout?tab=rankings')).text();
    assert.doesNotMatch(html.match(/<nav class="yy-tabs"[\s\S]*?<\/nav>/)[0], /aria-current="page"[^>]*data-tab="listen"|data-tab="listen"[^>]*aria-current="page"/, 'The served page marks Compare first.');
    await page.waitForFunction(() => document.querySelector('.yy-tabs a[data-tab=library]')?.ariaCurrent === 'page', null, SLOW);
  },
  'Menu: a tab that has the focus while the page is still loading keeps it': async open => {
    const page = await open('/version');
    // The first menu the browser draws gets the focus at once, before any script of the page has run.
    await page.context().addInitScript(() => new MutationObserver((_, watcher) => { const tab = document.querySelector('.yy-tabs a[data-tab=you]'); if (tab) { watcher.disconnect(); tab.focus(); window.firstTab = tab; } }).observe(document, { childList: true, subtree: true }));
    for (const path of ['/privacy', '/you', '/shootout?tab=rankings', '/wallpapers']) {
      await page.goto(origin + path, { waitUntil: 'load' }); await ready(page); await pause(700);
      assert.ok(await page.evaluate(() => window.firstTab.isConnected && document.activeElement === window.firstTab), `On ${path} the menu is drawn again and the focus is lost.`);
    }
  },
  'Skip link: the first stop, and it leads to the page': async open => {
    const page = await open('/privacy'); await page.keyboard.press('Tab'); assert.match(await focused(page), /skip/i); await page.keyboard.press('Enter'); await pause(200);
    await page.keyboard.press('Tab'); assert.ok(await page.evaluate(() => document.querySelector('#alpha-content').contains(document.activeElement)), 'The next stop lies in the page.');
  },

  'Phone tabs: all seven inside the screen, also with larger browser text': async open => {
    for (const text of [16, 24, 32]) for (const width of [206, 320, 375]) {
      const page = await open('/you', { ...PHONE, width, text });
      const tabs = await page.$$eval('.yy-tabbar a', nodes => nodes.map(node => { const box = node.getBoundingClientRect(), label = node.querySelector('span'), range = document.createRange(); range.selectNodeContents(label); const words = range.getBoundingClientRect(); return { name: node.innerText.trim() || node.textContent.trim(), left: box.left, right: box.right, over: label.offsetWidth > 2 ? Math.max(0, words.width - box.width) : 0 }; }));
      assert.equal(tabs.length, 7); const outside = tabs.filter(tab => tab.left < -.5 || tab.right > width + .5 || tab.over > 1.5);
      assert.deepEqual(outside, [], `${width} px with ${text} px text`); await page.context().close();
    }
  },
  'Phone tabs: never cover what has the focus': async open => {
    for (const path of ['/privacy', '/community-preferences', '/you']) {
      const page = await open(path, PHONE), covered = [];
      for (let step = 0; step < 60; step++) {
        await page.keyboard.press('Tab'); await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        const hidden = await page.evaluate(() => { const node = document.activeElement, bar = document.querySelector('.yy-tabbar').getBoundingClientRect(); if (node === document.body || node.closest('.yy-tabbar, .yy-bar, .alpha-skip')) return null; const box = node.getBoundingClientRect(); return box.height && box.top >= bar.top ? (node.innerText || node.ariaLabel || node.tagName).trim().slice(0, 40) : null; });
        if (hidden) covered.push(hidden);
      }
      assert.deepEqual(covered, [], `${path}: behind the tab bar`);
    }
  },
  'Phone tabs: the page behind them cannot be read through them': async open => {
    for (const name of ['dark', 'light', 'mono']) {
      const page = await open('/privacy', { ...PHONE, look: name }), style = await page.locator('.yy-tabbar').evaluate(node => { const { backgroundColor, backdropFilter } = getComputedStyle(node); return { backgroundColor, backdropFilter }; });
      assert.ok(!/,\s*0?\.\d+\)|\/\s*0?\.\d+\)/.test(style.backgroundColor) || style.backdropFilter !== 'none', `${name}: ${JSON.stringify(style)}`);
    }
  },

  // The editing server writes its styles into the page itself, so only a packaged build says something here.
  'Loading: the styles of the site come before those of a page, which may change them': async open => {
    for (const path of ['/curve-credits', '/music-library', '/graph-viewer', '/shootout?tab=music', '/account-sync', '/version']) {
      const page = await open(path), files = await page.evaluate(() => [...document.querySelectorAll('link[rel=stylesheet]')].map(link => link.href.split('/').pop().split('.')[0])); await page.context().close();
      if (!files.includes('layout')) continue;
      assert.equal(files[0], 'layout', `${path} loads ${files.join(', ')}.`);
    }
  },
  // The editing server changes its style files while a page starts, so only a packaged build says something here.
  'Loading: the page does not jump': async open => {
    for (const path of ['/wallpapers', '/preference-tuning/guided', '/preference-tuning', '/shootout?tab=rankings']) for (const width of [375, 1440]) {
      const page = await open('/version', { width, height: width < 700 ? 812 : 900 });
      await page.context().addInitScript(() => { window.shift = 0; new PerformanceObserver(list => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.shift += entry.value; }).observe({ type: 'layout-shift', buffered: true }); });
      // Slowed down like a phone: a fast computer skips what stands there while the page loads.
      await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await page.goto(origin + path, { waitUntil: 'load' }); await pause(2500); const shift = await page.evaluate(() => window.shift);
      assert.ok(shift <= .1, `${path} at ${width} px moves by ${shift.toFixed(3)}; good is .1 or less.`); await page.context().close();
    }
  },
  'High contrast: what is chosen, on or unavailable looks different': async open => {
    const page = await open('/preference-tuning/quick', { forcedColors: 'active' }); await page.waitForSelector('.yy-subnav a[aria-current=page]', SLOW); await summary(page).click();
    await page.evaluate(() => {
      const box = document.createElement('div'); box.id = 'kit'; document.querySelector('.yy-shell').append(box);
      box.innerHTML = '<div class="yy-segmented"><button aria-pressed="true">On</button><button aria-pressed="false">Off</button></div><button class="yy-switch" role="switch" aria-checked="true" aria-label="On"></button><button class="yy-switch" role="switch" aria-checked="false" aria-label="Off"></button><button class="yy-tile" data-tone="a" aria-pressed="true">On</button><button class="yy-tile" data-tone="b" aria-pressed="false">Off</button><button class="yy-button" aria-pressed="true">On</button><button class="yy-button" aria-pressed="false">Off</button>';
      if (getComputedStyle(box.querySelector('.yy-switch')).borderRadius === '0px') throw new Error('The shared controls have no styles on this page.');
    });
    for (const [what, on, off] of [['section', '.yy-tabs a[aria-current=page]', '.yy-tabs a:not([aria-current])'], ['page', '.yy-subnav a[aria-current=page]', '.yy-subnav a:not([aria-current])'], ['theme', '.site-theme-options label:has(:checked)', '.site-theme-options label:not(:has(:checked))'],
      ['choice', '#kit .yy-segmented [aria-pressed=true]', '#kit .yy-segmented [aria-pressed=false]'], ['tile', '#kit .yy-tile[aria-pressed=true]', '#kit .yy-tile[aria-pressed=false]'], ['button', '#kit .yy-button[aria-pressed=true]', '#kit .yy-button[aria-pressed=false]']]) {
      const [a] = await drawn(page, on), [b] = await drawn(page, off); assert.notEqual(a.replace(/, weight.*/, ''), b.replace(/, weight.*/, ''), `The chosen ${what} looks like the others: ${a}`);
    }
    const [on] = await drawn(page, '#kit .yy-switch[aria-checked=true]'), [off] = await drawn(page, '#kit .yy-switch[aria-checked=false]'), [knob] = await drawn(page, '#kit .yy-switch[aria-checked=false]', '::after');
    assert.notEqual(on, off, 'A switch looks the same on and off.'); assert.doesNotMatch(knob, /^fill page/, 'The knob of a switch cannot be seen.');
  },
  'Print: black on white, without the menus, in every look': async open => {
    for (const name of Object.keys(LOOKS)) {
      const page = await open('/glossary/iem-measurement', { look: name }); await page.emulateMedia({ media: 'print' }); await pause(300);
      const found = await page.evaluate(() => {
        const shown = selector => [...document.querySelectorAll(selector)].filter(node => node.checkVisibility()).length, light = color => { const [r, g, b] = color.match(/[\d.]+/g).map(Number); return (r + g + b) / 3; };
        const words = [...document.querySelectorAll('main p, main li, main h1, main h2, main td')].filter(node => node.checkVisibility() && node.textContent.trim());
        return { menus: shown('.yy-bar, .yy-tabbar, .alpha-skip, .site-data-footer'), pale: words.filter(node => light(getComputedStyle(node).color) > 60).length, words: words.length, filter: getComputedStyle(document.documentElement).filter };
      });
      assert.ok(found.words > 50); assert.deepEqual({ menus: found.menus, pale: found.pale, filter: found.filter }, { menus: 0, pale: 0, filter: 'none' }, name);
    }
  },
  'A wrong address: its own title, the frame and a way on': async open => {
    const page = await open('/there-is-no-such-page'); assert.match(await page.title(), /not found/i); assert.equal(await page.locator('.yy-brand, .yy-tabs a').count(), 7); assert.ok(await page.locator('main a[href="/"], main a').count(), 'There is a link to go on.');
    assert.match(await page.locator('meta[name=robots]').first().getAttribute('content'), /noindex/);
  },
  'Pages of the frame: no script error, one heading, a visible focus': async open => {
    for (const path of ['/', '/version', '/shortcuts', '/you', '/there-is-no-such-page']) {
      const page = await open(path); await page.waitForSelector('h1', SLOW); assert.equal(await page.locator('h1').count(), 1, path); const unseen = [];
      for (let step = 0; step < 25; step++) {
        await page.keyboard.press('Tab');
        const name = await page.evaluate(() => { const node = document.activeElement; if (node === document.body) return null; const parts = [node, node.closest('label'), node.parentElement].filter(Boolean).map(item => getComputedStyle(item)); return parts.some(style => style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) || style.boxShadow !== 'none') ? null : (node.innerText || node.ariaLabel || node.tagName).trim().slice(0, 40); });
        if (name) unseen.push(name);
      }
      assert.deepEqual(unseen, [], `${path}: focus that cannot be seen`); assert.deepEqual(page.errors, [], path);
    }
  },
});
