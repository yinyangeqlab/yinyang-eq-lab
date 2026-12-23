import { peqCoefficients, type PeqFilter } from "./autoeq";
import { measureSourceWaveform, type TrackAnalysis } from "./loudness";
import { GUIDED_HEADROOM_DB, REGIONS, freshBands, guidedFilters, responseAt, type Bands } from "./guided-tuning";
import { loudnessChange, passageEnergy, type PassageEnergy } from "./passage-loudness";

export type Heard = "tuned" | "start";
export type Passage = { start: number; end: number };
export const PASSAGE_SECONDS = 15;
/** The level-matched comparison needs at least this much audio. */
export const PASSAGE_MIN_SECONDS = 5;

const NATIVE_TYPE = { PK: "peaking", LSC: "lowshelf", HSC: "highshelf" } as const;

/** A stereo copy, so every later stage can assume two channels. Mono is duplicated; extra channels are dropped. */
export function toStereo(context: BaseAudioContext, buffer: AudioBuffer) {
  if (buffer.numberOfChannels === 2) return buffer;
  const stereo = context.createBuffer(2, buffer.length, buffer.sampleRate);
  stereo.copyToChannel(buffer.getChannelData(0), 0);
  stereo.copyToChannel(buffer.getChannelData(Math.min(1, buffer.numberOfChannels - 1)), 1);
  return stereo;
}

/** Pink noise, the most revealing test sound for tone changes. Independent left and right, about −20 dBFS RMS. */
export function pinkNoise(context: BaseAudioContext, seed: number, seconds = PASSAGE_SECONDS) {
  let random = seed >>> 0 || 1;
  const buffer = context.createBuffer(2, Math.floor(seconds * context.sampleRate), context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    // Paul Kellet's economy filter: white noise shaped to −3 dB per octave.
    let b0 = 0, b1 = 0, b2 = 0, power = 0;
    for (let index = 0; index < data.length; index++) {
      random ^= random << 13; random ^= random >>> 17; random ^= random << 5;
      const white = (random >>> 0) / 0x80000000 - 1;
      b0 = .99765 * b0 + white * .0990460; b1 = .96300 * b1 + white * .2965164; b2 = .57000 * b2 + white * 1.0526913;
      const value = b0 + b1 + b2 + white * .1848;
      data[index] = value; power += value * value;
    }
    const scale = .1 / Math.sqrt(power / data.length);
    for (let index = 0; index < data.length; index++) data[index] *= scale;
  }
  return buffer;
}

/** A passage of the default length centred in the track, or the whole track when it is shorter. */
export function defaultPassage(duration: number): Passage {
  const length = Math.min(PASSAGE_SECONDS, duration);
  const start = Math.max(0, Math.min(duration - length, duration / 2 - length / 2));
  return { start, end: start + length };
}

/** A peak-preserving overview of the exact fixed passage, using decoded source PCM (never an EQ side). */
export function guidedPassageWaveform(buffer: AudioBuffer, passage: Passage): Pick<TrackAnalysis, "waveform"> {
  const start = Math.max(0, Math.floor(passage.start * buffer.sampleRate));
  const end = Math.min(buffer.length, Math.ceil(passage.end * buffer.sampleRate));
  return { waveform: measureSourceWaveform(buffer, start, end) };
}

/** One source, one baseline fit and a native biquad for each band. The starting sound sets every band to 0 dB
 * on that same playhead. The level follows each change, so a louder setting never wins for being louder. */
export class GuidedTuner {
  readonly context: AudioContext;
  private volume: GainNode;
  private buffer: AudioBuffer | null = null;
  private passage: Passage = { start: 0, end: PASSAGE_SECONDS };
  private base: PeqFilter[] = [];
  private basePreampDb = 0;
  private settings: Bands = freshBands();
  private heard: Heard = "tuned";
  /** The passage as the starting sound plays it, so its loudness through any setting can be worked out at once. */
  private energy: PassageEnergy = [];
  private trim: GainNode | null = null;
  private nodes: AudioNode[] = [];
  private source: AudioBufferSourceNode | null = null;
  private regions: BiquadFilterNode[] = [];
  private generation = 0;
  private began = 0;
  private offset = 0;

