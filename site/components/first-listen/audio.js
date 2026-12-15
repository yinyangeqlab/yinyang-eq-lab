import { sampleWaveform } from './sample-waveform.js';
import { LIVE_BANDS, liveLevels } from './live-levels.js';

// The listening pages' stereo waveform: left channel in the top lane, right in the bottom,
// one min/max line per pixel. Rest and played colours match components/track-waveform.tsx;
// Sound A uses its red palette and Sound B its blue one.
const wavePalette = {
  A: { left: ['#ba6575', '#ff8997'], right: ['#a66a7b', '#ffadba'] },
  B: { left: ['#3a7197', '#59b8ff'], right: ['#486f99', '#90d2ff'] },
};

// The choice unlocks when Play is first pressed, so nobody picks a sound before hearing one. A sound is only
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
  const canvas = root.querySelector('#sample .rail canvas');
  // Levels for the artwork's ridge lines (see live-levels.js): each band's level plus its hits
  // above a recent average, and a sharp rise in the deep bass as the kick.
  const bandLevels = new Float32Array(LIVE_BANDS), bandAverage = new Float32Array(LIVE_BANDS);
  let analyser, spectrum, lastLevelAt = 0, lastKickAt = -1e9, primed = false;
  let recentBass = [];
  const clock = root.querySelector('#clock');
  const status = root.querySelector('#sample-status');
  const revealToggle = root.querySelector('#sample-reveal-toggle');
  const reveal = root.querySelector('#sample-reveal');
  // The generated duration draws the bar before audio loads; the decoded clip's own length takes over once it plays.
  let length = sampleWaveform.duration;
  const waveColumns = Object.fromEntries(sides.map(side =>
    [side, new Int8Array(Uint8Array.from(atob(sampleWaveform[side]), c => c.charCodeAt(0)).buffer)]));
  const layers = { key: '', rest: null, played: null };
  const named = new Set();
  let revealJustUnlocked = false, choiceJustUnlocked = false;
  let selected = null;
  let context, output, decoded, startedAt = 0, offset = 0, ticket = 0, frame = 0;
  let voices = [];
  let pending = false;
  const active = () => voices.length > 0;
  const current = () => active() ? (offset + context.currentTime - startedAt) % length : offset;

  function renderControls(errorMessage) {
    const label = active() ? 'Pause sample' : pending ? 'Cancel loading' : 'Play sample';
    transport.setAttribute('aria-label', label);
    transport.title = label;
    transport.toggleAttribute('data-playing', active());
    for (const button of buttons) {
      const chosen = selected === button.dataset.side;
      // Playing is not choosing: the sound that is on gets a mark, and only a pressed button counts as the choice.
      button.toggleAttribute('data-sounding', chosen);
      button.setAttribute('aria-pressed', String(chosen && named.has(button.dataset.side)));
      button.toggleAttribute('data-named', named.has(button.dataset.side));
    }
    status.classList.toggle('sr-only', !errorMessage);
    status.textContent = errorMessage ?? ((active() ? 'Playing ' + (named.has(selected) ? 'with ' + sideNames[selected] : 'sound ' + selected) + '.'
      : pending ? 'Loading preview.' : selected ? 'Preview paused.' : '')
      + (choiceJustUnlocked && active() ? ' You can now choose Prefer A or Prefer B.' : '')
      + (revealJustUnlocked ? ' Show what changed is below the sound buttons.' : ''));
    revealJustUnlocked = false;
    if (active()) choiceJustUnlocked = false;
  }
  // Draw one side's rest and played waveforms once per size, then composite them each frame.
  function waveLayers(side, w, h, ratio) {
    const key = side + ':' + w + 'x' + h;
    if (layers.key === key) return layers;
    const data = waveColumns[side], count = data.length / 4;
    const draw = played => {
      const layer = document.createElement('canvas');
      layer.width = w; layer.height = h;
      const g = layer.getContext('2d');
      g.fillStyle = '#071522'; g.fillRect(0, 0, w, h);
      for (const [lane, center, offset] of [['left', .25, 0], ['right', .75, 2]]) {
        g.beginPath();
        for (let x = 0; x < w; x++) {
          const from = Math.floor(x / w * count), to = Math.max(from + 1, Math.ceil((x + 1) / w * count));
          let low = 127, high = -127;
          for (let i = from; i < to; i++) { low = Math.min(low, data[i * 4 + offset]); high = Math.max(high, data[i * 4 + offset + 1]); }
          const top = h * (center - high / 127 * .21), bottom = Math.max(top + 1, h * (center - low / 127 * .21));
          g.moveTo(x + .5, top); g.lineTo(x + .5, bottom);
        }
        g.strokeStyle = wavePalette[side][lane][played ? 1 : 0]; g.lineWidth = 1; g.stroke();
      }
      g.strokeStyle = 'rgba(194, 203, 210, .82)'; g.lineWidth = ratio;
      for (const center of [.25, .75]) {
        const y = Math.round(h * center) + .5;
        g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
      }
      return layer;
    };
    return Object.assign(layers, { key, rest: draw(false), played: draw(true) });
  }
  function paint() {
    const t = current();
    const seconds = Math.floor(t);
    const label = '0:' + String(seconds).padStart(2, '0');
    if (clock.textContent !== label) clock.textContent = label;
    seek.value = String(t);
    seek.setAttribute('aria-valuetext', seconds + ' of ' + Math.round(length) + ' seconds');
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const g = canvas.getContext('2d');
    const { rest, played } = waveLayers(selected ?? 'A', w, h, ratio);
    const x = Math.round(w * t / length);
    g.drawImage(rest, 0, 0);
    if (x > 0) g.drawImage(played, 0, 0, x, h, 0, 0, x, h);
    // The playhead follows the audio clock on a fixed baseline, as on the listening pages.
    g.fillStyle = '#f4f9fa';
    g.fillRect(Math.max(0, Math.min(w - 2 * ratio, x - ratio)), 0, 2 * ratio, h);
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
      // gently. One hit at most every 0.2 s keeps a single drum from flashing twice.
      recentBass = recentBass.filter(([at]) => now - at < 45);
      const rise = primed && recentBass.length ? bass - Math.min(...recentBass.map(([, value]) => value)) : 0;
      recentBass.push([now, bass]);
      if (now - lastKickAt > 200) {
        hit = Math.min(1, Math.max(0, (rise - .05) / .1));
        if (hit > .35) lastKickAt = now;
      }
    } else recentBass = [];
    liveLevels.kick = hit > liveLevels.kick ? hit : ease(liveLevels.kick, 0, .09);
    if (liveLevels.kick > .004) lit = true;
    primed = playing;
    return lit;
  }
  function tick(now = performance.now()) {
    updateLevels(now);
    paint();
    if (active()) frame = requestAnimationFrame(tick);
  }
  function load() {
    if (!decoded) {
      decoded = Promise.all(sides.map(async side => {
        const response = await fetch('/sample-assets/' + side.toLowerCase() + '.flac?v=' + sampleWaveform.version, {signal: listeners.signal});
        if (!response.ok) throw Error('Sample unavailable');
        return context.decodeAudioData(await response.arrayBuffer());
      })).catch(error => { decoded = null; throw error; });
    }
    return decoded;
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
    paint();
    settleLevels();
  }
  // Let the ridge lines fade back to their resting light after playback stops.
  function settleLevels() {
    let frames = 0;
    const step = now => { if (!active() && updateLevels(now) && ++frames < 90) requestAnimationFrame(step); };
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
    unlock();
    const request = ++ticket;
    pending = true;
    selected ??= 'A';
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
      const [, buffers] = await Promise.all([context.resume(), load()]);
      if (request !== ticket) return;
      length = buffers[0].duration;
      startedAt = context.currentTime;
      voices = buffers.map((buffer, i) => {
        const source = context.createBufferSource(), gain = context.createGain();
        source.buffer = buffer;
        // Loop the whole clip: it is cut to a whole number of bars, so it repeats seamlessly.
        source.loop = true;
        gain.gain.value = 0;
        gain.gain.setTargetAtTime(sides[i] === selected ? 1 : 0, startedAt, .004);
        source.connect(gain); gain.connect(output);
        source.start(startedAt, offset);
        return { source, gain };
      });
      pending = false;
      renderControls(); tick();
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
  function seekTo(t) {
    const resume = active() || pending;
    pause();
    offset = Math.max(0, Math.min(length - .01, t));
    paint();
    if (resume) void play();
  }
  const options = {signal: listeners.signal};
  revealToggle?.addEventListener('click', () => {
    const open = reveal.hidden;
    reveal.hidden = !open;
    revealToggle.setAttribute('aria-expanded', String(open));
    revealToggle.textContent = open ? 'Hide what changed' : 'Show what changed';
  }, options);
  buttons.forEach(button => button.addEventListener('click', () => choose(button.dataset.side), options));
  transport.addEventListener('click', () => active() || pending ? pause() : void play(), options);
  seek.addEventListener('input', () => seekTo(Number(seek.value)), options);
  seek.addEventListener('keydown', event => {
    if (['ArrowRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft'].includes(event.key)) {
      event.preventDefault();
      seekTo(current() + (['ArrowRight', 'ArrowUp'].includes(event.key) ? 1 : -1));
    }
  }, options);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); }, options);
  window.addEventListener('pagehide', pause, options);
  const size = new ResizeObserver(() => paint());
  size.observe(canvas);
  return () => {
    listeners.abort();
    size.disconnect();
    pause();
    // The levels outlive this desk, so leave the artwork at rest.
    Object.assign(liveLevels, { left: 0, right: 0, kick: 0 });
    liveLevels.spectrum.fill(0);
    if (context && context.state !== 'closed') void context.close();
  };
}
