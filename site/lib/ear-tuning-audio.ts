import { type PeqFilter } from "./autoeq";
import { CHANNEL_MATCH_DELAY_FRAMES, channelBalance, type ChannelMatch } from "./channel-balance";
import { channelMatchGain } from "./eq-loudness";
import { replaceEqStage, safeGain, type EqStage } from "./eq-playback";
import { earStage } from "./ear-setup-audio";
import { filterResponse } from "./eq-response";
import { loudestGainDb } from "./play-level";
import { PLAY_CEILING_DB, peakLimitDb, type SongPeaks } from "./song-peaks";

export const EAR_ADJUSTMENT_LIMIT = 8;
export const EAR_LOW_HZ = 40;
export const EAR_HIGH_HZ = 16000;
export const EAR_SWEEP_SECONDS = 12;
export const EAR_TONE_AMPLITUDE = .16;
export type EarSignal = "sine" | "harmonics" | "pink" | "music";
type GeneratedSignal = Exclude<EarSignal, "music">;
export type EarSweep = { from: number; to: number };
type GeneratedVoice = {
  source: OscillatorNode | AudioBufferSourceNode;
  level: GainNode;
  tone?: OscillatorNode;
};
type ProbeBand = { filter: PeqFilter; halfWidthOctaves: number };
const SOURCE_FADE_SECONDS = .035;
/** How long a sound takes to fade in or out where it would click otherwise. */
export const STOP_FADE_SECONDS = .01;
const MAX_LISTENING_GAIN = .65;

export function gainAtProbe({ filter, halfWidthOctaves }: ProbeBand, frequency: number) {
  const distance = Math.abs(Math.log2(frequency / filter.hz)) / halfWidthOctaves;
  const fade = Math.min(1, Math.max(0, distance * 2 - 1));
  return filter.gain * .5 * (1 + Math.cos(Math.PI * fade));
}

export function sweepFrequency({ from, to }: EarSweep, progress: number) {
  return from * (to / from) ** Math.min(1, Math.max(0, progress));
}

/** Seconds of a sound that have reached the ears. Headphones play later than the audio clock, wireless ones the most. */
export function heardSeconds(context: AudioContext, started: number) {
  return Math.max(0, context.currentTime - (context.outputLatency || context.baseLatency || 0) - started);
}

export function createEarHarmonicWave(context: BaseAudioContext) {
  return context.createPeriodicWave(new Float32Array(6), Float32Array.of(0, 1, .35, .23, .12, .08));
}

/** Takes a level somewhere else from where it is now. A sound that is cut off in mid-wave clicks. */
function slide(gain: AudioParam, level: number, now: number, end: number) {
  // Not cancelAndHoldAtTime: after a finished ramp it holds nothing, and the new ramp would count from the end of the old one.
  const value = gain.value;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(value, now);
  gain.linearRampToValueAtTime(level, end);
}
const fadeOut = (gain: AudioParam, now: number, end: number) => slide(gain, 0, now, end);

/** Fades a sound out and stops it, then calls `done`. Where the audio clock stands still nothing can fade, so it ends at once. */
export function stopSoftly(context: AudioContext, source: AudioScheduledSourceNode, level: GainNode, done: () => void) {
  source.onended = null;
  if (context.state !== "running") {
    source.stop();
    done();
    return;
  }
  const end = context.currentTime + STOP_FADE_SECONDS;
  fadeOut(level.gain, context.currentTime, end);
  source.onended = done;
  source.stop(end);
}

