/** Rigs offered in the measurement form. These are labels only: nothing converts between rigs, and any other name can be typed. */
export const MEASUREMENT_RIGS = [
  { name: "711", about: "IEC 60318-4 ear simulator" },
  { name: "KEMAR", about: "GRAS head and torso simulator" },
  { name: "5128", about: "Brüel & Kjær head and torso simulator" },
  { name: "EarEqual BCR", about: "Over-ear headphones only" },
] as const;

/** EarEqual BCR measures over-ear headphones only, however the listener spaces or capitalizes it. */
export function isOverEarOnlyRig(rig: string): boolean {
  return /ear[\s_-]*equal[\s_-]*bcr/i.test(rig);
}

export const OVER_EAR_ONLY_RIG = "EarEqual BCR measures over-ear headphones only. Set Device type to Over-Ear or choose another rig.";
