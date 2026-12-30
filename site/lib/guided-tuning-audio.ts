import { peqCoefficients, type PeqFilter } from "./autoeq";
import { measureSourceWaveform, type TrackAnalysis } from "./loudness";
import { GUIDED_CEILING_DB, GUIDED_ROOM_DB, REGIONS, freshBands, guidedFilters, responseAt, type Bands } from "./guided-tuning";
import { loudnessChange, passageEnergy, type PassageEnergy } from "./passage-loudness";
import { loudestGainDb } from "./play-level";
import { earStage } from "./ear-setup-audio";
import { insideLoop } from "./playback-loop";
import { START_VOLUME, type SongPeaks } from "./song-peaks";

export type Heard = "tuned" | "start";
export type Passage = { start: number; end: number };
/** The level-matched comparison needs at least this much audio, so a loop is never shorter. */
export const PASSAGE_MIN_SECONDS = 5;
const NOISE_SECONDS = 15;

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
export function pinkNoise(context: BaseAudioContext, seed: number, seconds = NOISE_SECONDS) {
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

const waveforms = new WeakMap<AudioBuffer, Pick<TrackAnalysis, "waveform">>();
/** A peak-preserving overview of the whole song from its decoded source PCM (never an EQ side), measured once. */
export function guidedWaveform(buffer: AudioBuffer): Pick<TrackAnalysis, "waveform"> {
  let analysis = waveforms.get(buffer);
  if (!analysis) waveforms.set(buffer, analysis = { waveform: measureSourceWaveform(buffer) });
  return analysis;
}

/** Longer parts are matched in loudness on this many one-second pieces spread evenly over them. */
export const MATCH_SECONDS = 90;
function samplePeak(buffer: AudioBuffer, from: number, to: number) {
  let peak = 0;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = from; i < to; i++) { const size = Math.abs(data[i]); if (size > peak) peak = size; }
  }
  return peak;
}
/** What the blind comparison is matched on: the part itself, or pieces from all over it when it is long.
 * `trim` turns both sides down together when the part has a higher peak than its pieces, so neither can clip. */
export function comparisonSource(context: BaseAudioContext, buffer: AudioBuffer, { start, end }: Passage): { buffer: AudioBuffer; start: number; end: number; trim: number } {
  const rate = buffer.sampleRate, from = Math.max(0, Math.floor(start * rate)), to = Math.min(buffer.length, Math.ceil(end * rate));
  if (to - from <= MATCH_SECONDS * rate) return { buffer, start, end, trim: 1 };
  const piece = Math.floor(rate), pieces = context.createBuffer(buffer.numberOfChannels, piece * MATCH_SECONDS, rate), step = (to - from - piece) / (MATCH_SECONDS - 1);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < MATCH_SECONDS; i++) { const at = from + Math.floor(i * step); pieces.copyToChannel(data.subarray(at, at + piece), channel, i * piece); }
  }
  const sampled = samplePeak(pieces, 0, pieces.length), whole = samplePeak(buffer, from, to);
  return { buffer: pieces, start: 0, end: pieces.duration, trim: sampled > 0 ? Math.min(1, sampled / whole) : 1 };
}

/** One source, one baseline fit and a native biquad for each band. The whole song plays and starts again at its end,
 * unless the listener loops a part of it. The starting sound sets every band to 0 dB on that same playhead. The level follows each change, so a louder setting never wins for being louder. */
export class GuidedTuner {
  readonly context: AudioContext;
  private volume: GainNode;
  private buffer: AudioBuffer | null = null;
  private part: Passage | null = null;
  private base: PeqFilter[] = [];
  private basePreampDb = 0;
  private settings: Bands = freshBands();
  private heard: Heard = "tuned";
  /** What plays, as the starting sound plays it, so its loudness through any setting can be worked out at once. */
  private energy: PassageEnergy = [];
  /** The starting EQ at each of those frequencies, in dB. */
  private baseResponse: number[] = [];
  /** The whole song without the starting EQ. It is measured once, so removing a loop does not measure it again. */
  private song: PassageEnergy = [];
  /** How high the song's peaks go, once that is known. Until then every level leaves room for a full-level song. */
  private peaks: SongPeaks | undefined;
  private startDb: number | null = null;
  private trim: GainNode | null = null;
  private nodes: AudioNode[] = [];
  private source: AudioBufferSourceNode | null = null;
  private regions: BiquadFilterNode[] = [];
  private generation = 0;
  private began = 0;
  private offset = 0;