/** Noise that can be repeated: its end runs on into its start, without a step or a gap. */
export function pinkNoise(context: AudioContext, seconds = 4) {
  const buffer = context.createBuffer(1, Math.round(context.sampleRate * seconds), context.sampleRate);
  const samples = buffer.getChannelData(0);
  const bands = new Float64Array(16), blend = Math.round(context.sampleRate * .02);
  let sum = 0, peak = 0;
  for (let i = 1; i < samples.length + blend; i++) {
    // Update one slower random stream per sample, plus a fresh white component.
    const band = 31 - Math.clz32(i & -i);
    if (band < bands.length) {
      const next = 2 * Math.random() - 1;
      sum += next - bands[band];
      bands[band] = next;
    }
    const sample = sum + 2 * Math.random() - 1, past = i - samples.length;
    if (past < 0) samples[i] = sample;
    else samples[past] = samples[past] * Math.sin(Math.PI / 2 * past / blend) + sample * Math.cos(Math.PI / 2 * past / blend);
  }
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  for (let i = 0; i < samples.length; i++) samples[i] *= .30 / Math.max(1, peak);
  return buffer;
}

type Correction = { impulses: AudioBuffer[]; room: number; gains: ((hz: number) => number)[] };
type CorrectionPath = { input: GainNode; matched: GainNode; plain: GainNode; dispose: () => void };

/** The way a sound takes through a left and right correction. The sound without it waits just as long, so switching between
 * the two loses and repeats nothing, and both keep the same room for the largest boost. */
function correctionPath(context: AudioContext, from: AudioNode, to: AudioNode, { impulses, room }: Correction, on: boolean): CorrectionPath {
  const input = context.createGain(), matched = context.createGain(), plain = context.createGain();
  // A mono sound has to reach both ears. A splitter alone gives it to the left one.
  input.channelCount = 2;
  input.channelCountMode = "explicit";
  matched.gain.value = on ? 1 : 0;
  plain.gain.value = on ? 0 : room;
  const splitter = context.createChannelSplitter(2), merger = context.createChannelMerger(2);
  const delay = context.createDelay(1);
  delay.delayTime.value = CHANNEL_MATCH_DELAY_FRAMES / context.sampleRate;
  input.connect(splitter);
  const convolvers = impulses.map((buffer, channel) => {
    const convolver = context.createConvolver();
    convolver.normalize = false;
    convolver.buffer = buffer;
    splitter.connect(convolver, channel);
    convolver.connect(merger, 0, channel);
    return convolver;
  });
  merger.connect(matched).connect(to);
  input.connect(delay).connect(plain).connect(to);
  from.connect(input);
  return { input, matched, plain, dispose: () => {
    from.disconnect(input);
    for (const node of [input, splitter, ...convolvers, merger, matched, delay, plain]) node.disconnect();
  } };
}

export class EarTuningAudio {
  readonly context = new AudioContext();
  private readonly gate = this.context.createGain();
  private readonly mediaLevel = this.context.createGain();
  private readonly headroom = this.context.createGain();
  private readonly adjustmentInput = this.context.createGain();
  private readonly adjustments: BiquadFilterNode[] = [];
  private readonly focusFilter = this.context.createBiquadFilter();
  private readonly focused = this.context.createGain();
  private readonly full = this.context.createGain();
  private readonly mediaIn = this.context.createGain();
  private readonly tones = this.context.createGain();
  private readonly toneLevel = this.context.createGain();
  /** The way past the correction, for the music and for the tones. */
  private readonly direct = [this.context.createGain(), this.context.createGain()];
  private readonly output = this.context.createAnalyser();
  private readonly samples = new Float32Array(1024);
  private stage: EqStage | undefined;
  private appliedBase: PeqFilter[] | undefined;
  private noise: AudioBuffer | undefined;
  private harmonics: PeriodicWave | undefined;
  private readonly voices = new Set<GeneratedVoice>();
  private voice: GeneratedVoice | undefined;
  private scan: (EarSweep & { at: number }) | undefined;
  private mediaActive = false;
  private mediaPause: ReturnType<typeof setTimeout> | undefined;
  private song: SongPeaks | undefined;
  private match: ChannelMatch | undefined;
  private matchOn = false;
  private correction: Correction | undefined;
  private paths: CorrectionPath[] = [];
  /** From the first correction on, sounds also fade before it, so what comes out of it later starts and ends softly too. */
  private corrected = false;
  private ending: ReturnType<typeof setTimeout> | undefined;
  private basePreampDb = 0;
  private request = 0;
  private frequency = EAR_LOW_HZ;
  private headroomLevel = 1;
  private listeningLevel = 0;
  private listeningLimit = 1;
  private gateLevel = 0;
  private probeBand: ProbeBand | undefined;

