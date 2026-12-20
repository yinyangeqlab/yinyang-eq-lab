"use client";
import { useEffect, useState, type RefObject } from "react";
import { canAnalyzePreview, localPreviewWaveform } from "@/lib/local-preview-waveform";
import type { TrackAnalysis } from "@/lib/loudness";
import { musicDisplayTitle } from "@/lib/music-display";
import { Cover } from "./music-cover";
import TrackWaveform from "./track-waveform";

type Recording = { title: string; artist: string; url?: string; catalogUrl?: string; file?: File };

export function RecordingTitle({ song }: { song: Recording }) {
  return <div style={{ display: "flex", alignItems: "center", gap: 10, overflowWrap: "anywhere" }}>
    <Cover row={{ ...song, own: !!song.file }} size={44}/>
    <div><strong>{musicDisplayTitle(song.title, song.catalogUrl ?? song.url)}</strong>{song.artist && <div>{song.artist}</div>}</div>
  </div>;
}

// Use the existing media element so seeking keeps the current EQ and volume.
export default function MusicPreview({ song, audio, playing, onSeek }: {
  song: Recording; audio: RefObject<HTMLAudioElement | null>; playing: boolean; onSeek: (seconds: number) => void;
}) {
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [preview, setPreview] = useState<{key: File | string; data: Pick<TrackAnalysis, "waveform">}>();
  const oversized = song.file && duration > 0 && !canAnalyzePreview(song.file, duration);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const element = audio.current;
    if (!element) return;
    const update = () => {
      setPosition(element.currentTime);
      setDuration(Number.isFinite(element.duration) ? element.duration : 0);
    };
    update();
    element.addEventListener("durationchange", update);
    element.addEventListener("timeupdate", update);
    return () => {
      element.removeEventListener("durationchange", update);
      element.removeEventListener("timeupdate", update);
    };
  }, [audio]);
  useEffect(() => {
    const key = song.file ?? song.url;
    if (!key || (typeof key !== "string" && (!duration || oversized))) return;
    let active = true;
    const load = typeof key === "string"
      ? import("@/lib/curated-waveforms").then(module => module.curatedWaveform(key))
      : localPreviewWaveform(key, () => active);
    void load.then(data => {
      if (active && data) setPreview({key,data});
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [song.file, song.url, duration, oversized]);
  return <div style={{minWidth: 0}}>
    <RecordingTitle song={song}/>
    <TrackWaveform compact hideHeading hideZoom deferDetail playing={playing}
      analysis={preview && preview.key === (song.file ?? song.url) ? preview.data : null}
      sourceUrl={song.file ? undefined : song.url} duration={duration} position={position}
      placeholder={song.file && !oversized && !failed ? "Reading waveform…" : "Waveform unavailable"}
      getPlaybackPosition={() => audio.current?.currentTime ?? position}
      onSeek={onSeek}
      dynamicRange={0} onDynamicRangeChange={() => {}}/>
  </div>;
}
