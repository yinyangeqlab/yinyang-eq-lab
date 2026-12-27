// Shared by the browser checks for listening: made-up headphones, targets and songs. Every server call is answered here,
// so a check needs no account or database, and nothing is sent, saved or heard. browser.mjs says how to start them.
import assert from 'node:assert/strict';
import { launch as start, origin, pause, SLOW } from './browser.mjs';

export { origin, pause, SLOW };
export const launch = () => start('--disable-webgl');

// Songs: a loop of eight seconds, repeated for as long as the song should be.
const TAU = 2 * Math.PI, LOOP_SECONDS = 8;
const noise = seed => () => { seed = seed + 0x6D2B79F5 >>> 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 2147483648 - 1; };
const LOOPS = {
  /** Deep bass on every beat, a hit between them and a quiet chord: unlike noise, its parts differ in level. */
  beat: rate => { const next = noise(1); return i => { const t = i / rate, beat = t % .5, hit = (t + .25) % .5; return .5 * Math.exp(-7 * beat) * Math.sin(TAU * (52 * beat + 2 * (1 - Math.exp(-30 * beat)))) + .1 * Math.exp(-40 * hit) * next() + .04 * (Math.sin(TAU * 220 * t) + Math.sin(TAU * 330 * t) + Math.sin(TAU * 2640 * t)); }; },
  /** Always equally loud, so a level that moves during playback comes from the page. */
  steady: () => { const next = noise(2); let low = 0; return () => { low += .2 * (next() - low); return .35 * low + .02 * next(); }; },
  /** Whole periods in every loop, so any other frequency in a recording is a click. */
  tone: rate => i => .3 * Math.sin(TAU * 220 * i / rate),
};
/** A WAV file that is made while it is read, so a long song needs no memory. */
export function song(kind, seconds, rate = 16000) {
  const frames = LOOP_SECONDS * rate, at = LOOPS[kind](rate), loop = Buffer.alloc(frames * 4), size = 44 + Math.round(seconds * rate) * 4, head = Buffer.alloc(44);
  for (let i = 0; i < frames; i++) { const value = Math.round(32767 * at(i)); loop.writeInt16LE(value, i * 4); loop.writeInt16LE(value, i * 4 + 2); }
  head.write('RIFF', 0); head.writeUInt32LE(size - 8, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(size - 44, 40);
  return { size, read(from = 0, to = size - 1) {
    const out = Buffer.alloc(to - from + 1);
    for (let i = from; i <= to;) {
      const [part, start] = i < 44 ? [head, i] : [loop, (i - 44) % loop.length], end = Math.min(part.length, start + to - i + 1);
      part.copy(out, i - from, start, end); i += end - start;
    }
    return out;
  } };
}
/** The same song as a file the listener opens. */
export const songFile = (kind, seconds, rate = 48000) => ({ name: `${kind}.wav`, mimeType: 'audio/wav', buffer: song(kind, seconds, rate).read() });

// Headphones that measure flat, and targets that differ from them by a known shape.
const HZ = Array.from({ length: 121 }, (_, i) => +(20 * 1000 ** (i / 120)).toFixed(3)), bell = (hz, at, db, wide) => db * Math.exp(-((Math.log2(hz / at) / wide) ** 2));
const SHAPES = { Bass: hz => 9 / (1 + (hz / 130) ** 4), Presence: hz => bell(hz, 3000, 7, .7), Warm: hz => bell(hz, 300, 5, 1), Deep: hz => bell(hz, 32, 9, .6) };
const HEADPHONES = { id: '00000000-0000-4000-8000-000000000001', name: 'Test Headphones', device: 'Test Headphones', type: 'oe', rig: 'Test', fit: '', notes: '', source: '', origin: 'imported', driverType: '', researchContributionId: '',
  points: HZ.map(hz => [hz, 0]), singlePoints: HZ.map(hz => [hz, 0]), responseFileName: '', leftFileName: '', rightFileName: '', channelMatchFileName: '', channelMatchMode: 'auto', createdAt: 1 };
const target = shape => ({ id: `check-${shape.toLowerCase()}`, name: `Made Up ${shape}`, creator: 'Browser check', description: '', curveKind: 'original', parentTargetId: null, rating: 1500, wins: 0, losses: 0, createdAt: 1,
  status: 'approved', reviewReason: '', headphoneType: 'oe', referenceSystem: 'Unknown', submissionKind: 'target', comparisonGroup: null, groupPlace: null, measurement: null, points: HZ.map(hz => [hz, +SHAPES[shape](hz).toFixed(3)]) });
const NOBODY = { voteCount: 0, participantGroups: 0, uncertainty: '', components: 0, connected: true, placeRule: '', rows: [] };

/** Opens a page as a listener with stored headphones. `answers` replaces single server answers. `server` can be changed while
 * the page is open: a call set to a number answers with that status, "hang" never answers, a function answers itself when it
 * returns true, and `server.sent` lists what was sent. */
export async function listener(browser, path, { width = 1280, height = 900, theme = 'dark', shapes = ['Bass', 'Presence'], storage = {}, init, server = {}, answers: other = {}, seconds = 200, sound = 'beat', touch = false, record = false, hold = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, serviceWorkers: 'block', reducedMotion: 'reduce', bypassCSP: record }), page = await context.newPage(), music = song(sound, seconds);
  Object.assign(server, { sent: [], songs: [], unexpected: [], shapes, ...server });
  const answers = {
    'GET /api/maintenance': { id: '', active: false, message: '', pauseSubmissions: false, expiresAt: null, enabled: false, lockedFeatures: [] },
    'GET /api/listen-session': { listening: true },
    'GET /api/my-data?view=choices': { syncEnabled: false, historicalStudies: [], communityEnabled: false, protectedAccount: false, personalResearchEnabled: false, nickname: '', publicUsername: '', submissionsEnabled: true, shareMusic: true,
      agreementVersion: '2026-10-18-v7', agreedAt: Date.now(), activityMonitoringEnabled: false, activityMonitoringVersion: null, sharedAdmin: false, testOnly: false, consentTestOnly: false },
    'GET /api/my-data?view=name': { nickname: '', publicUsername: '' },
    'GET /api/targets': () => server.shapes.map(target),
    'GET /api/research': { methodology: 'participant-balanced-fractional-bt-v2', fileMatching: '', reasonCounts: {}, all: NOBODY, random: NOBODY, bring: NOBODY, verified: NOBODY },
    'GET /api/suggestions': [],
    'GET /api/music-votes': { totals: { keep: 0, pass: 0 }, byTrack: {}, mine: {}, signedIn: true, testOnly: false },
    'GET /api/personal-research': { enabled: false, token: null, testOnly: false, ownerProfile: false },
    'GET /api/community-preferences/personal': { enabled: false, token: null, testOnly: false, ownerProfile: false },
    'POST /api/trials': () => ({ trialId: crypto.randomUUID(), pair: server.shapes.slice(0, 2).map(shape => target(shape).id), protocolVersion: 'joint-20-passage-level-v1' }),
    'POST /api/listening-runs': { ok: true, countedInFreeListening: false },
    'POST /api/votes': { ok: true },
    ...other,
  };
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== origin) return /^(data|blob):/.test(url.href) ? route.continue() : route.abort();
    if (/^\/(api\/listening-audio|__local-listening-pool|music\/shantae)\//.test(url.pathname)) {
      const range = /bytes=(\d+)-(\d*)/.exec(request.headers().range ?? ''), from = range ? +range[1] : 0, to = Math.min(range?.[2] ? +range[2] : music.size - 1, music.size - 1);
      server.songs.push({ path: url.pathname, bytes: range ? [from, to] : 'all' });
      if (server.audio) return route.fulfill({ status: server.audio, body: '' });
      return route.fulfill({ status: range ? 206 : 200, headers: { 'content-type': 'audio/wav', 'accept-ranges': 'bytes', ...(range ? { 'content-range': `bytes ${from}-${to}/${music.size}` } : {}) }, body: music.read(from, to) });
    }
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const call = `${request.method()} ${url.pathname}`, name = call + url.search, rule = server[url.pathname.slice(5)];
    if (request.method() !== 'GET') server.sent.push({ call, body: (() => { try { return request.postDataJSON(); } catch { return request.postData(); } })() });
    if (typeof rule === 'function' && await rule(route, request)) return;
    if (rule === 'hang') return;
    if (typeof rule === 'number') return route.fulfill({ status: rule, json: { error: 'This was refused for the check.' } });
    const answer = answers[name] ?? answers[call];
    if (answer) return route.fulfill({ status: request.method() === 'GET' ? 200 : 201, json: typeof answer === 'function' ? answer() : answer });
    if (url.pathname === '/api/activity') return route.fulfill({ status: 204 });
    server.unexpected.push(name); return route.fulfill({ status: 404, json: { error: 'Not found.' } });
  });
  await page.addInitScript(([items, siteTheme]) => {
    window.__said = [];
    const say = node => { const region = node?.closest?.('[role=status], [role=alert], [aria-live]:not([aria-live=off])'), text = region?.textContent.replace(/\s+/g, ' ').trim(); if (text && window.__said.at(-1) !== text) window.__said.push(text); };
    new MutationObserver(changes => { for (const { target, addedNodes } of changes) { say(target.nodeType === 1 ? target : target.parentElement); for (const node of addedNodes) if (node.nodeType === 1) { say(node); node.querySelectorAll('[role=status], [role=alert]').forEach(say); } } }).observe(document, { subtree: true, childList: true, characterData: true });
    try {
      if (sessionStorage.checkStarted) return; sessionStorage.checkStarted = '1';
      localStorage.setItem('yinyang-display-preferences', JSON.stringify({ siteTheme }));
      for (const [key, value] of Object.entries(items)) localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    } catch { /* A check may block storage. */ }
  }, [{ 'target-lab-measurements': [HEADPHONES], 'target-lab-active-measurement': HEADPHONES.id, 'target-lab-sound-check-skip': 'true', ...storage }, theme]);
  if (record) await page.addInitScript(tap);
  if (init) await page.addInitScript(init);
  const errors = []; page.on('pageerror', error => errors.push(String(error).slice(0, 300)));
  // With `hold` the page is there, but its scripts come only after `letRun`: what a slow phone sees at first.
  let letRun = () => {}; if (hold) { const gate = new Promise(resolve => { letRun = resolve; }); await page.route('**/*', async route => { const request = route.request(); if (request.resourceType() === 'script' && !request.url().includes('/theme-init.js')) await gate; await route.fallback(); }); }
  await page.goto(origin + path, { ...SLOW, waitUntil: hold ? 'commit' : 'load' });
  return { page, context, server, errors, letRun, names: shapes.flatMap(shape => [target(shape).name, target(shape).id]) };
}

