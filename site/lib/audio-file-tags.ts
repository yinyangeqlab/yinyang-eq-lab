/** Title, artist and cover picture read from an audio file on this device. Nothing here leaves the browser. */
export type AudioFileTags = { title?: string; artist?: string; art?: Blob };

const LIMIT = 12 * 1024 * 1024;
// Made on first use, so the page can load this file before any audio is read.
const decoders: Record<string, TextDecoder> = {};
const decoder = (name: string) => decoders[name] ??= new TextDecoder(name);
const latin = { decode: (bytes: Uint8Array) => decoder("latin1").decode(bytes) }, utf8 = { decode: (bytes: Uint8Array) => decoder("utf-8").decode(bytes) };
const clean = (text: string) => text.replace(/\0+$/, "").trim().slice(0, 200) || undefined;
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
function id3(bytes: Uint8Array, version: number): AudioFileTags {
  const tags: AudioFileTags = {}, view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const safe = (at: number) => (bytes[at] & 127) << 21 | (bytes[at + 1] & 127) << 14 | (bytes[at + 2] & 127) << 7 | bytes[at + 3] & 127;
  for (let at = 0; at + 10 <= bytes.length;) {
    const id = latin.decode(bytes.subarray(at, at + 4)), size = version === 4 ? safe(at + 4) : view.getUint32(at + 4);
    if (!/^[A-Z0-9]{4}$/.test(id) || size <= 0 || at + 10 + size > bytes.length) break;
    const frame = bytes.subarray(at + 10, at + 10 + size);
    if (id === "TIT2") tags.title = clean(id3Text(frame));
    else if (id === "TPE1") tags.artist = clean(id3Text(frame));
    else if (id === "APIC" && !tags.art) {
      const wide = frame[0] === 1 || frame[0] === 2;
      let end = 1; while (end < frame.length && frame[end]) end++;
      const mime = latin.decode(frame.subarray(1, end));
      let from = end + 2; // the null after the type name, then the picture kind
      if (wide) { while (from + 1 < frame.length && (frame[from] || frame[from + 1])) from += 2; from += 2; }
      else { while (from < frame.length && frame[from]) from++; from += 1; }
      if (from < frame.length) tags.art = picture(frame.subarray(from), mime);
    }
    at += 10 + size;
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
/** Ogg Vorbis and Opus: the comments are the second packet of the stream, which can run over several pages when it holds a cover. */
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
  const name = latin.decode(whole.subarray(0, 8)), skip = name === "OpusTags" ? 8 : name.slice(1, 7) === "vorbis" ? 7 : -1;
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
  if (cover) tags.art = picture(cover.value, cover.type === 14 ? "image/png" : cover.type === 13 ? "image/jpeg" : "");
  return tags;
}
/** A whole ID3v2.3 or 2.4 tag, header included. */
function id3Tag(bytes: Uint8Array): AudioFileTags {
  if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33 || (bytes[3] !== 3 && bytes[3] !== 4) || bytes[5] & 0xc0) return {};
  const size = (bytes[6] & 127) << 21 | (bytes[7] & 127) << 14 | (bytes[8] & 127) << 7 | bytes[9] & 127;
  return id3(bytes.subarray(10, Math.min(bytes.length, 10 + size)), bytes[3]);
}
/** WAV: a title and artist in the LIST INFO chunk, or a full ID3 tag in an "id3 " chunk, which is where a cover is kept. */
async function wav(file: Blob): Promise<AudioFileTags> {
  const tags: AudioFileTags = {};
  for (let at = 12, chunks = 0; at + 8 <= file.size && chunks < 200; chunks++) {
    const head = new Uint8Array(await file.slice(at, at + 8).arrayBuffer()), kind = latin.decode(head.subarray(0, 4)), size = new DataView(head.buffer).getUint32(4, true);
    if ((kind.toLowerCase() === "id3 " || kind === "LIST") && size <= LIMIT) {
      const bytes = new Uint8Array(await file.slice(at + 8, at + 8 + size).arrayBuffer());
      try {
        if (kind !== "LIST") { const found = id3Tag(bytes); tags.title = found.title ?? tags.title; tags.artist = found.artist ?? tags.artist; tags.art = found.art ?? tags.art; }
        else if (latin.decode(bytes.subarray(0, 4)) === "INFO") for (let pos = 4; pos + 8 <= bytes.length;) {
          const name = latin.decode(bytes.subarray(pos, pos + 4)), length = new DataView(bytes.buffer, pos + 4, 4).getUint32(0, true), value = bytes.subarray(pos + 8, pos + 8 + length);
          if (name === "INAM") tags.title ??= clean(utf8.decode(value)); else if (name === "IART") tags.artist ??= clean(utf8.decode(value));
          pos += 8 + length + (length & 1);
        }
      } catch { /* A damaged chunk is skipped. */ }
    }
    at += 8 + size + (size & 1);
  }
  return tags;
}
/** Reads MP3 and AAC (ID3v2.3 and 2.4), FLAC, Ogg Vorbis, Opus, M4A and WAV tags. Other formats, and files without tags, give an empty result. */
export async function readAudioFileTags(file: Blob): Promise<AudioFileTags> {
  try {
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    if (head[0] === 0x66 && head[1] === 0x4c && head[2] === 0x61 && head[3] === 0x43) return await flac(file);
    if (head[0] === 0x4f && head[1] === 0x67 && head[2] === 0x67 && head[3] === 0x53) return await ogg(file);
    if (head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46) return await wav(file);
    if (head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70) return await mp4(file);
    if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33 && (head[3] === 3 || head[3] === 4) && !(head[5] & 0xc0)) {
      const size = (head[6] & 127) << 21 | (head[7] & 127) << 14 | (head[8] & 127) << 7 | head[9] & 127;
      if (size > 0 && size <= LIMIT) return id3(new Uint8Array(await file.slice(10, 10 + size).arrayBuffer()), head[3]);
    }
  } catch { /* Unreadable tags only mean the file name is shown. */ }
  return {};
}
