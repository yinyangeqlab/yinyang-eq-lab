// What surrounds a Blind or Open round, in a real browser and by keyboard: a visit to the other test, results, the pause, a change
// of headphones, and answers that fail or come late. The names of a pair must stay hidden until its vote in all of them.
// listening-browser.mjs says how to start it. Names after the command run only the checks that contain them.
import assert from 'node:assert/strict';
import { SLOW, focused, mentions, pause, press, run, said } from '../listening-browser.mjs';

// A pair the page draws itself could come from curves on another site. Small draws keep to the made-up ones, which come first.
// `__ahead` moves the clock of the page, in minutes.
const init = () => { const draw = Math.random, now = Date.now.bind(Date); Math.random = () => .0005 * draw(); window.__ahead = 0; Date.now = () => now() + 60_000 * window.__ahead; };
const four = { init, shapes: ['Bass', 'Presence', 'Warm', 'Deep'] };
const ready = page => page.waitForFunction(() => { const area = document.querySelector('.yy-play-area'); return area && !area.hidden && document.querySelector('.yy-tile:not(:disabled)'); }, null, SLOW);
const words = page => page.evaluate(() => document.querySelector('main').innerText.replace(/\s+/g, ' '));
const button = (page, name) => page.getByRole('button', { name, exact: true });
const heading = (page, name) => page.getByRole('heading', { name }).waitFor(SLOW);
/** The focus arrives, also on a busy computer. */
const focusOn = (page, name) => page.waitForFunction(text => { const node = document.activeElement; return node !== document.body && (node.getAttribute('aria-label') ?? node.innerText ?? '').includes(text); }, name, { timeout: 8000 }).catch(async () => assert.fail(`The focus is on "${await focused(page)}", not on "${name}".`));
const issued = server => server.sent.filter(row => row.call === 'POST /api/trials').length;
const audio = page => page.evaluate(() => { const node = document.querySelector('.yy-deck audio'); return { paused: node.paused, at: node.currentTime }; });
const playing = page => page.waitForFunction(() => { const node = document.querySelector('.yy-deck audio'); return node && !node.paused && node.currentTime > .5; }, null, SLOW);
const rule = page => page.getByRole('switch', { name: 'Require the same passage on both sides' });
const targets = page => Promise.all(['Target A', 'Target B'].map(name => page.getByRole('combobox', { name }).inputValue()));
/** The Blind test this browser keeps, whichever page is open. */
const blindTest = page => page.evaluate(() => { const state = JSON.parse(localStorage['target-lab-page-state']), test = state.testMode === 'open' ? state.otherTest : state; return test && { mode: test.testMode, session: test.sessionId, pair: test.pair, trial: test.trialId }; });
async function vote(page, choice) { await ready(page); await press(page, /^Play both/); await page.waitForFunction(() => { const node = document.querySelector('.yy-ballot button'); return node && !node.disabled; }, null, SLOW); await press(page, choice); await page.waitForFunction(() => [...document.querySelectorAll('main button')].some(node => node.innerText.trim() === 'Next pair' && !node.disabled), null, SLOW); }
async function follow(page, name) { await press(page, page.getByRole('navigation', { name: 'Listening mode' }).getByRole('link', { name, exact: true })); await page.waitForURL(url => url.search.includes(`mode=${name.toLowerCase()}`), SLOW); await page.waitForLoadState(); }
async function blind(open, options = four) { const result = await open('/listen?mode=blind', options); await ready(result.page); return result; }
async function twoVotes(open) { const result = await blind(open); await vote(result.page, 'Prefer A'); await press(result.page, 'Next pair'); await vote(result.page, 'Tie'); return result; }
/** Opens Music > Music From > My Music, which asks before it starts a new test. */
async function askForOwnMusic(page) { await press(page, page.locator('.yy-song')); await press(page, 'My Music'); await heading(page, /Start a new blind test/); }
/** Without a song, the Music sheet of a test with own music opens by itself, and the keyboard is in it. */
async function closeMusic(page) { await ready(page); await page.locator('dialog[open]').waitFor(SLOW); await pause(400); assert.equal(await page.evaluate(() => !!document.activeElement.closest('dialog[open]')), true, 'The Music sheet has the focus.'); await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('dialog[open]'), null, SLOW); await pause(300); }
const free = async page => { await press(page, rule(page)); await page.waitForFunction(() => document.querySelector('[aria-label="Require the same passage on both sides"]').getAttribute('aria-checked') === 'false', null, SLOW); await pause(400); await ready(page); };

