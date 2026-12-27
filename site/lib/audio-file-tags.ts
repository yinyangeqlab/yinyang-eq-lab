/** Title, artist, album, genre and cover picture read from an audio file on this device. Nothing here leaves the browser. */
export type AudioFileTags = { title?: string; artist?: string; album?: string; genre?: string; art?: Blob };

const LIMIT = 12 * 1024 * 1024;
// Made on first use, so the page can load this file before any audio is read.
const decoders: Record<string, TextDecoder> = {};
const decoder = (name: string) => decoders[name] ??= new TextDecoder(name);
const latin = { decode: (bytes: Uint8Array) => decoder("latin1").decode(bytes) }, utf8 = { decode: (bytes: Uint8Array) => decoder("utf-8").decode(bytes) };
/** Several values, such as two artists, are separated by a zero byte, and each can have its own byte order mark. */
const clean = (text: string) => text.split("\0").map(part => part.replace(/^\uFEFF/, "").trim()).filter(Boolean).join(", ").slice(0, 200) || undefined;
const picture = (bytes: Uint8Array, mime: string) => {
  const type = /^image\/(jpeg|jpg|png|webp|gif)$/i.test(mime) ? mime.toLowerCase().replace("jpg", "jpeg")
    : bytes[0] === 0xff && bytes[1] === 0xd8 ? "image/jpeg" : bytes[0] === 0x89 && bytes[1] === 0x50 ? "image/png" : "";
  return type && bytes.length > 16 ? new Blob([bytes.slice()], { type }) : undefined;
};

/** ID3 text: the first byte names the encoding. */
function id3Text(bytes: Uint8Array) {
  const body = bytes.subarray(1);
  try {
    if (bytes[0] === 1) return new TextDecoder("utf-16").decode(body);
    if (bytes[0] === 2) return new TextDecoder("utf-16be").decode(body);
    return (bytes[0] === 3 ? utf8 : latin).decode(body);
  } catch { return ""; }
}
const uint32 = (bytes: Uint8Array, at: number) => new DataView(bytes.buffer, bytes.byteOffset + at, 4).getUint32(0);
function syncSafe(bytes: Uint8Array, at: number) {
  if (at + 4 > bytes.length || bytes.subarray(at, at + 4).some(byte => byte & 0x80)) return -1;
  return bytes[at] << 21 | bytes[at + 1] << 14 | bytes[at + 2] << 7 | bytes[at + 3];
}

function undoUnsynchronization(bytes: Uint8Array) {
  const decoded = new Uint8Array(bytes.length);
  let length = 0;
  for (let at = 0; at < bytes.length; at++) {
    decoded[length++] = bytes[at];
    if (bytes[at] === 0xff && bytes[at + 1] === 0) at++;
  }
  return decoded.subarray(0, length);
}

function id3Picture(frame: Uint8Array, version: number) {
  const wide = frame[0] === 1 || frame[0] === 2;
  let typeAt = 4;
  let mime: string;
  if (version === 2) {
    const format = latin.decode(frame.subarray(1, 4)).toUpperCase();
    if (format === "-->") return undefined;
    mime = format === "JPG" ? "image/jpeg" : format === "PNG" ? "image/png" : "";
  } else {
    const end = frame.indexOf(0, 1);
    if (end < 0) return undefined;
    mime = latin.decode(frame.subarray(1, end));
    if (mime === "-->") return undefined;
    typeAt = end + 1;
  }
  const step = wide ? 2 : 1;
  for (let at = typeAt + 1; at + step <= frame.length; at += step) {
    if (frame[at] === 0 && (!wide || frame[at + 1] === 0)) return picture(frame.subarray(at + step), mime);
  }
}

type Read = (from: number, to: number) => Uint8Array | Promise<Uint8Array>;

/** What a tag holds at this place: 2 is a frame, 1 its padding or its end, 0 neither. */
async function id3Place(read: Read, at: number, length: number) {
  if (at > length) return 0;
  const id = await read(at, Math.min(at + 4, length));
  return id.length === 4 && /^[A-Z0-9]+$/.test(latin.decode(id)) ? 2 : id.some(Boolean) ? 0 : 1;
}

