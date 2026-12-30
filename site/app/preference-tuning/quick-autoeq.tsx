"use client";
// Quick AutoEQ: choose headphones, choose a target, see the match, then download it. Keeping a copy on the site is optional.
// The graph previews the match as soon as both are chosen. Generate hands the choices to the editor, which makes every fit and plays the chosen one.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Pencil, Save, Check, Download, SlidersHorizontal, Sparkles } from "lucide-react";
import PhoneAppStatus, { OpenInPhoneEq, useAndroidShare } from "@/components/phone-eq-link";
import EqCurvePreview, { eqPreviewCurves, type EqPreviewCurves } from "@/components/eq-curve-preview";
import GeneratedEqComparison from "@/components/generated-eq-comparison";
import { generatedSignature } from "@/lib/generated-eq-comparison";
import PeqdbComparison from "@/components/peqdb-comparison";
import { useEqExport } from "@/components/eq-export-controls";
import EqSampleRateField from "@/components/eq-sample-rate-field";
import { fitAutoEqAsync } from "@/lib/autoeq-client";
import type { PeqFilter } from "@/lib/autoeq";
import type { ChannelMatch } from "@/lib/channel-balance";
import { downloadLocalFile } from "@/lib/channel-match-export";
import ExportNameEditor from "@/components/export-name-editor";
import type { NameSettings } from "@/lib/export-name-settings";
import { downloadLabel, formatFor, readFormatChoice, rememberFormat } from "@/lib/export-format-choice";
import { bothEars, LOUDNESS_NOTE, loudnessText, signedDb } from "@/lib/eq-loudness";
import { LOUDER_GAIN_DB, LOUDER_MEANING } from "@/lib/louder-mode";
import { Segmented } from "@/components/kit";
import { labelEqFile, type ExportAbout } from "@/lib/export-label";
import { CHANNEL_MATCH_WIDEBAND_REFERENCE_BANDS } from "@/lib/channel-match-ranking";
import type { Point } from "@/lib/curves";
import { candidateKey, fitsWithinBandLimit } from "@/lib/eq-recommendation";
import { FIT_BANDS, JOINT_FITTER, WEB_FIT_CANDIDATE_COUNT, fitSampleRate, fitterLabel, fitterName, isLouderFit, isPeqdbMethod, sampleRateLabel, type EqSampleRate, type FitterSettings } from "@/lib/fitter-settings";
import type { HeadphoneMeasurement } from "@/lib/measurement";
import { PERSONAL_AREA_TITLE } from "@/lib/personal-area";
import { buildPlatformEq, earSetupExportNote, easedHighsNote, EXPORT_DESTINATIONS, MAX_STACKED_EXTRA_ATTENUATION_DB, supportsContents, type EqExportFile, type ExportDestination, type QudelixModel } from "@/lib/platform-eq-export";
import { levelMatchedExportFit, type FinalizedVariant } from "@/lib/preference-finalize";
import { useQudelixChoice, type QudelixChoice } from "@/lib/qudelix-choice";
import { FIRST_TARGET_ID } from "@/lib/tuning-target-options";
import { headroomNote, scoringTarget } from "@/lib/headroom-mode";
import { quickPlusLimits, type EqDeviceLimits } from "@/lib/use-generated-eq-results";
import SetupOffer from "@/components/setup-offer";
import { newSetup, setupChanges, setupSeen, type SharedSetup } from "@/lib/shared-setup";
import { TargetSetup, type TargetStart } from "./tuning-baseline-picker";
import "./quick-autoeq.css";

/** The fits ranked as Export ranks them: measured error at the best overall level, closest first, and the one to suggest. */
export function rankQuickFits(variants: FinalizedVariant[], raw: Point[], target: Point[], limit: number) {
  const goal = scoringTarget(variants, raw, target);
  const fits = variants.map(fit => ({ ...fit, rms: levelMatchedExportFit(raw, goal.points, fit.filters, fitSampleRate(fit)).rms })).sort((a, b) => a.rms - b.rms);
  const { best = fits[0] } = fitsWithinBandLimit(fits, limit), louder = fitsWithinBandLimit(fits.filter(isLouderFit), limit).best;
  // How much louder the download plays. A few headphones leave nothing to win back, and then there is no choice to show.
  const loudness = (fit: FinalizedVariant) => bothEars(buildPlatformEq({ destination: "txt", contents: "main", model: "5k", fit, mainLimit: fit.filters.length }, MAIN_NAME).loudness);
  const gain = louder && !isLouderFit(best) ? loudness(louder) - loudness(best) : 0;
  return { fits, best, goal, louder: louder && gain >= LOUDER_GAIN_DB ? { fit: louder, gain } : undefined };
}

