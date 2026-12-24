"use client";

import { attachMediaRecovery } from "@/lib/media-recovery";

import { useEffect, useRef, useState } from "react";
import PlaybackTransport, { PlaybackTime, NowPlaying } from "@/components/playback-transport";
import TrackWaveform from "@/components/track-waveform";
import { curatedWaveform } from "@/lib/curated-waveforms";
import { playbackGain } from "@/lib/music-preferences";
import { replaceEqStage, safeGain, watchAudioInterruptions, type EqStage } from "@/lib/eq-playback";
import type { LibraryEq } from "@/lib/music-library-eq";

type TrackSource = { title: string; artist: string; fileUrl: string; duration: number; integrated_lufs?: number };

type EqGraph = {
  context: AudioContext;
  normalization: GainNode;
  preamp: GainNode;
  stage: EqStage;
  safety: DynamicsCompressorNode;
  ceiling: WaveShaperNode;
  stopInterruptions: () => void;
  volumeGain: GainNode
};
const ceilingCurve = new Float32Array(65537);
for (let index = 0; index < ceilingCurve.length; index++) {
  const input = index / (ceilingCurve.length - 1) * 2 - 1;
  const magnitude = Math.abs(input);
  ceilingCurve[index] = Math.sign(input) * (magnitude <= .94 ? magnitude : .94 + .04 * Math.tanh((magnitude - .94) / .04));
}

