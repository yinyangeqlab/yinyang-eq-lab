"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import type { ChannelMatch } from "@/lib/channel-balance";
import { fitSampleRate } from "@/lib/fitter-settings";
import { downloadLocalFile } from "@/lib/channel-match-export";
import type { ChannelMatchPriority } from "@/lib/channel-match-ranking";
import {
  buildPlatformEq, earSetupExportNote, easedHighsNote, EXPORT_CONTENTS, EXPORT_DESTINATIONS, platformEqIssue,
  qudelixChannelBudget, recordedEqFormat, supportsContents, usesMain, usesMatch,
  type EqExportFile, type ExportContents, type ExportDestination, type MatchRequest, type QudelixModel,
} from "@/lib/platform-eq-export";
import { useChannelMatchFit } from "@/lib/qudelix-choice";
import type { NameSettings } from "@/lib/export-name-settings";
import { downloadLabel, formatFor, readFormatChoice, rememberFormat } from "@/lib/export-format-choice";
import ExportNameEditor from "./export-name-editor";
import { useEarSetup } from "@/lib/use-ear-setup";
import { LOUDNESS_NOTE, loudnessText, savedEqLoudness, signedDb } from "@/lib/eq-loudness";
import { labelEqFile, type ExportAbout } from "@/lib/export-label";
import type { FinalizedVariant } from "@/lib/preference-finalize";
import type { EqDeviceLimits } from "@/lib/use-generated-eq-results";
import "./eq-candidate-results.css";