async function id3(read: Read, length: number, version: number, flags: number): Promise<AudioFileTags> {
  const unsynchronized = Boolean(flags & 0x80);
  // Older tags escape the entire payload. In v2.4, frame lengths refer to the stored bytes.
  if (version < 4 && unsynchronized) {
    const bytes = undoUnsynchronization(await read(0, Math.min(length, LIMIT)));
    read = (from, to) => bytes.subarray(from, to);
    length = bytes.length;
  }
  const tags: AudioFileTags = {};
  let at = 0;
  if (version >= 3 && (flags & 0x40)) {
    if (length < 4) return tags;
    const size = await read(0, 4);
    at = version === 4 ? syncSafe(size, 0) : 4 + uint32(size, 0);
    if (at < (version === 4 ? 6 : 10) || at > length) return tags;
  }
  const idLength = version === 2 ? 3 : 4;
  const headerLength = version === 2 ? 6 : 10;
  let frontCover = false;
  for (let frames = 0; at + headerLength <= length && frames < 2000; frames++) {
    const head = await read(at, at + headerLength), id = latin.decode(head.subarray(0, idLength));
    if (!/^[A-Z0-9]+$/.test(id)) break;
    const start = at + headerLength;
    let size = version === 2 ? head[3] << 16 | head[4] << 8 | head[5] : version === 4 ? syncSafe(head, 4) : uint32(head, 4);
    if (version === 4) {
      // Some programs write the older plain number, which differs from 128 bytes on. The right one leads to the next frame.
      const plain = uint32(head, 4);
      if (plain !== size && await id3Place(read, start + plain, length) > (size < 0 ? 0 : await id3Place(read, start + size, length))) size = plain;
    }
    const end = start + size, format = version === 2 ? 0 : head[9];
    if (size < 0 || end > length) break;
    at = end;
    if (!size || size > LIMIT) continue;
    let frame = await read(start, end);
    // Compression and encryption must be decoded before their frame contents can be interpreted.
    if (version === 3 && (format & 0xc0) || version === 4 && (format & 0x0c)) continue;
    if (version === 4 && (unsynchronized || (format & 0x02))) frame = undoUnsynchronization(frame);
    const prefix = version === 4 ? Number(!!(format & 0x40)) + (format & 1 ? 4 : 0) : Number(!!(format & 0x20));
    if (prefix >= frame.length) continue;
    frame = frame.subarray(prefix);
    if (id === "TIT2" || id === "TT2") tags.title = clean(id3Text(frame));
    else if (id === "TPE1" || id === "TP1") tags.artist = clean(id3Text(frame));
    else if (id === "TALB" || id === "TAL") tags.album = clean(id3Text(frame));
    else if (id === "TCON" || id === "TCO") {
      const genre = clean(id3Text(frame))?.split(", ").filter(part => !/^\(?\d+\)?$/.test(part)).join(", ");
      if (genre) tags.genre = genre;
    }
    else if ((id === "APIC" || id === "PIC") && !frontCover) {
      const typeAt = version === 2 ? 4 : frame.indexOf(0, 1) + 1;
      const isFront = frame[typeAt] === 3;
      if (isFront || !tags.art) {
        const art = id3Picture(frame, version);
        if (art) { tags.art = art; frontCover = isFront; }
      }
    }
  }
  return tags;
}
/** Vorbis comments, as FLAC and Ogg files carry them. Ogg files keep the cover here too, as a FLAC picture block in base64. */
function comments(bytes: Uint8Array, tags: AudioFileTags) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 4 + view.getUint32(0, true); const count = view.getUint32(pos, true); pos += 4;
  for (let n = 0; n < count && pos + 4 <= bytes.length; n++) {
    const length = view.getUint32(pos, true), entry = bytes.subarray(pos + 4, pos + 4 + length);
    let cut = 0; while (cut < entry.length && entry[cut] !== 0x3d) cut++;
    const key = latin.decode(entry.subarray(0, cut)).toUpperCase(), value = entry.subarray(cut + 1);
    if (key === "TITLE") tags.title ??= clean(utf8.decode(value));
    else if (key === "ARTIST") tags.artist ??= clean(utf8.decode(value));
    else if (key === "ALBUM") tags.album ??= clean(utf8.decode(value));
    else if (key === "GENRE") tags.genre ??= clean(utf8.decode(value));
    else if ((key === "METADATA_BLOCK_PICTURE" || key === "COVERART") && !tags.art) {
      try {
        const raw = Uint8Array.from(atob(latin.decode(value).replace(/\s+/g, "")), letter => letter.charCodeAt(0));
        tags.art = key === "COVERART" ? picture(raw, "") : flacPicture(raw);
      } catch { /* A damaged picture is skipped. */ }
    }
    pos += 4 + length;
  }
}
function flacPicture(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const mimeLength = view.getUint32(4), mime = latin.decode(bytes.subarray(8, 8 + mimeLength));
  const afterText = 8 + mimeLength + 4 + view.getUint32(8 + mimeLength), length = view.getUint32(afterText + 16);
  return picture(bytes.subarray(afterText + 20, afterText + 20 + length), mime);
}
async function flac(file: Blob): Promise<AudioFileTags> {
  const tags: AudioFileTags = {};
  for (let at = 4, blocks = 0; at + 4 <= file.size && blocks < 64; blocks++) {
    const head = new Uint8Array(await file.slice(at, at + 4).arrayBuffer()), size = head[1] << 16 | head[2] << 8 | head[3], kind = head[0] & 127;
    if ((kind === 4 || kind === 6) && size <= LIMIT) {
      const bytes = new Uint8Array(await file.slice(at + 4, at + 4 + size).arrayBuffer());
      try { if (kind === 4) comments(bytes, tags); else tags.art ??= flacPicture(bytes); } catch { /* A damaged block is skipped. */ }
    }
    if (head[0] & 128) break;
    at += 4 + size;
  }
  return tags;
}
/** Ogg Vorbis, Opus and FLAC: the comments are the second packet of the stream, which can run over several pages when it holds a cover. */
async function ogg(file: Blob): Promise<AudioFileTags> {
  const tags: AudioFileTags = {}, bytes = new Uint8Array(await file.slice(0, LIMIT).arrayBuffer());
  const parts: Uint8Array[] = []; let packet = 0, serial = -1;
  for (let at = 0; at + 27 <= bytes.length && packet < 2;) {
    if (latin.decode(bytes.subarray(at, at + 4)) !== "OggS") break;
    const view = new DataView(bytes.buffer, at, 27), stream = view.getUint32(14, true), segments = bytes[at + 26];
    let data = at + 27 + segments;
    if (serial < 0) serial = stream;
    for (let n = 0; n < segments; n++) {
      const size = bytes[at + 27 + n];
      if (stream === serial && packet === 1) parts.push(bytes.subarray(data, data + size));
      data += size;
      if (stream === serial && size < 255 && ++packet === 2) break;
    }
    at = data;
  }
  if (packet < 2) return tags;
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0)); let fill = 0;
  for (const part of parts) { whole.set(part, fill); fill += part.length; }
  const name = latin.decode(whole.subarray(0, 8)), skip = name === "OpusTags" ? 8 : name.slice(1, 7) === "vorbis" ? 7 : (whole[0] & 127) === 4 ? 4 : -1;
  try { if (skip > 0) comments(whole.subarray(skip), tags); } catch { /* Damaged comments are skipped. */ }
  return tags;
}
/** M4A, AAC in an MP4 file and ALAC: the tags are boxes nested in moov, udta, meta and ilst. */
async function mp4(file: Blob): Promise<AudioFileTags> {
  const tags: AudioFileTags = {};
  let moov: Uint8Array | null = null;
  for (let at = 0, boxes = 0; at + 8 <= file.size && boxes < 64; boxes++) {
    const head = new DataView(await file.slice(at, at + 16).arrayBuffer()), kind = latin.decode(new Uint8Array(head.buffer, 4, 4));
    let size = head.getUint32(0), start = 8;
    if (size === 1 && head.byteLength >= 16) { size = head.getUint32(8) * 2 ** 32 + head.getUint32(12); start = 16; } else if (size === 0) size = file.size - at;
    if (size < start) break;
    if (kind === "moov") { if (size <= LIMIT * 2) moov = new Uint8Array(await file.slice(at + start, at + size).arrayBuffer()); break; }
    at += size;
  }
  if (!moov) return tags;
  /** The contents of the first box of this kind inside a parent. */
  const child = (parent: Uint8Array, kind: string, skip = 0) => {
    const view = new DataView(parent.buffer, parent.byteOffset, parent.byteLength);
    for (let at = skip; at + 8 <= parent.length;) {
      const size = view.getUint32(at);
      if (size < 8 || at + size > parent.length) break;
      if (latin.decode(parent.subarray(at + 4, at + 8)) === kind) return parent.subarray(at + 8, at + size);
      at += size;
    }
    return null;
  };
  const udta = child(moov, "udta"), meta = udta && child(udta, "meta"), list = meta && child(meta, "ilst", 4);
  if (!list) return tags;
  const item = (kind: string) => { const box = child(list, kind), data = box && child(box, "data"); return data && data.length > 8 ? { type: data[3], value: data.subarray(8) } : null; };
  const name = item("\u00a9nam"), artist = item("\u00a9ART") ?? item("aART"), cover = item("covr");
  if (name) tags.title = clean(utf8.decode(name.value));
  if (artist) tags.artist = clean(utf8.decode(artist.value));
  const album = item("\u00a9alb"), genre = item("\u00a9gen");
  if (album) tags.album = clean(utf8.decode(album.value));
  if (genre) tags.genre = clean(utf8.decode(genre.value));
  if (cover) tags.art = picture(cover.value, cover.type === 14 ? "image/png" : cover.type === 13 ? "image/jpeg" : "");
  return tags;
}
function id3Header(bytes: Uint8Array) {
  if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return;
  const version = bytes[3], flags = bytes[5], size = syncSafe(bytes, 6);
  if (version < 2 || version > 4 || size <= 0 || (version === 2 && (flags & 0x40))) return;
  return { version, flags, size };
}

