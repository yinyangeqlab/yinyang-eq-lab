import { approvedMusicArtwork, recordingCover, recordingCoverDetails, siteMusicArtwork } from "@/lib/music-artwork";
import type { MusicCandidate } from "@/lib/music-catalog";
import { musicDisplayTitle } from "@/lib/music-display";

export function licenseName(url: string) {
  if (url.includes("publicdomain/zero")) return "CC0 1.0";
  if (url.includes("publicdomain/mark")) return "Public Domain Mark 1.0";
  if (url.includes("by-sa/3.0/us")) return "CC BY-SA 3.0 US";
  if (url.includes("by-sa/2.0/fr")) return "CC BY-SA 2.0 France";
  if (url.includes("by-nc-sa/3.0/us")) return "CC BY-NC-SA 3.0 US";
  if (url.includes("by-nc-sa/4.0")) return "CC BY-NC-SA 4.0";
  if (url.includes("by-sa")) return "CC BY-SA 3.0";
  if (url.includes("by/3.0")) return "CC BY 3.0";
  return "CC BY 4.0";
}

/** Who made a recording, where it comes from and its license. The Library and the Credits page show the same line. */
export function RecordingCredit({ track }: { track: MusicCandidate }) {
  return <p className="library-credit">
    “
    {musicDisplayTitle(track.title, track.url)}
    ” by {track.artist}
    {track.album && track.album !== "-" && track.album !== "Single" ? `, from ${track.album}` : ""}
    . {track.credits && `${track.credits} `}
    <a href={track.sourceUrl || track.url} target="_blank" rel="noreferrer">
      {track.playerId ? "Source and track license" : "Music source"}
    </a> · {track.permissionOnly ? <span>Used with permission · All rights reserved.
    This permission does not grant visitors a license to reuse or redistribute the music
    </span>
      : <a href={track.license} target="_blank" rel="noreferrer">{licenseName(track.license)}</a>}
    . {track.previewNote || "Original audio, no edits."}
    {track.playerId
      && " Noncommercial sharing is allowed with credit and a license link; indicate changes, and license adaptations under CC BY-NC-SA 4.0."}
  </p>;
}

/** Where a recording's cover comes from, and its license when it has one. */
export function RecordingCoverDetails({ track }: { track: MusicCandidate }) {
  const artwork = approvedMusicArtwork(track.url);
  if (artwork) return <p className="library-artwork-credit">
    Cover image. <a href={artwork.source}>{artwork.title}</a> by {artwork.attribution} · <a href={artwork.licenseUrl}>{artwork.license}</a>
      . {artwork.changes}
      .
  </p>;
  if (siteMusicArtwork(track.url)) return <p className="library-artwork-credit">
    Cover image drawn for YinYang EQ. It is not the official album cover.
  </p>;
  if (!recordingCover(track.url)) return null;
  const thumbnail = recordingCoverDetails(track.url);
  return <p className="library-artwork-credit">
    Cover image from the {thumbnail?.source ? "release" : "recording"} by <a href={thumbnail?.source ?? track.sourceUrl ?? track.url}>{track.artist}</a>
    {thumbnail?.credit && <> · {thumbnail.credit}</>}
  </p>;
}
