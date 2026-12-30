"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Eye, EyeClosed, Headphones } from "lucide-react";
import BeforeYouListen from "@/components/before-you-listen";
import PlayButton from "@/components/play-button";
import { SongVote } from "@/components/song-controls";
import type { LoudnessTarget } from "./levels";
import { START_VOLUME } from "@/lib/song-peaks";
import LoopToggle from "@/components/loop-toggle";
import TrackWaveform from "@/components/track-waveform";
import { loadCuratedWaveform } from "@/lib/load-curated-waveform";
import { insideLoop, loopAt, type LoopRange } from "@/lib/playback-loop";
import { focusComparisonPlayback } from "@/lib/comparison-focus";
import type { TrackAnalysis } from "@/lib/loudness";
import { musicDisplayTitle } from "@/lib/music-display";
import { listeningPool } from "@/lib/music-catalog";
import { parseMeasurement } from "@/lib/measurement";
import { measurementChannelMatch, loadLibraryEqs, type LibraryEq } from "@/lib/music-library-eq";
import { savedEqToBlindPreset, type EqPreset } from "@/lib/blind-eq";
import { EQ_COMPARISON_PLAY_EVENT } from "@/lib/tuning-playback-owner";
import { eqCurveSpan, eqCurveText } from "@/lib/eq-curve";
import EqCurve from "./eq-curve";
import ComparePicker, { type Device, type Loaded, type Picker } from "./picker";
import { Cover } from "@/components/music-cover";
import SongPicker from "./song-picker";
import { COMPARE_SESSION_KEY, keepInTab, keptInTab } from "@/lib/tab-memory";
import { useOwnMusic } from "@/lib/use-own-music";
import { ComparisonAudio, original, type Side, type Song } from "./audio";
import { Button, Row, Select, Sheet, Switch } from "@/components/kit";
import { Ballot, ChoicesGroup, ListenFrame } from "@/components/listen/listen-parts";
import PlayerFrame from "@/components/listen/player-frame";
import EarSetupRows from "@/components/ear-setup-rows";
import { useEarSetup } from "@/lib/use-ear-setup";
import "@/components/listen/listen.css";
import "./quick-compare.css";

const songs: Song[] = listeningPool.map(track => ({ title: track.title, artist: track.artist, duration: track.duration, url: track.fileUrl, catalogUrl: track.url }));
/** `matched` says whether both EQs played equally loud, which the results name later. */
type Session = { total: number; votes: [number, number]; ties: number; start: number; matched: boolean };
const votesIn = (session: Session) => session.votes[0] + session.votes[1] + session.ties;
/** The two EQs, headphones, settings and votes stay while other pages are open, in this tab only. */
type KeptCompare = { slots: [Loaded | null, Loaded | null]; device: Device | null; blind: boolean; trials: string; target: LoudnessTarget; useCorrection: boolean; song?: string; session?: Session | null };
function keptCompare(): KeptCompare | null {
  try {
    const kept = JSON.parse(keptInTab(COMPARE_SESSION_KEY) ?? "null") as KeptCompare | null;
    const whole = kept && kept.slots.length === 2 && kept.slots.every(slot => slot === null || typeof slot.preset.name === "string" && slot.preset.channels.length === 2 && slot.preset.channels.every(channel => Array.isArray(channel.filters)))
      && (kept.device === null || typeof kept.device.id === "string") && typeof kept.trials === "string" && (kept.target === "max" || kept.target === "off" || Number.isFinite(kept.target));
    return whole ? { ...kept, session: keptSession(kept) } : null;
  } catch { return null; }
}
function keptSession({ session, slots, device }: KeptCompare): Session | null {
  if (!session || !device || !slots[0] || !slots[1] || !Array.isArray(session.votes) || session.votes.length !== 2) return null;
  const counts = [session.total, ...session.votes, session.ties].every(count => Number.isSafeInteger(count) && count >= 0);
  return counts && session.total > 0 && votesIn(session) <= session.total && Number.isFinite(session.start) && session.start >= 0 && typeof session.matched === "boolean" ? session : null;
}
const sides = [0, 1] as const;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const nameOf = (side: Side) => side === 0 ? "A" : "B";
const shuffled = (): [Side, Side] => crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? [1, 0] : [0, 1];

