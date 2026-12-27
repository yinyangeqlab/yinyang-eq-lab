// Starts the muted Chromium that every browser check uses, on a local preview.
//   BROWSER_CHECK_ORIGIN      the local preview, http://127.0.0.1:PORT
//   BROWSER_CHECK_PLAYWRIGHT  path of Playwright's index.mjs, if the project has none
//   BROWSER_CHECK_CHROMIUM    path of the browser, if Playwright has none of its own
//   BROWSER_CHECK_WAIT        seconds a step may take, 20 if not set
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export const origin = process.env.BROWSER_CHECK_ORIGIN || 'http://127.0.0.1:5173';
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/, 'The browser checks open a local preview only.');
/** How long a step may take. A busy computer or a first compile may need more. */
export const SLOW = { timeout: 1000 * (process.env.BROWSER_CHECK_WAIT || 20) };
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Without Playwright, Chromium or a running preview nothing is tested, and the check fails and says so. */
export async function launch(...args) {
  const { BROWSER_CHECK_PLAYWRIGHT: playwright, BROWSER_CHECK_CHROMIUM: executablePath } = process.env;
  const stop = reason => { console.error(`Nothing was tested: ${reason}`); process.exit(1); };
  const { chromium } = await import(playwright ? pathToFileURL(playwright).href : 'playwright').catch(() => stop('Playwright was not found. Set BROWSER_CHECK_PLAYWRIGHT.'));
  await fetch(origin).catch(() => stop(`no preview answers on ${origin}. Set BROWSER_CHECK_ORIGIN.`));
  return chromium.launch({ executablePath, args: ['--mute-audio', ...args] }).catch(() => stop('Chromium was not found. Set BROWSER_CHECK_CHROMIUM.'));
}
