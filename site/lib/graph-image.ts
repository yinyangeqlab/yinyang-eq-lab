// The Graph Viewer's picture: the graph with a legend under it, for sharing. It has one size on every screen, so a phone
// saves the same picture as a wide monitor. This only draws: what the curves are and where they sit is decided by the page.
import type { Point } from "./curves";
import { frequencyTicks, graphHzAt, graphX, levelAt, type GraphView, type Span } from "./graph-view";

export type PictureLine = { color: string; dash?: string; /** The same pattern cut to end evenly in a legend sample. */ sample?: string; weight: number; faded?: boolean; /** Its shape in the Mono theme. */ mark?: number };
export type PictureRow = { name: string; /** One sample, or one for each side with its letter. */ samples: { line: PictureLine; label?: string }[]; /** Smaller lines under the name, such as who measured it or its EQ. */ details: string[] };
export type Picture = {
  /** Front first, as on the page. */ curves: { points: readonly Point[]; line: PictureLine; rank: number }[];
  view: GraphView; range: Span; unit: string;
  /** Rows are numbered from the front across all groups, so `rank` travels with them. */ groups: { label: string; rows: (PictureRow & { rank: number })[] }[];
  /** How the curves are lined up. */ caption: string; site: string;
  colors: { background: string; text: string; dim: string; grid: string }; font: string;
};
/** What is used of a canvas, so the drawing can be checked without a browser. */
export type Pen = Pick<CanvasRenderingContext2D, "beginPath" | "moveTo" | "lineTo" | "closePath" | "stroke" | "fill" | "fillRect" | "strokeRect" | "rect" | "clip" | "save" | "restore" | "fillText" | "measureText" | "setLineDash" | "scale"
  | "font" | "fillStyle" | "strokeStyle" | "lineWidth" | "lineJoin" | "globalAlpha" | "textAlign">;

export const PICTURE_WIDTH = 1000;
/** Pixels for each unit, so text stays sharp when the picture is enlarged. */
export const PICTURE_SCALE = 2;
/** How strongly a faded curve is drawn, here and on the page. */
export const FADED = .4;
type Spot = readonly [x: number, y: number];
const turned = (shape: readonly Spot[], degrees: number) => { const [cos, sin] = [Math.cos(degrees * Math.PI / 180), Math.sin(degrees * Math.PI / 180)]; return shape.map(([x, y]): Spot => [x * cos - y * sin, x * sin + y * cos]); };
const SQUARE: Spot[] = [[-.85, -.85], [.85, -.85], [.85, .85], [-.85, .85]], PLUS: Spot[] = [[-.4, -1.1], [.4, -1.1], [.4, -.4], [1.1, -.4], [1.1, .4], [.4, .4], [.4, 1.1], [-.4, 1.1], [-.4, .4], [-1.1, .4], [-1.1, -.4], [-.4, -.4]];
/** In Mono every line has one color, so lines of the same kind carry shapes: circle, square, triangle, diamond, cross and plus. */
const SHAPES: readonly (readonly Spot[])[] = [Array.from({ length: 20 }, (_, i): Spot => [Math.cos(i * Math.PI / 10), Math.sin(i * Math.PI / 10)]), SQUARE, [[0, -1.15], [1.1, .85], [-1.1, .85]], turned(SQUARE, 45), turned(PLUS, 45), PLUS];
/** After the six filled shapes come the same six as outlines. */
export const isHollow = (mark: number) => mark % (2 * SHAPES.length) >= SHAPES.length;
export const markShape = (mark: number, x: number, y: number, size: number) => SHAPES[mark % SHAPES.length].map(([dx, dy]): Spot => [x + dx * size, y + dy * size]);
const MARK_EVERY = 120;
/** Where a curve carries its shape. Each shape starts elsewhere, so lines on top of each other still show all of theirs. */
export function markPlaces(points: readonly Point[], mark: number, width: number, range: Span): Point[] {
  if (!points.length) return [];
  const from = Math.max(points[0][0], range[0]), to = Math.min(points[points.length - 1][0], range[1]), found: number[] = [];
  if (from > to) return [];
  for (let x = 10 + (mark % SHAPES.length) * 20 + (isHollow(mark) ? 10 : 0); x < width; x += MARK_EVERY) { const hz = graphHzAt(x / width, range); if (hz >= from && hz <= to) found.push(hz); }
  return (found.length ? found : [Math.sqrt(from * to)]).map(hz => [hz, levelAt(points, hz)]);
}