/** Runs in the page: copies everything it sends to the speakers, on the audio thread, so a busy computer loses nothing. */
function tap() {
  const code = `registerProcessor('tap', class extends AudioWorkletProcessor { constructor() { super(); this.data = new Float32Array(8192); this.at = 0; }
    process([input]) { for (let i = 0; i < 128; i++) for (const side of [0, 1]) this.data[2 * (this.at + i) + side] = (input[side] ?? input[0])?.[i] ?? 0; this.at += 128; if (this.at === 4096) { this.port.postMessage([currentFrame - 3968, this.data], [this.data.buffer]); this.data = new Float32Array(8192); this.at = 0; } return true; } });`;
  const source = URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), connect = AudioNode.prototype.connect, own = new WeakSet(), record = window.__record = { on: false, blocks: [], moments: [], label: '', context: null };
  AudioNode.prototype.connect = function (to, ...rest) {
    if (!(to instanceof AudioDestinationNode) || this.context instanceof OfflineAudioContext || own.has(this)) return connect.call(this, to, ...rest);
    const context = this.context, copy = context.createGain(); own.add(copy); connect.call(this, copy); connect.call(copy, to);
    context.audioWorklet.addModule(source).then(() => { const node = new AudioWorkletNode(context, 'tap', { numberOfOutputs: 1 }); own.add(node); node.port.onmessage = ({ data }) => { if (record.on && record.context === context) record.blocks.push(data); }; connect.call(copy, node); connect.call(node, to); record.context = context; });
    return to;
  };
  setInterval(() => { if (record.on && record.context) { const audio = document.querySelector('.yy-deck audio'), side = document.querySelector('.yy-tile[aria-pressed=true]')?.dataset.tone; record.moments.push([record.context.currentTime, audio && !audio.paused ? audio.currentTime : null, side ?? '', record.label]); } }, 10);
}
export const record = page => page.evaluate(() => { Object.assign(window.__record, { on: true, blocks: [], moments: [], label: '' }); });
/** Marks what is heard from now on. */
export const label = (page, text) => page.evaluate(value => { window.__record.label = value; }, text);
/** Everything sent to the speakers since `record`: left and right in turns, and a moment every 10 ms with the clock, the song's position, the side and the label. */
export async function recorded(page) {
  const { rate, first, moments, data } = await page.evaluate(() => {
    const record = window.__record, { blocks, moments } = record, first = blocks[0]?.[0] ?? 0, all = new Float32Array(((blocks.at(-1)?.[0] ?? 0) - first + 4096) * 2); record.on = false;
    // A page can have two paths to the speakers: what is heard is their sum.
    for (const [frame, block] of blocks) { const at = (frame - first) * 2; block.forEach((value, i) => { all[at + i] += value; }); }
    const bytes = new Uint8Array(all.buffer); let data = ''; for (let i = 0; i < bytes.length; i += 32768) data += String.fromCharCode(...bytes.subarray(i, i + 32768)); return { rate: record.context.sampleRate, first, moments, data: btoa(data) };
  });
  const bytes = Buffer.from(data, 'base64'), samples = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  return { rate, moments, /** The sound between two moments of the clock. */ cut: (from, to) => samples.subarray(Math.max(0, 2 * Math.round(from * rate - first)), Math.max(0, 2 * Math.round(to * rate - first))) };
}

