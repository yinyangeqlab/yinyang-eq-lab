import { graphColor } from "@/lib/graph-theme";

// The six parts of the sound, shared by the Advanced Tuning graph and the Quick AutoEQ graph.
export const MAX_VIEW_HZ = 22000;
export const SHORT_REGION: Record<string, string> = { "Mids & ear gain": "Mids", Sharpness: "Sharp" };
export const BANDS = [
  { name: "Sub", short: "SUB", range: "20–60 Hz", example: "808 sustain, subwoofer rumble, the lowest kick fundamentals", effect: "More feels deeper and heavier; less tightens rumble that masks bass notes.", low: 20, high: 60, color: "#8fa0ff", lightColor: "#4650b0" },
  { name: "Bass", short: "BASS", range: "60–250 Hz", example: "Kick punch, bass guitar fundamentals, low piano and cello", effect: "More adds impact and weight; too much can blur rhythm.", low: 60, high: 250, color: "#62b0ff", lightColor: "#145f9d" },
  { name: "Low mids", short: "BODY", range: "250–800 Hz", example: "Vocal chest, guitar and brass body, piano warmth", effect: "More adds fullness; less clears mud but can make music thin.", low: 250, high: 800, color: "#f08fc0", lightColor: "#9a3a73" },
  { name: "Mids & ear gain", short: "VOICE", range: "800 Hz–4 kHz", example: "Vocal intelligibility, flute, guitar attack, brass presence", effect: "More brings voices forward; too much can sound shouty.", low: 800, high: 4000, color: "#ffb45e", lightColor: "#8a5200" },
  { name: "Sharpness", short: "EDGE", range: "4–8 kHz", example: "Consonants, snare snap, pick noise and sibilance", effect: "More adds definition; less softens sharpness and hiss.", low: 4000, high: 8000, color: "#d9dd6c", lightColor: "#666300" },
  { name: "Treble", short: "TREBLE", range: "8–22 kHz", example: "Cymbal shimmer, room air and breath detail", effect: "More brings out cymbal and breath detail. Too much can make bright recordings sound harsh.", low: 8000, high: MAX_VIEW_HZ, color: "#6fe6b0", lightColor: "#1f6b45" },
] as const;
/** Mono has one ink. What a color says elsewhere, names, dashes and line widths say there. */
export const inkInMono = (color: string) => `var(--yy-mono-ink, ${color})`;
/** What lies behind that ink, for an outline that keeps it readable over lines. */
export const groundInMono = (color: string) => `var(--yy-mono-ground, ${color})`;
export const bandColor = (band: { color: string; lightColor: string }) => inkInMono(graphColor(band.color, band.lightColor));
