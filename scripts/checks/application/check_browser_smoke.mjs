// Opens every main page in a real browser, in each look, wide and on a phone: the right heading, no error, nothing missing,
// no sideways scrolling, and a visible mark on whatever the keyboard reaches. Then it uses the menu, turns on
// Community sharing, and reads finished Community checks.
// ../browser.mjs says how to start it.
// Words after the command keep only the pages and flows that contain them, for example "glossary" or "menu".
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launch, origin } from '../browser.mjs';

const SLOW = { timeout: 30_000 };
const PREFERENCES = 'yinyang-display-preferences';
const AGREEMENT = readFileSync('site/lib/vote-data-notice.ts', 'utf8').match(/VOTE_DATA_NOTICE_VERSION\s*=\s*"([^"]+)"/)[1];

const PAGES = {
  '/': /Hear the difference/,
  '/listen': /./,
  '/eq-compare': /./,
  '/preference-tuning/quick': /./,
  '/preference-tuning/guided': /./,
  '/preference-tuning': /./,
  '/ear-tuning': /./,
  '/graph-viewer': /Graph/,
  '/music-library': /Music/,
  '/shootout?tab=rankings': /Leaderboards/,
  '/community-preferences': /Community Preferences/,
  '/curve-credits': /Credits/,
  '/curve-credits?view=music': /Credits/,
  '/glossary': /Glossary/,
  '/glossary/audio-facts': /Audio Fact Checks/,
  '/glossary/eq-fitting': /./,
  '/glossary/iem-measurement': /IEM Measurement/,
  '/glossary/methodology': /Methodology/,
  '/wallpapers': /Wallpapers/,
  '/android': /Android/,
  '/android/trailer': /Companion/,
  '/you': /My Collection/,
  '/my-data': /My Data/,
  '/account-sync': /Sync & Devices/,
  '/sync-recovery': /Recover Your Sync Account/,
  '/companion-link': /Companion/,
  '/test-history': /Test History/,
  '/participation?review=1': /Participation/, // without it, a listener who has agreed is sent on
  '/share-shootout': /./,
  '/shortcuts': /./,
  '/version': /Version/,
  '/about': /About/,
  '/privacy': /Privacy Notice/,
  '/terms': /Terms of Use/,
  '/software-licenses': /Software Licenses/,
  '/miscellaneous': /Miscellaneous/,
};
const VISITS = [
  { name: 'Dark', theme: 'dark', width: 1280 },
  { name: 'Light on a phone', theme: 'light', width: 375 },
  { name: 'Mono', theme: 'mono', width: 1280 },
  { name: 'white Mono on a phone', theme: 'mono', width: 375, ground: 'white' },
];
const STOPS = 14;
// Made from the recordings and the wallpapers, which a copy of the repository does not have.
const MADE_ELSEWHERE = /^\/(sample-assets|wallpapers)\//;

/** One visitor for each look, so the pages share what the browser has already loaded. */
async function visitor(browser, { theme, width, ground = 'black' }) {
  const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [PREFERENCES, JSON.stringify({ siteTheme: theme, monoGround: ground })]);
  return context;
}
/** Opens a page in a new tab and collects what goes wrong on it. */
async function open(context, path) {
  const page = await context.newPage();
  page.problems = [];
  page.on('pageerror', error => page.problems.push('error: ' + error.message.slice(0, 200)));
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) page.problems.push('console: ' + message.text().slice(0, 200));
  });
  page.on('response', answer => {
    const own = answer.url().startsWith(origin), kind = answer.request().resourceType();
    if (kind === 'image' && MADE_ELSEWHERE.test(new URL(answer.url()).pathname)) return;
    if (own && answer.status() >= 400 && ['document', 'script', 'stylesheet', 'font', 'image'].includes(kind)) page.problems.push(`${answer.status()} ${kind} ${answer.url().slice(origin.length)}`);
  });
  await page.goto(origin + path, { waitUntil: 'load', timeout: SLOW.timeout });
  // Before the page's own scripts have taken over, a click or a key does nothing.
  await page.waitForFunction(() => {
    const node = document.querySelector('.site-settings-menu summary, main, body > div');
    return node && Object.keys(node).some(key => key.startsWith('__react'));
  }, null, SLOW);
  return page;
}
const headings = page => page.locator('h1').evaluateAll(nodes => nodes.filter(node => node.checkVisibility()).map(node => node.innerText.trim()));
/** Waits for a heading that fits: some pages show it only after their data has loaded. */
async function heading(page, wanted) {
  await page.waitForFunction(({ source, flags }) => [...document.querySelectorAll('h1')].some(node => node.checkVisibility() && new RegExp(source, flags).test(node.innerText)),
    { source: wanted.source, flags: wanted.flags }, SLOW).catch(async () => assert.fail(`shows the heading "${(await headings(page)).join('", "') || 'none'}"`));
  assert.equal((await headings(page)).length, 1, 'has one main heading');
}