/** How much stronger the bass is than the treble, in dB: it tells two EQs apart by their sound. The two notes are in the
 * made-up "beat" song. Noise needs many frequencies, because each one alone goes up and down. */
export function bassOverTreble(samples, rate, low = [52], high = [2640]) {
  const level = list => 10 * Math.log10(list.reduce((sum, hz) => { let re = 0, im = 0; for (let i = 0; i < samples.length; i += 2) { const at = Math.PI * hz * i / rate; re += samples[i] * Math.cos(at); im += samples[i] * Math.sin(at); } return sum + re * re + im * im; }, 1e-12) / list.length);
  return level(low) - level(high);
}

/** The page's scripts have taken over its buttons. */
export const started = page => page.waitForFunction(() => { const node = document.querySelector('main button, main input'); return node && Object.keys(node).some(key => key.startsWith('__react')); }, null, SLOW);
/** Presses a control with the keyboard, as someone without a mouse does. */
export async function press(page, name, key = 'Enter') { const control = typeof name === 'string' || name instanceof RegExp ? page.getByRole('button', { name, exact: typeof name === 'string' }).first() : name; await control.focus(SLOW); await page.keyboard.press(key); }
/** What has the focus, in words. */
export const focused = page => page.evaluate(() => { const node = document.activeElement; return node === document.body ? 'nothing' : (node.getAttribute('aria-label') ?? node.innerText ?? '').replace(/\s+/g, ' ').trim() || node.tagName; });
/** What a screen reader was told since the last call. */
export const said = page => page.evaluate(() => window.__said.splice(0));
/** Every place in the page where one of these names can be seen or read: text, labels and any other attribute. */
export const mentions = (page, names) => page.evaluate(words => {
  const found = [], look = (text, where) => { for (const word of words) if (text?.toLowerCase().includes(word.toLowerCase())) found.push(`${where}: ${text.trim().slice(0, 80)}`); };
  look(document.title, 'title'); look(location.href, 'address');
  for (const node of document.body.querySelectorAll('*')) {
    if (node.matches('script, style')) continue;
    for (const { name, value } of node.attributes) look(value, `${node.tagName.toLowerCase()}[${name}]`);
    for (const child of node.childNodes) if (child.nodeType === 3) look(child.data, node.tagName.toLowerCase());
    if ('value' in node && typeof node.value === 'string') look(node.value, `${node.tagName.toLowerCase()} value`);
  }
  return found;
}, names);

