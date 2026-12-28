// The app or device the listener last chose for an EQ file, kept in this browser. Every place that makes an EQ file starts with it.
import { EXPORT_DESTINATIONS, supportsContents, type ExportContents, type ExportDestination, type QudelixModel } from "@/lib/platform-eq-export";
/** `exact`: the last choice was the tuning as it plays, which only Advanced Tuning offers. The app chosen before it stays. */
export type FormatChoice = { destination: ExportDestination; model: QudelixModel; exact: boolean };
export const FORMAT_CHOICE_KEY = "yinyang-export-format-v1";

export function parseFormatChoice(text: string | null): FormatChoice | undefined {
  try {
    const value = JSON.parse(text ?? "null");
    if (!value || typeof value.destination !== "string" || !Object.hasOwn(EXPORT_DESTINATIONS, value.destination)) return;
    return { destination: value.destination, model: value.model === "5k-plus" ? "5k-plus" : "5k", exact: value.exact === true };
  } catch { return; }
}
/** Holds the choice when this browser refuses storage. It then lasts until the page closes. */
let unsaved: FormatChoice | undefined;
/** Nothing until the listener has chosen once. */
export function readFormatChoice(): FormatChoice | undefined {
  if (typeof window === "undefined") return;
  try { return unsaved ?? parseFormatChoice(window.localStorage.getItem(FORMAT_CHOICE_KEY)); } catch { return unsaved; }
}
/** Only for a choice the listener makes in a menu. A format that the page fills in or switches by itself is not one. */
export function rememberFormat(next: { destination: ExportDestination; model: QudelixModel }, exact = false) {
  const choice: FormatChoice = { destination: next.destination, model: next.model, exact };
  try { window.localStorage.setItem(FORMAT_CHOICE_KEY, JSON.stringify(choice)); unsaved = undefined; } catch { unsaved = choice; }
}
/** The format that holds these contents: the same one, or the nearest that can. */
export const formatFor = (destination: ExportDestination, contents: ExportContents): ExportDestination =>
  supportsContents(destination, contents) ? destination : destination === "easyeffects" ? "easy-effects-json" : "equalizerapo";

const APP_NAMES: Record<Exclude<ExportDestination, "txt" | "qudelix">, string> = {
  equalizerapo: "Equalizer APO", peace: "Peace", "easy-effects-json": "Easy Effects", easyeffects: "Easy Effects", soundsource: "SoundSource", apomac: "APOMac", "phone-eq": "PhoneEQ",
};
/** What a download button says, so that nobody takes home the file of another app. */
export function downloadLabel(destination: ExportDestination, model: QudelixModel, contents: ExportContents = "main") {
  const what = contents === "match" ? "Download Channel Match" : "Download";
  if (destination === "txt") return contents === "match" ? what : "Download EQ TXT";
  const app = destination === "qudelix" ? model === "5k-plus" ? "Qudelix 5K Plus" : "Qudelix 5K" : APP_NAMES[destination];
  return `${destination === "qudelix" && contents === "both" ? "Get both files" : what} for ${app}`;
}