/** Presses Tab and names every stop that looks the same with and without the focus. */
async function unmarked(page) {
  const found = [];
  for (let step = 0; step < STOPS; step++) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const node = document.activeElement;
      if (!node || node === document.body) return null;
      if (node.tagName === 'VIDEO') return { same: false }; // the browser marks its own buttons inside
      const look = () => [node, node.parentElement, node.closest('label')].filter(Boolean).map(part => ['', '::before', '::after'].map(piece => {
        const style = getComputedStyle(part, piece || null);
        return [style.outlineStyle === 'none' ? '' : style.outlineWidth + style.outlineColor, style.boxShadow, style.borderColor, style.backgroundColor, style.textDecorationLine].join();
      }).join()).join();
      const focused = look();
      node.blur();
      const plain = look();
      node.focus({ preventScroll: true, focusVisible: true });
      return { same: focused === plain, name: (node.getAttribute('aria-label') ?? node.innerText ?? '').trim().slice(0, 40) || node.tagName.toLowerCase() };
    });
    if (!stop) break;
    if (stop.same) found.push(stop.name);
  }
  return found;
}

async function visit(context, path, look) {
  const page = await open(context, path);
  try {
    await heading(page, PAGES[path]);
    const theme = await page.evaluate(() => document.documentElement.dataset.siteTheme ?? 'dark');
    assert.equal(theme, look.theme, 'shows the chosen look');
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(extra <= 1, `is ${extra} px wider than the screen`);
    // A question over the page is closed first. The data choices are such a box themselves, and closing them leaves the page.
    if (!path.startsWith('/participation') && await page.locator('dialog[open], [role=dialog]').count()) await page.keyboard.press('Escape');
    assert.deepEqual(await unmarked(page), [], 'marks every stop of the keyboard');
    assert.deepEqual(page.problems, [], 'has no error');
  } finally { await page.close(); }
}

/** Every section of the menu opens its page, and Back returns. */
async function menu(context) {
  const page = await open(context, '/version');
  const shows = async (path, why) => {
    await page.waitForURL(url => url.pathname === path, SLOW).catch(() => assert.fail(why));
    await heading(page, PAGES[path] ?? /./);
  };
  const tabs = await page.locator('.yy-tabs a').evaluateAll(nodes => nodes.map(node => ({ href: node.getAttribute('href'), label: node.innerText.trim() })));
  assert.ok(tabs.length >= 6, 'The menu has its sections');
  for (const { href, label } of tabs) {
    await page.locator(`.yy-tabs a[href="${href}"]`).click();
    await shows(new URL(href, origin).pathname, `${label} does not open its page`);
  }
  await page.goBack();
  await shows(new URL(tabs.at(-2).href, origin).pathname, 'Back does not return');
  assert.deepEqual(page.problems, [], 'The menu causes no error');
  await page.close();
}

