// The Graph Viewer's picture: the graph with a legend under it, for sharing. It has one size on every screen, so a phone
// saves the same picture as a wide monitor. This only draws: what the curves are and where they sit is decided by the page.
import type { Point } from "./curves";
import { frequencyTicks, graphX, type GraphView, type Span } from "./graph-view";

export type PictureLine = { color: string; dash?: string; /** The same pattern cut to end evenly in a legend sample. */ sample?: string; weight: number; faded?: boolean };
export type PictureRow = { name: string; /** One sample, or one for each side with its letter. */ samples: { line: PictureLine; label?: string }[]; /** Smaller lines under the name, such as who measured it or its EQ. */ details: string[] };
export type Picture = {
  /** Front first, as on the page. */ curves: { points: readonly Point[]; line: PictureLine }[];
  view: GraphView; range: Span; unit: string;
  /** Rows are numbered from the front across all groups, so `rank` travels with them. */ groups: { label: string; rows: (PictureRow & { rank: number })[] }[];
  /** How the curves are lined up. */ caption: string; site: string;
  colors: { background: string; text: string; dim: string; grid: string }; font: string;
};
/** What is used of a canvas, so the drawing can be checked without a browser. */
export type Pen = Pick<CanvasRenderingContext2D, "beginPath" | "moveTo" | "lineTo" | "stroke" | "fillRect" | "strokeRect" | "rect" | "clip" | "save" | "restore" | "fillText" | "measureText" | "setLineDash" | "scale"
  | "font" | "fillStyle" | "strokeStyle" | "lineWidth" | "lineJoin" | "globalAlpha" | "textAlign">;

export const PICTURE_WIDTH = 1000;
/** Pixels for each unit, so text stays sharp when the picture is enlarged. */
export const PICTURE_SCALE = 2;
/** How strongly a faded curve is drawn, here and on the page. */
export const FADED = .4;
const EDGE = 32, PLOT = { left: EDGE + 38, right: PICTURE_WIDTH - EDGE, top: 58, height: 520 }, BOTTOM = PLOT.top + PLOT.height;
const COLUMN_GAP = 40, RANK = 30, SAMPLE = 35, SAMPLE_GAP = 12, NAME = { size: 18, line: 24 }, DETAIL = { size: 15, line: 21 }, ROW_GAP = 12;
/** Lines are drawn a little heavier than on the page, because pictures are mostly seen smaller than they are. */
const WEIGHT = 1.25;

/** Text in lines no wider than `width`. A word that is too long by itself is broken. */
export function wrapText(measure: (text: string) => number, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    if (measure(line ? `${line} ${word}` : word) <= width) { line = line ? `${line} ${word}` : word; continue; }
    if (line) { lines.push(line); line = ""; }
    for (const letter of word) { if (line && measure(line + letter) > width) { lines.push(line); line = ""; } line += letter; }
  }
  return line ? [...lines, line] : lines;
}

type Block = { x: number; y: number; row: Picture["groups"][number]["rows"][number]; name: string[]; details: string[]; sides: boolean };
export type PictureLayout = { height: number; headings: { x: number; y: number; label: string }[]; blocks: Block[]; caption: { y: number; lines: string[] } };

/** Where the legend goes and how tall the picture is. Two groups stand side by side; a single one fills both columns. */
export function pictureLayout(pen: Pen, { groups, caption, site, font }: Pick<Picture, "groups" | "caption" | "site" | "font">): PictureLayout {
  const width = (PICTURE_WIDTH - 2 * EDGE - COLUMN_GAP) / 2, inner = width - RANK - SAMPLE - SAMPLE_GAP;
  const fit = (weight: number, size: number) => (text: string) => { pen.font = `${weight} ${size}px ${font}`; return pen.measureText(text).width; };
  const filled = groups.filter(({ rows }) => rows.length), half = filled.length === 1 ? Math.ceil(filled[0].rows.length / 2) : 0;
  const columns = half ? [{ label: filled[0].label, rows: filled[0].rows.slice(0, half) }, { label: "", rows: filled[0].rows.slice(half) }] : filled;
  const headings: PictureLayout["headings"] = [], blocks: Block[] = [];
  let end = BOTTOM + 42;
  columns.forEach(({ label, rows }, i) => {
    const x = EDGE + i * (width + COLUMN_GAP);
    let y = BOTTOM + 70;
    if (label) headings.push({ x, y, label });
    y += 14;
    for (const row of rows) {
      const name = wrapText(fit(600, NAME.size), row.name, inner), details = row.details.flatMap(text => wrapText(fit(400, DETAIL.size), text, inner)), sides = row.samples.length > 1;
      blocks.push({ x, y, row, name, details, sides });
      y += name.length * NAME.line + (details.length + (sides ? 1 : 0)) * DETAIL.line + ROW_GAP;
    }
    end = Math.max(end, y);
  });
  const lines = wrapText(fit(400, DETAIL.size), caption, PICTURE_WIDTH - 2 * EDGE - fit(600, DETAIL.size)(site) - 24);
  return { height: Math.ceil(end + 24 + lines.length * DETAIL.line + 14), headings, blocks, caption: { y: end + 30, lines } };
}

