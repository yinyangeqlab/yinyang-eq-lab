"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { canDrawGraphics } from "@/lib/graphics-check";
import type { PadKind } from "@/lib/guided-pad/look";
import { loadWell } from "@/lib/guided-pad/scene";

/** Which control the listener picked, on this device only. Keep existing choices until the listener picks a shared control. Square is Guided only. */
export const GUIDED_PAD_KEY = "guided-tuning-pad", ADVANCED_PAD_KEY = "preference-tuning-pad";
const COLOR_KEY = "guided-tuning-well-color";
export const PAD_NAMES: Record<PadKind, string> = { well: "Well", wheel: "Wheel", square: "Square" };

const listeners = new Set<() => void>(), unsaved = new Map<string, string>();
const watch = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return unsaved.get(key) ?? null; } };
function write(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { unsaved.set(key, value); /* The choice lasts for this visit. */ }
  listeners.forEach(listener => listener());
}
const useKept = (key: string) => useSyncExternalStore(watch, () => read(key), () => null);

/** Gets the well ready while the listener is still choosing headphones and music. */
export function prepareWell() {
  void canDrawGraphics().then(allowed => { if (allowed && (read(GUIDED_PAD_KEY) ?? "well") === "well") return loadWell(); }).catch(() => {});
}

/** The control to show. The well comes first, and the wheel stands in where the well cannot be drawn. The well stays on offer there, and picking it tries again. */
export function usePadChoice(key: string, kinds: readonly PadKind[]) {
  const saved = useKept(key) as PadKind | null, color = useKept(COLOR_KEY) === "on", [drawn, setDrawn] = useState<boolean | null>(null);
  useEffect(() => { let open = true; void canDrawGraphics().then(allowed => { if (open) setDrawn(current => current ?? allowed); }); return () => { open = false; }; }, []);
  const chosen = saved && kinds.includes(saved) ? saved : "well", missing = chosen === "well" && drawn === false;
  return {
    kind: missing ? "wheel" as const : chosen, color, missing,
    /** Whether it is still being found out if this device can draw the well. */
    waiting: chosen === "well" && drawn === null,
    options: kinds.map(value => ({ value, label: PAD_NAMES[value] })),
    choose(kind: PadKind) {
      if (kind === "well" && drawn === false) setDrawn(true);
      write(key, kind);
      if (kind !== "square") write(key === ADVANCED_PAD_KEY ? GUIDED_PAD_KEY : ADVANCED_PAD_KEY, kind);
    },
    toggleColor() { write(COLOR_KEY, color ? "off" : "on"); },
    lost() { setDrawn(false); },
  };
}
