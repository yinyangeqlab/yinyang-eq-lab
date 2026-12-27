// What the Graph Viewer accepts as a file. Files are read as text for their numbers and nothing else: they are never run,
// shown as a page or sent anywhere. Anything that is not plainly a curve or a parametric EQ is refused.
import { curveRow, curveSideNote, parseCurve, textLines, type Point } from "./curves";
import { parseEqPresetText, type EqPreset } from "./blind-eq";
import { fileSide } from "./file-measurement";
import { decodeText } from "./file-text";

export const GRAPH_FILE_BYTES = 4_000_000;
export const GRAPH_FILE_TYPES = ".txt,.csv,text/plain,text/csv";
export type GraphFile = { name: string } & ({ kind: "curve"; points: Point[]; /** Which side was read when the file has both, and rows without a level. */ note?: string } | { kind: "eq"; preset: EqPreset });

const NOT_A_CURVE = "This doesn’t look like a curve or an EQ. Use rows of frequency and level, or a parametric EQ export.";

/** The name without its extension, control characters or characters that reverse or hide text. */
export const graphFileName = (name: string) => name.replace(/\.(txt|csv)$/i, "").replace(/[\p{Cc}\p{Cf}]/gu, "").trim().slice(0, 100).trim() || "Untitled";

/** A few heading or comment lines, then rows of numbers to the end. */
function requireCurveRows(text: string) {
  let headings = 0, rows = 0;
  for (const raw of textLines(text)) {
    const line = raw.trim();
    if (!line) continue;
    if (curveRow(line) || /^[-+.\d]/.test(line) && Number.isFinite(Number(line.split(/[\s,;'’]+/)[0]))) { rows++; continue; }
    if (/^[*#;"]/.test(line) && !line.startsWith("#!")) continue;
    if (rows > 0 || ++headings > 40) throw Error(NOT_A_CURVE);
  }
}

export function readGraphFile(fileName: string, bytes: Uint8Array): GraphFile {
  if (!/\.(txt|csv)$/i.test(fileName)) throw Error("Only TXT and CSV files can be opened here.");
  if (bytes.length > GRAPH_FILE_BYTES) throw Error("The file is over 4 MB.");
  const name = graphFileName(fileName), text = decodeText(bytes);
  // Web pages and scripts are refused by name, even when they contain rows of numbers.
  if (/^\s*#!|<\s*(?:!doctype|html|head|body|script|svg|iframe|\?php|\?xml)\b|<\?(?:php|xml)/i.test(text)) throw Error("This is a web page or script, not a curve or an EQ.");
  if (/^\s*(?:Preamp|Filter(?:\s+\d+)?|GraphicEQ|CH|Channel)\s*:/im.test(text)) return { name, kind: "eq", preset: parseEqPresetText(text, name) };
  requireCurveRows(text);
  // The recorded level is kept, so left and right opened together keep their real difference. The graph lines curves up itself.
  return { name, kind: "curve", points: parseCurve(text, false, true), note: curveSideNote(text) };
}

/** The site's own target files, and most others, say so in their name. Underscores and hyphens count as breaks. */
export const namesTarget = (name: string) => /(^|[^a-z])target([^a-z]|$)/i.test(name);

export { fileSide };
/** Files opened together whose names differ only by side, as one headphone. Anything unclear stays as it was opened. */
export function pairSides<T extends { name: string }>(files: readonly T[]): ({ file: T } | { name: string; left: T; right: T })[] {
  const sided = files.map(file => ({ file, ...fileSide(file.name) })), key = (base?: string) => base?.toLowerCase();
  return sided.flatMap((row): ({ file: T } | { name: string; left: T; right: T })[] => {
    const same = row.base ? sided.filter(other => key(other.base) === key(row.base)) : [];
    if (same.length !== 2 || same[0].side === same[1].side) return [{ file: row.file }];
    return same[0] === row ? [{ name: row.base!, left: same.find(other => other.side === "left")!.file, right: same.find(other => other.side === "right")!.file }] : [];
  });
}