  constructor(volume: number = START_VOLUME, sampleRate?: number) {
    this.context = new AudioContext(sampleRate ? { sampleRate } : undefined);
    this.volume = this.context.createGain();
    this.volume.gain.value = volume;
    this.volume.connect(earStage(this.context, "both", this.context.destination).input);
  }
  get playing() { return !!this.source && this.context.state === "running"; }
  get track() { return this.buffer; }
  /** Time in the song, wrapping around whatever repeats. */
  get time() {
    if (!this.source) return this.offset;
    const elapsed = Math.max(0, this.context.currentTime - this.began), { start, end } = this.loop;
    return start + (this.offset - start + elapsed) % (end - start);
  }
  seek(seconds: number) {
    if (!this.buffer || !Number.isFinite(seconds)) return;
    const resume = this.playing;
    this.pause();
    this.offset = Math.max(0, Math.min(this.buffer.duration - 1 / this.buffer.sampleRate, insideLoop(this.part, seconds)));
    if (resume) this.startSource();
  }
  /** The part the listener loops, or null while the whole song plays. */
  get segment() { return this.part; }
  /** What repeats: that part, or the whole song. */
  get loop(): Passage { return this.part ?? { start: 0, end: this.buffer?.duration ?? NOISE_SECONDS }; }
  /** Loops one part, or the whole song again with null. Music already inside the part plays on without a gap; otherwise it moves to the part's start. */
  setLoop(part: Passage | null) {
    if (!this.buffer) return;
    const time = this.time;
    this.part = part; this.energy = [];
    if (insideLoop(part, time) !== time) { this.seek(time); return; }
    if (!this.source) return;
    this.offset = time; this.began = this.context.currentTime;
    const { start, end } = this.loop;
    this.source.loopStart = start; this.source.loopEnd = end;
    this.setLevel();
  }
  /** The fixed level while tuning: as loud as the starting sound can go on this song, less the room a boosted setting needs.
   * The finished EQ has its own preamp (finishedPreamp). */
  get preampDb() {
    return this.startDb ??= loudestGainDb(this.peaks, this.base, this.context.sampleRate, Math.min(this.basePreampDb, GUIDED_CEILING_DB)) - GUIDED_ROOM_DB;
  }
  /** The song's peaks, when they are measured after it was loaded. Music that already plays gets louder gently. */
  setPeaks(peaks: SongPeaks) { this.peaks = peaks; this.startDb = null; this.setLevel(.4); }
  setVolume(value: number) { this.volume.gain.setTargetAtTime(Math.max(0, Math.min(1, value)), this.context.currentTime, .015); }
  load(buffer: AudioBuffer, peaks?: SongPeaks) {
    this.pause();
    this.peaks = peaks; this.startDb = null;
    this.buffer = toStereo(this.context, buffer); this.part = null; this.offset = 0; this.energy = [];
    // Measured while the song is still loading, so the first play and the first drag do not have to wait for it.
    this.song = passageEnergy(this.buffer, this.loop);
  }
  setBase(filters: readonly PeqFilter[], preamp: number) {
    this.pause();
    this.base = filters.map(f => ({...f})); this.basePreampDb = preamp; this.energy = []; this.startDb = null;
  }
  private gain(i: number) { return this.heard === "start" ? 0 : this.settings[i].gain; }
  private measure() {
    if (!this.buffer || this.energy.length) return;
    const base = this.base.map(f => ({ ...f, type: f.type ?? "PK" as const })), rate = this.context.sampleRate;
    const heard = this.part ? passageEnergy(this.buffer, this.part) : this.song;
    this.baseResponse = heard.map(([hz]) => responseAt(hz, base, rate));
    this.energy = heard.map(([hz, power], i) => [hz, power * 10 ** (this.baseResponse[i] / 10)]);
  }
  /** The gain that keeps the present setting as loud as the starting sound. It never lifts the song's peaks, starting EQ included, above the ceiling. */
  get matchDb() {
    if (!this.buffer || this.heard === "start") return 0;
    const rate = this.context.sampleRate, filters = guidedFilters(this.settings);
    if (!filters.length) return 0;
    this.measure();
    const response = this.energy.map(([hz]) => responseAt(hz, filters, rate));
    const peak = Math.max(0, ...response.map((db, i) => db + this.baseResponse[i]));
    const most = loudestGainDb(this.peaks, [...this.base, ...filters], rate, GUIDED_CEILING_DB - peak);
    return Math.min(-loudnessChange(this.energy, response), most - this.preampDb);
  }
  setBands(bands: Bands, heard: Heard = "tuned") {
    this.settings = bands; this.heard = heard;
    const time = this.context.currentTime;
    this.regions.forEach((node, i) => {
      node.frequency.setTargetAtTime(bands[i].hz, time, .012);
      node.gain.setTargetAtTime(this.gain(i), time, .012);
    });
    this.setLevel();
  }
  private setLevel(seconds = .012) { this.trim?.gain.setTargetAtTime(10 ** ((this.preampDb + this.matchDb) / 20), this.context.currentTime, seconds); }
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
    source.buffer = this.buffer; source.loop = true; source.loopStart = this.loop.start; source.loopEnd = this.loop.end;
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
