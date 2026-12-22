"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Eye, EyeClosed, Headphones } from "lucide-react";
import BeforeYouListen from "@/components/before-you-listen";
import PlayButton from "@/components/play-button";
import type { LoudnessTarget } from "./levels";
import TrackWaveform from "@/components/track-waveform";
import { PlaybackTime } from "@/components/playback-transport";
import { curatedWaveform } from "@/lib/curated-waveforms";
import { musicDisplayTitle } from "@/lib/music-display";
import { listeningPool } from "@/lib/music-catalog";
import { parseMeasurement } from "@/lib/measurement";
import { measurementChannelMatch, loadLibraryEqs, type LibraryEq } from "@/lib/music-library-eq";
import { savedEqToBlindPreset, type EqPreset } from "@/lib/blind-eq";
import { EQ_COMPARISON_PLAY_EVENT } from "@/lib/blind-eq-audio";
import { eqCurveSpan } from "@/lib/eq-curve";
import EqCurve from "./eq-curve";
import ComparePicker, { type Device, type Loaded, type Picker } from "./picker";
import { Cover } from "@/components/music-cover";
import SongPicker from "./song-picker";
import { useOwnMusic } from "@/lib/use-own-music";
import { ComparisonAudio, original, type Side, type Song } from "./audio";
import "./quick-compare.css";

