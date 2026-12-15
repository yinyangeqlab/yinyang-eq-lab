"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button, Select, Surface, Tile } from "@/components/kit";
import PlayButton from "@/components/play-button";
import type { Point } from "@/lib/curves";
import type { PresetFilter } from "@/lib/peq-preset";
import { fitAutoEqAsync } from "@/lib/autoeq-client";
import { fitterLabel, readDefaultFitter, type FitterSettings } from "@/lib/fitter-settings";
import { listeningPool } from "@/lib/music-catalog";
import { musicDisplayTitle } from "@/lib/music-display";
import { libraryEqPreamp, saveLibraryEq } from "@/lib/music-library-eq";
import { BlindEqPlayer, EQ_COMPARISON_PLAY_EVENT, preparePassageLevelMatch } from "@/lib/blind-eq-audio";
import type { EqPreset } from "@/lib/blind-eq";
import { TUNING_PLAYBACK_EVENT, claimTuningPlayback } from "@/lib/tuning-playback-owner";
import { BLIND_ROUNDS, DRAFT_KEY, GUIDED_PROTOCOL, GUIDED_HEADROOM_DB, LEGACY_DRAFT_KEY, REGIONS, bandLabel, blindTally, changeBand, curveAt, exactEqText, exactFilters, frequencyGrid, freshAnswers, freshBands, guidedFilters, legacyGains, parseDraft, portableFilters, responseAt, type Answer, type Answers, type Band, type Baseline, type BlindOutcome, type BlindRound, type GuidedDraft, type Sound } from "@/lib/guided-tuning";
import { GuidedTuner, PASSAGE_MIN_SECONDS, pinkNoise, type Heard } from "@/lib/guided-tuning-audio";
import { GUIDED_RESEARCH_NOTICE, GUIDED_RESEARCH_NOTICE_VERSION, guidedResearchRecord } from "@/lib/guided-research";
import TuningBaselinePicker, { findSavedMeasurement, type TuningBaseline } from "../tuning-baseline-picker";
import GuidedGraph, { BandSquare } from "./guided-graph";

