export type FitBands = 5 | 10 | 15 | 20 | 30;
export const FIT_METHODS = ["standard", "precise", "peqdb", "peqdb-smoothed"] as const;
/** PEQdB's own published STANDARD and PRECISE configurations, including its free overall level. */
export const PEQDB_STUDIO_METHODS = ["peqdb-standard", "peqdb-precise"] as const;
/** The PEQdB band counts offered for listening comparisons. */
export const PEQDB_COMPARISON_BANDS = [5, 10, 15, 20] as const;
export type PeqdbComparisonBands = typeof PEQDB_COMPARISON_BANDS[number];
export type PeqdbStudioMethod = typeof PEQDB_STUDIO_METHODS[number];
export type FitterMethod = typeof FIT_METHODS[number] | PeqdbStudioMethod | "joint";
export const isPeqdbStudioMethod = (method: unknown): method is PeqdbStudioMethod => PEQDB_STUDIO_METHODS.includes(method as PeqdbStudioMethod);
export const isPeqdbMethod = (method: unknown) => method === "peqdb" || method === "peqdb-smoothed" || isPeqdbStudioMethod(method);
/** These fitters leave the overall level free, so a constant offset is neither a fit error nor a loudness choice. */
export const hasFreeLevel = (fit: { engine?: string; method?: unknown; bands?: number }) =>
  fit.engine === "joint" || fit.engine === "legacy" && fit.bands === 5 || fit.engine === "peqdb" && isPeqdbStudioMethod(fit.method);
/** The website generates All-Band Fit and PEQdB's configurations. FIT_METHODS keeps the earlier methods and fixed-reference variants for past records and the companion app. */
export const WEB_FIT_METHODS = PEQDB_STUDIO_METHODS;
/** The website no longer offers these. Saved EQs, past votes and the PEQdB backup still use them. */
const RETIRED_FIT_METHODS: readonly unknown[] = ["standard", "precise"];
export const isRetiredMethod = (method: unknown) => RETIRED_FIT_METHODS.includes(method);
export type FitterSettings = { method: FitterMethod; bands: FitBands };
export const FITTER_STORAGE = "yinyang-default-fitter-v1";
export const FIT_BANDS = [5, 10, 15, 20, 30] as const;
/** Installed companion apps download their fitter from this site, so it keeps the band limits those apps were made for. */
export const COMPANION_FIT_BANDS = [10, 15, 20, 30] as const;
/** Sample rates an exported EQ can be fitted for. A digital filter changes shape near the top treble at another rate. */
export const EQ_SAMPLE_RATES = [44_100, 48_000, 96_000] as const;
export type EqSampleRate = typeof EQ_SAMPLE_RATES[number];
export const DEFAULT_EQ_SAMPLE_RATE = 48_000;
export const isEqSampleRate = (value: unknown): value is EqSampleRate => EQ_SAMPLE_RATES.includes(value as EqSampleRate);
/** The rate a fit was made for. Fits saved before the rate was recorded were made for 48 kHz. */
export const fitSampleRate = (value?: { sampleRate?: unknown }) => {
  const rate = value?.sampleRate;
  return typeof rate === "number" && rate >= 44_100 && rate <= 192_000 ? rate : DEFAULT_EQ_SAMPLE_RATE;
};
export const sampleRateLabel = (rate: number) => `${rate / 1000} kHz`;
/** Files for 48 kHz keep the names and contents they have always had. */
export const sampleRateSuffix = (rate: number) => rate === DEFAULT_EQ_SAMPLE_RATE ? "" : `-${rate / 1000}khz`;
export const sampleRateNote = (rate: number) => rate === DEFAULT_EQ_SAMPLE_RATE ? "" : `# Fitted for ${sampleRateLabel(rate)}\n`;
export const JOINT_FITTER = { method: "joint", bands: 20 } as const;
export const JOINT_FITTER_VERSION = "yinyang-joint-fit-v1";
/** Headroom mode changes the filters, so its fits and votes are recorded apart from full mode's. */
export const HEADROOM_FITTER_VERSION = "yinyang-joint-headroom-v1";
export const jointFitterVersion = (bands: FitBands, headroom = false) => {
  if (bands === JOINT_FITTER.bands) return headroom ? HEADROOM_FITTER_VERSION : JOINT_FITTER_VERSION;
  return `yinyang-joint-${headroom ? "headroom" : "fit"}-${bands === 5 ? "five-band" : "band-limits"}-v1`;
};
export const isHeadroomFit = (fit: { engineVersion?: string }) => !!fit.engineVersion?.startsWith("yinyang-joint-headroom-");
export const WEB_FIT_CANDIDATE_COUNT = (WEB_FIT_METHODS.length + 1) * FIT_BANDS.length;
/** Results saved before the earlier methods were retired hold five fitters at five band limits. */
export const MAX_SAVED_FIT_COUNT = 25;
export const MAIN_FITTER_COHORT = "standard:10:legacy:yinyang-standard-close@listening-fitter-v1";
export const JOINT_FITTER_COHORT = `joint:20:joint:${JOINT_FITTER_VERSION}`;
/** Both All-Band Fit modes count in the rankings: each pair shares one mode and one treble limit, and is matched for level. */
export const isJointCohort = (key: string) => key === JOINT_FITTER_COHORT || key === `joint:20:joint:${HEADROOM_FITTER_VERSION}`;
export type FitProvenance = { method?: FitterMethod; bands: number; filterCount?: number; engine: string; engineVersion: string; sampleRate: number; rms: number; preamp: number };