/** The ID3 tag a file starts with. A larger one is read frame by frame, so its cover never has to fit in memory. */
async function id3Tag(file: Blob): Promise<AudioFileTags> {
  const header = id3Header(new Uint8Array(await file.slice(0, 10).arrayBuffer()));
  if (!header || header.size > file.size - 10) return {};
  const slice = async (from: number, to: number) => new Uint8Array(await file.slice(10 + from, 10 + to).arrayBuffer());
  const bytes = header.size <= LIMIT ? await slice(0, header.size) : null;
  return id3(bytes ? (from, to) => bytes.subarray(from, to) : slice, header.size, header.version, header.flags);
}
/** ID3v1: 128 bytes at the end of the file, with fixed fields of 30. */
async function id3v1(file: Blob): Promise<AudioFileTags> {
  const bytes = new Uint8Array(await file.slice(-128).arrayBuffer());
  if (bytes.length < 128 || latin.decode(bytes.subarray(0, 3)) !== "TAG") return {};
  const field = (at: number) => clean(latin.decode(bytes.subarray(at, at + 30)).split("\0")[0]);
  return { title: field(3), artist: field(33), album: field(63) };
}
/** WAV files do not say how their text is written: older programs used the Windows code page, which "latin1" means here. */
function wavText(bytes: Uint8Array) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return latin.decode(bytes); }
}
/** WAV: a title and artist in the LIST INFO chunk, or a full ID3 tag in an "id3 " chunk, which is where a cover is kept. */
async function wav(file: Blob): Promise<AudioFileTags> {
  const tags: AudioFileTags = {};
  for (let at = 12, chunks = 0; at + 8 <= file.size && chunks < 200; chunks++) {
    const head = new Uint8Array(await file.slice(at, at + 8).arrayBuffer()), kind = latin.decode(head.subarray(0, 4)), size = new DataView(head.buffer).getUint32(4, true);
    const tag = kind.toLowerCase() === "id3 ";
    if (tag || kind === "LIST" && size <= LIMIT) {
      const chunk = file.slice(at + 8, at + 8 + size), bytes = new Uint8Array(tag ? [] : await chunk.arrayBuffer());
      try {
        if (tag) { const found = await id3Tag(chunk); tags.title = found.title ?? tags.title; tags.artist = found.artist ?? tags.artist; tags.album = found.album ?? tags.album; tags.genre = found.genre ?? tags.genre; tags.art = found.art ?? tags.art; }
        else if (latin.decode(bytes.subarray(0, 4)) === "INFO") for (let pos = 4; pos + 8 <= bytes.length;) {
          const name = latin.decode(bytes.subarray(pos, pos + 4)), length = new DataView(bytes.buffer, pos + 4, 4).getUint32(0, true), value = bytes.subarray(pos + 8, pos + 8 + length);
          if (name === "INAM") tags.title ??= clean(wavText(value)); else if (name === "IART") tags.artist ??= clean(wavText(value));
          else if (name === "IPRD") tags.album ??= clean(wavText(value));
          else if (name === "IGNR") tags.genre ??= clean(wavText(value));
          pos += 8 + length + (length & 1);
        }
      } catch { /* A damaged chunk is skipped. */ }
    }
    at += 8 + size + (size & 1);
  }
  return tags;
}
/** Reads MP3 and AAC (ID3v2.2 through 2.4, or ID3v1), FLAC, Ogg Vorbis, Opus, M4A and WAV tags. Other formats, and files without tags, give an empty result. */
export async function readAudioFileTags(file: Blob): Promise<AudioFileTags> {
  try {
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    if (head[0] === 0x66 && head[1] === 0x4c && head[2] === 0x61 && head[3] === 0x43) return await flac(file);
    if (head[0] === 0x4f && head[1] === 0x67 && head[2] === 0x67 && head[3] === 0x53) return await ogg(file);
    if (head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46) return await wav(file);
    if (head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70) return await mp4(file);
    const tags = await id3Tag(file), header = id3Header(head);
    if (header) {
      // Some programs put an ID3 tag in front of a FLAC file. Its own comments fill what the tag leaves out.
      const rest = file.slice(10 + header.size + (header.flags & 0x10 ? 10 : 0));
      if (latin.decode(new Uint8Array(await rest.slice(0, 4).arrayBuffer())) === "fLaC") {
        const found = await flac(rest);
        return { title: tags.title ?? found.title, artist: tags.artist ?? found.artist, album: tags.album ?? found.album, genre: tags.genre ?? found.genre, art: tags.art ?? found.art };
      }
    }
    if (tags.title) return tags;
    const older = await id3v1(file);
    return { ...tags, title: older.title, artist: tags.artist ?? older.artist, album: tags.album ?? older.album };
  } catch { /* Unreadable tags only mean the file name is shown. */ }
  return {};
}
