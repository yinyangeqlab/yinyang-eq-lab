/** A place on Guided tuning's control: right and up from the middle, with the edge one away. */
export type Spot = [number, number];
/** Red, green and blue as amounts of light, 0 to 1. */
export type Light = [number, number, number];

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
