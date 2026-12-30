import { BlindEqPlayer } from "@/lib/blind-eq-audio";
import { EQ_COMPARISON_PLAY_EVENT } from "@/lib/tuning-playback-owner";
import { validateEqSampleRate, type EqPreset } from "@/lib/blind-eq";
import type { ChannelMatch } from "@/lib/channel-balance";
import { measureSourceWaveform, type TrackAnalysis } from "@/lib/loudness";

import { boundedLoop, type LoopRange } from "@/lib/playback-loop";
import { comparisonLevels, measureComparison, measureLoop, type LoudnessTarget } from "./levels";

export type Side = 0 | 1;
export type Song = { title: string; artist: string; duration: number; url?: string; catalogUrl?: string; file?: File };
export const original: EqPreset = { name: "Original sound", channels: [{ preampDb: 0, filters: [] }, { preampDb: 0, filters: [] }] };

async function decode(song: Song, context: AudioContext, signal: AbortSignal) {
  const limit = 100_000_000;
  let bytes: ArrayBuffer;
  if (song.file) {
    if (song.file.size > limit) throw Error("Choose an audio file under 100 MB.");
    bytes = await song.file.arrayBuffer();
  } else {
    const response = await fetch(song.url!, { signal });
    if (!response.ok) {
      if (response.status === 401) throw Error("Your listening session has expired. Reload the page or open a local audio file.");
      if (response.status === 403) throw Error("This browser can’t access the recording. Check your site access or open a local audio file.");
      if (response.status === 429) throw Error("Too many song requests. Wait a moment and press Play again.");
      if (response.status >= 500) throw Error("The music library is temporarily unavailable. Try again or open a local audio file.");
      throw Error("This song is unavailable here. Choose another song or open an audio file.");
    }
    if (Number(response.headers.get("content-length")) > limit) throw Error("Choose a recording under 100 MB.");
    bytes = await response.arrayBuffer();
  }
  signal.throwIfAborted();
  if (bytes.byteLength > limit) throw Error("Choose a recording under 100 MB.");
  const buffer = await context.decodeAudioData(bytes);
  signal.throwIfAborted();
  if (buffer.numberOfChannels > 2 || buffer.duration > 1200 || buffer.length * buffer.numberOfChannels * 4 > 200_000_000)
    throw Error("Choose a shorter mono or stereo recording.");
  return buffer;
}

export class ComparisonAudio {
  readonly player = new BlindEqPlayer();
  private source?: Promise<AudioBuffer>;
  private levels?: ReturnType<typeof measureComparison>;
  /** The level both sides play at, in LUFS, or null while they are not matched. */
  lufs: number | null = null;
  private part: LoopRange | null = null;
  private partLevels?: ReturnType<typeof measureLoop>;
  private partRequest = new AbortController();
  private songRequest = new AbortController();
  private mixRequest = new AbortController();
  private generation = 0;
  private requested: Side | null = null;
  private active: Side | null = null;

  /** The part of the song to repeat, or null for the whole song. Used from the next play or seek. */
  get loop() { return this.part; }
  set loop(next) { this.part = next; this.forgetPart(); }
  private forgetPart() {
    this.partRequest.abort();
    this.partRequest = new AbortController();
    this.partLevels = undefined;
  }

  constructor(private song: Song, private onDecode: (seconds: number, peaks: Pick<TrackAnalysis, "waveform">) => void) {}
  load() {
    if (!this.source) {
      const signal = this.songRequest.signal;
      this.source = decode(this.song, this.player.context, signal).then(buffer => {
        signal.throwIfAborted();
        this.onDecode(buffer.duration, { waveform: measureSourceWaveform(buffer) });
        return buffer;
      }).catch(error => { this.source = undefined; throw error; });
    }
    return this.source;
  }
  ownsPlaybackEvent(event: Event) {
    return "source" in event && event.source === this;
  }
  stop() {
    this.generation++;
    this.requested = null;
    this.active = null;
    this.player.pause();
  }
  invalidate() {
    this.stop();
    this.mixRequest.abort();
    this.mixRequest = new AbortController();
    this.levels = undefined;
    this.forgetPart();
  }
  // The user has requested playback. Prepare silently while the reminder is open.
  async prepare(presets: [EqPreset, EqPreset], match?: ChannelMatch) {
    const signal = this.mixRequest.signal;
    const buffer = await this.load();
    signal.throwIfAborted();
    validateEqSampleRate(presets, this.player.context.sampleRate);
    if (!this.levels) {
      this.levels = measureComparison(buffer, presets, match, signal)
        .catch(error => { if (!signal.aborted) this.levels = undefined; throw error; });
    }
    return { buffer, measured: await this.levels };
  }
  /** Both EQs are matched on what is heard: the loop while there is one. The song's own levels are kept for later. */
  private matchLoop(buffer: AudioBuffer, loop: LoopRange, song: Awaited<ReturnType<typeof measureComparison>>, presets: [EqPreset, EqPreset], match?: ChannelMatch) {
    const signal = this.partRequest.signal;
    return this.partLevels ??= measureLoop(buffer, loop, song, presets, match, signal)
      .catch(error => { if (!signal.aborted) this.partLevels = undefined; throw error; });
  }
  get preparingLevels() { return !!this.levels; }
  async play(side: Side, presets: [EqPreset, EqPreset], match: ChannelMatch | undefined, target: LoudnessTarget) {
    if ((this.player.playing && this.active === side) || this.requested === side) { this.stop(); return; }
    if (this.player.playing) { this.player.switch(side); this.active = side; return; }
    const token = ++this.generation, part = this.part;
    this.requested = side;
    try {
      window.dispatchEvent(Object.assign(new Event(EQ_COMPARISON_PLAY_EVENT), { source: this }));
      const [, { buffer, measured }] = await Promise.all([this.player.resume(), this.prepare(presets, match)]);
      if (token !== this.generation) return;
      const loop = part && boundedLoop(part, buffer.duration);
      const { gains, lufs } = comparisonLevels(loop && target !== "off" ? await this.matchLoop(buffer, loop, measured, presets, match) : measured, target);
      if (token !== this.generation || document.hidden) return;
      this.lufs = lufs;
      this.player.playTrack(buffer, presets, gains, side, loop ?? undefined, match);
      this.active = side;
    } finally { if (token === this.generation) this.requested = null; }
  }
  get side() { return this.player.playing ? this.active : null; }
  get pending() { return this.requested; }
  close() { this.stop(); this.songRequest.abort(); this.mixRequest.abort(); this.partRequest.abort(); void this.player.close(); }
}
