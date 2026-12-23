/// <reference types="vite/client" />
import manifest from "@/data/music-artwork.json";
import goldberg from "@/data/music-artwork/goldberg.webp?url&no-inline";
import notQuite from "@/data/music-artwork/not-quite.webp?url&no-inline";
import theWake from "@/data/music-artwork/the-wake.webp?url&no-inline";
import dirtyWings from "@/data/music-artwork/dirty-wings.webp?url&no-inline";
import crawfordStreet from "@/data/music-artwork/crawford-street.webp?url&no-inline";
import sunnySide from "@/data/music-artwork/sunny-side.webp?url&no-inline";
import gameLogo from "@/data/music-artwork/0ad.webp?url&no-inline";
import palace from "@/data/music-artwork/palace-by-the-sea.webp?url&no-inline";

const assets: Record<keyof typeof manifest, string> = {
  goldberg, "not-quite": notQuite, "the-wake": theWake, "dirty-wings": dirtyWings,
  "crawford-street": crawfordStreet, "sunny-side": sunnySide, "0ad": gameLogo,
};
const byRecording = new Map<string, (typeof manifest)[keyof typeof manifest] & { src: string }>();
for (const id of Object.keys(assets) as (keyof typeof assets)[]) {
  const artwork = manifest[id];
  if (artwork.permissionStatus !== "verified") continue;
  for (const url of artwork.recordingUrls) byRecording.set(url, { ...artwork, src: assets[id] });
}

/** Use the exact catalog recording ID. Audio tags, artist/title lookups and remote URLs cannot authorize public artwork. */
export function approvedMusicArtwork(url?: string) {
  return url ? byRecording.get(url) : undefined;
}

/** This site's own drawing, shown for Jake Kaufman's Shantae recordings because their album cover isn't licensed here.
 * It is not the official cover, and the credit says so. */
export function siteMusicArtwork(url?: string) {
  return url?.startsWith("https://virt.bandcamp.com/track/") ? palace : undefined;
}

// Optional local build input. Only thumbs referenced by the current index
// can be selected. A checkout without media retains the waveform fallback.
const localIndex = Object.values(import.meta.glob<Record<string, { key: string; source?: string; credit?: string }>>(
  "../../artifacts/recording-thumbnails/index.json", { eager: true, import: "default" },
))[0];
const localImages = import.meta.glob<string>("../../artifacts/recording-thumbnails/*.webp", {
  eager: true, import: "default", query: "?url&no-inline",
});
export function recordingCover(url?: string) {
  const key = url && localIndex?.[url]?.key;
  return key ? localImages[`../../artifacts/recording-thumbnails/${key}.webp`] : undefined;
}

export function recordingCoverDetails(url: string) {
  return localIndex?.[url];
}
