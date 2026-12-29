import { isPresetQ, MAX_PRESET_Q, MIN_PRESET_Q, readEqLines } from "./peq-preset";
import type { LibraryEq } from "./music-library-eq";
import { PLAY_CEILING_DB } from "./song-peaks";

/** Private preset comparisons have no server or browser-storage representation. */
export type EqFilter = { type: "PK" | "LSC" | "HSC"; hz: number; gain: number; q: number };
export type EqChannel = { preampDb: number; filters: EqFilter[] };
export type EqPreset = { name: string; channels: [EqChannel, EqChannel] };
export const MIN_BLIND_EQ_PREAMP = -60;
export const MAX_BLIND_EQ_PREAMP = 40;
export const MAX_BLIND_EQ_FILTERS = 40;

export function validateEqPreset(preset: EqPreset): EqPreset {
  if (!preset.name.trim() || preset.name.length > 100) throw Error("Give this preset a name of 1–100 characters.");
  if (preset.channels.length !== 2) throw Error("A preset needs Left and Right channels.");
  for (const channel of preset.channels) {
    if (!Number.isFinite(channel.preampDb) || channel.preampDb < MIN_BLIND_EQ_PREAMP || channel.preampDb > MAX_BLIND_EQ_PREAMP) {
      throw Error("Preamp must be between −60 and +40 dB.");
    }
    if (channel.filters.length > MAX_BLIND_EQ_FILTERS) throw Error(`Use at most ${MAX_BLIND_EQ_FILTERS} enabled filters per channel.`);
    for (const filter of channel.filters) {
      if (!["PK", "LSC", "HSC"].includes(filter.type) || !Number.isFinite(filter.hz) || filter.hz < 10 || filter.hz > 24000 ||
        !Number.isFinite(filter.gain) || Math.abs(filter.gain) > 30 || !isPresetQ(filter.q)) {
        throw Error(`Each filter needs 10–24,000 Hz, −30 to +30 dB gain and Q ${MIN_PRESET_Q}–${MAX_PRESET_Q}.`);
      }
    }
  }
  return structuredClone(preset);
}

export const BLIND_EQ_COMPARE_PATH = "/eq-compare";

export function blindEqHref(...savedIds: string[]) {
  if (savedIds.length === 0) return BLIND_EQ_COMPARE_PATH;
  return BLIND_EQ_COMPARE_PATH + "#" + new URLSearchParams(savedIds.map(id => ["saved-eq", id]));
}

/** Saved EQs store one filter chain for both channels. Headphone correction is separate. */
export function savedEqToBlindPreset(eq: LibraryEq): EqPreset {
  const channel = {
    preampDb: eq.preamp,
    filters: eq.filters.map(filter => ({ ...filter, type: filter.type ?? "PK" as const })),
  };
  return validateEqPreset({
    name: eq.name.trim() || "Unnamed saved EQ",
    channels: [channel, { ...channel, filters: channel.filters.map(filter => ({ ...filter })) }],
  });
}

/** Validate before names are hidden; the context rate, not the file rate, sets Nyquist. */
export function validateEqSampleRate(presets: readonly EqPreset[], sampleRate: number) {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) throw Error("The playback sample rate is unavailable. Try starting again.");
  presets.forEach((preset, p) => preset.channels.forEach((channel, c) => channel.filters.forEach((filter, f) => {
    if (filter.hz >= sampleRate / 2) throw Error(`Preset ${p + 1}, ${c === 0 ? "Left" : "Right"} filter ${f + 1}: ${filter.hz} Hz must be below this device’s playback limit (${sampleRate / 2} Hz). Edit the filter before starting.`);
  })));
}

/** Equalizer APO / Peace parametric TXT, plus the supported CH: 0 / CH: 1 dialect.
 * Fail closed on signal-processing commands that cannot be reproduced here.
 */