/** Runs named checks side by side and reports all of them, also after one has failed. */
export async function run(checks, { atOnce = 4 } = {}) {
  const only = process.argv[2]?.split(','), list = Object.entries(checks).filter(([name]) => !only || only.some(word => name.includes(word))), browser = await launch(), failed = [];
  assert.ok(list.length, 'No check has this name.');
  await Promise.all(Array.from({ length: Math.min(atOnce, list.length) }, async () => {
    for (let next = list.shift(); next; next = list.shift()) {
      const [name, check] = next, open = [];
      try { await check((path, options) => listener(browser, path, options).then(result => { open.push(result); return result; })); const errors = open.flatMap(result => result.errors); assert.deepEqual(errors, [], 'The page threw an error.'); console.log(`ok    ${name}`); }
      catch (error) { failed.push(name); console.log(`FAIL  ${name}\n      ${String(error.message).split('\n').slice(0, 6).join('\n      ')}`); if (process.env.BROWSER_CHECK_PICTURES) for (const [i, { page }] of open.entries()) await page.screenshot({ path: `${process.env.BROWSER_CHECK_PICTURES}/${name.replace(/\W+/g, '-')}-${i}.png` }).catch(() => {}); }
      for (const { context } of open) await context.close();
    }
  }));
  await browser.close();
  assert.deepEqual(failed, [], 'These browser checks failed.');
}