type Result = {
  variants: FinalizedVariant[]; raw: Point[]; target: Point[]; headphones: string; targetName: string; about: ExportAbout; match?: ChannelMatch;
  fitter: FitterSettings; limits: EqDeviceLimits; isSaved: (fit: FinalizedVariant) => string;
};
type Props = {
  ranking: import("./target-picker").TargetRanking;
  /** False until this browser’s saved headphones have been read. */
  ready: boolean; headphones: HeadphoneMeasurement | null; targetId: string; /** A target imported in Advanced Tuning. */ ownTarget?: { id: string; name: string; creator: string; points: Point[]; privateCopy?: boolean }; busy: boolean; /** The suggested EQ is ready and the others are still being made. */ making: boolean; progress: number; message: string; result: Result | null; replacesEdits: boolean;
  onGenerate: (headphones: HeadphoneMeasurement, target: { id: string; name: string; points: Point[] }) => void; onChange: () => void;
  /** The fit chosen instead of the best one. */ pick?: string; onManualPick: (key?: string) => void;
  onPick: (fit: FinalizedVariant) => void; /** `recorded`: a download that is recorded itself follows, so the save needs no research copy of its own. */
  onSave: (fit: FinalizedVariant, recorded?: boolean) => boolean; onDownload: (file: EqExportFile, fit: FinalizedVariant) => void;
  /** Pauses the page player before a separate listening comparison opens. */
  onCompare: () => void;
  sampleRate: EqSampleRate;
  /** Fits the same headphones and target again for another rate. */
  onSampleRate: (rate: EqSampleRate) => void;
  disclosure: string; advancedHref: string; compare: ReactNode; player: ReactNode;
};

