// Listens the way a visitor does, in a real browser and by keyboard: the homepage sample, the Jukebox, one round each in
// Personal, Blind and Open, and a shared shootout, also with a reload, a refused or lost answer and full storage.
// listening-browser.mjs says how to start it. Names after the command run only the checks that contain them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SLOW, bassOverTreble, focused, label, mentions, pause, press, record, recorded, run, said, songFile, started } from '../listening-browser.mjs';

const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).first();
const words = page => page.evaluate(() => (document.querySelector('main') ?? document.body).innerText.replace(/\s+/g, ' '));
const broken = /couldn.t load/i;
/** The player is shown and both sounds can be played. */
const ready = page => page.waitForFunction(() => { const area = document.querySelector('.yy-play-area'); return area && !area.hidden && document.querySelector('.yy-tile:not(:disabled)'); }, null, SLOW);
const ballotOpen = page => page.waitForFunction(() => { const vote = document.querySelector('.yy-ballot button'); return vote && !vote.disabled; }, null, SLOW);
const canGoOn = page => page.waitForFunction(() => [...document.querySelectorAll('main button')].some(node => /^(Next pair|See results)$/.test(node.innerText.trim()) && !node.disabled), null, SLOW);
/** The song moves on: a passage starts late in the song, so its position alone says nothing. */
const playing = page => page.waitForFunction(call => { const audio = document.querySelector('.yy-deck audio'); if (!audio || audio.paused || audio.seeking) return false; if (window.__from?.call !== call) window.__from = { call, at: audio.currentTime }; return Math.abs(audio.currentTime - window.__from.at) > .2; }, Math.random(), SLOW);
const count = (server, call) => server.sent.filter(row => row.call === call).length;
const inPlayer = page => page.evaluate(() => !!document.activeElement.closest('.yy-play-area'));
/** Hears both sounds with the keys a listener without a mouse has. */
async function hearBoth(page, seconds = 1.6) { for (const side of ['A', 'B']) { await press(page, new RegExp(`^(Play|Listen to|Pause) (Sound ${side}|${side}: )`)); await playing(page); await pause(seconds * 1000); } await ballotOpen(page); }
async function blind(open, options) { const result = await open('/listen?mode=blind', options); await ready(result.page); return result; }
/** Without a pair from the server the page draws one itself, also among published curves that live on another site. Small draws keep to the made-up ones, which come first. */
const OWN_DRAW = { shapes: ['Bass', 'Presence', 'Warm', 'Deep'], init: () => { const draw = Math.random; Math.random = () => .04 * draw(); } };
/** The targets the page names now. After a reload it may name the pair that was heard, or none. */
const namedTargets = async (page, names) => { const found = (await mentions(page, names.filter(name => name.startsWith('Made')))).join(); return names.filter(name => name.startsWith('Made') && found.includes(name)); };
async function onlyHeard(page, names, shown) { const after = await namedTargets(page, names); if (after.length) assert.deepEqual(after, shown, 'Only the pair that was heard may be named.'); else assert.equal(await button(page, 'Prefer A').isDisabled(), true, 'A new pair has to be heard first.'); }
async function vote(page, choice) { await page.locator('button:not(:disabled)', { hasText: /^Play both/ }).first().waitFor(SLOW); await press(page, /^Play both/); await ballotOpen(page); await press(page, choice); }
async function personal(open, options) {
  const result = await open('/listen?mode=personal', options), { page } = result;
  await page.waitForFunction(() => [...document.querySelectorAll('main button')].some(node => node.innerText.trim() === 'Start' && !node.disabled), null, SLOW);
  await press(page, page.locator('main').getByRole('button', { name: 'Start', exact: true }));
  const later = button(page, 'Not now'); await Promise.race([later.waitFor(SLOW).then(() => press(page, later)), ready(page)]); await ready(page);
  return result;
}
/** What a listener can see of a side while it plays: how high its moving picture reaches from bass to treble, on average and as a
 * share of its height, and every state of the two level meters, also as read aloud. */
const watch = (page, side) => page.evaluate(async index => {
  const canvas = document.querySelector(`[data-waveform="${index}"]`), pen = canvas.getContext('2d'), audio = document.querySelector('.yy-deck audio'), tile = canvas.closest('button'), sums = Array(10).fill(0), meters = new Set(); let frames = 0, press = 0, settled = Infinity;
  for (const end = performance.now() + 18000; frames < 45 && performance.now() < end; await new Promise(resolve => setTimeout(resolve, 30))) {
    const now = performance.now();
    // A passage stops by itself, so press again. Only moments in which this side plays count.
    if (audio.paused || audio.seeking || tile.getAttribute('aria-pressed') !== 'true') { if (now > press) { tile.click(); press = now + 8000; } settled = now + 600; continue; }
    if (now < settled) continue;
    const { data, width, height } = pen.getImageData(0, 0, canvas.width, canvas.height); frames++;
    for (let part = 0; part < sums.length; part++) { const x = Math.floor((part + .5) * width / sums.length); let y = 0; while (y < height && data[4 * (y * width + x) + 3] < 24) y++; sums[part] += (height - y) / height; }
    meters.add([...document.querySelectorAll('[data-meter]')].map(meter => { const fill = meter.querySelector('[data-level-fill]')?.getBoundingClientRect(); return [meter.getAttribute('aria-valuenow'), meter.getAttribute('aria-valuetext'), Math.round(fill?.width ?? 0), Math.round(fill?.height ?? 0)]; }).join('|'));
  }
  return { frames, heights: sums.map(sum => sum / frames), meters: [...meters] };
}, side);
/** The largest difference between the pictures of A and B, and how many states the meters had. */
async function pads(page) {
  const [a, b] = [await watch(page, 0), await watch(page, 1)]; assert.ok(a.frames === 45 && b.frames === 45 && Math.max(...a.heights) > .4, 'Both pads draw the music.');
  return { gap: Math.max(...a.heights.map((value, part) => Math.abs(value - b.heights[part]))), meters: new Set([...a.meters, ...b.meters]).size };
}
const saved = page => page.evaluate(() => JSON.parse(localStorage['target-lab-personal-shootouts-v1'] ?? '[]').at(-1) ?? null);

// A shared shootout of two curves, three rounds.
const HZ = [31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000];
/** A target whose curve is on another site, which these checks do not reach. */
const FAR_CURVE = JSON.parse(readFileSync(new URL('../../../site/data/autoeq-target-sources.json', import.meta.url), 'utf8')).entries.flatMap(({ shared = [] }) => shared)[0].id;
const HIDDEN = [{ id: 't0', name: 'Hidden Bass', credit: 'Made up', license: 'CC0', licenseUrl: 'https://example.com', sourceUrl: 'https://example.com', changes: '', bands: HZ.map(hz => hz < 170 ? 8 : 0) }, { id: 't1', name: 'Hidden Treble', credit: 'Made up', license: 'CC0', licenseUrl: 'https://example.com', sourceUrl: 'https://example.com', changes: '', bands: HZ.map(hz => hz > 3500 ? 8 : 0) }];
const shared = (open, signals, options = {}) => open('/embed/abcdefghjk', { ...options, answers: {
  'GET /api/embed-shootouts/abcdefghjk': { id: 'abcdefghjk', title: 'Two Curves', hz: HZ, bands: HIDDEN.map(curve => curve.bands), trims: [-3, -1], rounds: signals.map((signal, index) => ({ a: index % 2, b: 1 - index % 2, signal })), runs: 0 },
  'POST /api/embed-shootouts/abcdefghjk/votes': { reveal: HIDDEN, crowd: { runs: 1, targets: [0, 1].map(index => ({ index, score: 0, favorite: 0 })) } },
} });
const sideReady = page => page.waitForFunction(() => document.querySelector('.es-side-a[aria-pressed=true]') && document.querySelector('.es-card')?.getAttribute('aria-busy') !== 'true', null, SLOW);
async function sharedRound(page) { await sideReady(page); for (const side of ['a', 'b']) { await press(page, page.locator('.es-side-' + side)); await pause(2600); } await page.waitForFunction(() => !document.querySelector('[data-vote-choice=a]').disabled, null, SLOW); await press(page, page.locator('[data-vote-choice=a]')); }

