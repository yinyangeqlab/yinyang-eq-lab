/**
 * Playback for guided tuning. One looping passage feeds two branches that run at the same playhead:
 *   passage → fixed headroom → headphone fit ─┬─ starting sound ──────────────┐
 *                                             └─ the five regions → tuned ───┴─ volume → output
 * Switching between "tuned" and "starting sound" only changes two gains, so the music never restarts.
 * The five regions are native biquads, so moving a slider glides the gain instead of rebuilding filters.
 * Loudness is not matched here: headroom is fixed for the run, so a boost is a real boost.
 */
import { peqCoefficients, type PeqFilter } from "./autoeq";
import { REGIONS, guidedHeadroomDb, type Gains, type RegionKey } from "./guided-tuning";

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
export function pinkNoise(context: BaseAudioContext, seconds = PASSAGE_SECONDS) {
  const buffer = context.createBuffer(2, Math.floor(seconds * context.sampleRate), context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    // Paul Kellet's economy filter: white noise shaped to −3 dB per octave.
    let b0 = 0, b1 = 0, b2 = 0, power = 0;
    for (let index = 0; index < data.length; index++) {
      const white = Math.random() * 2 - 1;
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

export class GuidedTuner {
  readonly context: AudioContext;
  private volume: GainNode;
  private buffer: AudioBuffer | null = null;
  private passage: Passage = { start: 0, end: PASSAGE_SECONDS };
  private base: PeqFilter[] = [];
  private basePreampDb = 0;
  private gains: Gains = { sub: 0, bass: 0, mids: 0, ear: 0, treble: 0 };
  private heard: Heard = "tuned";
  private nodes: AudioNode[] = [];
  private source: AudioBufferSourceNode | null = null;
  private regions = new Map<RegionKey, BiquadFilterNode>();
  private gates: Record<Heard, GainNode> | null = null;
  readonly headroomDb: number;

  constructor(volume = .5) {
    this.context = new AudioContext();
    this.headroomDb = guidedHeadroomDb(this.context.sampleRate);
    this.volume = this.context.createGain();
    this.volume.gain.value = volume;
    this.volume.connect(this.context.destination);
  }
  get playing() { return !!this.source && this.context.state === "running"; }
  get track() { return this.buffer; }
  get loop() { return this.passage; }
  /** The gain applied to both sounds before any filter: the fit's own preamp and the fixed headroom, in dB. */
  get preampDb() { return this.basePreampDb - this.headroomDb; }

  setVolume(value: number) { this.volume.gain.setTargetAtTime(Math.max(0, Math.min(1, value)), this.context.currentTime, .015); }
  /** Loads a passage source. Playback stops; call play() again. */
  load(buffer: AudioBuffer, passage = defaultPassage(buffer.duration)) { this.pause(); this.buffer = toStereo(this.context, buffer); this.passage = passage; }
  /** The headphone fit under both sounds. Playback restarts in place if it was running. */
  setBase(filters: readonly PeqFilter[], preampDb: number) {
    this.base = filters.map(filter => ({ ...filter })); this.basePreampDb = Math.min(0, preampDb);
    if (this.source) this.play();
  }
  setGains(gains: Gains) {
    this.gains = { ...gains };
    for (const [key, node] of this.regions) node.gain.setTargetAtTime(gains[key], this.context.currentTime, .02);
  }
  hear(which: Heard) {
    this.heard = which;
    if (!this.gates) return;
    const now = this.context.currentTime;
    for (const side of ["tuned", "start"] as const) {
      this.gates[side].gain.cancelScheduledValues(now);
      this.gates[side].gain.setTargetAtTime(side === which ? 1 : 0, now, .01);
    }
  }
  async play() {
    if (!this.buffer) return;
    this.pause();
    await this.context.resume();
    const { context } = this, track = this.buffer;
    const source = context.createBufferSource();
    source.buffer = track; source.loop = true; source.loopStart = this.passage.start; source.loopEnd = Math.min(track.duration, this.passage.end);
    const headroom = context.createGain();
    headroom.gain.value = 10 ** (this.preampDb / 20);
    source.connect(headroom);
    let end: AudioNode = headroom;
    const made: AudioNode[] = [source, headroom];
    for (const filter of this.base) {
      const { b, a } = peqCoefficients({ ...filter, hz: Math.min(filter.hz, context.sampleRate * .49) }, context.sampleRate);
      const node = context.createIIRFilter(b, a);
      end.connect(node); end = node; made.push(node);
    }
    const gates = { tuned: context.createGain(), start: context.createGain() };
    gates.tuned.gain.value = this.heard === "tuned" ? 1 : 0;
    gates.start.gain.value = this.heard === "start" ? 1 : 0;
    end.connect(gates.start);
    this.regions.clear();
    for (const region of REGIONS) {
      const node = context.createBiquadFilter();
      node.type = NATIVE_TYPE[region.type];
      node.frequency.value = Math.min(region.hz, context.sampleRate * .49);
      node.Q.value = region.q;
      node.gain.value = this.gains[region.key];
      end.connect(node); end = node; made.push(node);
      this.regions.set(region.key, node);
    }
    end.connect(gates.tuned);
    gates.tuned.connect(this.volume); gates.start.connect(this.volume);
    made.push(gates.tuned, gates.start);
    this.nodes = made; this.gates = gates; this.source = source;
    source.start(context.currentTime + .02, this.passage.start);
  }
  pause() {
    if (this.source) { try { this.source.stop(); } catch { /* never started */ } }
    for (const node of this.nodes) node.disconnect();
    this.nodes = []; this.source = null; this.gates = null; this.regions.clear();
  }
  /**
   * The response the five region nodes are producing right now, in dB at each frequency, read from the audio
   * nodes themselves. Used to confirm the sound matches the graph. Null when nothing is playing.
   */
  measuredRegionResponse(frequencies: readonly number[]) {
    if (!this.regions.size) return null;
    const hz = Float32Array.from(frequencies), magnitude = new Float32Array(hz.length), phase = new Float32Array(hz.length);
    const total = new Float64Array(hz.length);
    for (const node of this.regions.values()) {
      node.getFrequencyResponse(hz, magnitude, phase);
      for (let index = 0; index < total.length; index++) total[index] += 20 * Math.log10(Math.max(1e-12, magnitude[index]));
    }
    return Array.from(total);
  }
  async close() { this.pause(); this.volume.disconnect(); if (this.context.state !== "closed") await this.context.close(); }
}
