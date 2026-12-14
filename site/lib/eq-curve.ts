import { presetFilterResponse, type PresetFilter } from "./peq-preset";

export const EQ_CURVE_LOW_HZ = 20;
export const EQ_CURVE_HIGH_HZ = 20000;
const STEPS = 240, RATE = 48000;

type CurveChannel = { filters: PresetFilter[] };
type CurvePreset = { channels: [CurveChannel, CurveChannel] };
export type EqCurvePoint = [hz: number, db: number];

/** Position of a frequency on the log axis, from 0 (20 Hz) to 1 (20 kHz). */
export function eqCurveX(hz: number) {
  return Math.log(hz / EQ_CURVE_LOW_HZ) / Math.log(EQ_CURVE_HIGH_HZ / EQ_CURVE_LOW_HZ);
}

/** Summed filter gain for one channel. The preamp is left out: it moves the whole line without changing its
 * shape, and loudness matching removes it during a comparison. Filter centres are sampled so a narrow peak
 * keeps its full height. */
export function eqCurvePoints(preset: CurvePreset, channel: 0 | 1): EqCurvePoint[] {
  const filters = preset.channels[channel].filters;
  const frequencies = new Set<number>();
  for (let i = 0; i <= STEPS; i++) frequencies.add(EQ_CURVE_LOW_HZ * (EQ_CURVE_HIGH_HZ / EQ_CURVE_LOW_HZ) ** (i / STEPS));
  for (const filter of filters) if (filter.hz >= EQ_CURVE_LOW_HZ && filter.hz <= EQ_CURVE_HIGH_HZ) frequencies.add(filter.hz);
  return [...frequencies].sort((a, b) => a - b)
    .map(hz => [hz, filters.reduce((sum, filter) => sum + presetFilterResponse(hz, filter, RATE), 0)]);
}

/** True when Left and Right would draw visibly different lines. */
export function eqCurveChannelsDiffer(preset: CurvePreset) {
  const left = eqCurvePoints(preset, 0), right = eqCurvePoints(preset, 1);
  return left.length !== right.length || left.some(([hz, db], index) => hz !== right[index][0] || Math.abs(db - right[index][1]) > .05);
}

/** One vertical scale for both sides, so A and B can be compared by eye: ±12 dB, growing in 6 dB steps to ±30 dB. */
export function eqCurveSpan(presets: readonly (CurvePreset | null | undefined)[]) {
  let peak = 0;
  for (const preset of presets) {
    if (!preset) continue;
    for (const channel of [0, 1] as const) for (const [, db] of eqCurvePoints(preset, channel)) peak = Math.max(peak, Math.abs(db));
  }
  return Math.min(30, Math.max(12, Math.ceil(peak / 6) * 6));
}
