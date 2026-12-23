// Fit EQ for the Graph Viewer: the site's All-Band Fit from one curve on the graph to another. Uses the request, scoring
// and EQ file that Quick AutoEQ uses, so the same curves give the same EQ on both pages.
import { fitAutoEqAsync } from "./autoeq-client";
import type { Point } from "./curves";
import { DEFAULT_EQ_SAMPLE_RATE, JOINT_FITTER, type FitBands } from "./fitter-settings";
import { cleanCurve, GRAPH_HIGH_HZ, GRAPH_LOW_HZ, levelAt } from "./graph-view";
import { scoringTarget } from "./headroom-mode";
import type { PresetFilter } from "./peq-preset";
import { buildPlatformEq } from "./platform-eq-export";
import { levelMatchedExportFit, type FinalizedVariant } from "./preference-finalize";

export type GraphFit = {
  bands: FitBands; filters: PresetFilter[]; variant: FinalizedVariant; headphones: string; goal: string;
  /** Typical distance from the target in dB, without and with the EQ. */
  before: number; after: number;
  /** The treble boost limit in dB when headroom mode was used. */
  limit: number | null;
  /** The frequencies both curves cover, when that is not nearly everything. */
  covers: readonly [from: number, to: number] | null;
};

/** What the fitter accepts: up to 20,000 points within ±200 dB. */
const MAX_POINTS = 20_000, MAX_LEVEL_DB = 200;
/** Three octaves. With less in common there is nothing useful to match. */
const MIN_SHARED_RATIO = 8;

function fitterCurve(points: readonly Point[], from: number, to: number): Point[] {
  const inside = points.filter(([hz]) => hz > from && hz < to);
  const frequencies = inside.length + 2 > MAX_POINTS ? Array.from({ length: 2000 }, (_, i) => from * (to / from) ** (i / 1999)).slice(1, -1) : inside.map(([hz]) => hz);
  const curve = [from, ...frequencies, to].map((hz): Point => [hz, levelAt(points, hz)]);
  if (curve.every(([, db]) => Math.abs(db) <= MAX_LEVEL_DB)) return curve;
  // The recorded level does not matter to a fit, only the shape.
  const level = levelAt(points, 1000), moved = curve.map(([hz, db]): Point => [hz, db - level]);
  if (moved.some(([, db]) => Math.abs(db) > MAX_LEVEL_DB)) throw Error("One of these curves is too extreme to fit an EQ to.");
  return moved;
}

/**
 * Both curves over the range they share. The fitter carries a curve's last level on past its ends, so cutting both at the
 * same place keeps the correction level there. Otherwise it would boost or cut where nothing was measured.
 */
export function fitCurves(headphone: readonly Point[], goal: readonly Point[]) {
  const a = cleanCurve(headphone), b = cleanCurve(goal);
  if (a.length < 2 || b.length < 2) throw Error("Choose two curves to fit an EQ.");
  const from = Math.max(a[0][0], b[0][0]), to = Math.min(a[a.length - 1][0], b[b.length - 1][0]);
  if (!(to / from >= MIN_SHARED_RATIO)) throw Error("These curves don’t share enough of the frequency range to fit an EQ.");
  const covers = from > GRAPH_LOW_HZ * 1.5 || to < GRAPH_HIGH_HZ / 1.5 ? [from, to] as const : null;
  return { raw: fitterCurve(a, from, to), target: fitterCurve(b, from, to), covers };
}

export async function fitGraphEq({ headphone, goal, bands, names, signal, run = fitAutoEqAsync }: { headphone: readonly Point[]; goal: readonly Point[]; bands: FitBands; names: { headphones: string; goal: string }; signal?: AbortSignal; run?: typeof fitAutoEqAsync }): Promise<GraphFit> {
  const { raw, target, covers } = fitCurves(headphone, goal), rate = DEFAULT_EQ_SAMPLE_RATE;
  const [fit] = await run({ raw, targets: [target], kind: "export", method: JOINT_FITTER.method, bands, sampleRate: rate }, signal);
  const scored = scoringTarget([fit], raw, target), distance = (filters: typeof fit.filters) => levelMatchedExportFit(raw, scored.points, filters, rate).rms;
  return { ...names, bands, covers, limit: scored.limit, before: distance([]), after: distance(fit.filters),
    filters: fit.filters.map(filter => ({ type: filter.type ?? "PK", hz: filter.hz, gain: filter.gain, q: filter.q })),
    variant: { ...fit, bands, method: JOINT_FITTER.method, priority: "close" } };
}

const fileName = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "curve";

/** The parametric EQ TXT that Quick AutoEQ gives for this fit, with its preamp. */
export function graphFitFile(fit: GraphFit) {
  const { files } = buildPlatformEq({ contents: "main", destination: "txt", model: "5k", fit: fit.variant, mainLimit: fit.bands }, `${fileName(fit.headphones)}-to-${fileName(fit.goal)}-${fit.bands}-band-eq`);
  return files[0];
}