export function drawPicture(pen: Pen, picture: Picture, layout: PictureLayout) {
  const { view, range, unit, colors, font, site } = picture, { left, right, top } = PLOT;
  const x = (hz: number) => left + (right - left) * graphX(hz, range), y = (db: number) => top + PLOT.height * (view.high - db) / (view.high - view.low);
  const text = (value: string, at: number, base: number, { weight = 400, size = DETAIL.size, color = colors.dim, align = "left" as CanvasTextAlign } = {}) => { pen.font = `${weight} ${size}px ${font}`; pen.fillStyle = color; pen.textAlign = align; pen.fillText(value, at, base); };
  const line = (points: readonly (readonly [number, number])[], { color, dash, weight, faded }: PictureLine) => {
    pen.beginPath(); points.forEach(([px, py], i) => { if (i) pen.lineTo(px, py); else pen.moveTo(px, py); });
    pen.strokeStyle = color; pen.lineWidth = weight * WEIGHT; pen.lineJoin = "round"; pen.globalAlpha = faded ? FADED : 1;
    pen.setLineDash(dash ? dash.split(" ").map(part => Number(part) * WEIGHT) : []); pen.stroke();
    pen.globalAlpha = 1; pen.setLineDash([]);
  };
  const sample = (from: number, base: number, style: PictureLine) => line([[from, base], [from + SAMPLE, base]], { ...style, dash: style.sample });
  const grid = (from: readonly [number, number], to: readonly [number, number]) => line([from, to], { color: colors.grid, weight: 1 / WEIGHT });
  pen.scale(PICTURE_SCALE, PICTURE_SCALE);
  pen.fillStyle = colors.background; pen.fillRect(0, 0, PICTURE_WIDTH, layout.height);
  for (const db of view.ticks) { grid([left, y(db)], [right, y(db)]); text(db < 0 ? `−${-db}` : String(db), left - 9, y(db) + 5, { align: "right" }); }
  for (const { hz, label } of frequencyTicks(range, right - left)) {
    const at = x(hz); grid([at, top], [at, BOTTOM]);
    if (label) text(hz < 1000 ? String(hz) : `${hz / 1000}k`, at, BOTTOM + 22, { align: at > right - 14 ? "right" : at < left + 14 ? "left" : "center" });
  }
  pen.strokeStyle = colors.grid; pen.lineWidth = 1; pen.strokeRect(left, top, right - left, PLOT.height);
  text(unit, left, top - 12); text("Hz", right, top - 12, { align: "right" });
  pen.save(); pen.beginPath(); pen.rect(left, top, right - left, PLOT.height); pen.clip();
  for (const curve of [...picture.curves].reverse()) line(curve.points.map(([hz, db]) => [x(hz), y(db)] as const), curve.line);
  pen.restore();
  for (const { label, x: at, y: base } of layout.headings) text(label, at, base, { weight: 600 });
  for (const { row, name, details, sides, x: at, y: start } of layout.blocks) {
    const inner = at + RANK + SAMPLE + SAMPLE_GAP;
    let base = start + 19;
    text(String(row.rank), at, base, { weight: 600, size: NAME.size });
    sample(at + RANK, base - 6, row.samples[0].line);
    for (const part of name) { text(part, inner, base, { weight: 600, size: NAME.size, color: colors.text }); base += NAME.line; }
    base -= NAME.line - DETAIL.line;
    if (sides) {
      row.samples.forEach(({ line: style, label = "" }, i) => { const from = inner + i * 100; sample(from, base - 5, style); text(label, from + SAMPLE + 8, base); });
      base += DETAIL.line;
    }
    for (const part of details) { text(part, inner, base); base += DETAIL.line; }
  }
  layout.caption.lines.forEach((part, i) => text(part, EDGE, layout.caption.y + i * DETAIL.line));
  text(site, PICTURE_WIDTH - EDGE, layout.caption.y, { weight: 600, align: "right" });
}

/** A color as the Mono theme shows it. */
export function grey(hex: string) {
  const [red, green, blue] = [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16)), level = Math.round(.2126 * red + .7152 * green + .0722 * blue).toString(16).padStart(2, "0");
  return `#${level.repeat(3)}`;
}

/** The picture as a PNG, with the page's fonts. */
export async function pictureFile(picture: Picture): Promise<Blob> {
  // A weight the page has not used yet would otherwise be drawn in another font. Without the fonts, the next one in line is used.
  await Promise.all([400, 600].map(weight => document.fonts.load(`${weight} 18px ${picture.font}`))).catch(() => {});
  const canvas = document.createElement("canvas"), pen = canvas.getContext("2d");
  if (!pen) throw Error("no canvas");
  const layout = pictureLayout(pen, picture);
  // Setting the size clears the canvas and everything set on it.
  canvas.width = PICTURE_WIDTH * PICTURE_SCALE; canvas.height = layout.height * PICTURE_SCALE;
  drawPicture(pen, picture, layout);
  return new Promise((done, fail) => canvas.toBlob(blob => { if (blob) done(blob); else fail(Error("no image")); }, "image/png"));
}