const MAIN_NAME = "quick-autoeq";
/** Plain TXT formats hold one EQ for both ears, so their Channel Match comes as an Equalizer APO TXT, which keeps the two sides. */
const matchFormat = (destination: ExportDestination) => formatFor(destination, "match");
/** The Qudelix the listener chose last time, if that was the last format chosen. */
const lastQudelix = () => { const last = readFormatChoice(); return last?.destination === "qudelix" ? last.model : undefined; };
/** Qudelix's Main EQ and Channel Match files are two banks of one preset. */
function QuickSave({ fit, qudelix, device, onDevice, result, busy: fitting, sampleRate, onSampleRate, onSave, onDownload, disclosure }: Pick<Props, "busy" | "sampleRate" | "onSampleRate"> & {
  fit: FinalizedVariant; qudelix?: QudelixChoice; /** The Qudelix the page works for, which this part starts with. */ device?: QudelixModel; onDevice: (model?: QudelixModel) => void;
  result: Result; onSave: Props["onSave"]; onDownload: Props["onDownload"]; disclosure: string;
}) {
  const { match, limits, headphones, targetName, about } = result, id = useId();
  const [first] = useState((): { destination: ExportDestination; model?: QudelixModel } => {
    const last = readFormatChoice();
    return { destination: device ? "qudelix" : last && last.destination !== "qudelix" ? last.destination : "equalizerapo", model: device ?? last?.model };
  });
  const eq = useEqExport({ basename: `${MAIN_NAME}-${fit.bands}band-${fit.method}`, fit, match, limits, onRecordedDownload: onDownload, about, start: { contents: "main", ...first } });
  const { destination, model } = eq;
  const canOpenPhoneEq = useAndroidShare();
  const pair = useEqExport({ basename: MAIN_NAME, match: destination === "qudelix" ? undefined : match, limits, about, start: { contents: "match", destination: matchFormat(first.destination) } });
  const easy = destination === "easy-effects-json" || destination === "easyeffects";
  const combined = useEqExport({ basename: MAIN_NAME, fit, match: easy ? match : undefined, limits, about,
    start: { contents: "both", destination: "easy-effects-json" } });
  const setupNote = earSetupExportNote(destination, eq.setup);
  const phone = destination === "phone-eq" || destination === "qudelix";
  // The Qudelix files hold whichever EQ fits the device best, so they wait for all of them and for the choice.
  const choosing = destination === "qudelix" && !qudelix, busy = fitting || choosing;
  const saveFit = qudelix?.fit ?? fit;
  const saved = result.isSaved(saveFit), key = candidateKey(saveFit);
  /** The EQ that was just downloaded. A copy on this site is offered then, and only made when the listener asks. */
  const [got, setGot] = useState<{ key: string; recorded: boolean }>();
  const downloaded = got?.key === key, savedNote = useRef<HTMLParagraphElement>(null), moveFocus = useRef(false);
  useEffect(() => { if (saved && moveFocus.current) savedNote.current?.focus({ preventScroll: true }); moveFocus.current = false; }, [saved]);
  /** A download that is recorded itself needs no research copy of the saved EQ. */
  const keep = () => { moveFocus.current = true; if (!onSave(saveFit, downloaded && got.recorded)) moveFocus.current = false; };
  const hasDownloaded = (recorded = false) => setGot({ key, recorded: recorded || downloaded && got.recorded });
  const levels = choosing ? undefined : qudelix ?? eq.exported;
  const eqIssue = choosing ? undefined : qudelix ? qudelix.issue : eq.issue;
  const matchIssue = !match ? "Channel Match needs a left and a right measurement. Choose Change, then add both files."
    : qudelix ? qudelix.matchIssue ?? qudelix.issue : pair.issue;
  function chooseFormat(next: ExportDestination) {
    rememberFormat({ destination: next, model });
    onDevice(next === "qudelix" ? model : undefined);
    eq.setDestination(next);
    pair.setDestination(matchFormat(next));
  }
  const qudelixCopy = (file: EqExportFile, settings?: NameSettings) => labelEqFile(file, { ...about, part: "both", destination: "qudelix", fit: saveFit }, undefined, settings);
  const names = (settings: NameSettings) => qudelix ? [qudelix.mainFile, qudelix.matchFile].flatMap(file => file ? [qudelixCopy(file, settings).filename] : []) : [...eq.names(settings), ...pair.names(settings), ...(easy && match ? combined.names(settings) : [])];
  function downloadQudelix(file: EqExportFile) {
    const own = qudelixCopy(file);
    downloadLocalFile(own.filename, own.text, own.mime);
  }
  function downloadEq() {
    hasDownloaded(!qudelix && !!eq.recorded);
    const file = qudelix?.mainFile;
    if (file) downloadQudelix(file);
    else if (!qudelix) eq.download();
  }
  function downloadMatch() {
    const file = qudelix?.matchFile;
    if (file) downloadQudelix(file);
    else if (!qudelix) pair.download();
  }
  return <div className="qa-save">
    <label className="qa-field"><span>Format</span><select value={destination} aria-describedby={`${id}-help`} onChange={event => chooseFormat(event.target.value as ExportDestination)}>
      {(Object.entries(EXPORT_DESTINATIONS) as [ExportDestination, string][]).map(([value, name]) => <option key={value} value={value}>{value === "qudelix" ? "YYEQ 5K (Qudelix hardware)" : value === "phone-eq" ? "YYEQ PhoneEQ (Android system EQ)" : name}</option>)}
    </select></label>
    <EqSampleRateField compact value={sampleRate} onChange={onSampleRate}/>
    {(qudelix || choosing) && <>
      <label className="qa-field"><span>Model</span><select value={model} onChange={event => { const next = event.target.value as QudelixModel; rememberFormat({ destination, model: next }); eq.setModel(next); onDevice(next); }}><option value="5k">Qudelix 5K</option><option value="5k-plus">Qudelix 5K Plus</option></select></label>
      {!qudelix?.score && <p className="qa-note">Use these files in <strong>YYEQ 5K</strong> for your Qudelix. For system-wide Android EQ, choose <strong>YYEQ PhoneEQ</strong> above.</p>}
      {qudelix?.fit && qudelix.fit !== fit && <p className="qa-note">This export uses the best compatible {qudelix.fit.filters.length}-band fit for the selected model{qudelix.matchFile ? " with room for Channel Match" : ""}.</p>}
    </>}
    {levels?.loudness && levels.mainPreampDb !== undefined && <p className="qa-note" title={LOUDNESS_NOTE}>Preamp <b>{signedDb(levels.mainPreampDb)}</b> · Loudness change <b>{loudnessText(levels.loudness)}</b>{qudelix?.matchFile && ", both files together"}{easy && match && ", EQ alone"}</p>}
    {setupNote && <p className="qa-note" role="status">{setupNote}</p>}
    {choosing && <p className="qa-note" role="status">Choosing the best EQ for your Qudelix…</p>}
    {qudelix?.capGainRecoveredDb !== undefined && <p className="qa-note" role="status">{MAX_STACKED_EXTRA_ATTENUATION_DB} dB cap applied. Recovered {qudelix.capGainRecoveredDb.toFixed(2)} dB of gain in the combined export.</p>}
    {!!qudelix?.easedHighsDb && <p className="qa-note" role="status">{easedHighsNote(qudelix.easedHighsDb)}</p>}
    <div className="qa-actions">
      <button type="button" className="pt-btn pt-primary" disabled={busy || !!eqIssue} onClick={downloadEq}><Download size={18} aria-hidden="true"/>{downloadLabel(destination, model)}</button>
      <button type="button" className="pt-btn" disabled={busy || !!matchIssue} aria-describedby={`${id}-match`} onClick={downloadMatch}><Download size={18} aria-hidden="true"/>Download Channel Match</button>
    </div>
    {easy && match && <div className="qa-actions">
      <button type="button" className="pt-btn pt-primary" disabled={busy || !!combined.issue} onClick={() => {
        hasDownloaded();
        combined.download();
      }}><Download size={18} aria-hidden="true"/>Download EQ + Channel Match (JSON)</button>
    </div>}
    {easy && match && combined.exported && <p className="qa-note" title={LOUDNESS_NOTE}>Loudness change <b>{loudnessText(combined.exported.loudness)}</b>, EQ and Channel Match together</p>}
    {easy && match && combined.exported && !!combined.easedHighsDb && <p className="qa-note" role="status">{easedHighsNote(combined.easedHighsDb)}</p>}
    <ExportNameEditor names={names}/>
    <p className="qa-note" id={`${id}-match`}>{matchIssue ? matchIssue
      : qudelix?.score ? <>Import both files in <strong>YYEQ 5K</strong>. USR holds {Math.min(10, fit.filters.length)} Main filters. SPK holds {fit.filters.length > 10 && <>the other {fit.filters.length - 10} Main filters and </>}{qudelix.score.count} matching filters per ear.</>
      : qudelix ? <>Import the EQ into <strong>Main EQ (USR)</strong> and Channel Match into <strong>Channel Match (SPK)</strong>. Use both files for this fit.</>
      : destination === "phone-eq" ? <>Use <strong>Open in PhoneEQ</strong> to send the EQ and Channel Match together as one preset{canOpenPhoneEq ? "." : " from your Android phone."}</>
      : easy ? <>Import the combined JSON once in EasyEffects under Output → Presets. It includes both stages. The separate Channel Match download is also JSON{destination === "easyeffects" ? " because APO TXT only carries the shared EQ here" : ""}.</>
      : supportsContents(destination, "match") ? <><strong>Channel Match</strong> evens out your left and right sides. Use it alongside the EQ.</>
      : <><strong>Channel Match</strong> evens out your left and right sides. Channel Match downloads as an Equalizer APO TXT for this format.</>}</p>
    {destination === "phone-eq" && !busy && <div className="qa-actions">
      <OpenInPhoneEq className="pt-btn" eq={{ name: `${headphones} · ${targetName}`, filters: fit.filters, preamp: fit.preamp, match, sampleRate: fit.sampleRate }} onShared={() => hasDownloaded()}/>
    </div>}
    {easy && match && combined.issue && !matchIssue && <p className="qa-note" role="status">{combined.issue}</p>}
    {eqIssue && <p className="qa-note" role="status">{eqIssue}</p>}
    {saved && <p className="pt-saved-note" role="status" ref={savedNote} tabIndex={-1}><Check size={18} aria-hidden="true"/><span>Kept in {PERSONAL_AREA_TITLE} as <strong>{saved}</strong>. <Link href="/shootout?tab=eqs" prefetch={false}>Open {PERSONAL_AREA_TITLE}</Link></span></p>}
    {(qudelix ? [] : [eq.shown, pair.shown, easy && match && combined.shown]).map((shown, i) => shown && <div key={i} className="qa-shown">
      <p className="qa-note" role="status">{shown.message}</p>
      {shown.files && <div className="qa-actions">{shown.files.map(item => <a key={item.filename} className="pt-btn" download={item.filename} href={`data:${item.mime};charset=utf-8,${encodeURIComponent(item.text)}`}>{item.label}</a>)}</div>}
    </div>)}
    {!saved && (downloaded || phone) && <div className="qa-keep">
      <p className="qa-note" role="status">{phone ? "The YYEQ app can load this EQ from your copy on this site." : "Want to find this EQ here later?"}</p>
      <button type="button" className="pt-btn" disabled={busy} onClick={keep}><Save size={16} aria-hidden="true"/>Keep a copy in {PERSONAL_AREA_TITLE}</button>
    </div>}
    {phone && <PhoneAppStatus app={destination} saved={!!saved}/>}
    <details className="qa-more"><summary>How to use these files, and what is kept</summary>
      {qudelix?.score && <p>The 5K Plus has 30 slots per ear. We compare both ears with the target at {sampleRateLabel(fitSampleRate(fit))} after rounding the filters. Both ears share one volume adjustment. The scores show RMS error in dB. The first 10 Main filters go in USR. Any remaining Main filters go in both sides of SPK alongside Channel Match.</p>}
      <p>{LOUDNESS_NOTE}</p>
      <p id={`${id}-help`}>{eq.help ?? "Import this TXT in your EQ app."}</p>
      <p>A download only gives you the file. If you also keep a copy, the EQ stays in {PERSONAL_AREA_TITLE} in this browser, where you can listen with it or download it again. If you turned on <a href="/account-sync">Sync</a>, your other devices get it too.</p>
      {!saved && !downloaded && !phone && <button type="button" className="pt-btn" disabled={busy} onClick={keep}><Save size={16} aria-hidden="true"/>Keep a copy in {PERSONAL_AREA_TITLE}</button>}
      <p>{disclosure}</p>
    </details>
  </div>;
}

