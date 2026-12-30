"use client";
import { ShootoutBallot, ShootoutVote } from "@/components/shootout-ballot";
import { useSiteTheme } from "@/lib/graph-theme";
import { shortcutDecision } from "@/lib/playback-shortcuts";
import { usePlaybackShortcutContext } from "@/lib/use-playback-shortcut-context";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Audition, UnmeasuredSound, type SourceKind } from "@/lib/embed-audio";
import { START_VOLUME } from "@/lib/song-peaks";
import { EMBED_LISTENER_KINDS, KIND_LABELS, SIGNAL_LABELS, summarize, type ListenerKind, type StoredPick } from "@/lib/embed-shootout";
import {
  alreadyVoted, bandX, copyText, curvesSeen, markCurvesSeen, markVoted, siteOrigin, targetColor,
  type EmbedConfig, type EmbedReveal,
} from "@/components/embed-common";
import CurvePlot from "@/components/embed-curve-plot";
import PlayButton from "@/components/play-button";
import EarSetup from "./ear-setup";
import "./embed-shootout.css";

type Phase = "loading" | "error" | "intro" | "listen" | "sending" | "done";
type Side = "a" | "b";
type Pick = { round: number; winner: "a" | "b" | "tie"; flipped: boolean; signal: SourceKind };
const MIN_HEARD = 2;
/** How the stage is painted. Mono is painted for the black ground, and the page turns the canvas around on the white one. */
const STAGE_LOOK = {
  dark: { a: [255, 77, 94], b: [77, 141, 255], none: [88, 216, 201], top: "#050d11", bottom: "#02070a", grid: "rgba(186,192,203,.12)", label: "#7f96a6", glow: true, resting: .4, fill: [.5, .02], dashB: false },
  light: { a: [164, 47, 76], b: [20, 95, 157], none: [17, 104, 92], top: "#fbfdfd", bottom: "#edf4f3", grid: "#c5d4d5", label: "#435e68", glow: false, resting: .72, fill: [.5, .02], dashB: false },
  mono: { a: [255, 255, 255], b: [255, 255, 255], none: [255, 255, 255], top: "#000", bottom: "#000", grid: "#4d4d4d", label: "#bdbdbd", glow: false, resting: 1, fill: [.25, .25], dashB: true },
} as const;

function shuffled(count: number): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  return order;
}