function savedDevices(eqs: LibraryEq[]) {
  const devices: Device[] = [];
  try {
    for (const raw of JSON.parse(localStorage.getItem("target-lab-measurements") || "[]")) {
      try {
        const m = parseMeasurement(raw);
        devices.push({ id: m.id, name: m.device || m.name, detail: m.name, match: measurementChannelMatch(m), saved: true });
      } catch { /* Older incomplete entries may still have a headphone name on the EQ. */ }
    }
  } catch { /* Device storage is optional for TXT uploads. */ }
  for (const eq of eqs) {
    if (eq.headphone && !devices.some(device => device.id === eq.measurementId || device.name === eq.headphone)) {
      devices.push({ id: eq.measurementId || eq.headphone, name: eq.headphone, detail: "From Saved EQs", match: eq.channelMatch });
    }
  }
  return devices;
}

export default function EqCompare() {
  const [saved, setSaved] = useState<LibraryEq[]>([]), [devices, setDevices] = useState<Device[]>([]);
  const [device, setDevice] = useState<Device | null>(null);
  const [slots, setSlots] = useState<[Loaded | null, Loaded | null]>([null, null]);
  const [order, setOrder] = useState<[Side, Side]>([0, 1]), [blind, setBlind] = useState(false);
  const [trials, setTrials] = useState("5");
  const [session, setSession] = useState<Session | null>(null);
  const [heard, setHeard] = useState(0);
  const completed = session ? votesIn(session) : 0;
  const active = !!session && completed < session.total;
  const both = !!slots[0] && !!slots[1];
  const validCount = /^\d+$/.test(trials) && Number.isSafeInteger(Number(trials)) && Number(trials) > 0;
  const [song, setSong] = useState<Song>(songs[0]);
  const ownMusic = useOwnMusic();
  const [duration, setDuration] = useState(song.duration), [position, setPosition] = useState(0);
  const [loop, setLoop] = useState<LoopRange | null>(null);
  const [wave, setWave] = useState<Pick<TrackAnalysis, "waveform"> | null>(null), [waveMissing, setWaveMissing] = useState(false);
  const [picker, setPicker] = useState<Picker | { kind: "song" } | null>(null), [error, setError] = useState("");
  const [target, setTarget] = useState<LoudnessTarget>("max"), [useCorrection, setUseCorrection] = useState(true);
  const [lufs, setLufs] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [reminder, setReminder] = useState<{ side: Side | null } | null>(null);
  const [skipReminder, setSkipReminder] = useState(false), [skipDraft, setSkipDraft] = useState(false);
  const remindedForSong = useRef(false);
  const [volume, setVolume] = useState(START_VOLUME), [zoom, setZoom] = useState(1), [optionsOpen, setOptionsOpen] = useState(false);
  const audible = useRef(true);
  const [selectedSide, setSelectedSide] = useState<Side>(0);
  const [playingSlot, setPlaying] = useState<Side | null>(null), [pendingSlot, setPending] = useState<Side | null>(null);
  // The engine and vote totals always use the original slot indices. Only the UI shuffles.
  const playing = playingSlot == null ? null : order[playingSlot];
  const pending = pendingSlot == null ? null : order[pendingSlot];
  const [measuring, setMeasuring] = useState(false);
  const audio = useRef<ComparisonAudio | null>(null), cursor = useRef(0), playRequest = useRef(0);
  const panelHeading = useRef<HTMLHeadingElement>(null), sessionEnded = useRef(false);

  useEffect(() => {
    let cancel: (() => void) | undefined;
    const showPresets = (eqs: LibraryEq[]) => {
      const headphones = savedDevices(eqs);
      setSaved(eqs); setDevices(headphones);
      const ids = new URLSearchParams(location.hash.slice(1)).getAll("saved-eq");
      if (!ids.length) return;
      history.replaceState(history.state, "", location.pathname + location.search);
      try {
        if (ids.length > 2 || new Set(ids).size !== ids.length) throw Error("Choose two different saved EQs.");
        const loaded = ids.map(id => {
          const eq = eqs.find(row => row.id === id);
          if (!eq) throw Error("That saved EQ is unavailable in this browser. Load a preset on either side.");
          return { preset: savedEqToBlindPreset(eq), eq };
        });
        setSlots([loaded[0], loaded[1] || null]);
        setSession(null); setBlind(loaded.length === 2);
        setOrder(loaded.length === 2 ? shuffled() : [0, 1]);
        const first = loaded[0].eq;
        const sameModel = loaded.every(({eq}) => (first.measurementId && eq.measurementId === first.measurementId) || (first.headphone && eq.headphone === first.headphone));
        if (sameModel) setDevice(headphones.find(d => d.id === first.measurementId || d.name === first.headphone) ?? null);
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Couldn’t load saved EQs."); }
    };
    let live = true;
    const restore = () => {
      if (!live) return;
      const kept = keptCompare(), song = kept && songs.find(row => row.url === kept.song);
      if (kept) {
        const running = kept.session && votesIn(kept.session) < kept.session.total;
        if (kept.blind || running) { setBlind(true); setOrder(shuffled()); }
        setSlots(kept.slots); setDevice(kept.device); setTrials(kept.trials); setTarget(kept.target); setUseCorrection(kept.useCorrection);
        // The trial that was open starts again, at the session's own start.
        if (kept.session && (song || !running)) { setSession(kept.session); if (running) { cursor.current = kept.session.start; setPosition(kept.session.start); } }
      }
      if (song) { setSong(song); setDuration(song.duration); }
      setReady(true);
    };
    queueMicrotask(restore);
    const frame = requestAnimationFrame(() => { cancel = loadLibraryEqs(showPresets); });
    return () => { live = false; cancelAnimationFrame(frame); cancel?.(); };
  }, []);
  useEffect(() => {
    if (ready) keepInTab(COMPARE_SESSION_KEY, JSON.stringify({ slots, device, blind, trials, target, useCorrection, song: song.url, session } satisfies KeptCompare));
  }, [ready, slots, device, blind, trials, target, useCorrection, song, session]);
  // A song from the listener's device cannot be kept, so a session with one cannot go on after leaving. The browser asks first.
  const wouldLoseVotes = active && completed > 0 && !!song.file;
  useEffect(() => {
    if (!wouldLoseVotes) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [wouldLoseVotes]);
  // The waveform loads after the page. A song that has been decoded already has its own.
  useEffect(() => {
    const url = song.url;
    if (!ready || !url) return;
    let live = true;
    void loadCuratedWaveform(url).catch(() => null).then(drawn => {
      if (!live) return;
      if (drawn) setWave(current => current ?? drawn); else setWaveMissing(true);
    });
    return () => { live = false; };
  }, [ready, song]);
  useEffect(() => {
    if (active || !sessionEnded.current) return;
    sessionEnded.current = false;
    panelHeading.current?.focus();
  }, [active]);

  useEffect(() => {
    const requests = playRequest;
    const timer = window.setInterval(() => {
      const engine = audio.current;
      if (!engine) return;
      const slot = engine.side;
      if (audible.current && slot !== null && engine.player.time > cursor.current && engine.player.context.state === "running") {
        setHeard(mask => mask | (1 << slot));
      }
      cursor.current = engine.player.time;
      setPosition(cursor.current); setPlaying(engine.side); setPending(engine.pending); setMeasuring(engine.preparingLevels);
    }, 90);
    const hidden = () => { if (document.hidden) { playRequest.current++; audio.current?.stop(); } };
    document.addEventListener("visibilitychange", hidden);
    const leaving = () => { requests.current++; audio.current?.stop(); };
    const otherPlayback = (event: Event) => {
      if (audio.current?.ownsPlaybackEvent(event)) return;
      leaving();
    };
    window.addEventListener("pagehide", leaving);
    window.addEventListener(EQ_COMPARISON_PLAY_EVENT, otherPlayback);
    return () => {
      clearInterval(timer); document.removeEventListener("visibilitychange", hidden); window.removeEventListener("pagehide", leaving);
      window.removeEventListener(EQ_COMPARISON_PLAY_EVENT, otherPlayback);
      requests.current++; audio.current?.close(); audio.current = null;
    };
  }, []);
  // Both EQs were matched with the sides as they were.
  const { swap } = useEarSetup(), matchedSwap = useRef(swap);
  useEffect(() => { if (matchedSwap.current !== swap) { matchedSwap.current = swap; invalidate(); } }, [swap]);
  function invalidate() {
    playRequest.current++; audio.current?.invalidate(); setLufs(null);
    setPlaying(null); setPending(null); setError("");
  }
  function newSession() {
    invalidate(); setSession(null); setHeard(0);
    remindedForSong.current = false; setSkipReminder(false);
  }
  function engineFor(source: Song, part = loop) {
    if (!audio.current) {
      const engine = new ComparisonAudio(source, (seconds, peaks) => {
        if (audio.current === engine) { setDuration(seconds); setWave(peaks); }
      });
      audio.current = engine;
      engine.player.seek(cursor.current);
      engine.loop = part;
      engine.player.setVolume(volume);
    }
    return audio.current;
  }
  function chooseSong(next: Song) {
    setPicker(null);
    if (next === song) return;
    setSession(null); invalidate(); remindedForSong.current = false; audio.current?.close(); audio.current = null;
    cursor.current = 0; setPosition(0); setDuration(next.duration); setWave(null); setWaveMissing(false); setZoom(1); setLoop(null); setSong(next);
    if (next.file) {
      try {
        const engine = engineFor(next, null);
        void engine.load().catch(() => { if (audio.current === engine) setError("Couldn’t read this audio file. Try a shorter WAV or MP3."); });
      } catch { setError("Audio is unavailable in this browser."); }
    }
  }
  function choosePreset(side: Side, value: Loaded) {
    newSession(); setPicker(null);
    const slot = order[side];
    // Listening blind takes the button that opened the picker away, so the focus moves on to Play.
    if (slots[1 - slot]) { setBlind(true); setOrder(shuffled()); setSelectedSide(0); focusComparisonPlayback(document); }
    setSlots(current => slot === 0 ? [value, current[1]] : [current[0], value]);
  }
  function currentPresets(): [EqPreset, EqPreset] {
    return [slots[0]?.preset ?? original, slots[1]?.preset ?? original];
  }
  async function listen(side: Side, requestedTarget = target) {
    setSelectedSide(side);
    if (!device) { setPicker({ kind: "headphones" }); return; }
    if (!slots[order[side]]) { setPicker({ kind: "eq", side }); return; }
    const token = ++playRequest.current;
    setError("");
    try {
      const engine = engineFor(song);
      const presets = currentPresets();
      const task = engine.play(order[side], presets, useCorrection ? device.match : undefined, requestedTarget);
      setPending(engine.pending); setMeasuring(engine.preparingLevels); setPlaying(engine.side);
      await task;
      if (token === playRequest.current) { setPlaying(engine.side); setPending(engine.pending); setMeasuring(engine.preparingLevels); setLufs(engine.lufs); }
    } catch (cause) {
      if (token === playRequest.current) { setPlaying(null); setPending(null); setError(cause instanceof Error ? cause.message : "Couldn’t play the song."); }
    }
  }
  function requestListen(side: Side) {
    if (device && slots[order[side]] && !skipReminder && !remindedForSong.current && audio.current?.side == null && audio.current?.pending == null) {
      setSkipDraft(false); setReminder({ side });
      try {
        void engineFor(song).prepare(currentPresets(), useCorrection ? device.match : undefined)
          .catch(() => { /* Play retries and reports failures after confirmation. */ });
      } catch { /* Unsupported audio is reported by listen(). */ }
      return;
    }
    void listen(side);
  }
  function changeTarget(next: LoudnessTarget) {
    const engine = audio.current, resume = engine?.side ?? engine?.pending;
    playRequest.current++; engine?.stop();
    setPlaying(null); setPending(null); setLufs(null); setError(""); setTarget(next);
    if (resume != null) void listen(order[resume], next);
  }
  function seek(seconds: number) {
    const time = Math.max(0, Math.min(duration, seconds));
    const engine = audio.current, side = engine?.side ?? engine?.pending;
    playRequest.current++; engine?.stop(); engine?.player.seek(time);
    cursor.current = time; setPosition(time); setPending(null);
    if (side != null) void listen(order[side]);
  }
  function changeLoop(next: LoopRange | null) {
    const engine = audio.current;
    setLoop(next); setLufs(null); setError("");
    if (engine) engine.loop = next;
    // The same sound picks up again inside the new loop, once both EQs are matched there.
    const now = engine?.player.time ?? position, from = insideLoop(next, now);
    if ((engine?.side ?? engine?.pending) != null || from !== now) seek(from);
  }
  function toggleBlind() {
    if (blind) { setBlind(false); return; }
    resetTrial(position); setSession(null); setOrder(shuffled()); setBlind(true);
  }
  function resetTrial(time: number) {
    playRequest.current++;
    audio.current?.stop(); audio.current?.player.seek(time);
    cursor.current = time; setPosition(time); setPlaying(null); setPending(null);
    setSelectedSide(0); setHeard(0); setError("");
  }
  function begin() {
    if (!validCount || !both || !device || active) return;
    const start = position >= duration ? 0 : position;
    resetTrial(start); setOrder(shuffled()); setBlind(true);
    remindedForSong.current = false; setSkipReminder(false);
    setSession({ total: Number(trials), votes: [0, 0], ties: 0, start, matched: target !== "off" });
    focusComparisonPlayback(document);
  }
  function finish() {
    sessionEnded.current = true;
    resetTrial(session?.start ?? 0); setBlind(false); setOrder([0, 1]);
  }
  function vote(side: Side | null) {
    if (!session || !active || heard !== 3) return;
    const votes: [number, number] = [...session.votes];
    if (side !== null) votes[order[side]]++;
    setSession({ ...session, votes, ties: session.ties + Number(side === null) });
    if (completed + 1 === session.total) finish();
    else { resetTrial(session.start); setOrder(shuffled()); focusComparisonPlayback(document); }
  }
  const transportSide = slots[order[selectedSide]] ? selectedSide : slots[order[0]] ? 0 : slots[order[1]] ? 1 : selectedSide;
  const playDisabled = slots.every(slot => !slot);
  const inProgress = playing !== null || pending !== null;
  // Both cards share one vertical scale. While listening blind no preset reaches the curve at all.
  // The page renders many times a second while a song plays, and the scale and the words only change with the EQs.
  const curveSpan = useMemo(() => blind ? 12 : eqCurveSpan(slots.map(slot => slot?.preset)), [blind, slots]);
  const curveWords = useMemo(() => blind ? null : slots.map(slot => slot && eqCurveText(slot.preset)), [blind, slots]);
  const mismatch = device && slots.some(item => item?.eq?.headphone && item.eq.measurementId !== device.id && item.eq.headphone.toLowerCase() !== device.name.toLowerCase());

  const heardLufs = lufs === null ? "" : `${lufs.toFixed(1).replace("-", "−")} LUFS`;
  const matched = target === "off" ? "Loudness matching is off." : heardLufs ? `${loop ? "Loop: both EQs at" : "Both EQs play at"} about ${heardLufs} at full volume.` : `Both EQs will play equally loud${loop ? " in this loop" : ""}.`;
  const status = error || (pending !== null ? measuring ? "Checking EQ levels…" : "Loading song…" : playDisabled ? "Load an EQ on either side to play." : matched);
  const stopPlayback = () => { playRequest.current++; audio.current?.stop(); setPlaying(null); setPending(null); };

  const summary = <Button weight="quiet" id="quick-headphones" aria-haspopup="dialog" disabled={active} title={active ? "End the session to change headphones" : undefined} onClick={() => setPicker({ kind: "headphones" })}><Headphones size={16} aria-hidden="true"/><span>{device?.name || "Choose headphones"}</span></Button>;

  const settings = <>
    <Row label="Loudness" hint={active ? "Locked during a blind session" : target === "off" ? "The louder EQ may seem better" : target === "max" ? `Both EQs matched${loop ? " in the loop" : ""}, as loud as this song allows` : lufs !== null && lufs < target - .05 ? `Playing at about ${heardLufs} to leave peak headroom` : `Both EQs matched to the same level${loop ? " in the loop" : ""}`}>
      <Select id="eq-match-levels" aria-label="Match loudness" value={target} disabled={active} onChange={event => changeTarget(event.target.value === "off" || event.target.value === "max" ? event.target.value : Number(event.target.value) as LoudnessTarget)}>
        <option value="max">Loudest</option><option value="-14">−14 LUFS</option><option value="-16">−16 LUFS</option><option value="-18">−18 LUFS</option><option value="off">Off</option>
      </Select>
    </Row>
    {device?.match && <Row label="Channel Balance" hint={active ? "Locked during a blind session" : "Your headphone’s left and right correction, on both EQs"}>
      <Switch label="Apply headphone channel correction to both EQs" disabled={active} checked={useCorrection} onChange={value => { invalidate(); setUseCorrection(value); }}/>
    </Row>}
    <EarSetupRows disabled={active}/>
  </>;

  const panel = session && active ? <>
    <h2>Blind Session</h2>
    <p className="yy-stat" role="status">Trial <strong>{completed + 1}</strong>of {session.total}</p>
    <progress className="yy-progress" aria-label="Trials finished" max={session.total} value={completed}/>
    <div className="yy-actions"><Button onClick={() => {
      if (!completed || window.confirm("End this session and discard your votes?")) { finish(); setSession(null); }
    }}>End session</Button></div>
  </> : <>
    <h2 ref={panelHeading} tabIndex={-1}>{session ? "Results" : "Blind Session"}</h2>
    {session && <ol className="yy-results" role="status">
      {sides.map(slot => <li key={slot}><strong>{slots[slot]?.preset.name}</strong><span>{session.votes[slot]} of {completed} preferred</span></li>)}
      {session.ties > 0 && <li><strong>No preference</strong><span>{session.ties} tied</span></li>}
    </ol>}
    {session && !session.matched && <p className="yy-note">Loudness matching was off, so the louder EQ had an advantage.</p>}
    <p className="yy-note" id="blind-help">{!validCount ? "Enter a whole number of trials, starting at 1." : !both ? "Load both EQs to begin." : !device ? "Choose headphones to begin." : "Names are hidden and A and B shuffle for each trial."}{target === "off" && session?.matched !== false && " Loudness matching is off, so the louder EQ has an advantage."}</p>
    <div className="yy-actions trial-start">
      <label>Trials <input inputMode="numeric" type="number" min="1" step="1" value={trials} aria-invalid={!validCount} onChange={event => setTrials(event.target.value)}/></label>
      <Button weight="primary" aria-describedby="blind-help" disabled={!both || !device || !validCount} onClick={begin}>Begin session</Button>
    </div>
    {both && <Button wide onClick={toggleBlind}>
      {blind ? <Eye size={16} aria-hidden="true"/> : <EyeClosed size={16} aria-hidden="true"/>}{blind ? "Reveal EQs" : "Listen blind"}
    </Button>}
  </>;

  return <div className="blind-eq-page quick-compare">
    <ListenFrame mode="compare" title="A/B EQs" private summary={summary} panel={panel} settings={settings} inert={Boolean(reminder)}>
      <div className="yy-play-area">
        <div className="quick-decks">
          {sides.map(side => {
            const letter = nameOf(side), slot = slots[order[side]], isPlaying = playing === side;
            const selected = Boolean(slot) && transportSide === side;
            return <section key={side} className="quick-deck" data-side={letter} data-playing={isPlaying} data-selected={selected} aria-label={`Side ${letter}`}>
              <h2><button type="button" className="quick-side" aria-label={`Listen to ${letter}`} aria-pressed={selected} onClick={() => { if (playing !== side && pending !== side) requestListen(side); }}>
                <span className="quick-letter">{letter}</span>
                <EqCurve preset={blind ? undefined : slot?.preset} span={curveSpan} hidden={blind}/>
              </button></h2>
              {curveWords && slot && <p className="sr-only">{slot.preset.name}: {curveWords[order[side]]}</p>}
              {!blind &&
                <button type="button" className="quick-preset" aria-label={`Load EQ on ${letter}${slot ? ", " + slot.preset.name : ""}`} onClick={() => setPicker({ kind: "eq", side })}>
                  <span>{slot?.preset.name ?? "Load EQ"}</span><ChevronDown size={16} aria-hidden="true"/>
                </button>}
            </section>;
          })}
        </div>
        <section className="yy-deck" aria-label="Player">
          <PlayerFrame volume={volume} onVolume={next => { audible.current = next > 0; setVolume(next); audio.current?.player.setVolume(next); }} time={`${clock(position)} / ${clock(duration)}`} optionsId="quick-options" onOptions={() => setOptionsOpen(true)}
            zoom={zoom} maxZoom={8} zoomDisabled={!wave} onZoom={setZoom} tools={<LoopToggle loop={loop} disabled={!duration} onToggle={() => changeLoop(loop ? null : loopAt(audio.current?.player.time ?? position, duration))}/>} status={<span id="quick-status">{status}</span>} alert={!!error}
            ballot={active && <Ballot locked={heard !== 3} reason={volume === 0 ? "Raise the volume to listen before voting." : heard ? `Listen to ${heard & (1 << order[0]) ? "B" : "A"} to unlock voting.` : "Listen to both first"} onVote={choice => vote(choice === "a" ? 0 : choice === "b" ? 1 : null)}
          after={<p className="yy-ballot-reason" role="status">{completed + 1 === session?.total ? "Vote to see your results." : "Vote to start the next trial."}</p>}/>}
            votes={!song.file && song.catalogUrl && <SongVote url={song.catalogUrl}/>}
            lead={<>
              <PlayButton size="lg" className="yy-play" playing={inProgress} disabled={playDisabled} aria-describedby={playDisabled ? "quick-status" : undefined} playLabel={`Play with EQ ${nameOf(transportSide)}`} pauseLabel="Pause playback" data-player-toggle onClick={() => { if (inProgress) stopPlayback(); else requestListen(transportSide); }}/>
              <button type="button" className="yy-song quick-song" disabled={active} aria-haspopup="dialog" aria-label={`Choose song, ${musicDisplayTitle(song.title, song.catalogUrl)}`} onClick={() => setPicker({ kind: "song" })}>
                <Cover row={{ title: song.title, artist: song.artist, url: song.catalogUrl, own: !!song.file, art: ownMusic.own.find(track => track.file === song.file)?.art }} size={40} eager/>
                <span className="yy-song-copy"><strong>{musicDisplayTitle(song.title, song.catalogUrl)}</strong><span>{song.artist}</span></span>
                <ChevronDown size={16} aria-hidden="true"/>
              </button>
            </>}>
            <TrackWaveform compact maxPixelRatio={4} hideZoom hideHeading zoom={zoom} onZoom={setZoom} analysis={wave} sourceUrl={song.url} position={position} duration={duration} playing={playing !== null} getPlaybackPosition={() => audio.current?.player.time ?? cursor.current} passage={loop} onLoopChange={changeLoop} onSeek={seek} dynamicRange={0} onDynamicRangeChange={() => {}} placeholder={waveMissing ? "The waveform appears when the song plays." : "Loading waveform…"}/>
          </PlayerFrame>
        </section>
        {mismatch && <p role="status" className="yy-message">A loaded EQ was saved for a different headphone. You’re hearing its original filters on {device.name}.</p>}
      </div>
    </ListenFrame>

    <SongPicker open={picker?.kind === "song"} songs={songs} own={ownMusic.own} song={song} onAdd={ownMusic.add} onSong={chooseSong} onClose={() => setPicker(null)}/>
    {picker && picker.kind !== "song" && <ComparePicker picker={picker} other={picker.kind === "eq" ? slots[1 - order[picker.side]]?.eq : undefined} devices={devices} saved={saved} onClose={() => setPicker(null)}
      onEq={value => { if (picker.kind === "eq") choosePreset(picker.side, value); }}
      onDevice={next => { newSession(); setDevice(next); setUseCorrection(true); setPicker(null); }}
      onRemoveDevice={removed => { setDevices(current => current.filter(row => row.id !== removed.id)); if (device?.id === removed.id) { newSession(); setDevice(null); } }}/>}
    <Sheet open={optionsOpen} onClose={() => setOptionsOpen(false)} title="More" actions={<Button weight="primary" onClick={() => setOptionsOpen(false)}>Done</Button>}>
      <Row label="Before You Listen" hint="Check your volume and turn off other EQ"><Button onClick={() => { stopPlayback(); setOptionsOpen(false); setSkipDraft(skipReminder); setReminder({ side: null }); }}>Show</Button></Row>
      <ChoicesGroup><p>Your votes and results stay in this browser tab and end when you close it. Your own songs and imported EQs are never uploaded.</p></ChoicesGroup>
    </Sheet>
    {reminder && <BeforeYouListen comparisonSession skip={skipDraft} onSkipChange={setSkipDraft}
      onCancel={() => {
        if (reminder.side !== null) audio.current?.invalidate();
        setReminder(null);
      }} onReady={() => {
        const side = reminder.side;
        setSkipReminder(skipDraft); remindedForSong.current = true; setReminder(null);
        if (side != null) void listen(side);
      }}/>}
  </div>;
}