// Keep sub-hundredth fits distinguishable in both the result and the comparison list.
function fitDistance(rms: number) {
  if (rms > 0 && rms < .0005) return "<0.001";
  return rms.toFixed(rms > 0 && rms < .0095 ? 3 : 2);
}

function OtherFits({ fits, best, chosen, limit, onPick, onListen }: { onListen: (fit: FinalizedVariant) => void; fits: FinalizedVariant[]; best: FinalizedVariant; chosen: FinalizedVariant; limit: number; onPick: Props["onPick"] }) {
  const closest = fits[0].rms, furthest = Math.max(closest + .5, ...fits.map(fit => fit.rms));
  return <details className="qa-fits"><summary>Compare all {fits.length} fits</summary>
    <p className="qa-note">These scores compare Main EQ alone, before device rounding and Channel Match. Your Main EQ limit is {limit} filters.</p>
    <p className="qa-note">Listen compares a fit with your selection. Choose a song, then switch between the two before deciding.</p>
    <div role="group" aria-label="All fits">{FIT_BANDS.map(bands => <div key={bands} className="qa-fit-group"><h3>{bands} bands</h3>{fits.filter(fit => fit.bands === bands).map(fit =>
      <div className="qa-fit-row" key={candidateKey(fit)}>
      <button type="button" aria-pressed={candidateKey(fit) === candidateKey(chosen)} onClick={() => onPick(fit)}>
        <span>{fitterLabel(fit).split(" · ").slice(0, -1).join(" · ")}{candidateKey(fit) === candidateKey(best) && <b>Best Main EQ</b>}{isPeqdbMethod(fit.method) && fit.engine !== "peqdb" && <small>Backup method used</small>}</span>
        <i aria-hidden="true" style={{ inlineSize: `${Math.round(100 * fit.rms / furthest)}%` }}/><em>{fitDistance(fit.rms)} dB</em>
      </button>
      {candidateKey(fit) !== candidateKey(chosen) && <button type="button" className="pt-btn qa-listen" aria-label={`Listen to ${fitterLabel(fit)} against ${fitterLabel(chosen)}`} onClick={() => onListen(fit)}>Listen</button>}
      </div>)}</div>)}</div>
  </details>;
}

