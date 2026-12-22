"use client";

import { useEffect, useRef, useState } from "react";
import { DEFAULT_EQ_SAMPLE_RATE, FIT_BANDS, WEB_FIT_CANDIDATE_COUNT, isEqSampleRate, validExportFitter, type EqSampleRate } from "./fitter-settings";
import { MAX_CHANNEL_MATCH_BANDS } from "./channel-match-export";
import type { FinalizedVariant } from "./preference-finalize";

type ResultsScope = "tuning" | "shootout" | "personal";
type GeneratedResults = { key: string; variants: FinalizedVariant[]; saved: boolean };

function readVariants(value: unknown): value is FinalizedVariant[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > WEB_FIT_CANDIDATE_COUNT) return false;
  return value.every((fit: FinalizedVariant) => fit && validExportFitter(fit) && fit.priority === "close" &&
    (fit.sampleRate === undefined || isEqSampleRate(fit.sampleRate)) &&
    (fit.engine === "legacy" || fit.engine === "peqdb" || fit.engine === "joint") &&
    Number.isFinite(fit.rms) && fit.rms >= 0 &&
    Number.isFinite(fit.peakBoost) && fit.peakBoost >= 0 &&
    Number.isFinite(fit.preamp) && fit.preamp <= 0 &&
    Array.isArray(fit.filters) && fit.filters.length >= 1 && fit.filters.length <= fit.bands &&
    fit.filters.every((filter: FinalizedVariant["filters"][number]) => filter &&
      ["PK", "LSC", "HSC"].includes(filter.type ?? "PK") &&
      Number.isFinite(filter.hz) && filter.hz >= 20 && filter.hz <= 20000 &&
      Number.isFinite(filter.gain) && Math.abs(filter.gain) <= 24 &&
      Number.isFinite(filter.q) && filter.q >= .1 && filter.q <= 20));
}

export function useGeneratedEqResults(scope: ResultsScope, inputKey: string, priorInputKey?: string) {
  const storageKey = `yinyang-generated-eq-results-v1:${scope}`;
  const [result, setResult] = useState<GeneratedResults | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusPending = useRef(false);
  useEffect(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      if (!stored) return;
      const { key, variants } = JSON.parse(stored);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Restore a browser-only result after hydration.
      if (typeof key === "string" && readVariants(variants)) setResult({ key, variants, saved: true });
    } catch { /* A fresh calculation is available if the browser cache is unreadable. */ }
  }, [storageKey]);

  const current = result && (result.key === inputKey ||
    result.key === priorInputKey && result.variants.every(fit => fit.method !== "peqdb-smoothed")) ? result : null;
  useEffect(() => {
    if (!current || !focusPending.current || !heading.current) return;
    focusPending.current = false;
    heading.current.focus();
  }, [current]);

  function save(variants: FinalizedVariant[]) {
    let saved = false;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ key: inputKey, variants }));
      saved = true;
    } catch { /* Results remain available on the current page. */ }
    focusPending.current = true;
    setResult({ key: inputKey, variants, saved });
  }

  function clear() {
    focusPending.current = false;
    setResult(null);
    try { localStorage.removeItem(storageKey); } catch { /* The in-memory results are cleared. */ }
  }

  return { result, current, heading, save, clear };
}

export const MAX_MAIN_EQ_BANDS = Math.max(...FIT_BANDS);
export type EqDeviceLimits = { mainBands: number; channelBands: number };
/** Channel Match is fitted at whatever limit is chosen, so the choices are the limits real playback stages have: both Qudelix models and software EQ. */
export const CHANNEL_MATCH_BAND_OPTIONS = [10, 20, MAX_CHANNEL_MATCH_BANDS] as const;
const DEVICE_LIMITS_KEY = "yinyang-eq-device-limits-v1";
const defaultDeviceLimits: EqDeviceLimits = { mainBands: 20, channelBands: 10 };

// Only the generic fallback object is automatic. A saved 20/10 choice is still an explicit cap.
const automaticPlusLimits: EqDeviceLimits = { mainBands: MAX_MAIN_EQ_BANDS, channelBands: 20 };
export function quickPlusLimits(limits: EqDeviceLimits) {
  return limits === defaultDeviceLimits ? automaticPlusLimits : limits;
}

export function readEqDeviceLimits(): EqDeviceLimits {
  try {
    const limits: EqDeviceLimits = JSON.parse(localStorage.getItem(DEVICE_LIMITS_KEY) || "null");
    if (limits && Number.isInteger(limits.mainBands) && limits.mainBands >= 1 && limits.mainBands <= MAX_MAIN_EQ_BANDS &&
      Number.isInteger(limits.channelBands) &&
      limits.channelBands >= 0 && limits.channelBands <= MAX_CHANNEL_MATCH_BANDS) {
      // Both limits are now short lists. An older in-between choice moves down to the nearest option.
      const mainBands = FIT_BANDS.findLast(bands => bands <= limits.mainBands) ?? FIT_BANDS[0];
      const channelBands = limits.channelBands && (CHANNEL_MATCH_BAND_OPTIONS.findLast(bands => bands <= limits.channelBands) ?? CHANNEL_MATCH_BAND_OPTIONS[0]);
      return mainBands === limits.mainBands && channelBands === limits.channelBands ? limits : { mainBands, channelBands };
    }
  } catch { /* Use device-independent defaults if browser storage is unavailable. */ }
  return defaultDeviceLimits;
}

export function useEqDeviceLimits() {
  const [limits, setLimits] = useState(defaultDeviceLimits);
  useEffect(() => {
    const refresh = () => setLimits(readEqDeviceLimits());
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener(DEVICE_LIMITS_KEY, refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener(DEVICE_LIMITS_KEY, refresh);
    };
  }, []);
  function changeLimits(next: EqDeviceLimits) {
    setLimits(next);
    try {
      localStorage.setItem(DEVICE_LIMITS_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(DEVICE_LIMITS_KEY));
    } catch { /* The limits still apply in this tab. */ }
  }
  return { limits, changeLimits };
}

const SAMPLE_RATE_KEY = "yinyang-eq-sample-rate-v1";
export function readEqSampleRate(): EqSampleRate {
  try {
    const rate = Number(localStorage.getItem(SAMPLE_RATE_KEY));
    if (isEqSampleRate(rate)) return rate;
  } catch { /* Use the default if browser storage is unavailable. */ }
  return DEFAULT_EQ_SAMPLE_RATE;
}

/** The rate new EQ files are fitted for. One choice covers Quick AutoEQ, Advanced tuning and shootout results. */
export function useEqSampleRate() {
  const [sampleRate, setSampleRate] = useState<EqSampleRate>(DEFAULT_EQ_SAMPLE_RATE);
  useEffect(() => {
    const refresh = () => setSampleRate(readEqSampleRate());
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener(SAMPLE_RATE_KEY, refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener(SAMPLE_RATE_KEY, refresh);
    };
  }, []);
  function changeSampleRate(next: EqSampleRate) {
    setSampleRate(next);
    try {
      localStorage.setItem(SAMPLE_RATE_KEY, String(next));
      window.dispatchEvent(new Event(SAMPLE_RATE_KEY));
    } catch { /* The choice still applies in this tab. */ }
  }
  return { sampleRate, changeSampleRate };
}

/** Results for 48 kHz keep the keys they had before the rate could be chosen, so saved sets still open. */
export function sampleRateResultKeys(key: string, priorKey: string, rate: EqSampleRate): [string, string?] {
  return rate === DEFAULT_EQ_SAMPLE_RATE ? [key, priorKey] : [JSON.stringify([key, rate])];
}
