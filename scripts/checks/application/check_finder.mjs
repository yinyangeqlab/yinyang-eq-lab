// The Peak & Dip Finder: marks follow what is heard, a finger can scroll past the graph, lines differ by more than shade,
// typed numbers are checked, moving the playhead does not write to the tab for every step, practice rounds are drawn one by
// one, and the keyboard focus never gets lost.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { all, mount, text } from './workflow-harness.mjs';

let count = 0;
const check = (value, message) => { assert.ok(value, message); count++; };
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const param = () => ({ value: 1, cancelScheduledValues() {}, setValueAtTime(value) { this.value = value; }, setTargetAtTime(value) { this.value = value; }, linearRampToValueAtTime(value) { this.value = value; }, exponentialRampToValueAtTime() {} });
const node = () => ({ connect(next) { return next ?? this; }, disconnect() {}, start() {}, stop() {}, setPeriodicWave() {}, gain: param(), frequency: param(), Q: param() });
/** Every audio context made by a page, so a check can move its clock. */
function audioContexts(delay) {
  const made = [];
  class AudioContext extends EventTarget {
    sampleRate = 48000; currentTime = 0; state = 'running'; destination = {};
    constructor() { super(); Object.assign(this, delay); made.push(this); }
    createGain() { return node(); }
    createBiquadFilter() { return node(); }
    createMediaElementSource() { return node(); }
    createAnalyser() { return { ...node(), getFloatTimeDomainData() {} }; }
    createChannelSplitter() { return node(); }
    createBufferSource() { return node(); }
    createOscillator() { return this.tone = node(); }
    async decodeAudioData() { return { duration: 12 }; }
    async resume() {}
    async close() { this.state = 'closed'; }
  }
  return { AudioContext, made };
}
/** Animation frames run only when the check asks for them. */
function animation() {
  let waiting = [];
  return { requestAnimationFrame: fn => waiting.push(fn), cancelAnimationFrame() { waiting = []; }, frame(time) { for (const fn of waiting.splice(0)) fn(time); } };
}

// Ranked marks: the frequency that was heard, not the one the audio clock has reached.
const sweepHz = seconds => Math.round(80 * (9800 / 80) ** (seconds / 12));
for (const [delay, heard, noted] of [[{ outputLatency: .2, baseLatency: .01 }, 2.8, false], [{ outputLatency: 0, baseLatency: .01 }, 2.99, true], [{}, 3, true]]) {
  const { AudioContext, made } = audioContexts(delay), { frame, ...frames } = animation(), focused = [], sent = [];
  let set = { id: 'fixture-round', stage: 1, count: 1, answer: null };
  const h = mount('site/app/ear-tuning/ranked-practice.tsx', {
    props: { detailsRef: { current: null }, stopRef: { current: null }, requestListening: action => action(), onBeforePractice() {} },
    imports: { 'react-dom': { createPortal: child => child }, './frequency-navigator': { default: 'frequency-navigator' }, './playback-keys': { useEarPlaybackKeys: () => () => {} } },
    host: { closest: () => null, focus() { focused.push(true); } },
    globals: { AudioContext, ...frames, fetch: async (url, options) => {
      if (options?.method === 'POST') { sent.push(JSON.parse(options.body)); set = { ...set, answer: { guesses: sent[0].guesses, bands: [], correct: false } }; }
      return { ok: true, arrayBuffer: async () => new ArrayBuffer(8), json: async () => options?.method === 'POST' ? { set } : { canPublish: true, username: 'Fixture', revision: 1, needsConsent: false, set } };
    } },
  });
  h.tree.props.children[0].props.onToggle({ currentTarget: { open: true } }); await flush(); h.render();
  h.button('Play sweep').props.onClick(); await flush(); h.render();
  h.button('Mystery').props.onClick(); h.render();
  made[0].currentTime = 3; frame(0); h.render();
  check(h.find(n => n.type === 'frequency-navigator').props.frequency === sweepHz(heard), `The ranked playhead shows the frequency heard ${JSON.stringify(delay)}`);
  check(text(h.tree).includes('Bluetooth can shift marks') === noted, 'A browser that reports no delay says that marks can shift');
  h.button('Mark peak here').props.onClick(); h.render();
  focused.length = 0; h.button('Submit guesses').props.onClick(); await flush(); frame(0);
  check(!focused.length, 'Nothing looks for the result before it is on the page'); h.render();
  check(sent[0].guesses[0].hz === sweepHz(heard), `A ranked mark is the frequency heard ${JSON.stringify(delay)}`);
  check(focused.length === 1 && all(h.tree, n => n.props?.role === 'status' && n.props.tabIndex === -1).length === 1, 'Keyboard focus goes to the result of a ranked round');
  h.unmount();
}