export default function QuickAutoEq({ ranking, ready, headphones, targetId, ownTarget, busy, making, progress, message, result, replacesEdits, onGenerate, onChange, pick: manualKey, onManualPick: setManualKey, onPick, onSave, onDownload, onCompare, sampleRate, onSampleRate, disclosure, advancedHref, compare, player }: Props) {
  /** The two EQs in the listening window. `aim`: they are the two choices of Aim for. */
  const [audition, setAudition] = useState<{ pair: [FinalizedVariant, FinalizedVariant]; aim: boolean } | null>(null);
  const [pairPending, setPairPending] = useState(false);
  const [choice, setChoice] = useState<TargetStart>({ mode: "target", measurement: headphones, target: null });
  // The editor restores its headphones a moment after the first render; take them while nothing has been chosen here.
  const [restored, setRestored] = useState(headphones);
  if (headphones !== restored) { setRestored(headphones); if (headphones && !choice.measurement) setChoice({ ...choice, measurement: headphones }); }
  const { measurement, target } = choice;
  // The preview is the same All-Band Fit the editor starts from. It stays here until Generate is pressed.
  const [preview, setPreview] = useState<{ measurement: HeadphoneMeasurement; target: TargetStart["target"]; filters?: PeqFilter[] } | null>(null);
  useEffect(() => {
    if (!measurement?.points.length || !target) return;
    const request = new AbortController();
    fitAutoEqAsync({ raw: measurement.points, targets: [target.points], kind: "shootout", ...JOINT_FITTER, headphoneType: measurement.type, sampleRate: 48000 }, request.signal)
      .then(([fit]) => { if (!request.signal.aborted) setPreview({ measurement, target, filters: fit.filters }); })
      .catch(() => { if (!request.signal.aborted) setPreview({ measurement, target }); });
    return () => request.abort();
  }, [measurement, target]);
  const previewed = preview?.measurement === measurement && preview?.target === target ? preview : null;
  const { variants, raw, target: goal, limits: savedLimits, match } = result ?? {};
  const [device, setDevice] = useState(lastQudelix);
  // Each result starts with the format chosen last, so a Qudelix owner gets the files of that Qudelix from the start.
  if (!result) { const last = lastQudelix(); if (device !== last) setDevice(last); }
  // The window belongs to its result. Another tab can take that away while the window is open.
  if (!result && audition) setAudition(null);
  const automaticMatch = !!match && match.channelMatchMode !== "custom";
  const limits = useMemo(() => device === "5k-plus" && savedLimits && automaticMatch
    ? quickPlusLimits(savedLimits) : savedLimits, [device, savedLimits, automaticMatch]);
  const ranked = useMemo(() => variants && raw && goal && limits && rankQuickFits(variants, raw, goal, limits.mainBands),
    [variants, raw, goal, limits]);
  const manual = manualKey ? ranked?.fits.find(fit => candidateKey(fit) === manualKey) : undefined;
  const preferred = manual ?? ranked?.best;
  const qudelixSettings = useMemo(() => device && !making && ranked && preferred && limits
    ? { preferred, ranked: ranked.fits, manual: !!manual, target: ranked.goal.points, match, limits, model: device, basename: MAIN_NAME }
    : undefined, [device, making, ranked, preferred, manual, match, limits]);
  const qudelix = useQudelixChoice(qudelixSettings);
  const score = qudelix?.score;
  const chosen = score?.fit ?? preferred;
  // Selecting a model can also change the Main fit. Keep the editor's audition on the displayed method and size.
  useEffect(() => {
    if (chosen && result && (chosen.method !== result.fitter.method || chosen.bands !== result.fitter.bands)) onPick(chosen);
  }, [chosen, result, onPick]);
  const curves = useMemo<EqPreviewCurves | null>(() => raw && goal && chosen ? eqPreviewCurves(raw, goal, chosen.filters, fitSampleRate(chosen))
    : measurement?.points.length ? eqPreviewCurves(measurement.points, target?.points, previewed?.filters) : null, [raw, goal, chosen, measurement, target, previewed]);
  const before = useMemo(() => raw && ranked ? levelMatchedExportFit(raw, ranked.goal.points, []).rms : 0, [raw, ranked]);
  const heading = useRef<HTMLHeadingElement>(null), done = !!result;
  useEffect(() => { if (done) heading.current?.focus({ preventScroll: true }); }, [done]);
  // A finished AutoEQ stays when other headphones or another target were chosen elsewhere. They are offered beside it.
  const [offer, setOffer] = useState<SharedSetup | null>(null);
  useEffect(() => { if (done) queueMicrotask(() => setOffer(newSetup("quick-result"))); }, [done]);
  const offered = done ? setupChanges(offer, headphones, targetId) : null;
  /** Back to the choices, which open with whatever was chosen last. */
  function change() { setOffer(null); onChange(); }
  const fitting = !result && !!measurement && !!target && !previewed;
  function listen(first: FinalizedVariant, second: FinalizedVariant, aim = false) {
    onCompare();
    setAudition({ pair: [first, second], aim });
  }
  /** Choosing the best fit is the same as no choice of one's own. A 5K Plus may start from another fit, so there only Aim for means that. */
  function choose(fit: FinalizedVariant, aim = false) {
    const best = !!ranked && candidateKey(fit) === candidateKey(ranked.best);
    setManualKey(best && (aim || device !== "5k-plus") ? undefined : candidateKey(fit));
  }
  const context = result && { headphones: result.headphones, target: result.targetName };
  return <div className="pt-content qa-page">
    {audition && context && result && <GeneratedEqComparison quick variants={audition.pair}
      quickText={{ title: "Listen before choosing", labels: [fitterLabel(audition.pair[0]), fitterLabel(audition.pair[1])] }}
      context={context} signature={generatedSignature(context, audition.pair)} sharedMatch={result.match}
      onClose={() => setAudition(null)} onChoose={fit => { choose(fit, audition.aim); setAudition(null); }}/>}
    <header className="qa-top">
      <h1>Quick AutoEQ</h1>
      <p>{result ? "Listen with or without EQ." : "AutoEQ matches your headphones to the sound you choose."}</p>
      {result && compare}
    </header>
    <div className="qa-body">
      <EqCurvePreview curves={curves} working={busy ? <div className="pt-generating" role="status"><span>Generating AutoEQ · fit {Math.min(progress + 1, WEB_FIT_CANDIDATE_COUNT)} of {WEB_FIT_CANDIDATE_COUNT}</span><progress className="pt-finalize-progress" max={WEB_FIT_CANDIDATE_COUNT} value={progress} aria-label="Generating AutoEQ"/></div>
        : fitting ? <div className="pt-generating" role="status"><span>Drawing your AutoEQ…</span><i aria-hidden="true"/></div> : null}/>
      <section className="qa-panel" aria-label={result ? "Your AutoEQ" : "Set up AutoEQ"}>
        {result && ranked && chosen && limits ? <div className="qa-result">
          <h2 ref={heading} tabIndex={-1}>{busy ? `Fitting for ${sampleRateLabel(sampleRate)}…` : "Your AutoEQ Is Ready"}</h2>
          <p className="qa-pair"><strong>{result.headphones}</strong> matched to <strong>{result.targetName}</strong> <button type="button" className="pt-link-button" onClick={change}><Pencil size={14} aria-hidden="true"/>Change</button></p>
          {offered && <SetupOffer setup={offered} onUse={change} onDismiss={() => { setupSeen("quick-result"); setOffer(null); }}/>}
          <p className="qa-fit" role="status">
            <strong>{manual ? isLouderFit(manual) ? fitterName(manual) : "Your pick" : qudelix?.balancePreferred ? "Better channel balance" : score ? "Best 5K Plus fit" : "Best fit"}</strong> ·{" "}
            {score ? <>{chosen.filters.length} Main + {score.count} Channel Match filters per ear.{" "}
              <b>{fitDistance(score.rms)} dB</b> from target.</>
              : <>{isLouderFit(chosen) && manual ? `${chosen.bands} bands` : fitterLabel(chosen)}. Typical distance from the target: {before.toFixed(1)} dB before, <b>{fitDistance(chosen.rms)} dB with AutoEQ</b>.</>}
            {manual && !isLouderFit(manual) && <> <button type="button" className="pt-link-button" onClick={() => setManualKey(undefined)}>Back to best fit</button></>}
          </p>
          {(ranked.louder || making) && <div className="qa-aim">
            <Segmented label="Aim for" value={manual ? isLouderFit(manual) ? "louder" : "other" : "close"} onChange={aim => setManualKey(aim === "louder" ? candidateKey(ranked.louder!.fit) : undefined)}
              options={[{ value: "close", label: "Closest match" }, { value: "louder", label: <>Louder <small>{ranked.louder ? signedDb(ranked.louder.gain) : "soon"}</small></>, disabled: !ranked.louder }]}/>
            {isLouderFit(chosen) && <p className="qa-note">Louder {LOUDER_MEANING}</p>}
          </div>}
          {ranked.goal.limit !== null && <p className="qa-note">{headroomNote(ranked.goal.limit)}</p>}
          {!making && !ranked.fits.some(fit => fit.method === JOINT_FITTER.method) && <p className="qa-note" role="status">All-Band Fit couldn’t be made. Reload the page to try again.</p>}
          {qudelix?.matchRms && <div className="qa-note" role="status">
            <div><strong>Channel Match RMS</strong> · {qudelix.matchRms.recommended.toFixed(3)} dB · 100 Hz–10 kHz · used by Recommended</div>
            <div><strong>Wideband L/R RMS</strong> · {qudelix.matchRms.wideband.toFixed(2)} dB · 20 Hz–20 kHz, weighted · Recommended guard above {CHANNEL_MATCH_WIDEBAND_REFERENCE_BANDS} bands</div>
          </div>}
          <QuickSave fit={chosen} qudelix={qudelix} device={device} onDevice={setDevice} result={result} busy={busy} sampleRate={sampleRate} onSampleRate={onSampleRate} onSave={onSave} onDownload={onDownload} disclosure={disclosure}/>
          {making ? <div className="qa-making">
            <span>Making the other EQs to compare · {progress} of {WEB_FIT_CANDIDATE_COUNT}</span>
            <progress className="pt-finalize-progress" max={WEB_FIT_CANDIDATE_COUNT} value={progress} aria-label="Making the other EQs"/>
          </div> : <>
            {ranked.louder && <div className="qa-actions">
              <button type="button" className="pt-btn" onClick={() => listen(ranked.best, ranked.louder!.fit, true)}>Listen to Closest match and Louder</button>
            </div>}
            <OtherFits onListen={fit => listen(chosen, fit)} fits={ranked.fits} best={ranked.best} chosen={chosen} limit={limits.mainBands} onPick={fit => choose(fit)}/>
            <PeqdbComparison fit={chosen} variants={ranked.fits} context={{ headphones: result.headphones, target: result.targetName }} sharedMatch={result.match} onCompare={onCompare} onChoose={fit => choose(fit)}/>
          </>}
          <Link href={advancedHref} prefetch={false} className="pt-btn qa-adjust"><SlidersHorizontal size={16} aria-hidden="true"/>Advanced Tuning</Link>
          <Link href={advancedHref + "#tuning-export"} prefetch={false} className="pt-btn qa-adjust">All fits &amp; export</Link>
        </div> : <>
          {ready && <TargetSetup ranking={ranking} value={choice} onChange={setChoice} disabled={busy} pairedUpload tool="quick" onPairPendingChange={setPairPending} restoreTargetId={targetId !== "flat" ? targetId : FIRST_TARGET_ID} restoreTarget={ownTarget}/>}
          <div className="qa-go">
            <button type="button" className="pt-btn pt-primary qa-generate" disabled={busy || pairPending || !measurement || !target} onClick={() => { if (measurement && target) onGenerate(measurement, target); }}><Sparkles size={18} aria-hidden="true"/>{busy ? "Generating…" : "Generate AutoEQ"}</button>
            <p className="qa-note">{pairPending ? "Finish or cancel the paired upload first." : message || (!measurement ? "Find your model or add a file." : !target ? "Pick a target or import one." : replacesEdits ? "This replaces your adjustments in Advanced Tuning. Undo there brings them back." : "Ready to generate.")}</p>
          </div>
        </>}
      </section>
    </div>
    {result && player}
  </div>;
}