/** Live spectrum of the sound before the curves. Only in peek mode it is the sound being heard, with the curves on top. */
function Stage({ audition, side, curves, peek }: { audition: Audition | null; side: Side | null; curves: { a: number[]; b: number[] } | null; peek: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const look = STAGE_LOOK[useSiteTheme()];
  const live = useRef({ side, curves, peek });
  useEffect(() => { live.current = { side, curves, peek }; });
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const g = el.getContext("2d");
    if (!g) return;
    const POINTS = 180, smoothed = new Float32Array(POINTS).fill(-120);
    let frame = 0, width = 0, height = 0;
    const fit = () => {
      const ratio = Math.min(2, window.devicePixelRatio || 1), box = el.getBoundingClientRect();
      width = Math.max(1, box.width); height = Math.max(1, box.height);
      el.width = Math.round(width * ratio); el.height = Math.round(height * ratio);
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    const padL = 8, padB = 22, logLo = Math.log(25), logHi = Math.log(18000);
    const xAt = (hz: number) => padL + (Math.log(hz) - logLo) / (logHi - logLo) * (width - padL * 2);
    const draw = () => {
      const { side: s, curves: c, peek: showCurves } = live.current;
      const rgb = look[s ?? "none"].join(",");
      g.clearRect(0, 0, width, height);
      const plotH = height - padB;
      const bg = g.createLinearGradient(0, 0, 0, height); bg.addColorStop(0, look.top); bg.addColorStop(1, look.bottom);
      g.fillStyle = bg; g.fillRect(0, 0, width, height);
      g.fillStyle = `rgba(${rgb},.07)`; g.font = `800 ${Math.min(plotH * 0.9, 200)}px Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
      if (s) g.fillText(s.toUpperCase(), width / 2, plotH / 2 + 6);
      g.textBaseline = "alphabetic"; g.font = "11px Arial, sans-serif";
      for (const [hz, label] of [[50, "50"], [100, "100"], [500, "500"], [1000, "1k"], [5000, "5k"], [10000, "10k"]] as const) {
        const x = xAt(hz);
        g.strokeStyle = look.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(x, 6); g.lineTo(x, plotH); g.stroke();
        g.fillStyle = look.label; g.fillText(label, x, height - 6);
      }
      if (s && audition?.ctx.state === "running") {
        const raw = audition.spectrum(POINTS, showCurves);
        for (let i = 0; i < POINTS; i++) smoothed[i] = Math.max(raw[i], smoothed[i] - 1.1);
        const yFor = (db: number) => plotH - Math.max(0, Math.min(1, (db + 92) / 70)) * (plotH - 14);
        g.beginPath();
        for (let i = 0; i < POINTS; i++) { const x = xAt(25 * (18000 / 25) ** (i / (POINTS - 1))), y = yFor(smoothed[i]); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
        g.save();
        g.shadowColor = `rgba(${rgb},.9)`; g.shadowBlur = look.glow ? 14 : 0; g.strokeStyle = `rgba(${rgb},1)`; g.lineWidth = 2.2; g.stroke(); g.restore();
        g.lineTo(xAt(18000), plotH); g.lineTo(xAt(25), plotH); g.closePath();
        const fill = g.createLinearGradient(0, 0, 0, plotH); fill.addColorStop(0, `rgba(${rgb},${look.fill[0]})`); fill.addColorStop(1, `rgba(${rgb},${look.fill[1]})`);
        g.fillStyle = fill; g.fill();
      }
      if (showCurves && c) {
        for (const [key, gains] of [["a", c.a], ["b", c.b]] as const) {
          const active = key === s, tone = look[key].join(",");
          g.beginPath();
          const pts = gains.map((db, band) => [padL + bandX(band, width - padL * 2), plotH / 2 - Math.max(-18, Math.min(18, db)) / 18 * (plotH * 0.38)] as const);
          pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
          g.save(); g.shadowColor = `rgba(${tone},.9)`; g.shadowBlur = active && look.glow ? 12 : 0; g.strokeStyle = `rgba(${tone},${active ? 1 : look.resting})`; g.lineWidth = active ? 3 : 1.6; if (look.dashB && key === "b") g.setLineDash([10, 7]); g.stroke(); g.restore();
        }
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [audition, look]);
  return <canvas ref={canvas} className="es-stage" role="img" aria-label={peek ? "Live spectrum of the sound you are hearing, with both curves" : "Live spectrum of the sound before the hidden curves"} />;
}

export default function EmbedShootout({ id, embed = false }: { id: string; embed?: boolean }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [error, setError] = useState("");
  const [config, setConfig] = useState<EmbedConfig | null>(null);
  const [kind, setKind] = useState<ListenerKind>("unknown");
  const [peek, setPeek] = useState(false);
  const [fileName, setFileName] = useState("");
  const [fileError, setFileError] = useState("");
  const [useFile, setUseFile] = useState(false);
  const [opening, setOpening] = useState(false);
  const [sound, setSound] = useState<SourceKind>("noise");
  const [volume, setVolume] = useState(START_VOLUME);
  const [step, setStep] = useState(0);
  const [side, setSide] = useState<Side | null>(null);
  const [playing, setPlaying] = useState(false);
  const [heard, setHeard] = useState({ a: 0, b: 0 });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<EmbedReveal | null>(null);
  const [picksView, setPicksView] = useState<Pick[]>([]);
  const [copied, setCopied] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [seen, setSeen] = useState(false);
  const [soundFailed, setSoundFailed] = useState(false);
  const [missing, setMissing] = useState(false);

  const audition = useRef<Audition | null>(null);
  const [draw, setDraw] = useState<{ order: number[]; flips: boolean[] }>({ order: [], flips: [] });
  const picks = useRef<Pick[]>([]);
  const heardRef = useRef({ a: 0, b: 0 });
  const runId = useRef<string | undefined>(undefined);
  const fileRequest = useRef(0);
  const card = useRef<HTMLElement>(null), heading = useRef<HTMLHeadingElement>(null), firstSide = useRef<HTMLButtonElement>(null), retry = useRef<HTMLButtonElement>(null), fileInput = useRef<HTMLInputElement>(null);
  const followFocus = useRef(false);
  const [auditionState, setAuditionState] = useState<Audition | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/embed-shootouts/${id}`).then(async response => {
      const body = await response.json().catch(() => ({})) as EmbedConfig & { error?: string };
      if (!live) return;
      setRepeat(alreadyVoted(id)); setSeen(curvesSeen(id));
      if (!response.ok) { setMissing(response.status === 404); setError(body.error || "This shootout could not be loaded."); setPhase("error"); return; }
      setConfig(body); setPhase("intro");
    }).catch(() => { if (live) { setError("This shootout could not be loaded. Check your connection and try again."); setPhase("error"); } });
    return () => { live = false; };
  }, [id]);
  useEffect(() => () => { audition.current?.dispose(); audition.current = null; }, []);
  // The system can stop the sound and start it again. Only what is heard counts as listening.
  useEffect(() => {
    if (!auditionState) return;
    const changed = () => setPlaying(auditionState.sounding);
    auditionState.ctx.addEventListener("statechange", changed);
    return () => auditionState.ctx.removeEventListener("statechange", changed);
  }, [auditionState]);

  // The pressed control goes away with its step. Someone whose focus was in the card goes on from the next step, not from the top of the page.
  const keepFocus = () => { followFocus.current ||= !!card.current?.contains(document.activeElement); };
  useEffect(() => {
    if (!followFocus.current || phase === "sending") return;
    followFocus.current = false;
    if (document.activeElement === document.body || card.current?.contains(document.activeElement)) (phase === "listen" ? retry.current ?? firstSide.current : heading.current)?.focus();
  }, [phase, step]);

  const ensureAudition = useCallback(() => {
    if (!audition.current && config) {
      audition.current = new Audition();
      audition.current.setCurves(config.bands, config.trims);
      audition.current.setVolume(volume);
      setAuditionState(audition.current);
    }
    return audition.current!;
  }, [config, volume]);

  const round = config ? config.rounds[draw.order[step]] : undefined;
  const flipped = draw.flips[draw.order[step]] ?? false;
  // Presented A/B -> hidden target index.
  const targetFor = useCallback((s: Side, plan = round, flip = flipped) => plan ? ((s === "a") !== flip ? plan.a : plan.b) : 0, [round, flipped]);

  const listen = useCallback((s: Side) => {
    const engine = audition.current;
    if (!engine || !round) return;
    engine.select(targetFor(s));
    setSide(s);
    void engine.resume().then(() => setPlaying(engine.sounding));
  }, [round, targetFor]);

  async function beginRound(index: number, sequence = draw) {
    const engine = audition.current;
    if (!engine || !config) return;
    const plan = config.rounds[sequence.order[index]], flip = sequence.flips[sequence.order[index]];
    const source: SourceKind = useFile && engine.hasFile() ? "file" : plan.signal;
    setBusy(true); setSound(source);
    try {
      await engine.useSource(source);
      const next = config.rounds[sequence.order[index + 1]];
      if (next && source !== "file") void engine.preload(next.signal).catch(() => undefined);
      engine.select(targetFor("a", plan, flip));
      heardRef.current = { a: 0, b: 0 }; setHeard({ a: 0, b: 0 });
      setSide("a"); setPlaying(engine.sounding);
    } catch (cause) {
      keepFocus();
      // The sound of the round before must not go on under the next pair.
      engine.select(null); void engine.pause(); setPlaying(false); setSide(null);
      // Nor does what was heard of it count for the next pair.
      heardRef.current = { a: 0, b: 0 }; setHeard({ a: 0, b: 0 });
      setSoundFailed(cause instanceof UnmeasuredSound);
      setError(cause instanceof UnmeasuredSound ? "A and B could not be set equally loud, so nothing is played. Check your connection, then try again. Your picks so far are kept." : "Audio could not start in this browser.");
      setPhase("error");
    }
    finally { setBusy(false); }
  }

  function retrySound() {
    keepFocus();
    setError(""); setSoundFailed(false); setPhase("listen");
    void audition.current?.resume().catch(() => undefined).then(() => beginRound(step));
  }

  async function start() {
    if (!config) return;
    keepFocus();
    // Another tab may have finished this shootout or shown its curves since this page was opened.
    if (peek) markCurvesSeen(id);
    if (peek || curvesSeen(id)) setSeen(true);
    if (alreadyVoted(id)) setRepeat(true);
    const engine = ensureAudition();
    await engine.resume().catch(() => undefined);
    const sequence = { order: shuffled(config.rounds.length), flips: config.rounds.map(() => Math.random() < 0.5) };
    setDraw(sequence);
    picks.current = []; setPicksView([]);
    // Missing where an unencrypted page embeds the shootout. The run is then sent without it.
    runId.current = crypto.randomUUID?.();
    setStep(0); setPhase("listen");
    await beginRound(0, sequence);
  }

  // Count how long each side has actually been audible.
  const audible = volume > 0;
  useEffect(() => {
    if (phase !== "listen" || !playing || !side || !audible) return;
    const timer = setInterval(() => {
      heardRef.current = { ...heardRef.current, [side]: heardRef.current[side] + 0.25 };
      setHeard(heardRef.current);
    }, 250);
    return () => clearInterval(timer);
  }, [phase, playing, side, audible]);

  useEffect(() => {
    const hide = () => { if (document.hidden && audition.current) { void audition.current.pause().then(() => setPlaying(false)); } };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);

  async function togglePlay() {
    const engine = audition.current;
    if (!engine) return;
    if (playing) { await engine.pause(); setPlaying(false); } else listen(side ?? "a");
  }

  const finished = !!config && picksView.length === config.rounds.length;
  const canVote = heard.a >= MIN_HEARD && heard.b >= MIN_HEARD && !busy && !finished;

  async function vote(choice: Side | "tie") {
    if (!config || !round || !canVote) return;
    keepFocus();
    const winner: Pick["winner"] = choice === "tie" ? "tie" : (choice === "a") === !flipped ? "a" : "b";
    picks.current = [...picks.current.slice(0, step), { round: draw.order[step], winner, flipped, signal: sound }];
    setPicksView(picks.current);
    if (step + 1 < config.rounds.length) { setStep(step + 1); await beginRound(step + 1); return; }
    await submit();
  }

  async function submit() {
    keepFocus();
    setPhase("sending"); setError("");
    audition.current?.select(null); setPlaying(false);
    const again = repeat || alreadyVoted(id), sighted = peek || seen || curvesSeen(id);
    setRepeat(again);
    try {
      const response = await fetch(`/api/embed-shootouts/${id}/votes`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ picks: picks.current.map(({ round: r, winner, flipped: f, signal }) => ({ round: r, winner, flipped: f, signal })), kind, sighted, practice: again, run: runId.current }),
      });
      const body = await response.json().catch(() => ({})) as EmbedReveal & { error?: string };
      if (!response.ok) { setError(body.error || "Your picks could not be saved."); setPhase("listen"); return; }
      if (!again && body.stored !== false) markVoted(id);
      void audition.current?.pause();
      setResult(body); setPhase("done");
    } catch { setError("Your picks could not be sent. Check your connection and try again."); setPhase("listen"); }
  }

  const shortcutContext = usePlaybackShortcutContext(".es-card");
  useEffect(() => {
    if (phase !== "listen") return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (!["1", "2", "a", "b", "s", " "].includes(event.key.toLowerCase())) return;
      const decision = shortcutDecision(target, event, shortcutContext());
      if (!decision.run) return;
      if (decision.blurTarget) target?.blur();
      const key = event.key.toLowerCase();
      if (key === "1" || key === "a") { event.preventDefault(); listen("a"); }
      else if (key === "2" || key === "b") { event.preventDefault(); listen("b"); }
      else if (key === " " || key === "s") { event.preventDefault(); listen(side === "a" ? "b" : "a"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, listen, side, shortcutContext]);

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    const request = ++fileRequest.current, wanted = () => request === fileRequest.current;
    setFileError(""); setOpening(true);
    try {
      const engine = ensureAudition();
      await engine.loadFile(file, wanted);
      if (!wanted()) return;
      setFileName(engine.fileName); setUseFile(true); setOpening(false);
    } catch (cause) {
      if (!wanted()) return;
      dropFile(); setFileError(cause instanceof Error ? cause.message : "That file could not be used.");
    }
  }

  function dropFile() {
    fileRequest.current++;
    // The browser reports the same file again only after the field was emptied.
    if (fileInput.current) fileInput.current.value = "";
    setOpening(false); setUseFile(false);
  }

  function runAgain() {
    keepFocus();
    setRepeat(true); setResult(null); setSide(null); setPicksView([]); setPhase("intro");
  }

  const mine = useMemo(() => {
    if (!result || !config) return null;
    const stored: StoredPick[] = picksView.map(({ round: r, winner, flipped: f, signal }) => {
      const plan = config.rounds[r];
      return [plan.a, plan.b, winner === "a" ? 0 : winner === "b" ? 1 : 2, f ? 1 : 0, ["noise", "pad", "beat", "file"].indexOf(signal)] as StoredPick;
    });
    return summarize(config.bands.length, [{ hour: 0, kind, sighted: false, picks: stored }]).targets;
  }, [result, config, picksView, kind]);

  const origin = siteOrigin();
  const stageCurves = config && round ? { a: config.bands[targetFor("a")], b: config.bands[targetFor("b")] } : null;
  const roundCount = config?.rounds.length ?? 0;

  const linkProps = embed ? { target: "_blank", rel: "noopener" } : {};

  return <div className={`es-root${embed ? " es-embed" : ""}`}>
    <main ref={card} className="es-card" aria-busy={phase === "loading" || busy}>
      {phase === "loading" && <>
        <h1 className="sr-only">Blind Shootout</h1>
        <p className="es-status">Loading shootout…</p>
      </>}

      {phase === "error" && <div className="es-center"><h1 ref={heading} tabIndex={-1}>{soundFailed ? "This Sound Did Not Load" : "Shootout Unavailable"}</h1><p role="alert">{error}</p>{config && <p>Reloading starts this quick comparison again and clears any choices not yet sent.</p>}<div className="es-actions">{soundFailed && <button type="button" className="es-button es-primary" onClick={retrySound}>Try again</button>}{!missing && <button type="button" className="es-button" onClick={()=>window.location.reload()}>Reload comparison</button>}{!embed && <a className="es-button" href="/share-shootout">Make a new shootout</a>}</div></div>}

      {phase === "intro" && config && <section className="es-intro">
        <p className="es-eyebrow">Blind Shootout · {config.bands.length} targets · about {Math.max(1, Math.round(roundCount * 0.75))} min</p>
        <h1 ref={heading} tabIndex={-1}>{config.title}</h1>
        <p className="es-lead">You will hear short loops through hidden EQ curves and pick the one that sounds better. Sides are shuffled, and the names appear only after your last pick.</p>
        <p>Hear the same short sound with two different balances of bass, middle and high sounds. This quick comparison adds changes to your headphones’ usual sound; it does not use a measurement of your model. A and B are set equally loud for each sound, but perceived loudness can still differ.</p>
        <ul className="es-tips"><li>Best on headphones. <strong>Start with your device volume low</strong> and raise it gently.</li><li>Switch between <b className="es-a">A</b> and <b className="es-b">B</b> as often as you like. The music keeps playing.</li><li>No right answers. Trust what you prefer.</li></ul>
        <fieldset className="es-field"><legend>How are you listening? <small>(optional)</small></legend>
          <div className="es-chips">{EMBED_LISTENER_KINDS.map(option => <label key={option} className={kind === option ? "on" : ""}><input type="radio" name="kind" checked={kind === option} onChange={() => setKind(option)} />{KIND_LABELS[option]}</label>)}</div>
        </fieldset>
        <div className="es-field">
          <label className="es-file"><span>{useFile && fileName ? `Using “${fileName}”` : "Use my own audio instead (optional)"}</span>
            <input ref={fileInput} type="file" accept="audio/*" onChange={event => void chooseFile(event.target.files?.[0])} /></label>
          <p className="es-note">Your file is played in this browser only. It is never uploaded.</p>
          <p className="es-note" role="status">{opening ? "Opening your file…" : useFile ? "Your file is ready." : ""}</p>
          {fileError && <p className="es-error" role="alert">{fileError}</p>}
          {(useFile || opening) && <button type="button" className="es-mini" onClick={() => { fileInput.current?.focus(); dropFile(); }}>Go back to the built-in sounds</button>}
        </div>
        <label className="es-check"><input type="checkbox" checked={peek} onChange={event => setPeek(event.target.checked)} /> Show the curves while I listen <small>(counts as a sighted run, kept out of the blind totals)</small></label>
        {seen && !peek && !repeat && <p className="es-note">The curves were already shown in this browser, so this run counts as sighted.</p>}
        {repeat && <p className="es-note">You already sent picks for this shootout from this browser. You can listen again; extra runs are not recorded.</p>}
        <button type="button" className="es-button es-primary" aria-disabled={opening} onClick={() => { if (!opening) void start(); }}>Start listening</button>
        <p className="es-privacy">Only your A/B picks (and the optional answers above) are sent, with a new random number for each run so that it is not counted twice. No account, no cookies and no tracking ID. The creator can view totals and export anonymous completed-run rows, including these choices, optional setup and curve-viewing state. The creator can also choose to share those records with the lab owner.</p>
      </section>}

      {(phase === "listen" || phase === "sending") && config && round && <section className="es-listen">
        <h1 className="sr-only">{config.title}</h1>
        <div className="es-progress" role="progressbar" aria-valuemin={1} aria-valuemax={roundCount} aria-valuenow={Math.min(step + 1, roundCount)} aria-label="Round">
          <span>Round {Math.min(step + 1, roundCount)} of {roundCount}</span>
          <ol>{config.rounds.map((_, i) => <li key={i} className={i < step ? "done" : i === step ? "now" : ""} />)}</ol>
          <span className="es-source">{sound === "file" ? "Your file" : SIGNAL_LABELS[sound]}</span>
        </div>
        <Stage audition={auditionState} side={playing ? side : null} curves={stageCurves} peek={peek} />
        <div className="es-switch" role="group" aria-label="Choose which option to hear">
          {(["a", "b"] as const).map(s => <button key={s} ref={s === "a" ? firstSide : undefined} type="button" className={`es-side es-side-${s}`} aria-pressed={side === s} onClick={() => listen(s)}>
            <span className="es-letter">{s.toUpperCase()}</span><span className="es-state">{side === s ? (playing ? "Playing" : "Selected") : "Hear " + s.toUpperCase()}</span><kbd>{s === "a" ? "1" : "2"}</kbd></button>)}
        </div>
        <div className="es-controls">
          <PlayButton size="sm" playing={playing} onClick={() => void togglePlay()}/>
          <label className="es-volume">Volume<input type="range" min="0" max="1" step="0.01" value={volume} onChange={event => { const v = Number(event.target.value); setVolume(v); audition.current?.setVolume(v); }} aria-label="Volume" aria-valuetext={`${Math.round(volume * 100)}%`} /></label>
          <EarSetup/>
          <span className="es-hint">Space or S switches sounds here. Use Pause to stop playback.</span>
        </div>
        <ShootoutBallot aria-describedby="embed-vote-status">
          {(["a", "tie", "b"] as const).map(choice =>
            <ShootoutVote key={choice} choice={choice} locked={heard.a < MIN_HEARD || heard.b < MIN_HEARD}
              disabled={busy || finished} onClick={() => void vote(choice)}/>
          )}
        </ShootoutBallot>
        <p id="embed-vote-status" className="es-note es-center-text" role="status">{phase === "sending" ? "Sending your picks…" : busy ? "Preparing the next sound…" : finished ? "All rounds are answered." : canVote ? "Pick the one you prefer." : !audible ? "Raise the volume to listen before voting." : `Listen to both for ${MIN_HEARD} seconds each to unlock your pick.`}</p>
        {error && <p className="es-error" role="alert">{error} <button ref={retry} type="button" className="es-mini" onClick={() => void submit()}>Try again</button></p>}
      </section>}

      {phase === "done" && result && config && <section className="es-done">
        {(() => {
          const scores = mine ?? [], best = Math.max(...scores.map(t => t.score)), leaders = scores.filter(t => t.score === best);
          const winner = leaders.length === 1 ? result.reveal[leaders[0].index] : null;
          return <>
            <p className="es-eyebrow">The reveal</p>
            <h1 ref={heading} tabIndex={-1}>{winner ? <>Your Favorite: <span className="es-dot" data-line={leaders[0].index} style={{ background: targetColor(leaders[0].index) }} aria-hidden="true" />{winner.name}</> : "No Clear Favorite From These Choices"}</h1>
            <CurvePlot label={`Frequency response of ${result.reveal.map(t => t.name).join(", ")}`} series={result.reveal.map(t => ({ name: t.name, bands: t.bands }))} />
            <ul className="es-reveal">
              {result.reveal.map((target, index) => {
                const stat = scores[index], crowd = result.crowd.targets[index];
                const share = result.crowd.runs >= 3 ? Math.round(crowd.favorite / result.crowd.runs * 100) : null;
                return <li key={target.id}>
                  <span className="es-dot" data-line={index} style={{ background: targetColor(index) }} aria-hidden="true" />
                  <div><strong>{target.name}</strong>
                    <span>You: {stat.wins + stat.ties / 2} of {stat.comparisons} rounds{share !== null ? ` · ${share}% of ${result.crowd.runs} listeners chose it as their favorite` : ""}</span>
                    <small>By {target.credit}. {target.license} <a href={target.licenseUrl} {...linkProps}>license</a> · <a href={target.sourceUrl} {...linkProps}>source</a>. {target.changes}</small></div>
                </li>;
              })}
            </ul>
            {!repeat && result.stored === false
              ? <p className="es-note">This shootout has reached its listener limit, so your picks were not added to the results.</p>
              : result.crowd.runs < 3 && <p className="es-note">{repeat ? "Extra runs are not recorded." : "You are among the first listeners, so there is no crowd view yet."}</p>}
            <div className="es-actions">
              <button type="button" className="es-button" onClick={async () => { setCopied(await copyText(`${origin}/s/${id}`)); setTimeout(() => setCopied(false), 2000); }}>{copied ? "Link copied" : "Copy link to share"}</button><span className="sr-only" role="status">{copied && "Link copied"}</span>
              <button type="button" className="es-button" onClick={runAgain}>Listen again (not recorded)</button>
              <a className="es-button es-primary" href="/share-shootout" {...linkProps}>Make your own shootout</a>
            </div>
          </>;
        })()}
      </section>}
    </main>
    {!embed && <footer className="es-foot"><a href="/share-shootout">Make your own shootout</a><a href="/privacy">Privacy</a><a href="/curve-credits">Credits</a><Link href="/" prefetch={false}>YinYang EQ</Link></footer>}
    {embed && phase === "done" && <p className="es-foot es-powered">Powered by <Link href="/" prefetch={false} {...linkProps}>YinYang EQ</Link></p>}
  </div>;
}

