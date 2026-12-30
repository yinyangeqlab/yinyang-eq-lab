import { useMemo, useSyncExternalStore } from "react";
import { earSetupSnapshot, parseEarSetup, subscribeEarSetup } from "./ear-setup";

/** The listener's setting, also when it changes in another tab. */
export function useEarSetup() {
  const raw = useSyncExternalStore(subscribeEarSetup, earSetupSnapshot, () => "");
  return useMemo(() => parseEarSetup(raw), [raw]);
}
