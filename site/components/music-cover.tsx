"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { readAudioFileTags } from "@/lib/audio-file-tags";
import { approvedMusicArtwork, recordingCover } from "@/lib/music-artwork";
import { aiMusicNote, isAiMusic, musicDisplayTitle } from "@/lib/music-display";
import { usePersonalCover } from "@/lib/personal-music-covers";
import "./music-cover.css";

/** "url" identifies a library recording in the community votes. The listener's own files have none. */
export type MusicRow = { file?: File; title: string; artist: string; versionLabel?: string; art?: Blob; own?: boolean; url?: string };
type CoverRow = { title: string; artist: string; url?: string; catalogUrl?: string; own?: boolean; art?: Blob; file?: File };

function hue(text: string) {
  let sum = 0;
  for (const letter of text) sum = (sum * 31 + letter.charCodeAt(0)) % 360;
  return sum;
}

export function Cover({ row, size, fluid, eager }: { row: CoverRow; size: number; fluid?: boolean; eager?: boolean }) {
  // Players may use a different URL to stream the track. Art and personal
  // overrides always belong to the same catalog entry as the library.
  const catalogUrl = row.catalogUrl ?? row.url;
  const approved = row.own ? undefined : approvedMusicArtwork(catalogUrl);
  const personal = usePersonalCover(row.own || approved ? undefined : catalogUrl);
  const image = row.own ? row.art : personal?.image;
  const file = row.own && !image ? row.file : undefined;
  const input = image ?? file;
  const [local, setLocal] = useState<{ input: Blob; url: string }>();
  const [failed, setFailed] = useState<string>();
  useEffect(() => {
    if (!input) return;
    let cancelled = false;
    let url: string | undefined;
    async function load() {
      const art = file ? (await readAudioFileTags(file)).art : image;
      if (cancelled || !art || !input) return;
      url = URL.createObjectURL(art);
      setLocal({ input, url });
    }
    void load();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, image, input]);
  const personalSrc = input && local?.input === input ? local.url : undefined;
  const thumbnail = !row.own && !approved && !personalSrc ? recordingCover(catalogUrl) : undefined;
  const src = approved?.src ?? personalSrc ?? thumbnail;
  const title = musicDisplayTitle(row.title);
  const dimensions = fluid ? undefined : { width: size, height: size };
  const showMark = !fluid && !row.own && isAiMusic(catalogUrl);
  const cover = src && src !== failed ? (
    // eslint-disable-next-line @next/next/no-img-element -- Verified local thumbnails and browser-only object URLs are already sized by their source.
    <img key={src} className="yy-cover" data-thumbnail={thumbnail ? true : undefined} src={src} alt="" width={size} height={size} style={dimensions}
      loading={eager ? "eager" : "lazy"} decoding="async" onError={() => setFailed(src)}/>
  ) : <span className="yy-cover yy-cover-blank" aria-hidden="true"
    style={{ ...dimensions, fontSize: size * .42, "--gt-hue": hue(title + row.artist) } as CSSProperties}>{title.trim()[0]?.toUpperCase() ?? "♪"}</span>;
  if (!showMark) return cover;
  return <span className="yy-cover yy-cover-marked" style={dimensions}>{cover}<AiMark/></span>;
}

export function AiMark() {
  return <span className="yy-ai-mark" role="img" title={aiMusicNote} aria-label={aiMusicNote}>AI</span>;
}
