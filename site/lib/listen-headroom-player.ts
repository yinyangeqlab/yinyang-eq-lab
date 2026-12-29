import type { PeqFilter } from "./autoeq";
import { safeGain } from "./eq-playback";
import { measuredListenGain } from "./listen-headroom";
import { listenProfileKey } from "./listen-headroom-catalog";
import { coversRecording, libraryProfile, playedWholeStream, type LibrarySource } from "./listen-headroom-library";
import type { ListenProgress, ListenScan } from "./listen-headroom-stream";
import type { PacketSource } from "./listen-headroom-ranges";

type Pair = [number, number];
type Input = {
  source: number;
  chains: PeqFilter[][];
  impulses?: ListenScan["impulses"];
  trims: number[];
  estimatedDb: number;
  fallbackDb: number;
  measuredSong: boolean;
  canRecover: boolean;
  library?: LibrarySource;
  settledAt?: number;
  current: () => boolean;
};
type Active = Input & {
  appliedDb: number;
  live: Pair;
  complete?: Pair;
  profile?: ReturnType<typeof libraryProfile>;
  restored?: boolean;
};

function validPeaks(peaks: unknown, count: number): peaks is number[] {
  return Array.isArray(peaks) && peaks.length === count && peaks.every(x => Number.isFinite(x) && x >= 0);
}

// Transfer one stereo block at a time. The player keeps ownership of the original
// decoded song. Neither cancellation nor a failed worker publishes a partial scan.
function scanSong(buffer: AudioBuffer, chains: PeqFilter[][], impulses: ListenScan["impulses"],
  done: (peaks: number[]) => void, progress?: ListenProgress) {
  const worker = new Worker(new URL("./listen-headroom.worker.ts", import.meta.url), { type: "module" });
  let offset = 0, stopped = false;
  const stop = () => { stopped = true; worker.terminate(); };
  function send() {
    try {
      // Fewer main-thread round trips on the short, verified library path.
      // One stereo transfer is at most 1 MiB and still divisible into FIR hops.
      const count = Math.min(progress ? 131072 : 32768, buffer.length - offset);
      const left = new Float32Array(count), right = new Float32Array(count);
      buffer.copyFromChannel(left, 0, offset);
      buffer.copyFromChannel(right, 1, offset);
      const start: ListenScan | undefined = offset ? undefined : { frames: buffer.length, rate: buffer.sampleRate, chains, impulses };
      offset += count;
      worker.postMessage({ start, left, right, report: !!progress }, [left.buffer, right.buffer]);
    } catch { stop(); }
  }
  worker.onmessage = ({ data }) => {
    if (stopped) return;
    if (data?.prefix) {
      if (Number.isSafeInteger(data.through) && data.through <= offset) progress?.(data.through, data.prefix);
      return;
    }
    if (data === null && offset < buffer.length) { send(); return; }
    stop();
    if (offset === buffer.length && validPeaks(data, chains.length)) done(data);
  };
  worker.onerror = worker.onmessageerror = stop;
  send();
  return stop;
}

function limit(pair: Active, recover: boolean, measured: Pair | undefined = pair.complete) {
  const trimmed = (i: 0 | 1) => Math.max(pair.live[i], measured?.[i] ?? 0) * Math.fround(10 ** (pair.trims[i] / 20));
  return measuredListenGain([trimmed(0), trimmed(1)], pair.estimatedDb, pair.fallbackDb,
    recover && pair.canRecover && pair.measuredSong && !!measured).gainDb;
}

/** One per player. The live meter sees the actual untrimmed stereo branches,
 * including the one behind the closed gate. It cannot predict an unseen peak.
 * A full, verified library result can also arrive during a fresh listen. */