  constructor(
    private readonly media: HTMLAudioElement,
    /** Called when the sound ends without a call to stop. A sweep that played to its end gives its last frequency. */
    private readonly stopped: (sweepEnd?: number) => void,
    private readonly options: { useListeningHeadroom?: boolean } = {},
  ) {
    const context = this.context;
    this.gate.gain.value = 0;
    this.mediaLevel.gain.value = 0;
    context.createMediaElementSource(media).connect(earStage(context, "swap", this.mediaIn).input);
    this.mediaIn.connect(this.direct[0]).connect(this.mediaLevel).connect(this.gate);
    this.tones.connect(this.direct[1]).connect(this.toneLevel).connect(this.gate);
    this.gate.connect(this.headroom);
    this.focusFilter.type = "bandpass";
    this.focusFilter.Q.value = 1.4;
    this.focused.gain.value = 0;
    let end: AudioNode = this.adjustmentInput;
    for (let i = 0; i < EAR_ADJUSTMENT_LIMIT; i++) {
      const filter = context.createBiquadFilter();
      filter.type = "peaking";
      end.connect(filter);
      end = filter;
      this.adjustments.push(filter);
    }
    this.output.fftSize = this.samples.length;
    end.connect(this.full).connect(this.output);
    end.connect(this.focusFilter).connect(this.focused).connect(this.output);
    this.output.connect(earStage(context, "polarity", context.destination).input);
    this.media.addEventListener("ended", this.onMediaEnded);
    context.addEventListener("statechange", this.onState);
  }

  private onState = () => {
    if (this.context.state !== "running" && this.context.state !== "closed") this.finish();
  };

  private finish = (sweepEnd?: number) => {
    this.stop();
    this.stopped(sweepEnd);
  };

  private onMediaEnded = () => {
    if (!this.mediaActive) return;
    // The end of the song is still under way through the correction.
    if (this.correction) this.ending = setTimeout(() => this.finish(), this.delay * 1000);
    else this.finish();
  };

  private connectPaths() {
    const { correction } = this;
    this.paths = correction ? ([[this.mediaIn, this.mediaLevel], [this.tones, this.toneLevel]] as const).map(([from, to]) => correctionPath(this.context, from, to, correction, this.matchOn)) : [];
  }

  /** The left and right correction of a saved EQ, and whether it is heard now. */
  private setCorrection(match: ChannelMatch | undefined, on: boolean) {
    const context = this.context, now = context.currentTime;
    if (match !== this.match) {
      this.match = match;
      const balance = channelBalance(match, context.sampleRate);
      const retired = this.paths;
      this.correction = undefined;
      if (match && balance) {
        const room = 10 ** (-Math.max(0, balance.maxBoostDb) / 20);
        this.correction = { room, gains: ([0, 1] as const).map(ear => {
          const gain = channelMatchGain(match, ear, context.sampleRate)!;
          return (hz: number) => gain(hz) + 20 * Math.log10(room);
        }), impulses: balance.impulses.map(impulse => {
          const buffer = context.createBuffer(1, impulse.length, context.sampleRate);
          buffer.copyToChannel(Float32Array.from(impulse, value => value * room), 0);
          return buffer;
        }) };
      }
      this.matchOn = on;
      this.connectPaths();
      this.corrected ||= !!this.correction;
      for (const { gain } of this.direct) slide(gain, this.correction ? 0 : 1, now, now + STOP_FADE_SECONDS);
      if (retired.length) setTimeout(() => retired.forEach(path => path.dispose()), 40);
    } else if (on !== this.matchOn) {
      for (const { matched, plain } of this.paths) {
        slide(matched.gain, on ? 1 : 0, now, now + .03);
        slide(plain.gain, on ? 0 : this.correction!.room, now, now + .03);
      }
    }
    this.matchOn = on;
  }

