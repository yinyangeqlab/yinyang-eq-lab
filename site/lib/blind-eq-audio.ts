import { comparisonGains, eqCoefficients, type EqPreset } from "./blind-eq";
import { estimateLufs } from "./loudness";
import { bufferTruePeak } from "./listen-headroom";
import { channelBalance, type ChannelMatch } from "./channel-balance";
import { filterResponse } from "./eq-response";
import { PLAY_CEILING_DB, peakLimitDb, type SongPeaks } from "./song-peaks";
import { readEarSetup } from "./ear-setup";
import { earStage } from "./ear-setup-audio";


export type PreparedComparison = { buffers: [AudioBuffer, AudioBuffer]; seconds: number; gains?: [number, number] };

function stats(buffer: AudioBuffer) {
  let power = 0, peak = 0;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    for (const value of buffer.getChannelData(channel)) { power += value * value; peak = Math.max(peak, Math.abs(value)); }
  }
  return { level: Math.sqrt(power / (buffer.length * buffer.numberOfChannels)), peak };
}

/** Both passages with their loudness as a gain. Without enough sound to measure it, their plain signal level counts. */
async function loudnessStats(buffers: readonly [AudioBuffer, AudioBuffer]): Promise<[ReturnType<typeof stats>, ReturnType<typeof stats>]> {
  const [a, b] = [stats(buffers[0]), stats(buffers[1])];
  try { return [{ ...a, level: 10 ** (await estimateLufs(buffers[0]) / 20) }, { ...b, level: 10 ** (await estimateLufs(buffers[1]) / 20) }]; }
  catch { return [a, b]; }
}

/** The highest peak a whole song can reach through a preset. The headphone correction never adds level, so it is left out. */
const presetPeak = (song: SongPeaks, preset: EqPreset, rate: number) => Math.max(...preset.channels.map(({ preampDb, filters }) => 10 ** ((preampDb + peakLimitDb(song, filterResponse(filters, rate), { filters, rate })) / 20)));

/** `swapped` plays the other side of the song through each side of the preset, as an earStage before it does. */
export function connectPreset(context: BaseAudioContext, input: AudioNode, channels: number, preset: EqPreset, balance: ReturnType<typeof channelBalance>, swapped = false) {
  const splitter = context.createChannelSplitter(2), merger = context.createChannelMerger(2);
  input.connect(splitter);
  for (let channel = 0; channel < 2; channel++) {
    const gain = context.createGain(); gain.gain.value = 10 ** (preset.channels[channel].preampDb / 20);
    // Duplicate mono into both headphone channels; never lose the Right preset.
    splitter.connect(gain, channels === 1 ? 0 : swapped ? 1 - channel : channel);
    let previous: AudioNode = gain;
    for (const filter of preset.channels[channel].filters) {
      const { feedforward, feedback } = eqCoefficients(filter, context.sampleRate);
      const node = context.createIIRFilter(feedforward, feedback); previous.connect(node); previous = node;
    }
    if (balance) {
      const convolver = context.createConvolver(); convolver.normalize = false;
      const impulse = context.createBuffer(1, balance.impulses[channel].length, context.sampleRate);
      impulse.copyToChannel(Float32Array.from(balance.impulses[channel], value => value * 10 ** (-Math.max(0, balance.maxBoostDb) / 20)), 0);
      convolver.buffer = impulse; previous.connect(convolver); previous = convolver;
    }
    previous.connect(merger, 0, channel);
  }
  return merger;
}

async function renderComparison(source: AudioBuffer, presets: [EqPreset, EqPreset], start: number, seconds: number, balance: ReturnType<typeof channelBalance>, signal?: AbortSignal, freeListening = false): Promise<[AudioBuffer, AudioBuffer]> {
  const checkActive = () => { if (signal?.aborted) throw Error("Comparison preparation was cancelled."); };
  checkActive();
  if (source.numberOfChannels > 2) throw Error("Use a mono or stereo recording for this comparison.");
  if (!Number.isFinite(start) || start < 0 || !Number.isFinite(seconds) || seconds < (freeListening ? 1 / source.sampleRate : 5 - 1e-6) || start + seconds > source.duration + .001) throw Error("Choose a section inside the recording.");
  // Include half a second of prior audio so IIR filters settle before the passage.
  const lead = Math.min(start, .5), rate = source.sampleRate;
  const frames = Math.floor(seconds * rate), warmup = Math.floor(lead * rate);
  const buffers: AudioBuffer[] = [], swapped = readEarSetup().swap;
  // Render sequentially to keep memory bounded on narrow/mobile devices.
  for (const preset of presets) {
    checkActive();
    const offline = new OfflineAudioContext(2, frames + warmup, rate);
    const input = offline.createBufferSource(); input.buffer = source;
    connectPreset(offline, input, source.numberOfChannels, preset, balance, swapped).connect(offline.destination);
    input.start(0, start - lead, seconds + lead);
    const rendered = await offline.startRendering(); checkActive();
    const trimmed = new AudioBuffer({ numberOfChannels: 2, length: frames, sampleRate: rate });
    for (let channel = 0; channel < 2; channel++) trimmed.copyToChannel(rendered.getChannelData(channel).subarray(warmup, warmup + frames), channel);
    buffers.push(trimmed);
  }
  return [buffers[0], buffers[1]];
}

