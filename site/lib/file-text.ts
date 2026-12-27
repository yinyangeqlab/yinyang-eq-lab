const NOT_TEXT = "This isn’t a text file. Use a TXT or CSV export.";

/** The text in a file, in the character sets measurement tools and spreadsheets write: UTF-8, marked UTF-16 or the older Windows set. */
export function decodeText(bytes: Uint8Array): string {
  const wide = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : null;
  let text: string;
  try { text = new TextDecoder(wide ?? "utf-8", { fatal: true }).decode(bytes); }
  // Older measurement tools write a degree sign or a name in the Windows character set.
  catch { if (wide) throw Error(NOT_TEXT); text = new TextDecoder("windows-1252").decode(bytes); }
  // Old DOS programs end a text file with this character.
  if (text.endsWith("\u001a")) text = text.slice(0, -1);
  // Programs, archives, images and office files all contain characters that no text export does.
  if (/[\u0000-\u0008\u000b\u000e-\u001f\u007f]/.test(text)) throw Error(NOT_TEXT);
  return text;
}
/** The text of a file the listener chose. */
export const fileText = async (file: Blob) => decodeText(new Uint8Array(await file.arrayBuffer()));