  /** How long a sound is under way through the correction, in seconds. */
  private get delay() {
    return this.correction ? CHANNEL_MATCH_DELAY_FRAMES / this.context.sampleRate : 0;
  }

  configure({ base, preamp, adjustments, bypass, focus, probeHalfWidthOctaves, match, matchOn = true }: {
    base: PeqFilter[]; preamp: number; adjustments: PeqFilter[]; bypass: boolean; focus: boolean; probeHalfWidthOctaves?: number; match?: ChannelMatch; matchOn?: boolean;
  }) {
    this.setCorrection(match, matchOn);
    const now = this.context.currentTime;
    const limit = (frequency: number) => Math.min(frequency, this.context.sampleRate * .45);
    if (base !== this.appliedBase) {
      this.stage = replaceEqStage(this.context, this.headroom, this.adjustmentInput, base.map(filter => ({ ...filter, hz: Math.min(filter.hz, this.context.sampleRate * .49) })), this.stage);
      this.appliedBase = base;
    }
    this.basePreampDb = Math.min(0, preamp);
    if (this.mediaActive) safeGain(this.mediaLevel, this.songGain, now);
    // Reserve the same worst-case boost on both sides of A/B. Finder edits
    // use the spare headroom at the listener's current level before attenuating.
    const boostBudget = adjustments.reduce((sum, filter) => sum + Math.max(0, filter.gain), 0);
    const reserveDb = this.options.useListeningHeadroom ? 0 : boostBudget;
    const headroomLevel = 10 ** ((this.basePreampDb - reserveDb) / 20);
    if (headroomLevel !== this.headroomLevel) {
      safeGain(this.headroom, headroomLevel, now);
      this.headroomLevel = headroomLevel;
    }
    if (this.options.useListeningHeadroom) {
      this.listeningLimit = 10 ** (-boostBudget / 20);
      this.applyListeningLevel(now);
    }
    // A single-band practice probe fades to neutral as the listener seeks away.
    this.probeBand = !bypass && probeHalfWidthOctaves && adjustments.length === 1
      ? { filter: adjustments[0], halfWidthOctaves: probeHalfWidthOctaves }
      : undefined;
    this.adjustments.forEach((node, index) => {
      const filter = adjustments[index];
      if (filter) {
        node.frequency.setTargetAtTime(limit(filter.hz), now, .012);
        node.Q.setTargetAtTime(filter.q, now, .012);
      }
      const gain = index === 0 && this.probeBand ? gainAtProbe(this.probeBand, this.frequency) : filter?.gain ?? 0;
      node.gain.setTargetAtTime(bypass ? 0 : gain, now, .012);
    });
    this.focused.gain.setTargetAtTime(focus ? 1 : 0, now, .015);
    this.full.gain.setTargetAtTime(focus ? 0 : 1, now, .015);
  }

  /** The peaks of the song, so that music plays as loud as it can at the full listening level. The test tones never change. */
  setSong(song: SongPeaks | undefined) {
    if (song === this.song) return;
    this.song = song;
    if (this.mediaActive) safeGain(this.mediaLevel, this.songGain, this.context.currentTime, true, .4);
  }

  private get songGain() {
    if (!this.song) return 1;
    const rate = this.context.sampleRate, base = this.appliedBase ?? [];
    return 10 ** (((this.correction ? this.loudestCorrectedDb(this.song, base, rate, this.correction) : loudestGainDb(this.song, base, rate, this.basePreampDb)) - this.basePreampDb) / 20) / MAX_LISTENING_GAIN;
  }

  /** As loud as the ear with the higher peak allows. */
  private loudestCorrectedDb(song: SongPeaks, base: PeqFilter[], rate: number, { gains, room }: Correction) {
    if (!(song.peak > 0)) return this.basePreampDb;
    const eq = filterResponse([...base], rate), ears = this.matchOn ? gains : [() => 20 * Math.log10(room)];
    const highest = Math.max(...ears.map(ear => peakLimitDb(song, hz => eq(hz) + ear(hz))));
    return Math.max(this.basePreampDb, Math.min(this.basePreampDb + 40, PLAY_CEILING_DB - highest));
  }

