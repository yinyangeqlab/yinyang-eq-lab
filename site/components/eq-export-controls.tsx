"use client";

import { useId, useMemo, useState } from "react";
import type { ChannelMatch } from "@/lib/channel-balance";
import { fitSampleRate } from "@/lib/fitter-settings";
import { channelMatchIirPreset, channelMatchIirRankings, downloadLocalFile, safeChannelMatch } from "@/lib/channel-match-export";
import { rankAutomaticChannelMatches, type ChannelMatchPriority } from "@/lib/channel-match-ranking";
import {
  buildPlatformEq, EXPORT_CONTENTS, EXPORT_DESTINATIONS, platformEqIssue,
  qudelixChannelBudget, recommendStackedChannelMatch, recordedEqFormat, supportsContents, usesMain, usesMatch,
  type EqExportFile, type ExportContents, type ExportDestination, type QudelixModel,
} from "@/lib/platform-eq-export";
import type { FinalizedVariant } from "@/lib/preference-finalize";
import type { EqDeviceLimits } from "@/lib/use-generated-eq-results";
import "./eq-candidate-results.css";

type Props = {
  basename: string;
  fit?: FinalizedVariant | Pick<FinalizedVariant, "filters" | "preamp" | "sampleRate">;
  match?: ChannelMatch;
  matchName?: string;
  matchPriority?: ChannelMatchPriority;
  limits: EqDeviceLimits;
  /** The rate for a Channel Match exported on its own. A Main EQ brings its own rate. */
  sampleRate?: number;
  onRecordedDownload?: (file: EqExportFile, fit: FinalizedVariant) => void;
  savesLocally?: boolean;
};

export const channelMatchSource = (match: ChannelMatch) =>
  match.channelMatchMode === "custom" ? "Uploaded left/right preset" : "YinYang AutoMatch";

const formatHelp: Partial<Record<ExportDestination, string>> = {
  equalizerapo: "Load this TXT in the Equalizer APO Configuration Editor as an Include.",
  peace: "Load this TXT as a separate Include in Equalizer APO alongside Peace. Direct import in Peace is pending verification.",
  "easy-effects-json": "In Easy Effects, open Output → Presets → Import and select the JSON.",
  easyeffects: "In the Easy Effects Equalizer, use Import APO for this shared stereo EQ.",
  soundsource: "In SoundSource, open Headphone EQ → Add Other Profile. This format supports Main EQ only. Mac import verification is pending.",
  apomac: "In APOMac, choose File → Import. Mac import verification is pending.",
  "phone-eq": "In YYEQ PhoneEQ, import this TXT. It holds your EQ and, when included, the left and right match.",
  qudelix: "Import the USR file into Main EQ and the SPK file into Channel Match. Apply each file once. Values are rounded to device resolution. Device headroom adds to the exported preamp.",
};

function signedDb(db: number) {
  const rounded = Number(db.toFixed(1));
  return (rounded < 0 ? "−" : rounded > 0 ? "+" : "") + Math.abs(rounded).toFixed(1) + " dB";
}

