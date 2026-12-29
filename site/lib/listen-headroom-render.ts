import type { PeqFilter } from "./autoeq";
import type { channelBalance } from "./channel-balance";
import { replaceEqStage } from "./eq-playback";
import { bufferTruePeak, measuredListenGain } from "./listen-headroom";
import { catalogPeaks, listenProfileKey, type ListenPeakCatalog } from "./listen-headroom-catalog";
import { loudestSharedGainDb, matchedTrimsDb } from "./play-level";
import type { SongPeaks } from "./song-peaks";

type Fit = { filters: PeqFilter[]; preamp: number };
type Balance = ReturnType<typeof channelBalance>;

/** The fixed Listen graph, in playback order. Unlike a saved preset, Listen applies
 * unscaled channel impulses before EQ. Do not subtract the channel boost again. */
async function renderSide(source: AudioBuffer, filters: PeqFilter[], balance: Balance, signal: AbortSignal) {
  signal.throwIfAborted();
  const rate = source.sampleRate;
  // Keep filter state over the whole song. Allow the FIR and another second of IIR decay.
  const frames = source.length + (balance?.impulses[0].length ?? 0) + rate;
  if (frames > 32 * 1024 * 1024) throw Error("This recording is too long for a single offline render.");
  const context = new OfflineAudioContext(2, frames, rate);
  const input = context.createBufferSource();
  input.buffer = source;
  const split = context.createChannelSplitter(2), merge = context.createChannelMerger(2);
  input.connect(split);
  for (let channel = 0; channel < 2; channel++) {
    const impulse = balance?.impulses[channel];
    if (impulse) {
      const node = context.createConvolver();
      node.normalize = false;
      const buffer = context.createBuffer(1, impulse.length, rate);
      buffer.getChannelData(0).set(impulse);
      node.buffer = buffer;
      split.connect(node, Math.min(channel, source.numberOfChannels - 1));
      node.connect(merge, 0, channel);
    } else {
      split.connect(merge, Math.min(channel, source.numberOfChannels - 1), channel);
    }
  }
  replaceEqStage(context, merge, context.destination, filters);
  input.start();
  const rendered = await context.startRendering();
  signal.throwIfAborted();
  return bufferTruePeak(rendered, signal);
}

type FixedPair = {
  fits: readonly [Fit, Fit];
  song: SongPeaks;
  balance: Balance;
  allowBoost?: boolean;
};

function settings({ fits, song, balance }: FixedPair, rate: number) {
  if (!(song.peak > 0) || !Number.isFinite(song.peak)) throw Error("Use a measured recording.");
  const filters = fits.map(fit => fit.filters.map(filter => ({ ...filter })));
  const trimsDb = matchedTrimsDb(song, filters, rate);
  const fallback = Math.min(0, ...fits.map((fit, i) => fit.preamp - trimsDb[i])) - 1;
  const estimated = loudestSharedGainDb(song, filters.map((chain, i) => ({ filters: chain, trimDb: trimsDb[i] })), rate, fallback);
  const penalty = balance?.maxBoostDb ?? 0;
  return { filters, trimsDb, previousDb: estimated - penalty, fallbackDb: fallback - penalty };
}

function plan(pair: ReturnType<typeof settings>, peaks: readonly [number, number], allowBoost: boolean) {
  const { previousDb, fallbackDb, trimsDb } = pair;
  return { ...measuredListenGain(peaks, previousDb, fallbackDb, allowBoost), previousDb, trimsDb, peaks };
}

/** Synchronous, before playback or decode. Only a whole, original catalog recording in
 * fixed Loudest playback at normal speed can use this. A miss leaves the fast guard in place. */
export function precomputedListenPair(options: FixedPair & {
  catalog: ListenPeakCatalog;
  sha256: string;
  rate: number;
  dynamics: boolean;
  playbackRate: number;
}) {
  const { catalog, sha256, rate, fits, balance, dynamics, playbackRate, allowBoost = false } = options;
  if (balance || dynamics !== false || playbackRate !== 1) return;
  const peaks = catalogPeaks(catalog, sha256, rate, fits.map(fit => fit.filters));
  if (!peaks) return;
  const pair = settings(options, rate);
  // Reuse the untrimmed peak of either side even when the other side or order changes.
  const trimmed = (i: 0 | 1) => peaks[i] * Math.fround(10 ** (pair.trimsDb[i] / 20));
  return plan(pair, [trimmed(0), trimmed(1)], allowBoost);
}

type DecodedPair = FixedPair & { source: AudioBuffer; signal: AbortSignal };
type Entry = { key: string; peak: number };

/** Reuse whole-song measurements within one decoded recording. Own the buffer
 * for this session, without editing its PCM. Start a new session on replacement.
 * A changed filter or impulse always requires a fresh measurement. */
export function listenMeasurementSession(source: AudioBuffer) {
  const rate = source.sampleRate;
  if (source.numberOfChannels < 1 || source.numberOfChannels > 2) throw Error("Use a mono or stereo recording.");
  let previous: Balance = null;
  let recent: Entry[] = [];
  function sameCorrection(balance: Balance) {
    if (!previous || !balance) return previous === balance;
    return previous.impulses.every((old, ch) => old.length === balance.impulses[ch].length &&
      old.every((v, i) => v === balance.impulses[ch][i]));
  }
  function snapshot(balance: Balance): Balance {
    if (!balance) return null;
    const [left, right] = balance.impulses;
    return { ...balance, impulses: [left.slice(), right.slice()] };
  }
  return async (options: FixedPair & { signal: AbortSignal }) => {
    const { signal, balance, allowBoost = false } = options;
    signal.throwIfAborted();
    const pair = settings(options, rate);
    const matches = sameCorrection(balance);
    const correction = matches ? previous : snapshot(balance);
    const entries = matches ? recent.slice() : [];
    let renderedSides = 0;
    async function measure(i: number) {
      const key = listenProfileKey(pair.filters[i]);
      let peak = entries.find(entry => entry.key === key)?.peak;
      if (peak === undefined) {
        peak = await renderSide(source, pair.filters[i], correction, signal);
        renderedSides++;
        entries.push({ key, peak });
      }
      return peak * Math.fround(10 ** (pair.trimsDb[i] / 20));
    }
    const a = await measure(0), b = await measure(1);
    signal.throwIfAborted();
    // Publish only after the complete pair is ready. Store no rendered audio.
    const result = plan(pair, [a, b], allowBoost);
    previous = correction;
    recent = entries.slice(-8);
    return { ...result, renderedSides };
  };
}

/** One-off desktop reference. Hold a session instead to reuse sides across comparisons. */
export async function measureListenPair(options: DecodedPair) {
  options.signal.throwIfAborted();
  return listenMeasurementSession(options.source)(options);
}
