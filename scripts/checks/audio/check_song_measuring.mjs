// The listener's own song in a round: it is not heard before it is measured, because a choice counts only with A and B
// equally loud. A mono file is refused there, also one too long to decode, and is still measured in Advanced Tuning.
// Also: a pause does not click, and a player at rest draws nothing. Takes about two minutes.
// listening-browser.mjs says how to start it. Names after the command run only the checks that contain them.
import assert from 'node:assert/strict';
import { SLOW, pause, record, recorded, run, songFile, started } from '../listening-browser.mjs';

/** Holds the measurement back by so many milliseconds. */
const late = ms => `{ const Real = Worker; window.Worker = class extends Real { constructor(url, ...rest) { super(url, ...rest); this.held = /song-peaks/.test(String(url)); }
  postMessage(...message) { if (!this.held) return super.postMessage(...message); this.held = false; setTimeout(() => super.postMessage(...message), ${ms}); } }; }`;
const state = page => page.evaluate(() => { const audio = document.querySelector('.yy-deck audio'); return { heard: !audio.paused && audio.currentTime > 0, text: document.querySelector('.yy-deck').textContent }; });
const heard = page => page.waitForFunction(() => { const audio = document.querySelector('.yy-deck audio'); return audio && !audio.paused && audio.currentTime > .3; }, null, SLOW);
/** Counts the finished measurements. */
const measured = () => { window.__measured = 0; const Real = Worker; window.Worker = class extends Real { constructor(url, ...rest) { super(url, ...rest); if (/song-peaks/.test(String(url))) this.addEventListener('message', event => { if (event.data) window.__measured++; }); } }; };/** The left channel of a song as a mono file. */
function mono({ buffer, ...file }) {
  const frames = (buffer.length - 44) / 4, out = Buffer.alloc(44 + frames * 2), rate = buffer.readUInt32LE(24); buffer.copy(out, 0, 0, 44);
  out.writeUInt32LE(out.length - 8, 4); out.writeUInt16LE(1, 22); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) buffer.copy(out, 44 + i * 2, 44 + i * 4, 46 + i * 4);
  return { ...file, name: 'mono.wav', buffer: out };
}
async function own(page, file) {
  if (!await page.locator('dialog[open]').count()) await page.locator('.yy-song').first().click();
  await page.locator('dialog[open] input[type=file]:not([webkitdirectory])').first().setInputFiles(file); await pause(700); await page.keyboard.press('Escape');
}
async function personal(open, init) {
  const { page } = await open('/listen?mode=personal', { init, shapes: ['Bass', 'Presence', 'Warm', 'Deep'] }), main = page.locator('main');
  await main.getByLabel('Music source').selectOption('upload', SLOW);
  await page.waitForFunction(() => [...document.querySelectorAll('main button')].some(button => button.innerText.trim() === 'Start' && !button.disabled), null, SLOW);
  await main.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Not now', exact: true }).click({ timeout: 8000 }).catch(() => {});
  await page.locator('.yy-play').waitFor(SLOW); await pause(1000);
  return page;
}

await run({
  async 'a round waits for the measurement and says so'(open) {
    const page = await personal(open, late(70_000)); await own(page, songFile('beat', 30, 44100)); await page.locator('.yy-play').click();
    let said = false, asked = false;
    for (const end = Date.now() + 60_000; Date.now() < end; await pause(500)) {
      const now = await state(page); assert.ok(!now.heard, 'Nothing is heard before the song is measured');
      if (/Press Play to keep waiting/.test(now.text)) { asked = true; break; }
      said ||= /Measuring your song/.test(now.text);
    }
    assert.ok(said, 'The player says that the song is measured'); assert.ok(asked, 'After 45 seconds the player says what to do');
    await page.locator('.yy-play').click(); await heard(page);
    assert.doesNotMatch((await state(page)).text, /Press Play to keep waiting|Measuring your song/);
  },
  async 'a mono file is refused, also one too long to decode'(open) {
    for (const seconds of [20, 1500]) {
      const page = await personal(open); await own(page, mono(songFile('beat', seconds, 8000)));
      await page.waitForFunction(() => /could not read this as a stereo file/.test(document.querySelector('.yy-deck').textContent), null, SLOW);
      await page.locator('.yy-play').click(); await pause(1500); assert.ok(!(await state(page)).heard, `${seconds} seconds of mono are not played`);
      await page.keyboard.press('Escape'); await own(page, songFile('beat', 20, 8000)); await page.locator('.yy-play').click(); await heard(page);
      assert.doesNotMatch((await state(page)).text, /could not read this as a stereo file/, 'A stereo file chosen next plays');
    }
  },
  async 'Advanced Tuning measures a mono file'(open) {
    const { page } = await open('/preference-tuning?mode=advanced', { init: measured }), input = page.locator('.pt-file-btn input[type=file]:not([webkitdirectory])').first();
    await input.waitFor({ ...SLOW, state: 'attached' }); await started(page); await pause(4000); await input.setInputFiles(mono(songFile('beat', 20, 44100)));
    await page.waitForFunction(() => window.__measured === 1, null, SLOW);
  },
  async 'a pause does not click'(open) {
    const { page } = await open('/listen?mode=open', { record: true, init: measured }); await page.locator('.yy-tile:not(:disabled)').first().waitFor(SLOW); await pause(1000);
    await page.locator('.yy-song').first().click(); await page.getByRole('button', { name: 'My Music', exact: true }).click(); await own(page, songFile('tone', 60));
    const play = page.locator('.yy-play'); await play.click(); await heard(page);
    // Until then the song plays quietly, and becoming louder is not a click.
    await page.waitForFunction(() => window.__measured === 1, null, SLOW); await pause(2000); await record(page); await pause(1000);
    for (let i = 0; i < 5; i++) { await play.click(); await pause(700 + 37 * i); await play.click(); await pause(1000 + 53 * i); }
    const { moments, cut } = await recorded(page), step = sound => { let most = 0; for (let i = 2; i < sound.length; i++) most = Math.max(most, Math.abs(sound[i] - sound[i - 2])); return most; };
    const from = moments[0][0], steady = step(cut(from, from + .9)), all = step(cut(from, moments.at(-1)[0]));
    assert.ok(steady > 0 && all < steady * 1.5, `The largest step in the sound is ${(all / steady).toFixed(1)} times the one of the song`);
  },
  async 'a player at rest draws nothing'(open) {
    const init = () => { window.__frames = 0; const real = window.requestAnimationFrame; window.requestAnimationFrame = draw => real(time => { window.__frames++; draw(time); }); };
    const { page } = await open('/listen?mode=open', { init }); await page.locator('.yy-tile:not(:disabled)').first().waitFor(SLOW); await pause(4000);
    const frames = async () => { const before = await page.evaluate(() => window.__frames); await pause(3000); return await page.evaluate(() => window.__frames) - before; };
    assert.ok(await frames() < 5, 'Before Play'); await page.locator('.yy-play').click(); await heard(page); assert.ok(await frames() > 5, 'The spectrum moves while music plays');
    await page.locator('.yy-play').click(); await pause(2500); assert.ok(await frames() < 5, 'After a pause');
  },
});