/** Everything behind an export menu: the choices, the finished files or the reason there are none, and the download itself. */
export function useEqExport({ basename, fit, match, matchPriority = "recommended", limits, sampleRate, onRecordedDownload, start }: Pick<Props, "basename" | "fit" | "match" | "matchPriority" | "limits" | "sampleRate" | "onRecordedDownload"> & { start: { contents: ExportContents; destination: ExportDestination } }) {
  const [contents, setContents] = useState(start.contents);
  const [destination, setDestination] = useState(start.destination);
  const [model, setModel] = useState<QudelixModel>("5k");
  const [result, setResult] = useState<{ key: string; message: string; files?: EqExportFile[] }>();
  const needMatch = usesMatch(contents);
  const rate = fitSampleRate(fit ?? { sampleRate });
  const mainCount = usesMain(contents) ? fit?.filters.length ?? 0 : 0;
  const deviceMatch = destination === "qudelix" && match?.channelMatchMode !== "custom";
  const matchResult = useMemo(() => {
    if (!needMatch || !match || !limits.channelBands) return {};
    try {
      if (deviceMatch) {
        const budget = qudelixChannelBudget(model, limits.channelBands, mainCount);
        return { rankings: rankAutomaticChannelMatches(safeChannelMatch(match), [budget], true, rate).get(budget)! };
      }
      return match.channelMatchMode === "custom"
        ? { preset: channelMatchIirPreset(match, limits.channelBands, undefined, false, rate) }
        : { rankings: channelMatchIirRankings(match, limits.channelBands, rate) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Could not prepare Channel Match." };
    }
  }, [needMatch, match, limits.channelBands, deviceMatch, model, mainCount, rate]);
  const preset = useMemo(() => {
    if (matchPriority === "recommended" && matchResult.rankings && contents === "both" && fit) {
      return recommendStackedChannelMatch(matchResult.rankings, {
        contents, destination, model, fit, mainLimit: limits.mainBands,
      }).preset;
    }
    return matchResult.rankings?.choices[matchPriority].preset ?? matchResult.preset;
  }, [matchPriority, matchResult, contents, destination, model, fit, limits.mainBands]);
  const selection = useMemo(() => ({ contents, destination, model, fit, match: preset, mainLimit: limits.mainBands, sampleRate: rate }),
    [contents, destination, model, fit, preset, limits.mainBands, rate]);
  const { exported, issue } = useMemo(() => {
    const issue = matchResult.error || (needMatch && match && !limits.channelBands
      ? "Set a Channel Match filter limit above zero to export IIR settings."
      : platformEqIssue(selection));
    if (issue && selection.fit && !("bands" in selection.fit) && usesMain(selection.contents) && selection.fit.filters.length > selection.mainLimit) {
      return { issue: `This EQ has ${selection.fit.filters.length} filters. Increase the Main EQ limit if your device supports them, or use the exact TXT above.` };
    }
    if (issue) return { issue };
    try {
      return { exported: buildPlatformEq(selection, basename) };
    } catch (error) {
      return { issue: error instanceof Error ? error.message : "Could not prepare this EQ export." };
    }
  }, [basename, selection, matchResult.error, needMatch, match, limits.channelBands]);
  const recorded = fit && onRecordedDownload && recordedEqFormat(destination, contents);
  const help = formatHelp[destination];
  const responseKey = JSON.stringify([basename, selection]);
  const shown = result?.key === responseKey ? result : undefined;
  const counts = preset?.channels.map(channel => channel.filters.length);

  function changeContents(next: ExportContents) {
    setContents(next);
    if (!supportsContents(destination, next)) setDestination("equalizerapo");
  }

  function download() {
    if (!exported) return;
    try {
      const { files, attenuationDb, mainPreampDb } = exported;
      const protection = attenuationDb ? " Added " + attenuationDb.toFixed(1) + " dB of headroom to both ears." : "";
      if (files.length > 1) {
        setResult({
          key: responseKey, files,
          message: "Download both files, then import each into the named Qudelix bank." + protection,
        });
      } else if (recorded && fit && "bands" in fit && onRecordedDownload) {
        onRecordedDownload(files[0], { ...fit, preamp: mainPreampDb ?? fit.preamp });
        setResult(protection ? { key: responseKey, message: protection.trim() } : undefined);
      } else {
        const file = files[0];
        downloadLocalFile(file.filename, file.text, file.mime);
        setResult({ key: responseKey, message: "Downloaded on this device." + protection });
      }
    } catch (error) {
      setResult({ key: responseKey, message: error instanceof Error ? error.message : "Could not export this EQ." });
    }
  }
  return { contents, changeContents, destination, setDestination, model, setModel, exported, issue, recorded, help, shown, counts, needMatch, download };
}

export default function EqExportControls({ basename, fit, match, matchName, matchPriority, limits, sampleRate, onRecordedDownload, savesLocally }: Props) {
  const helpId = useId();
  const { contents, changeContents, destination, setDestination, model, setModel, exported, issue, recorded, help, shown, counts, needMatch, download } =
    useEqExport({ basename, fit, match, matchPriority, limits, sampleRate, onRecordedDownload, start: { contents: fit ? "main" : "match", destination: fit ? "txt" : "equalizerapo" } });

  return <div className="eq-export-controls" role="group" aria-label={fit ? "Export EQ" : "Export Channel Match"}>
    <div className="eq-results-actions">
      {fit && <label>Export contents<select value={contents} onChange={event => changeContents(event.target.value as ExportContents)}>
        {(Object.entries(EXPORT_CONTENTS) as [ExportContents, string][]).map(([value, name]) =>
          <option key={value} value={value} disabled={value !== "main" && !match}>{name}</option>
        )}
      </select></label>}
      <label>Download format<select value={destination} aria-describedby={helpId} onChange={event => setDestination(event.target.value as ExportDestination)}>
        {(Object.entries(EXPORT_DESTINATIONS) as [ExportDestination, string][]).map(([value, name]) =>
          <option key={value} value={value} disabled={!supportsContents(value, contents)}>{name}</option>
        )}
      </select></label>
      {destination === "qudelix" && <label>Qudelix model<select value={model} onChange={event => setModel(event.target.value as QudelixModel)}>
        <option value="5k">Qudelix 5K</option>
        <option value="5k-plus">Qudelix 5K Plus</option>
      </select></label>}
      <button type="button" disabled={!!issue} aria-describedby={helpId} onClick={download}>
        {destination === "qudelix" && contents === "both" ? "Prepare Qudelix files" : contents === "match" ? "Download Channel Match" : "Download selected EQ"}
      </button>
    </div>
    <div className="eq-export-details" id={helpId}>
      {usesMain(contents) && fit && <span>Main EQ · {fit.filters.length} filters</span>}
      {needMatch && match && <span>{[matchName, channelMatchSource(match), counts && "Left " + counts[0] + " · Right " + counts[1] + " filters"].filter(Boolean).join(" · ")}</span>}
      {exported && <div className="eq-export-levels" role="group" aria-label="Gain of the selected export">
        <dl>
          {exported.mainPreampDb !== undefined && <div><dt>Main EQ preamp</dt><dd>{signedDb(exported.mainPreampDb)}</dd></div>}
          <div><dt>{contents === "both" ? "Gain at 1 kHz with Channel Match" : "Gain at 1 kHz"}</dt>
            <dd>{needMatch ? <>L {signedDb(exported.gainAt1kHz[0])} · R {signedDb(exported.gainAt1kHz[1])}</> : signedDb(exported.gainAt1kHz[0])}</dd></div>
          <div><dt>Estimated peak headroom</dt><dd>{exported.headroomDb.toFixed(1)} dB</dd></div>
        </dl>
        <p>{exported.recoveredDb > 0 && <>Recovered {exported.recoveredDb.toFixed(1)} dB of level. </>}
          Headroom is estimated from the filters at 44.1, 48, 88.2 and 96 kHz. Audio peaks can vary.</p>
      </div>}
      {fit && !match && <span>Add paired measurements or an uploaded Channel Match to unlock the other export choices.</span>}
      {issue && <p role="status">{issue}</p>}
      {help && <p>{help}</p>}
      {destination === "qudelix" && model === "5k-plus" && contents === "both" && fit && fit.filters.length > 10 &&
        <p>Main EQ filters above the first 10 are included in both SPK channels for the layered mode.</p>}
      {needMatch && match?.channelMatchMode !== "custom" && match && <p>The editable IIR filters approximate AutoMatch.</p>}
      {(!recorded || savesLocally) && <p>This export stays on this device.</p>}
    </div>
    {shown && <p className="eq-results-caveat eq-export-status" role="status">{shown.message}</p>}
    {shown?.files && <div className="eq-results-actions eq-export-files">
      {shown.files.map(file => <button type="button" key={file.filename}
        onClick={() => downloadLocalFile(file.filename, file.text, file.mime)}>{file.label}</button>)}
    </div>}
  </div>;
}