export async function prepareComparison(source: AudioBuffer, presets: [EqPreset, EqPreset], start: number, seconds: number, match: boolean, signal?: AbortSignal, sharedMatch?: ChannelMatch, freeListening = false, song?: SongPeaks): Promise<PreparedComparison> {
  const balance = sharedMatch ? channelBalance(sharedMatch, source.sampleRate) : null;
  const buffers = await renderComparison(source, presets, start, seconds, balance, signal, freeListening);
  // Free listening can leave the passage. Keep the whole-song estimate as well as the measured passage peak.
  const whole = !freeListening ? undefined : song ? [presetPeak(song, presets[0], source.sampleRate), presetPeak(song, presets[1], source.sampleRate)] as const : null;
  const measured = await loudnessStats(buffers);
  if (freeListening) {
    for (const side of [0, 1]) measured[side].peak = await bufferTruePeak(buffers[side], signal);
  }
  const gains = comparisonGains(measured, match, whole);
  if (signal?.aborted) throw Error("Comparison preparation was cancelled.");
  applyComparisonGains(buffers, gains);
  return { buffers, seconds: buffers[0].duration, gains };
}

function applyComparisonGains(buffers: [AudioBuffer, AudioBuffer], gains: [number, number]) {
  buffers.forEach((buffer, index) => {
    for (let channel = 0; channel < 2; channel++) {
      const samples = buffer.getChannelData(channel);
      for (let i = 0; i < samples.length; i++) samples[i] *= gains[index];
    }
  });
}

/** Matches both sides on one passage, then plays them as loud as the higher peak allows. With `keepLevel` they stay at the
 * quieter side's own level instead, for a comparison that follows tuning at that level. */
export async function preparePassageLevelMatch(source: AudioBuffer, presets: [EqPreset, EqPreset], start: number, end: number, balance: ReturnType<typeof channelBalance>, signal: AbortSignal, keepLevel = false) {
  if (source.numberOfChannels !== 2) throw Error("Ranked playback requires a stereo recording.");
  const buffers = await renderComparison(source, presets, start, end - start, balance, signal);
  const a = await estimateLufs(buffers[0]);
  const b = await estimateLufs(buffers[1]);
  const samplePeak = 10 ** (PLAY_CEILING_DB / 20);
  const ceiling = (buffer: AudioBuffer, level: number) => level + 20 * Math.log10(samplePeak / stats(buffer).peak);
  const target = Math.min(ceiling(buffers[0], a), ceiling(buffers[1], b), ...keepLevel ? [a, b] : []);
  const gains: [number, number] = [10 ** ((target - a) / 20), 10 ** ((target - b) / 20)];
  applyComparisonGains(buffers, gains);
  // The absolute loudness gate can change after attenuation. Verify the measured result.
  const matchedA = await estimateLufs(buffers[0]);
  const matchedB = await estimateLufs(buffers[1]);
  const differenceLu = Math.abs(matchedA - matchedB);
  if (signal.aborted || !Number.isFinite(differenceLu) || differenceLu > .05) throw Error("Could not level-match the selected passage.");
  return { gains, differenceLu };
}

