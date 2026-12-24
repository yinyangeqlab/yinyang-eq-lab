// Several small text files as one ZIP, stored without compression, so one download can hold them all.
export type ZipFile = { filename: string; text: string };

const TABLE = Uint32Array.from({ length: 256 }, (_, start) => { let value = start; for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ value >>> 1 : value >>> 1; return value; });
const crc32 = (bytes: Uint8Array) => { let crc = 0xffffffff; for (const byte of bytes) crc = TABLE[(crc ^ byte) & 255] ^ crc >>> 8; return (crc ^ 0xffffffff) >>> 0; };

/** Files with the same name get a number, because unpacking would otherwise keep only one of them. */
export function uniqueNames<T extends ZipFile>(files: readonly T[]): T[] {
  const used = new Set<string>();
  return files.map(file => {
    const dot = file.filename.lastIndexOf("."), [stem, end] = dot > 0 ? [file.filename.slice(0, dot), file.filename.slice(dot)] : [file.filename, ""];
    let filename = file.filename;
    for (let count = 2; used.has(filename.toLowerCase()); count++) filename = `${stem}_${count}${end}`;
    used.add(filename.toLowerCase());
    return { ...file, filename };
  });
}

export function zipFiles(files: readonly ZipFile[], now = new Date()): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  // Dates in a ZIP start at 1980 and count seconds in twos.
  const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, date = Math.max(0, now.getFullYear() - 1980) << 9 | now.getMonth() + 1 << 5 | now.getDate();
  let offset = 0;
  const rows = uniqueNames(files).map(file => {
    const name = encoder.encode(file.filename), data = encoder.encode(file.text), row = { name, data, crc: crc32(data), offset };
    offset += 30 + name.length + data.length;
    return row;
  });
  const directory = rows.reduce((sum, { name }) => sum + 46 + name.length, 0), bytes = new Uint8Array(offset + directory + 22), view = new DataView(bytes.buffer);
  let at = 0;
  const put = (...fields: [size: 2 | 4, value: number][]) => { for (const [size, value] of fields) { if (size === 2) view.setUint16(at, value, true); else view.setUint32(at, value, true); at += size; } };
  const add = (part: Uint8Array) => { bytes.set(part, at); at += part.length; };
  // Version 2.0, names in UTF-8, stored, then time, date, checksum, both sizes, name length and no extra field.
  const shared = ({ name, data, crc }: typeof rows[number]): [2 | 4, number][] => [[2, 20], [2, 0x0800], [2, 0], [2, time], [2, date], [4, crc], [4, data.length], [4, data.length], [2, name.length], [2, 0]];
  for (const row of rows) { put([4, 0x04034b50], ...shared(row)); add(row.name); add(row.data); }
  for (const row of rows) { put([4, 0x02014b50], [2, 20], ...shared(row), [2, 0], [2, 0], [2, 0], [4, 0], [4, row.offset]); add(row.name); }
  put([4, 0x06054b50], [2, 0], [2, 0], [2, rows.length], [2, rows.length], [4, directory], [4, offset], [2, 0]);
  return bytes;
}