export default function LibraryWavePlayer({
  track,
  onPlay,
  onPause,
  active = false,
  eq = null,
  matchLoudness = true,
  targetLufs = -16
}: {
  active?: boolean;
  matchLoudness?: boolean;
  targetLufs?: number;
  track: TrackSource;
  onPlay: (audio: HTMLAudioElement) => void;
  onPause?: (audio: HTMLAudioElement) => void;
  eq?: LibraryEq | null
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const missingAudioProbe = useRef<AbortController | null>(null);
  const playbackAttempt = useRef(0);
  const [audioGeneration, setAudioGeneration] = useState(0);
  const restorePosition = useRef<number | null>(null);
  const mediaRecovery = useRef<ReturnType<typeof attachMediaRecovery> | null>(null);
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const attemptCounter = playbackAttempt;
    const recovery = attachMediaRecovery(audio, {
      onRecovering: () => { cancelMissingAudioProbe(); setError(""); setBuffering(true); },
      onRecovered: () => { cancelMissingAudioProbe(); setError(""); setBuffering(false); },
      onFailure: () => { setBuffering(false); setError("The audio connection was interrupted. Press Play to try again."); },
    });
    mediaRecovery.current = recovery;
    return () => { attemptCounter.current++; cancelMissingAudioProbe(); recovery.dispose(); mediaRecovery.current = null; };
  }, [audioGeneration, track.fileUrl]);

  const graph = useRef<EqGraph | null>(null);
  const processing = !!eq && (eq.filters.length > 0 || !!eq.channelMatch);
  const waveform = curatedWaveform(track.fileUrl);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(track.duration);
  const [volume, setVolume] = useState(1);
  const [error, setError] = useState("");
  useEffect(
    () => {
      const current = graph.current;
      if (current) current.volumeGain.gain.setTargetAtTime(volume, current.context.currentTime, .01);
    },
    [volume]
  );

  useEffect(() => {
    const current = graph.current;
    if (!current) return;
    const now = current.context.currentTime;
    current.normalization.gain.setTargetAtTime(matchLoudness ? playbackGain(track.integrated_lufs, targetLufs) : 1, now, .025);
  }, [matchLoudness, targetLufs, track.integrated_lufs]);
  useEffect(() => {
    const current = graph.current;
    if (!current) return;
    const now = current.context.currentTime;

    current.safety.threshold.setTargetAtTime(processing ? -1.5 : 0, now, .025);
    current.ceiling.curve = processing ? ceilingCurve : null;
    current.stage = replaceEqStage(
      current.context,
      current.preamp,
      processing ? current.safety : current.volumeGain,
      eq?.filters ?? [],
      current.stage,
      eq?.channelMatch
    );
    safeGain(current.preamp, eq ? 10 ** (eq.preamp / 20) : 1, now, false);
  }, [eq, processing]);
  useEffect(
    () => () => {
      graph.current?.stopInterruptions();
      if (graph.current && graph.current.context.state !== "closed") void graph.current.context.close();
    },
    []
  );

  useEffect(() => {
    if (active || !graph.current) return;
    const audio = audioRef.current;
    restorePosition.current = audio?.ended ? 0 : audio?.currentTime ?? 0;
    if (audio) audio.pause();
    const retired = graph.current;
    graph.current = null;
    retired.stopInterruptions();
    if (retired.context.state !== "closed") void retired.context.close();
    // A media element can be attached to only one source node. Replace it before the next Play.
    setAudioGeneration(value => value + 1);
  }, [active]);

  function ensureGraph(audio: HTMLAudioElement) {
    if (graph.current) return graph.current;
    const context = new AudioContext();
    audio.volume = 1;
    const source = context.createMediaElementSource(audio);
    const volumeGain = context.createGain(); volumeGain.gain.value = volume; volumeGain.connect(context.destination);
    const preamp = context.createGain();
    preamp.gain.value = eq ? 10 ** (eq.preamp / 20) : 1;
    const normalization = context.createGain();
    normalization.gain.value = matchLoudness ? playbackGain(track.integrated_lufs, targetLufs) : 1;
    source.connect(normalization); normalization.connect(preamp);
    const safety = context.createDynamicsCompressor();
    safety.threshold.value = processing ? -1.5 : 0;
    safety.knee.value = 0;
    safety.ratio.value = 20;
    safety.attack.value = .003;
    safety.release.value = .08;
    const stage = replaceEqStage(context, preamp, processing ? safety : volumeGain, eq?.filters ?? [], undefined, eq?.channelMatch);
    preamp.gain.value = eq ? 10 ** (eq.preamp / 20) : 1;
    const ceiling = context.createWaveShaper();
    ceiling.curve = processing ? ceilingCurve : null;
    ceiling.oversample = "4x";
    safety.connect(ceiling);
    ceiling.connect(volumeGain);
    const stopInterruptions = watchAudioInterruptions(context, () => graph.current?.context === context ? audioRef.current : null, () => {
      playbackAttempt.current++; setPlaying(false); setBuffering(false); setError("Audio was interrupted. Press Play to resume.");
    });
    graph.current = { context, normalization, preamp, stage, safety, ceiling, stopInterruptions, volumeGain };
    return graph.current;
  }

  async function togglePlayback() {
    const audio = audioRef.current;
    if (!audio) return;
    cancelMissingAudioProbe();
    const attempt = ++playbackAttempt.current, sourceUrl = audio.src;
    if (!audio.paused) { audio.pause(); return; }
    setError("");
    try {
      // Do not move the media play call past the initiating Safari/iOS gesture.
      await Promise.all([ensureGraph(audio).context.resume(), mediaRecovery.current?.retry() ? Promise.resolve() : audio.play()]);
      if (attempt !== playbackAttempt.current || audioRef.current !== audio || audio.src !== sourceUrl) return;
    } catch {
      if (attempt !== playbackAttempt.current || audioRef.current !== audio || audio.src !== sourceUrl || !audio.paused) return;
      setError("This browser could not play this preview."); void explainMissingAudio(audio);
    }
  }

  // A local installation has no recordings. Native media errors hide the HTTP status, so on a loopback host
  // only, a HEAD probe tells an absent file (404, or the 503 the local media route returns without assets)
  // from other failures. Hosted sites keep their existing messages, so an outage is never mislabeled.
  function cancelMissingAudioProbe() {
    missingAudioProbe.current?.abort(); missingAudioProbe.current = null;
  }
  async function explainMissingAudio(audio: HTMLAudioElement | null) {
    cancelMissingAudioProbe();
    if (!audio?.src || audioRef.current !== audio) return;
    const sourceUrl = audio.src;
    let url: URL;
    try { url = new URL(sourceUrl); } catch { return; }
    if (!["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname) || url.origin !== window.location.origin) return;
    const controller = new AbortController(); missingAudioProbe.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(url, { method: "HEAD", cache: "no-store", credentials: "same-origin", signal: controller.signal });
      // Abort alone is insufficient: a settled response can race with retry,
      // successful playback, element replacement or unmount cleanup.
      if (controller.signal.aborted || missingAudioProbe.current !== controller || audioRef.current !== audio || audio.src !== sourceUrl
        || !audio.paused) return;
      if (response.status === 404 || response.status === 503) setError(
        "This recording's audio file is not installed in this local copy, so it cannot play here. See “Run locally” in the README."
      );
    } catch {} finally {
      window.clearTimeout(timeout);
      if (missingAudioProbe.current === controller) missingAudioProbe.current = null;
    }
  }

  return <div className="library-player" role="group" aria-label={`Preview ${track.title} by ${track.artist}`}>
    <PlaybackTransport
      playing={playing}
      onToggle={() => void togglePlayback()}
      volume={volume}
      onVolume={setVolume}
      playLabel={`Play ${track.title}`}
      pauseLabel={`Pause ${track.title}`}
    />
    <TrackWaveform
      showLevelKey
      playing={playing&&!buffering}
      getPlaybackPosition={()=>audioRef.current?.currentTime??position}
      deferDetail
      compact
      hideZoom
      hideHeading
      analysis={waveform}
      sourceUrl={track.fileUrl}
      placeholder="Waveform unavailable"
      position={position}
      duration={duration}
      onSeek={seconds => { if (audioRef.current) { audioRef.current.currentTime = seconds; setPosition(seconds); } }}
      dynamicRange={0}
      onDynamicRangeChange={() => {}}
    />
    <PlaybackTime position={position} duration={duration}/>
      <NowPlaying title={track.title} artist={track.artist} source="Music Library" playing={playing}/>
    {matchLoudness
      && <small className="library-match-status">
        {Number.isFinite(track.integrated_lufs)
          ? `${targetLufs.toFixed(1)} LUFS target · ${(20 * Math.log10(playbackGain(track.integrated_lufs, targetLufs))).toFixed(1)} dB gain`
          : "Loudness not measured; original level"}
      </small>}
    {buffering && <p className="library-player-buffering" role="status">Buffering audio…</p>}
    {error && <p className="library-player-error" role="alert">{error}</p>}
    <audio
      key={audioGeneration}
      ref={audioRef}
      src={track.fileUrl}
      preload="none"
      crossOrigin="anonymous"
      onPlay={event => { cancelMissingAudioProbe(); setError(""); setPlaying(true); onPlay(event.currentTarget); }}
      onPlaying={() => { cancelMissingAudioProbe(); setError(""); setBuffering(false); }}
      onWaiting={() => setBuffering(true)}
      onSeeking={() => setBuffering(true)}
      onSeeked={event => { if (event.currentTarget.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) setBuffering(false); }}
      onPause={event => { setPlaying(false); setBuffering(false); onPause?.(event.currentTarget); }}
      onEnded={event => { setPlaying(false); setBuffering(false); setPosition(0); onPause?.(event.currentTarget); }}
      onTimeUpdate={event => setPosition(event.currentTarget.currentTime)}
      onLoadedMetadata={event => {
        if (restorePosition.current !== null) {
          event.currentTarget.currentTime = Math.min(
            restorePosition.current,
            Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : restorePosition.current
          );
          event.currentTarget.volume = 1;
          restorePosition.current = null;
        }
        const seconds = event.currentTarget.duration;
        if (Number.isFinite(seconds) && seconds > 0) setDuration(seconds);
      }}
      onError={event => {
        if (mediaRecovery.current?.handleError()) return;
        setBuffering(false);
        setError(
          audioRef.current?.error?.code === 2
            ? "The audio connection was interrupted. Press Play to try again."
            : "This preview could not be loaded."
        );
        void explainMissingAudio(event.currentTarget);
      }}
    />
  </div>;
}