/** A row's number beside the end of its line. A row with a left and a right line has one number, between the two. */
export type LineTag = { rank: number; x: number; y: number; /** Where the line ends. */ end: Spot };
type Area = { x: (hz: number) => number; y: (db: number) => number; top: number; bottom: number };
export type TagSize = { width: number; height: number; gap: number };
export function lineTags(curves: readonly { rank?: number; points: readonly Point[] }[], range: Span, { x, y, top, bottom }: Area, { width, height, gap }: TagSize): LineTag[] {
  const inside = (value: number) => Math.min(bottom, Math.max(top, value));
  const tags = [...new Set(curves.map(({ rank }) => rank))].flatMap((rank): LineTag[] => {
    const lines = curves.filter(curve => curve.rank === rank).map(({ points }) => points).filter(points => points.length > 0 && points[0][0] <= range[1] && points[points.length - 1][0] >= range[0]);
    if (rank === undefined || !lines.length) return [];
    const hz = Math.min(range[1], ...lines.map(points => points[points.length - 1][0])), level = inside(y(lines.reduce((sum, points) => sum + levelAt(points, hz), 0) / lines.length));
    return [{ rank, x: x(hz) + gap, y: level, end: [x(hz), level] }];
  }).sort((a, b) => a.x - b.x);
  // Tags in the same column move up and down as little as they can, until none covers another.
  for (let start = 0, next = 1; start < tags.length; start = next++) {
    while (next < tags.length && tags[next].x - tags[next - 1].x < width) next++;
    const column = tags.slice(start, next).sort((a, b) => a.y - b.y || a.rank - b.rank), step = Math.min(height, (bottom - top) / column.length), blocks: { sum: number; count: number }[] = [];
    column.forEach((tag, i) => {
      let block = { sum: tag.y - i * step, count: 1 };
      for (let last = blocks.at(-1); last && last.sum / last.count > block.sum / block.count; last = blocks.at(-1)) { block = { sum: last.sum + block.sum, count: last.count + block.count }; blocks.pop(); }
      blocks.push(block);
    });
    const places = blocks.flatMap(({ sum, count }) => Array<number>(count).fill(Math.max(top + step / 2, Math.min(bottom - step * (column.length - .5), sum / count))));
    column.forEach((tag, i) => { tag.y = places[i] + i * step; });
  }
  return tags;
}

