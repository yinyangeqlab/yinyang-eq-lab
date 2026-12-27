import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import ts from "typescript";
import { verifyRecordingThumbnails } from "../../recording-thumbnail-assets.mjs";

async function load(file) {
  const source = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
}
const { readAudioFileTags } = await load("site/lib/audio-file-tags.ts");
const jpg = await sharp({ create: { width: 24, height: 24, channels: 3, background: "#b43850" } }).jpeg().toBuffer();
const pixels = Buffer.alloc(256 * 256 * 3);
let seed = 23;
for (let i = 0; i < pixels.length; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  pixels[i] = seed >>> 24;
}
const png = await sharp(pixels, { raw: { width: 256, height: 256, channels: 3 } }).png().toBuffer();
const bytes = (...parts) => Buffer.concat(parts.map(value => Buffer.from(value)));
const integer = (value, length = 4, littleEndian = false) => {
  const buffer = Buffer.alloc(length);
  if (littleEndian) buffer.writeUIntLE(value, 0, length);
  else buffer.writeUIntBE(value, 0, length);
  return buffer;
};
const syncSafe = n => [n >>> 21 & 127, n >>> 14 & 127, n >>> 7 & 127, n & 127];
function unsync(buffer) {
  const output = [];
  for (let i = 0; i < buffer.length; i++) {
    output.push(buffer[i]);
    if (buffer[i] === 0xff && (buffer[i + 1] === undefined || buffer[i + 1] === 0 || buffer[i + 1] >= 0xe0)) output.push(0);
  }
  return output;
}
function frame(version, id, body, flags = 0) {
  const header = version === 2 ? integer(body.length, 3)
    : bytes(version === 4 ? syncSafe(body.length) : integer(body.length), [0, flags]);
  return bytes(id, header, body);
}
function tag(version, body, flags = 0) {
  return bytes("ID3", [version, 0, flags], syncSafe(body.length), body);
}
const title = "Fixture title", artist = "Fixture artist";
const pic = bytes([0], "JPG", [3, 0], jpg);
const apic = bytes([1], "image/jpeg", [0, 3], [0xff, 0xfe, 0x41, 0, 0, 0], jpg);
const otherPicture = bytes([0], "image/png", [0, 4, 0], png);
const urlPicture = bytes([0], "-->", [0, 3, 0], "https://example.invalid/cover.jpg");
const v2 = bytes(frame(2, "TAL", bytes([0], "Album")), frame(2, "TCO", bytes([0], "Jazz")), frame(2, "TT2", bytes([0], title)), frame(2, "PIC", pic), frame(2, "TP1", bytes([0], artist)));
const v3 = bytes(frame(3, "TALB", bytes([0], "Album")), frame(3, "TCON", bytes([0], "Jazz")), frame(3, "TIT2", bytes([3], title)), frame(3, "APIC", apic), frame(3, "TPE1", bytes([3], artist)));
const v4 = pictureFrame => bytes(frame(4, "TALB", bytes([0], "Album")), frame(4, "TCON", bytes([0], "Jazz")), frame(4, "TIT2", bytes([3], title)), pictureFrame, frame(4, "TPE1", bytes([3], artist)));
const v4Extended = bytes([0, 0, 0, 6, 1, 0], v4(frame(4, "APIC", unsync(apic))));
const wavChunk = (name, body) => bytes(name, integer(body.length, 4, true), body, Buffer.alloc(body.length % 2));
const wavBody = bytes("WAVE", wavChunk("JUNK", [9]), wavChunk("ID3 ", tag(2, v2)));
const wav = bytes("RIFF", integer(wavBody.length, 4, true), wavBody);

const flacPicture = bytes(integer(3), integer(9), "image/png", integer(0),
  integer(256), integer(256), integer(24), integer(0), integer(png.length), png);
const commentEntries = [`TITLE=${title}`, `ARTIST=${artist}`, "ALBUM=Album", "GENRE=Jazz"];
const comments = entries => bytes(integer(0, 4, true), integer(entries.length, 4, true),
  ...entries.map(value => bytes(integer(Buffer.byteLength(value), 4, true), value)));
const flacComments = comments(commentEntries);
const oggComments = comments([...commentEntries, "METADATA_BLOCK_PICTURE=" + flacPicture.toString("base64")]);
const block = (type, body) => bytes([type], integer(body.length, 3), body);
const flac = bytes("fLaC", block(0, Buffer.alloc(34)), block(4, flacComments), block(0x86, flacPicture));