/** Both branches run at the same playhead. Switching changes only their gains. */
export class BlindEqPlayer {
  readonly context: AudioContext;
  private sources: AudioBufferSourceNode[] = [];
  private branches: GainNode[] = [];
  private master: GainNode;
  private out: ReturnType<typeof earStage>;
  private swap?: ReturnType<typeof earStage>;
  private ownsContext: boolean;
  private began = 0;
  private offset = 0;
  private length = 1;
  private side: 0 | 1 = 0;
  private running = false;
  private trackPlayback = false;
  private loopRange?: { start: number; end: number };
  constructor(context?: AudioContext) { this.context = context ?? new AudioContext(); this.ownsContext = !context; this.master = this.context.createGain(); this.master.gain.value = .25; this.out = earStage(this.context, "polarity", this.context.destination); this.master.connect(this.out.input); }
  get playing() { return this.running && this.context.state === "running"; }
  get time() {
    if (!this.running) return this.offset;
    const time = this.offset + Math.max(0, this.context.currentTime - this.began);
    if (!this.trackPlayback) return time % this.length;
    const loop = this.loopRange;
    return loop && time >= loop.end
      ? loop.start + (time - loop.start) % (loop.end - loop.start)
      : Math.min(time, this.length);
  }
  get elapsed() { return this.context.currentTime; }
  setVolume(value: number) { this.master.gain.setTargetAtTime(Math.max(0, Math.min(1, value)), this.context.currentTime, .015); }
  async resume() { await this.context.resume(); }
  play(prepared: PreparedComparison, side: 0 | 1) {
    this.pause(); this.trackPlayback = false; this.length = prepared.seconds; this.side = side;
    const when = this.context.currentTime + .02; this.began = when;
    this.sources = prepared.buffers.map((buffer, index) => {
      const source = this.context.createBufferSource(), gain = this.context.createGain();
      source.buffer = buffer; source.loop = true;
      gain.gain.value = index === side ? 1 : 0;
      source.connect(gain); gain.connect(this.master); source.start(when, this.offset % this.length);
      this.branches.push(gain); return source;
    });
    this.running = true;
  }
  playTrack(source: AudioBuffer, presets: [EqPreset, EqPreset], gains: [number, number], side: 0 | 1, loop?: { start: number; end: number }, sharedMatch?: ChannelMatch) {
    this.pause();
    this.trackPlayback = true;
    this.length = source.duration;
    this.loopRange = loop;
    const input = this.context.createBufferSource();
    input.buffer = source;
    if (loop) {
      input.loop = true;
      input.loopStart = loop.start;
      input.loopEnd = loop.end;
      if (this.offset < loop.start || this.offset >= loop.end) this.offset = loop.start;
    } else if (this.offset >= this.length) this.offset = 0;
    const balance = sharedMatch ? channelBalance(sharedMatch, this.context.sampleRate) : null;
    const song = this.context.createGain();
    this.swap = earStage(this.context, "swap", song);
    input.connect(this.swap.input);
    this.branches = presets.map((preset, index) => {
      const level = this.context.createGain();
      level.gain.value = gains[index];
      connectPreset(this.context, song, source.numberOfChannels, preset, balance).connect(level);
      const gate = this.context.createGain();
      gate.gain.value = index === side ? 1 : 0;
      level.connect(gate);
      gate.connect(this.master);
      return gate;
    });
    this.sources = [input];
    this.began = this.context.currentTime + .02;
    this.running = true;
    input.onended = () => {
      if (this.sources[0] !== input) return;
      this.running = false;
      this.pause();
      this.offset = this.length;
    };
    input.start(this.began, this.offset);
  }
  seek(seconds: number) {
    this.pause();
    this.offset = Math.max(0, seconds);
  }
  switch(side: 0 | 1) {
    this.side = side;
    this.branches.forEach((gain, index) => {
      const now = this.context.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(index === side ? 1 : 0, now, .01);
    });
  }
  pause() {
    if (this.running) this.offset = Math.max(0, this.time);
    const now = this.context.currentTime, sources = this.sources, branches = this.branches, swap = this.swap, heard = this.playing && now >= this.began;
    const disconnect = () => { for (const node of [...sources, ...branches]) node.disconnect(); swap?.dispose(); };
    // Cutting a sound off in mid-wave clicks, so it fades within 10 ms. The volume stays as it is: the next sound uses it at once.
    if (heard) for (const { gain } of branches) { gain.cancelScheduledValues(now); gain.setTargetAtTime(0, now, .002); }
    sources.forEach((source, index) => { source.onended = heard && !index ? disconnect : null; source.stop(heard ? now + .01 : 0); });
    if (!heard) disconnect();
    this.sources = []; this.branches = []; this.swap = undefined; this.running = false;
  }
  restart() { this.pause(); this.offset = 0; }
  async close() { this.pause(); this.master.disconnect(); this.out.dispose(); if (this.ownsContext && this.context.state !== "closed") await this.context.close(); }
}