/** Shared pictures are often seen at the width of a phone, so the text is large for their size. */
const NAME = { size: 24, line: 31 }, DETAIL = { size: 20, line: 27 };
const TAG = { width: 30, height: 26, gap: 8 };
const EDGE = 32, PLOT = { left: EDGE + 52, right: PICTURE_WIDTH - EDGE - TAG.gap - TAG.width, top: 58, height: 520 }, BOTTOM = PLOT.top + PLOT.height;
const COLUMN_GAP = 40, RANK = 38, SAMPLE = 35, SAMPLE_GAP = 12, ROW_GAP = 14;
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
  let end = BOTTOM + 48;
  columns.forEach(({ label, rows }, i) => {
    const x = EDGE + i * (width + COLUMN_GAP);
    let y = BOTTOM + 76;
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
  const shapes = (places: readonly Spot[], { color, mark = 0, faded }: PictureLine) => {
    const hollow = isHollow(mark);
    pen.globalAlpha = faded ? FADED : 1; pen.lineJoin = "round"; pen.fillStyle = hollow ? colors.background : color;
    for (const [px, py] of places) {
      pen.beginPath(); markShape(mark, px, py, hollow ? 6 : 6.5).forEach(([sx, sy], i) => { if (i) pen.lineTo(sx, sy); else pen.moveTo(sx, sy); }); pen.closePath();
      // A filled shape has an edge in the background's color, which keeps it apart from the lines behind it.
      pen.strokeStyle = hollow ? color : colors.background; pen.lineWidth = hollow ? 2 : 3;
      if (hollow) { pen.fill(); pen.stroke(); } else { pen.stroke(); pen.fill(); }
    }
    pen.globalAlpha = 1;
  };
  const sample = (from: number, base: number, style: PictureLine) => { const marked = style.mark !== undefined, start = marked ? from + 7 : from; line([[start, base], [from + SAMPLE, base]], { ...style, dash: style.sample }); if (marked) shapes([[start, base]], style); };
  const grid = (from: readonly [number, number], to: readonly [number, number]) => line([from, to], { color: colors.grid, weight: 1 / WEIGHT });
  pen.scale(PICTURE_SCALE, PICTURE_SCALE);
  pen.fillStyle = colors.background; pen.fillRect(0, 0, PICTURE_WIDTH, layout.height);
  for (const db of view.ticks) { grid([left, y(db)], [right, y(db)]); text(db < 0 ? `−${-db}` : String(db), left - 9, y(db) + 7, { align: "right" }); }
  // The text is larger than on the page, so fewer frequencies are named.
  for (const { hz, label } of frequencyTicks(range, (right - left) * .75)) {
    const at = x(hz); grid([at, top], [at, BOTTOM]);
    if (label) text(hz < 1000 ? String(hz) : `${hz / 1000}k`, at, BOTTOM + 27, { align: at > right - 18 ? "right" : at < left + 18 ? "left" : "center" });
  }
  pen.strokeStyle = colors.grid; pen.lineWidth = 1; pen.strokeRect(left, top, right - left, PLOT.height);
  text(unit, left, top - 12); text("Hz", right, top - 12, { align: "right" });
  pen.save(); pen.beginPath(); pen.rect(left, top, right - left, PLOT.height); pen.clip();
  const backFirst = [...picture.curves].reverse();
  for (const curve of backFirst) line(curve.points.map(([hz, db]) => [x(hz), y(db)] as const), curve.line);
  for (const { points, line: style } of backFirst) if (style.mark !== undefined) shapes(markPlaces(points, style.mark, right - left, range).map(([hz, db]): Spot => [x(hz), y(db)]), style);
  pen.restore();
  for (const tag of lineTags(picture.curves, range, { x, y, top, bottom: BOTTOM }, TAG)) {
    const style = { ...picture.curves.find(({ rank }) => rank === tag.rank)!.line, dash: undefined, weight: 1.5 };
    line([tag.end, [tag.x, tag.y]], style);
    pen.fillStyle = colors.background; pen.fillRect(tag.x, tag.y - TAG.height / 2 + 1, TAG.width, TAG.height - 2);
    pen.strokeStyle = style.color; pen.lineWidth = 1.5; pen.globalAlpha = style.faded ? FADED : 1; pen.strokeRect(tag.x, tag.y - TAG.height / 2 + 1, TAG.width, TAG.height - 2); pen.globalAlpha = 1;
    text(String(tag.rank), tag.x + TAG.width / 2, tag.y + 7, { weight: 600, color: colors.text, align: "center" });
  }
  for (const { label, x: at, y: base } of layout.headings) text(label, at, base, { weight: 600 });
  for (const { row, name, details, sides, x: at, y: start } of layout.blocks) {
    const inner = at + RANK + SAMPLE + SAMPLE_GAP;
    let base = start + 24;
    text(String(row.rank), at, base, { weight: 600, size: NAME.size });
    sample(at + RANK, base - 8, row.samples[0].line);
    for (const part of name) { text(part, inner, base, { weight: 600, size: NAME.size, color: colors.text }); base += NAME.line; }
    base -= NAME.line - DETAIL.line;
    if (sides) {
      row.samples.forEach(({ line: style, label = "" }, i) => { const from = inner + i * 100; sample(from, base - 7, style); text(label, from + SAMPLE + 8, base); });
      base += DETAIL.line;
    }
    for (const part of details) { text(part, inner, base); base += DETAIL.line; }
  }
  layout.caption.lines.forEach((part, i) => text(part, EDGE, layout.caption.y + i * DETAIL.line));
  text(site, PICTURE_WIDTH - EDGE, layout.caption.y, { weight: 600, align: "right" });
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
