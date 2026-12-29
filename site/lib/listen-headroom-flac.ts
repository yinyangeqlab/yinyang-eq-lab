// Only for the fixed-block FLACs in the packet index. The generator checks
// every boundary against ffprobe. At playback the enclosing bytes must pass
// their full section digest before they can reach this reader.
export function flacPacketSize(data: Uint8Array, start: number, frame: number, remaining: number) {
  const next = frame + 1;
  if (next >= 65536) throw Error("Unexpected FLAC frame count.");
  // FLAC encodes the frame number in UTF-8 form, including the short final block.
  const first = next < 128 ? next : next < 2048 ? 192 | next >> 6 : 224 | next >> 12;
  for (let i = data.indexOf(255, start + 1); i >= 0 && i - start < remaining; i = data.indexOf(255, i + 1)) {
    if (data[i + 1] !== 248 || data[i + 4] !== first) continue;
    if (next >= 128 && data[i + 5] !== (128 | (next < 2048 ? next : next >> 6) & 63)) continue;
    if (next >= 2048 && data[i + 6] !== (128 | next & 63)) continue;
    // Same sample rate and bit depth. Stereo assignment can change mid-song.
    if ((data[i + 2] & 15) === (data[start + 2] & 15) && (data[i + 3] & 15) === (data[start + 3] & 15))
      return i - start;
  }
  // Never submit a partial packet, even when the next header straddles
  // the end of a verified section. The final packet ends at the known EOF.
  return remaining <= data.length - start ? remaining : 0;
}