// Giving up counts as a public loss, so it asks first and sends nothing until the listener confirms.
{
  const sent = [], opened = [], focused = [], frames = animation(), opener = { focus() { focused.push('opener'); } };
  const body = {}, page = { body, activeElement: body, addEventListener() {}, removeEventListener() {} };
  let refuse = false;
  const set = { id: 'fixture-round', stage: 1, count: 1, answer: null };
  const h = mount('site/app/ear-tuning/ranked-practice.tsx', {
    props: { detailsRef: { current: null }, stopRef: { current: null }, requestListening: action => action(), onBeforePractice() {} },
    imports: { 'react-dom': { createPortal: child => child }, './frequency-navigator': { default: 'frequency-navigator' }, './playback-keys': { useEarPlaybackKeys: () => () => {} } },
    host: { closest: () => null, focus() { focused.push('result'); }, showModal() { opened.push('open'); }, close() { opened.push('closed'); } },
    globals: { requestAnimationFrame: frames.requestAnimationFrame, cancelAnimationFrame: frames.cancelAnimationFrame, document: page, fetch: async (url, options) => {
      if (options?.method === 'POST' && refuse) { page.activeElement = body; return { ok: false, json: async () => ({ error: 'Could not save.' }) }; }
      if (options?.method === 'POST') { sent.push(JSON.parse(options.body)); return { ok: true, json: async () => ({ set: { ...set, answer: { guesses: [], bands: [], correct: false } } }) }; }
      return { ok: true, json: async () => ({ canPublish: true, username: 'Fixture', revision: 1, needsConsent: false, set }) };
    } },
  });
  const dialog = () => h.find(n => n.type === 'dialog'), press = async () => { h.button('Give up and reveal').props.onClick({ currentTarget: opener }); await flush(); h.render(); };
  h.tree.props.children[0].props.onToggle({ currentTarget: { open: true } }); await flush(); h.render();
  await press();
  check(!sent.length && opened.join() === 'open', 'Give up and reveal asks before it sends anything');
  check(text(dialog()).includes('Give Up This Round?') && text(dialog()).includes('This counts as a ranked loss.'), 'The question names the ranked loss');
  h.button('Keep practicing').props.onClick(); dialog().props.onClose(); frames.frame(0); await flush();
  check(!sent.length && opened.join() === 'open,closed' && focused.join() === 'opener', 'Keep practicing sends nothing and goes back to the button');
  await press(); refuse = true; page.activeElement = { focus() { focused.push('pressed'); } };
  h.button('Give up').props.onClick(); h.render(); check(focused.join() === 'opener', 'Nothing takes the focus while the loss is saved'); await flush(); h.render();
  check(text(dialog()).includes('Could not save.') && focused.at(-1) === 'pressed', 'A refused give up says why and leaves the focus on its button');
  h.button('Keep practicing').props.onClick(); dialog().props.onClose(); await press();
  check(!text(dialog()).includes('Could not save.'), 'The question does not repeat an old error');
  refuse = false; h.button('Give up').props.onClick(); await flush(); h.render();
  check(sent.length === 1 && sent[0].action === 'answer' && !sent[0].guesses.length, 'A confirmed give up is sent once');
  check(focused.at(-1) === 'result' && !all(h.tree, n => n.type === 'dialog').length, 'After giving up, keyboard focus goes to the result');
  h.unmount();
}

