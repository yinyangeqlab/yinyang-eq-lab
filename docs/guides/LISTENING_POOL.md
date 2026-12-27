# Listening pool

The music library has 208 recordings. Most are under open licenses, and 18 are used with the artist's permission, all rights reserved. The [Credits page](https://yinyangeq.com/curve-credits?view=music) names every artist, source and license. Different versions of a song are labeled: another mastering, or a vocal and an instrumental version.

## Which song plays

Random playback goes through every song once before one repeats, and picks one of its versions at random. Other listeners' votes and ranks never affect this. Songs you downvoted yourself are left out for you, unless nothing else would remain. Listeners can also choose songs, or play a file from their device.

Each account has one current vote per recording. The Top 10 is ordered by the lower end of the 95% Wilson interval for the share of upvotes, then by upvotes. A recording is marked for review when at least 50 accounts have voted and the upper end of the 95% Wilson interval is below 40%. A mark never removes a recording.

## Loudness

At full volume a song plays as loud as its measured peaks allow through the EQ. **Match recording loudness** instead brings songs to −14 LUFS, or as close as their peaks allow. Versions of the same song always share one level. No compression or codec conversion is added to the files.

## Files

Recordings are not in Git. The app serves them through `/api/listening-audio/[id]`, which supports `HEAD`, `ETag` and byte ranges and sends the original bytes. Large files are stored in 8 MiB pieces.

- [`site/data/listening-pool-audio-manifest.json`](../../site/data/listening-pool-audio-manifest.json): sizes, hashes and pieces.
- [`site/data/listening-pool-license-evidence.json`](../../site/data/listening-pool-license-evidence.json): where each license was found.
- `scripts/package-listening-pool.py`: makes the deployment files from the private originals.

## Checks

```sh
node scripts/checks/application/check_music_preferences.cjs
node scripts/checks/audio/check_listening_audio.cjs
node scripts/checks/audio/check_listening_audio_worker.mjs
```
