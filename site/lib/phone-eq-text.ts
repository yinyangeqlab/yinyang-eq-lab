// The EQ text YYEQ PhoneEQ reads. The website's Open in PhoneEQ button and the app's account link both use it, so an EQ has the same gain either way.
import type { PeqFilter } from "./autoeq";
import type { ChannelMatch } from "./channel-balance";
import { channelMatchIirPreset } from "./channel-match-export";
import { buildPlatformEq } from "./platform-eq-export";
import type { FinalizedVariant } from "./preference-finalize";

export type SharedEq = { name: string; filters: PeqFilter[]; preamp: number; match?: ChannelMatch };
export function phoneEqText({ name, filters, preamp, match }: SharedEq) {
  const preset = match && channelMatchIirPreset(match);
  const { files } = buildPlatformEq({ contents: preset ? "both" : "main", destination: "phone-eq", model: "5k", fit: { filters, preamp } as FinalizedVariant, match: preset, mainLimit: filters.length }, name);
  return files[0].text;
}