export type EqExportProps = {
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
  /** Names the EQ this panel saves and downloads. */
  title: string;
  /** What the downloaded file says about itself. */
  about?: ExportAbout;
  save?: { label: string; onSave: () => void; saved?: ReactNode };
  /** The tuning as it plays, with its own level. It is offered first, beside the formats that set the gain again. */
  exact?: { onDownload: () => void; help: string; matchFile?: () => void; names?: (settings: NameSettings) => string[] };
  start?: { contents: ExportContents; destination: ExportDestination; model?: QudelixModel };
  /** The EQ for this panel is still being chosen, so nothing can be saved or downloaded yet. The choices stay. */
  waiting?: boolean;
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

/** Everything behind an export menu: the choices, the finished files or the reason there are none, and the download itself. */
export function useEqExport({ basename, fit, match, matchPriority = "recommended", limits, sampleRate, onRecordedDownload, start, about, waiting }: Pick<EqExportProps, "about" | "basename" | "fit" | "match" | "matchPriority" | "limits" | "sampleRate" | "onRecordedDownload" | "waiting"> & { start: NonNullable<EqExportProps["start"]> }) {
  const [contents, setContents] = useState(start.contents);
  const [destination, setDestination] = useState(start.destination);
  const [model, setModel] = useState<QudelixModel>(start.model ?? "5k");
  const [result, setResult] = useState<{ key: string; message: string; files?: EqExportFile[] }>();
  const needMatch = usesMatch(contents), setup = useEarSetup();
  // Channel Match on its own follows the chosen rate. Beside a Main EQ it has to use that EQ's rate.
  const alone = contents === "match" && !!sampleRate;
  const rate = fitSampleRate(alone ? { sampleRate } : fit ?? { sampleRate });
  const mainCount = usesMain(contents) ? fit?.filters.length ?? 0 : 0;
  const deviceMatch = destination === "qudelix" && match?.channelMatchMode !== "custom";
  const request = useMemo<MatchRequest | undefined>(() => needMatch && match && limits.channelBands && !waiting ? {
    match, rate, priority: matchPriority, device: deviceMatch,
    bands: deviceMatch ? qudelixChannelBudget(model, limits.channelBands, mainCount) : limits.channelBands,
    beside: contents === "both" && fit ? { contents, destination, model, fit, mainLimit: limits.mainBands } : undefined,
  } : undefined, [needMatch, match, limits.channelBands, waiting, rate, matchPriority, deviceMatch, model, mainCount, contents, fit, destination, limits.mainBands]);
  const matchFit = useChannelMatchFit(request), preset = matchFit?.preset;
  const pending = waiting ? "Working out the files for your Qudelix…" : request && !matchFit ? "Working out Channel Match…" : undefined;
  const selection = useMemo(() => ({ contents, destination, model, fit: alone ? undefined : fit, match: preset, mainLimit: limits.mainBands, sampleRate: rate, setup }),
    [contents, destination, model, alone, fit, preset, limits.mainBands, rate, setup]);
  const { exported, issue } = useMemo(() => {
    const issue = pending || matchFit?.error || (needMatch && match && !limits.channelBands
      ? "Set a Channel Match filter limit above zero to export IIR settings."
      : platformEqIssue(selection));
    if (issue && selection.fit && !("bands" in selection.fit) && usesMain(selection.contents) && selection.fit.filters.length > selection.mainLimit) {
      return { issue: `This EQ has ${selection.fit.filters.length} filters. Raise the Main EQ filter limit if your device supports them, or choose the exact TXT.` };
    }
    if (issue) return { issue };
    try {
      return { exported: buildPlatformEq(selection, basename) };
    } catch (error) {
      return { issue: error instanceof Error ? error.message : "Could not prepare this EQ export." };
    }
  }, [basename, selection, pending, matchFit, needMatch, match, limits.channelBands]);
  const recorded = fit && onRecordedDownload && recordedEqFormat(destination, contents);
  const help = formatHelp[destination];
  const responseKey = JSON.stringify([basename, selection]);
  const shown = !pending && result?.key === responseKey ? result : undefined;
  const counts = preset?.channels.map(channel => channel.filters.length);

  function changeContents(next: ExportContents) {
    setContents(next);
    setDestination(formatFor(destination, next));
  }

  const label = { ...about, part: contents, destination, fit: alone ? undefined : fit, sampleRate: rate, made: usesMain(contents) || match?.channelMatchMode !== "custom" };
  const names = (settings: NameSettings) => exported?.files.map(file => labelEqFile(file, label, undefined, settings).filename) ?? [];
  function download() {
    if (!exported) return;
    try {
      const { attenuationDb, mainPreampDb } = exported;
      const files = exported.files.map(file => ({ ...file, saveAs: labelEqFile(file, label) }));
      const protection = attenuationDb ? " Added " + attenuationDb.toFixed(1) + " dB of headroom to both ears." : "";
      if (files.length > 1) {
        setResult({
          key: responseKey, files: files.map(file => file.saveAs),
          message: "Download both files, then import each into the named Qudelix bank." + protection,
        });
      } else if (recorded && fit && "bands" in fit && onRecordedDownload) {
        onRecordedDownload(files[0], { ...fit, preamp: mainPreampDb ?? fit.preamp });
        setResult(protection ? { key: responseKey, message: protection.trim() } : undefined);
      } else {
        const file = files[0].saveAs;
        downloadLocalFile(file.filename, file.text, file.mime);
        setResult({ key: responseKey, message: "Downloaded on this device." + protection });
      }
    } catch (error) {
      setResult({ key: responseKey, message: error instanceof Error ? error.message : "Could not export this EQ." });
    }
  }
  return { setup, easedHighsDb: preset && matchFit?.easedHighsDb, contents, changeContents, destination, setDestination, model, setModel, exported, issue, recorded, help, shown, counts, needMatch, download, names };
}

export default function EqExportControls({ basename, fit, match, matchName, matchPriority, limits, sampleRate, onRecordedDownload, savesLocally, title, save, exact, start, about, waiting }: EqExportProps) {
  const helpId = useId();
  /** The format chosen last time, unless this panel is opened for one device. */
  const [last] = useState(() => start ? undefined : readFormatChoice());
  const [exactChosen, setExactChosen] = useState(!last || last.exact);
  const { setup, easedHighsDb, contents, changeContents, destination, setDestination, model, setModel, exported, issue, recorded, help, shown, counts, needMatch, download, names } =
    useEqExport({ basename, fit, match, matchPriority, limits, sampleRate, onRecordedDownload, about, waiting, start: start ?? { contents: fit ? "main" : "match", destination: formatFor(last?.destination ?? (fit ? "txt" : "equalizerapo"), fit ? "main" : "match"), model: last?.model } });
  const isExact = !!exact && exactChosen, exactLoudness = useMemo(() => isExact && fit ? savedEqLoudness(fit) : null, [isExact, fit]);

  const offerEasyPreset = !isExact && !!fit && !!match && (destination === "easyeffects" || destination === "easy-effects-json");
  const preset = useEqExport({ basename, fit, match: offerEasyPreset ? match : undefined, matchPriority, limits, sampleRate, about, waiting,
    start: { contents: "both", destination: "easy-effects-json" } });
  /** The combined file has a button of its own beside the one that the menus describe. */
  const besides = offerEasyPreset && contents !== "both";
  const allNames = (settings: NameSettings) => besides ? [...names(settings), ...preset.names(settings)] : names(settings);

  const setupNote = earSetupExportNote(isExact ? "exact" : destination, setup);

  return <section className="eq-export-controls" aria-label="Save or download">
    <h3 className="eq-results-heading">{title}</h3>
    <div className="eq-results-actions">
      <label>Format<select value={isExact ? "exact" : destination} aria-describedby={helpId} onChange={event => {
        const value = event.target.value as ExportDestination | "exact";
        setExactChosen(value === "exact");
        if (value !== "exact") setDestination(value);
        rememberFormat({ destination: value === "exact" ? destination : value, model }, value === "exact");
      }}>
        {exact && <option value="exact">Exact tuning (TXT)</option>}
        {(Object.entries(EXPORT_DESTINATIONS) as [ExportDestination, string][]).map(([value, name]) =>
          <option key={value} value={value} disabled={!isExact && !supportsContents(value, contents)}>{name}</option>
        )}
      </select></label>
      {!isExact && destination === "qudelix" && <label>Qudelix model<select value={model} onChange={event => { const next = event.target.value as QudelixModel; setModel(next); rememberFormat({ destination, model: next }); }}>
        <option value="5k">Qudelix 5K</option>
        <option value="5k-plus">Qudelix 5K Plus</option>
      </select></label>}
      {!isExact && fit && match && <label>What to include<select value={contents} onChange={event => changeContents(event.target.value as ExportContents)}>
        {(Object.entries(EXPORT_CONTENTS) as [ExportContents, string][]).map(([value, name]) =>
          <option key={value} value={value}>{name}</option>
        )}
      </select></label>}
      <button type="button" className="eq-main-action" disabled={!isExact && !!issue} aria-describedby={helpId} onClick={isExact ? exact.onDownload : download}>
        {isExact ? "Download" : downloadLabel(destination, model, contents)}
      </button>
      {besides && <button type="button" disabled={!!preset.issue} aria-describedby={helpId}
        onClick={preset.download}>Download EQ + Channel Match (JSON)</button>}
      {isExact && exact.matchFile && <button type="button" onClick={exact.matchFile}>Download matching WAV</button>}
      {save && <button type="button" disabled={waiting} onClick={save.onSave}>{save.label}</button>}
    </div>
    {save?.saved}
    <ExportNameEditor names={isExact && exact.names || allNames}/>
    <div className="eq-export-details" id={helpId}>
      {isExact ? <>
        {exactLoudness && fit && <dl className="eq-export-levels" aria-label="Levels of this download">
          <div><dt>Main EQ preamp</dt><dd>{signedDb(fit.preamp)}</dd></div>
          <div title={LOUDNESS_NOTE}><dt>{exact.matchFile ? "Main EQ loudness change" : "Loudness change"}</dt><dd>{signedDb(exactLoudness.main)}</dd></div>
        </dl>}
        <p>{exact.help}</p>{setupNote && <p>{setupNote}</p>}</> : <>
        {needMatch && match && <span>{[matchName, channelMatchSource(match), counts && "Left " + counts[0] + " · Right " + counts[1] + " filters"].filter(Boolean).join(" · ")}</span>}
        {exported && <dl className="eq-export-levels" aria-label="Levels of this download">
          {exported.mainPreampDb !== undefined && <div><dt>Main EQ preamp</dt><dd>{signedDb(exported.mainPreampDb)}</dd></div>}
          <div title={LOUDNESS_NOTE}><dt>Loudness change</dt><dd>{loudnessText(exported.loudness)}</dd></div>
          <div><dt>Peak headroom</dt><dd>{exported.headroomDb.toFixed(1)} dB</dd></div>
          {exported.recoveredDb > 0 && <div><dt>Level recovered</dt><dd>{exported.recoveredDb.toFixed(1)} dB</dd></div>}
        </dl>}
        {exported && !!easedHighsDb && <p>{easedHighsNote(easedHighsDb)}</p>}
        {besides && preset.exported && <dl className="eq-export-levels" aria-label="Levels of the EQ + Channel Match file">
          <div title={LOUDNESS_NOTE}><dt>Loudness change of EQ + Channel Match</dt><dd>{loudnessText(preset.exported.loudness)}</dd></div>
          <div><dt>Its peak headroom</dt><dd>{preset.exported.headroomDb.toFixed(1)} dB</dd></div>
        </dl>}
        {besides && preset.exported && !!preset.easedHighsDb && <p>{easedHighsNote(preset.easedHighsDb)}</p>}
        {besides && <p role="status">{preset.issue ?? "Import the combined JSON once in EasyEffects. It includes both stages."}</p>}
        {besides && preset.shown && <p role="status">{preset.shown.message}</p>}
        {issue && <p role="status">{issue}</p>}
        {help && <p>{help}</p>}
        {setupNote && <p>{setupNote}</p>}
        {destination === "qudelix" && model === "5k-plus" && contents === "both" && fit && fit.filters.length > 10 &&
          <p>Main EQ filters above the first 10 are included in both SPK channels for the layered mode.</p>}
        {needMatch && match?.channelMatchMode !== "custom" && match && <p>The editable IIR filters approximate AutoMatch.</p>}
        {(!recorded || savesLocally) && <p>This download stays on this device.</p>}
      </>}
    </div>
    {!isExact && shown && <p className="eq-results-caveat eq-export-status" role="status">{shown.message}</p>}
    {!isExact && shown?.files && <div className="eq-results-actions eq-export-files">
      {shown.files.map(file => <button type="button" key={file.filename}
        onClick={() => downloadLocalFile(file.filename, file.text, file.mime)}>{file.label}</button>)}
    </div>}
  </section>;
}