function oggPacket(packet, firstPage, firstFlags) {
  const pages = [];
  let consumed = 0, page = firstPage, flags = firstFlags, ended = false;
  while (!ended) {
    const segments = [];
    let length = 0;
    while (segments.length < 255 && !ended) {
      const next = Math.min(255, packet.length - consumed - length);
      segments.push(next);
      length += next;
      ended = next < 255;
    }
    pages.push(bytes("OggS", [0, flags], Buffer.alloc(8), integer(38, 4, true),
      integer(page++, 4, true), Buffer.alloc(4), [segments.length], segments, packet.subarray(consumed, consumed + length)));
    consumed += length;
    flags = 1;
  }
  return bytes(...pages);
}
const ogg = opus => bytes(
  oggPacket(Buffer.from(opus ? "OpusHead" : "\x01vorbis"), 0, 2),
  oggPacket(bytes(opus ? "OpusTags" : "\x03vorbis", oggComments), 1, 0),
);

const box = (name, ...payloads) => {
  const body = bytes(...payloads);
  return bytes(integer(body.length + 8), Buffer.from(name, "latin1"), body);
};
const mp4Item = (name, type, body) => box(name, box("data", integer(type), integer(0), body));
const m4a = bytes(box("ftyp", "M4A "), box("mdat", Buffer.alloc(31)), box("moov", box("udta", box("meta", integer(0), box("ilst",
  mp4Item("©nam", 1, title), mp4Item("©ART", 1, artist), mp4Item("©alb", 1, "Album"), mp4Item("©gen", 1, "Jazz"), mp4Item("covr", 14, png),
)))));

const fixtures = [
  ["MP3 ID3v2.2", tag(2, v2), jpg],
  ["MP3 ID3v2.2 tag-wide unsynchronization", tag(2, unsync(v2), 0x80), jpg],
  ["MP3 ID3v2.3 tag-wide unsynchronization", tag(3, unsync(v3), 0x80), jpg],
  ["MP3 ID3v2.4 frame unsynchronization with grouping and length indicator",
    tag(4, v4(frame(4, "APIC", unsync(bytes([11], syncSafe(apic.length), apic)), 0x43))), jpg],
  ["MP3 ID3v2.4 tag flag with extended header", tag(4, v4Extended, 0xc0), jpg],
  ["MP3 ID3v2.4 both unsync flags and front cover preference", tag(4, v4(bytes(
    frame(4, "APIC", unsync(otherPicture), 2), frame(4, "APIC", unsync(apic), 2),
  )), 0x80), jpg],
  ["FLAC picture block", flac, png],
  ["M4A covr", m4a, png],
  ["WAV embedded ID3 with aligned chunks", wav, jpg],
  ["Ogg Vorbis multi-page picture comment", ogg(false), png],
  ["Opus multi-page picture comment", ogg(true), png],
];
for (const [name, buffer, expected] of fixtures) {
  const found = await readAudioFileTags(new Blob([buffer]));
  assert.equal(found.title, title, name);
  assert.equal(found.artist, artist, name);
  assert.equal(found.album, "Album", name);
  assert.equal(found.genre, "Jazz", name);
  assert.equal(found.art?.type, expected === jpg ? "image/jpeg" : "image/png", name);
  assert.deepEqual(Buffer.from(await found.art.arrayBuffer()), expected, name);
}
for (const damaged of [tag(2, v2, 0x40), tag(4, v4(frame(4, "APIC", urlPicture))), tag(4, v4(frame(4, "APIC", apic, 4))), tag(4, v4Extended, 0xc0).subarray(0, 30), Buffer.from("untagged")]) {
  assert.equal((await readAudioFileTags(new Blob([damaged]))).art, undefined);
}

