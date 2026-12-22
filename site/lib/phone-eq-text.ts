// The EQ text YYEQ PhoneEQ reads. The website's Open in PhoneEQ button and the app's account link both use it, so an EQ has the same gain either way.
import type { PeqFilter } from "./autoeq";
import type { ChannelMatch } from "./channel-balance";
import { channelMatchIirPreset } from "./channel-match-export";
import { fitSampleRate } from "./fitter-settings";
import { buildPlatformEq } from "./platform-eq-export";
import type { FinalizedVariant } from "./preference-finalize";

export type SharedEq = { name: string; filters: PeqFilter[]; preamp: number; match?: ChannelMatch; sampleRate?: number };
export function phoneEqText({ name, filters, preamp, match, sampleRate }: SharedEq) {
  const preset = match && channelMatchIirPreset(match, undefined, undefined, undefined, fitSampleRate({ sampleRate }));
  const { files } = buildPlatformEq({ contents: preset ? "both" : "main", destination: "phone-eq", model: "5k", fit: { filters, preamp, sampleRate } as FinalizedVariant, match: preset, mainLimit: filters.length }, name);
  return files[0].text;
}
