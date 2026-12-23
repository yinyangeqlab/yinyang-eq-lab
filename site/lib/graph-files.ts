// What the Graph Viewer accepts as a file. Files are read as text for their numbers and nothing else: they are never run,
// shown as a page or sent anywhere. Anything that is not plainly a curve or a parametric EQ is refused.
import { parseCurve, type Point } from "./curves";
import { parseEqPresetText, type EqPreset } from "./blind-eq";

export const GRAPH_FILE_BYTES = 4_000_000;
export const GRAPH_FILE_TYPES = ".txt,.csv,text/plain,text/csv";
export type GraphFile = { name: string } & ({ kind: "curve"; points: Point[] } | { kind: "eq"; preset: EqPreset });

const NOT_TEXT = "This isn’t a text file. Use a TXT or CSV export.";
const NOT_A_CURVE = "This doesn’t look like a curve or an EQ. Use rows of frequency and level, or a parametric EQ export.";

/** The name without its extension, control characters or characters that reverse or hide text. */
export const graphFileName = (name: string) => name.replace(/\.(txt|csv)$/i, "").replace(/[\p{Cc}\p{Cf}]/gu, "").trim().slice(0, 100).trim() || "Untitled";

function decode(bytes: Uint8Array): string {
  const wide = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : null;
  let text: string;
  try { text = new TextDecoder(wide ?? "utf-8", { fatal: true }).decode(bytes); }
  // Older measurement tools write a degree sign or a name in the Windows character set.
  catch { if (wide) throw Error(NOT_TEXT); text = new TextDecoder("windows-1252").decode(bytes); }
  // Programs, archives, images and office files all contain characters that no text export does.
  if (/[\u0000-\u0008\u000b\u000e-\u001f\u007f]/.test(text)) throw Error(NOT_TEXT);
  return text;
}

/** A few heading or comment lines, then rows of numbers to the end. */
function requireCurveRows(text: string) {
  let headings = 0, rows = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/^[-+.\d]/.test(line) && Number.isFinite(Number(line.split(/[\s,;]+/)[0]))) { rows++; continue; }
    if (/^[*#;"]/.test(line) && !line.startsWith("#!")) continue;
    if (rows > 0 || ++headings > 40) throw Error(NOT_A_CURVE);
  }
}

export function readGraphFile(fileName: string, bytes: Uint8Array): GraphFile {
  if (!/\.(txt|csv)$/i.test(fileName)) throw Error("Only TXT and CSV files can be opened here.");
  if (bytes.length > GRAPH_FILE_BYTES) throw Error("The file is over 4 MB.");
  const name = graphFileName(fileName), text = decode(bytes);
  // Web pages and scripts are refused by name, even when they contain rows of numbers.
  if (/^\s*#!|<\s*(?:!doctype|html|head|body|script|svg|iframe|\?php|\?xml)\b|<\?(?:php|xml)/i.test(text)) throw Error("This is a web page or script, not a curve or an EQ.");
  if (/^\s*(?:Preamp|Filter(?:\s+\d+)?|GraphicEQ|CH|Channel)\s*:/im.test(text)) return { name, kind: "eq", preset: parseEqPresetText(text, name) };
  requireCurveRows(text);
  return { name, kind: "curve", points: parseCurve(text) };
}