function focusStage(heading: HTMLHeadingElement | null) {
  if (!heading) return;
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: "start", behavior: "instant" });
}
function usePlaybackOwner(owner: "guided" | "blind", pause: () => void) {
  useEffect(() => {
    const claimed = (e: Event) => { if ((e as CustomEvent).detail !== owner) pause(); };
    const hidden = () => { if (document.hidden) pause(); };
    window.addEventListener(TUNING_PLAYBACK_EVENT, claimed);
    window.addEventListener(EQ_COMPARISON_PLAY_EVENT, pause);
    window.addEventListener("play", pause, true);
    window.addEventListener("pagehide", pause);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener(TUNING_PLAYBACK_EVENT, claimed);
      window.removeEventListener(EQ_COMPARISON_PLAY_EVENT, pause);
      window.removeEventListener("play", pause, true);
      window.removeEventListener("pagehide", pause);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [owner, pause]);
}
async function freezeBaseline(input: TuningBaseline, sampleRate: number, signal: AbortSignal, savedFitter?: FitterSettings): Promise<Baseline> {
  if (input.mode === "stock") return { mode: "stock", name: "Headphones as they are", sampleRate, filters: [], preamp: 0 };
  const { measurement, target } = input;
  if (!measurement || !target) throw Error("Choose a headphone measurement and a target.");
  const sorted = (points: Point[]) => [...points].sort((a,b) => a[0] - b[0]);
  const raw = measurement.points, points = sorted(target.points);
  const fitter: FitterSettings = savedFitter ? { method: savedFitter.method, bands: savedFitter.bands } : readDefaultFitter("tuning");
  const [fit] = await fitAutoEqAsync({ raw, targets: [points], kind: "shootout", ...fitter, headphoneType: measurement.type, sampleRate }, signal);
  if (!fit?.filters.length) throw Error("The headphone match could not be prepared. Try another measurement or target.");
  const filters = fit.filters.map(f => ({ ...f, type: f.type ?? "PK" as const }));
  const appliedPreamp = libraryEqPreamp(filters, fit.preamp);
  if (appliedPreamp - GUIDED_HEADROOM_DB < -60) throw Error("This fit exceeds the available playback headroom. Try another target or tune your headphones as they are.");
  const base: Baseline = { mode: "target", name: target.name, headphone: measurement.name || measurement.device,
    measurementId: measurement.id, targetId: target.id, sampleRate, filters, preamp: appliedPreamp, localOnly: !!target.localOnly,
    fit: { ...fitter, engine: fit.engine, engineVersion: fit.engineVersion, fallback: !!fit.fallbackReason } };
  if (!base.localOnly) {
    const grid = frequencyGrid();
    base.target = grid.map(hz => [hz, curveAt(points, hz) - curveAt(points, 1000)]);
    base.predicted = grid.map(hz => [hz, curveAt(raw, hz) + responseAt(hz, filters, sampleRate)]);
  }
  return base;
}
type Source = string;
const soundName = (s: Sound) => s.kind === "noise" ? "Pink noise" : s.name;
/** The passage selector value for a saved sound, or "" when its library track is no longer offered. */
const sourceFor = (s: Sound): Source => s.kind === "noise" ? "noise" : s.kind === "file" ? "file" :
  listeningPool.some(row => row.filename === s.trackKey) ? s.trackKey ?? "" : "";
const sameSound = (a: Sound, b: Sound) => a.kind === "noise" ? b.kind === "noise" : b.kind === a.kind && a.digest === b.digest;
/** Two fits give the same starting sound when every filter and the preamp agree to well under what anyone can hear. */
function sameStart(a: Baseline, b: Baseline) {
  return a.filters.length === b.filters.length && Math.abs(a.preamp - b.preamp) < .05 && a.filters.every((f, i) => {
    const g = b.filters[i];
    return f.type === g.type && Math.abs(f.hz - g.hz) < .5 && Math.abs(f.gain - g.gain) < .05 && Math.abs(f.q - g.q) < .005;
  });
}
const newRunId = () => crypto.randomUUID();
async function loadSound(audio: GuidedTuner, source: Source, file: File | null, signal: AbortSignal, original?: Sound): Promise<Sound> {
  if (original?.kind === "noise" || (!original && source === "noise")) {
    const seed = original?.kind === "noise" ? original.seed : crypto.getRandomValues(new Uint32Array(1))[0] || 1;
    audio.load(pinkNoise(audio.context, seed));
    return { kind:"noise", seed };
  }
  let bytes: ArrayBuffer, desc: Exclude<Sound, {kind:"noise"}>;
  if (original?.kind === "file" || !original && source === "file") {
    if (!file) throw Error("Choose the original audio file to play this passage.");
    bytes = await file.arrayBuffer();
    desc = { kind: "file", name: file.name.slice(0,255), digest: "" };
  } else {
    const key = original?.kind === "track" ? original.trackKey : source;
    const track = listeningPool.find(row => row.filename === key);
    if (!track) throw Error("This run’s library track is unavailable. Start a new tuning to choose another sound.");
    const r = await fetch(track.fileUrl, {signal});
    if (!r.ok) throw Error("This passage could not be loaded. Retry, or choose another sound.");
    bytes = await r.arrayBuffer();
    desc = {kind:"track", name: musicDisplayTitle(track.title), trackKey: track.filename, digest:""};
  }
  desc.digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b=>b.toString(16).padStart(2,"0")).join("");
  if (original && original.digest !== desc.digest) throw Error("This audio differs from the original passage. Select the original file, or start a new run.");
  const buffer = await audio.context.decodeAudioData(bytes);
  if (buffer.duration < PASSAGE_MIN_SECONDS) throw Error("Choose a sound at least five seconds long.");
  audio.load(buffer);
  return desc;
}
function download(filename: string, contents: string) {
  const url = URL.createObjectURL(new Blob([contents], {type:"text/plain"}));
  const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const describe = (b: Baseline) => b.mode === "stock" ? b.name :
  [b.headphone, b.name, b.fit && fitterLabel(b.fit), b.fit?.fallback && "fallback fit"].filter(Boolean).join(" · ");
const startNameFor = (b: Baseline) => b.mode === "stock" ? "your headphones as they are" : b.name;

export default function GuidedTuning() {
  const [ready, setReady] = useState(false), [saved, setSaved] = useState<GuidedDraft | null>(null);
  const [old, setOld] = useState<Record<string, number> | null>(null), [draft, setDraft] = useState<GuidedDraft | null>(null);
  const [baseline, setBaseline] = useState<TuningBaseline>({mode:"stock"});
  const [source, setSource] = useState<Source>("noise"), [file,setFile] = useState<File | null>(null);
  /** The saved run being reopened. While set, the setup shows its original choices and asks for anything missing. */
  const [resuming, setResuming] = useState<GuidedDraft | null>(null), [pickerKey, setPickerKey] = useState(0);
  const [volume,setVolume] = useState(.5), [playing,setPlaying] = useState(false), [heard,setHeard] = useState<Heard>("tuned");
  const [busy,setBusy] = useState(false), [message,setMessage] = useState(""), [auditioned,setAuditioned] = useState("");
  const [storageError,setStorageError] = useState(false);
  const [engine, setEngine] = useState<GuidedTuner | null>(null);
  const tuner = useRef<GuidedTuner | null>(null), loading = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null), playRequest = useRef(0);
  const hadStoredDraft = useRef(false);
  const stop = useCallback(() => { ++playRequest.current; tuner.current?.pause(); setPlaying(false); }, []);
  const dropRemovedDraft = useCallback(() => {
    hadStoredDraft.current = false;
    loading.current?.abort(); loading.current = null;
    stop(); void tuner.current?.close(); tuner.current = null;
    setEngine(null); setDraft(null); setSaved(null); setFile(null); setResuming(null); setBusy(false);
    setBaseline({mode:"stock"}); setSource("noise"); setAuditioned(""); setOld(null);
    setMessage("The saved tuning was cleared in another tab.");
  }, [stop]);
  usePlaybackOwner("guided", stop);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Read browser-only storage after hydration.
    try { const stored = localStorage.getItem(DRAFT_KEY); hadStoredDraft.current = stored !== null; setSaved(parseDraft(stored)); setOld(legacyGains(localStorage.getItem(LEGACY_DRAFT_KEY))); } catch { setStorageError(true); }
    setReady(true);
    function storageChanged(event: StorageEvent) {
      if (event.storageArea !== localStorage) return;
      if (event.key === DRAFT_KEY || event.key === null) {
        const current = localStorage.getItem(DRAFT_KEY);
        if (current === null && hadStoredDraft.current) dropRemovedDraft();
        else if (current !== null) { hadStoredDraft.current = true; setSaved(parseDraft(current)); }
      }
      if (event.key === LEGACY_DRAFT_KEY || event.key === null) setOld(legacyGains(localStorage.getItem(LEGACY_DRAFT_KEY)));
    }
    window.addEventListener("storage", storageChanged);
    return () => { window.removeEventListener("storage", storageChanged); loading.current?.abort(); stop(); void tuner.current?.close(); tuner.current = null; };
  }, [stop, dropRemovedDraft]);
  useEffect(() => {
    if (!draft) return;
    try {
      // A foreign tab can remove the key before its storage event reaches this tab.
      if (hadStoredDraft.current && localStorage.getItem(DRAFT_KEY) === null) return;
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); hadStoredDraft.current = true;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Surface storage failures from this particular write.
    catch { setStorageError(true); }
  }, [draft]);
  useEffect(() => { focusStage(heading.current); }, [draft?.stage, draft?.index, draft?.pass]);
  const signature = draft ? [draft.pass, draft.index, ...draft.bands.map(b => b.hz + ":" + b.gain)].join("/") : "";
  useEffect(() => {
    if (!draft) return;
    tuner.current?.setBands(draft.bands, heard, draft.index);
    if (playing && volume > 0 && draft.stage === "tune" && heard === "tuned") {
      const handle = setTimeout(() => { if (tuner.current?.playing) setAuditioned(signature); }, 500);
      return () => clearTimeout(handle);
    }
  }, [draft, heard, playing, signature, volume]);
  /** Opens the setup with the run's original target, measurement and passage selected, ready to continue. */
  function openResume(run: GuidedDraft) {
    setMessage(""); setFile(null); setResuming(run); setPickerKey(key => key + 1);
    const b = run.baseline;
    setBaseline(b.mode === "stock" ? {mode:"stock"} : {mode:"target", measurement:findSavedMeasurement(b.measurementId), target:null});
    setSource(sourceFor(run.sound));
  }
  function cancelResume() {
    setResuming(null); setMessage(""); setFile(null); setPickerKey(key => key + 1);
    setBaseline({mode:"stock"}); setSource("noise");
  }
  async function begin(resume?: GuidedDraft) {
    if (loading.current) return;
    setMessage("");
    if (resume?.stage === "result") { setDraft(resume); return; }
    const job = new AbortController(); loading.current = job; setBusy(true);
    let audio: GuidedTuner | undefined;
    try {
      audio = new GuidedTuner(volume, resume?.baseline.sampleRate);
      const rate = audio.context.sampleRate;
      if (rate < 32000 || rate > 384000 || resume && rate !== resume.baseline.sampleRate) throw Error("This output cannot play the saved sample rate. Select a compatible output or start a new run.");
      let frozen: Baseline;
      if (!resume) frozen = await freezeBaseline(baseline, rate, job.signal);
      else {
        // Continue only over the sound the run started from: the same choices, or ones that fit to the same filters.
        const saved = resume.baseline;
        if (baseline.mode !== saved.mode) throw Error(saved.mode === "stock" ? "This run started from your headphones as they are. Select that again to continue." : "This run started from a target. Select its headphone measurement and target to continue.");
        if (baseline.mode === "stock" || baseline.measurement?.id === saved.measurementId && baseline.target?.id === saved.targetId) frozen = saved;
        else {
          const refit = await freezeBaseline(baseline, rate, job.signal, saved.fit);
          if (!sameStart(refit, saved)) throw Error("This measurement and target make a different starting sound from the one you tuned over. Choose the ones you started with, or start a new tuning.");
          frozen = { ...saved, measurementId: refit.measurementId, targetId: refit.targetId, headphone: refit.headphone };
        }
      }
      const original = resume?.sound.kind === "noise" && source === "noise" ? resume.sound : undefined;
      const sound = await loadSound(audio, source, file, job.signal, original);
      if (job.signal.aborted) return;
      audio.setBase(frozen.filters, frozen.preamp);
      let next: GuidedDraft;
      if (!resume) next = {protocol:GUIDED_PROTOCOL, runId:newRunId(), baseline:frozen, sound, bands:freshBands(), answers:freshAnswers(), index:0, pass:1, stage:"tune"};
      else if (sameSound(sound, resume.sound)) next = { ...resume, baseline:frozen, sound:resume.sound };
      else {
        // A different passage keeps the bands, but blind rounds belong to the passage they were heard on.
        next = { ...resume, baseline:frozen, sound, blind:undefined, chosen:undefined, stage: resume.stage === "compare" ? "review" : resume.stage };
        setMessage("You chose a different passage, so the blind comparison will run again on it. Your band settings are kept.");
      }
      audio.setBands(next.bands, "tuned", next.index); await tuner.current?.close();
      if (job.signal.aborted) return;
      tuner.current = audio; setEngine(audio); audio = undefined;
      setHeard("tuned"); setAuditioned(""); setDraft(next); setSaved(null); setResuming(null);
    } catch (e) { if (!job.signal.aborted) setMessage(e instanceof Error ? e.message : "Could not load the sound. Try again."); }
    finally { await audio?.close(); if (loading.current === job) { loading.current = null; if (!job.signal.aborted) setBusy(false); } }
  }
  async function togglePlay() {
    if (playing) { stop(); return; }
    const audio = tuner.current; if (!audio) return;
    claimTuningPlayback("guided");
    const id = ++playRequest.current;
    try { const started = await audio.play(); if (id === playRequest.current) setPlaying(started); }
    catch { if (id === playRequest.current) { stop(); setMessage("Playback could not start. Try Play again."); } }
  }
  function changeVolume(v: number) { setVolume(v); tuner.current?.setVolume(v); }
  function edit(next: Band) {
    if (!draft) return;
    setHeard("tuned"); setDraft({...draft, bands:changeBand(draft.bands,draft.index,next), blind:undefined, chosen:undefined, savedId:undefined});
  }
  function finishBand(answer: Answer) {
    if (!draft) return;
    const i = draft.index, answers = draft.answers.slice() as Answers;
    const bands = answer === "skipped" ? changeBand(draft.bands, i, draft.first?.[i] ?? freshBands()[i]) : draft.bands;
    answers[i] = answer; setHeard("tuned"); setAuditioned("");
    if (i === 2) stop();
    setDraft({...draft, bands, answers, index:Math.min(i+1,2), stage:i===2?"review":"tune", blind:undefined, chosen:undefined, savedId:undefined});
  }
  function reopen(next: GuidedDraft) {
    stop(); setHeard("tuned"); setAuditioned(""); setMessage("");
    if (!tuner.current && next.stage !== "result") { setSaved(next); setDraft(null); }
    else setDraft(next);
  }
  function showSetup() {
    if (draft) setSaved(draft);
    stop(); void tuner.current?.close(); tuner.current = null; setEngine(null); setDraft(null); setMessage("");
  }
  if (!ready) return <main className="gt"><p role="status">Loading…</p></main>;
  if (!draft) {
    const r = resuming?.baseline;
    // What a resumed run still needs before it can continue. Each item asks the listener to choose it again.
    const missing = !resuming ? [] : [
      r?.mode === "target" && baseline.mode === "target" && !baseline.measurement && "Your headphone measurement" + (r.headphone ? " (" + r.headphone + ")" : ""),
      r?.mode === "target" && baseline.mode === "target" && !baseline.target && "Your target (" + r.name + ")",
      source === "" && "A listening passage, because " + soundName(resuming.sound) + " is no longer in the library",
      source === "file" && !file && (resuming.sound.kind === "file" ? "Your audio file (" + resuming.sound.name + ")" : "An audio file"),
    ].filter((item): item is string => !!item);
    return <main className="gt">
    <header className="gt-head"><h1>{resuming ? "Continue your last run" : "Guided personal EQ"}</h1><p>{resuming ? "Your run’s starting sound and passage are selected below. Check them, then continue where you left off." : "Shape bass, presence and treble by ear, then compare your EQ with the sound you started from."}</p></header>
    {saved && !resuming && <Surface className="gt-card"><h2>{saved.stage === "result" ? "Your last result" : "Continue your last run"}</h2>
      <p>{describe(saved.baseline)} · {soundName(saved.sound)}</p>
      <Button disabled={busy} onClick={()=>saved.stage === "result" ? void begin(saved) : openResume(saved)}>{saved.stage === "result" ? "Open saved result" : "Continue this run"}</Button></Surface>}
    {old && !resuming && <details className="gt-section"><summary>Earlier five-band tuning</summary><p>Your previous guide used fixed-frequency controls. These were your last settings.</p><p>{Object.entries(old).map(([k,v])=>k+" "+v+" dB").join(" · ")}</p><p>The earlier draft did not store its headphone fit. EQs you saved are available in <Link href="/you">My collection</Link>.</p></details>}
    <TuningBaselinePicker key={pickerKey} value={baseline} onChange={setBaseline} disabled={busy} restoreTargetId={r?.mode === "target" ? r.targetId : undefined}/>
    <section className="gt-section"><label className="gt-field">Listening passage<Select value={source} disabled={busy} onChange={e=>setSource(e.target.value)}>
      {source === "" && <option value="" disabled>Choose a passage</option>}
      <option value="noise">Pink noise</option><option value="file">Audio file from this device</option>
      {listeningPool.length>0 && <optgroup label="Library">{listeningPool.map(t=><option key={t.fileUrl} value={t.filename}>{musicDisplayTitle(t.title)} · {t.artist}</option>)}</optgroup>}
    </Select></label>
    {source==="file" && <label className="gt-field">{resuming?.sound.kind === "file" ? "Original audio file" : "Audio file"}<input type="file" accept="audio/*" disabled={busy} onChange={e=>setFile(e.target.files?.[0] ?? null)}/></label>}
    <p className="gt-quiet">The same passage loops as you tune. Start at a comfortable volume.</p>
    <p className="gt-quiet"><Link href="/glossary/methodology#personal-tuning">Tuning method and credits</Link></p></section>
    {missing.length > 0 && <div className="gt-section" role="status"><p>Before you continue, choose again:</p><ul>{missing.map(item => <li key={item}>{item}</li>)}</ul></div>}
    {message && <p className="gt-error" role="alert">{message}</p>}
    {storageError && <p role="status">Browser storage is unavailable. Download your finished EQ before leaving.</p>}
    <LocalNote/>
    <div className="gt-actions">{resuming
      ? <><Button weight="primary" disabled={busy || missing.length > 0} onClick={()=>void begin(resuming)}>{busy?"Preparing sound…":"Continue tuning"}</Button><Button disabled={busy} onClick={cancelResume}>Start a new tuning instead</Button></>
      : <Button weight="primary" disabled={busy || baseline.mode==="target" && (!baseline.target || !baseline.measurement) || source==="file" && !file || source===""} onClick={()=>void begin()}>{busy?"Preparing sound…":saved?"Start a new tuning":"Start tuning"}</Button>}</div>
  </main>;
  }
  const startName = startNameFor(draft.baseline), i = draft.index, region = REGIONS[i];
  const status = message ? <p className="gt-error" role="alert">{message}</p> : null;
  const storageStatus = storageError ? <p role="status">Browser storage is unavailable. Download your finished EQ before leaving.</p> : null;
  if (draft.stage==="tune") return <main className="gt">
    <header className="gt-head"><h1 ref={heading} tabIndex={-1}>{region.name}</h1><p>{region.listen}</p></header>
    <p className="gt-quiet">{draft.pass===2?"Refinement":"Guided personal EQ"} · Band {i+1} of {REGIONS.length} · {describe(draft.baseline)}</p>
    <div className="gt-band-work"><BandSquare index={i} band={draft.bands[i]} onChange={edit}/>
      <section className="gt-audition"><PlayButton playing={playing} onClick={() => void togglePlay()}/>
        <div className="gt-comparators" role="group" aria-label="Sound to audition">
          <Button aria-pressed={heard==="tuned"} onClick={()=>setHeard("tuned")}>Your tuning</Button>
          <Button aria-pressed={heard==="band-off"} onClick={()=>setHeard("band-off")}>{region.name} off</Button>
          <Button aria-pressed={heard==="start"} onClick={()=>setHeard("start")}>Starting sound</Button>
        </div><label className="gt-volume">Volume<input type="range" min={0} max={1} step={.01} value={volume} onChange={e=>changeVolume(Number(e.target.value))}/></label>
        <p className="gt-quiet" role="status">{playing?(volume>0?"Playing":"Muted"):"Paused"} · {heard==="tuned"?"your tuning":heard==="start"?startName:region.name+" off, other bands kept"}</p>
        <Button weight="quiet" onClick={()=>edit(draft.first?.[i] ?? freshBands()[i])}>{draft.first ? "Restore first pass" : "Reset band"}</Button>
      </section></div>
    <details className="gt-section"><summary>Frequency response</summary><GuidedGraph baseline={draft.baseline} bands={draft.bands}/></details>
    {status}{storageStatus}<div className="gt-actions">
      <Button onClick={()=>i===0?showSetup():reopen({...draft,index:i-1})}>Back</Button>
      <Button onClick={()=>finishBand("skipped")}>{draft.first?"Keep first pass":"Skip this band"}</Button>
      <Button weight="primary" disabled={auditioned!==signature || heard!=="tuned"} onClick={()=>finishBand("kept")}>Keep {region.name.toLowerCase()}</Button>
    </div>{auditioned!==signature && <p className="gt-quiet">Play your current setting to keep it, or skip this band.</p>}
  </main>;
  if (draft.stage==="review") return <main className="gt"><header className="gt-head"><h1 ref={heading} tabIndex={-1}>Review your tuning</h1><p>{describe(draft.baseline)} · {soundName(draft.sound)}</p></header>
    <GuidedGraph baseline={draft.baseline} bands={draft.bands}/><BandSummary draft={draft}/>{storageStatus}
    <div className="gt-actions"><Button onClick={()=>reopen({...draft,index:0,stage:"tune",first:draft.first??draft.bands,pass:2})}>Refine the bands</Button>
      <Button weight="primary" onClick={()=>reopen({...draft,stage:"compare"})}>Blind comparison</Button>
      <Button onClick={()=>reopen({...draft,stage:"result",blind:{state:"skipped",rounds:[]}})}>Finish without comparing</Button></div></main>;
  if (draft.stage==="compare") return <Compare engine={engine} draft={draft} volume={volume} onVolume={changeVolume} startName={startName} heading={heading}
    onBack={()=>reopen({...draft,stage:"review"})} onDone={blind=>{
      const counts = blind.state==="unavailable"?null:blindTally(blind.rounds);
      setDraft({...draft, stage:"result", blind, chosen:counts && counts.start>counts.tuned && blind.state==="chosen"?"start":"tuned"});
    }}/>;
  return <Result draft={draft} onChange={setDraft} storageStatus={storageStatus} onReview={()=>reopen({...draft, index:0, stage:"tune", first:draft.first??draft.bands,pass:2,blind:undefined,chosen:undefined,savedId:undefined})} onRestart={showSetup}/>;
}
/** Where a Guided session is kept. Device Sync never copies the session itself; saved EQs follow My collection. */
function LocalNote() {
  return <p className="gt-quiet">This session stays on this device unless you share it for research. EQs you save to <Link href="/you">My collection</Link> can sync to your approved devices.</p>;
}
/** Blind results as plain counts for the passage that was tested. Five rounds is a guide, not a test, so only counts are shown. */
function BlindCounts({ draft }: { draft: GuidedDraft }) {
  const { blind } = draft;
  if (!blind || blind.state === "unavailable") return <p className="gt-quiet">{blind?.reason ?? "You finished without a blind comparison."}</p>;
  const counts = blindTally(blind.rounds), total = counts.tuned + counts.start + counts.none;
  if (!total) return <p className="gt-quiet">You finished without a blind comparison.</p>;
  const times = (n: number) => n === 1 ? "1 time" : n + " times";
  return <section className="gt-section"><h2>Blind comparison</h2>
    <p>On {soundName(draft.sound)}, over {total} {total === 1 ? "round" : "rounds"}{blind.state === "skipped" ? " (stopped early)" : ""}:</p>
    <table className="gt-table"><caption className="sr-only">Blind comparison choices</caption><tbody>
      <tr><th scope="row">Your tuning</th><td>{times(counts.tuned)}</td></tr>
      <tr><th scope="row">Starting sound</th><td>{times(counts.start)}</td></tr>
      <tr><th scope="row">No preference</th><td>{times(counts.none)}</td></tr>
    </tbody></table></section>;
}
function BandSummary({ draft }: { draft: GuidedDraft }) {
  return <table className="gt-table"><caption>Personal adjustments</caption><thead><tr><th>Band</th><th>Frequency and gain</th><th>Choice</th></tr></thead><tbody>{REGIONS.map((r,i)=><tr key={r.key}><th scope="row">{r.name}</th><td>{bandLabel(draft.bands[i])}</td><td>{draft.answers[i]==="kept"?"Kept":draft.first?"First pass":"Skipped"}</td></tr>)}</tbody></table>;
}
function Compare({ engine, draft, volume, onVolume, startName, heading, onBack, onDone }: {
  engine: GuidedTuner | null; draft: GuidedDraft; volume: number; onVolume: (value: number) => void; startName: string;
  heading: React.RefObject<HTMLHeadingElement | null>; onBack: () => void; onDone: (outcome: BlindOutcome) => void;
}) {
  const same = guidedFilters(draft.bands).length === 0;
  // The letter the tuning hides behind is drawn afresh for every round, once per visit, and never rendered.
  const [hiding] = useState<(0 | 1)[]>(() => Array.from(crypto.getRandomValues(new Uint8Array(BLIND_ROUNDS)), value => (value & 1) as 0 | 1));
  const [state, setState] = useState<"preparing" | "ready" | "failed">(same || !engine?.track ? "failed" : "preparing");
  const [reason, setReason] = useState(same ? "Your tuning is the same as the starting sound, so there is nothing to compare." : !engine?.track ? "The listening passage could not be loaded. Reopen the run to restore it." : "");
  const [rounds, setRounds] = useState<BlindRound[]>([]);
  const [side, setSide] = useState<0 | 1>(0);
  const [playing, setPlaying] = useState(false);
  const [heardSides, setHeardSides] = useState<[boolean, boolean]>([false, false]);
  const [differenceLu, setDifferenceLu] = useState(0);
  const player = useRef<BlindEqPlayer | null>(null);
  /** Starting sound first, tuning second, with the gain that matches their loudness. Reordered per round. */
  const matched = useRef<{ presets: [EqPreset, EqPreset]; gains: [number, number] } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const round = rounds.length;
  const startRequest = useRef(0);
  const [playError, setPlayError] = useState("");
  const stop = useCallback(() => {
    startRequest.current++;
    player.current?.pause();
    if (timer.current) clearTimeout(timer.current);
    setPlaying(false);
  }, []);
  usePlaybackOwner("blind", stop);

  useEffect(() => {
    if (same || !engine?.track) return;
    const abort = new AbortController(), track = engine.track, loop = engine.loop;
    const channel = (filters: PresetFilter[]) => ({ preampDb: engine.preampDb, filters: filters.map(filter => ({ ...filter, type: filter.type ?? "PK" as const })) });
    const preset = (name: string, filters: PresetFilter[]): EqPreset => ({ name, channels: [channel(filters), channel(filters)] });
    const presets: [EqPreset, EqPreset] = [preset("Start", draft.baseline.filters), preset("Tuned", exactFilters(draft.baseline, draft.bands))];
    preparePassageLevelMatch(track, presets, loop.start, loop.end, null, abort.signal).then(match => {
      if (abort.signal.aborted) return;
      matched.current = { presets, gains: match.gains };
      player.current = new BlindEqPlayer(engine.context);
      player.current.setVolume(volume);
      setDifferenceLu(match.differenceLu); setState("ready");
    }).catch(error => { if (!abort.signal.aborted) { setReason(error instanceof Error ? error.message : "The two sounds could not be matched in loudness."); setState("failed"); } });
    return () => { stop(); abort.abort(); if (timer.current) clearTimeout(timer.current); void player.current?.close(); player.current = null; };
    // Prepared once for the tuning this screen opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { focusStage(heading.current); }, [heading]);

  // A side counts as heard after two seconds of it playing without a switch.
  function listenTo(next: 0 | 1, nowPlaying: boolean) {
    if (timer.current) clearTimeout(timer.current);
    if (nowPlaying) timer.current = setTimeout(() => { if (player.current?.playing) setHeardSides(current => next === 0 ? [true, current[1]] : [current[0], true]); }, 2000);
  }
  /** Starts the pair for one round with the tuning behind that round's letter. */
  function start(forRound: number, onSide: 0 | 1) {
    const current = player.current, pair = matched.current, track = engine?.track;
    if (!current || !pair || !track || !engine) return false;
    const tunedFirst = hiding[forRound] === 0;
    current.playTrack(track, tunedFirst ? [pair.presets[1], pair.presets[0]] : pair.presets, tunedFirst ? [pair.gains[1], pair.gains[0]] : pair.gains, onSide, engine.loop);
    return true;
  }
  async function toggle() {
    const current = player.current;
    if (!current) return;
    if (playing) { stop(); return; }
    claimTuningPlayback("blind");
    const request = ++startRequest.current;
    try {
      await current.resume();
      if (request === startRequest.current && current.context.state === "running" && start(round, side)) { setPlaying(true); listenTo(side, volume>0); setPlayError(""); }
    } catch { if (request === startRequest.current) { stop(); setPlayError("Playback could not start. Try Play again."); } }
  }
  function choose(next: 0 | 1) { setSide(next); player.current?.switch(next); listenTo(next, playing && volume>0); }
  function pick(letter: 0 | 1 | null) {
    const tunedSide = hiding[round];
    const done = [...rounds, { tunedSide: tunedSide === 0 ? "A" as const : "B" as const, preferred: letter === null ? "none" as const : letter === tunedSide ? "tuned" as const : "start" as const }];
    if (done.length >= BLIND_ROUNDS) { player.current?.pause(); onDone({ state: "chosen", rounds: done, differenceLu }); return; }
    // Next round: the letters are dealt again, nothing counts as heard yet, and the music carries on from A.
    setRounds(done); setHeardSides([false, false]); setSide(0);
    if (playing) { player.current?.pause(); if (start(done.length, 0)) listenTo(0, volume>0); else setPlaying(false); }
    focusStage(heading.current);
  }
  const both = heardSides[0] && heardSides[1];

  return <main className="gt">
    <header className="gt-head"><p className="gt-kicker">Blind comparison{state === "ready" ? ` · round ${round + 1} of ${BLIND_ROUNDS}` : ""}</p><h1 ref={heading} tabIndex={-1}>Which do you prefer?</h1>
      <p>One of these is your tuning and the other is {startName}. They are matched in loudness and you are not told which is which. The letters are shuffled again every round.</p></header>
    {playError && <p className="gt-error" role="alert">{playError}</p>}
    {state === "preparing" && <p className="gt-quiet" role="status">Matching the loudness of the two sounds…</p>}
    {state === "failed" && <div className="gt-section"><p role="alert">{reason}</p><p className="gt-quiet">You can go on without the comparison. It is recorded as not available, not as “no preference”.</p></div>}
    {state === "ready" && <>
      <>
        <div className="gt-tiles" role="group" aria-label="Sound to hear">
          <Tile tone="a" active={side === 0} title="A" caption={heardSides[0] ? "Heard" : "Not heard yet"} onClick={() => choose(0)}/>
          <Tile tone="b" active={side === 1} title="B" caption={heardSides[1] ? "Heard" : "Not heard yet"} onClick={() => choose(1)}/>
        </div>
        <div className="gt-transport">
          <PlayButton playing={playing} onClick={() => void toggle()}/>
          <label className="gt-volume"><span>Volume</span><input type="range" min={0} max={1} step={.01} value={volume} onChange={event => { const value = Number(event.target.value); onVolume(value); player.current?.setVolume(value); if (!value || !volume) listenTo(side,playing && value>0); }}/></label>
        </div>
      </>
      <p className="gt-quiet" id="gt-both" role="status">{both ? `Round ${round + 1} of ${BLIND_ROUNDS}: choose when you are ready.` : `Round ${round + 1} of ${BLIND_ROUNDS}: listen to A and to B for a couple of seconds each to unlock the choice.`}</p>
      <div className="gt-actions" role="group" aria-label="Your preference" aria-describedby="gt-both">
        <Button tone="a" disabled={!both} onClick={() => pick(0)}>I prefer A</Button>
        <Button tone="b" disabled={!both} onClick={() => pick(1)}>I prefer B</Button>
        <Button disabled={!both} onClick={() => pick(null)}>No preference</Button>
      </div>
    </>}
    <div className="gt-actions">
      <Button onClick={() => { player.current?.pause(); onBack(); }}>Back</Button>
      {state === "failed"
        ? <Button weight="primary" onClick={() => onDone({ state: "unavailable", reason })}>Continue</Button>
        : <Button weight="quiet" onClick={() => { player.current?.pause(); onDone({ state: "skipped", rounds }); }}>{round ? "Stop the comparison here" : "Skip the comparison"}</Button>}
    </div>
  </main>;
}

function Result({ draft, onChange, storageStatus, onReview, onRestart }: {
  draft: GuidedDraft; onChange: (next: GuidedDraft) => void; storageStatus: React.ReactNode; onReview: () => void; onRestart: () => void;
}) {
  const [note,setNote] = useState(""), title = useRef<HTMLHeadingElement>(null);
  useEffect(()=>{ focusStage(title.current); },[]);
  const {baseline} = draft;
  const chosen = draft.chosen ?? "tuned", bands = chosen === "start" ? freshBands() : draft.bands;
  const filters = portableFilters(baseline, draft.bands, chosen);
  const target = baseline.target && !baseline.localOnly ? frequencyGrid().map((hz): Point=>[hz,curveAt(baseline.target!,hz)+responseAt(hz,guidedFilters(bands),baseline.sampleRate)]) : undefined;
  const name = (chosen === "start" ? "Starting sound · " : "Guided personal EQ · ") + baseline.name;
  const neutral = baseline.mode === "stock" && guidedFilters(bands).length === 0, collectedId = draft.savedId;
  const appliedPreamp = baseline.preamp - GUIDED_HEADROOM_DB;
  function save() {
    try {
      const id = crypto.randomUUID();
      saveLibraryEq({id,name,source:"Guided personal EQ",filters,preamp:appliedPreamp,measurementId:baseline.measurementId,headphone:baseline.headphone,
        target:target ? {id:baseline.targetId,name:baseline.name,points:target} : undefined},{refuseIfFull:true});
      onChange({...draft,savedId:id}); setNote("Saved to My collection.");
    } catch(e) {setNote(e instanceof Error?e.message:"Could not save this EQ.");}
  }
  function choose(which: "start"|"tuned") { if (which!==chosen) {onChange({...draft,chosen:which,savedId:undefined});setNote("");} }
  return <main className="gt"><header className="gt-head"><h1 ref={title} tabIndex={-1}>Your EQ</h1><p>{describe(baseline)}</p></header>
    <BlindCounts draft={draft}/>
    <section className="gt-section"><h2>Sound to keep</h2>
    <div className="gt-pair"><Button aria-pressed={chosen==="tuned"} onClick={()=>choose("tuned")}>Your tuning</Button>
      <Button aria-pressed={chosen==="start"} onClick={()=>choose("start")}>Starting sound</Button></div></section>
    <GuidedGraph baseline={baseline} bands={bands}/>
    {chosen==="tuned" && <BandSummary draft={draft}/>}
    <p className="gt-quiet">{neutral ? "This flat preset keeps your headphones’ tone and the guide’s playback headroom." : "The EQ keeps the filters and fixed preamp you auditioned."}{" Preamp: " + appliedPreamp.toFixed(1) + " dB."}</p>
    <div className="gt-actions"><Button weight="primary" disabled={!!collectedId} onClick={save}>{collectedId?"Saved":"Save to my collection"}</Button>
      <Button onClick={()=>{try{download("guided-tuning-eq.txt",exactEqText(filters,appliedPreamp,name));}catch(e){setNote(e instanceof Error?e.message:"Could not export this EQ.");}}}>Download exact EQ</Button>
      {target && <Button onClick={()=>download("guided-tuning-target.txt",target.map(([hz,db])=>hz.toFixed(3)+"\t"+db.toFixed(6)).join("\n")+"\n")}>Download target curve</Button>}
      {collectedId && <Link href={"/preference-tuning#saved-eq="+encodeURIComponent(collectedId)}>Fine-tune this saved EQ</Link>}</div>
    {note && <p role="status">{note}</p>}{storageStatus}
    <ResearchShare draft={draft} onChange={onChange}/>
    <LocalNote/>
    <div className="gt-actions gt-ruled"><Button onClick={onReview}>Revisit the bands</Button><Button onClick={onRestart}>Back to setup</Button></div></main>;
}

/** "Share this session for research": optional, once per session, and never required to keep, save or download the EQ. */
function ResearchShare({ draft, onChange }: { draft: GuidedDraft; onChange: (next: GuidedDraft) => void }) {
  const [busy, setBusy] = useState(false), [status, setStatus] = useState(""), [failed, setFailed] = useState(false), [signIn, setSignIn] = useState(false);
  const record = guidedResearchRecord(draft), signature = JSON.stringify(record);
  const current = draft.shared?.signature === signature;
  async function share() {
    const runId = draft.runId ?? newRunId();
    setBusy(true); setStatus(""); setFailed(false); setSignIn(false);
    try {
      const response = await fetch("/api/guided-research", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: runId, acknowledged: true, noticeVersion: GUIDED_RESEARCH_NOTICE_VERSION, record }) });
      const body = await response.json().catch(() => ({})) as { sharedAt?: number; error?: string };
      setSignIn(response.status === 401 || response.status === 403);
      if (!response.ok || !Number.isSafeInteger(body.sharedAt)) throw Error(body.error || "This session could not be shared right now. Your tuning is safe in this browser.");
      onChange({ ...draft, runId, shared: { at: body.sharedAt!, signature } });
      setStatus("Shared for research. You can delete it in My data.");
    } catch (e) { setFailed(true); setStatus(e instanceof Error ? e.message : "This session could not be shared right now."); }
    finally { setBusy(false); }
  }
  return <section className="gt-section gt-ruled" aria-labelledby="gt-share"><h2 id="gt-share">Share this session for research</h2>
    <p className="gt-quiet">{GUIDED_RESEARCH_NOTICE} <Link href="/privacy#privacy-guided-tuning">Privacy notice</Link></p>
    {draft.shared && <p>{current ? "Shared on " : "You shared an earlier version on "}{new Date(draft.shared.at).toLocaleString()}.{" "}
      {!current && "Sharing again replaces it with this version. "}<Link href="/my-data#data-submissions">Delete it in My data</Link></p>}
    <div className="gt-actions">{!current && <Button disabled={busy} onClick={() => void share()}>{busy ? "Sharing…" : draft.shared ? "Share this version instead" : "Share this session for research"}</Button>}</div>
    {status && <p role={failed ? "alert" : "status"} className={failed ? "gt-error" : undefined}>{status}{failed && signIn && <> <Link href="/my-data">Open My data</Link></>}</p>}
  </section>;
}