const songs: Song[] = listeningPool.map(track => ({ title: track.title, artist: track.artist, duration: track.duration, url: track.fileUrl, catalogUrl: track.url }));
type Session = { total: number; votes: [number, number]; ties: number; start: number };
const sides = [0, 1] as const;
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
  const completed = session ? session.votes[0] + session.votes[1] + session.ties : 0;
  const active = !!session && completed < session.total;
  const both = !!slots[0] && !!slots[1];
  const validCount = /^\d+$/.test(trials) && Number.isSafeInteger(Number(trials)) && Number(trials) > 0;
  const [song, setSong] = useState<Song>(songs[0]), [lastLocal, setLastLocal] = useState<Song>();
  const ownMusic = useOwnMusic();
  const [duration, setDuration] = useState(song.duration), [position, setPosition] = useState(0);
  const [wave, setWave] = useState<ReturnType<typeof curatedWaveform>>(null);
  const [picker, setPicker] = useState<Picker | null>(null), [error, setError] = useState("");
  const [target, setTarget] = useState<LoudnessTarget>(-14), [useCorrection, setUseCorrection] = useState(true);
  const [headroom, setHeadroom] = useState(0);
  const [reminder, setReminder] = useState<{ side: Side | null } | null>(null);
  const [skipReminder, setSkipReminder] = useState(false), [skipDraft, setSkipDraft] = useState(false);
  const remindedForSong = useRef(false);
  const [volume, setVolume] = useState(.65);
  const audible = useRef(true);
  const [selectedSide, setSelectedSide] = useState<Side>(0);
  const [playingSlot, setPlaying] = useState<Side | null>(null), [pendingSlot, setPending] = useState<Side | null>(null);
  // The engine and vote totals always use the original slot indices. Only the UI shuffles.
  const playing = playingSlot == null ? null : order[playingSlot];
  const pending = pendingSlot == null ? null : order[pendingSlot];
  const [measuring, setMeasuring] = useState(false);
  const audio = useRef<ComparisonAudio | null>(null), cursor = useRef(0), playRequest = useRef(0);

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
        if (loaded.length === 2) { setOrder(shuffled()); setBlind(true); }
        const first = loaded[0].eq;
        const sameModel = loaded.every(({eq}) => (first.measurementId && eq.measurementId === first.measurementId) || (first.headphone && eq.headphone === first.headphone));
        if (sameModel) setDevice(headphones.find(d => d.id === first.measurementId || d.name === first.headphone) ?? null);
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Couldn’t load saved EQs."); }
    };
    const frame = requestAnimationFrame(() => { cancel = loadLibraryEqs(showPresets); });
    return () => { cancelAnimationFrame(frame); cancel?.(); };
  }, []);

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
  function invalidate() {
    playRequest.current++; audio.current?.invalidate(); setHeadroom(0);
    setPlaying(null); setPending(null); setError("");
  }
  function newSession() {
    invalidate(); setSession(null); setHeard(0);
    remindedForSong.current = false; setSkipReminder(false);
  }
  function engineFor(source: Song) {
    if (!audio.current) {
      const engine = new ComparisonAudio(source, (seconds, peaks) => {
        if (audio.current === engine) { setDuration(seconds); setWave(peaks); }
      });
      audio.current = engine;
      engine.player.seek(cursor.current);
      engine.player.setVolume(volume);
    }
    return audio.current;
  }
  function chooseSong(next: Song) {
    setPicker(null);
    if (next === song) return;
    setSession(null); invalidate(); remindedForSong.current = false; audio.current?.close(); audio.current = null;
    cursor.current = 0; setPosition(0); setDuration(next.duration); setWave(null); setSong(next);
    if (next.file) {
      setLastLocal(next);
      try {
        const engine = engineFor(next);
        void engine.load().catch(() => { if (audio.current === engine) setError("Couldn’t read this audio file. Try a shorter WAV or MP3."); });
      } catch { setError("Audio is unavailable in this browser."); }
    }
  }
  function choosePreset(side: Side, value: Loaded) {
    newSession(); setPicker(null);
    const slot = order[side];
    if (slots[1 - slot]) { setBlind(true); setOrder(shuffled()); setSelectedSide(0); }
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
      if (token === playRequest.current) { setPlaying(engine.side); setPending(engine.pending); setMeasuring(engine.preparingLevels); setHeadroom(engine.headroomDb); }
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
    setPlaying(null); setPending(null); setHeadroom(0); setTarget(next);
    if (resume != null) void listen(order[resume], next);
  }
  function seek(seconds: number) {
    const time = Math.max(0, Math.min(duration, seconds));
    const engine = audio.current, side = engine?.side;
    playRequest.current++; engine?.stop(); engine?.player.seek(time);
    cursor.current = time; setPosition(time); setPending(null);
    if (side != null) void listen(order[side]);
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
    setSession({ total: Number(trials), votes: [0, 0], ties: 0, start });
  }
  function finish() {
    resetTrial(session?.start ?? 0); setBlind(false); setOrder([0, 1]);
  }
  function vote(side: Side | null) {
    if (!session || !active || heard !== 3) return;
    const votes: [number, number] = [...session.votes];
    if (side !== null) votes[order[side]]++;
    setSession({ ...session, votes, ties: session.ties + Number(side === null) });
    if (completed + 1 === session.total) finish();
    else { resetTrial(session.start); setOrder(shuffled()); }
  }
  const waveform = wave ?? (song.url ? curatedWaveform(song.url) : null);
  const transportSide = slots[order[selectedSide]] ? selectedSide : slots[order[0]] ? 0 : slots[order[1]] ? 1 : selectedSide;
  const playDisabled = slots.every(slot => !slot);
  const inProgress = playing !== null || pending !== null;
  // Both cards share one vertical scale. While listening blind no preset reaches the curve at all.
  const curveSpan = blind ? 12 : eqCurveSpan(slots.map(slot => slot?.preset));
  const mismatch = device && slots.some(item => item?.eq?.headphone && item.eq.measurementId !== device.id && item.eq.headphone.toLowerCase() !== device.name.toLowerCase());

  return <div className="blind-eq-page quick-compare"><main inert={Boolean(reminder)}>
    <h1>Compare EQs</h1>
    <p className="quick-intro">{active ? "Tap A or B to switch while the song plays. Vote after listening to both." : "Load two EQs to compare them blind. Each trial shuffles A and B."}</p>
    {active ? <p className="trial-settings">{device?.name} · {target === "off" ? "Loudness matching off" : `Matched at ${(target + headroom).toFixed(1)} LUFS`}</p> : <>
    <div className="quick-setup">
      <button id="quick-headphones" className="quick-device" onClick={() => setPicker({ kind: "headphones" })}><Headphones size={19}/><span>{device?.name || "Choose headphones"}</span><ChevronDown size={15}/></button>
    </div>
    <div className="quick-levels">
      <label htmlFor="eq-match-levels">Match loudness</label>
      <span className="quick-level-choice">
        <select id="eq-match-levels" value={target} aria-describedby="quick-level-hint" onChange={event => changeTarget(event.target.value === "off" ? "off" : Number(event.target.value) as LoudnessTarget)}>
          <option value="-14">On · −14 LUFS</option><option value="-16">On · −16 LUFS</option><option value="-18">On · −18 LUFS</option><option value="off">Off</option>
        </select>
        <ChevronDown size={14} aria-hidden="true"/>
      </span>
      <p id="quick-level-hint">More negative is quieter for both EQs.</p>
      {target !== "off" && headroom < -.05 && <p role="status">Both play at about {(target + headroom).toFixed(1)} LUFS before the volume control to leave peak headroom.</p>}
    </div>
    </>}
    <div className="quick-decks">
      {sides.map(side => {
        const letter = nameOf(side), slot = slots[order[side]], isPlaying = playing === side;
        const selected = Boolean(slot) && transportSide === side;
        return <section key={side} className="quick-deck" data-side={letter} data-playing={isPlaying} data-selected={selected} aria-label={`Side ${letter}`}>
          <h2><button type="button" className="quick-side" aria-label={`Listen to ${letter}`} aria-pressed={selected} onClick={() => { if (playing !== side && pending !== side) requestListen(side); }}>
            <span className="quick-side-head"><span className="quick-letter">{letter}</span>{selected && <span className="quick-side-state">{isPlaying ? "Playing" : "Selected"}</span>}</span>
            <EqCurve preset={blind ? undefined : slot?.preset} span={curveSpan} hidden={blind}/>
          </button></h2>
          {!blind &&
            <button type="button" className="quick-preset" aria-label={`Load EQ on ${letter}${slot ? ", " + slot.preset.name : ""}`} onClick={() => setPicker({ kind: "eq", side })}>
              <span>{slot?.preset.name ?? "Load EQ"}</span><ChevronDown size={16}/>
            </button>}
        </section>;
      })}
    </div>
    {session && active ? <section className="quick-trials" aria-label="Blind session">
      <div className="trial-progress">
        <strong role="status">Trial {completed + 1} of {session.total}</strong>
        <button className="quick-reminder-link" onClick={() => {
          if (!completed || window.confirm("End this session and discard your votes?")) { finish(); setSession(null); }
        }}>End session</button>
      </div>
      <div className="trial-votes">
        <button disabled={heard !== 3} onClick={() => vote(0)}>Prefer A</button>
        <button disabled={heard !== 3} onClick={() => vote(null)}>Tie</button>
        <button disabled={heard !== 3} onClick={() => vote(1)}>Prefer B</button>
      </div>
      <p role="status">{volume === 0 && heard !== 3 ? "Raise the volume to listen before voting." : heard === 3 ? completed + 1 === session.total ? "Vote to reveal your results." : "Vote to start the next trial." :
        heard ? `Listen to ${heard & (1 << order[0]) ? "B" : "A"} to unlock voting.` : "Listen to both sides to vote."}</p>
    </section> : <>
      {session && <section className="trial-results" role="status">
        <strong>Results · {completed} {completed === 1 ? "trial" : "trials"}</strong>
        {sides.map(slot => <div key={slot}><span>{nameOf(slot)} · {slots[slot]?.preset.name}</span><b>{session.votes[slot]}</b></div>)}
        <div><span>Ties</span><b>{session.ties}</b></div>
      </section>}
      <div className="quick-trials">
        <div className="trial-start">
          <label>Trials <input inputMode="numeric" type="number" min="1" step="1" value={trials} aria-invalid={!validCount} onChange={event => setTrials(event.target.value)}/></label>
          <button className="quick-blind" aria-describedby="blind-help" disabled={!both || !device || !validCount} onClick={begin}>Begin session</button>
        </div>
        <p id="blind-help">{!validCount ? "Enter a whole number of trials, starting at 1." : !both ? "Load both EQs to begin." : !device ? "Choose headphones to begin." : "Each trial starts at the same point in the song."}</p>
        {both && <button className="trial-reveal" onClick={toggleBlind}>
          {blind ? <Eye size={18} aria-hidden="true"/> : <EyeClosed size={18} aria-hidden="true"/>}
          {blind ? "Reveal EQs" : "Listen blind"}
        </button>}
      </div>
    </>}
    <section className="quick-bar" aria-label="Shared song player">
      <div className="quick-transport">
        <PlayButton className="quick-transport-playbtn" playing={inProgress} disabled={playDisabled} aria-describedby={playDisabled ? "quick-play-reason" : undefined} playLabel={`Play with EQ ${nameOf(transportSide)}`} pauseLabel="Pause playback" onClick={() => { if (inProgress) { playRequest.current++; audio.current?.stop(); setPlaying(null); setPending(null); } else requestListen(transportSide); }}/>
        <button type="button" className="quick-song" disabled={active} aria-label={`Choose song, ${song.title}`} onClick={() => setPicker({ kind: "song" })}>
          <Cover row={{ title: song.title, artist: song.artist, url: song.catalogUrl, own: !!song.file, art: ownMusic.own.find(track => track.file === song.file)?.art }} size={32} eager/><span><strong>{musicDisplayTitle(song.title, song.catalogUrl)}</strong><small>{song.artist}</small></span><ChevronDown size={14}/>
        </button>
      </div>
      {playDisabled && <p className="quick-play-reason" id="quick-play-reason">Load an EQ on either side to play.</p>}
      <TrackWaveform compact maxPixelRatio={4} hideZoom hideHeading analysis={waveform} sourceUrl={song.url} position={position} duration={duration} playing={playing !== null} getPlaybackPosition={() => audio.current?.player.time ?? cursor.current} onSeek={seek} dynamicRange={0} onDynamicRangeChange={() => {}} placeholder="Loading waveform…"/>
      <PlaybackTime position={position} duration={duration}/>
    </section>
    <div className="quick-foot">
      <div className="quick-playback-row">
        <label className="quick-volume">Volume <input type="range" min="0" max="1" step=".01" value={volume} onChange={event => { const next = Number(event.target.value); audible.current = next > 0; setVolume(next); audio.current?.player.setVolume(next); }}/></label>
        <span role="status">{pending !== null ? measuring ? "Checking EQ levels…" : "Loading song…" : playing !== null ? `Playing ${nameOf(playing)}` : ""}</span>
      </div>
      {device?.match && <label className="quick-correction"><input type="checkbox" disabled={active} checked={useCorrection} onChange={event => { invalidate(); setUseCorrection(event.target.checked); }}/> Apply headphone channel correction to both EQs</label>}
      <div className="quick-session-actions">
        <button type="button" className="quick-reminder-link" onClick={() => { playRequest.current++; audio.current?.stop(); setSkipDraft(skipReminder); setReminder({ side: null }); }}>Before you listen</button>
      </div>
    </div>
    {mismatch && <p role="status" className="quick-note">A loaded EQ was saved for a different headphone. You’re hearing its original filters on {device.name}.</p>}
    {error && <p role="alert" className="quick-error">{error}</p>}
    {picker?.kind === "song" && <SongPicker songs={songs} own={ownMusic.own} song={song} onAdd={ownMusic.add} onSong={chooseSong} onClose={() => setPicker(null)}/>}
    {picker && picker.kind !== "song" && <ComparePicker picker={picker} other={picker.kind === "eq" ? slots[1 - order[picker.side]]?.eq : undefined} devices={devices} saved={saved} songs={lastLocal ? [lastLocal, ...songs] : songs} onClose={() => setPicker(null)} onSong={chooseSong}
      onEq={value => { if (picker.kind === "eq") choosePreset(picker.side, value); }}
      onDevice={next => { newSession(); setDevice(next); setUseCorrection(true); setPicker(null); }}
      onRemoveDevice={removed => { setDevices(current => current.filter(row => row.id !== removed.id)); if (device?.id === removed.id) { newSession(); setDevice(null); } }}/>}
  </main>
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
