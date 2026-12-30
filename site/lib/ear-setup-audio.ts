import { readEarSetup, subscribeEarSetup, type EarSetup } from "./ear-setup";

/**
 * "swap" goes before the EQ, so that each earpiece keeps its own correction. "polarity" goes last: every meter and the
 * pause fade before it add both sides together, and an inverted side would cancel there. "both" is for a sound whose two
 * sides have the same EQ.
 */
export type EarPart = "swap" | "polarity" | "both";
const FADE_SECONDS = .02;

function route({ swap, polarity }: EarSetup, part: EarPart) {
  const swapped = part !== "polarity" && swap, inverted = part === "swap" ? "original" : polarity;
  return { swapped, left: inverted === "left" || inverted === "both" ? -1 : 1, right: inverted === "right" || inverted === "both" ? -1 : 1 };
}

/** Connect a sound to `input`. It reaches `to` as the listener set it, also when that changes while it plays. */
export function earStage(context: AudioContext, part: EarPart, to: AudioNode) {
  const input = context.createGain();
  let key = "", path: { level: GainNode; nodes: AudioNode[] } | undefined;
  function remove(old: NonNullable<typeof path>) {
    try { input.disconnect(old.nodes[0]); } catch { /* Already gone. */ }
    for (const node of old.nodes) node.disconnect();
  }
  function update() {
    const next = route(readEarSetup(), part), wanted = JSON.stringify(next);
    if (wanted === key) return;
    key = wanted;
    const level = context.createGain(), nodes: AudioNode[] = [level], previous = path;
    // Without a change the sound passes as it is.
    if (!next.swapped && next.left === 1 && next.right === 1) input.connect(level);
    else {
      // A splitter gives a mono sound to the left ear only.
      const stereo = context.createGain(), splitter = context.createChannelSplitter(2), merger = context.createChannelMerger(2);
      stereo.channelCount = 2; stereo.channelCountMode = "explicit";
      input.connect(stereo).connect(splitter);
      const sides = [next.left, next.right].map((sign, ear) => {
        const side = context.createGain(); side.gain.value = sign;
        splitter.connect(side, next.swapped ? 1 - ear : ear); side.connect(merger, 0, ear);
        return side;
      });
      merger.connect(level);
      nodes.unshift(stereo, splitter, ...sides, merger);
    }
    level.connect(to);
    path = { level, nodes };
    if (!previous) return;
    const now = context.currentTime;
    level.gain.setValueAtTime(0, now); level.gain.linearRampToValueAtTime(1, now + FADE_SECONDS);
    previous.level.gain.setValueAtTime(1, now); previous.level.gain.linearRampToValueAtTime(0, now + FADE_SECONDS);
    setTimeout(() => remove(previous), 1000 * FADE_SECONDS + 30);
  }
  update();
  const unsubscribe = subscribeEarSetup(update);
  const dispose = () => { unsubscribe(); context.removeEventListener?.("statechange", closed); input.disconnect(); if (path) remove(path); path = undefined; };
  const closed = () => { if (context.state === "closed") unsubscribe(); };
  context.addEventListener?.("statechange", closed);
  return { input, dispose };
}
