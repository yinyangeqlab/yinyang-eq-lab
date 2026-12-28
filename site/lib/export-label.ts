// The file name and the notes that say where a downloaded EQ, Channel Match or curve came from.
// They are added only to the file the listener keeps. Copies recorded for research stay without them, because they hold a local time.
import { fitSampleRate, fitterLabel, isLouderFit, sampleRateLabel, type FitterSettings } from "./fitter-settings";
import { readNameSettings, type NamePartId, type NameSettings } from "./export-name-settings";
import { isYinYangTarget } from "./target-labels";

export type ExportAbout = {
  headphones?: string;
  /** Who measured the headphones, when the catalog names them. */
  measuredBy?: string;
  target?: { id?: string; name: string; creator?: string };
  /** The part of the site that made it. */
  tool?: string;
};
type Fit = Partial<FitterSettings> & { filters?: readonly unknown[]; sampleRate?: number; engineVersion?: string; reducedBoost?: boolean };
export type ExportPart = "main" | "match" | "both" | "curve";
export type Label = ExportAbout & {
  part: ExportPart;
  fit?: Fit;
  sampleRate?: number;
  /** The app, device or kind of file, as it reads in the file name. */
  format?: string;
  /** What the file holds, when that is not clear from its part. */
  kind?: string;
  /** A curve of the headphones themselves. Other curves are targets. */
  measured?: boolean;
  /** For a file another file points to: its name leaves out the date and time. */
  fixedName?: boolean;
  /** Extra lines for the notes. */
  notes?: string[];
  /** False for settings the listener brought in from another file. */
  made?: boolean;
};

const SITE = "yinyangeq.com";
const PARTS = { main: "Main EQ", match: "Channel Match (evens out left and right)", both: "Main EQ and Channel Match" } as const;
const clean = (text: string) => text.replace(/\s+/g, " ").trim();
/** Buds and Buds+ are different headphones, so a plus that belongs to a name is spelled out. One that joins two words is not. */
const spellPlus = (text: string) => text.replace(/([\p{L}\p{N}])(\++)(?![\p{L}\p{N}+])/gu, (_all, letter: string, signs: string) => letter + "-Plus".repeat(signs.length))
  .replace(/\+(?=\s*(?:$|[^\p{L}\p{N}\s]))/gu, "-Plus");