await run({
  'homepage and Library: Play pressed before the scripts run starts the music': async open => {
    for (const [path, play] of [['/', '#transport'], ['/music-library', '.jb-play']]) {
      const { page, letRun } = await open(path, { hold: true }), button = page.locator(play).first(); await button.waitFor(SLOW); await pause(400); await button.click(SLOW); await pause(300); letRun();
      await page.waitForFunction(selector => /pause/i.test(document.querySelector(selector)?.getAttribute('aria-label') ?? ''), play, SLOW).catch(() => assert.fail(`${path}: the press was lost.`));
    }
  },
  'homepage: Play and the change of sound by keyboard': async open => {
    const { page } = await open('/'); await started(page);
    await press(page, page.locator('#transport')); await page.waitForFunction(() => document.querySelector('.channels [data-side=B]:not(:disabled)') && /pause/i.test(document.querySelector('#transport').getAttribute('aria-label') + document.querySelector('#transport').innerText), null, SLOW);
    assert.match(await focused(page), /pause/i, 'Play keeps the focus.');
    const pressed = side => page.locator(`.channels [data-side=${side}]`).getAttribute('aria-pressed'), heard = side => page.locator(`.channels [data-side=${side}]`).evaluate(node => 'sounding' in node.dataset);
    assert.deepEqual([await heard('A'), await pressed('A'), await pressed('B')], [true, 'false', 'false'], 'A plays, and nothing is chosen yet.');
    await press(page, page.locator('.channels [data-side=B]')); assert.deepEqual([await heard('B'), await pressed('A'), await pressed('B')], [true, 'false', 'true'], 'B plays and is chosen.');
    assert.ok((await said(page)).some(text => /B/.test(text)), 'The change is announced.');
    const before = await page.locator('#clock').innerText(); await pause(1600); assert.notEqual(await page.locator('#clock').innerText(), before, 'The sample plays.');
    await press(page, page.locator('#transport')); await page.waitForFunction(() => /play/i.test(document.querySelector('#transport').getAttribute('aria-label') + document.querySelector('#transport').innerText), null, SLOW);
  },

  'Library: Play pressed early plays the song a link names, and nothing plays without a press': async open => {
    for (const pressed of [true, false]) {
      const { page, letRun } = await open('/music-library#candidate-40', { hold: true }), play = page.locator('.jb-play').first(), title = page.locator('.jb-now strong').first();
      await play.waitFor(SLOW); await pause(400); const first = await title.innerText(); if (pressed) await play.click(SLOW); letRun();
      await page.waitForFunction(old => document.querySelector('.jb-now strong')?.textContent !== old, first, SLOW); await pause(1500);
      assert.equal(await play.getAttribute('aria-label'), pressed ? 'Pause Jukebox' : 'Play Jukebox', pressed ? 'The press was lost.' : 'It plays by itself.');
    }
  },
  'Jukebox: a song that still loads gives way to another player and to a hidden page': async open => {
    for (const way of ['player', 'hidden']) {
      const { page } = await open('/music-library'); await started(page); let arrive; const gate = new Promise(resolve => { arrive = resolve; });
      await page.route(/\/(api\/listening-audio|__local-listening-pool|music\/shantae)\//, async route => { await gate; await route.fallback(); });
      await press(page, 'Next song'); await pause(1500);
      await page.evaluate(kind => { if (kind === 'player') { document.body.append(document.createElement('audio')); document.body.lastChild.dispatchEvent(new Event('play')); } else { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); } }, way);
      arrive(); await page.waitForFunction(() => document.querySelector('.jb-player audio').readyState > 0, null, SLOW); await pause(800);
      assert.ok(await page.evaluate(() => document.querySelector('.jb-player audio').paused), `The song started against the ${way === 'player' ? 'other player' : 'hidden page'}.`);
    }
  },
  'Library: a press on Play before the page shows Song Suggestions does not start the music later': async open => {
    const { page, letRun } = await open('/music-library?view=suggestions', { hold: true }), play = page.locator('.jb-play').first();
    await play.waitFor(SLOW); await pause(400); await play.click(SLOW); letRun(); await play.waitFor({ ...SLOW, state: 'detached' }); await pause(500);
    await press(page, 'Jukebox'); await play.waitFor(SLOW); await pause(1500);
    assert.equal(await play.getAttribute('aria-label'), 'Play Jukebox', 'It plays by itself.');
  },
  'Jukebox: Next, details and Play by keyboard keep the focus': async open => {
    const { page } = await open('/music-library'), title = () => page.evaluate(() => document.querySelector('.jb-player')?.innerText.replace(/\s+/g, ' ').slice(0, 80));
    await started(page); await press(page, 'Play Jukebox'); await button(page, 'Pause Jukebox').waitFor(SLOW);
    const first = await title(); await press(page, 'Next song'); await page.waitForFunction(old => document.querySelector('.jb-player')?.innerText.replace(/\s+/g, ' ').slice(0, 80) !== old, first, SLOW); await pause(300);
    assert.equal(await focused(page), 'Next song', 'Focus stays on Next song.');
    const details = button(page, 'Song details'); await press(page, details); assert.equal(await details.getAttribute('aria-expanded'), 'true');
    await page.keyboard.press('Escape'); await page.waitForFunction(() => document.querySelector('[aria-label="Song details"], [aria-expanded]') && !document.querySelector('[aria-expanded=true][aria-label="Song details"]'), null, SLOW); assert.equal(await focused(page), 'Song details', 'Escape closes the details and returns the focus.');
  },
  'music list that does not arrive: the page stays, says so and tries again': async open => {
    const { page } = await open('/listen?mode=open'), missing = /\/jukebox(-(?!button)[^/]*\.js|\.tsx)(\?|$)/, stop = route => route.fulfill({ status: 404, body: 'Not found' }), again = page.getByRole('button', { name: 'Try again', exact: true });
    await ready(page); await page.route(missing, stop); await press(page, page.locator('.yy-song')); await again.waitFor(SLOW);
    assert.match(await page.getByRole('alert').filter({ hasText: /load/ }).first().innerText(), /couldn.t load/); await page.getByRole('button', { name: 'Reload page', exact: true }).waitFor(SLOW); assert.ok(await page.locator('.yy-deck').count(), 'The player is still there.');
    await page.unroute(missing, stop); await press(page, again); await page.locator('.jb-play, .jb').first().waitFor(SLOW); assert.notEqual(await page.evaluate(() => document.activeElement.tagName), 'BODY', 'The focus stays in the sheet.');
  },
  'Jukebox: no view puts every song between the list and Play': async open => {
    const { page } = await open('/music-library'); await started(page);
    const views = page.locator('.jb-switch[aria-label="Jukebox view"] button');
    for (let view = 0; view < await views.count(); view++) {
      await views.nth(view).click(); await pause(400);
      const stops = await page.evaluate(() => { const all = [...document.querySelectorAll('.jb a[href], .jb button, .jb input, .jb select, .jb [tabindex]')].filter(node => node.tabIndex >= 0 && !node.disabled && node.getClientRects().length); return all.findIndex(node => /^(Play|Pause) Jukebox$/.test(node.getAttribute('aria-label') ?? '')); });
      assert.ok(stops >= 0 && stops <= 60, `View ${view + 1} has ${stops} stops before Play.`);
    }
  },

  'Personal: a round by keyboard, names hidden, choice saved, reload keeps the pair': async open => {
    const { page, names } = await personal(open), first = (await saved(page)).pending;
    await said(page); await hearBoth(page); assert.deepEqual(await mentions(page, names), [], 'A name can be found before the vote.');
    assert.ok((await said(page)).some(text => /choose|vote|prefer/i.test(text)), 'A screen reader is told that voting has opened.');
    await press(page, 'Prefer A'); await canGoOn(page); const choices = (await saved(page)).choices;
    assert.equal(choices.length, 1); assert.deepEqual(choices[0].pair, first); assert.equal(choices[0].result, 'a'); assert.ok(choices[0].heardSeconds.every(seconds => seconds > 1));
    assert.ok((await said(page)).some(text => /saved/i.test(text)), 'A screen reader is told that the choice is saved.');
    assert.match(await focused(page), /^(Next pair|See results)$/); await page.keyboard.press('Enter'); await ready(page); assert.ok(await inPlayer(page), 'The next pair starts with the focus in the player.');
    const pair = (await saved(page)).pending; await page.reload(); await ready(page); assert.deepEqual((await saved(page)).pending, pair, 'A reload keeps the pair.'); assert.equal((await saved(page)).choices.length, 1);
  },
  'Personal: a shared choice names the two sides as they were heard': async open => {
    const enabled = { enabled: true, token: 'check', testOnly: false, ownerProfile: false }, { page, server } = await personal(open, { answers: { 'GET /api/personal-research': enabled, 'GET /api/community-preferences/personal': enabled, 'POST /api/personal-research': { ok: true }, 'POST /api/community-preferences/personal': { ok: true } } });
    const [a, b] = (await saved(page)).pending; await hearBoth(page); await press(page, 'Prefer A'); await canGoOn(page); await pause(700);
    const sent = server.sent.filter(row => /personal/.test(row.call)); assert.deepEqual(sent.map(row => row.call).sort(), ['POST /api/community-preferences/personal', 'POST /api/personal-research']);
    for (const { call, body } of sent) assert.deepEqual([body.targetAId, body.targetBId, body.result], [a, b, 'a'], call);
  },
  'Personal: a background check that changed nothing leaves the round alone': async open => {
    const { page } = await personal(open); await hearBoth(page);
    await page.evaluate(() => window.dispatchEvent(new Event('yinyang-data-changed'))); await pause(1500);
    assert.equal(await button(page, 'Prefer A').isEnabled(), true, 'The ballot stays open.'); assert.equal(await page.evaluate(() => document.querySelector('.yy-deck audio').paused), false, 'The music goes on.');
  },

  'Personal: a new public target does not hide an open run': async open => {
    const { page, server } = await personal(open, { shapes: ['Bass', 'Presence', 'Warm'] }); await hearBoth(page); await press(page, 'Prefer A'); await canGoOn(page); await press(page, 'Next pair'); await ready(page); const before = await saved(page);
    server.shapes = [...server.shapes, 'Deep']; await page.reload(); const back = page.locator('main').getByRole('button', { name: /^(Continue|Resume)/ }).first();
    await Promise.race([ready(page), back.waitFor(SLOW)]); if (await back.isVisible()) await press(page, back); await ready(page);
    const after = await saved(page); assert.deepEqual([after.context, after.pending, after.choices.length, after.candidates.length], [before.context, before.pending, 1, 3], 'The same run goes on with its own three targets.');
  },
  'Blind: a round by keyboard, names hidden, vote sent once, focus kept': async open => {
    const { page, server, names } = await blind(open);
    assert.deepEqual(await mentions(page, names), [], 'A name can be found before listening.'); await said(page);
    await press(page, /^Play both/); await ballotOpen(page); assert.deepEqual(await mentions(page, names), [], 'A name can be found before the vote.');
    assert.ok((await said(page)).some(text => /choose|vote|prefer/i.test(text)), 'A screen reader is told that voting has opened.');
    await press(page, 'Prefer B'); await canGoOn(page); assert.equal(await focused(page), 'Next pair');
    const [trial, listened, voted, ...more] = server.sent.filter(row => !/activity/.test(row.call)); assert.deepEqual([trial.call, listened.call, voted.call, more.length], ['POST /api/trials', 'POST /api/listening-runs', 'POST /api/votes', 0]);
    assert.deepEqual([listened.body.targetAId, listened.body.targetBId, listened.body.result], ['check-bass', 'check-presence', 'b']); assert.deepEqual([voted.body.winnerId, voted.body.loserId], ['check-presence', 'check-bass'], 'The vote is for the side that was chosen.');
    assert.deepEqual(await page.locator('.yy-tile').allInnerTexts().then(list => list.map(text => /Made Up \w+/.exec(text)?.[0])), ['Made Up Bass', 'Made Up Presence'], 'Each side shows its own name after the vote.');
    await press(page, 'EQ, downloads, notes'); assert.deepEqual((await page.getByRole('combobox', { name: 'Make EQ settings for' }).locator('option').allInnerTexts()).sort(), ['Made Up Bass', 'Made Up Presence'], 'The panel after the vote names both.');
    await press(page, 'Describe what you heard'); await press(page, 'Sample B'); assert.deepEqual(await page.locator('.describe-side button').evaluateAll(list => list.map(node => node.getAttribute('aria-pressed'))), ['false', 'true'], 'The sample being described is marked for screen readers too.');
    await page.keyboard.press('Escape'); await pause(200); await page.getByRole('button', { name: 'Next pair' }).first().focus();
    await page.keyboard.press('Enter'); await page.waitForFunction(() => document.querySelector('.yy-ballot button')?.disabled, null, SLOW); await ready(page); await pause(500);
    assert.deepEqual(await mentions(page, names), [], 'The next pair hides its names.'); assert.ok(await inPlayer(page), 'The next pair starts with the focus in the player.');
  },
  'Blind: Finish and see results is offered after two votes': async open => {
    const { page } = await blind(open), finish = button(page, 'Finish and see results');
    await vote(page, 'Prefer A'); await canGoOn(page); assert.equal(await finish.count(), 0, 'One vote is not a result.');
    await press(page, 'Next pair'); await page.waitForFunction(() => document.querySelector('.yy-ballot button')?.disabled, null, SLOW); await ready(page); await pause(500);
    await vote(page, 'Prefer A'); await canGoOn(page); await press(page, finish); await page.waitForFunction(() => /Your results/i.test(document.querySelector('main').innerText), null, SLOW); assert.match(await words(page), /Made Up Bass/);
  },
  'Blind: a reload keeps the pair and never shows names nobody has heard': async open => {
    const { page, server, names } = await blind(open); await page.reload(); await ready(page);
    assert.equal(count(server, 'POST /api/trials'), 1, 'The same pair is used after a reload.'); assert.deepEqual(await mentions(page, names), []);
  },
  'Blind with local results: a reload after the vote does not reveal another pair': async open => {
    const { page, server, names } = await blind(open, { ...OWN_DRAW, storage: { 'yinyang-sharing-declined': '2026-10-18-v7' }, answers: { 'GET /api/my-data?view=choices': { syncEnabled: false, historicalStudies: [], submissionsEnabled: false, shareMusic: false, agreementVersion: null, agreedAt: null } } });
    await vote(page, 'Tie'); await canGoOn(page); const shown = await namedTargets(page, names); assert.equal(count(server, 'POST /api/listening-runs'), 0, 'Local results are not sent.');
    await page.reload(); await ready(page); await onlyHeard(page, names, shown);
  },
  'Blind without the same passage: a vote at any time, names hidden, counted as Free Listening': async open => {
    const { page, server, names } = await blind(open, OWN_DRAW), rule = page.getByRole('switch', { name: 'Require the same passage on both sides' });
    if (!await rule.isVisible()) await press(page, 'More'); await press(page, rule, 'Space'); assert.equal(await rule.isChecked(), false); await page.keyboard.press('Escape'); await ready(page);
    await hearBoth(page, .4); assert.deepEqual(await mentions(page, names), [], 'A name can be found before the vote.'); await press(page, 'Prefer A'); await canGoOn(page);
    assert.equal(count(server, 'POST /api/votes'), 0); const { body } = server.sent.find(row => row.call === 'POST /api/listening-runs'); assert.deepEqual([body.trialId, body.matchedPassageRequired, body.rankFreeListening], [null, false, true], 'The vote says how it was made.');
    const shown = await namedTargets(page, names); assert.equal(shown.length, 2, 'Both names are shown after the vote.'); await page.reload(); await ready(page); await onlyHeard(page, names, shown);
  },
  'Blind and Personal: the pads show no difference between the hidden sounds, Open does': async open => {
    for (const start of [blind, personal]) {
      const { page } = await start(open, { sound: 'steady' }), { gap, meters } = await pads(page); assert.ok(gap < .035, `The pictures of A and B differ by ${(100 * gap).toFixed(1)}% of their height.`);
      assert.equal(meters, 1, 'No level of one hidden sound is shown or read out.');
    }
    const { page } = await open('/listen?mode=open', { sound: 'steady' }); await ready(page); const { gap, meters } = await pads(page); assert.ok(gap > .05, `Open shows what the EQs change, ${(100 * gap).toFixed(1)}%.`); assert.ok(meters > 2, 'Open keeps its meters.');
  },
  'Blind and Personal: Escape leaves the listening reminder, and nothing plays': async open => {
    for (const start of [blind, personal]) {
      const { page } = await start(open, { storage: { 'target-lab-sound-check-skip': 'false' } }), play = page.locator('.yy-tile[data-tone=a]'), reminder = page.getByRole('dialog', { name: 'Before You Listen' });
      if (start === personal) { await reminder.waitFor(SLOW); await page.keyboard.press('Escape'); await reminder.waitFor({ state: 'hidden', timeout: 3000 }); }
      const name = await play.getAttribute('aria-label'); await press(page, play); await reminder.waitFor(SLOW); await page.keyboard.press('Escape'); await reminder.waitFor({ state: 'hidden', timeout: 3000 });
      await pause(700); assert.equal(await page.evaluate(() => document.querySelector('.yy-deck audio').paused), true, 'Nothing plays.'); assert.equal(await focused(page), name, 'The focus is back on the button that opened it.');
    }
  },
  'Blind: a refused pair can be asked for again': async open => {
    for (const status of [429, 503]) {
      const { page, server } = await open('/listen?mode=blind', { server: { trials: status } }), again = page.locator('main').getByRole('button', { name: /try again/i });
      await again.waitFor(SLOW); assert.doesNotMatch(await words(page), /Getting the Next Pair|come back again later/, 'The page does not claim to be loading or send the listener away.');
      server.trials = undefined; await pause(1100); await press(page, again); await ready(page);
    }
  },
  'Blind: targets that arrive while a pair is issued do not ask for a second pair': async open => {
    let last = 0; const { page, server } = await blind(open, { server: { trials: async route => { const early = Date.now() - last < 1000; last = Date.now(); if (early) { await route.fulfill({ status: 429, json: { error: 'Please wait a moment before starting another pairing.' } }); return true; } await pause(700); return false; } } });
    server.targets = async () => { await pause(400); return false; };
    const before = count(server, 'POST /api/trials'); await vote(page, 'Tie'); await canGoOn(page); await press(page, 'Next pair'); await pause(2500);
    assert.equal(count(server, 'POST /api/trials'), before + 1); await ready(page);
  },
  'Blind: a lost answer is asked for once more with the same ids, and the vote still counts': async open => {
    let lost = 0; const { page, server } = await blind(open, { server: { 'listening-runs': async route => { if (lost++) return false; await route.abort('connectionreset'); return true; } } });
    await vote(page, 'Prefer A'); await canGoOn(page); const runs = server.sent.filter(row => row.call === 'POST /api/listening-runs').map(row => row.body);
    assert.equal(runs.length, 2); assert.deepEqual(runs[1], runs[0], 'The repeat is the same request.'); assert.equal(count(server, 'POST /api/votes'), 1);
  },
  'Blind: an answer that never comes does not hold the listener': async open => {
    const { page, server } = await blind(open); server['listening-runs'] = 'hang'; await vote(page, 'Prefer A');
    await canGoOn(page); assert.match(await words(page), /may not have been counted yet/); assert.notEqual(await focused(page), 'nothing');
  },
  ...Object.fromEntries(['votes', 'listening-runs'].map(call => [`Blind: without an answer to ${call} the same choice is sent again, and counts once`, async open => {
    const { page, server } = await blind(open), again = button(page, 'Send again'), sent = name => server.sent.filter(row => row.call === `POST /api/${name}`).map(row => row.body);
    server[call] = async route => { await route.abort('connectionreset'); return true; };
    await vote(page, 'Prefer A'); await canGoOn(page); await again.waitFor(SLOW); assert.match(await words(page), /may not have been counted yet/); assert.equal(await focused(page), 'Next pair');
    await press(page, again); await pause(1500); assert.match(await words(page), /may not have been counted yet/); assert.equal(await focused(page), 'Send again', 'After another failure the button is still there, with the focus.');
    // The first request had been saved and only its answer was missing.
    server[call] = call === 'votes' ? async route => { await route.fulfill({ status: 409, json: { error: 'This trial has already been submitted.' } }); return true; } : undefined;
    await press(page, again); await page.getByText(/Comparison counted toward the leaderboard/).first().waitFor(SLOW); await pause(200); assert.equal(await again.count(), 0); assert.equal(await focused(page), 'Next pair');
    const runs = sent('listening-runs'), votes = sent('votes'); assert.deepEqual([runs.length, votes.length], call === 'votes' ? [1, 5] : [5, 1]);
    for (const list of [runs, votes]) for (const body of list) assert.deepEqual(body, list[0], 'Every request is the same one.');
  }])),
  'Blind: a refused choice cannot be sent again': async open => {
    const { page, server } = await blind(open); server.votes = async route => { await route.fulfill({ status: 410, json: { error: 'This trial expired.' } }); return true; };
    await vote(page, 'Prefer A'); await canGoOn(page); assert.match(await words(page), /This trial expired/); assert.equal(await button(page, 'Send again').count(), 0);
  },
  'Blind: Send again belongs to its round, and nothing is sent by itself': async open => {
    const { page, server } = await blind(open), again = button(page, 'Send again'); server.votes = async route => { await route.abort('connectionreset'); return true; };
    await vote(page, 'Prefer A'); await canGoOn(page); await again.waitFor(SLOW); server.votes = undefined; await press(page, 'Next pair'); await ready(page); assert.equal(await again.count(), 0); assert.equal(count(server, 'POST /api/votes'), 2);
  },
  'Blind and Open: a choice without an answer is not sent after a no to sharing': async open => {
    for (const mode of ['blind', 'open']) {
      const { page, server } = mode === 'blind' ? await blind(open) : await open('/listen?mode=open'), again = button(page, 'Send again'), sent = () => server.sent.filter(row => /^POST \/api\/(votes|listening-runs|comparison-choices)$/.test(row.call)).length;
      server['listening-runs'] = server.votes = async route => { await route.abort('connectionreset'); return true; };
      if (mode === 'blind') await vote(page, 'Prefer A'); else { await ready(page); await hearBoth(page); await press(page, 'Prefer A'); }
      await canGoOn(page); await again.waitFor(SLOW);
      // What "Continue without sharing" does while the saved choices cannot be read.
      await page.route('**/api/my-data**', route => route.abort('connectionreset')); const before = sent();
      await page.evaluate(() => { localStorage.setItem('yinyang-sharing-declined', '2026-10-18-v7'); window.dispatchEvent(new Event('yinyang-sharing-answered')); });
      await again.waitFor({ state: 'detached', timeout: 5000 }); assert.match(await words(page), /Nothing more is sent\. Your choice is kept in this browser/); assert.doesNotMatch(await words(page), /send it again/);
      server['listening-runs'] = server.votes = undefined; await pause(1500); assert.equal(sent(), before, `${mode}: nothing more is sent`);
      await press(page, 'Next pair'); await pause(500); assert.doesNotMatch(await words(page), /Nothing more is sent/);
    }
  },
  'Open: a choice without an answer can be sent again': async open => {
    const { page, server } = await open('/listen?mode=open'); await ready(page); server['listening-runs'] = async route => { await route.abort('connectionreset'); return true; };
    await hearBoth(page); await press(page, 'Prefer A'); await canGoOn(page); const again = button(page, 'Send again'); await again.waitFor(SLOW); assert.match(await words(page), /may not have been counted yet/);
    server['listening-runs'] = undefined; await press(page, again); await page.getByText(/Open comparison saved to My results and private owner research/).first().waitFor(SLOW); assert.equal(await again.count(), 0);
    const runs = server.sent.filter(row => row.call === 'POST /api/listening-runs').map(row => row.body); assert.equal(runs.length, 3); assert.deepEqual(runs[2], runs[0]);
  },
  'Open: a tap on the dynamics handle seeks, and only a finger that moves up or down changes it': async open => {
    const { page } = await open('/listen?mode=open', { width: 390, height: 844, touch: true }); await ready(page); await press(page, page.locator('.yy-tile[data-tone=a]')); await playing(page);
    const wanted = page.getByRole('switch', { name: 'Dynamics Slider' }); await page.waitForFunction(() => !document.querySelector('[role=switch][aria-label="Dynamics Slider"]')?.disabled, null, SLOW); await press(page, wanted);
    const handle = page.getByRole('slider', { name: 'Track dynamic range' }), value = async () => Number(await handle.getAttribute('aria-valuenow')), place = () => page.evaluate(() => document.querySelector('.yy-deck audio').currentTime); await handle.waitFor(SLOW); await handle.scrollIntoViewIfNeeded(); await pause(300);
    assert.ok(Number(await handle.evaluate(node => getComputedStyle(node).opacity)) === 1, 'Without a pointer that hovers it is always shown.');
    const box = await handle.boundingBox(), before = await place(); await page.touchscreen.tap(box.x + box.width * .8, box.y + box.height / 2 + 4); await pause(500); assert.equal(await value(), 0, 'A tap changes no level.'); assert.ok(await place() > before + 60, 'It moves the music, as it does beside the handle.');
    await handle.evaluate(node => { const { left, top, height } = node.getBoundingClientRect(), send = (type, y) => node.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: left + 20, clientY: top + height / 2 + y })); node.setPointerCapture = node.releasePointerCapture = () => {}; send('pointerdown', 0); send('pointermove', 5); send('pointermove', 16); send('pointerup', 16); });
    await pause(200); assert.ok(await value() < -20, `Dragged down: ${await value()}.`);
    // Two fingers at different heights: the second one moves no level, jumps nowhere and does not end the drag of the first.
    const at = await value(), here = await place(); await handle.evaluate(node => { const { left, top, height } = node.getBoundingClientRect(), send = (type, id, y) => node.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: left + id * 60, clientY: top + height / 2 + y })); send('pointerdown', 1, 0); send('pointerdown', 2, 20); send('pointermove', 2, 20); send('pointermove', 1, 0); send('pointerup', 2, 20); });
    await pause(200); assert.equal(await value(), at, 'A second finger changes no level.'); assert.ok(await place() - here < 5, 'It does not move the music.');
    await handle.evaluate(node => { const { left, top, height } = node.getBoundingClientRect(); for (const [type, y] of [['pointermove', -16], ['pointerup', -16]]) node.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch', isPrimary: true, clientX: left + 60, clientY: top + height / 2 + y })); });
    await pause(200); assert.ok(await value() > at, 'The first finger still drags.');
  },
  'Open: the Dynamics slider says when its file is missing, and works again with the next song': async open => {
    const { page } = await open('/listen?mode=open', { init: () => { const add = AudioWorklet.prototype.addModule; AudioWorklet.prototype.addModule = function (url, ...rest) { return /dynamic-range-worklet/.test(url) && !window.__repaired ? Promise.reject(new DOMException('Unable to load a worklet module.', 'AbortError')) : add.call(this, url, ...rest); }; } }); await ready(page); await press(page, page.locator('.yy-tile[data-tone=a]')); await playing(page);
    await page.getByText('Dynamics couldn’t load. The music plays without it.').waitFor(SLOW); assert.equal(await page.getByRole('switch', { name: 'Dynamics Slider' }).isDisabled(), true);
    await page.evaluate(() => { window.__repaired = true; }); await press(page, page.locator('.yy-song').first()); await pause(600); const mine = button(page, 'My Music'); if (await mine.count()) await press(page, mine); await page.locator('dialog[open] input[type=file]:not([webkitdirectory])').first().setInputFiles(songFile('beat', 24)); await pause(1000); await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('[role=switch][aria-label="Dynamics Slider"]')?.disabled, null, SLOW); assert.equal(await page.getByText('Dynamics couldn’t load').count(), 0);
  },
  'Blind: a curve that does not load is not blamed on its source, and Try again takes the focus and keeps it': async open => {
    const { page, server } = await blind(open); server.trials = async route => { await route.fulfill({ status: 201, json: { trialId: crypto.randomUUID(), pair: ['check-bass', FAR_CURVE], protocolVersion: 'joint-20-passage-level-v1' } }); return true; };
    await vote(page, 'Tie'); await canGoOn(page); await press(page, 'Next pair'); const again = page.locator('.yy-pair-status').getByRole('button', { name: 'Try again' }); await again.waitFor(SLOW); await pause(300); assert.equal(await focused(page), 'Try again');
    assert.deepEqual(await mentions(page, ['AutoEq curve']), [], 'Nothing says which kind of curve is in the pair.');
    await page.keyboard.press('Enter'); await pause(200); assert.equal(await focused(page), 'Try again', 'The button stays while it loads again.');
  },
  'Blind: full storage does not cost the page or the result': async open => {
    const { page, server } = await blind(open); await press(page, /^Play both/); await ballotOpen(page);
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }; });
    await press(page, 'Prefer A'); await canGoOn(page); assert.equal(count(server, 'POST /api/votes'), 1); const text = await words(page); assert.doesNotMatch(text, broken); assert.match(text, /Made Up Bass/); assert.match(text, /could not|storage|full/i, 'The listener is told that this browser could not keep it.');
  },
  'Blind, Open and Personal: blocked storage is explained': async open => {
    for (const mode of ['blind', 'open', 'personal']) {
      const { page } = await open('/listen?mode=' + mode, { init: () => { for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } }); } });
      await page.waitForFunction(() => /storage|site data/i.test(document.body.innerText) && !/Getting your listening session ready/i.test(document.body.innerText), null, SLOW).catch(() => {}); await pause(800); const text = await words(page); assert.doesNotMatch(text, broken, mode); assert.doesNotMatch(text, /operation is insecure/i, mode); assert.match(await page.evaluate(() => document.body.innerText), /storage|site data/i, mode);
    }
  },
  'Blind and Open: a failed target list is not taken for a missing target': async open => {
    for (const mode of ['blind', 'open']) {
      const { page, server } = await open('/listen?mode=' + mode, { server: { targets: 503 } }), again = page.locator('main').getByRole('button', { name: /try again/i });
      await again.waitFor(SLOW); assert.doesNotMatch(await words(page), /Two Targets Are Needed/); server.targets = undefined; await press(page, again); await ready(page);
      await pause(600); assert.doesNotMatch(await words(page), /could not load targets|targets did not load/i, `${mode}: the old error is gone once the targets are there.`);
    }
  },
  'Blind: Leaderboards in a second tab leave a finished vote alone': async open => {
    const { page, context, server, names } = await blind(open), second = await context.newPage(); await second.goto(new URL('/shootout?tab=rankings', page.url()).href); await started(second); await pause(2500);
    await page.bringToFront(); await vote(page, 'Tie'); await canGoOn(page); const shown = await namedTargets(page, names); assert.equal(shown.length, 2, 'The vote shows both names.');
    await pause(1500); assert.doesNotMatch(await second.evaluate(() => document.body.innerText), /answered in another tab/i, 'Leaderboards show no pair and say nothing about one.');
    await page.reload(); await ready(page); assert.deepEqual(await namedTargets(page, names), shown, 'The finished pair is still there after a reload.'); assert.equal(count(server, 'POST /api/trials'), 1, 'No second pair was asked for.');
  },
  'Blind: ten minutes on Leaderboards end an unheard pair': async open => {
    const { page } = await blind(open); await pause(1500); await page.goto(new URL('/shootout?tab=rankings', page.url()).href); await started(page); await pause(1500);
    await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 11 * 60_000; }); await page.mouse.click(5, 400); await pause(1500);
    const age = await page.evaluate(() => Date.now() - JSON.parse(localStorage['target-lab-page-state']).lastActiveAt); assert.ok(age > 10 * 60_000, `A click on Leaderboards counted as listening (${Math.round(age / 1000)} s).`);
  },
  'Blind: storage that refuses every new entry does not pause the test': async open => {
    const { page, server } = await blind(open, { storage: { 'target-lab-voter': '00000000-0000-4000-8000-000000000002', 'target-lab-page-state': { testMode: 'blind' } }, init: () => { Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); }; } });
    await pause(3500); assert.doesNotMatch(await words(page), /Test Paused/i); await press(page, /^Play both/); await ballotOpen(page); assert.equal(count(server, 'POST /api/trials'), 1, 'One pair was asked for.');
  },

  'Open: an own song, both sounds by name, and a reload that keeps the pair': async open => {
    const page_state = { testMode: 'open', pair: ['check-deep', 'check-warm'] }, { page } = await open('/listen?mode=open', { shapes: ['Bass', 'Presence', 'Warm', 'Deep'], storage: { 'target-lab-page-state': page_state } }); await ready(page);
    const pair = () => page.locator('.yy-tile').allInnerTexts().then(list => list.map(text => /Made Up \w+/.exec(text)?.[0])), before = await pair(); assert.deepEqual(before, ['Made Up Deep', 'Made Up Warm'], 'The stored pair is shown.');
    await press(page, page.locator('.yy-song').first()); await press(page, 'My Music'); await page.locator('dialog[open] input[type=file]:not([webkitdirectory])').first().setInputFiles(songFile('beat', 24)); await pause(700); await page.keyboard.press('Escape');
    await hearBoth(page); await page.reload(); await ready(page); assert.deepEqual(await pair(), before, 'A reload keeps the pair.');
  },
  'Blind: headphones that another tab or Sync adds survive the next change, and a removed one stays removed': async open => {
    const LIST = 'target-lab-measurements', { page, context } = await open('/shootout?tab=measurements'), other = await context.newPage(); await started(page); await other.goto(new URL('/theme-init.js', page.url()).href);
    const list = () => page.evaluate(key => JSON.parse(localStorage[key]), LIST), add = (where, id) => where.evaluate(([key, id]) => { const rows = JSON.parse(localStorage[key]); localStorage[key] = JSON.stringify([...rows, { ...rows[0], id, name: `Extra ${id}`, device: `Extra ${id}`, otherAccount: 'earlier' }]); }, [LIST, id]);
    const remove = async name => { await page.getByRole('button', { name: `Remove ${name}`, exact: true }).first().click(SLOW); await page.getByRole('button', { name: 'Remove permanently' }).first().click(SLOW); await pause(400); };
    const [own] = await list(); await add(other, 'one'); await page.getByText('Extra one').first().waitFor(SLOW); await add(other, 'two'); await page.getByText('Extra two').first().waitFor(SLOW);
    // Sync writes in this tab, where no storage event tells the page.
    await add(page, 'three'); await remove('Extra one'); const rows = await list(); assert.deepEqual(rows.map(row => row.id), [own.id, 'two', 'three']); assert.deepEqual(rows.slice(1).map(row => row.otherAccount), ['earlier', 'earlier'], 'Fields this page does not know stay.');
    await other.evaluate(key => { localStorage[key] = JSON.stringify(JSON.parse(localStorage[key]).filter(row => row.id !== 'two')); }, LIST); await page.getByText('Extra two').first().waitFor({ ...SLOW, state: 'detached' });
    await remove('Extra three'); assert.deepEqual((await list()).map(row => row.id), [own.id], 'The row that the other tab removed does not come back.');
  },

  'Blind and Open: headphones added elsewhere leave a round alone, changed ones end it': async open => {
    for (const mode of ['blind', 'open']) {
      const { page, server } = await open(`/listen?mode=${mode}`, { storage: { 'target-lab-page-state': { testMode: mode, openPassageRequired: true } } }); await ready(page); if (mode === 'open') { await press(page, /^(Play|Listen to) (Sound A|A: )/); await playing(page); } await page.locator('button:not(:disabled)', { hasText: /^Play both/ }).first().waitFor(SLOW); await press(page, /^Play both/); await ballotOpen(page); const issued = count(server, 'POST /api/trials');
      const change = edit => page.evaluate(code => { const key = 'target-lab-measurements', rows = JSON.parse(localStorage[key]); localStorage[key] = JSON.stringify(new Function('rows', code)(rows)); window.dispatchEvent(new Event('yinyang-data-changed')); }, edit);
      await change('return [...rows, { ...rows[0], id: "more", name: "More" }]'); await change('rows[0].notes = "New pads"; return rows'); await pause(1200);
      assert.equal(await button(page, 'Prefer A').isEnabled(), true, `${mode}: the ballot stays open.`); assert.equal(count(server, 'POST /api/trials'), issued, `${mode}: no second pair is asked for.`);
      await change('rows[0].points = rows[0].points.map(([hz, db]) => [hz, db + (hz < 200 ? 6 : 0)]); return rows'); await page.getByText('Your headphones changed in another tab or through Sync').first().waitFor(SLOW); assert.equal(await button(page, 'Prefer A').isEnabled().catch(() => false), false, `${mode}: what was heard does not count for the changed headphones.`);
      if (mode === 'blind') { await page.waitForFunction(() => document.querySelector('.yy-tile:not(:disabled)'), null, SLOW); await pause(800); assert.equal(count(server, 'POST /api/trials'), issued + 1); }
      assert.equal(await page.getByText('Your headphones changed in another tab or through Sync').first().isVisible(), true, `${mode}: the reason is still there with the next pair.`);
      await page.context().close();
    }
  },

  'Blind and Open: a result and its description stay when the headphones are removed elsewhere, and an edit does not bring them back': async open => {
    const LIST = 'target-lab-measurements', gone = page => page.evaluate(key => { localStorage[key] = '[]'; window.dispatchEvent(new Event('yinyang-data-changed')); }, LIST);
    for (const mode of ['blind', 'open']) {
      const { page, server } = await open(`/listen?mode=${mode}`, { storage: { 'target-lab-page-state': { testMode: mode, openPassageRequired: true } }, answers: { 'POST /api/comparison-choices': { ok: true }, 'POST /api/feedback': { ok: true } } }); await ready(page); if (mode === 'open') { await press(page, /^(Play|Listen to) (Sound A|A: )/); await playing(page); }
      await page.locator('button:not(:disabled)', { hasText: /^Play both/ }).first().waitFor(SLOW); await vote(page, 'Prefer A'); await canGoOn(page); await press(page, 'EQ, downloads, notes'); await press(page, 'Describe what you heard'); await press(page, 'Too bright');
      await gone(page); await pause(1000); assert.equal(await button(page, 'Too bright').getAttribute('aria-pressed'), 'true', `${mode}: an unsent description stays.`); assert.equal(await page.getByRole('combobox', { name: 'Make EQ settings for' }).isVisible(), true, `${mode}: the EQs of the result stay.`); await press(page, page.locator('.describe-submit')); await page.locator('.describe-message').getByText(/submitted/).waitFor(SLOW); assert.equal(count(server, 'POST /api/feedback'), 1);
      await page.keyboard.press('Escape'); await press(page, 'Next pair'); await page.getByText('Select a headphone measurement before starting a test.').first().waitFor(SLOW); await page.context().close();
    }
    const { page } = await open('/shootout?tab=measurements'); await started(page); await page.getByRole('button', { name: 'Edit Test Headphones' }).first().click(SLOW); await page.locator('input[name=name]').fill('New name'); await gone(page); await page.getByRole('button', { name: 'Save changes' }).click(SLOW);
    await page.getByText('These headphones were removed in another tab or through Sync').first().waitFor(SLOW); assert.equal(await page.locator('input[name=name]').inputValue(), 'New name', 'What was typed stays.'); assert.equal(await page.evaluate(key => localStorage[key], LIST), '[]');
  },
  'Open and Blind: with Song Details off no request names the song, the own result does': async open => {
    const choices = { syncEnabled: false, historicalStudies: [], communityEnabled: false, protectedAccount: false, personalResearchEnabled: false, nickname: '', publicUsername: '', submissionsEnabled: true, shareMusic: false, agreementVersion: '2026-10-18-v7', agreedAt: 1, activityMonitoringEnabled: false, activityMonitoringVersion: null, sharedAdmin: false, testOnly: false, consentTestOnly: false };
    for (const [mode, sends] of [['open', 'POST /api/comparison-choices'], ['bring', 'POST /api/votes']]) {
      const { page, server } = await open(`/listen?mode=${mode}`, { storage: { 'target-lab-page-state': { testMode: mode, openPassageRequired: true, researchPassageRequired: true } }, answers: { 'GET /api/my-data?view=choices': choices, 'GET /api/suggestions': [{ id: 's', title: 'Secret Demo', artist: 'Hidden Artist', album: 'Hidden Album', recordingId: 'rec-1', note: '' }], 'POST /api/comparison-choices': { ok: true }, 'POST /api/feedback': { ok: true } } });
      await page.waitForFunction(() => { const area = document.querySelector('.yy-play-area'); return area && !area.hidden; }, null, SLOW);
      await pause(1000); if (!await page.locator('dialog[open]').count()) await press(page, page.locator('.yy-song').first()); await pause(300); const mine = button(page, 'My Music'); if (await mine.count()) await press(page, mine);
      await page.locator('dialog[open] input[type=file]:not([webkitdirectory])').first().setInputFiles({ ...songFile('beat', 24), name: 'Hidden Artist - Secret Demo.wav' }); await pause(1200); await page.keyboard.press('Escape'); await ready(page);
      await page.locator('button:not(:disabled)', { hasText: /^Play both/ }).first().waitFor(SLOW); await vote(page, 'Prefer A'); await canGoOn(page);
      await press(page, 'EQ, downloads, notes'); await press(page, 'Describe what you heard'); await press(page, 'Too bright'); await press(page, page.locator('.describe-submit')); await page.locator('.describe-message').getByText(/submitted/).waitFor(SLOW);
      for (const call of ['POST /api/listening-runs', sends, 'POST /api/feedback']) assert.equal(count(server, call), 1, `${mode}: ${call}`);
      assert.doesNotMatch(JSON.stringify(server.sent), /Secret Demo|Hidden A|rec-1|sha256/, `${mode}: nothing that names the song or its file is sent.`); assert.equal(server.sent.find(row => row.call === 'POST /api/listening-runs').body.researchContext.songChoice, 'picked');
      assert.equal(await page.evaluate(() => JSON.parse(localStorage['target-lab-trials']).at(-1).songTitle), 'Secret Demo'); await page.context().close();
    }
  },

  'Personal, Blind and Open: a stopped EQ engine costs no pair and no vote': async open => {
    // Every EQ worker stops as soon as it gets work: always until the first reload, or once the check says so.
    const init = () => { const first = !sessionStorage.eqStopped, Real = Worker; sessionStorage.eqStopped = '1'; window.__eqStops = first && !location.search.includes('mode=open');
      window.Worker = class extends Real { constructor(url, ...rest) { super(url, ...rest); this.eq = /autoeq/.test(String(url)); } postMessage(...message) { if (this.eq && window.__eqStops) setTimeout(() => this.dispatchEvent(new ErrorEvent('error')), 20); else super.postMessage(...message); } }; };
    const stopped = /The EQ engine stopped\. Reload the page/, silent = page => page.evaluate(() => document.querySelector('.yy-deck audio').paused), shapes = ['Bass', 'Presence', 'Warm', 'Deep'];
    for (const start of [personal, blind]) {
      const { page, server, names } = await start(open, { init, shapes }), pair = async () => start === personal ? (await saved(page)).pending : page.evaluate(() => { const { pair, trialId } = JSON.parse(localStorage['target-lab-page-state']); return [pair, trialId]; });
      await page.locator('.yy-deck').getByText(stopped).waitFor(SLOW); const before = await pair(); await press(page, page.locator('.yy-play')); await press(page, page.locator('.yy-tile[data-tone=b]')); await pause(700);
      assert.equal(await silent(page), true, 'Nothing plays without its EQ.'); assert.equal(await button(page, 'Prefer A').isDisabled(), true, 'No vote for a pair nobody heard.'); assert.deepEqual(await mentions(page, names), [], 'The names stay hidden.');
      await page.reload(); await ready(page); assert.deepEqual(await pair(), before, 'A reload keeps the pair.'); if (start === blind) assert.equal(count(server, 'POST /api/trials'), 1, 'No second pair was asked for.');
      assert.equal(server.sent.filter(row => /votes|listening-runs|personal/.test(row.call)).length, 0, 'Nothing was sent as a vote.'); if (start === blind) await vote(page, 'Prefer A'); else { await hearBoth(page); await press(page, 'Prefer A'); } await canGoOn(page);
    }
    const { page } = await open('/listen?mode=open', { init, shapes }); await ready(page); await press(page, page.locator('.yy-tile[data-tone=a]')); await playing(page); await page.evaluate(() => { window.__eqStops = true; });
    await page.getByRole('combobox', { name: 'Target A' }).selectOption('check-warm'); await page.locator('.yy-deck').getByText(stopped).waitFor(SLOW); await pause(500); assert.equal(await silent(page), true, 'The sound of the target before does not go on under the new name.');
  },
  'shared shootout: curves that were shown, or picks sent in another tab, keep a later run out of the blind totals': async open => {
    const { page, server } = await shared(open, ['noise']), show = page.getByRole('checkbox', { name: /Show the curves/ });
    const second = await page.context().newPage(); await second.goto(page.url(), SLOW); await second.getByRole('button', { name: 'Start listening' }).waitFor(SLOW);
    await show.check(SLOW); await press(page, 'Start listening'); await sideReady(page); await page.reload(SLOW); await page.getByText('The curves were already shown in this browser').waitFor(SLOW); assert.equal(await show.isChecked(), false);
    await press(page, 'Start listening'); await sharedRound(page); await page.locator('.es-reveal').waitFor(SLOW);
    await press(second, 'Start listening'); await sharedRound(second); await second.getByText('Extra runs are not recorded').first().waitFor(SLOW);
    assert.deepEqual(server.sent.filter(row => /votes$/.test(row.call)).map(({ body }) => [body.sighted, body.practice]), [[true, false], [true, true]]);
  },
  'shared shootout: a sound that could not be measured is not played, and can be tried again': async open => {
    const { page } = await shared(open, ['noise', 'beat']); let refused = 0, refuse = true;
    await page.context().route(/song-peaks\.worker/, route => { if (refuse) { refused++; return route.abort(); } return route.fallback(); });
    await page.reload(SLOW); await press(page, 'Start listening'); await page.getByText('could not be set equally loud').waitFor(SLOW); assert.ok(refused > 1, 'It is tried twice.');
    assert.match(await focused(page), /This Sound Did Not Load/); refuse = false; await press(page, 'Try again'); await sharedRound(page); await sideReady(page); assert.match(await page.locator('.es-progress').innerText(), /Round 2 of 2/);
  },
  'create a shootout: the focus moves to its links': async open => {
    const targets = ['One', 'Two', 'Three'].map((name, index) => ({ id: `t${index}`, name: `Made Up ${name}`, credit: 'Browser check', license: 'MIT' }));
    const { page } = await open('/share-shootout', { answers: { 'GET /api/embed-shootouts': { targets, min: 2, max: 4 }, 'POST /api/embed-shootouts': { id: 'abcdefghjk', manageKey: 'made-up' } } }); await started(page);
    for (const name of ['One', 'Two']) { const box = page.getByRole('checkbox', { name: `Made Up ${name}` }); await box.waitFor(SLOW); await box.focus(); await page.keyboard.press('Space'); }
    await press(page, 'Create shootout'); await page.getByRole('heading', { name: 'Share It.' }).waitFor(SLOW); await pause(200);
    assert.match(await focused(page), /Share It/, 'The form is gone, so the focus belongs to what replaced it.');
  },
  'create a shootout: a refused one keeps the focus on its button': async open => {
    const targets = ['One', 'Two'].map((name, index) => ({ id: `t${index}`, name: `Made Up ${name}`, credit: 'Browser check', license: 'MIT' }));
    const { page, server } = await open('/share-shootout', { answers: { 'GET /api/embed-shootouts': { targets, min: 2, max: 4 } }, server: { 'embed-shootouts': async (route, request) => { if (request.method() !== 'POST') return false; await pause(1500); await route.fulfill({ status: 503, json: { error: 'Refused for the check.' } }); return true; } } }); await started(page);
    for (const name of ['One', 'Two']) { const box = page.getByRole('checkbox', { name: `Made Up ${name}` }); await box.waitFor(SLOW); await box.focus(); await page.keyboard.press('Space'); }
    await press(page, 'Create shootout'); await button(page, 'Creating…').waitFor(SLOW); await page.keyboard.press('Enter'); assert.match(await focused(page), /Creating/, 'The button keeps the focus while it waits.');
    await page.locator('.es-error').waitFor(SLOW); assert.match(await focused(page), /Create shootout/); assert.equal(count(server, 'POST /api/embed-shootouts'), 1, 'A second press while it waits sends nothing.');
  },
  'shared shootout: over the listener limit the targets are shown and the run is not called counted': async open => {
    const { page } = await shared(open, ['noise'], { server: { 'embed-shootouts/abcdefghjk/votes': async route => { await route.fulfill({ status: 201, json: { reveal: HIDDEN, stored: false, crowd: { runs: 2000, targets: [0, 1].map(index => ({ index, score: 1000, favorite: 1000 })) } } }); return true; } } });
    await press(page, 'Start listening'); await sharedRound(page); await page.locator('.es-reveal').getByText('Hidden Bass').waitFor(SLOW);
    assert.match(await words(page), /reached its listener limit, so your picks were not added/); assert.equal(await page.evaluate(() => localStorage['yinyang-embed-done-abcdefghjk'] ?? null), null, 'This browser does not count as a listener who was added.');
  },
  'shootout results: sounds are compared for two targets only': async open => {
    for (const size of [2, 3]) {
      const targets = [0, 1, 2].slice(0, size).map(index => ({ ...HIDDEN[index % 2], id: `t${index}`, name: `Made Up ${index + 1}` })), tally = { runs: 1, scores: targets.map(() => .5) };
      const summary = { runs: 1, sightedRuns: 0, decided: 1, targets: targets.map((_, index) => ({ index, wins: 0, losses: 0, ties: 1, comparisons: 1, score: .5, low: 0, high: 1, favorite: 0 })), pairs: [], sideBias: { decided: 0, pickedFirstShown: 0 }, repeatAgreement: null, byKind: { iem: tally }, bySignal: { noise: tally }, timeline: [] };
      const { page } = await open(`/s/abcdefghjk/results#key=${'a'.repeat(43)}`, { answers: { 'GET /api/embed-shootouts/abcdefghjk/results': { id: 'abcdefghjk', title: 'Made Up', createdAt: 1, expiresAt: Date.now() + 1e9, targets, summary, runs: [], ownerShare: { enabled: false, at: null, notice: null, currentNotice: '' } } } });
      await page.getByRole('heading', { name: 'By Listening Setup' }).waitFor(SLOW); assert.equal(await page.getByRole('heading', { name: 'By Sound' }).count(), size === 2 ? 1 : 0); assert.equal(/sounds cannot be compared/.test(await words(page)), size !== 2);
    }
  },
  'Blind: a browser that saves nothing is told so, gets no pair and can go on with Open': async open => {
    const { page, server } = await open('/listen?mode=blind', { storage: { 'target-lab-page-state': { testMode: 'blind' } }, init: () => { window.__save = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); }; } });
    const reason = page.getByText('Blind needs to save an ID in this browser'); await reason.waitFor(SLOW); await said(page); await press(page, 'Try again'); await pause(700);
    assert.match((await said(page)).join(' '), /Blind needs to save an ID/, 'The same reason is read out again.'); assert.match(await focused(page), /Try again/); assert.equal(count(server, 'POST /api/trials'), 0, 'Without a saved ID nothing is sent.');
    await page.evaluate(() => { Storage.prototype.setItem = window.__save; }); await press(page, 'Try again'); await ready(page); assert.equal(count(server, 'POST /api/trials'), 1); await page.context().close();
    for (const reminder of [false, true]) {
      const next = await open('/listen?mode=blind', { storage: { 'target-lab-page-state': { testMode: 'blind' }, 'target-lab-sound-check-skip': String(!reminder) }, init: () => { Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); }; } });
      await next.page.getByText('Blind needs to save an ID in this browser').waitFor(SLOW); await press(next.page, 'Start an Open Comparison'); if (reminder) await press(next.page, /ready to listen/); await ready(next.page); await pause(300);
      assert.ok(await inPlayer(next.page), `Focus is in the player ${reminder ? 'after' : 'without'} the reminder.`); assert.match(next.page.url(), /mode=open/); assert.equal(count(next.server, 'POST /api/trials'), 0); await next.page.context().close();
    }
  },
  'song suggestion: a saved one is not reported as failed': async open => {
    const { page, server } = await open('/music-library?view=suggestions', { answers: { 'POST /api/suggestions': { ok: true } } }); await started(page); await page.getByLabel('Song title').waitFor(SLOW);
    server.suggestions = async (route, request) => { if (request.method() !== 'GET') return false; await route.fulfill({ status: 500, json: {} }); return true; };
    await page.getByLabel('Song title').fill('A Song'); await page.getByLabel('Artist', { exact: true }).fill('Somebody'); await press(page, 'Suggest song'); await page.locator('.song-suggestion-message').waitFor(SLOW);
    assert.equal(count(server, 'POST /api/suggestions'), 1); assert.match(await page.locator('.song-suggestion-message').innerText(), /added/, 'It was saved; only the list could not be read again.');
  },
  'shared shootout: three rounds by keyboard, names hidden, one failed sending': async open => {
    let refused = false; const { page, server } = await shared(open, ['beat', 'noise', 'pad'], { server: { 'embed-shootouts/abcdefghjk/votes': async route => { if (refused) return false; refused = true; await route.fulfill({ status: 503, json: { error: 'Your picks could not be saved. Try again.' } }); return true; } } });
    const inCard = () => page.evaluate(() => document.activeElement !== document.body && !!document.activeElement.closest('.es-card')); await press(page, 'Start listening');
    for (let round = 0; round < 3; round++) { await sideReady(page); await pause(200); assert.ok(await inCard(), `Focus is in the card in round ${round + 1}.`); assert.deepEqual(await mentions(page, ['Hidden Bass', 'Hidden Treble']), []); await sharedRound(page); }
    const again = button(page, /try again/i); await again.waitFor(SLOW); assert.equal(await page.locator('[data-vote-choice=a]').isDisabled(), true, 'A finished run cannot get another vote.'); await press(page, again);
    await page.locator('.es-reveal').getByText('Hidden Bass').waitFor(SLOW); assert.ok(await inCard(), 'Focus is in the card at the results.');
    const sent = server.sent.filter(row => /votes$/.test(row.call)).map(row => row.body); assert.equal(sent.length, 2); assert.deepEqual(sent[1], sent[0], 'The repeat is the same run.'); assert.equal(sent[0].picks.length, 3); assert.equal(sent[0].sighted, false);
  },
  'shared shootout: each pick is sent for the target that was heard': async open => {
    const { page, server } = await shared(open, ['noise', 'noise', 'noise'], { record: true }), heard = [], range = (from, step) => Array.from({ length: 40 }, (_, i) => from + i * step); await press(page, 'Start listening');
    for (let round = 0; round < 3; round++) {
      await sideReady(page); await pause(300); await record(page);
      for (const side of ['a', 'b']) { await press(page, page.locator('.es-side-' + side)); await pause(400); await label(page, side); await pause(2600); await label(page, ''); }
      const { rate, moments, cut } = await recorded(page), [a, b] = ['a', 'b'].map(side => { const from = moments.find(row => row[3] === side)[0]; return bassOverTreble(cut(from, from + 2.4), rate, range(40, 2.5), range(5000, 125)); }); assert.ok(Math.abs(a - b) > 9, `The two targets sound different: ${a.toFixed(1)} and ${b.toFixed(1)} dB.`);
      heard.push(a > b ? 0 : 1); await page.waitForFunction(() => !document.querySelector('[data-vote-choice=a]').disabled, null, SLOW); await press(page, page.locator('[data-vote-choice=a]'));
    }
    await page.locator('.es-reveal').getByText('Hidden Bass').waitFor(SLOW); const { picks } = server.sent.find(row => /votes$/.test(row.call)).body;
    assert.deepEqual(picks.map(({ round, winner }) => winner === 'a' ? round % 2 : 1 - round % 2), heard, 'Sound A was chosen in every round.');
  },
  'shared shootout: the drawing does not show which sound has more bass': async open => {
    const { page } = await shared(open, ['noise', 'noise', 'noise'], { init: () => { window.__drawn = { a: [], b: [] }; for (const name of ['getFloatFrequencyData', 'getByteFrequencyData']) { const read = AnalyserNode.prototype[name]; AnalyserNode.prototype[name] = function (data) { read.call(this, data); const side = document.querySelector('.es-side[aria-pressed=true]')?.classList.contains('es-side-b') ? 'b' : 'a'; if (window.__side === side) window.__drawn[side].push(Array.from(data, value => name.startsWith('getByte') ? value * (this.maxDecibels - this.minDecibels) / 255 : value)); }; } } });
    await press(page, 'Start listening'); await sideReady(page);
    for (const side of ['a', 'b', 'a', 'b']) { await press(page, page.locator('.es-side-' + side)); await pause(900); await page.evaluate(name => { window.__side = name; }, side); await pause(2500); await page.evaluate(() => { window.__side = ''; }); }
    const apart = await page.evaluate(() => { const mean = (rows, from, to) => { let sum = 0, count = 0; for (const row of rows) for (let i = Math.floor(from / 24000 * row.length); i < to / 24000 * row.length; i++) if (Number.isFinite(row[i])) { sum += row[i]; count++; } return sum / count; }; const { a, b } = window.__drawn; return a.length && b.length ? [[40, 160], [400, 2000], [5000, 14000]].map(([from, to]) => mean(a, from, to) - mean(b, from, to)) : [0]; });
    for (const difference of apart) assert.ok(Math.abs(difference) < 1, `The drawn sounds differ by ${apart.map(value => value.toFixed(1)).join(', ')} dB in bass, middle and treble.`);
  },

  'links: no underline at rest, on hover or in focus': async open => {
    const eq = { id: 'made', name: 'Made EQ', source: 'Made up', filters: [{ type: 'PK', hz: 1000, gain: 3, q: 1 }], preamp: -3 };
    for (const [path, prepare] of [['/', null], ['/miscellaneous', null], ['/music-library', async page => { await started(page); await press(page, page.locator('.library-recording-details summary').first()); await press(page, /^Listening EQ/); await press(page, 'Saved EQ'); await page.locator('.sound-saved select').selectOption('made'); await page.locator('.library-eq-remove').waitFor(SLOW); }]]) {
      const { page } = await open(path, { storage: { 'target-lab-library-eqs-v1': JSON.stringify([eq]) } }); await page.locator('main a').first().waitFor({ ...SLOW, state: 'attached' }); if (prepare) await prepare(page);
      const lines = () => page.evaluate(() => [...document.querySelectorAll('main *')].filter(node => node.getClientRects().length && getComputedStyle(node).textDecorationLine.includes('underline')).map(node => node.innerText?.trim().slice(0, 40)));
      assert.deepEqual(await lines(), [], `${path} at rest`);
      for (const link of await page.locator('main :is(a, summary, .library-eq-remove)').all()) { if (!await link.isVisible()) continue; await link.hover({ force: true }); assert.deepEqual(await lines(), [], `${path} on hover`); await link.focus(); assert.deepEqual(await lines(), [], `${path} in focus`); }
    }
  },
});
console.log('Listening works in the browser: homepage sample, Jukebox, Personal, Blind, Open and a shared shootout.');
