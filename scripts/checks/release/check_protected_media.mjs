// Full packaging refuses damaged, swapped or missing songs, waveforms and wallpapers. Everything here is made up.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { packageWaveforms, verifySongs, verifyWallpapers } from '../../protected-media.mjs';

const root = mkdtempSync(join(tmpdir(), 'protected-media-')), client = join(root, 'client'), peaks = join(root, 'peaks');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const put = (file, bytes) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, bytes); };
const songs = { one: [Buffer.alloc(300, 1), Buffer.alloc(100, 2)], two: [Buffer.alloc(300, 3), Buffer.alloc(100, 4)] };
const manifest = Object.fromEntries(Object.entries(songs).map(([id, parts]) => [id, { sha256: sha(Buffer.concat(parts)), parts: parts.map((part, i) => ({ path: `/music/${id}/${i}.bin`, bytes: part.length })) }]));
const song = (id, i) => join(client, manifest[id].parts[i].path), waveform = id => join(peaks, manifest[id].sha256 + '.bin');
function goodWaveform(id) {
  const header = Buffer.alloc(1024, ' ');
  header.write(JSON.stringify({ sourceSha256: manifest[id].sha256, levels: [{ offset: 1024, bytes: 56 }] }));
  return Buffer.concat([header, Buffer.alloc(56)]);
}
const wallpaper = join(client, 'wallpapers/a.jpg');
function reset() {
  for (const id in songs) { songs[id].forEach((part, i) => put(song(id, i), part)); put(waveform(id), goodWaveform(id)); }
  put(wallpaper, 'picture'); put(join(client, 'wallpapers/files.json'), '{"a.jpg":7}');
}
const damaged = Buffer.from(songs.one[0]); damaged[9] ^= 1;
const all = () => { verifySongs(client, manifest); packageWaveforms(peaks, client, manifest); verifyWallpapers(client); };
try {
  reset(); all(); all();
  assert.deepEqual(readFileSync(join(client, '__waveform-peaks', manifest.one.sha256 + '.bin')), goodWaveform('one'));
  for (const [problem, breakIt, message] of [
    ['swapped songs', () => songs.two.forEach((part, i) => put(song('one', i), part)), /Changed protected recording \(one\)/],
    ['one damaged byte', () => put(song('one', 0), damaged), /Changed protected recording/],
    ['a short part', () => put(song('one', 1), 'x'), /Incomplete protected media/],
    ['a missing part', () => rmSync(song('two', 0)), /Incomplete protected media/],
    ['an empty waveform', () => put(waveform('one'), ''), /Damaged detailed waveform/],
    ['the waveform of another song', () => put(waveform('one'), goodWaveform('two')), /Damaged detailed waveform/],
    ['a cut-off waveform', () => put(waveform('one'), goodWaveform('one').subarray(0, 1050)), /Damaged detailed waveform/],
    ['a missing waveform', () => rmSync(waveform('two')), /Missing detailed waveform/],
    ['a missing wallpaper', () => rmSync(wallpaper), /Missing or changed wallpaper: a\.jpg/],
    ['a cut-off wallpaper', () => put(wallpaper, 'pic'), /Missing or changed wallpaper/],
    ['no wallpaper list', () => rmSync(join(client, 'wallpapers/files.json')), /Missing wallpaper downloads/],
  ]) { reset(); breakIt(); assert.throws(all, message, problem); }
} finally { rmSync(root, { recursive: true, force: true }); }
console.log('PASS protected media: complete files are packaged; 11 kinds of damaged, swapped or missing files stop full packaging.');