/** One part of a file name: letters and numbers of any script, cut at a word where possible. */
export function namePart(text = "", max = 40) {
  const all = spellPlus(text.normalize("NFC")).replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  const letters = [...all];
  if (letters.length <= max) return all;
  const cut = letters.slice(0, max).join(""), word = cut.lastIndexOf("-");
  return (letters[max] !== "-" && word > max / 2 ? cut.slice(0, word) : cut).replace(/-+$/, "");
}
/** The parts the listener chose, in their order. The recommended ones start with what people search for. */
export function exportName(label: Label, extension: string, { order }: NameSettings = readNameSettings(), now = new Date()) {
  const { part, fit, format, made = true } = label;
  const bands = fit?.bands ?? fit?.filters?.length, time = localTime(now), match = part === "match", eq = !match && part !== "curve";
  const rate = fitSampleRate(fit?.sampleRate ? fit : { sampleRate: label.sampleRate });
  const build = (max: number) => {
    const values: Record<NamePartId, string | false | undefined> = {
      headphones: namePart(label.headphones, max), target: !match && namePart(label.target?.name, max),
      bands: eq && !!bands && `${bands}-band${fit?.reducedBoost ? "-Reduced-Boost" : ""}${isLouderFit(fit ?? {}) ? "-Louder" : ""}`,
      kind: label.kind ?? (match ? `${made ? "" : "Uploaded-"}Channel-Match` : part === "both" ? "with-Channel-Match" : ""),
      format, fitter: eq && !!fit?.method && !!fit.bands && namePart(fitterLabel(fit as FitterSettings).split(" · ")[0]),
      // A format that already names its rate does not say it twice.
      rate: part !== "curve" && !format?.includes("kHz") && `${rate / 1000}kHz`,
      date: !label.fixedName && time.slice(0, 10), time: !label.fixedName && time.slice(11, 16).replace(":", "-"), site: "yinyangeq",
    };
    return order.flatMap(row => row.on && values[row.id] || []).join("_") || (match ? "Channel-Match" : "EQ");
  };
  // Phones and computers refuse names over 255 bytes, which long names in some scripts can reach.
  let max = 40, name = build(max);
  while (new TextEncoder().encode(name).length > 200 && max > 8) name = build(max -= 4);
  return name + "." + extension;
}
const two = (value: number) => String(value).padStart(2, "0");
/** The listener's own date and time, with its offset, as in 2026-12-23 14:05 (UTC-08:00). */
export function localTime(date: Date) {
  const offset = -date.getTimezoneOffset(), size = Math.abs(offset);
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())} (UTC${offset < 0 ? "-" : "+"}${two(Math.floor(size / 60))}:${two(size % 60)})`;
}
/** Who made a target, when that is a person or company and not this site or a note about where it came from. */
export const targetCreator = ({ id, creator }: { id?: string; creator?: string }) => !isYinYangTarget(id) && creator && !/^(Reference|Your file|Imported in this browser)$/.test(creator) ? creator : undefined;
export function exportNotes({ headphones, measuredBy, target, tool, part, fit, sampleRate, notes = [], made = true, measured }: Label, now = new Date()) {
  const count = fit?.filters?.length;
  const contents = part === "curve" ? "" : ["Contains: " + PARTS[part],
    part !== "match" && (fit?.method && fit.bands ? fitterLabel(fit as FitterSettings) : count ? `${count} ${count === 1 ? "filter" : "filters"}` : ""),
    "for " + sampleRateLabel(fitSampleRate(fit?.sampleRate ? fit : { sampleRate })) + " audio"].filter(Boolean).join(", ");
  return [
    (made ? "Created on " : "Downloaded from ") + SITE + (tool ? " with " + tool : ""),
    headphones && "Headphones: " + headphones + (measuredBy ? `, measured by ${measuredBy}` : ""),
    part !== "match" && target && "Target: " + target.name + (isYinYangTarget(target.id) ? ", an original YinYang EQ target" : targetCreator(target) ? `, by ${target.creator}` : ""),
    contents,
    part === "curve" && !measured && "This is a target curve, the goal for the finished sound. Load it as a target, not as a headphone measurement. An EQ made for it is already part of it.",
    "Date: " + localTime(now),
    ...notes,
    (part === "main" || part === "both") && "The preamp leaves room for the boosts, so the EQ does not clip.",
  ].filter((line): line is string => !!line).map(clean);
}
/** EQ text with its notes on top. They take the place of the older one-line heading. */
export const noteEqText = (text: string, label: Label, now?: Date) =>
  exportNotes(label, now).map(line => "# " + line + "\n").join("") + text.replace(/^# Preference Tuning Lab .*\n/m, "");
/** Curve text with its notes as * lines, which REW and this site skip. */
export const noteCurveText = (text: string, label: Label, now?: Date) => exportNotes(label, now).map(line => "* " + line + "\n").join("") + text;

/** Only these formats are known to skip note lines. The others carry the details in the file name alone. */
const NOTED = new Set(["txt", "equalizerapo", "peace", "apomac", "easyeffects", "phone-eq"]);
const FORMATS: Record<string, string> = {
  txt: "Parametric-EQ", equalizerapo: "EqualizerAPO", peace: "EqualizerAPO", apomac: "APOMac", easyeffects: "EasyEffects",
  "easy-effects-json": "EasyEffects", soundsource: "SoundSource", "phone-eq": "PhoneEQ",
};
type EqFile = { filename: string; text: string; mime: "text/plain" | "application/json"; label?: string };
/** The listener's copy of an exported file. The file itself is left alone. */
export function labelEqFile<T extends EqFile>(file: T, label: Label & { destination: string }, now?: Date, settings?: NameSettings): T {
  const { destination } = label;
  const bank = /-qudelix-(5k(?:-plus)?)-(usr|spk)\.txt$/.exec(file.filename);
  const rate = fitSampleRate(label.fit?.sampleRate ? label.fit : { sampleRate: label.sampleRate });
  const device = bank ? `Qudelix-${bank[1] === "5k" ? "5K" : "5K-Plus"}` : FORMATS[destination];
  const format = NOTED.has(destination) || rate === fitSampleRate({}) ? device : `${device}_${rate / 1000}kHz`;
  const part: ExportPart = bank ? bank[2] === "usr" ? "main" : "match" : label.part;
  return {
    ...file, filename: exportName({ ...label, part, format, kind: bank ? bank[2].toUpperCase() : label.kind }, file.mime === "application/json" ? "json" : "txt", settings, now),
    text: NOTED.has(destination) ? noteEqText(file.text, label, now) : file.text,
  };
}
/** The name for a preset saved from the Companion app. The listener's own name for it comes first. */
export function companionFileName(name: string, model: string, part: "main" | "match", text: string, settings?: NameSettings, now?: Date) {
  const own = name.replace(/\.txt$/i, "");
  // A preset that came from one of this site's files already has a full name.
  if (/^[^\\/:*?"<>|]+_yinyangeq$/.test(own)) return own + ".txt";
  const filters = text.match(/^Filter \d+:\s*ON\b/gim) ?? [];
  return exportName({ headphones: own, part, fit: { filters }, kind: part === "main" ? "USR" : "SPK", format: `Qudelix-${namePart(model)}` }, "txt", settings, now);
}
/** A WAV with its notes in a standard comment block after the sound, where players and convolvers skip it. */
export function noteWav(wav: ArrayBuffer, label: Label, now?: Date): ArrayBuffer {
  const text = new TextEncoder().encode(exportNotes(label, now).join("\n") + "\0");
  const size = text.length + text.length % 2, start = wav.byteLength;
  const bytes = new Uint8Array(start + 20 + size), view = new DataView(bytes.buffer);
  bytes.set(new Uint8Array(wav));
  const word = (offset: number, value: string) => [...value].forEach((letter, i) => { bytes[offset + i] = letter.charCodeAt(0); });
  word(start, "LIST"); view.setUint32(start + 4, 12 + size, true); word(start + 8, "INFOICMT"); view.setUint32(start + 16, text.length, true);
  bytes.set(text, start + 20); view.setUint32(4, bytes.length - 8, true);
  return bytes.buffer;
}
/** Who measured a catalog headphone, from the note its import leaves. */
export const measuredBy = (measurement?: { origin?: string; notes?: string } | null) =>
  measurement?.origin === "imported" ? measurement.notes?.match(/^Imported from (.+?)\.?$/)?.[1].slice(0, 200) : undefined;
