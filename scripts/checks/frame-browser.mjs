// Shared by the browser checks for the frame around every page and for the themes. browser.mjs says how to start them.
// Names after the command run only the checks that contain them.
import assert from 'node:assert/strict';
import { launch, origin, pause, SLOW } from './browser.mjs';

export { origin, pause, SLOW };

/** The looks a visitor can choose, as they are stored. */
export const LOOKS = { dark: { siteTheme: 'dark' }, light: { siteTheme: 'light' }, mono: { siteTheme: 'mono' }, 'mono-white': { siteTheme: 'mono', monoGround: 'white' } };
const KEY = 'yinyang-display-preferences';

/**
 * Runs the named checks, a few at a time. Each gets `open(path, options)`, which returns a page of its own visitor:
 * width, height, look (a key of LOOKS, or none for a first visit), scheme (the browser's own light or dark), text (the
 * browser's text size in px), and any other option of a Playwright context.
 */
export async function run(checks, { atOnce = 3 } = {}) {
  const browser = await launch(), wanted = process.argv.slice(2), all = Object.keys(checks), names = all.filter(name => !wanted.length || wanted.some(part => name.includes(part))), failed = [], left = all.length - names.length;
  assert.ok(names.length, `No check contains ${wanted.join(' or ')}.`);
  const one = async name => {
    const contexts = [], began = Date.now();
    const open = async (path, { width = 1280, height = 800, look, scheme = 'dark', text = 0, preferences, ...rest } = {}) => {
      const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block', ...rest }); contexts.push(context);
      const stored = { ...LOOKS[look], ...preferences };
      if (Object.keys(stored).length) await context.addInitScript(([key, value]) => { if (!sessionStorage.checkStarted) { sessionStorage.checkStarted = '1'; localStorage[key] = value; } }, [KEY, JSON.stringify(stored)]);
      const page = await context.newPage(); page.errors = []; page.on('pageerror', error => page.errors.push(error.message));
      if (text) await (await context.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: text, fixed: text } });
      await page.goto(origin + path, { waitUntil: 'load', timeout: SLOW.timeout * 2 }); await ready(page); return page;
    };
    try { await checks[name](open); console.log(`ok      ${name} (${((Date.now() - began) / 1000).toFixed(1)} s)`); }
    catch (error) { failed.push(name); console.log(`FAILED  ${name}\n        ${String(error.message).split('\n').slice(0, 60).join('\n        ')}`); }
    finally { await Promise.all(contexts.map(context => context.close().catch(() => {}))); }
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, names.length) }, async () => { for (let name = names.shift(); name; name = names.shift()) await one(name); }));
  await browser.close();
  console.log((failed.length ? `${failed.length} failed` : 'All passed') + (left ? `, ${left} not asked for` : '')); process.exitCode = failed.length ? 1 : 0;
}

/** The page's own scripts have taken over: before that a click on a button is lost. */
export const ready = page => page.waitForFunction(() => { const node = document.querySelector('.site-settings-menu summary, main, body > div'); return node && Object.keys(node).some(key => key.startsWith('__react')); }, null, SLOW).catch(() => {});

/** Chooses a look the way Settings does, without loading the page again. */
export async function choose(page, look) {
  await page.evaluate(([key, value]) => { localStorage[key] = JSON.stringify({ ...JSON.parse(localStorage[key] ?? '{}'), monoGround: 'black', ...value }); window.dispatchEvent(new Event(key)); }, [KEY, LOOKS[look]]);
  await page.waitForFunction(theme => (document.documentElement.dataset.siteTheme ?? 'dark') === theme, LOOKS[look].siteTheme, SLOW); await pause(260);
}