  setFrequency(hz: number) {
    const now = this.context.currentTime;
    const frequency = Math.min(hz, this.context.sampleRate * .45);
    this.frequency = frequency;
    this.focusFilter.frequency.setTargetAtTime(frequency, now, .008);
    if (this.probeBand) this.adjustments[0].gain.setTargetAtTime(gainAtProbe(this.probeBand, frequency), now, .012);
    const tone = this.voice?.tone;
    if (tone && !this.scan) {
      tone.frequency.cancelScheduledValues(now);
      tone.frequency.setTargetAtTime(frequency, now, .008);
    }
  }

  volume(value: number) {
    this.listeningLevel = value;
    this.applyListeningLevel(this.context.currentTime, false);
  }

  private applyListeningLevel(now: number, immediateDecrease = true) {
    const gain = MAX_LISTENING_GAIN * Math.min(this.listeningLevel, this.listeningLimit);
    if (gain === this.gateLevel) return;
    safeGain(this.gate, gain, now, immediateDecrease);
    this.gateLevel = gain;
  }

  get outputPeak() {
    this.output.getFloatTimeDomainData(this.samples);
    let peak = 0;
    for (const sample of this.samples) peak = Math.max(peak, Math.abs(sample));
    return peak;
  }

  /** The frequency being generated, for a new sound that has to start where the old one is. */
  get sweepPosition() {
    return this.scan ? sweepFrequency(this.scan, (this.context.currentTime - this.scan.at) / EAR_SWEEP_SECONDS) : null;
  }

  /** The frequency being heard, for the playhead and the marks. */
  get heardSweepPosition() {
    return this.scan ? sweepFrequency(this.scan, heardSeconds(this.context, this.scan.at + this.delay) / EAR_SWEEP_SECONDS) : null;
  }

  switchGenerated(signal: GeneratedSignal, hz: number, sweep?: EarSweep) {
    if (!this.voice || this.context.state !== "running") return false;
    this.startGenerated(signal, hz, sweep);
    return true;
  }

  private startGenerated(signal: GeneratedSignal, hz: number, sweep?: EarSweep) {
    const context = this.context;
    let tone: OscillatorNode | undefined;
    let source: GeneratedVoice["source"];
    if (signal === "pink") {
      const noise = context.createBufferSource();
      noise.buffer = this.noise ??= pinkNoise(context);
      noise.loop = true;
      source = noise;
    } else {
      tone = context.createOscillator();
      if (signal === "harmonics") {
        this.harmonics ??= createEarHarmonicWave(context);
        tone.setPeriodicWave(this.harmonics);
      }
      source = tone;
    }

    const now = context.currentTime;
    const fadeEnd = now + SOURCE_FADE_SECONDS;
    const top = context.sampleRate * .45;
    const range = tone && sweep ? { from: Math.min(sweep.from, top), to: Math.min(sweep.to, top), at: now } : undefined;
    tone?.frequency.setValueAtTime(Math.min(range?.from ?? hz, top), now);
    const level = context.createGain();
    const amplitude = tone ? EAR_TONE_AMPLITUDE : 1;
    level.gain.setValueAtTime(0, now);
    level.gain.linearRampToValueAtTime(amplitude, fadeEnd);
    if (range && tone) {
      const end = now + EAR_SWEEP_SECONDS;
      tone.frequency.exponentialRampToValueAtTime(range.to, end);
      level.gain.setValueAtTime(amplitude, end - .05);
      level.gain.linearRampToValueAtTime(0, end);
    }

    const voice = { source, level, tone };
    source.connect(level).connect(this.tones);
    source.onended = () => {
      this.disposeVoice(voice);
      if (this.voice === voice) this.finish(range?.to);
    };
    source.start(now);
    if (this.corrected) slide(this.toneLevel.gain, 1, now, fadeEnd);
    // Through the correction the end of the sweep is heard later.
    if (range) source.stop(now + EAR_SWEEP_SECONDS + this.delay);
    this.voice = voice;
    this.scan = range;
    this.voices.add(voice);
    // Fade any voices still audible, including a previous crossfade interrupted
    // by another selection. The listening level stays on the common gate.
    for (const previous of this.voices) {
      if (previous === voice) continue;
      fadeOut(previous.level.gain, now, fadeEnd);
      previous.source.stop(fadeEnd);
    }
  }