export function parseEqPresetText(text: string, name: string): EqPreset {
  if (text.length > 200_000) throw Error("Choose an EQ TXT file under 200 KB.");
  const channels: [EqChannel, EqChannel] = [{ preampDb: 0, filters: [] }, { preampDb: 0, filters: [] }];
  const rows = readEqLines(text), qudelix = rows.some(row => /^CH:/i.test(row.text));
  let selected: number[] = qudelix ? [] : [0, 1];
  const seen = new Set<number>();
  let commands = 0;
  for (const row of rows) {
    const refusal = (detail: string) => Error(`Line ${row.line}: ${detail}`);
    if (row.kind === "type") continue;
    if (row.kind === "channel") {
      if (row.layout === "CH") seen.add(row.sides[0]);
      else if (qudelix) throw refusal("Do not mix CH and Channel formats.");
      selected = row.sides; continue;
    }
    if (!selected.length) throw refusal("Start with CH: 0 or CH: 1.");
    if (row.kind === "other") throw refusal("Unsupported EQ setting. Use a parametric TXT export with PK, LS/LSC or HS/HSC filters and Q, or enter the filters manually. GraphicEQ, convolution, includes, slope/BW modifiers and native .peace files are not supported.");
    if (row.kind === "preamp") for (const channel of selected) channels[channel].preampDb += row.db;
    if (row.kind === "filter") {
      if (row.type === "PK" && row.q === undefined) throw refusal("Peak filters need a Q value.");
      const { type, hz, gain, q = Math.SQRT1_2 } = row;
      for (const channel of selected) channels[channel].filters.push({ type, hz, gain, q });
    }
    commands++;
  }
  if (qudelix && seen.size !== 2) throw Error("A channel-specific export must contain both CH: 0 and CH: 1.");
  if (!commands) throw Error("No EQ settings found. Upload a parametric TXT export or use manual entry.");
  return validateEqPreset({ name, channels });
}

/** RBJ biquads, with explicit shelf Q (Web Audio's shelf nodes ignore Q). */
export function eqCoefficients(filter: EqFilter, sampleRate: number) {
  if (filter.hz >= sampleRate / 2) throw Error("These presets cannot be prepared at this device’s playback rate. Return to setup to review them; no choice was saved.");
  const omega = 2 * Math.PI * filter.hz / sampleRate, c = Math.cos(omega);
  const alpha = Math.sin(omega) / (2 * filter.q), A = 10 ** (filter.gain / 40), root = Math.sqrt(A);
  let b: number[], a: number[];
  if (filter.type === "PK") {
    b = [1 + alpha * A, -2 * c, 1 - alpha * A]; a = [1 + alpha / A, -2 * c, 1 - alpha / A];
  } else if (filter.type === "LSC") {
    b = [A * ((A + 1) - (A - 1) * c + 2 * root * alpha), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - 2 * root * alpha)];
    a = [(A + 1) + (A - 1) * c + 2 * root * alpha, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - 2 * root * alpha];
  } else {
    b = [A * ((A + 1) + (A - 1) * c + 2 * root * alpha), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - 2 * root * alpha)];
    a = [(A + 1) - (A - 1) * c + 2 * root * alpha, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - 2 * root * alpha];
  }
  return { feedforward: b.map(value => value / a[0]), feedback: a.map(value => value / a[0]) };
}

/** The same gain on L/R preserves the preset's channel balance. Match how loud each rendered passage is, then raise or
 * lower both variants together until the higher peak reaches the ceiling. When more is played than was rendered,
 * `songPeaks` estimates each variant's peak in the whole song (or null while unknown, which never raises them).
 * An estimate can miss a narrow boost. Never let it replace a higher peak we actually measured. */
export function comparisonGains(stats: [{ level: number; peak: number }, { level: number; peak: number }], match: boolean, songPeaks?: readonly [number, number] | null): [number, number] {
  if (stats.some(s => !Number.isFinite(s.level) || !Number.isFinite(s.peak))) throw Error("This preset produced invalid audio.");
  if (stats.some(s => s.level < 1e-7)) throw Error("This passage is silent or too quiet to compare. Choose another passage.");
  const target = Math.min(stats[0].level, stats[1].level);
  const gain = stats.map(s => match ? target / s.level : 1);
  const peak = Math.max(...stats.map((s, i) => Math.max(s.peak, songPeaks?.[i] ?? 0) * gain[i]));
  if (!Number.isFinite(peak)) throw Error("This preset produced invalid audio.");
  const level = 10 ** (PLAY_CEILING_DB / 20) / Math.max(peak, 1e-9), common = songPeaks === null ? Math.min(1, level) : level;
  return [gain[0] * common, gain[1] * common];
}
