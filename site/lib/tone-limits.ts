/** How far each part of the sound can be turned up or down, in dB. Advanced Tuning's sliders and both sound wheels stop here, and so does Guided. */
export const GAIN_LIMITS = { sub: 12, bass: 12, body: 6, ear: 10, air: 6, treble: 12 } as const;
/** What the edge of the sound wheel is worth, in dB. */
export const RIM_DB = 8;
