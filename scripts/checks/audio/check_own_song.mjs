// Songs in the listening players: one that failed to load can be played after another press, a long song of the listener's
// own is never decoded, a set loudness stays below full scale, and a complete library song needs no second download.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const read = path => readFileSync(new URL('../../../' + path, import.meta.url), 'utf8'), delay = ms => new Promise(done => setTimeout(done, ms));
/** Loads one module of the site. `replaced` stands in for the modules it imports. */
function load(path, replaced = {}, globals = {}, seen = new Map()) {
  if (path.endsWith('.json')) return JSON.parse(read(path));
  if (seen.has(path)) return seen.get(path).exports;
  const loaded = { exports: {} }; seen.set(path, loaded);
  const require = id => replaced[id] ?? load((p => /\.(json|ts)$/.test(p) ? p : p + '.ts')(id.startsWith('@/') ? 'site/' + id.slice(2) : path.replace(/[^/]+$/, '') + id.replace('./', '')), replaced, globals, seen);
  vm.runInNewContext(ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText,
    { module: loaded, exports: loaded.exports, require, process: { env: { NODE_ENV: 'production' } }, URL, atob, AbortSignal, setTimeout, clearTimeout, ...globals });
  return loaded.exports;
}

// The server answers 503 and later 200. The browser reports both that and an unknown format as error 4.
class Player extends EventTarget {
  src = 'https://example.test/api/listening-audio/test'; paused = true; currentTime = 0; duration = 200; readyState = 0; error = { code: 4 }; seeking = false; volume = 1; playbackRate = 1; loads = 0; plays = 0;
  event(name) { this.dispatchEvent(new Event(name)); }
  load() { this.loads++; this.error = null; this.paused = true; this.event('loadstart'); }
  async play() { this.plays++; this.paused = false; this.event('play'); }
}
const { attachMediaRecovery } = load('site/lib/media-recovery.ts', {}, { fetch: async () => ({ ok: true }) });
const attach = audio => attachMediaRecovery(audio, { retryDelayMs: 1, stallMs: 1000, onRecovering() {}, onRecovered() {}, onFailure() {} });
const audio = new Player(), recovery = attach(audio);
assert.equal(recovery.handleError(), false, 'A song that cannot be loaded says so and is not asked for again by itself.');
assert.equal(recovery.retry(), true); await delay(8); assert.equal(audio.loads, 1, 'Play asks for it again.');
audio.error = { code: 4 }; assert.equal(recovery.handleError(), false); await delay(8); assert.equal(audio.loads, 1, 'Once for each press.');
assert.equal(recovery.retry(), true); await delay(8); audio.event('loadedmetadata'); await delay(0);
assert.equal(audio.loads, 2); assert.equal(audio.plays, 1); assert.equal(audio.paused, false, 'It plays once the server answers.'); recovery.dispose();
const ownFile = Object.assign(new Player(), { src: 'blob:own-song' }), other = attach(ownFile);
assert.equal(other.retry(), false, 'A file of the listener keeps the message about its format.'); other.dispose();

// Songs by their length, as the browser reads it from the file.
let decoded = 0, seconds = 0, error = null;
class Reader { get duration() { return seconds; } get error() { return error; } set src(_value) { queueMicrotask(() => this.onloadedmetadata?.()); } removeAttribute() {} load() {} }
const own = load('site/lib/own-song.ts', { './loudness': { analyzeTrack: async () => { decoded++; return 'measured'; } }, './file-song-peaks': {} },
  { Audio: Reader, URL: { createObjectURL: () => 'blob:own-song', revokeObjectURL() {} }, navigator: { deviceMemory: 8 } });
seconds = 240; assert.equal(await own.analyzeTrack({ size: 6e6 }), 'measured');
seconds = 1200; await assert.rejects(own.analyzeTrack({ size: 19e6 }), { message: own.SONG_TOO_LONG }); assert.equal(decoded, 1, 'Twenty minutes are not decoded.');
seconds = Infinity; assert.equal(await own.songFitsMemory({ size: 6e6 }), true); assert.equal(await own.songFitsMemory({ size: 60e6 }), false, 'Without a length the size decides.');
seconds = NaN; error = { code: 4 }; assert.equal(await own.songFitsMemory({ size: 60e6 }), true, 'A file the browser cannot read is not called too long.'); error = null;

// The gains and requests of the engine itself.
const engine = read('site/components/use-music-engine.tsx');
const limited = engine.match(/: (Math\.min\(headroom - 1 \+ loudnessGainDb, .*\));\n/)?.[1];
const setLevel = (kind, currentTrack) => vm.runInNewContext(limited, { headroom: -3, loudnessGainDb: 12, loudest: -2, currentTrack, sourceKindRef: { current: kind } });
assert.equal(setLevel('uploaded'), -2, 'A set loudness is limited by the peaks of an own song.');
assert.equal(setLevel('uploaded', { url: 'library' }), -2, 'Also when the listener says it is the same as a library recording.');
assert.equal(setLevel('curated', { url: 'library' }), 8, 'A library song keeps the level its catalog entry allows.');
assert.equal(engine.match(/const gain = sideGain\(branch\);/g)?.length, 2, 'The meter and the numbers show what is heard on each side.');
assert.match(engine, /if \(levelMatchPassage \|\| !track\.sha256 \|\| !audited \|\| !curatedSongPeaks\(track\.fileUrl\)\) window\.setTimeout\(samples\.load, 800\);/);
const { listeningPool } = load('site/lib/music-catalog.ts'), { waveformRecordingId } = load('site/lib/waveform-peaks.ts'), { curatedSongPeaks } = load('site/lib/curated-song-peaks.ts'), details = load('site/data/listening-source-details.json').recordings;
assert.ok(listeningPool.length > 100);
for (const track of listeningPool) assert.ok(track.sha256 && details[waveformRecordingId(track.fileUrl)]?.sourceSha256 === track.sha256 && curatedSongPeaks(track.fileUrl) && Number.isFinite(track.integrated_lufs), `${track.title} is loaded twice, because its catalog entry is not complete.`);
console.log(`Songs recover after a failed download, long own songs are not decoded, and ${listeningPool.length} library songs load once.`);
