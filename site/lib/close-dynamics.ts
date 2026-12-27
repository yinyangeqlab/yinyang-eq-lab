/**
 * Closes a player's sound. A dynamics worklet that still runs when its context closes keeps the whole player in memory.
 * So it loses its input first, then it is told to stop, and the context closes once it has answered.
 */
export function closeWithDynamics(context: AudioContext, input?: AudioNode | null, dynamics?: AudioWorkletNode | null) {
  const close = () => { if (context.state !== "closed") void context.close(); };
  if (!input || !dynamics) return close();
  const finish = () => { clearTimeout(late); dynamics.port.onmessage = null; dynamics.disconnect(); close(); };
  // A context that is not running never answers.
  const late = setTimeout(finish, 300);
  dynamics.port.onmessage = event => { if (event.data?.type === "stopped") finish(); };
  input.disconnect();
  dynamics.port.postMessage({ stop: true });
}