// Titles that are easy to miss: empty frames, plain frame sizes in v2.4, a cover too large to read at once, and ID3v1.
const plainFrame = (id, body) => bytes(id, integer(body.length), [0, 0], body);
const names = (version, make = (id, body) => frame(version, id, body)) => bytes(make(version === 2 ? "TT2" : "TIT2", bytes([3], title)), make(version === 2 ? "TP1" : "TPE1", bytes([3], artist)));
const largeCover = bytes([0], "image/jpeg", [0, 3, 0], jpg, Buffer.alloc(13 * 1024 * 1024));
const v1 = bytes("TAG", title.padEnd(30, "\0"), artist.padEnd(30, "\0"), Buffer.alloc(65));
const titleFixtures = [
  ...[2, 3, 4].map(version => [`MP3 ID3v2.${version} empty frame first`, tag(version, bytes(frame(version, version === 2 ? "TCM" : "TCOM", []), names(version)))]),
  ["MP3 ID3v2.4 plain frame sizes", tag(4, bytes(plainFrame("TXXX", bytes([3], "x".repeat(300))), names(4, plainFrame), Buffer.alloc(64)))],
  ["MP3 ID3v2.4 plain size of a picture with zeros", tag(4, bytes(plainFrame("APIC", bytes(apic, Buffer.alloc(5000))), names(4, plainFrame)))],
  ["MP3 ID3v2.3 13 MB cover first", tag(3, bytes(frame(3, "APIC", largeCover), names(3)))],
  ["MP3 ID3v2.4 13 MB cover first", tag(4, bytes(frame(4, "APIC", largeCover), names(4)))],
  ["MP3 ID3v1", bytes(Buffer.alloc(4000, 0xaa), v1)],
  ["MP3 ID3v2 without a title before ID3v1", bytes(tag(3, frame(3, "TALB", bytes([0], "Album"))), Buffer.alloc(4000, 0xaa), v1)],
];
for (const [name, buffer] of titleFixtures) {
  const found = await readAudioFileTags(new Blob([buffer]));
  assert.deepEqual([found.title, found.artist], [title, artist], name);
}
assert.equal((await readAudioFileTags(new Blob([bytes(tag(3, names(3)), Buffer.from(v1).fill("Old", 3, 63))]))).title, title, "ID3v2 before ID3v1");