// The Finder itself.
{
  const { AudioContext, made } = audioContexts({ outputLatency: .2 }), { frame, ...frames } = animation(), kept = [], timers = new Map();
  const audio = { pause() {}, addEventListener() {}, removeEventListener() {} };
  const h = mount('site/app/ear-tuning/page.tsx', {
    audio, open: ['AdjustmentNumber', 'AdjustmentWidth'],
    imports: { './guide': { default: 'ear-guide' }, './ranked-practice': { default: 'ranked-practice' }, './adjustment-handles': { gainLimit: () => 12 }, './frequency-navigator': { default: 'frequency-navigator' }, './peak-dip-icon': { default: 'peak-dip-icon' }, './playback-keys': { useEarPlaybackKeys: () => () => {} }, '@/lib/music-catalog': { listeningPool: [] } },
    globals: { AudioContext, ...frames, crypto, fetch: async () => ({ ok: true, json: async () => [] }),
      sessionStorage: { getItem: () => null, setItem: (key, value) => { if (key.startsWith('yinyang-peak-dip-finder')) kept.push(JSON.parse(value)); }, removeItem() {} },
      setTimeout: (fn, delay) => { const id = timers.size + 1; timers.set(id, { fn, delay }); return id; }, clearTimeout: id => { const timer = timers.get(id); if (timer) timer.fn = null; } },
  });
  const settle = () => { for (const timer of [...timers.values()]) { const fn = timer.fn; timer.fn = null; fn?.(); } };
  const navigator = () => h.find(n => n.type === 'frequency-navigator' && n.props.onSeek), press = key => ({ key, preventDefault() {} });
  h.render(); settle(); kept.length = 0;
  for (let hz = 1000; hz < 1010; hz++) { navigator().props.onSeek(hz); h.render(); }
  check(kept.length === 0, 'Playhead steps are not saved one by one'); settle();
  check(kept.length === 1 && kept[0].hz === 1009, 'The place of the playhead is saved once after a series of steps');
  navigator().props.onSeek(1500); h.render(); h.events.get('pagehide').forEach(fn => fn());
  check(kept.length === 2 && kept[1].hz === 1500, 'A step just before the page closes is saved');

  h.button('Mark peak at 1,500 Hz').props.onClick(); h.render();
  const field = () => h.find(n => n.type === 'input' && n.props.type === 'number' && n.props.min === 40), band = () => navigator().props.editor.bands[0].hz;
  const type = (value, key) => { field().props.onChange({ currentTarget: { value } }); h.render(); if (key) field().props.onKeyDown(press(key)); else field().props.onBlur(); h.render(); };
  type('5000', 'Enter'); check(band() === 5000 && field().props.value === 5000, 'Enter sets the frequency of an adjustment');
  type('90000', 'Enter'); check(band() === 5000 && field().props['aria-invalid'] && text(h.tree).includes('Use 40 to 16000 Hz'), 'A frequency outside the range is refused with a reason');
  field().props.onKeyDown(press('Escape')); h.render(); check(field().props.value === 5000 && !field().props['aria-invalid'], 'Escape brings back the frequency in use');
  type('39'); check(band() === 5000 && field().props['aria-invalid'], 'Leaving the field does not change a refused frequency');
  type('300'); check(band() === 300 && !field().props['aria-invalid'], 'Leaving the field sets a frequency within the range');
  check(h.find(n => n.type === 'input' && n.props.type === 'range' && n.props.max === 1).props['aria-valuetext'] === '10%', 'The listening level is read as a percentage');

  // Q and the edges of a band, at 2,400 Hz.
  type('2400', 'Enter');
  const width = label => h.find(n => n.type === 'label' && text(n) === label).props.children[1].props, q = () => navigator().props.editor.bands[0].q;
  const set = (label, value, key) => { width(label).onChange({ currentTarget: { value } }); h.render(); if (key) width(label).onKeyDown(press(key)); else width(label).onBlur(); h.render(); };
  const refused = (label, value, reason) => { const old = q(); set(label, value); check(q() === old && width(label)['aria-invalid'] && text(h.tree).includes(reason), `${label} ${value} is refused with a reason`); width(label).onKeyDown(press('Escape')); h.render(); };
  set('Q', '6', 'Enter'); check(q() === 6 && width('Q').value === 6, 'Enter sets Q'); set('Q', '7'); check(q() === 7, 'Leaving the field sets Q');
  refused('Q', '50', 'Use 0.1 to 20. Still 7.'); refused('Q', '0.01', 'Use 0.1 to 20. Still 7.');
  const { min, max } = width('Start (Hz)'), end = width('End (Hz)');
  refused('Start (Hz)', '9000', `Use ${min} to ${max} Hz.`); refused('Start (Hz)', '2390', `Use ${min} to ${max} Hz.`); refused('End (Hz)', '100', `Use ${end.min} to ${end.max} Hz.`);
  set('Start (Hz)', String(max), 'Enter'); check(q() === 20 && width('Start (Hz)').value === max, 'The nearest Start in the range is the narrowest band');
  set('End (Hz)', String(end.max), 'Enter'); check(q() === .1 && width('End (Hz)').value === end.max, 'The farthest End in the range is the widest band');
  check(!/\bkey=|\.blur\(/.test(fs.readFileSync('site/app/ear-tuning/adjustment-width.tsx', 'utf8')), 'No field is replaced or left while it is in use');
  type('300', 'Enter');

  // A sweep: the playhead follows by itself, and the page renders about ten times a second.
  h.button('Sweep · 12 s').props.onClick(); h.render(); h.find(n => n.type === '@/components/before-you-listen').props.onReady(); await flush(); h.render();
  const range = seconds => 2000 * 7 ** (seconds / 12);
  let renders = 0, last = navigator().props.frequency;
  for (let i = 0; i <= 60; i++) { made[0].currentTime = 3 + i / 60; frame(1000 + i * 1000 / 60); h.render(); if (navigator().props.frequency !== last) { renders++; last = navigator().props.frequency; } }
  check(renders >= 8 && renders <= 11, `One second of a sweep changes the page about ten times, not on every frame (${renders})`);
  check(Math.abs(navigator().props.follow() - range(3.8)) < 1, 'The playhead follows the frequency that is heard');
  made[0].currentTime = 4.05; frame(2010); h.button('Stop').props.onClick(); h.render();
  check(navigator().props.frequency === Math.round(range(3.85)) && !navigator().props.follow, 'A stopped sweep leaves the playhead where it was heard last');
  h.button('Sweep · 12 s').props.onClick(); await flush(); h.render(); made[0].currentTime += 12; frame(5000); made[0].tone.onended(); h.render();
  check(navigator().props.frequency === 14000 && !navigator().props.follow, 'A sweep that played to its end leaves the playhead at its end');
  h.button('Sweep · 12 s').props.onClick(); await flush(); h.render(); made[0].currentTime += 5.2; frame(6000); made[0].state = 'suspended'; made[0].dispatchEvent(new Event('statechange')); made[0].state = 'running'; h.render();
  check(navigator().props.frequency === Math.round(range(5)) && !navigator().props.follow, 'A sweep the browser interrupts leaves the playhead where it was heard last');
  h.button('Sweep · 12 s').props.onClick(); await flush(); h.render(); made[0].currentTime += 6.2;
  all(h.tree, n => n.type === 'button' && text(n).trim().startsWith('Mark dip'))[0].props.onClick(); h.render();
  check(navigator().props.editor.bands[1].hz === Math.round(range(6)) && navigator().props.frequency === Math.round(range(6)), 'A mark made in a sweep is the frequency heard');

  // Removing an adjustment takes its button away.
  all(h.tree, n => n.type === 'button' && text(n).trim().startsWith('Mark peak'))[0].props.onClick(); h.render();
  const remove = (index, count) => {
    const focused = [], place = name => ({ focus() { focused.push(name); } }), removers = Array.from({ length: count }, (_, i) => place(i));
    const card = { querySelectorAll: selector => selector === '.ear-adjustment > .ear-icon' ? removers : [], querySelector: selector => selector === 'h2' ? place('heading') : null };
    const buttons = all(h.tree, n => n.props?.className === 'ear-icon'); assert.equal(buttons.length, count);
    buttons[index].props.onClick({ currentTarget: { closest: () => card } }); h.render(); return focused.join();
  };
  check(remove(0, 3) === '1' && remove(1, 2) === '0', 'Remove moves the focus to the next adjustment, or to the one before the last');
  check(remove(0, 1) === 'heading' && h.find(n => n.props?.id === 'ear-adjust').props.tabIndex === -1, 'After the last adjustment the focus goes to the heading');
  h.unmount();
}

/** Remembers which rendered element was focused last. */
function focusLog() {
  const focused = [];
  return { focus() { focused.push(this); }, clear() { focused.length = 0; }, on: node => focused.length > 0 && node.props.ref?.current === focused.at(-1) };
}
// While a reference EQ is made, its button stays reachable and a second press does nothing.
{
  const measurement = { id: 'fixture', name: 'Fixture', type: 'oe', points: [[20, 0], [20000, 0]] }, fits = [];
  const h = mount('site/app/ear-tuning/page.tsx', {
    audio: { pause() {}, addEventListener() {}, removeEventListener() {} },
    imports: { './guide': { default: 'ear-guide' }, './ranked-practice': { default: 'ranked-practice' }, './frequency-navigator': { default: 'frequency-navigator' }, './playback-keys': { useEarPlaybackKeys: () => () => {} }, '@/lib/music-catalog': { listeningPool: [] },
      '@/lib/use-autoeq-source-curves': { useAutoEqSourceCurves: () => ({ ready: true, resolve: target => target }) }, '@/lib/autoeq-client': { fitAutoEqAsync: () => new Promise(done => fits.push(done)) } },
    globals: { crypto, fetch: async () => ({ ok: true, json: async () => [] }), localStorage: { getItem: key => key === 'target-lab-measurements' ? JSON.stringify([measurement]) : key === 'target-lab-active-measurement' ? 'fixture' : null, setItem() {}, removeItem() {} } },
  });
  h.render(); all(h.tree, n => n.type === 'input' && n.props.type === 'radio')[1].props.onChange(); h.render();
  h.button('Prepare reference EQ').props.onClick(); h.render();
  const { disabled, onClick, ...button } = h.button('Fitting target…').props; onClick();
  check(!disabled && button['aria-disabled'] && fits.length === 1, 'The button keeps the focus while the target is fitted, and starts one fit');
  fits[0]([{ filters: [], preamp: 0 }]); await flush(); h.render();
  check(!h.button('Rebuild reference EQ').props['aria-disabled'], 'It works again afterwards'); h.unmount();
}

// Practice: each round is drawn on its own, and a guess moves the focus to its answer.
{
  const rounds = async draws => {
    const log = focusLog(), sources = [], random = [...draws], made = audioContexts({}).AudioContext;
    class AudioContext extends made { createBufferSource() { const source = node(); sources.push(source); return source; } }
    const h = mount('site/app/ear-tuning/guide.tsx', {
      open: ['ClipPractice'], host: { closest: () => null, focus: log.focus },
      props: { stopPracticeRef: { current: null }, requestListening: action => action(), onBeforePractice() {}, onOpenRanked() {} },
      imports: { './advanced-practice': { default: 'advanced-practice' }, './practice-sounds': { PracticeSounds: 'practice-sounds', practiceSounds: [] }, './playback-keys': { useEarPlaybackKeys: () => () => {} }, '@/lib/ear-tuning-audio': { pinkNoise: () => ({}), EAR_TONE_AMPLITUDE: .1 } },
      globals: { AudioContext, Math: Object.assign(Object.create(Math), { random: () => random.shift() }) },
    });
    const press = async name => { const [button] = all(h.tree, n => n.type === 'button' && text(n).trim() === name); assert.ok(button && !button.props.disabled, name); button.props.onClick(); await flush(); h.render(); };
    const answers = [];
    for (const next of ['Next round', 'Practice again']) {
      for (const clip of ['Play reference', 'Play mystery']) { await press(clip); sources.at(-1).onended(); h.render(); }
      log.clear(); await press('I hear a peak');
      const [answer] = all(h.tree, n => n.props?.role === 'status' && /The mystery was a/.test(text(n)));
      check(log.on(answer) && answer.props.tabIndex === -1, 'The focus moves to the answer');
      answers.push(/The mystery was a (\w+)/.exec(text(answer))[1]); await press(next);
    }
    h.unmount(); return answers.join();
  };
  const seen = []; for (const draws of [[.1, .1], [.1, .9], [.9, .1], [.9, .9]]) seen.push(await rounds(draws));
  check(assert.deepEqual(seen, ['peak,peak', 'peak,dip', 'dip,peak', 'dip,dip']) === undefined, 'The first answer says nothing about the second');
}
{
  const log = focusLog();
  class EarTuningAudio { context = { sampleRate: 48000 }; configure() {} setFrequency() {} volume() {} stop() {} close() {} async play() { return true; } }
  const h = mount('site/app/ear-tuning/advanced-practice.tsx', {
    audio: {}, host: { open: true, focus: log.focus }, props: { stopPracticeRef: { current: null }, requestListening: action => action(), onBeforePractice() {}, onOpenRanked() {} },
    imports: { './frequency-navigator': { default: 'frequency-navigator' }, './practice-reveal': { default: 'practice-reveal' }, './practice-sounds': { PracticeSounds: 'practice-sounds' }, './playback-keys': { useEarPlaybackKeys: () => () => {} }, '@/lib/ear-tuning-audio': { EarTuningAudio } },
    globals: { crypto },
  });
  const press = async name => { h.button(name).props.onClick(); await flush(); h.render(); };
  await press('Start challenge'); await press('Play sound'); await press('Mystery'); log.clear(); await press('Guess dip here');
  const answer = h.find(n => n.props?.role === 'status');
  check(/The mystery was a/.test(text(answer)) && log.on(answer) && answer.props.tabIndex === -1, 'In advanced practice the focus moves to the answer too'); h.unmount();
}

// Ranked marks: a wrong type can be corrected, the page says why marking is off, and leaving for later sends nothing.
{
  const { AudioContext } = audioContexts({}), log = focusLog(), sent = [], went = [], clicks = [], frames = animation();
  class Element { constructor(href) { this.href = href; } closest() { return this; } hasAttribute() { return false; } focus() {} }
  const set = { id: 'fixture-round', stage: 12, count: 2, answer: null }, dialogs = [], listeners = new Map();
  const h = mount('site/app/ear-tuning/ranked-practice.tsx', {
    props: { detailsRef: { current: null }, stopRef: { current: null }, requestListening: action => action(), onBeforePractice() {} },
    imports: { 'react-dom': { createPortal: child => child }, './frequency-navigator': { default: 'frequency-navigator' }, './playback-keys': { useEarPlaybackKeys: () => () => {} } },
    host: { closest: () => null, focus: log.focus, showModal() { dialogs.push('open'); }, close() { dialogs.push('closed'); } },
    globals: { AudioContext, Element, requestAnimationFrame: frames.requestAnimationFrame, cancelAnimationFrame: frames.cancelAnimationFrame,
      document: { addEventListener: (name, fn) => { if (name === 'click') clicks.push(fn); }, removeEventListener() {} },
      window: { location: { origin: 'https://fixture.test', pathname: '/ear-tuning', search: '', assign: href => went.push(href) }, addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener() {} },
      fetch: async (url, options) => { if (options?.method === 'POST') sent.push(options.body); return { ok: true, arrayBuffer: async () => new ArrayBuffer(8), json: async () => ({ canPublish: true, username: 'Fixture', revision: 1, needsConsent: false, set }) }; } },
  });
  const press = async name => { h.button(name).props.onClick(); await flush(); h.render(); }, marks = () => all(h.tree, n => n.type === 'li' && /^(peak|dip) at/.test(text(n))).map(n => text(n).split(' ')[0]).join();
  h.tree.props.children[0].props.onToggle({ currentTarget: { open: true } }); await flush(); h.render();
  check(h.button('Mark peak here').props.disabled && text(h.tree).includes('Listen to Reference and Mystery to mark changes.'), 'Before listening, the page says why marking is off');
  await press('Play sweep'); await press('Mystery'); check(!h.button('Mark peak here').props.disabled && !text(h.tree).includes('to mark changes.'), 'After listening to both, marking works');
  await press('Mark peak here'); await press('Mark dip here'); check(marks() === 'dip', 'The other type at the same frequency replaces the mark');
  h.find(n => n.type === 'frequency-navigator').props.onSeek(2000); h.render(); log.clear(); await press('Mark peak here');
  check(marks() === 'dip,peak' && h.button('Mark dip here').props.disabled && text(h.tree).includes('All changes marked. Remove one to change it.'), 'With every change marked, the page says what to do');
  const said = h.find(n => n.props?.className === 'ear-guide-status'); check(log.on(said) && said.props.tabIndex === -1, 'The last mark turns the Mark buttons off, so the focus moves to that line');
  log.clear(); all(h.tree, n => n.type === 'button' && text(n) === 'Remove')[0].props.onClick(); h.render();
  check(marks() === 'peak' && log.on(h.button('Mark peak here')) && !h.button('Mark peak here').props.disabled, 'Removing a mark moves the focus to a Mark button that works');
  const link = new Element('https://fixture.test/glossary'); let stayed = 0;
  clicks.at(-1)({ target: link, button: 0, preventDefault() { stayed++; }, stopPropagation() {} }); h.render();
  check(stayed === 1 && dialogs.at(-1) === 'open' && text(h.find(n => n.type === 'dialog')).includes('You can finish this round later'), 'A link asks first and says that the round can wait');
  const unload = () => { let asked = 0; listeners.get('beforeunload')({ preventDefault() { asked++; } }); return asked; };
  check(unload() === 1, 'Leaving any other way asks too');
  await press('Leave and finish later');
  check(assert.deepEqual([went, sent, unload(), dialogs.at(-1)], [['https://fixture.test/glossary'], [], 0, 'closed']) === undefined, 'Leave and finish later follows the link once, without another question, and sends nothing');
  listeners.get('pageshow')({ persisted: true }); h.render(); check(unload() === 1, 'Coming back with the Back button, the round is guarded again');
  h.unmount();
}

// The graph.
{
  const seeks = [], bands = [{ id: 'a', kind: 'peak', hz: 1000, type: 'PK', gain: -3, q: 4 }];
  const h = mount('site/app/ear-tuning/frequency-navigator.tsx', { props: { frequency: 1000, points: [[20, 79], [1000, 91], [20000, 82]], editor: { bands, selectedId: 'a', onSelect() {}, onChange() {} }, onSeek: hz => seeks.push(hz) } });
  const plot = () => h.find(n => n.props?.role === 'slider').props;
  const currentTarget = { getBoundingClientRect: () => ({ left: 0, width: 400 }), focus() {}, setPointerCapture() {} };
  const at = (x, y, pointerType) => ({ pointerId: 1, isPrimary: true, button: 0, clientX: x, clientY: y, pointerType, currentTarget, preventDefault() {} });
  const run = (type, ...points) => { seeks.length = 0; plot().onPointerDown(at(...points[0], type)); const first = seeks.length; for (const point of points.slice(1)) plot().onPointerMove(at(...point, type)); return first; };
  check(run('mouse', [100, 50]) === 1, 'A mouse moves the playhead as it goes down'); plot().onPointerUp(at(100, 50, 'mouse'));
  check(run(undefined, [100, 50]) === 1, 'So does an event that names no pointer'); plot().onPointerUp(at(100, 50));
  run('touch', [100, 50], [101, 44], [102, 30], [104, -90]); plot().onPointerUp(at(104, -90, 'touch'));
  check(!seeks.length, 'A finger that moves up or down never changes the frequency');
  run('touch', [100, 50], [104, 50]); plot().onPointerCancel(at(104, 50, 'touch')); plot().onPointerUp(at(104, 50, 'touch'));
  check(!seeks.length, 'A touch the browser takes over never changes the frequency');
  check(run('touch', [100, 50], [140, 52]) === 0 && seeks.at(-1) === Math.round(40 * 400 ** .35), 'A finger that moves sideways drags the playhead'); plot().onPointerUp(at(140, 52, 'touch'));
  run('touch', [100, 50]); plot().onPointerUp(at(103, 51, 'touch'));
  check(seeks.length === 1 && seeks[0] === Math.round(40 * 400 ** .25), 'A tap moves the playhead');

  const labels = all(h.tree, n => n.props?.className === 'ear-frequency-edit-gain-label').map(text);
  check(labels.at(-1).endsWith(' dB') && !labels.some(label => label.startsWith('+')), `The top level carries the unit, and levels have no plus sign (${labels})`);
  const [before, after] = all(h.tree, n => n.type === 'path').map(n => n.props);
  const css = fs.readFileSync('site/app/ear-tuning/frequency-navigator.css', 'utf8'), rule = selector => css.slice(css.indexOf(selector + ' {')).split('}')[0];
  check(before['data-before'] && after['data-after'] && css.includes('.ear-frequency-curve[data-before="true"] { stroke-dasharray: 7 4;') && !/curve\[data-after="true"\] \{[^}]*dasharray/.test(css), 'The line before adjustments is dashed, the one after them is solid');
  check(/touch-action: pan-y/.test(rule('\n.ear-frequency-plot')) && /touch-action: none/.test(rule('.ear-band-handle')) && /touch-action: pan-y/.test(rule('\n.ear-band-edge')), 'Up and down scrolls the page everywhere except on the gain handle');
  // The inset counts from inside the 1px border.
  const size = Number(/width: (\d+)px/.exec(rule('.ear-band-handle'))[1]), reach = Number(/::before \{[^}]*inset: -(\d+)px/.exec(css.split('(pointer: coarse)')[1])[1]);
  check(size - 2 + 2 * reach >= 44, 'A finger has at least 44px for each handle');
  h.unmount();
}
// Starting and stopping: levels follow the audio clock here, so a sound that is cut off in mid-wave shows as a jump.
{
  let clock = 0, timers = [], made = [];
  /** A level over time: every change that is planned, read at any moment. */
  class Level {
    plan = [{ at: 0, to: 1, kind: 'set' }];
    set value(to) { this.plan = [{ at: 0, to, kind: 'set' }]; }
    get value() { return this.read(clock); }
    add(kind, to, at, rate) { this.plan.push({ kind, to, at, rate }); this.plan.sort((a, b) => a.at - b.at); return this; }
    setValueAtTime(to, at) { return this.add('set', to, at); }
    linearRampToValueAtTime(to, at) { return this.add('ramp', to, at); }
    exponentialRampToValueAtTime(to, at) { return this.add('ramp', to, at); }
    setTargetAtTime(to, at, rate) { return this.add('near', to, at, rate); }
    cancelScheduledValues(at) { this.plan = this.plan.filter(step => step.at < at || !step.at); return this; }
    read(now) {
      let value = 0, from = 0, near;
      const settle = at => near ? near.to + (value - near.to) * Math.exp(-(at - near.at) / near.rate) : value;
      for (const step of this.plan) {
        if (step.kind === 'ramp') { if (now < step.at) return value + (step.to - value) * Math.max(0, now - from) / (step.at - from); value = step.to; near = undefined; }
        else if (now < step.at) break;
        else if (step.kind === 'set') { value = step.to; near = undefined; }
        else { value = settle(step.at); near = step; }
        from = step.at;
      }
      return settle(now);
    }
  }
  const part = extra => { const n = { gain: new Level(), frequency: new Level(), Q: new Level(), into: [], connect(to) { n.into.push(to); return to; }, disconnect() { n.into = []; }, ...extra }; return n; };
  const sound = song => { const n = part({ song, start(at = clock) { n.begins = at; }, /* As in a browser, a later call replaces the time of an earlier one. */ stop(at = clock) { n.ends = at; }, setPeriodicWave() {} }); made.push(n); return n; };
  class AudioContext extends EventTarget {
    sampleRate = 48000; state = 'running'; destination = { out: true };
    get currentTime() { return clock; }
    createGain() { return part(); } createBiquadFilter() { return part({ filter: true }); } createIIRFilter() { return part({ filter: true }); } createChannelSplitter() { return part({ filter: true }); }
    createAnalyser() { return part({ filter: true, getFloatTimeDomainData() {} }); }
    createMediaElementSource(media) { return sound(media); }
    createOscillator() { return sound(); } createBufferSource() { return sound(); } createPeriodicWave() { return {}; }
    createBuffer(channels, length) { const data = new Float32Array(length); return { length, duration: length / 48000, getChannelData: () => data }; }
    async decodeAudioData() { return { duration: 12 }; } async resume() {} async close() { this.state = 'closed'; }
  }
  /** How loud a source is at the output, through every gain on the way. */
  const through = (n, level = 1) => n.out ? level : n.into.reduce((sum, next) => sum + through(next, next.filter || next.out ? level : level * next.gain.read(clock)), 0);
  const heard = () => made.map(n => n.song ? n.song.playing ? through(n) : 0 : clock >= (n.begins ?? Infinity) && clock < (n.ends ?? Infinity) ? through(n) : 0);
  /** Lets time pass and gives the largest jump of any one sound within a tenth of a millisecond. */
  async function pass(seconds, full) {
    let last = heard(), jump = 0;
    for (const end = clock + seconds; clock < end;) {
      clock += .0001;
      for (const timer of timers.filter(row => row.at <= clock)) { timers = timers.filter(row => row !== timer); timer.run(); }
      for (const n of made) if (n.ends <= clock && n.onended) { const done = n.onended; n.onended = null; done(); }
      const next = heard(); next.forEach((level, i) => { jump = Math.max(jump, Math.abs(level - (last[i] ?? 0)) / full); }); last = next;
    }
    await flush(); return jump;
  }
  const globals = { AudioContext, setTimeout: (run, ms) => { const timer = { run, at: clock + ms / 1000 }; timers.push(timer); return timer; }, clearTimeout: timer => { timers = timers.filter(row => row !== timer); } };
  const stub = { './frequency-navigator': { default: 'frequency-navigator' }, './playback-keys': { useEarPlaybackKeys: () => () => {} }, 'react-dom': { createPortal: child => child } };
  const plain = mount('site/app/ear-tuning/frequency-navigator.tsx', { props: { frequency: 1000, points: [], onSeek() {} }, globals });
  const { EarTuningAudio, pinkNoise } = plain.load('site/lib/ear-tuning-audio.ts');
  const media = Object.assign(new EventTarget(), { playing: false, async play() { media.playing = true; }, pause() { media.playing = false; } });
  const finder = new EarTuningAudio(media, () => {}); finder.configure({ base: [], preamp: 0, adjustments: [], bypass: true, focus: false });
  const loud = () => Math.max(...heard().map(Math.abs)), SOFT = .02;
  for (const signal of ['sine', 'pink', 'music']) {
    await finder.play(signal, () => .5); await pass(.3, 1); const full = loud(); check(full > 0, `${signal} plays`);
    let rest = heard(); finder.stop(); check(heard().every((level, i) => Math.abs(level - rest[i]) < full * SOFT), `Stop does not cut ${signal} off at once`);
    check(await pass(.03, full) < SOFT && loud() === 0 && !media.playing, `Stop fades ${signal} out, then it is silent`);
    await finder.play(signal, () => .5); await pass(.3, 1); finder.stop(); rest = heard();
    await finder.play('sine', () => .5); check(heard().every((level, i) => Math.abs(level - (rest[i] ?? 0)) < full * SOFT), `A new tone right after Stop does not cut ${signal} off`);
    check(await pass(.3, full) < SOFT && heard().filter(level => level).length === 1 && !media.playing, `Only the new tone is left after ${signal}`);
    await finder.play('harmonics', () => .5); check(await pass(.3, full) < SOFT, 'One tone changes into the other without a jump'); finder.stop(); await pass(.05, 1);
  }
  await finder.play('sine', () => .5); await pass(.3, 1); finder.context.state = 'suspended'; finder.stop();
  check(loud() === 0, 'Where the audio clock stands still, Stop ends the sound at once'); finder.close();

  // Noise repeats every four seconds: its end runs on into its start, as loud as everywhere else.
  const noise = pinkNoise(new AudioContext(), 1).getChannelData(0), size = 120;
  // The steps from sample to sample: they are steady from one short part to the next, unlike the deep part of the noise.
  const level = from => { let sum = 0; for (let i = 0; i < size; i++) sum += (noise[(from + i + 1) % noise.length] - noise[(from + i) % noise.length]) ** 2; return 10 * Math.log10(sum / size); };
  const usual = []; for (let from = 10 * size; from < noise.length - 10 * size; from += size) usual.push(level(from));
  check([-3, -2, -1, 0, 1, 2].every(part => level(noise.length + part * size) > Math.min(...usual) - 1.5), 'The noise has no gap where it repeats');

  // Ranked practice: a sweep picked up in the middle starts and stops without a jump, at the same moment as before.
  made = []; timers = [];
  const set = { id: 'fixture-round', stage: 1, count: 1, answer: null }, h = mount('site/app/ear-tuning/ranked-practice.tsx', {
    props: { detailsRef: { current: null }, stopRef: { current: null }, requestListening: action => action(), onBeforePractice() {} }, imports: stub, host: { closest: () => null, focus() {} },
    globals: { ...globals, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8), json: async () => ({ canPublish: true, username: 'Fixture', revision: 1, needsConsent: false, set }) }) },
  });
  h.tree.props.children[0].props.onToggle({ currentTarget: { open: true } }); await flush(); h.render();
  h.find(n => n.type === 'frequency-navigator').props.onSeek(1000); h.render();
  const pressed = clock; h.button('Play sweep').props.onClick(); await flush(); h.render();
  check(made.length === 1 && made[0].begins === pressed && loud() === 0, 'A ranked sweep starts at once, from silence');
  const start = await pass(.3, 1), full = loud(); check(full > 0 && start < full * SOFT, 'and fades in');
  h.button('Pause sweep').props.onClick(); check(full - loud() < full * SOFT, 'Pause does not cut a ranked sweep off at once'); check(await pass(.03, full) < SOFT && loud() === 0, 'Pause fades a ranked sweep out');
  h.unmount(); plain.unmount();
}
console.log(`PASS: ${count} Peak & Dip Finder checks`);