  private disposeVoice(voice: GeneratedVoice) {
    this.voices.delete(voice);
    voice.source.disconnect();
    voice.level.disconnect();
  }

  async play(signal: EarSignal, volume: () => number, sweep?: EarSweep) {
    if (signal !== "music" && this.switchGenerated(signal, this.frequency, sweep)) return true;
    this.stop();
    const token = this.request;
    try {
      const resume = this.context.resume();
      if (signal === "music") {
        clearTimeout(this.mediaPause);
        this.mediaPause = undefined;
        await Promise.all([resume, this.media.play()]);
        if (token !== this.request) return false;
        if (this.media.ended) {
          this.stop();
          return false;
        }
        this.mediaActive = true;
        if (this.corrected) slide(this.mediaIn.gain, 1, this.context.currentTime, this.context.currentTime + SOURCE_FADE_SECONDS);
        this.mediaLevel.gain.cancelScheduledValues(this.context.currentTime);
        this.mediaLevel.gain.setValueAtTime(this.songGain, this.context.currentTime);
        this.volume(volume());
        return true;
      }
      await resume;
      if (token !== this.request) return false;
      // AudioContext can resume after the user has already moved the playhead.
      this.startGenerated(signal, this.frequency, sweep);
      this.volume(volume());
      return true;
    } catch (error) {
      if (token !== this.request) return false;
      this.stop();
      throw error;
    }
  }

  private pauseMedia() {
    clearTimeout(this.mediaPause);
    this.mediaPause = undefined;
    this.mediaLevel.gain.cancelScheduledValues(this.context.currentTime);
    this.mediaLevel.gain.setValueAtTime(0, this.context.currentTime);
    this.media.pause();
  }

  /** The sound fades out within 10 ms. The listening level closes after that, so a sound that starts meanwhile gets its own. */
  stop() {
    this.request++;
    const now = this.context.currentTime, running = this.context.state === "running", end = running ? now + STOP_FADE_SECONDS : now;
    this.listeningLevel = 0;
    this.gateLevel = 0;
    this.gate.gain.cancelScheduledValues(now);
    this.gate.gain.setValueAtTime(0, end);
    if (running && this.mediaActive) {
      fadeOut(this.mediaLevel.gain, now, end);
      this.mediaPause = setTimeout(() => this.pauseMedia(), STOP_FADE_SECONDS * 1000 + 5);
    } else if (this.mediaPause === undefined || !running) this.pauseMedia();
    clearTimeout(this.ending);
    if (this.correction) {
      // What is still under way through the correction ends with the rest.
      if (running) fadeOut(this.toneLevel.gain, now, end);
      else if (this.mediaActive || this.voice) {
        // It would wait there until the clock runs again.
        this.paths.forEach(path => path.dispose());
        this.connectPaths();
      }
      fadeOut(this.mediaIn.gain, now, end);
    }
    this.mediaActive = false;
    this.voice = undefined;
    for (const voice of this.voices) stopSoftly(this.context, voice.source, voice.level, () => this.disposeVoice(voice));
    this.scan = undefined;
  }

  close() {
    this.stop();
    this.pauseMedia();
    this.media.removeEventListener("ended", this.onMediaEnded);
    this.context.removeEventListener("statechange", this.onState);
    this.stage?.dispose();
    if (this.context.state !== "closed") void this.context.close();
  }
}