const manifest = JSON.parse(readFileSync("site/data/music-artwork.json"));
const catalog = ["music-candidates", "listening-pool-local"].flatMap(name => JSON.parse(readFileSync(`site/data/${name}.json`)));
const artworkDir = "site/data/music-artwork";
const hashes = new Set(), urls = new Set(), files = [];
for (const [id, artwork] of Object.entries(manifest)) {
  assert.equal(artwork.permissionStatus, "verified");
  assert.ok(artwork.copyrightHolder || artwork.license === "CC0 1.0");
  assert.ok(artwork.attribution && artwork.changes && artwork.title);
  assert.match(artwork.licenseUrl, /^https:\/\/creativecommons\.org\/(?:publicdomain\/zero|licenses\/(?:by|by-sa))\//);
  assert.match(artwork.source, /^https:\/\//);
  assert.match(artwork.sourceImage, /^https:\/\//);
  assert.match(artwork.sourceSha256, /^[0-9a-f]{64}$/);
  assert.equal(artwork.thumbnail, `${id}.webp`);
  files.push(artwork.thumbnail);
  const data = readFileSync(join(artworkDir, artwork.thumbnail));
  assert.equal(createHash("sha256").update(data).digest("hex"), artwork.imageSha256);
  assert.ok(!hashes.has(artwork.imageSha256), "Duplicate thumbnail");
  hashes.add(artwork.imageSha256);
  const metadata = await sharp(data).metadata();
  assert.equal(metadata.format, "webp");
  assert.ok(metadata.width <= 256 && metadata.height <= 256 && data.length <= 32_768);
  await sharp(data).raw().toBuffer();
  assert.ok(artwork.recordingUrls.length);
  for (const url of artwork.recordingUrls) {
    assert.ok(!urls.has(url), "A recording has more than one approved thumbnail");
    assert.ok(catalog.some(track => track.url === url && !track.permissionOnly));
    urls.add(url);
  }
}
// The site's own drawing stands in for the Shantae recordings, whose album cover isn't licensed here.
const drawing = "palace-by-the-sea.webp", drawn = JSON.parse(readFileSync("site/data/shantae-cc-tracks.json"));
const artworkSource = readFileSync("site/lib/music-artwork.ts", "utf8");
assert.ok(artworkSource.includes(drawing) && artworkSource.includes('startsWith("https://virt.bandcamp.com/track/")'));
assert.equal(drawn.length, 31);
assert.ok(![...catalog, ...JSON.parse(readFileSync("site/data/permission-music.json"))].some(row => row.url.startsWith("https://virt.bandcamp.com/") && !drawn.some(track => row.url.endsWith("/" + track.slug))));
assert.ok(![...urls].some(url => url.startsWith("https://virt.bandcamp.com/")));
assert.match(readFileSync("site/components/recording-credits.tsx", "utf8"), /not the official album cover/);
const drawingInfo = await sharp(readFileSync(join(artworkDir, drawing))).metadata();
assert.ok(drawingInfo.format === "webp" && drawingInfo.width === 256 && drawingInfo.height === 256);
assert.deepEqual(readdirSync(artworkDir).sort(), [...files, drawing].sort());
console.log(`PASS ${fixtures.length} extraction cases across six formats, ${titleFixtures.length} titles that are easy to miss, five excluded or damaged tags and ${hashes.size} unique verified thumbnails for ${urls.size} recordings.`);

// Separate identification thumbnails never inherit an artwork license.
const selection = JSON.parse(readFileSync("scripts/recording-thumbnails.json"));
const folder = "artifacts/recording-thumbnails";
const staged = existsSync(folder) ? JSON.parse(readFileSync(join(folder, "index.json"))) : undefined;
const selected = new Set(), images = new Set();
// Artists who gave the owner permission to show their covers. Add a name only when the owner confirms it.
const coverPermission = ["Jason J. Chevallier"];
const permissionMusic = JSON.parse(readFileSync("site/data/permission-music.json"));
assert.equal(Object.keys(selection).length, 88);
for (const [digest, { recordings, source, credit, permission }] of Object.entries(selection)) {
  assert.match(digest, /^[0-9a-f]{64}$/);
  assert.ok(recordings.length);
  for (const url of recordings) {
    assert.ok(!selected.has(url) && !urls.has(url));
    if (permission) {
      assert.ok(coverPermission.includes(permission) && /permission/.test(credit));
      assert.ok(permissionMusic.some(row => row.url === url && row.artist === permission));
    } else assert.ok(catalog.some(row => row.url === url && row.artist));
    assert.ok(permission || ![url, source].some(value => value && new URL(value).hostname.endsWith("bandcamp.com")));
    selected.add(url);
    if (!staged) continue;
    const item = staged[url];
    assert.equal(item.source, source);
    assert.equal(item.credit, credit);
    assert.match(item.key, /^[0-9a-f]{24}$/);
    const file = item.key + ".webp";
    if (images.has(file)) continue;
    images.add(file);
    const data = readFileSync(join(folder, file));
    assert.equal(createHash("sha256").update(data).digest("hex").slice(0, 24), item.key);
    const info = await sharp(data).metadata();
    assert.ok(info.format === "webp" && info.width <= 96 && info.height <= 96);
    await sharp(data).raw().toBuffer();
  }
}
assert.equal(selected.size, 137);
assert.ok(permissionMusic.every(row => !coverPermission.includes(row.artist) || selected.has(row.url)), "Every song by a permitted artist has its cover");
if (staged) {
  assert.equal(images.size, 88);
  assert.deepEqual(Object.keys(staged).sort(), [...selected].sort());
  assert.deepEqual(readdirSync(folder).sort(), [...images, "index.json"].sort());
}
console.log("PASS 88 selected designs for 137 recordings.", staged ? "All thumbnails decoded." : "No offline media staged.");

// Full packaging must refuse a build made without the thumbnails.
const fixture = mkdtempSync(join(tmpdir(), "recording-thumbnails-"));
try {
  const staged = join(fixture, "artifacts/recording-thumbnails"), client = join(fixture, "client");
  const media = join(client, "_next/static/media");
  for (const path of [join(fixture, "scripts"), staged, media]) mkdirSync(path, { recursive: true });
  const cover = Buffer.from("synthetic cover"), key = createHash("sha256").update(cover).digest("hex").slice(0, 24);
  const url = "https://example.invalid/song";
  const check = () => verifyRecordingThumbnails(fixture, client);
  writeFileSync(join(fixture, "scripts/recording-thumbnails.json"), JSON.stringify({ a: { recordings: [url] } }));
  assert.throws(check, /Missing music cover thumbnails/);
  writeFileSync(join(staged, "index.json"), "{}");
  assert.throws(check, /do not match/);
  writeFileSync(join(staged, "index.json"), JSON.stringify({ [url]: { key } }));
  assert.throws(check, /Missing or changed/);
  writeFileSync(join(staged, `${key}.webp`), "changed");
  assert.throws(check, /Missing or changed/);
  writeFileSync(join(staged, `${key}.webp`), cover);
  assert.throws(check, /application build does not contain/);
  writeFileSync(join(media, `${key}.hash.webp`), cover);
  assert.deepEqual(check(), { images: 1, recordings: 1 });
} finally {
  rmSync(fixture, { recursive: true, force: true });
}
console.log("PASS full packaging refuses missing, changed or unbuilt cover thumbnails.");
