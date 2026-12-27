import { sampleWaveform } from './sample-waveform.js';
import { LIVE_BANDS, liveLevels } from './live-levels.js';
import { LOOP_BOUNDS, insideLoop } from '../../lib/playback-loop';
import { adjustResizablePassage, draggedPassage } from '../../lib/comparison-passage';

// The choice unlocks when the music first starts, so nobody picks a sound before hearing one. A sound is only
// A or B until its button has been pressed. Then the button and the announcements name its EQ.
const sideNames = { A: 'more bass, less treble', B: 'less bass, more treble' };

/** Mount one listening desk and release its audio on route changes. */
export function mountSample(root) {
  const listeners = new AbortController();
  const sides = ['A', 'B'];
  const buttons = [...root.querySelectorAll('[data-side]')];
  const desk = root.querySelector('#sample');
  const transport = root.querySelector('#transport');
  const seek = root.querySelector('#seek');
  const rail = root.querySelector('#sample .rail');
  const bar = root.querySelector('#sample .rail-bar');
  const loopMark = root.querySelector('#sample .rail-loop');
  // Levels for the artwork (see live-levels.js): each band's level plus its hits
  // above a recent average, and a sharp rise in the deep bass as the kick.
  const bandLevels = new Float32Array(LIVE_BANDS), bandAverage = new Float32Array(LIVE_BANDS);
  let analyser, spectrum, lastLevelAt = 0, primed = false;
  let recentBass = [];
  const clock = root.querySelector('#clock');
  const status = root.querySelector('#sample-status');
  const revealToggle = root.querySelector('#sample-reveal-toggle');
  const reveal = root.querySelector('#sample-reveal');
  // The generated duration sizes the bar before audio loads; the decoded clip's own length takes over once it plays.
  let length = sampleWaveform.duration;
  const named = new Set();
  let revealJustUnlocked = false, choiceJustUnlocked = false;
  let selected = null;
  let context, output, decoded, download, startedAt = 0, offset = 0, ticket = 0, frame = 0;
  let voices = [], buffers = [];
  let pending = false, pressedAt = -Infinity, wait = 0;
  // The part that repeats, or null for the whole clip, the one last announced, and the part being dragged out now.
  let loop = null, announcedLoop = null, press = null;
  // The moment the clock and the slider last showed, and the animations that move the bar.
  let painted = 0, barMoves = [];
  const active = () => voices.length > 0;
  const repeating = () => loop ?? { start: 0, end: length };
  const current = () => {
    if (!active()) return offset;
    const { start, end } = repeating();
    return start + (offset - start + context.currentTime - startedAt) % (end - start);
  };

  function renderControls(errorMessage) {
    const label = active() ? 'Pause sample' : pending ? 'Cancel loading' : 'Play sample';
    transport.setAttribute('aria-label', label);
    transport.title = label;
    transport.toggleAttribute('data-playing', active());
    transport.setAttribute('aria-busy', String(pending));
    if (!pending) { clearTimeout(wait); desk.removeAttribute('data-loading'); }
    for (const button of buttons) {
      const chosen = selected === button.dataset.side;
      // Playing is not choosing: the sound that is on gets a mark, once it can be heard, and only a pressed button counts as the choice.
      button.toggleAttribute('data-sounding', chosen && !button.disabled);
      button.setAttribute('aria-pressed', String(chosen && named.has(button.dataset.side)));
      button.toggleAttribute('data-named', named.has(button.dataset.side));
    }
    const seconds = t => Number(t.toFixed(1));
    const loopNews = loop === announcedLoop ? '' : loop ? ' Looping ' + seconds(loop.start) + ' to ' + seconds(loop.end) + ' seconds.' : ' Loop off.';
    status.classList.toggle('sr-only', !errorMessage);
    status.textContent = errorMessage ?? ((active() ? 'Playing ' + (named.has(selected) ? 'with ' + sideNames[selected] : 'sound ' + selected) + '.'
      : pending ? 'Loading preview.' : selected ? 'Preview paused.' : '') + loopNews
      + (choiceJustUnlocked && active() ? ' You can now choose Prefer A or Prefer B.' : '')
      + (revealJustUnlocked ? ' Show what changed is above the sound buttons.' : ''));
    revealJustUnlocked = false;
    if (!pending) announcedLoop = loop;
    if (active()) choiceJustUnlocked = false;
  }
  function paint() {
    const t = painted = current();
    const seconds = Math.floor(t);
    const label = '0:' + String(seconds).padStart(2, '0');
    if (clock.textContent !== label) clock.textContent = label;
    seek.value = String(t);
    const place = seconds + ' of ' + Math.round(length) + ' seconds';
    if (seek.getAttribute('aria-valuetext') !== place) seek.setAttribute('aria-valuetext', place);
  }
  /** Puts the bar at the playhead. While the sample plays, the browser then moves it by itself, which costs far less than a new style in every frame. */
  function placeBar() {
    const t = current(), { start, end } = repeating();
    bar.style.setProperty('--played', String(Math.min(1, t / length)));
    for (const move of barMoves) move.cancel();
    barMoves = active() ? [
      [bar.firstElementChild, at => `scaleX(${at / length})`],
      [bar, at => `translateX(${100 * (at / length - 1)}%)`, '::after'],
    ].map(([element, shape, pseudoElement]) => {
      const move = element.animate({ transform: [shape(start), shape(end)] }, { duration: 1000 * (end - start), iterations: Infinity, pseudoElement });
      move.currentTime = 1000 * (t - start);
      return move;
    }) : [];
  }
  // The bar runs on the browser's clock and the music on the sound engine's, which can stand still for a moment.
  function barIsOff() {
    const { start, end } = repeating();
    return Math.abs(start + barMoves[0].currentTime / 1000 % (end - start) - current()) > .1;
  }
  function paintLoop() {
    const shown = press?.range ?? loop;
    loopMark.hidden = !shown;
    if (shown) {
      loopMark.style.left = 100 * shown.start / length + '%';
      loopMark.style.width = 100 * (shown.end - shown.start) / length + '%';
    }
  }
  /** Repeats one part. The music carries on when it is already inside the part. */
  function setLoop(next) {
    const t = current();
    loop = next;
    paintLoop();
    if (insideLoop(loop, t) !== t) { seekTo(t); return; }
    if (active()) {
      offset = t;
      startedAt = context.currentTime;
      const { start, end } = repeating();
      for (const { source } of voices) { source.loopStart = start; source.loopEnd = end; }
      placeBar();
    }
    renderControls();
  }
  // Publish the side playing, its per-band excitement and its kick for the artwork's ridge lines.
  // Returns whether anything is still lit, so the levels can settle after playback stops.
  function updateLevels(now) {
    const delta = Math.min(.1, Math.max(0, (now - (lastLevelAt || now - 16)) / 1000));
    lastLevelAt = now;
    const playing = Boolean(active() && analyser);
    if (playing) analyser.getByteFrequencyData(spectrum);
    const ease = (from, to, seconds) => from + (to - from) * (1 - Math.exp(-delta / seconds));
    liveLevels.left = ease(liveLevels.left, playing && selected === 'A' ? 1 : 0, .12);
    liveLevels.right = ease(liveLevels.right, playing && selected === 'B' ? 1 : 0, .12);
    const binOf = hz => Math.min(spectrum.length - 1, Math.round(hz * analyser.fftSize / context.sampleRate));
    let lit = liveLevels.left > .002 || liveLevels.right > .002;
    for (let i = 0; i < LIVE_BANDS; i++) {
      let energy = 0;
      if (playing) {
        const bin = binOf(35 * (12000 / 35) ** (i / (LIVE_BANDS - 1)));
        const value = (spectrum[bin] + spectrum[Math.max(0, bin - 1)] + spectrum[Math.min(spectrum.length - 1, bin + 1)]) / (3 * 255);
        bandAverage[i] = primed ? ease(bandAverage[i], value, 1.2) : value;
        // A steady glow from the level, a flare on each hit, and a small lift so the treble shows.
        energy = Math.min(1, .45 * value + 2.4 * Math.max(0, value - bandAverage[i]) + .08 * i / (LIVE_BANDS - 1));
      }
      // Fast attack follows transients; a short release softens the return.
      bandLevels[i] = ease(bandLevels[i], energy, energy > bandLevels[i] ? .03 : playing ? .16 : .12);
      liveLevels.spectrum[i] = Math.round(bandLevels[i] * 255);
      if (bandLevels[i] > .004) lit = true;
    }
    let hit = 0;
    if (playing) {
      let sum = 0, count = 0;
      for (let bin = binOf(40); bin <= binOf(110); bin++) { sum += spectrum[bin]; count++; }
      const bass = sum / (count * 255);
      // A kick lifts the deep bass sharply within a few hundredths of a second; bass-line notes rise more
      // gently. One hit at most every 0.28 s keeps a single drum from flashing twice.
      recentBass = recentBass.filter(([at]) => now - at < Math.max(45, delta * 1100));
      const rise = primed && recentBass.length ? bass - Math.min(...recentBass.map(([, value]) => value)) : 0;
      recentBass.push([now, bass]);
      if (!liveLevels.kickAt || now - liveLevels.kickAt > 280) {
        hit = Math.min(1, Math.max(0, (rise - .05) / .1));
        if (hit > .35) liveLevels.kickAt = now;
      }
    } else { recentBass = []; liveLevels.kickAt = 0; }
    liveLevels.kick = hit > liveLevels.kick ? hit : ease(liveLevels.kick, 0, .09);
    if (liveLevels.kick > .004) lit = true;
    primed = playing;
    return lit;
  }
  function tick(now = performance.now()) {
    updateLevels(now);
    if (Math.floor(current() * 4) !== Math.floor(painted * 4)) paint();
    if (barIsOff()) placeBar();
    if (active()) frame = requestAnimationFrame(tick);
  }
  /** Both files. A connection that sends nothing for 20 seconds has stopped; a slow one may take as long as it needs. */
  function load() {
    if (decoded) return decoded;
    const request = download = new AbortController();
    let quiet, left = sides.length;
    const arrived = () => { clearTimeout(quiet); if (left) quiet = setTimeout(() => request.abort(), 20000); };
    arrived();
    const loading = decoded = Promise.all(sides.map(async side => {
      const response = await fetch('/sample-assets/' + side.toLowerCase() + '.flac?v=' + sampleWaveform.version, {signal: request.signal});
      if (!response.ok) throw Error('Sample unavailable');
      const parts = [], reader = response.body.getReader();
      for (let part; !(part = await reader.read()).done;) { arrived(); parts.push(part.value); }
      left--; arrived();
      return context.decodeAudioData(await new Blob(parts).arrayBuffer());
    })).catch(error => {
      clearTimeout(quiet);
      if (decoded === loading) decoded = null;
      throw error;
    });
    return loading;
  }
  /** Ends a download that is still running, so that the next press really asks again. */
  function stopLoading() { if (!buffers.length) { decoded = null; download?.abort(); } }
  function startVoices() {
    startedAt = context.currentTime;
    voices = buffers.map((buffer, i) => {
      const source = context.createBufferSource(), gain = context.createGain();
      source.buffer = buffer;
      // The whole clip is cut to a whole number of bars, so it repeats seamlessly.
      source.loop = true;
      source.loopStart = repeating().start;
      source.loopEnd = repeating().end;
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(sides[i] === selected ? 1 : 0, startedAt, .004);
      source.connect(gain); gain.connect(output);
      source.start(startedAt, offset);
      return { source, gain };
    });
  }
  function stopVoices() {
    if (!active()) return;
    offset = current();
    const now = context.currentTime;
    for (const { source, gain } of voices) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, .003);
      source.onended = () => { source.disconnect(); gain.disconnect(); };
      source.stop(now + .024);
    }
    voices = [];
    cancelAnimationFrame(frame);
  }
  function pause() {
    ticket++;
    pending = false;
    stopVoices();
    renderControls();
    paint(); placeBar();
    settleLevels();
  }
  // Let the ridge lines fade back to their resting light after playback stops.
  function settleLevels() {
    let started;
    const step = now => {
      started ??= now;
      if (!active() && updateLevels(now) && now - started < 2000) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function unlock() {
    if (!desk.hasAttribute('data-locked')) return;
    desk.removeAttribute('data-locked');
    for (const control of [...buttons, seek]) control.disabled = false;
    choiceJustUnlocked = true;
  }
  async function play() {
    if (pending || active()) return;
    const request = ++ticket;
    pending = true;
    selected ??= 'A';
    // Sound usually starts at once, so only a longer wait is shown.
    clearTimeout(wait);
    wait = setTimeout(() => desk.setAttribute('data-loading', ''), 300);
    renderControls();
    try {
      context ??= new AudioContext();
      if (!output) {
        output = context.createGain();
        output.gain.value = .48;
        output.connect(context.destination);
        analyser = context.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = .12;
        spectrum = new Uint8Array(analyser.frequencyBinCount);
        output.connect(analyser);
      }
      const [, loaded] = await Promise.all([context.resume(), load()]);
      if (request !== ticket) return;
      buffers = loaded;
      length = buffers[0].duration;
      startVoices();
      unlock();
      pending = false;
      renderControls(); paint(); placeBar(); tick();
    } catch {
      if (request !== ticket) return;
      pause();
      renderControls('The preview couldn’t play. Press play to try again.');
    }
  }
  function choose(side) {
    selected = side;
    named.add(side);
    if (revealToggle?.hidden) {
      revealToggle.hidden = false;
      revealJustUnlocked = true;
    }
    if (pending) { renderControls(); return; }
    if (!active()) { void play(); return; }
    voices.forEach(({gain}, i) => {
      gain.gain.setTargetAtTime(sides[i] === side ? 1 : 0, context.currentTime, .013);
    });
    renderControls(); paint();
  }
  /** Moves the playhead. The slider tells a screen reader its new place, so only a changed loop is announced. */
  function seekTo(t) {
    const resume = active();
    stopVoices();
    offset = Math.max(0, Math.min(length - .01, insideLoop(loop, t)));
    if (resume) startVoices();
    paint(); placeBar();
    if (resume) tick();
    if (loop !== announcedLoop) renderControls();
  }
  function pressPlay() {
    pressedAt = performance.now();
    void play();
  }
  const options = {signal: listeners.signal};
  revealToggle?.addEventListener('click', () => {
    const open = reveal.hidden, before = revealToggle.getBoundingClientRect().top;
    reveal.hidden = !open;
    revealToggle.setAttribute('aria-expanded', String(open));
    revealToggle.textContent = open ? 'Hide what changed' : 'Show what changed';
    // Where the player has no room to grow upwards, the page scrolls along, so nothing moves under the pointer. On a very small
    // screen the text itself comes first. Scrolling also shrinks the player a little (home.css), which shows in the next frame.
    const hold = () => {
      window.scrollBy({ top: revealToggle.getBoundingClientRect().top - before, behavior: 'instant' });
      if (open) reveal.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    };
    hold();
    requestAnimationFrame(hold);
  }, options);
  buttons.forEach(button => button.addEventListener('click', () => choose(button.dataset.side), options));
  transport.addEventListener('click', () => {
    // While the sample is locked, public/theme-init.js notes this press too.
    delete document.documentElement.dataset.earlyPlay;
    if (!active() && !pending) pressPlay();
    // The second half of a double click must not stop what the first one started.
    else if (performance.now() - pressedAt > 600) { if (pending) stopLoading(); pause(); }
  }, options);
  seek.addEventListener('focus', paint, options);
  seek.addEventListener('input', () => seekTo(Number(seek.value)), options);
  // The same gesture as every other player: a click moves the playhead, holding and dragging chooses the part to loop,
  // and a loop can be moved or resized by dragging it or its ends. There is no Loop button here, so a click also ends the loop.
  const timeAt = x => { const box = rail.getBoundingClientRect(); return Math.max(0, Math.min(length, (x - box.left) / box.width * length)); };
  rail.addEventListener('pointerdown', event => {
    if (seek.disabled || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    seek.focus({ preventScroll: true });
    const mode = loop && loopMark.contains(event.target) ? event.target.dataset.edge ?? 'move' : 'new';
    press = { id: event.pointerId, x: event.clientX, from: timeAt(event.clientX), mode, slack: event.pointerType === 'touch' ? 8 : 4, range: null };
    rail.setPointerCapture(event.pointerId);
  }, options);
  rail.addEventListener('pointermove', event => {
    if (press?.id !== event.pointerId || !press.range && Math.abs(event.clientX - press.x) < press.slack) return;
    const to = timeAt(event.clientX);
    press.range = press.mode === 'new' ? draggedPassage(press.from, to, length, LOOP_BOUNDS) : adjustResizablePassage(loop, press.mode, to - press.from, length, LOOP_BOUNDS);
    paintLoop();
  }, options);
  for (const type of ['pointerup', 'pointercancel']) rail.addEventListener(type, event => {
    if (press?.id !== event.pointerId) return;
    const { range, from } = press;
    press = null;
    if (type === 'pointerup' && range) setLoop(range);
    else if (type === 'pointerup') { loop = null; seekTo(from); }
    paintLoop();
  }, options);
  seek.addEventListener('keydown', event => {
    if (['ArrowRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft'].includes(event.key) && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      seekTo(current() + (['ArrowRight', 'ArrowUp'].includes(event.key) ? 1 : -1));
    } else if (['[', ']'].includes(event.key) && !event.metaKey && (!event.ctrlKey || event.altKey)) {
      // The loop by keyboard: it starts or ends at the playhead, and Escape ends it. With Ctrl or Command the brackets are the
      // browser's Back and Forward; Ctrl with Alt is AltGr, which many keyboards need to type them.
      event.preventDefault();
      const { start, end } = repeating();
      setLoop(event.key === '[' ? draggedPassage(current(), end, length, LOOP_BOUNDS) : draggedPassage(start, current(), length, LOOP_BOUNDS));
    } else if (event.key === 'Escape' && loop) {
      event.preventDefault();
      setLoop(null);
    }
  }, options);
  document.addEventListener('visibilitychange', () => { if (document.hidden && (active() || pending)) pause(); }, options);
  window.addEventListener('pagehide', pause, options);
  // Play was pressed before this script was ready; public/theme-init.js left a note. Some browsers only allow sound while they
  // handle a press. There this one comes too late, so ask for another.
  if ('earlyPlay' in document.documentElement.dataset) {
    delete document.documentElement.dataset.earlyPlay;
    pressPlay();
    if (document.hidden) pause();
    setTimeout(() => { if (pending && context?.state === 'suspended') { pause(); renderControls('Press Play to hear the sample.'); } }, 1000);
  }
  return () => {
    listeners.abort();
    stopLoading();
    pause();
    // The levels outlive this desk, so leave the artwork at rest.
    Object.assign(liveLevels, { left: 0, right: 0, kick: 0, kickAt: 0 });
    liveLevels.spectrum.fill(0);
    if (context && context.state !== 'closed') void context.close();
  };
}