export function listenHeadroomPlayer(context: AudioContext, audio: HTMLAudioElement, branches: AudioNode[], preamp: GainNode) {
  let active: Active | undefined, decoded: { source: number; buffer: AudioBuffer } | undefined;
  let meter: AudioWorkletNode | undefined, loading = false, disposed = false, failed = false, epoch = 0;
  let cancel: (() => void) | undefined;
  const cache = new Map<string, number>();
  let correction: ListenScan["impulses"];
  let verified: { source: number; hash: string } | undefined;
  let buffered: { source: number; scan: () => void; close?: () => void } | undefined;
  let pass = 0, serial = 0, started = false, ending = false, restarting = false;
  let allowDuringPass = false;
  let passClock = 0, usedAhead = false;
  let ahead: { target: number; peaks: Pair; through: number; riseEnd: number; fadeAt: number } | undefined;

  // The guarded preamp remains the baseline. A verified prefix is never a
  // whole-song measurement and cannot enter either cache.
  function endAhead() {
    if (!ahead) return;
    ahead = undefined;
    if (active && context.state !== "closed") {
      const now = context.currentTime, gain = preamp.gain;
      const value = Math.min(gain.value, 10 ** (active.appliedDb / 20));
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(value, now);
    }
  }

  function applyAhead(pair: Active, through: number, peaks: number[]) {
    if (!pass || !started || !allowDuringPass || ending || failed || pair.complete ||
        context.state !== "running" || audio.paused || audio.ended || !sameRecording(pair)) return;
    const now = context.currentTime, rate = context.sampleRate;
    if (!validPeaks(peaks, 2) || !Number.isSafeInteger(through) || through < rate * 8 ||
        through > rate * (audio.duration + .25) || through <= (ahead?.through ?? 0)) return;
    // Protect against either clock getting ahead. Leave two seconds of
    // confirmed audio beyond the end of the fade, even if JS never runs again.
    const elapsed = Math.max(now - passClock, audio.currentTime);
    const until = now + through / rate - elapsed - 2, fadeAt = until - 1.5;
    if (!Number.isFinite(until) || fadeAt <= now || ahead && now >= ahead.fadeAt) return;
    if (!ahead && (usedAhead || fadeAt - now < 4 || Math.min(...peaks) < 1e-4)) return;
    // One rise, shared across A/B. Keep a full dB for decoder variation
    // during lookahead. Later windows can extend or reduce the target only.
    const reserve = 10 ** (1 / 20);
    const measured: Pair = [peaks[0] * reserve, peaks[1] * reserve];
    const target = Math.min(ahead?.target ?? pair.appliedDb + 2, limit(pair, true, measured));
    if (target <= pair.appliedDb) {
      lower(pair, target);
      endAhead();
      return;
    }
    const gain = preamp.gain, current = gain.value, value = 10 ** (target / 20);
    const riseEnd = ahead?.riseEnd ?? now + 2;
    usedAhead = true;
    ahead = { through, target, peaks: measured, riseEnd, fadeAt };
    // Schedule the fall on the audio clock, not a timer. Re-anchor an
    // unfinished ramp before replacing its endpoint with the next window.
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(current, now);
    gain.linearRampToValueAtTime(value, Math.min(fadeAt, Math.max(now + .15, riseEnd)));
    gain.setValueAtTime(value, fadeAt);
    gain.linearRampToValueAtTime(10 ** (pair.appliedDb / 20), until);
  }

  function cancelPass() {
    endAhead();
    if (pass) meter?.port.postMessage({ epoch, cancel: pass });
    pass = 0;
    started = ending = restarting = allowDuringPass = false;
  }
  function sameRecording(pair: Active) {
    return pair.current() && pair.canRecover && pair.measuredSong && pair.profile?.matches(audio) &&
      (verified?.source !== pair.source || verified.hash === pair.library?.sha256) &&
      !audio.loop && audio.playbackRate === 1 && !audio.error && !audio.seeking && !audio.muted && audio.volume === 1;
  }
  function begin(pair: Active) {
    cancelPass();
    // A first navigation may not yet have metadata. Check the selected URL
    // now and require both the resolved URL and actual duration at the end.
    if (!meter || !pair.profile || audio.src !== pair.library?.url || !pair.measuredSong ||
        audio.loop || audio.error || failed || audio.muted || audio.volume !== 1 || context.currentTime < (pair.settledAt ?? 0)) return;
    pass = ++serial;
    passClock = context.currentTime;
    usedAhead = false;
    meter.port.postMessage({ epoch, begin: pass });
  }
  function finishStream() {
    if (!active || !pass || !sameRecording(active) || !playedWholeStream(audio) || context.state !== "running") {
      cancelPass();
      return;
    }
    ending = true;
    meter?.port.postMessage({ epoch, end: pass });
  }
  function interrupted() {
    cancelPass();
    withdrawBoost();
  }
  function seeking() {
    // Native Play on an ended element seeks to zero itself. Only that reset
    // belongs to this fresh start. A subsequent user seek retires recovery.
    if (restarting && audio.currentTime === 0) { restarting = false; return; }
    interrupted();
  }
  function paused() { if (audio.paused && !audio.ended) cancelPass(); }
  function playing() { started = true; restarting = false; refresh(); }
  // A queued initial waiting event can arrive with a nonzero media clock.
  // Only a stall after playing interrupts an otherwise continuous pass.
  function waiting() { if (started && !audio.ended) cancelPass(); }
  // The player volume is downstream. Native media gain would change what the meter sees.
  function nativeVolume() { if (audio.muted || audio.volume !== 1) interrupted(); }
  function stateChanged() { if (context.state !== "running") cancelPass(); }
  const events = [
    ["seeking", seeking], ["ratechange", interrupted], ["error", interrupted], ["emptied", interrupted],
    ["pause", paused], ["waiting", waiting], ["playing", playing], ["ended", finishStream], ["volumechange", nativeVolume],
    ["loadedmetadata", refresh]
  ] as const;
  for (const [name, listener] of events) audio.addEventListener(name, listener);
  context.addEventListener?.("statechange", stateChanged);

  function lower(pair: Active, ceiling = Infinity) {
    if (pair !== active || !pair.current() || context.state === "closed") return;
    const next = Math.min(ceiling, limit(pair, pair.appliedDb > pair.estimatedDb));
    if (next >= pair.appliedDb) {
      if (ahead && limit(pair, true, ahead.peaks) < ahead.target) endAhead();
      return;
    }
    ahead = undefined;
    pair.appliedDb = next;
    safeGain(preamp, 10 ** (next / 20), context.currentTime, audio.paused, next > pair.estimatedDb ? 1 : .03);
  }
  function withdrawBoost() {
    if (active) lower(active, active.estimatedDb);
  }

  function refresh() {
    const pair = active;
    if (!pair?.profile || !pair.current()) return;
    const known = pair.profile.lookup(audio);
    // Only the optional decode waits for both the profile and the actual
    // duration. A fast media request can finish before the EQ is installed.
    // Defer the more expensive packet worker until native playback is running.
    if (buffered?.source === pair.source && pair.restored && Number.isFinite(audio.duration) &&
        (!buffered.close || known || started && !audio.paused)) {
      const { scan, close } = buffered;
      buffered = undefined;
      if (!known && pair.profile.matches(audio) && decoded?.source !== pair.source) scan();
      else close?.();
    }
    if (!known) return;
    pair.complete = [Math.max(known[0], pair.complete?.[0] ?? 0), Math.max(known[1], pair.complete?.[1] ?? 0)];
    lower(pair);
    // Only a complete result can replace the expiring automation with a
    // lasting gain. A live peak by itself may only tighten the guard.
    if (!pass || !started || !allowDuringPass || ending || failed || !sameRecording(pair) ||
        audio.paused || audio.ended || context.state !== "running" || audio.duration - audio.currentTime < 3) return;
    allowDuringPass = false;
    const next = Math.min(limit(pair, true), pair.appliedDb + 3);
    if (next <= pair.appliedDb) { endAhead(); return; }
    ahead = undefined;
    pair.appliedDb = next;
    safeGain(preamp, 10 ** (next / 20), context.currentTime, false, 1);
  }

  function monitor() {
    if (meter) { meter.port.postMessage(active ? epoch : 0); return; }
    if (loading || !context.audioWorklet) return;
    loading = true;
    void context.audioWorklet.addModule("/listen-peak-worklet.js").then(() => {
      if (disposed || context.state === "closed") return;
      const node = new AudioWorkletNode(context, "listen-peak-meter", {
        numberOfInputs: 2, numberOfOutputs: 0, channelCount: 2, channelCountMode: "explicit"
      });
      meter = node;
      node.onprocessorerror = () => { failed = true; interrupted(); };
      node.port.onmessage = ({ data }) => {
        if (!active || data?.epoch !== epoch) return;
        if (!validPeaks(data.peaks, 2)) { interrupted(); return; }
        active.live = [Math.max(active.live[0], data.peaks[0]), Math.max(active.live[1], data.peaks[1])];
        lower(active);
        // A new high from even a partial listen can tighten an existing result.
        // It must never create a result for an unmeasured side.
        const previous = active.complete;
        if (previous && active.live.some((x, i) => x > previous[i]) && active.profile?.lookup(audio)) {
          active.complete = [Math.max(previous[0], active.live[0]), Math.max(previous[1], active.live[1])];
          active.profile.remember(audio, active.complete);
        }
        if (ending && pass && data.completed === pass &&
            coversRecording(data.frames, context.sampleRate, audio.duration, active.library?.frames48) &&
            sameRecording(active) && playedWholeStream(audio)) {
          active.profile?.remember(audio, active.live);
          cancelPass();
        }
      };
      node.port.postMessage(active ? epoch : 0);
      branches.forEach((branch, i) => branch.connect(node, 0, i));
    }).catch(() => { /* The existing gain guard works without a meter. */ }).finally(() => { loading = false; });
  }

  function decodedMatches(pair: Active) {
    if (decoded?.source !== pair.source || !Number.isFinite(audio.duration)) return false;
    const seconds = decoded.buffer.length / context.sampleRate;
    return Math.abs(audio.duration - seconds) <= .05 || !!pair.library?.frames48 &&
      // Compare the catalog decode to within one output frame without subtracting rounded seconds.
      Math.abs(audio.duration - seconds) <= .25 &&
      Math.abs(pair.library.frames48 * context.sampleRate - decoded.buffer.length * 48000) <= 48000;
  }
  function rememberDecoded(pair: Active) {
    if (!pair.profile || !pair.complete || !pair.current() || !decodedMatches(pair) ||
        verified?.source !== pair.source || verified.hash !== pair.library?.sha256) return;
    pair.profile.remember(audio, [Math.max(pair.live[0], pair.complete[0]), Math.max(pair.live[1], pair.complete[1])]);
    refresh();
  }
  function start(pair: Active) {
    // Give the initial A/B measurement first use of the CPU on an uploaded file.
    if (!pair.measuredSong || !decoded || decoded.source !== pair.source || !pair.current()) return;
    if (correction !== pair.impulses) { cache.clear(); correction = pair.impulses; }
    const keys = pair.chains.map(listenProfileKey);
    const missing = pair.chains.filter((_, i) => !cache.has(keys[i]) && keys.indexOf(keys[i]) === i);
    const finish = () => {
      pair.complete = [cache.get(keys[0])!, cache.get(keys[1])!];
      rememberDecoded(pair);
      while (cache.size > 8) cache.delete(cache.keys().next().value!);
      lower(pair);
    };
    if (!missing.length) { finish(); return; }
    try {
      // Keep the smaller decoder for short songs. Once its entire file has
      // passed verification, a measured prefix can use the same expiring
      // automation as packet playback. Never mix in a reused or missing side.
      const report = missing.length === 2 && pair.library && verified?.source === pair.source &&
        verified.hash === pair.library.sha256 && decodedMatches(pair);
      cancel = scanSong(decoded.buffer, missing, pair.impulses, peaks => {
        if (active !== pair || !pair.current()) return;
        cancel = undefined;
        missing.forEach((chain, i) => cache.set(listenProfileKey(chain), peaks[i]));
        finish();
      }, report ? (through, peaks) => {
        if (pair === active && decodedMatches(pair)) applyAhead(pair, through, peaks);
      } : undefined);
    } catch { /* No worker, keep the guarded estimate. */ }
  }
  function clear(source?: number) {
    cancelPass();
    if (buffered?.source !== source) { buffered?.close?.(); buffered = undefined; }
    if (verified?.source !== source) verified = undefined;
    cancel?.(); cancel = undefined;
    active = undefined;
    epoch++;
    meter?.port.postMessage(0);
    if (decoded?.source !== source) { decoded = undefined; cache.clear(); correction = undefined; }
  }
  return {
    clear,
    prepareMeter: monitor,
    bufferedPackets(source: number, packets: PacketSource) {
      if (disposed || decoded?.source === source) return packets.close();
      function scan() {
        const pair = active, library = pair?.library;
        if (!pair?.profile || pair.source !== source || !library?.frames48 || !pair.current() ||
            !pair.measuredSong || !pair.canRecover || cancel) return packets.close();
        cancel = packets.close;
        packets.start({ hash: library.sha256, frames48: library.frames48, rate: context.sampleRate,
          chains: pair.chains, impulses: pair.impulses }, peaks => {
          if (cancel !== packets.close || active !== pair || !pair.current() || !pair.profile?.matches(audio) ||
              verified?.source === source && verified.hash !== library.sha256 || !validPeaks(peaks, 2)) return;
          cancel = undefined;
          // Reserve extra room for differences between the packet and media decoders.
          const margin = 10 ** (.5 / 20);
          pair.profile.remember(audio, [Math.max(pair.live[0], peaks[0] * margin), Math.max(pair.live[1], peaks[1] * margin)]);
          refresh();
        }, (through, peaks) => {
          if (cancel === packets.close && pair === active) applyAhead(pair, through, peaks);
        });
      }
      buffered = { source, scan, close: packets.close };
      refresh();
    },
    bufferedRecording(source: number, scan: () => void) {
      if (disposed || decoded?.source === source) return;
      buffered = { source, scan };
      refresh();
    },
    needsRecording(source: number) {
      return !disposed && decoded?.source !== source &&
        (active?.source !== source || !!active.profile && !active.profile.lookup(audio));
    },
    verifiedFile(source: number, hash: string) {
      if (disposed) return;
      verified = { source, hash };
      if (active?.source !== source) return;
      if (active.library && hash !== active.library.sha256) interrupted();
      else rememberDecoded(active);
    },
    decoded(source: number, buffer: AudioBuffer) {
      if (disposed || buffer.numberOfChannels !== 2 || buffer.sampleRate !== context.sampleRate ||
        !buffer.length || buffer.length * 8 > 128 * 1024 * 1024) return;
      if (decoded?.buffer === buffer && decoded.source === source) return;
      withdrawBoost();
      cancel?.(); cache.clear();
      decoded = { source, buffer };
      if (active?.source === source) { active.complete = undefined; start(active); }
    },
    configure(input: Input) {
      endAhead();
      const same = active && active.source === input.source && active.impulses === input.impulses &&
        active.library?.sha256 === input.library?.sha256 && active.library?.url === input.library?.url &&
        active.chains.every((chain, i) => chain === input.chains[i]);
      if (!active || !same) {
        clear(input.source);
        active = { ...input, appliedDb: input.estimatedDb, live: [0, 0] };
        if (input.library) {
          active.profile = libraryProfile(input.library, { rate: context.sampleRate, chains: input.chains, impulses: input.impulses });
          active.live = active.profile?.lookup(audio) ?? active.live;
          const pair = active;
          void pair.profile?.restore().then(() => {
            pair.restored = true;
            if (pair === active) refresh();
          });
        }
        monitor();
        start(active);
      } else {
        // Late song metadata may change the A/B match. Keep both effective
        // levels at or below their previous targets while the song continues.
        const matched = !active.measuredSong && input.measuredSong;
        if (!audio.paused) {
          const previous = active;
          active.appliedDb += Math.min(...input.trims.map((trim, i) => previous.trims[i] - trim));
        } else if (matched && audio.currentTime === 0) active.appliedDb = input.estimatedDb;
        Object.assign(active, input);
        if (!input.canRecover) cancelPass();
        if (matched) start(active);
      }
      active.appliedDb = Math.min(active.appliedDb, limit(active, active.appliedDb > input.estimatedDb));
      return active.appliedDb;
    },
    beforePlay(source: number, deliberate = true) {
      const pair = active;
      if (!pair || pair.source !== source || !pair.current() || !audio.paused || audio.seeking ||
          audio.playbackRate !== 1 || audio.currentTime !== 0 && !audio.ended || !pair.canRecover) return;
      if (pair.library) {
        begin(pair);
        allowDuringPass = deliberate && !!pass;
        restarting = audio.ended;
        if (!deliberate || !meter || failed || !sameRecording(pair) || context.currentTime < (pair.settledAt ?? 0)) return;
        rememberDecoded(pair);
        const known = pair.profile?.lookup(audio);
        if (!known) return;
        allowDuringPass = false;
        pair.complete = [Math.max(known[0], pair.complete?.[0] ?? 0), Math.max(known[1], pair.complete?.[1] ?? 0)];
      } else if (!deliberate || !pair.complete || !decodedMatches(pair)) return;
      const next = Math.min(limit(pair, true), pair.appliedDb + 6);
      if (next <= pair.appliedDb) { lower(pair, next); return; }
      pair.appliedDb = next;
      safeGain(preamp, 10 ** (next / 20), context.currentTime);
    },
    withdrawBoost: interrupted,
    dispose() {
      disposed = true;
      clear();
      for (const [name, listener] of events) audio.removeEventListener(name, listener);
      context.removeEventListener?.("statechange", stateChanged);
      if (meter) {
        meter.port.onmessage = null;
        meter.port.postMessage(null);
        for (const branch of branches) branch.disconnect(meter);
      }
    }
  };
}
