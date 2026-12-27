/** Stopping a song in the middle of a wave clicks, so its sound goes down in 10 ms before it stops. The next play brings it back. */
const FADE_SECONDS = .01;
/** On a busy computer the sound runs late. Nothing waits longer for it than this. */
const LONGEST_WAIT_MS = 250;
/** 100 dB below full scale. The EQ still rings that quietly for a moment after a pause. */
const SILENCE = 1e-5;

export function attachPauseFade(audio: HTMLMediaElement, context: AudioContext) {
  const node = context.createAnalyser(), output = context.createGain(), gain = output.gain;
  node.fftSize = 512; node.connect(output);
  const newest = new Float32Array(node.fftSize), silent = () => { node.getFloatTimeDomainData(newest); return newest.every(value => Math.abs(value) < SILENCE); };
  let timer: ReturnType<typeof setTimeout> | undefined, raising: ReturnType<typeof setTimeout> | undefined, faded = false, over = 0, settle = () => {};
  let paused = Promise.resolve();
  /** What the browser has already prepared for the speakers cannot change any more, and a fade that begins in the past jumps.
   * So it starts a moment later, and never before the last one is over. */
  const ramp = (from: number, to: number) => {
    const start = Math.max(over, context.currentTime + (context.baseLatency || 0) + FADE_SECONDS);
    over = start + FADE_SECONDS;
    gain.setValueAtTime(from, start);
    gain.linearRampToValueAtTime(to, over);
  };
  /** Raises the sound once it arrives. The song's position can move before that, and the fade would be over too early. */
  const restore = () => {
    clearTimeout(raising);
    if (!faded || timer !== undefined) return;
    const latest = performance.now() + LONGEST_WAIT_MS;
    const raise = () => {
      if (audio.paused) return;
      if (!document.hidden && silent() && performance.now() < latest) { raising = setTimeout(raise, 2); return; }
      faded = false; ramp(0, 1);
    };
    raise();
  };
  /** Stops at once if a fade is under way, so that a new start is not stopped by it. */
  function end() {
    if (timer === undefined) return;
    clearTimeout(timer); timer = undefined;
    audio.pause(); settle();
  }
  audio.addEventListener("play", restore);
  return {
    node,
    output,
    end,
    get active() { return timer !== undefined; },
    /** Resolves once the song is paused. A hidden page pauses at once, because its timers run late. */
    pause() {
      if (timer !== undefined) return paused;
      clearTimeout(raising);
      if (audio.paused || document.hidden || context.state !== "running") { audio.pause(); return Promise.resolve(); }
      // A song that was not raised yet is still silent.
      if (faded) { audio.pause(); return Promise.resolve(); }
      ramp(1, 0);
      const latest = performance.now() + LONGEST_WAIT_MS;
      faded = true;
      paused = new Promise<void>(resolve => { settle = resolve; });
      // The fade runs on the clock of the sound, which can be behind the clock of the page.
      const stop = () => {
        if (context.state === "running" && context.currentTime < over && performance.now() < latest) timer = setTimeout(stop, 2);
        else end();
      };
      timer = setTimeout(stop, 1000 * (over - context.currentTime));
      return paused;
    },
    dispose() { end(); clearTimeout(raising); audio.removeEventListener("play", restore); }
  };
}