await run({
  'Blind: Finish, a new test and other music keep the keyboard in place, and nothing plays behind the question': async open => {
    const { page } = await twoVotes(open); await said(page);
    await press(page, 'Finish and see results'); await focusOn(page, 'Your Results'); assert.ok((await said(page)).some(text => /results are ready/i.test(text)), 'The results are announced.');
    assert.equal(await button(page, 'EQ, downloads, notes').count(), 0, 'Nothing opens an empty sheet.'); await page.keyboard.press('Tab'); assert.equal(await focused(page), 'Try ten blind checks on your own headphones', 'The results come next.');
    await press(page, 'Start a new test'); await focusOn(page, 'Play'); assert.match(await words(page), /This Session 0 votes/);
    await free(page); await press(page, page.locator('.yy-tile[data-tone=a]')); await playing(page);
    await askForOwnMusic(page); await focusOn(page, 'Start a new blind test'); await page.waitForFunction(() => document.querySelector('.yy-deck audio').paused, null, SLOW).catch(() => assert.fail('The music plays on.')); const before = await audio(page); await pause(1200); const after = await audio(page);
    assert.deepEqual(after, before, 'The music waits.'); await page.keyboard.press('Tab'); assert.equal(await focused(page), 'Start');
    await press(page, 'Keep current test'); await focusOn(page, 'Play'); assert.ok(Math.abs((await audio(page)).at - before.at) < .1, 'The song is where it was.');
    await askForOwnMusic(page); await press(page, 'Start'); await closeMusic(page); assert.notEqual(await focused(page), 'nothing');
  },
  'Compare: a start that fails again keeps the focus and says so': async open => {
    const { page, server } = await open('/listen?mode=blind', { ...four, server: { 'listen-session': 500 } }); await button(page, 'Try again').waitFor(SLOW); assert.ok((await said(page)).some(text => /couldn.t confirm/.test(text)), 'The reason is announced.');
    await press(page, 'Try again'); await page.waitForFunction(() => window.__said.some(text => /couldn.t confirm/.test(text)), null, SLOW); assert.equal(await focused(page), 'Try again');
    server['listen-session'] = undefined; await press(page, 'Try again'); await ready(page); await focusOn(page, 'Blind');
  },
  'Blind: an unheard pair, its session and its votes survive a visit to Open and to Personal': async open => {
    const { page, server, names } = await twoVotes(open); await press(page, 'Next pair'); await ready(page); await pause(600); const before = await blindTest(page), asked = issued(server);
    for (const other of ['Open', 'Personal', 'Open']) {
      await follow(page, other); if (other === 'Open') { await ready(page); await press(page, 'Prefer A'); await button(page, 'Next pair').waitFor(SLOW); } await pause(500); assert.deepEqual(await blindTest(page), before, `${other} leaves the Blind test alone.`);
      if (other === 'Personal') await follow(page, 'Blind'); else await page.goBack(SLOW);
      await ready(page); await pause(500); assert.deepEqual(await blindTest(page), before, `Back from ${other}.`); assert.match(await words(page), /This Session 2 votes/);
      assert.deepEqual(await mentions(page, [...names, 'Made Up']), [], 'The names stay hidden.'); assert.equal(await button(page, 'Prefer A').isDisabled(), true, 'The pair has to be heard again.');
    }
    assert.equal(issued(server), asked, 'No other pair was asked for.');
    await press(page, 'Finish and see results'); await heading(page, 'Your Results'); await follow(page, 'Open'); await ready(page); await follow(page, 'Blind'); await heading(page, 'Your Results'); assert.match(await words(page), /2 votes · \d targets/, 'The results are still there.');
  },
  'Blind: a test with own music survives a visit to Personal and to Open': async open => {
    const { page } = await blind(open); await askForOwnMusic(page); await press(page, 'Start'); await closeMusic(page); const before = await blindTest(page); assert.equal(before.mode, 'bring');
    for (const other of ['Personal', 'Open']) { await follow(page, other); await pause(1500); await follow(page, 'Blind'); await closeMusic(page); assert.deepEqual(await blindTest(page), before, other); }
  },
  'Blind: with own music, what did not load can be tried again, and only then the Music sheet opens': async open => {
    const { page, server, names } = await blind(open); await askForOwnMusic(page); server.trials = 503; await press(page, 'Start');
    const free = async title => { await heading(page, title); await pause(600); assert.equal(await page.locator('dialog[open]').count(), 0, `${title}: no sheet lies over the page.`); assert.deepEqual(await mentions(page, [...names, 'Made Up']), []); };
    await free('The Next Pair Did Not Load'); await focusOn(page, 'Try again'); const asked = issued(server); await button(page, 'Try again').click(SLOW); await page.waitForFunction(() => /Did Not Load/.test(document.querySelector('main').innerText), null, SLOW); await pause(400); assert.ok(issued(server) > asked, 'A press asks again.');
    await page.reload(SLOW); await free('The Next Pair Did Not Load'); server.targets = 503; await page.reload(SLOW); await free('Targets Did Not Load');
    server.targets = server.trials = undefined; await button(page, 'Try again').click(SLOW); await closeMusic(page); await focusOn(page, 'Choose a song'); assert.equal((await blindTest(page)).mode, 'bring');
  },
  'Blind: with own music, sounds that cannot be loaded leave the page free': async open => {
    const far = '251a99a3-37df-5791-8a60-1571d75e1d40', { page, server } = await blind(open); await askForOwnMusic(page);
    server.trials = async route => { await route.fulfill({ status: 201, json: { trialId: crypto.randomUUID(), pair: ['check-bass', far], protocolVersion: 'joint-20-passage-level-v1' } }); return true; };
    await press(page, 'Start'); await heading(page, 'The Sounds Did Not Load'); await button(page, 'Try again').waitFor(SLOW); await pause(600); assert.equal(await page.locator('dialog[open]').count(), 0); await button(page, 'Try again').click(SLOW); assert.deepEqual(await mentions(page, ['Made Up', far.slice(0, 8)]), []);
  },
  'Blind: after a visit to Open an answered pair is not new, an old one has ended, and changed headphones get another': async open => {
    const { page, server, names } = await blind(open); await vote(page, 'Prefer A'); const answered = await blindTest(page); await follow(page, 'Open'); await ready(page); await follow(page, 'Blind'); await ready(page); await pause(500);
    assert.deepEqual(await blindTest(page), answered); assert.equal(await button(page, 'Next pair').isVisible(), true, 'Its result is shown.'); assert.equal(await button(page, 'Prefer A').isDisabled(), true); assert.equal(issued(server), 1);
    await press(page, 'Next pair'); await ready(page); await pause(500); const waiting = await blindTest(page); await follow(page, 'Open'); await ready(page);
    await page.evaluate(() => { const key = 'target-lab-measurements', rows = JSON.parse(localStorage[key]); rows[0].points = rows[0].points.map(([hz, db]) => [hz, db + (hz < 200 ? 6 : 0)]); localStorage[key] = JSON.stringify(rows); window.dispatchEvent(new Event('yinyang-data-changed')); }); await pause(600);
    await follow(page, 'Blind'); await ready(page); await pause(500); const other = await blindTest(page); assert.equal(other.session, waiting.session); assert.notEqual(other.trial, waiting.trial, 'A pair belongs to the headphones it was issued for.');
    await follow(page, 'Open'); await ready(page); await page.evaluate(() => { const state = JSON.parse(localStorage['target-lab-page-state']); state.otherTest.lastActiveAt -= 11 * 60_000; localStorage['target-lab-page-state'] = JSON.stringify(state); });
    await follow(page, 'Blind'); await heading(page, 'Test Paused'); assert.deepEqual(await mentions(page, [...names, 'Made Up']), []);
  },
  'Open: the chosen targets stay when the headphones or their balance change, Blind gets a new pair': async open => {
    const { page, server } = await open('/listen?mode=open', { ...four, init: () => { const rows = JSON.parse(localStorage['target-lab-measurements'] ?? '[]'); if (rows.length === 1) { rows[0].channelMatchPreset = { bands: [], left: [], right: [], preampDb: 0, filters: [] }; localStorage['target-lab-measurements'] = JSON.stringify([...rows, { ...rows[0], id: 'other', name: 'Other Headphones', device: 'Other Headphones' }]); } } });
    await ready(page); await page.getByRole('combobox', { name: 'Target A' }).selectOption('check-deep'); await page.getByRole('combobox', { name: 'Target B' }).selectOption('check-warm'); const chosen = ['check-deep', 'check-warm']; await ready(page);
    await press(page, page.locator('.yy-tile[data-tone=a]')); await playing(page); await page.getByRole('combobox', { name: 'Open comparison channel balance' }).selectOption('custom'); await pause(900); await ready(page);
    assert.deepEqual(await targets(page), chosen, 'After Channel Balance.'); assert.equal((await audio(page)).paused, true, 'The round starts over.');
    const other = async () => {
      await press(page, page.locator('.yy-listen-summary button').first()); await press(page, 'Clear selected headphones'); await page.locator('dialog[open] input[type=search]').press('ArrowDown');
      await press(page, page.locator('dialog[open] [data-measurement-option]').filter({ hasText: 'Other Headphones' })); await page.waitForFunction(() => localStorage['target-lab-active-measurement'] === 'other' && !document.querySelector('dialog[open]'), null, SLOW);
    };
    await other(); await ready(page); await pause(600); assert.deepEqual(await targets(page), chosen, 'After other headphones.');
    server.shapes = ['Bass', 'Presence', 'Warm']; await page.reload(SLOW); await ready(page); await pause(600); assert.ok(!(await targets(page)).includes('check-deep'), 'A target that is gone is replaced.');
    await page.evaluate(id => { localStorage['target-lab-active-measurement'] = id; }, '00000000-0000-4000-8000-000000000001'); await follow(page, 'Blind'); await ready(page); await pause(500); const pair = await blindTest(page), asked = issued(server); await other(); await ready(page); await pause(600);
    assert.equal(issued(server), asked + 1); assert.notEqual((await blindTest(page)).trial, pair.trial);
  },
  'Blind: saved choices that cannot be read are not taken for a missing answer': async open => {
    const { page, server } = await open('/listen?mode=blind', { ...four, server: { 'my-data': 503 } }); await heading(page, 'Saved Choices Did Not Load'); assert.doesNotMatch(await words(page), /We ask once/); assert.equal(issued(server), 0, 'It is no agreement either.');
    await said(page); await press(page, 'Try again'); await page.waitForFunction(() => window.__said.some(text => /could not be loaded/.test(text)), null, SLOW); assert.equal(await focused(page), 'Try again'); assert.equal(issued(server), 0);
    const { session } = await blindTest(page); await press(page, 'Data choices'); await page.getByRole('dialog').getByRole('button', { name: 'Continue without sharing' }).waitFor(SLOW); await page.keyboard.press('Escape'); await pause(300);
    server['my-data'] = undefined; if (await button(page, 'Try again').count()) await press(page, 'Try again'); await ready(page); await focusOn(page, 'Play'); assert.equal(issued(server), 1); assert.equal((await blindTest(page)).session, session, 'The test goes on, it does not start over.');
  },
  'Blind: the pause closes a sheet of the player, which would block the page unseen': async open => {
    const { page } = await blind(open), before = await blindTest(page); await press(page, page.locator('.yy-song')); await page.locator('dialog[open]').waitFor(SLOW); await page.evaluate(() => { window.__ahead = 11; });
    await focusOn(page, 'Test Paused'); await pause(500); assert.equal(await page.locator('dialog[open]').count(), 0); await button(page, 'Start a new test').click(SLOW); await ready(page); await focusOn(page, 'Play'); assert.equal(await page.locator('dialog[open]').count(), 0); assert.notEqual((await blindTest(page)).session, before.session);
  },
  'Blind: playing music keeps the test awake, muted or paused music does not': async open => {
    for (const quiet of ['paused', 'muted', 'hidden']) {
      const { page } = await blind(open); await free(page); await press(page, page.locator('.yy-tile[data-tone=a]')); await playing(page); await pause(6000);
      for (let step = 0; step < 3; step++) { await page.evaluate(() => { window.__ahead += 6; }); await page.waitForFunction(() => Date.now() - JSON.parse(localStorage['target-lab-page-state']).lastActiveAt < 60_000, null, SLOW).catch(() => assert.fail('Music that plays does not count as activity.')); } let text = await words(page); assert.doesNotMatch(text, /Test Paused|Pauses in/, 'Eighteen minutes of music.'); assert.equal((await audio(page)).paused, false);
      if (quiet === 'paused') await press(page, page.locator('.yy-play')); else if (quiet === 'muted') { const volume = page.locator('.yy-volume input').first(); await volume.focus(); await page.keyboard.press('Home'); assert.equal(await volume.inputValue(), '0'); }
      else await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
      await pause(800); await said(page); await page.evaluate(() => { window.__ahead += 9; }); await page.waitForFunction(() => /Pauses in 1 min/.test(document.querySelector('main').innerText), null, SLOW); await page.locator('.yy-play').focus();
      await page.evaluate(() => { window.__ahead += 2; }); await focusOn(page, 'Test Paused'); text = await said(page); assert.ok(text.some(line => /test is paused/i.test(line)), `${quiet}: the pause is announced.`); assert.equal((await audio(page)).paused, true); await page.context().close();
    }
  },
  'Blind: sounds that cannot be loaded name a way on, but no target and no source': async open => {
    const far = '251a99a3-37df-5791-8a60-1571d75e1d40', { page, server } = await open('/listen?mode=blind', { answers: { 'POST /api/trials': () => ({ trialId: crypto.randomUUID(), pair: ['check-bass', far], protocolVersion: 'joint-20-passage-level-v1' }) } });
    await heading(page, 'The Sounds Did Not Load'); await page.getByText(/come back later or use Open/).waitFor(SLOW); await button(page, 'Try again').waitFor(SLOW); assert.deepEqual(await mentions(page, ['Made Up', 'check-bass', far.slice(0, 8)]), []); assert.doesNotMatch(await words(page), /autoeq|github|studio/i);
    await page.reload(SLOW); await heading(page, 'The Sounds Did Not Load'); assert.equal(issued(server), 1, 'The pair stays the same.');
  },
  'Open: a late answer says nothing under the next pair': async open => {
    let release; const gate = new Promise(resolve => { release = resolve; }), { page } = await open('/listen?mode=open', { ...four, server: { 'comparison-choices': async route => { await gate; await route.fulfill({ status: 400, json: {} }); return true; } } }); await ready(page);
    await press(page, rule(page)); await press(page, page.locator('.yy-tile[data-tone=a]')); await playing(page); await page.locator('button:not(:disabled)', { hasText: /^Play both/ }).first().waitFor(SLOW); await press(page, /^Play both/); await page.waitForFunction(() => !document.querySelector('.yy-ballot button').disabled, null, SLOW); await press(page, 'Prefer A');
    const next = button(page, 'Saving…'); await next.waitFor(SLOW); await pause(800); assert.equal(await next.isDisabled(), true, 'Next pair waits for the answer.');
    await page.getByRole('combobox', { name: 'Target A' }).selectOption('check-deep'); await pause(500); release(); await pause(1200); assert.doesNotMatch(await words(page), /saved to My results/, 'The answer was about the pair before.');
    assert.deepEqual(await targets(page), ['check-deep', 'check-presence']); await ready(page);
  },
}, { atOnce: 3 });