/** Community sharing with made-up answers: nothing reaches the preview's own database. */
async function community(context) {
  const page = await open(context, '/about'), sent = [];
  let enabled = false;
  const picks = [
    { ordinal: 0, a: 'Curve One', b: 'Curve Two', result: 'b' }, { ordinal: 1, a: 'Curve Three', b: 'Curve Four', result: 'a' },
    { ordinal: 2, a: 'Curve Five', b: 'Curve Six', result: 'tie' }, { ordinal: 3, a: 'Curve Seven', b: 'Curve Eight', result: 'skip' },
  ];
  await page.evaluate(() => {
    localStorage.setItem('target-lab-measurements', JSON.stringify([{ id: 'made-up', name: 'Made-up headphones', type: 'oe', rig: 'Test rig', points: [[20, 0], [20000, 0]] }]));
    localStorage.setItem('target-lab-active-measurement', 'made-up');
  });
  await page.route('**/api/my-data?view=choices', route => route.fulfill({ json: { submissionsEnabled: true, agreementVersion: AGREEMENT, communityEnabled: enabled, historicalStudies: [] } }));
  await page.route('**/api/personal-research', route => route.fulfill({ json: { enabled: false, token: null } }));
  await page.route('**/api/community-preferences/personal', route => {
    if (route.request().method() === 'PATCH') { const body = route.request().postDataJSON(); sent.push(body); enabled = body.enabled === true; }
    return route.fulfill({ json: { enabled, token: null, protectedAccount: false } });
  });
  await page.route('**/api/community-preferences/reference?*', route => route.fulfill({ json: { block: 'made-up', complete: true, answered: 4, rounds: 4, picks } }));
  await page.goto(origin + '/community-preferences', { waitUntil: 'load' });
  const turnOn = page.getByRole('button', { name: 'Turn on Personal Test Results' });
  await turnOn.waitFor(SLOW);
  assert.deepEqual(sent, [], 'Opening the page changes nothing');
  await turnOn.click();
  await turnOn.waitFor({ state: 'detached', ...SLOW });
  assert.equal(sent.length, 1, 'One press sends one change');
  assert.equal(sent[0].enabled, true, 'The press turns sharing on');
  assert.equal(sent[0].acknowledged, true, 'and says that the listener agreed');
  await page.locator('.community-pick-list li').first().waitFor(SLOW);
  assert.deepEqual(await page.locator('.community-pick-list span').allInnerTexts(),
    ['You picked Curve Two', 'You picked Curve Three', 'Unsure / Tie', 'Skipped'], 'Each pick names the curve that was chosen');
  assert.deepEqual(page.problems, [], 'has no error');
  await page.close();
}

const browser = await launch();
const words = process.argv.slice(2), wanted = name => !words.length || words.some(word => name.includes(word));
const paths = Object.keys(PAGES).filter(wanted), flows = { 'the menu': menu, 'community sharing': community };
const chosen = Object.keys(flows).filter(wanted);
assert.ok(paths.length + chosen.length, `Nothing here is called ${words.join(' or ')}`);
let visits = 0, failures = 0;
async function attempt(name, work) {
  visits++;
  try { await work(); }
  catch (error) { failures++; console.log(`FAILED  ${name}\n        ${error.message.split('\n').slice(0, 14).join('\n        ')}`); }
}
/** Each flow has a visitor of its own, so what it saves in the browser reaches no other page. */
async function flow(name) {
  const context = await visitor(browser, VISITS[0]);
  await attempt(name, () => flows[name](context));
  await context.close();
}
await Promise.all([...chosen.map(flow), ...VISITS.map(async look => {
  const context = await visitor(browser, look);
  for (const path of paths) await attempt(`${path} in ${look.name}`, () => visit(context, path, look));
  await context.close();
})]);
await browser.close();
const covered = [paths.length && `${paths.length} pages in ${VISITS.length} looks`, ...chosen].filter(Boolean).join(', ');
console.log(failures ? `${failures} of ${visits} visits failed` : `${visits} visits passed: ${covered}.`);
process.exitCode = failures ? 1 : 0;
