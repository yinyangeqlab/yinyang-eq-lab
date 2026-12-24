import type { HeadphoneMeasurement } from "@/lib/measurement";
/** How loud songs play in Compare: "max" is as loud as each song allows after EQ, the numbers are LUFS before EQ. Saved
 * comparisons carry this value, so a new way of setting the level always gets a new one. */
export const LOUDNESS_TARGETS = ["max", "-14", "-16", "-18", "off"] as const;
export type LoudnessTarget = typeof LOUDNESS_TARGETS[number];
export const isLoudnessTarget = (value: unknown): value is LoudnessTarget => LOUDNESS_TARGETS.some(target => target === value);
/** What the setting does. Only "max" makes A and B equally loud on each song: the others line them up at 250 to 2500 Hz, as they
 * did before "max" existed, so a saved comparison goes on the way it began. */
export const loudnessTargetHint = (target: LoudnessTarget) => target === "max" ? "A and B equally loud, as loud as each song allows" : `${target === "off" ? "Songs keep their own level" : "Every song plays at this level"}. A and B are matched in the mids only`;
/** The value in words, for settings and summaries. */
export const loudnessTargetText = (target: LoudnessTarget) => target === "max" ? "Loudest" : target === "off" ? "Off" : `${target.replace("-", "−")} LUFS`;
export type PersonalPlayback = { loudnessTarget: LoudnessTarget; channelMode: "auto" | "uploaded" | "off" };
export const PERSONAL_PLAYBACK_KEY = "target-lab-personal-playback-v1";
export const DEFAULT_PERSONAL_PLAYBACK: PersonalPlayback = {loudnessTarget:"max",channelMode:"auto"};
/** The default from before "max" existed. A run belongs to its setting, so it opens again only with the same one. */
export const EARLIER_PERSONAL_PLAYBACK: PersonalPlayback = {loudnessTarget:"-16",channelMode:"auto"};
/** Where a listener starts who never chose a setting: with the default, or with the earlier one while all their runs are from then. */
export const firstPersonalPlayback = (runs: readonly { playback?: PersonalPlayback }[]) =>
  runs.length && !runs.some(run => run.playback?.loudnessTarget === "max") ? EARLIER_PERSONAL_PLAYBACK : DEFAULT_PERSONAL_PLAYBACK;
export function parsePersonalPlayback(value: unknown): PersonalPlayback {
  if (!value || typeof value !== "object") throw Error("Invalid personal playback settings.");
  const settings=value as PersonalPlayback;
  if (!isLoudnessTarget(settings.loudnessTarget)||!["auto","uploaded","off"].includes(settings.channelMode)) throw Error("Invalid personal playback settings.");
  return {loudnessTarget:settings.loudnessTarget,channelMode:settings.channelMode};
}
// Keep runs from before "max" accessible; other configurations get separate runs.
export function personalPlaybackProtocol(settings: PersonalPlayback) {
  return settings.loudnessTarget==="-16"&&settings.channelMode==="auto" ? "matched-5s-auto-balance-minus16" : `matched-5s-personal-v1:${settings.loudnessTarget}:${settings.channelMode}`;
}
export function personalPlaybackMeasurement(measurement:HeadphoneMeasurement|undefined,mode:PersonalPlayback["channelMode"]) {
  if (!measurement) return undefined;
  if (mode==="uploaded") {
    if (!measurement.channelMatchPreset) throw Error("Upload a two-channel matching preset first.");
    return {...measurement,channelMatchMode:"custom" as const};
  }
  if (mode==="off") return {...measurement,channelMatchMode:"auto" as const,leftPoints:undefined,rightPoints:undefined,channelMatchPreset:undefined};
  return {...measurement,channelMatchMode:"auto" as const};
}
