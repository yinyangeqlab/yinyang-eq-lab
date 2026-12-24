"use client";

import { useEffect, useRef, useState } from "react";
import { RecordingTitle } from "./music-preview";
import LoopToggle from "./loop-toggle";
import TrackWaveform from "./track-waveform";
import { insideLoop, loopAt, type LoopRange } from "@/lib/playback-loop";
import { measureSourceWaveform, type TrackAnalysis } from "@/lib/loudness";
import { BlindEqPlayer, EQ_COMPARISON_PLAY_EVENT, prepareComparison, type PreparedComparison } from "@/lib/blind-eq-audio";
import type { EqPreset } from "@/lib/blind-eq";
import type { ChannelMatch } from "@/lib/channel-balance";
import { measureFilePeaks } from "@/lib/file-song-peaks";
import { curatedSongPeaks } from "@/lib/curated-song-peaks";
import { START_VOLUME } from "@/lib/song-peaks";

export type EqSong = { id: string; title: string; artist: string; url?: string; catalogUrl?: string; file?: File };
export type ListeningEvidence = { heard: [number, number]; start: number; seconds: number };
/** Both EQs are level-matched on the loop, so it is long enough to measure. A longer one is matched on its first minute. */
const SECTION_BOUNDS = { minimum: 5, endPadding: 0 }, LONGEST_MATCH_SECONDS = 60;
const matchLength = (part: LoopRange) => Math.min(LONGEST_MATCH_SECONDS, part.end - part.start);
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export default function BlindEqListener({
  song,
  presets,
  match,
  context,
  onEvidence,
  initialVolume = START_VOLUME,
  onVolumeChange,
  sourceCache,
  sharedMatch,
  freeListening = false,
  sideLabels
}: {
  freeListening?: boolean;
  sideLabels?: [string, string];
  sourceCache?: { current: { id: string; buffer: AudioBuffer; start?: number; loop?: LoopRange | null } | null };
  sharedMatch?: ChannelMatch;
  context?: AudioContext;
  initialVolume?: number;
  onVolumeChange?: (volume: number) => void;
  song: EqSong;
  presets: [EqPreset, EqPreset];
  match: boolean;
  onEvidence: (evidence: ListeningEvidence) => void
}) {
  const [analysis, setAnalysis] = useState<Pick<TrackAnalysis, "waveform"> | null>(null);
  const player = useRef<BlindEqPlayer | null>(null), source = useRef<AudioBuffer | null>(null), prepared = useRef<PreparedComparison | null>(null);
  const playRequest = useRef(0), generation = useRef(0), controller = useRef<AbortController | null>(null), heardRef = useRef<[number, number]>([0, 0]);
  const sideRef = useRef<0 | 1>(0), volumeRef = useRef(initialVolume), lastTime = useRef(0), passageRef = useRef({ start: 0, seconds: 15 });
  const report = useRef(onEvidence);
  useEffect(() => { report.current = onEvidence; }, [onEvidence]);
  // The next pair of a comparison keeps the part this listener is looping.
  const [loop, setLoop] = useState<LoopRange | null>(() => freeListening && sourceCache?.current?.id === song.id
    ? sourceCache.current.loop ?? null
    : null);
  const loopRef = useRef(loop);
  // A new loop is matched before it can play. Keep the listener's wish to hear it, and the last levels that worked.
  const queuedRef = useRef(false), usable = useRef<PreparedComparison | null>(null), [queued, setQueued] = useState(false);
  const [busy, setBusy] = useState(false), [ready, setReady] = useState(false), [playing, setPlaying] = useState(false), [error, setError] = useState("");
  const [needsAdminSignIn, setNeedsAdminSignIn] = useState(false);
  const [side, setSide] = useState<0 | 1>(0), [volume, setVolume] = useState(initialVolume), [heard, setHeard] = useState<[number, number]>([0, 0]);
  const [duration, setDuration] = useState(0), [start, setStart] = useState(0), [matchedSeconds, setMatchedSeconds] = useState(0), [draftStart, setDraftStart] = useState(0), [position, setPosition] = useState(0);

  function resetEvidence() { heardRef.current = [0, 0]; setHeard([0, 0]); report.current({ heard: [0, 0], ...passageRef.current }); }
  function queuePlay(value: boolean) { queuedRef.current = value; setQueued(value); }
  function pause() { playRequest.current++; player.current?.pause(); setPlaying(false); }
  useEffect(() => {
    // Generated-set rounds remount for each pair. Reuse decoded audio and prepare,
    // without autoplay, when the shared context is already running.
    if (sourceCache?.current?.id === song.id && context?.state === "running") void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- One preparation per keyed listener instance; later passage changes are explicit.
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = player.current;
      if (!current) return;
      const now = current.elapsed, delta = Math.max(0, Math.min(.3, now - lastTime.current));
      lastTime.current = Math.max(lastTime.current, now);
      if (freeListening || current.playing) setPosition(Math.max(0, current.time));
      if (!current.playing) { setPlaying(false); return; }
      if (document.visibilityState !== "visible" || volumeRef.current <= 0) return;
      const next: [number, number] = [...heardRef.current];
        next[sideRef.current] = Math.min(freeListening ? Infinity : 5, next[sideRef.current] + delta);
      heardRef.current = next; setHeard(next); report.current({ heard: next, ...passageRef.current });
    }, 100);
    const interrupt = () => { playRequest.current++; queuePlay(false); player.current?.pause(); setPlaying(false); };
    const visibility = () => { if (document.visibilityState !== "visible") interrupt(); };
    window.addEventListener("yy-jukebox-start", interrupt);
    document.addEventListener("visibilitychange", visibility);
    // These refs own resources for this component instance, rather than DOM nodes.
    return () => {
      window.removeEventListener("yy-jukebox-start", interrupt);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
      // eslint-disable-next-line react-hooks/exhaustive-deps
      generation.current++;
      // eslint-disable-next-line react-hooks/exhaustive-deps
      playRequest.current++;
      controller.current?.abort();
      const retired = player.current;
      player.current = null;
      source.current = null;
      prepared.current = null;
      usable.current = null;
      void retired?.close();
    };
  }, [freeListening]);

  async function renderPassage(decoded: AudioBuffer, at: number, token: number, signal: AbortSignal, length = 15, from = 0) {
    const seconds = Math.min(length, decoded.duration);
    const peaks = freeListening ? curatedSongPeaks(song.url) ?? await measureFilePeaks(decoded) : undefined;
    const value = await prepareComparison(decoded, presets, at, seconds, match, signal, sharedMatch, freeListening, peaks);
    if (token !== generation.current || signal.aborted) return;
    if (sourceCache?.current?.id === song.id) sourceCache.current.start = at;
    player.current?.restart(); if (from) player.current?.seek(from);
    prepared.current = value; usable.current = value; passageRef.current = { start: at, seconds: value.seconds };
    setStart(at); setMatchedSeconds(value.seconds); setDraftStart(at); resetEvidence(); setReady(true); setPosition(from);
  }
  async function load() {
    const token = ++generation.current;
    controller.current?.abort(); const abort = new AbortController(); controller.current = abort;
    setError("");
      setNeedsAdminSignIn(false);
      setBusy(true);
      setReady(false);
      setDuration(0);
      setStart(0);
      setDraftStart(0);
      resetEvidence();
      pause();
      queuePlay(false);
      source.current = null;
      prepared.current = null;
      usable.current = null;
    try {
      player.current ??= new BlindEqPlayer(context);
      // Resume in the user gesture before any asynchronous fetch/decode.
      const current = player.current; current.setVolume(volumeRef.current);
      await current.resume();
      if (token !== generation.current || abort.signal.aborted) return;
      const cached = sourceCache?.current;
      if (cached?.id === song.id) {
        setAnalysis({ waveform: measureSourceWaveform(cached.buffer) });
          source.current = cached.buffer;
          setDuration(cached.buffer.duration);
        const part = loopRef.current;
        if (part) { await renderPassage(cached.buffer, part.start, token, abort.signal, matchLength(part), part.start); return; }
        const at = cached.start ?? Math.min(Math.floor(cached.buffer.duration * .3), Math.max(0, cached.buffer.duration - 15));
        await renderPassage(cached.buffer, at, token, abort.signal); return;
      }
      // Retain at most one decoded recording across generated-set rounds.
      if (sourceCache) sourceCache.current = null;
      let data: ArrayBuffer;
      if (song.file) {
        if (song.file.size > 100_000_000) throw Error("Choose a recording under 100 MB.");
        data = await song.file.arrayBuffer();
      }
      else {
        const response = await fetch(song.url!, { signal: abort.signal });
        if (token !== generation.current || abort.signal.aborted) return;
        if (response.status === 503 && response.headers.get("X-YinYang-Service") === "owner-only-maintenance") {
          setNeedsAdminSignIn(true);
            throw Error(
              "This recording requires an authenticated admin while the site is closed. Open admin sign-in in another tab, then retry here without losing your session."
            );
        }
        if (!response.ok) throw Error(
          response.status === 401 || response.status === 403
            ? "Sign in to access Listening Pool recordings, or choose a local audio file."
            : "This recording could not be loaded. Try another song or a local file."
        );
        if (Number(response.headers.get("content-length")) > 100_000_000) throw Error("Choose a recording under 100 MB.");
        data = await response.arrayBuffer();
      }
      if (token !== generation.current || abort.signal.aborted) return;
      if (data.byteLength > 100_000_000) throw Error("Choose a recording under 100 MB.");
      let decoded: AudioBuffer;
      try { decoded = await current.context.decodeAudioData(data); }
      catch {
        throw Error(
          "This browser could not decode the audio. Try a shorter WAV or MP3 file; long or compressed files can need substantial memory, especially on mobile."
        );
      }
      if (token !== generation.current) return;
      if (decoded.numberOfChannels > 2) throw Error("Use a mono or stereo recording for this comparison.");
      if (decoded.duration > 1200
        || decoded.length * decoded.numberOfChannels * 4 > 200_000_000) throw Error(
          "Choose audio under 20 minutes and 200 MB of decoded samples. Use a shorter excerpt on mobile."
        );
      if (!freeListening && decoded.duration < 5) throw Error("Choose a recording at least five seconds long.");
      if (sourceCache) sourceCache.current = { id: song.id, buffer: decoded };
      setAnalysis({ waveform: measureSourceWaveform(decoded) }); source.current = decoded; setDuration(decoded.duration);
      const at = Math.min(Math.floor(decoded.duration * .3), Math.max(0, decoded.duration - 15));
      setDraftStart(at); await renderPassage(decoded, at, token, abort.signal);
    } catch (cause) {
      if (token === generation.current) setError(cause instanceof Error ? cause.message : "This browser could not decode the audio.");
    }
    finally { if (token === generation.current) setBusy(false); }
  }
  async function changePassage() {
    if (!source.current || busy) return;
    const decoded = source.current, token = ++generation.current;
    controller.current?.abort(); const abort = new AbortController(); controller.current = abort;
    pause(); player.current?.restart(); prepared.current = null; setReady(false); setBusy(true); setError(""); resetEvidence();
    try { await renderPassage(decoded, draftStart, token, abort.signal); }
    catch (cause) {
      if (token === generation.current) setError(cause instanceof Error ? cause.message : "Could not prepare this passage.");
    }
    finally { if (token === generation.current) setBusy(false); }
  }
  /** Free listening: repeat a part and match both EQs on it, or play the whole song again with the levels it has. */
  async function changeLoop(next: LoopRange | null) {
    const decoded = source.current, resume = queuedRef.current || !!player.current?.playing;
    if (!decoded) return;
    const from = insideLoop(next, player.current?.time ?? 0);
    loopRef.current = next; setLoop(next);
    if (sourceCache?.current?.id === song.id) sourceCache.current.loop = next;
    if (!next) { if (resume) { pause(); void play(); } return; }
    const token = ++generation.current;
    controller.current?.abort(); const abort = new AbortController(); controller.current = abort;
    pause(); queuePlay(resume); prepared.current = null; setBusy(true); setError("");
    try {
      await renderPassage(decoded, next.start, token, abort.signal, matchLength(next), from);
      if (token === generation.current && queuedRef.current) void play();
    } catch (cause) {
      if (token !== generation.current) return;
      // Too quiet to match, for example: keep the levels already in use and play the whole song.
      prepared.current = usable.current; loopRef.current = null; setLoop(null);
      if (sourceCache?.current?.id === song.id) sourceCache.current.loop = null;
      setError(cause instanceof Error ? cause.message : "Could not prepare this part of the song.");
    } finally { if (token === generation.current) { queuePlay(false); setBusy(false); } }
  }
  async function play() {
    const current = player.current, value = prepared.current, token = generation.current;
    if (!current || !value || document.visibilityState !== "visible") return;
    const request = ++playRequest.current;
    setError("");
    try {
      await current.resume();
      if (request !== playRequest.current || token !== generation.current || player.current !== current || prepared.current !== value
        || document.visibilityState !== "visible") return;
      window.dispatchEvent(new Event(EQ_COMPARISON_PLAY_EVENT));
      if (freeListening && source.current && value.gains) {
        current.playTrack(source.current, presets, value.gains, sideRef.current, loopRef.current ?? undefined, sharedMatch);
      } else {
        current.play(value, sideRef.current);
      }
      lastTime.current = current.elapsed + .02;
      setPlaying(true);
    } catch {
      if (request === playRequest.current && token === generation.current) setError("Playback was interrupted. Press Play to try again.");
    }
  }
  function switchSide(next: 0 | 1) {
    if (next === sideRef.current) return;
    sideRef.current = next; setSide(next); player.current?.switch(next);
    // Exclude the short crossfade from either side's listening evidence.
    lastTime.current = (player.current?.elapsed || 0) + .08;
  }
  const changed = Math.abs(draftStart - start) > .01;
  return <section className="eq-card eq-listener" aria-label={sideLabels ? "EQ listening player" : "Blind listening player"}>
    <RecordingTitle song={song}/>
    {duration > 0 && <TrackWaveform compact hideHeading hideZoom analysis={analysis}
      displayOnly={!freeListening || !ready} playing={playing}
      duration={duration} position={freeListening ? position : start + position}
      passage={freeListening ? loop : { start: draftStart, end: Math.min(duration, draftStart + 15) }}
      passageActive={!changed}
        onLoopChange={freeListening && ready ? next => void changeLoop(next) : undefined}
        passageBounds={SECTION_BOUNDS}
      onSeek={seconds => {
        if (!freeListening || !ready) return;
        const resume = player.current?.playing;
        pause();
        player.current?.seek(seconds);
        setPosition(seconds);
        if (resume) void play();
      }} dynamicRange={0} onDynamicRangeChange={() => {}}/>}
    {!ready && duration === 0
      && <button type="button" className="eq-primary" disabled={busy} onClick={() => void load()}>{busy ? "Preparing both EQs…" : "Get this song ready"}</button>}
    {busy && !ready && <p role="status">Preparing the same section with both EQ settings…</p>}
    {ready && <>
      <div className={sideLabels ? "eq-ab eq-ab-named" : "eq-ab"} role="group" aria-label="Choose the EQ to hear">
        {([0, 1] as const).map(value => <button type="button" key={value} aria-pressed={side === value} onClick={() => switchSide(value)}><strong>{sideLabels?.[value] ?? (value === 0 ? "A" : "B")}</strong><span>{side === value ? "Selected" : "Switch to this EQ"}</span></button>)}
      </div>
      <div className="eq-actions">
        <button type="button" className="eq-primary" aria-busy={queued || undefined} onClick={() => {
          if (playing) { pause(); return; }
          if (!busy) { void play(); return; }
          // The loop is still being matched: start (or stay paused) once it is ready.
          if (!queued) void player.current?.resume().catch(() => {});
          queuePlay(!queued);
        }}>{playing || queued ? "Pause" : `Play ${sideLabels?.[side] ?? (side === 0 ? "A" : "B")}`}</button>
        {freeListening ? <LoopToggle className="eq-loop" loop={loop} disabled={busy} onToggle={() => {
          if (loop) { void changeLoop(null); return; }
          const next = loopAt(player.current?.time ?? position, duration);
          void changeLoop(next);
        }}/> : <button type="button" onClick={() => {
          const wasPlaying = player.current?.playing;
          pause();
          player.current?.restart();
          setPosition(0);
          if (wasPlaying) void play();
        }}>Replay this section</button>}
        <span>
          {freeListening
            ? `${clock(position)} / ${clock(duration)}`
            : `${clock(start + position)} / ${clock(start + Math.min(15, duration))} · loops`}
        </span>
      </div>
      <label className="eq-volume">
        Listening volume
        <input
          aria-label="Listening volume"
          type="range"
          min={0}
          max={1}
          step={.01}
          value={volume}
          onChange={event => {
            const value = Number(event.target.value);
            volumeRef.current = value;
            setVolume(value);
            onVolumeChange?.(value);
            player.current?.setVolume(value);
            lastTime.current = player.current?.elapsed || 0;
          }}
        />
        <span>{Math.round(volume * 100)}%</span>
      </label>
      <div className="eq-heard" role="group" aria-label="Listening progress">
        {heard.map((value, index) => <span key={index}>
          {sideLabels?.[index] ?? (index === 0 ? "A" : "B")}
          : {freeListening ? value > 0 ? "played" : "waiting" : value >= 5 ? "ready" : `${(Math.floor(value * 10) / 10).toFixed(1)} / 5 s`}
        </span>)}
      </div>
    </>}
    {duration > 0 && <>
      {(!freeListening || !ready && !busy)
        && <>
          <label className="eq-passage">
            Section start · {clock(draftStart)}
            <input
              type="range"
              aria-label="Section start"
              disabled={busy}
              min={0}
              max={Math.max(0, duration - Math.min(15, duration))}
              step={.1}
              value={draftStart}
              onChange={event => setDraftStart(Number(event.target.value))}
            />
          </label>
      <button type="button" disabled={busy || (ready && !changed)} onClick={() => void changePassage()}>{ready ? "Use this section" : "Prepare this section"}</button>
      </>}
      <p className="eq-muted">
        {freeListening
          ? `The song plays from start to finish. Hold and drag across the waveform to loop a part. Levels are matched on ${loop ? loop.end - loop.start > LONGEST_MATCH_SECONDS ? "the first minute of the loop" : "the loop" : `${clock(start)} to ${clock(start + matchedSeconds)}`}, so loudness may vary elsewhere.`
          : <>
            {!ready
              ? "Choose another passage and prepare it, or skip this song. "
              : changed ? "The player still uses the previous passage until you apply this change. " : ""}
            Both EQs use the same {Math.min(15, duration).toFixed(0)} seconds. {match
              ? "Both are matched in loudness (LUFS) on this passage, though they can still sound a little different in level."
              : "Preset preamp differences are preserved."} {sharedMatch && "The same channel correction is applied to both. "}
            Common headroom protects sample peaks. Start at a comfortable volume with other EQ disabled.
          </>}
      </p>
    </>}
    {needsAdminSignIn && <p><a href="/admin-login" target="_blank" rel="noopener noreferrer">Open admin sign-in in a new tab</a></p>}
    {error && <p className="eq-error" role="alert">{error}</p>}
  </section>;
}