export function cleanFitMetadata(value: unknown): FitProvenance[] {
  if (value === undefined || Array.isArray(value) && !value.length) return [];
  if (!Array.isArray(value) || value.length !== 2) throw Error("Two matching EQ fit records are required.");
  const clean = value.map((v: Record<string, unknown>) => {
    if (!v || typeof v !== "object" || !["legacy", "peqdb", "joint"].includes(String(v.engine)) || typeof v.engineVersion !== "string" || !v.engineVersion.length || v.engineVersion.length > 160 || ![v.bands, v.rms, v.preamp, v.sampleRate].every(n => typeof n === "number" && Number.isFinite(n)) || Number(v.bands) < 1 || Number(v.bands) > 30 || Number(v.rms) < 0 || Number(v.preamp) > 0 || Number(v.sampleRate) < 3000 || Number(v.sampleRate) > 768000 || v.method !== undefined && !validFitter(v)) throw Error("Invalid EQ fitter provenance.");
    if (v.filterCount !== undefined && (!Number.isInteger(v.filterCount) || Number(v.filterCount) < 1 || Number(v.filterCount) > Number(v.bands))) throw Error("Invalid EQ filter count.");
    if ((v.method === "joint" || v.engine === "joint") && !isJointFit(v as FitProvenance)) throw Error("Invalid Joint Fit provenance.");
    return { engine: v.engine, engineVersion: v.engineVersion, bands: v.bands, rms: v.rms, preamp: v.preamp, sampleRate: v.sampleRate, ...(v.method ? { method: v.method, filterCount: v.filterCount } : {}) } as FitProvenance;
  });
  if (clean.some(f => f.method !== clean[0].method || f.engine !== clean[0].engine || f.engineVersion !== clean[0].engineVersion || f.sampleRate !== clean[0].sampleRate || f.method && f.bands !== clean[0].bands)) throw Error("Both sides must use the same fitter configuration.");
  return clean;
}
export function validFitter(value: unknown): value is FitterSettings {
  if (!value || typeof value !== "object") return false;
  const v = value as FitterSettings;
  return FIT_BANDS.includes(v.bands) && (v.method === "joint" || isPeqdbStudioMethod(v.method) || FIT_METHODS.includes(v.method));
}
export const validExportFitter = validFitter;

export const fitterStorage = (scope: "tuning" | "listening") => scope === "tuning" ? "yinyang-tuning-fitter-v1" : FITTER_STORAGE;
export function readDefaultFitter(scope: "tuning" | "listening" = "listening"): FitterSettings {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(fitterStorage(scope)) || "null");
    // A default saved with a retired method moves to All-Band Fit and keeps its band limit.
    if (validFitter(value) && isRetiredMethod(value.method)) return { ...JOINT_FITTER, bands: value.bands };
    if (validFitter(value) && (scope === "tuning" || !isPeqdbStudioMethod(value.method))) return value;
  } catch {}
  return { ...JOINT_FITTER };
}
export const fitterNames: Record<FitterMethod, string> = {
  standard: "Preset Frequencies",
  precise: "Sequential Fit",
  // PEQdB's published AutoEQ code run with this site's settings. PEQdB's own modes are Standard and Precise below.
  peqdb: "YinYang-tuned PEQdB (unsmoothed)",
  "peqdb-smoothed": "YinYang-tuned PEQdB (smoothed)",
  "peqdb-standard": "PEQdB Standard",
  "peqdb-precise": "PEQdB Precise",
  joint: "All-Band Fit",
};
/** The fitter's name, with All-Band Fit's headroom mode when a fit used it. */
export const fitterName = (fit: { method: FitterMethod; engineVersion?: string }) => fitterNames[fit.method] + (isHeadroomFit(fit) ? " (headroom mode)" : "");
export const fitterLabel = (settings: FitterSettings & { engineVersion?: string }) => `${fitterName(settings)} · ${settings.bands} bands`;

/** Missing historical provenance must never be inferred as today's default. */
export function fitterCohort(context: string | null | undefined): { key: string; label: string } {
  try {
    const parsed = JSON.parse(context || "{}");
    const fits = parsed.eqFits;
    if (!Array.isArray(fits) || fits.length !== 2) return { key: "historical", label: "Earlier results · fitter unrecorded" };
    const [a, b] = fits as (FitProvenance & FitterSettings)[];
    if (!validFitter(a) || !validFitter(b) || a.method !== b.method || a.bands !== b.bands || a.engine !== b.engine || a.engineVersion !== b.engineVersion || typeof a.engineVersion !== "string" || !["legacy", "peqdb", "joint"].includes(a.engine)) return { key: "historical", label: "Earlier results · fitter unrecorded" };
    if ((a.method === "joint" || a.engine === "joint") && !isJointFitPair([a, b])) return { key: "historical", label: "Earlier results · fitter unrecorded" };
    return { key: `${a.method}:${a.bands}:${a.engine}:${a.engineVersion}`, label: `${fitterLabel(a)}${isPeqdbMethod(a.method) && a.engine !== "peqdb" ? " · fallback" : ""}` };
  } catch { return { key: "historical", label: "Earlier results · fitter unrecorded" }; }
}
function isJointFit(fit: FitProvenance) {
  return fit.method === JOINT_FITTER.method && fit.bands === JOINT_FITTER.bands &&
    fit.engine === "joint" && (fit.engineVersion === JOINT_FITTER_VERSION || fit.engineVersion === HEADROOM_FITTER_VERSION) && fit.filterCount === JOINT_FITTER.bands &&
    fit.sampleRate >= 44_100 && fit.sampleRate <= 192_000;
}

export function isJointFitPair(fits: FitProvenance[]) {
  return fits.length === 2 && fits[0].sampleRate === fits[1].sampleRate && fits[0].engineVersion === fits[1].engineVersion && fits.every(isJointFit);
}