  constructor(volume = .5, sampleRate?: number) {
    this.context = new AudioContext(sampleRate ? { sampleRate } : undefined);
    this.volume = this.context.createGain();
    this.volume.gain.value = volume;
    this.volume.connect(this.context.destination);
  }
  get playing() { return !!this.source && this.context.state === "running"; }
  get track() { return this.buffer; }
  /** Absolute source time, wrapping around the same passage used for comparison. */
  get time() {
    if (!this.source) return this.offset;
    const elapsed = Math.max(0, this.context.currentTime - this.began);
    return this.passage.start + (this.offset - this.passage.start + elapsed) % (this.passage.end - this.passage.start);
  }
  seek(seconds: number) {
    if (!this.buffer || !Number.isFinite(seconds)) return;
    const resume = this.playing;
    this.pause();
    this.offset = Math.max(this.passage.start, Math.min(this.passage.end - 1 / this.buffer.sampleRate, seconds));
    if (resume) this.startSource();
  }
  get loop() { return this.passage; }
  /** The finished EQ's fixed preamp. */
  get preampDb() { return this.basePreampDb - GUIDED_HEADROOM_DB; }
  setVolume(value: number) { this.volume.gain.setTargetAtTime(Math.max(0, Math.min(1, value)), this.context.currentTime, .015); }
  load(buffer: AudioBuffer) { this.pause(); this.buffer = toStereo(this.context, buffer); this.passage = defaultPassage(buffer.duration); this.offset = this.passage.start; this.energy = []; }
  setBase(filters: readonly PeqFilter[], preamp: number) {
    this.pause();
    this.base = filters.map(f => ({...f})); this.basePreampDb = preamp; this.energy = [];
  }
  private gain(i: number) { return this.heard === "start" ? 0 : this.settings[i].gain; }
  private measure() {
    if (!this.buffer || this.energy.length) return;
    const base = this.base.map(f => ({ ...f, type: f.type ?? "PK" as const })), rate = this.context.sampleRate;
    this.energy = passageEnergy(this.buffer, this.passage).map(([hz, power]) => [hz, power * 10 ** (responseAt(hz, base, rate) / 10)]);
  }
  /** The gain that keeps the present setting as loud as the starting sound. It never uses more than the fixed headroom. */
  get matchDb() {
    if (!this.buffer || this.heard === "start") return 0;
    const rate = this.context.sampleRate, filters = guidedFilters(this.settings);
    if (!filters.length) return 0;
    this.measure();
    const response = this.energy.map(([hz]) => responseAt(hz, filters, rate));
    return Math.min(-loudnessChange(this.energy, response), GUIDED_HEADROOM_DB - Math.max(0, ...response));
  }
  setBands(bands: Bands, heard: Heard = "tuned") {
    this.settings = bands; this.heard = heard;
    const time = this.context.currentTime;
    this.regions.forEach((node, i) => {
      node.frequency.setTargetAtTime(bands[i].hz, time, .012);
      node.gain.setTargetAtTime(this.gain(i), time, .012);
    });
    this.trim?.gain.setTargetAtTime(10 ** ((this.preampDb + this.matchDb) / 20), time, .012);
  }
  async play() {
    if (!this.buffer) return false;
    this.pause();
    const request = this.generation;
    await this.context.resume();
    if (request !== this.generation || this.context.state !== "running") return false;
    return this.startSource();
  }
  private startSource() {
    if (!this.buffer) return false;
    // Measured before the music starts, so the first drag does not have to wait for it.
    this.measure();
    const {context} = this;
    const source = context.createBufferSource(), trim = context.createGain();
    source.buffer = this.buffer; source.loop = true; source.loopStart = this.passage.start; source.loopEnd = this.passage.end;
    trim.gain.value = 10 ** ((this.preampDb + this.matchDb) / 20);
    source.connect(trim);
    this.source = source; this.trim = trim; this.nodes = [source, trim];
    let last: AudioNode = trim;
    for (const filter of this.base) {
      const {b, a} = peqCoefficients(filter, context.sampleRate);
      const node = context.createIIRFilter(b, a);
      last.connect(node); last = node; this.nodes.push(node);
    }
    this.regions = REGIONS.map((region, i) => {
      const node = context.createBiquadFilter();
      node.type = NATIVE_TYPE[region.type]; node.Q.value = region.q;
      node.frequency.value = this.settings[i].hz; node.gain.value = this.gain(i);
      last.connect(node); last = node; this.nodes.push(node); return node;
    });
    last.connect(this.volume); this.began = context.currentTime + .02; source.start(this.began, this.offset);
    return true;
  }
  pause() {
    this.generation++;
    if (this.source) this.offset = this.time;
    if (this.source) { try { this.source.stop(); } catch { /* May not have started. */ } }
    this.nodes.forEach(node => node.disconnect());
    this.source = null; this.trim = null; this.nodes = []; this.regions = [];
  }
  measuredRegionResponse(frequencies: readonly number[]): number[] | null {
    if (!this.regions.length) return null;
    const hz = Float32Array.from(frequencies), mag = new Float32Array(hz.length), phase = new Float32Array(hz.length), sum = new Float64Array(hz.length);
    for (const node of this.regions) {
      node.getFrequencyResponse(hz, mag, phase);
      for (let i = 0; i < hz.length; i++) sum[i] += 20 * Math.log10(mag[i]);
    }
    return Array.from(sum);
  }
  async close() { this.pause(); this.volume.disconnect(); if (this.context.state !== "closed") await this.context.close(); }
}
