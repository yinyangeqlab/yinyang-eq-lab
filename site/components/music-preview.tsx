"use client";
import { useEffect, useState, type RefObject } from "react";
import { loadCuratedWaveform } from "@/lib/load-curated-waveform";
import { canAnalyzePreview, localPreviewWaveform } from "@/lib/local-preview-waveform";
import type { TrackAnalysis } from "@/lib/loudness";
import type { SongPeaks } from "@/lib/song-peaks";
import { musicDisplayTitle } from "@/lib/music-display";
import { Cover } from "./music-cover";
import LoopToggle from "./loop-toggle";
import TrackWaveform from "./track-waveform";
import { useMediaLoop } from "./use-media-loop";

type Recording = { title: string; artist: string; url?: string; catalogUrl?: string; file?: File };

export function RecordingTitle({ song }: { song: Recording }) {
  return <div style={{ display: "flex", alignItems: "center", gap: 10, overflowWrap: "anywhere" }}>
    <Cover row={{ ...song, own: !!song.file }} size={44}/>
    <div><strong>{musicDisplayTitle(song.title, song.catalogUrl ?? song.url)}</strong>{song.artist && <div>{song.artist}</div>}</div>
  </div>;
}

// Use the existing media element so seeking keeps the current EQ and volume.
// `onPeaks` hears how high the peaks of a listener's own file go. Pass the same function on every render.
export default function MusicPreview({ song, audio, playing, onSeek, onPeaks }: {
  song: Recording; audio: RefObject<HTMLAudioElement | null>; playing: boolean; onSeek: (seconds: number) => void; onPeaks?: (peaks: SongPeaks) => void;
}) {
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [preview, setPreview] = useState<{key: File | string; data: Pick<TrackAnalysis, "waveform">}>();
  const oversized = song.file && duration > 0 && !canAnalyzePreview(song.file, duration);
  const [failed, setFailed] = useState<File | string>();
  const { loop, setLoop, toggleLoop } = useMediaLoop(audio, { playing, onMove: setPosition });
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
  const source = song.file ?? song.url;
  useEffect(() => {
    const key = song.file ?? song.url;
    if (!key || (typeof key !== "string" && (!duration || oversized))) return;
    let active = true;
    const load = typeof key === "string"
      ? loadCuratedWaveform(key)
      : localPreviewWaveform(key, () => active, onPeaks);
    void load.then(data => {
      if (!active) return;
      if (data) setPreview({key,data}); else setFailed(key);
    }).catch(() => { if (active) setFailed(key); });
    return () => { active = false; };
  }, [song.file, song.url, duration, oversized, onPeaks]);
  return <div style={{minWidth: 0}}>
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
      <div style={{ flex: "1 1 220px", minWidth: 0 }}><RecordingTitle song={song}/></div>
      <LoopToggle loop={loop} onToggle={toggleLoop} disabled={!duration}/>
    </div>
    <TrackWaveform compact hideHeading hideZoom deferDetail playing={playing}
      analysis={preview && preview.key === source ? preview.data : null}
      sourceUrl={song.file ? undefined : song.url} duration={duration} position={position}
      placeholder={source && !oversized && failed !== source ? "Reading waveform…" : "Waveform unavailable"}
      getPlaybackPosition={() => audio.current?.currentTime ?? position}
      onSeek={onSeek} passage={loop} onLoopChange={setLoop}
      dynamicRange={0} onDynamicRangeChange={() => {}}/>
  </div>;
}
