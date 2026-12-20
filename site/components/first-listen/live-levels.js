// Live levels from the homepage A/B preview for the landscape art. audio.js writes them while a
// sound plays and lets them fall back to zero afterwards; the art only reads them. Nothing here
// touches playback.
export const LIVE_BANDS = 64;
export const liveLevels = {
  /** How strongly each half of the art follows the music: left for Sound A, right for Sound B (0 to 1). */
  left: 0,
  right: 0,
  /** The kick drum of the side playing: a short envelope from 0 to 1. */
  kick: 0,
  /** Timestamp of the onset, independent of the renderer's frame rate. */
  kickAt: 0,
  /** How excited each band is (0 to 255), bass first, on a log scale from 35 Hz to 12 kHz. */
  spectrum: new Uint8Array(LIVE_BANDS),
};
