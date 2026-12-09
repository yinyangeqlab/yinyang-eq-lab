"use client";
/**
 * Guided Personal EQ tuning, local prototype. One screen at a time: set up, five regions, an optional second
 * pass, a blind level-matched comparison with the starting sound, and the result.
 * Nothing here is sent anywhere. The run is kept in this browser only, under DRAFT_KEY, which device Sync does not copy.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button, Select, Surface, Tile } from "@/components/kit";
import type { Point } from "@/lib/curves";
import type { HeadphoneMeasurement } from "@/lib/measurement";
import type { PeqFilter } from "@/lib/autoeq";
import { fitAutoEqAsync } from "@/lib/autoeq-client";
import { DEFAULT_FITTER } from "@/lib/fitter-settings";
import { listeningPool } from "@/lib/music-catalog";
import { musicDisplayTitle } from "@/lib/music-display";
import { libraryEqPreamp, saveLibraryEq } from "@/lib/music-library-eq";
import { BlindEqPlayer, preparePassageLevelMatch } from "@/lib/blind-eq-audio";
import type { EqPreset } from "@/lib/blind-eq";
import {
  BLIND_ROUNDS, DRAFT_KEY, GAIN_STEP, GUIDED_PROTOCOL, REGIONS, adjustedCurve, blindChance, blindTally, clampGain, exactEqText, exactFilters, farApart, guidedFilters,
  keptWhich, midpoint, parseDraft, secondPassStart, shapeDifference, zeroGains,
  type Attempt, type BlindOutcome, type BlindRound, type Choice, type Gains, type GuidedDraft, type RegionKey,
} from "@/lib/guided-tuning";
import { GuidedTuner, PASSAGE_MIN_SECONDS, pinkNoise, type Heard } from "@/lib/guided-tuning-audio";
import GuidedGraph, { signedDb } from "./guided-graph";

type Target = { id: string; name: string; points: Point[]; own?: boolean };
type Fit = { filters: PeqFilter[]; preamp: number };
type SourceChoice = "noise" | "file" | `track:${number}`;
const FLAT: Target = { id: "raw", name: "My headphones as they are", points: [[20, 0], [20000, 0]] };
const COMPARE = 10, RESULT = 11, SETUP = -1;
const DEFAULT_TARGET = { ie: "Harman IE 2019", oe: "Harman OE 2018" } as const;
const OFFERED = (type: "ie" | "oe", name: string) => name === DEFAULT_TARGET[type] || name === "PEQdB Diamond";

function readMeasurements(): HeadphoneMeasurement[] {
  try {
    const rows: unknown = JSON.parse(localStorage.getItem("target-lab-measurements") || "[]");
    return Array.isArray(rows) ? (rows as HeadphoneMeasurement[]).filter(row => row && typeof row.id === "string" && Array.isArray(row.points) && row.points.length > 1) : [];
  } catch { return []; }
}
const sorted = (points: Point[]) => [...points].sort((a, b) => a[0] - b[0]);
const lastAnswer = (attempts: Attempt[], region: RegionKey, pass: 1 | 2) => attempts.findLast(row => row.region === region && row.pass === pass && row.state === "accepted")?.answer ?? null;

export default function GuidedTuning() {
  const [ready, setReady] = useState(false);
  const [measurements, setMeasurements] = useState<HeadphoneMeasurement[]>([]);
  const [targets, setTargets] = useState<Target[]>([]);
  const [headphoneType, setHeadphoneType] = useState<"ie" | "oe">("ie");
  const [measurementId, setMeasurementId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [sourceChoice, setSourceChoice] = useState<SourceChoice>("noise");
  const [file, setFile] = useState<File | null>(null);
  const [step, setStep] = useState(SETUP);
  const [gains, setGains] = useState<Gains>(zeroGains);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [blind, setBlind] = useState<BlindOutcome | undefined>();
  const [raw, setRaw] = useState(false);
  const [fit, setFit] = useState<Fit | null>(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [playing, setPlaying] = useState(false);
  const [heard, setHeard] = useState<Heard>("tuned");
  const [volume, setVolume] = useState(.5);
  const [choosing, setChoosing] = useState(false);
  const [resumable, setResumable] = useState<GuidedDraft | null>(null);
  const tuner = useRef<GuidedTuner | null>(null);
  const [engine, setEngine] = useState<GuidedTuner | null>(null);
  const stepStart = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);

  // Saved measurements, the targets this browser can read, and an unfinished run.
  useEffect(() => {
    let stopped = false;
    const rows = readMeasurements();
    const active = rows.find(row => row.id === localStorage.getItem("target-lab-active-measurement")) ?? rows[0];
    const draft = parseDraft(localStorage.getItem(DRAFT_KEY));
    (async () => {
      let shared: Target[] = [], own: Target[] = [];
      try { const response = await fetch("/api/targets"); if (response.ok) shared = await response.json(); } catch { /* The page still works on the headphones as they are. */ }
      try { own = JSON.parse(localStorage.getItem("target-lab-private-targets") || "[]"); } catch {}
      if (stopped) return;
      const usable = (rows: Target[]) => (Array.isArray(rows) ? rows : []).filter(row => row && typeof row.id === "string" && Array.isArray(row.points) && row.points.length > 1);
      setMeasurements(rows);
      setTargets([...usable(shared), ...usable(own).map(row => ({ ...row, own: true }))]);
      if (active) { setHeadphoneType(active.type === "oe" ? "oe" : "ie"); setMeasurementId(active.id); }
      setResumable(draft && draft.step >= 0 ? draft : null);
      setReady(true);
    })();
    return () => { stopped = true; };
  }, []);
  useEffect(() => () => { void tuner.current?.close(); tuner.current = null; }, []);

  const offeredTargets = useMemo(() => {
    const known = targets.filter(row => OFFERED(headphoneType, row.name));
    const rest = targets.filter(row => !OFFERED(headphoneType, row.name) && row.own);
    return [...known.sort((a, b) => Number(b.name === DEFAULT_TARGET[headphoneType]) - Number(a.name === DEFAULT_TARGET[headphoneType])), ...rest];
  }, [targets, headphoneType]);
  const typedMeasurements = useMemo(() => measurements.filter(row => row.type === headphoneType), [measurements, headphoneType]);
  // With nothing chosen for this type yet, the first saved measurement of the type is used, as for the target.
  const measurement = typedMeasurements.find(row => row.id === measurementId) ?? typedMeasurements[0] ?? null;
  const chosenTarget = offeredTargets.find(row => row.id === targetId) ?? offeredTargets[0] ?? null;
  const canUseTarget = !!measurement && !!chosenTarget;
  const target = raw || !chosenTarget ? FLAT : chosenTarget;
  const targetPoints = useMemo(() => sorted(target.points), [target]);
  const startName = raw ? "your headphones as they are" : target.name;

  // Keep the run in this browser so a reload does not lose it.
  useEffect(() => {
    if (step < 0) return;
    const draft: GuidedDraft = { protocol: GUIDED_PROTOCOL, headphoneType, raw, measurementId: raw ? "" : measurement?.id ?? "", targetId: raw ? "" : target.id, gains, attempts, choices, step, blind };
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch { /* Private browsing: the run simply is not kept. */ }
  }, [step, gains, attempts, choices, blind, headphoneType, raw, measurement?.id, target.id]);
  useEffect(() => { if (step >= 0) heading.current?.focus(); }, [step, choosing]);
  useEffect(() => { tuner.current?.setGains(gains); }, [gains]);

  /* ── Sound ── */
  const loadSource = useCallback(async (audio: GuidedTuner) => {
    if (sourceChoice === "noise") return pinkNoise(audio.context);
    if (sourceChoice === "file") { if (!file) throw Error("Choose an audio file first."); return audio.context.decodeAudioData(await file.arrayBuffer()); }
    const track = listeningPool[Number(sourceChoice.slice(6))];
    const response = await fetch(track.fileUrl);
    if (!response.ok) throw Error("That track could not be loaded here. Use pink noise or a file from this device.");
    return audio.context.decodeAudioData(await response.arrayBuffer());
  }, [sourceChoice, file]);

  async function begin(useRaw: boolean, resume?: GuidedDraft) {
    setMessage(""); setBusy("Loading the sound…");
    try {
      const audio = tuner.current ?? (tuner.current = new GuidedTuner(volume));
      const buffer = await loadSource(audio);
      if (buffer.duration < PASSAGE_MIN_SECONDS) throw Error(`Use a sound at least ${PASSAGE_MIN_SECONDS} seconds long.`);
      audio.load(buffer);
      let nextFit: Fit | null = null;
      if (!useRaw) {
        if (!measurement || !chosenTarget) throw Error("Choose a headphone measurement and a starting target, or tune your headphones as they are.");
        setBusy("Matching your headphones to the target…");
        const [result] = await fitAutoEqAsync({ raw: measurement.points, targets: [sorted(chosenTarget.points)], kind: "shootout", ...DEFAULT_FITTER, headphoneType: measurement.type, sampleRate: audio.context.sampleRate });
        if (!result?.filters?.length) throw Error("The headphone match did not finish. Try again, or tune your headphones as they are.");
        nextFit = { filters: result.filters, preamp: result.preamp };
      }
      audio.setBase(nextFit?.filters ?? [], nextFit?.preamp ?? 0);
      const startGains = resume?.gains ?? zeroGains();
      audio.setGains(startGains); audio.hear("tuned");
      setEngine(audio); setFit(nextFit); setRaw(useRaw); setGains(startGains); setAttempts(resume?.attempts ?? []); setChoices(resume?.choices ?? []); setBlind(resume?.blind);
      setHeard("tuned"); setChoosing(false); setResumable(null);
      const first = resume ? Math.min(resume.step, COMPARE) : 0;
      stepStart.current = first < 5 ? startGains[REGIONS[first].key] : startGains[REGIONS[Math.max(0, first - 5) % 5].key];
      setStep(first);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Something went wrong. Try again."); }
    finally { setBusy(""); }
  }
  async function togglePlay() {
    const audio = tuner.current; if (!audio) return;
    if (playing) { audio.pause(); setPlaying(false); return; }
    await audio.play(); setPlaying(true);
  }
  function hear(which: Heard) { setHeard(which); tuner.current?.hear(which); }
  function changeVolume(value: number) { setVolume(value); tuner.current?.setVolume(value); }

  /* ── Moving through the steps ── */
  const region = step >= 0 && step < COMPARE ? REGIONS[step % 5] : null;
  const pass: 1 | 2 = step >= 5 ? 2 : 1;
  const firstAnswer = region ? lastAnswer(attempts, region.key, 1) : null;
  const secondAnswer = region ? lastAnswer(attempts, region.key, 2) : null;

  function enter(next: number, forward: boolean, current = gains, log = attempts) {
    let nextGains = current;
    setChoosing(false); hear("tuned");
    if (next >= 0 && next < COMPARE) {
      const key = REGIONS[next % 5].key;
      if (forward && next >= 5) {
        const first = lastAnswer(log, key, 1);
        // A region with a first answer restarts a few dB away, on a random side. One that was skipped starts where it is.
        if (first !== null) nextGains = { ...current, [key]: secondPassStart(key, first).start };
      }
      stepStart.current = nextGains[key];
    }
    if (next >= COMPARE) { tuner.current?.pause(); setPlaying(false); }
    setGains(nextGains); setStep(next);
  }
  function record(state: Attempt["state"]) {
    if (!region) return attempts;
    const count = attempts.filter(row => row.region === region.key && row.pass === pass).length;
    const next = [...attempts, { region: region.key, pass, attempt: count + 1, start: stepStart.current, answer: state === "accepted" ? gains[region.key] : null, state }];
    setAttempts(next);
    return next;
  }
  function accept() {
    if (!region) return;
    const log = record("accepted");
    if (pass === 2 && firstAnswer !== null && firstAnswer !== gains[region.key]) { setChoosing(true); return; }
    enter(step + 1, true, gains, log);
  }
  function skip() {
    if (!region) return;
    const log = record("skipped");
    // Skipping leaves the region where it was before this step: the first answer in pass two, the starting sound in pass one.
    const restored = { ...gains, [region.key]: firstAnswer ?? (pass === 1 ? 0 : stepStart.current) };
    enter(step + 1, true, restored, log);
  }
  function setGain(value: number) { if (region) setGains(current => ({ ...current, [region.key]: clampGain(region.key, value) })); }
  function tryAgain() {
    if (!region || firstAnswer === null) return;
    const start = secondPassStart(region.key, firstAnswer).start;
    stepStart.current = start; setChoosing(false); setGains(current => ({ ...current, [region.key]: start }));
  }
  /** Keeps the value being heard and remembers which of the two answers it was. */
  function keep() {
    if (!region || firstAnswer === null || secondAnswer === null) return;
    const kept = gains[region.key];
    setChoices(current => [...current.filter(row => row.region !== region.key), { region: region.key, first: firstAnswer, second: secondAnswer, kept, which: keptWhich(firstAnswer, secondAnswer, kept) }]);
    enter(step + 1, true);
  }
  function restart() {
    tuner.current?.pause(); setPlaying(false);
    try { localStorage.removeItem(DRAFT_KEY); } catch {}
    setStep(SETUP); setGains(zeroGains()); setAttempts([]); setChoices([]); setBlind(undefined); setFit(null); setRaw(false); setMessage(""); setChoosing(false);
  }

  if (!ready) return <main className="gt"><p className="gt-quiet" role="status">Loading…</p></main>;

  /* ── Set up ── */
  if (step === SETUP) return <main className="gt">
    <header className="gt-head"><p className="gt-kicker">Prototype · nothing here is sent anywhere</p><h1>Guided tuning</h1>
      <p>Start from a known sound, then adjust five parts of it one at a time. It takes about five minutes.</p></header>
    {resumable && <Surface className="gt-card"><h2>Continue your last run?</h2>
      <p className="gt-quiet">You left off partway. The sound and headphone choices below are used again.</p>
      <div className="gt-actions"><Button weight="primary" disabled={!!busy} onClick={() => void begin(resumable.raw, resumable)}>Continue</Button><Button onClick={() => { try { localStorage.removeItem(DRAFT_KEY); } catch {} setResumable(null); }}>Discard it</Button></div></Surface>}
    <section className="gt-section">
      <h2>Your headphones</h2>
      <div className="gt-field"><span id="gt-type">Type</span>
        <div className="gt-pair" role="group" aria-labelledby="gt-type">
          <Button aria-pressed={headphoneType === "ie"} onClick={() => { setHeadphoneType("ie"); setMessage(""); }}>In-ear</Button>
          <Button aria-pressed={headphoneType === "oe"} onClick={() => { setHeadphoneType("oe"); setMessage(""); }}>Over-ear</Button>
        </div></div>
      <label className="gt-field"><span>Measurement</span>
        <Select value={measurement?.id ?? ""} onChange={event => setMeasurementId(event.target.value)} disabled={!typedMeasurements.length}>
          {!measurement && <option value="">{typedMeasurements.length ? "Choose a measurement" : "None saved for this type"}</option>}
          {typedMeasurements.map(row => <option key={row.id} value={row.id}>{row.name || row.device || "Unnamed measurement"}</option>)}
        </Select></label>
      {!typedMeasurements.length && <p className="gt-quiet">Add a measurement in the <Link href="/preference-tuning#tuning-headphones">Tune editor</Link> to start from a target. Without one you can still tune your headphones as they are.</p>}
      <label className="gt-field"><span>Starting target</span>
        <Select value={chosenTarget?.id ?? ""} onChange={event => setTargetId(event.target.value)} disabled={!offeredTargets.length}>
          {!offeredTargets.length && <option value="">None available here</option>}
          {offeredTargets.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </Select></label>
      <p className="gt-quiet">The starting target stays the same for the whole run.</p>
    </section>
    <section className="gt-section gt-ruled">
      <h2>What to listen to</h2>
      <label className="gt-field"><span>Sound</span>
        <Select value={sourceChoice} onChange={event => { setSourceChoice(event.target.value as SourceChoice); setMessage(""); }}>
          <option value="noise">Pink noise (shows tone changes most clearly)</option>
          <option value="file">A file from this device</option>
          {listeningPool.length > 0 && <optgroup label="Library">{listeningPool.map((track, index) => <option key={track.fileUrl} value={`track:${index}`}>{musicDisplayTitle(track.title)} · {track.artist}</option>)}</optgroup>}
        </Select></label>
      {sourceChoice === "file" && <label className="gt-field"><span>Audio file</span><input className="gt-file" type="file" accept="audio/*" onChange={event => setFile(event.target.files?.[0] ?? null)}/></label>}
      <p className="gt-quiet">A 15-second passage from the middle repeats for every step, so each step is judged on the same sound. Start with the volume low.</p>
    </section>
    {message && <p className="gt-error" role="alert">{message}</p>}
    <div className="gt-actions">
      <Button weight="primary" disabled={!!busy || !canUseTarget} onClick={() => void begin(false)}>{busy || "Start from the target"}</Button>
      <Button disabled={!!busy} onClick={() => void begin(true)}>Tune my headphones as they are</Button>
    </div>
    {!canUseTarget && <p className="gt-quiet">Starting from a target needs a measurement of your headphones and a target this browser can load.</p>}
  </main>;

  const transport = <div className="gt-transport gt-ruled">
    <Button weight="primary" onClick={() => void togglePlay()}>{playing ? "Pause" : "Play"}</Button>
    <Button aria-pressed={heard === "start"} onClick={() => hear(heard === "start" ? "tuned" : "start")}>Starting sound</Button>
    <label className="gt-volume"><span>Volume</span><input type="range" min={0} max={1} step={.01} value={volume} onChange={event => changeVolume(Number(event.target.value))}/></label>
    <p className="gt-quiet" role="status">{heard === "start" ? `Playing ${startName}.` : "Playing your tuning."}</p>
  </div>;

  /* ── One region ── */
  if (region) {
    const value = gains[region.key];
    const options = choosing && firstAnswer !== null && secondAnswer !== null ? [
      { label: "First answer", value: firstAnswer },
      ...(!farApart(firstAnswer, secondAnswer) && ![firstAnswer, secondAnswer].includes(midpoint(region.key, firstAnswer, secondAnswer)) ? [{ label: "In between", value: midpoint(region.key, firstAnswer, secondAnswer) }] : []),
      { label: "Second answer", value: secondAnswer },
    ] : null;
    return <main className="gt">
      <header className="gt-head">
        <p className="gt-kicker">{pass === 1 ? "First pass" : "Second pass"} · {step % 5 + 1} of 5</p>
        <h1 ref={heading} tabIndex={-1}>{region.name}</h1>
        <p>{region.listen} This control is {region.reach}.</p>
      </header>
      <div className="gt-work">
        <GuidedGraph target={targetPoints} gains={gains} active={region.key} raw={raw} onGain={options ? undefined : setGain}/>
        {options ? <div className="gt-section gt-choose">
          <h2>Which one do you keep?</h2>
          <p className="gt-quiet">{farApart(options[0].value, options[options.length - 1].value) ? "Your two answers are far apart. That is normal for a region that is hard to hear. Listen to each, or try once more." : "Listen to each, then keep the one you like."}</p>
          <div className="gt-tiles" role="group" aria-label="Answers to keep">{options.map(option => <Button key={option.label} className="gt-option" aria-pressed={value === option.value} onClick={() => setGain(option.value)}><span>{option.label}</span><small>{signedDb(option.value)}</small></Button>)}</div>
        </div> : <div className="gt-nudge">
          <Button aria-label={`Less ${region.name.toLowerCase()}`} disabled={value <= region.min} onClick={() => setGain(value - GAIN_STEP)}>−</Button>
          <GainEntry name={region.name} min={region.min} max={region.max} value={value} onChange={setGain}/>
          <Button aria-label={`More ${region.name.toLowerCase()}`} disabled={value >= region.max} onClick={() => setGain(value + GAIN_STEP)}>+</Button>
          <Button weight="quiet" aria-label={`Reset ${region.name.toLowerCase()} to 0 dB`} disabled={value === 0} onClick={() => setGain(0)}>Reset</Button>
          <p className="gt-quiet">Drag the dot on the graph up or down, use − and +, or type a number.<span className="gt-keys"> Arrow keys move it 0.5 dB, or 2 dB with Shift.</span></p>
        </div>}
      </div>
      {transport}
      <div className="gt-actions">
        <Button onClick={() => step === 0 ? restart() : enter(step - 1, false)}>{step === 0 ? "Start again" : "Back"}</Button>
        {options
          ? <><Button onClick={tryAgain}>Try once more</Button><Button weight="primary" onClick={keep}>Keep {signedDb(value)}</Button></>
          : <><Button onClick={skip}>{pass === 1 ? "Skip, I can't tell" : "Skip, keep my first answer"}</Button><Button weight="primary" onClick={accept}>Next</Button></>}
        {pass === 2 && step === 5 && !options && <Button weight="quiet" onClick={() => enter(COMPARE, true, Object.fromEntries(REGIONS.map(row => [row.key, lastAnswer(attempts, row.key, 1) ?? gains[row.key]])) as Gains)}>Skip the second pass</Button>}
      </div>
      {pass === 2 && step === 5 && !options && <p className="gt-quiet">The second pass starts each region a few dB away from your first answer, to see whether you land in the same place.</p>}
    </main>;
  }

  /* ── Blind comparison ── */
  if (step === COMPARE) return <Compare
    engine={engine} fit={fit} gains={gains} volume={volume} onVolume={changeVolume} startName={startName} heading={heading}
    onBack={() => enter(9, false)}
    onDone={outcome => { setBlind(outcome); setStep(RESULT); }}/>;

  /* ── Result ── */
  return <Result heading={heading} target={target} targetPoints={targetPoints} gains={gains} attempts={attempts} choices={choices} fit={fit} raw={raw} blind={blind} measurement={measurement}
    preampDb={(fit?.preamp ?? 0)} startName={startName} onRestart={restart} onBack={() => enter(COMPARE, false)}/>;
}

/* ───────────────────────── A typed level ───────────────────────── */

/** The region's level as a box that can be typed in. What is typed snaps to the nearest half dB inside the region's limits. */
function GainEntry({ name, min, max, value, onChange }: { name: string; min: number; max: number; value: number; onChange: (value: number) => void }) {
  // Null while nothing is being typed, so the box follows the dot and the buttons.
  const [draft, setDraft] = useState<string | null>(null);
  function commit() {
    if (draft === null) return;
    const typed = Number(draft.replace("−", "-").replace(",", ".").replace(/db/i, "").trim());
    if (draft.trim() && Number.isFinite(typed)) onChange(Math.round(Math.max(min, Math.min(max, typed)) / GAIN_STEP) * GAIN_STEP);
    setDraft(null);
  }
  return <label className="gt-entry">
    <input className="gt-value" type="text" autoComplete="off" spellCheck={false} aria-label={`${name} level in dB, from ${signedDb(min)} to ${signedDb(max)}`}
      value={draft ?? signedDb(value).replace(" dB", "")} onChange={event => setDraft(event.target.value)} onFocus={event => event.target.select()} onBlur={commit}
      onKeyDown={event => { if (event.key === "Enter") commit(); else if (event.key === "Escape") setDraft(null); }}/>
    <span aria-hidden="true">dB</span>
  </label>;
}

/* ───────────────────────── Blind comparison ───────────────────────── */

function Compare({ engine, fit, gains, volume, onVolume, startName, heading, onBack, onDone }: {
  engine: GuidedTuner | null; fit: Fit | null; gains: Gains; volume: number; onVolume: (value: number) => void; startName: string;
  heading: React.RefObject<HTMLHeadingElement | null>; onBack: () => void; onDone: (outcome: BlindOutcome) => void;
}) {
  const same = guidedFilters(gains).length === 0;
  // The letter the tuning hides behind is drawn afresh for every round, once per visit, and never rendered.
  const [hiding] = useState<(0 | 1)[]>(() => Array.from(crypto.getRandomValues(new Uint8Array(BLIND_ROUNDS)), value => (value & 1) as 0 | 1));
  const [state, setState] = useState<"preparing" | "ready" | "failed">(same || !engine?.track ? "failed" : "preparing");
  const [reason, setReason] = useState(same ? "Your tuning is the same as the starting sound, so there is nothing to compare." : !engine?.track ? "The sound is not loaded. Go back and press Play first." : "");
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

  useEffect(() => {
    if (same || !engine?.track) return;
    const abort = new AbortController(), track = engine.track, loop = engine.loop;
    const channel = (filters: PeqFilter[]) => ({ preampDb: engine.preampDb, filters: filters.map(filter => ({ ...filter, type: filter.type ?? "PK" as const })) });
    const preset = (name: string, filters: PeqFilter[]): EqPreset => ({ name, channels: [channel(filters), channel(filters)] });
    const base = fit?.filters ?? [], presets: [EqPreset, EqPreset] = [preset("Start", base), preset("Tuned", exactFilters(base, gains) as PeqFilter[])];
    preparePassageLevelMatch(track, presets, loop.start, loop.end, null, abort.signal).then(match => {
      if (abort.signal.aborted) return;
      matched.current = { presets, gains: match.gains };
      player.current = new BlindEqPlayer(engine.context);
      player.current.setVolume(volume);
      setDifferenceLu(match.differenceLu); setState("ready");
    }).catch(error => { if (!abort.signal.aborted) { setReason(error instanceof Error ? error.message : "The two sounds could not be matched in loudness."); setState("failed"); } });
    return () => { abort.abort(); if (timer.current) clearTimeout(timer.current); void player.current?.close(); player.current = null; };
    // Prepared once for the tuning this screen opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { heading.current?.focus(); }, [heading]);

  // A side counts as heard after two seconds of it playing without a switch.
  function listenTo(next: 0 | 1, nowPlaying: boolean) {
    if (timer.current) clearTimeout(timer.current);
    if (nowPlaying) timer.current = setTimeout(() => setHeardSides(current => next === 0 ? [true, current[1]] : [current[0], true]), 2000);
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
    if (playing) { current.pause(); setPlaying(false); listenTo(side, false); return; }
    await current.resume();
    if (start(round, side)) { setPlaying(true); listenTo(side, true); }
  }
  function choose(next: 0 | 1) { setSide(next); player.current?.switch(next); listenTo(next, playing); }
  function pick(letter: 0 | 1 | null) {
    const tunedSide = hiding[round];
    const done = [...rounds, { tunedSide: tunedSide === 0 ? "A" as const : "B" as const, preferred: letter === null ? "none" as const : letter === tunedSide ? "tuned" as const : "start" as const }];
    if (done.length >= BLIND_ROUNDS) { player.current?.pause(); onDone({ state: "chosen", rounds: done, differenceLu }); return; }
    // Next round: the letters are dealt again, nothing counts as heard yet, and the music carries on from A.
    setRounds(done); setHeardSides([false, false]); setSide(0);
    if (playing) { player.current?.pause(); if (start(done.length, 0)) listenTo(0, true); else setPlaying(false); }
    heading.current?.focus();
  }
  const both = heardSides[0] && heardSides[1];

  return <main className="gt">
    <header className="gt-head"><p className="gt-kicker">Blind comparison{state === "ready" ? ` · round ${round + 1} of ${BLIND_ROUNDS}` : ""}</p><h1 ref={heading} tabIndex={-1}>Which do you prefer?</h1>
      <p>One of these is your tuning and the other is {startName}. They are matched in loudness and you are not told which is which. The letters are shuffled again every round.</p></header>
    {state === "preparing" && <p className="gt-quiet" role="status">Matching the loudness of the two sounds…</p>}
    {state === "failed" && <div className="gt-section"><p role="alert">{reason}</p><p className="gt-quiet">You can go on without the comparison. It is recorded as not available, not as “no preference”.</p></div>}
    {state === "ready" && <>
      <>
        <div className="gt-tiles" role="group" aria-label="Sound to hear">
          <Tile tone="a" active={side === 0} title="A" caption={heardSides[0] ? "Heard" : "Not heard yet"} onClick={() => choose(0)}/>
          <Tile tone="b" active={side === 1} title="B" caption={heardSides[1] ? "Heard" : "Not heard yet"} onClick={() => choose(1)}/>
        </div>
        <div className="gt-transport">
          <Button weight="primary" onClick={() => void toggle()}>{playing ? "Pause" : "Play"}</Button>
          <label className="gt-volume"><span>Volume</span><input type="range" min={0} max={1} step={.01} value={volume} onChange={event => { const value = Number(event.target.value); onVolume(value); player.current?.setVolume(value); }}/></label>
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

/* ───────────────────────── Result ───────────────────────── */

function Result({ heading, target, targetPoints, gains, attempts, choices, fit, raw, blind, measurement, preampDb, startName, onRestart, onBack }: {
  heading: React.RefObject<HTMLHeadingElement | null>; target: Target; targetPoints: Point[]; gains: Gains; attempts: Attempt[]; choices: Choice[]; fit: Fit | null; raw: boolean; blind?: BlindOutcome;
  measurement: HeadphoneMeasurement | null; preampDb: number; startName: string; onRestart: () => void; onBack: () => void;
}) {
  const filters = useMemo(() => exactFilters(fit?.filters ?? [], gains), [fit, gains]);
  const [savedId, setSavedId] = useState("");
  const [note, setNote] = useState("");
  const [parity, setParity] = useState<{ maxDb: number; rmsDb: number; atHz: number } | "checking" | null>(null);
  useEffect(() => { heading.current?.focus(); }, [heading]);
  const name = `Guided tuning · ${raw ? "no target" : target.name}`;
  const empty = filters.length === 0;
  function preamp() { return libraryEqPreamp(filters as PeqFilter[], Math.min(0, preampDb)); }
  function save() {
    try {
      const id = `guided-${Date.now().toString(36)}`;
      saveLibraryEq({ id, name, filters: filters as PeqFilter[], preamp: preamp(), source: "Guided tuning prototype", measurementId: measurement?.id, headphone: measurement?.name, target: raw ? undefined : { id: target.id, name: target.name, points: adjustedCurve(targetPoints, gains) } }, { refuseIfFull: true });
      setSavedId(id); setNote("Saved to My collection.");
    } catch (error) { setNote(error instanceof Error ? error.message : "The EQ could not be saved."); }
  }
  function download(filename: string, text: string) {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a"); link.href = url; link.download = filename; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function checkRefit() {
    if (!measurement || raw) return;
    setParity("checking");
    try {
      const [refit] = await fitAutoEqAsync({ raw: measurement.points, targets: [adjustedCurve(targetPoints, gains)], kind: "shootout", ...DEFAULT_FITTER, headphoneType: measurement.type, sampleRate: 48000 });
      setParity(shapeDifference(filters, refit.filters));
    } catch { setParity(null); setNote("The refit check did not finish."); }
  }
  const tally = blind && blind.state !== "unavailable" ? blindTally(blind.rounds) : null;
  const times = (count: number) => count === 1 ? "once" : `${count} times`;
  const counts = tally ? `your tuning ${times(tally.tuned)} and ${startName} ${times(tally.start)}${tally.none ? `, with no preference ${times(tally.none)}` : ""}` : "";
  const blindLine = !blind ? null
    : blind.state === "unavailable" ? `The blind comparison was not available: ${blind.reason}`
    : blind.state === "skipped" ? (tally?.total ? `You stopped the blind comparison after ${tally.total} of ${BLIND_ROUNDS} rounds. You picked ${counts}.` : "You skipped the blind comparison.")
    : `Over ${BLIND_ROUNDS} blind rounds you picked ${counts}.`;
  const chance = blind?.state === "chosen" ? blindChance(blind.rounds) : null;
  const blindMeaning = chance === null || !tally ? null
    : tally.tuned + tally.start === 0 ? "You heard no difference worth choosing between."
    : chance < .1 ? `Every round went the same way. Guessing would do that about ${Math.round(chance * 100)} times in 100, so this is a fairly clear preference for ${tally.tuned ? "your tuning" : startName}.`
    : "Guessing could easily give this split, so it does not show a clear preference either way. Five rounds only show one when every round goes the same way.";
  const secondPass = (key: RegionKey) => {
    const choice = choices.find(row => row.region === key), second = lastAnswer(attempts, key, 2);
    if (choice) return `${signedDb(choice.first)} then ${signedDb(choice.second)}; kept ${choice.which === "between" ? "in between" : `the ${choice.which}`}`;
    return second !== null && second === lastAnswer(attempts, key, 1) ? "Same answer both times" : "Not repeated";
  };

  return <main className="gt">
    <header className="gt-head"><p className="gt-kicker">Result</p><h1 ref={heading} tabIndex={-1}>Your EQ</h1>
      {blindLine && <p>{blindLine}</p>}{blindMeaning && <p>{blindMeaning}</p>}</header>
    <GuidedGraph target={targetPoints} gains={gains} active={null} raw={raw}/>
    <section className="gt-section">
      <table className="gt-table"><caption>Your five settings, on top of {startName}</caption>
        <thead><tr><th scope="col">Region</th><th scope="col">Change</th><th scope="col">Second pass</th></tr></thead>
        <tbody>{REGIONS.map(region => <tr key={region.key}><th scope="row">{region.name}</th><td>{attempts.some(row => row.region === region.key && row.state === "accepted") ? signedDb(gains[region.key]) : "Skipped, left as it was"}</td><td>{secondPass(region.key)}</td></tr>)}</tbody></table>
    </section>
    <div className="gt-actions">
      <Button weight="primary" disabled={empty || !!savedId} onClick={save}>{savedId ? "Saved" : "Save to my collection"}</Button>
      <Button disabled={empty} onClick={() => download("guided-tuning-eq.txt", exactEqText(filters, preamp(), name))}>Download the EQ</Button>
      {!raw && <Button onClick={() => download("guided-tuning-target.txt", adjustedCurve(targetPoints, gains).map(([hz, db]) => `${hz.toFixed(2)}\t${db.toFixed(3)}`).join("\n") + "\n")}>Download the tuned target</Button>}
    </div>
    {empty && <p className="gt-quiet">Nothing was changed, so there is no EQ to save.</p>}
    {note && <p className="gt-quiet" role="status">{note} {savedId && <Link href={`/preference-tuning#saved-eq=${savedId}`}>Listen to it in the Tune editor</Link>}</p>}
    <section className="gt-section gt-ruled">
      <h2>Exactly what you heard</h2>
      <p className="gt-quiet">The saved and downloaded EQ is the same filter list you listened to: {raw ? "your five settings" : `the ${fit?.filters.length ?? 0} filters that match your headphones to the target, followed by your settings`}. No refit, so nothing shifts.</p>
      {!raw && measurement && <>
        <p className="gt-quiet">Make my EQ in the editor would instead fit fresh filters to the tuned target. This checks how far that refit lands from what you heard.</p>
        <Button disabled={parity === "checking"} onClick={() => void checkRefit()}>{parity === "checking" ? "Checking…" : "Check a refit"}</Button>
        {parity && parity !== "checking" && <p role="status">A fresh 10-band fit differs from what you heard by at most {parity.maxDb.toFixed(1)} dB (near {parity.atHz >= 1000 ? `${(parity.atHz / 1000).toFixed(1)} kHz` : `${Math.round(parity.atHz)} Hz`}), {parity.rmsDb.toFixed(2)} dB on average.</p>}
      </>}
      <p className="gt-quiet">Fine-tuning this result in the editor is not part of the prototype yet. The tuned target file above can be imported there.</p>
    </section>
    <div className="gt-actions"><Button onClick={onBack}>Back</Button><Button onClick={onRestart}>Start again</Button></div>
  </main>;
}
