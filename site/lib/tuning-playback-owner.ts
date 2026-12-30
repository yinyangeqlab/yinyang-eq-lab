/** A play intent must yield other tuning players before any asynchronous audio setup. */
export const TUNING_PLAYBACK_EVENT = "yinyang:tuning-playback";
export type TuningPlayer = "personal" | "guided" | "blind";

export function claimTuningPlayback(owner: TuningPlayer) {
  window.dispatchEvent(new CustomEvent<TuningPlayer>(TUNING_PLAYBACK_EVENT, { detail: owner }));
}

export const EQ_COMPARISON_PLAY_EVENT = "yinyang:eq-comparison-play";
