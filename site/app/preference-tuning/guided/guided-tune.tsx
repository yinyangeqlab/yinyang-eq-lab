"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { EyeOff } from "lucide-react";
import { Button, Segmented } from "@/components/kit";
import PlayButton from "@/components/play-button";
import { canDrawGraphics } from "@/lib/graphics-check";
import { PAD_KINDS, type PadKind } from "@/lib/guided-pad/look";
import type { Spot } from "@/lib/guided-pad/math";
import { loadWell } from "@/lib/guided-pad/scene";
import { CHOOSE_AT, HIDDEN_FROM, PLAN, REGIONS, TRIES_METHOD, bandLabel, triesAreClose, walkOn, type Answer, type Bands, type GuidedDraft, type Tries } from "@/lib/guided-tuning";
import type { GuidedTuner, Heard } from "@/lib/guided-tuning-audio";
import { bandsAt, enterStep, wantsMore, type Place } from "@/lib/guided-walk";
import { useSiteTheme } from "@/lib/graph-theme";
import { TONE_WORDS } from "@/lib/tone-map";
import GuidedGraph from "./guided-graph";
import GuidedPad, { soundWords, type PadWords } from "./guided-pad";

const PAD_KEY = "guided-tuning-pad", COLOR_KEY = "guided-tuning-well-color";
const PAD_NAMES: Record<PadKind, string> = { well: "Well", wheel: "Wheel", square: "Square" };
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* The choice lasts for this visit. */ } };

/** Gets the well ready while the listener is still choosing headphones and music. */
export function prepareWell() {
  void canDrawGraphics().then(allowed => { if (allowed && (read(PAD_KEY) ?? "well") === "well") return loadWell(); }).catch(() => {});
}

/** The first run, the blind run over the same bands, and the choice between the two. */
const STEPS = PLAN.map((step, at) => ({ at, name: step.kind === "band" ? REGIONS[step.band].name : step.kind === "overall" ? "Overall" : "" }));
const TRACK = [{ name: "First run", steps: STEPS.slice(0, HIDDEN_FROM) }, { name: "Blind run", steps: STEPS.slice(HIDDEN_FROM, CHOOSE_AT) }, { name: "Final", steps: STEPS.slice(CHOOSE_AT) }];
function Track({ step }: { step: number }) {
  return <ol className="gt-track" aria-label="Tuning progress">{TRACK.map(({ name, steps }) => {
    const place = steps.findIndex(({ at }) => at === step);
    return <li key={name} aria-current={place >= 0 ? "step" : undefined}>
      <span className="gt-track-run">{name === "Blind run" && <EyeOff size={14} aria-hidden="true"/>}{name}
        {place >= 0 && steps.length > 1 && <span className="sr-only">, step {place + 1} of {steps.length}, {steps[place].name}</span>}
        {steps[steps.length - 1].at < step && <span className="sr-only">, done</span>}</span>
      <span className="gt-track-steps" aria-hidden="true">{steps.map(({ at, name: band }) => <i key={at} data-at={at < step ? "done" : at === step ? "now" : undefined}><b/>{band && <small>{band}</small>}</i>)}</span>
    </li>;
  })}</ol>;
}

/** What the step asks for, and one line of help. */
function question(step: number, more: boolean): [string, string] {
  const now = PLAN[step];
  if (now.kind === "overall") return ["Drag to where it sounds best", "Start quiet, then turn it up until it’s comfortable."];
  if (now.kind === "choose") return ["Which one is you?", "These are your first run and your blind run, unnamed and equally loud."];
  const region = REGIONS[now.band];
  if (more) return ["A little further?", "You reached the edge, so here’s more room that way."];
  return now.pass === 1 ? [region.ask, region.listen] : [`Blind run: ${region.name.toLowerCase()}`, "The directions are hidden and shuffled. Move around until it sounds right."];
}

type Next = Partial<Pick<GuidedDraft, "step" | "bands" | "first" | "walk">>;
type Moment = { step: number; bands: Bands; first?: Bands; place: Place; at: Spot };
const MIDDLE: Spot = [0, 0];
/** Where the handle rests for each of the two versions. */
const SIDES: readonly [Spot, Spot] = [[-.62, 0], [.62, 0]];

/**
 * The tuning itself: one question at a time on one control. Every setting is heard while it is being moved, as loud as the starting sound.
 * The second time round the directions are hidden, turned and mirrored, so only hearing can lead back to the same place.
 */
export default function GuidedTune({ draft, engine, playing, busy, volume, heading, music, status, onPlay, onStep, onFinish, onSetup }: {
  draft: GuidedDraft; engine: GuidedTuner | null; playing: boolean; busy: boolean; volume: number; heading: RefObject<HTMLHeadingElement | null>;
  music: ReactNode; status: ReactNode;
  onPlay: () => void; onStep: (next: Next) => void; onFinish: (tries: Tries, walk: Answer[]) => void; onSetup: () => void;
}) {
  const { step, bands, first } = draft, now = PLAN[step], theme = useSiteTheme();
  const [place, setPlace] = useState<Place>(() => enterStep(step, bands, Math.random)), [at, setAt] = useState<Spot>(MIDDLE);
  const [moved, setMoved] = useState(false), [hear, setHear] = useState<Heard>("tuned"), [past, setPast] = useState<Moment[]>([]);
  /** Counts the steps taken, so each one is heard afresh and the handle travels to where it begins. */
  const [leg, setLeg] = useState(0), [heard, setHeard] = useState<string[]>([]);
  const [side, setSide] = useState<0 | 1>(0), [firstIs, setFirstIs] = useState<0 | 1>(() => Math.random() < .5 ? 0 : 1);
  const [chosen, setChosen] = useState<PadKind>(() => { const saved = read(PAD_KEY) as PadKind | null; return saved && PAD_KINDS.includes(saved) ? saved : "well"; });
  const [color, setColor] = useState(() => read(COLOR_KEY) === "on"), [drawn, setDrawn] = useState<boolean | null>(null);
  const pad = useRef<HTMLDivElement>(null);
  useEffect(() => { let open = true; void canDrawGraphics().then(allowed => { if (open) setDrawn(current => current === false ? false : allowed); }); return () => { open = false; }; }, []);

  const choosing = now.kind === "choose", hidden = choosing || now.kind === "band" && now.pass === 2;
  const live = useMemo(() => choosing ? side === firstIs && first ? first : bands : bandsAt(step, place, bands, at), [choosing, side, firstIs, first, bands, step, place, at]);
  useEffect(() => { engine?.setBands(live, hear); }, [engine, live, hear]);

  // A setting counts once the music has carried it for half a second, and each of the two versions after a second and a half.
  const audible = playing && volume > 0 && !busy, listening = `${leg}/${draft.sound.kind === "noise" ? "" : draft.sound.digest}/${choosing ? side : ""}`;
  const counts = audible && (choosing || moved && hear === "tuned");
  useEffect(() => {
    if (!counts) return;
    const timer = setTimeout(() => setHeard(list => list.includes(listening) ? list : [...list, listening]), choosing ? 1500 : 500);
    return () => clearTimeout(timer);
  }, [counts, listening, choosing]);
  const heardAll = choosing ? [0, 1].every(which => heard.includes(listening.slice(0, -1) + which)) : heard.includes(listening);

  // Keyboard and screen reader users go on from the control itself. The page only scrolls when the question is out of sight.
  useEffect(() => {
    if (!leg) return;
    pad.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [leg, heading]);

  const waiting = busy || playing && (!volume || !heardAll);
  function enter(next: Next & { step: number }, where: Place, from: Spot = MIDDLE) {
    setPlace(where); setAt(from); setMoved(from !== MIDDLE); setHear("tuned"); setLeg(leg + 1); setSide(0); setFirstIs(Math.random() < .5 ? 0 : 1);
    onStep(next);
  }
  function advance() {
    if (waiting) return;
    // The first thing to do with the music is to move the control, so a keyboard goes on from there.
    if (!playing) { if (!heardAll) pad.current?.focus({ preventScroll: true }); onPlay(); return; }
    const walk = walkOn(draft.walk, step, live);
    if (choosing) {
      if (first) onFinish({ method: TRIES_METHOD, first, again: bands, kept: side === firstIs ? "first" : "again", how: "blind" }, walk);
      return;
    }
    const moment: Moment = { step, bands, first, place, at };
    if (!place.more && wantsMore(step, place, bands, at)) {
      setPast([...past, moment]); enter({ step, bands: live, first, walk }, enterStep(step, live, Math.random, place)); return;
    }
    const to = step + 1, before = to === HIDDEN_FROM ? live : first;
    if (to === CHOOSE_AT && before && triesAreClose(before, live)) { onFinish({ method: TRIES_METHOD, first: before, again: live, kept: "again", how: "close" }, walk); return; }
    setPast([...past, moment]); enter({ step: to, bands: live, first: before, walk }, enterStep(to, live, Math.random));
  }
  function back() {
    const last = past.at(-1);
    if (last) { setPast(past.slice(0, -1)); enter({ step: last.step, bands: last.bands, first: last.first }, last.place, last.at); return; }
    // After a reload there is nothing to go back to exactly, so the step before begins again from the present sound.
    // Out of the blind run, that is the sound the first run ended with, so the hidden answers stay hidden.
    if (step > 0) {
      const to = step - 1, from = to < HIDDEN_FROM && first ? first : bands;
      enter({ step: to, bands: from, first: to >= HIDDEN_FROM ? first : undefined }, enterStep(to, from, Math.random));
    } else onSetup();
  }
  const [ask, tip] = question(step, place.more), words: PadWords = choosing ? "choose" : hidden ? "hidden" : now.kind === "band" ? REGIONS[now.band].words : TONE_WORDS;
  const value = choosing ? `Version ${"AB"[side]}` : hidden ? "Directions hidden" : now.kind === "band" ? bandLabel(live[now.band]) : soundWords(live);
  const kind: PadKind = chosen === "well" && drawn === false ? "wheel" : chosen, kinds = PAD_KINDS.filter(name => name !== "well" || drawn !== false);
  const main = busy ? "Loading…" : !playing ? "Play music" : !volume ? "Turn the volume up" : choosing ? heardAll ? `Keep ${"AB"[side]}` : "Listen to both first" : !moved ? "Drag to begin" : heardAll || hear === "tuned" ? "This sounds best" : "Listen to Your Tuning";
  return <main className="gt gt-tune" data-hidden={hidden || undefined}>
    <header className="gt-head"><Track step={step}/><h1 ref={heading} tabIndex={-1}>{ask}</h1><p id="gt-tip">{tip}</p></header>
    <div className="gt-stage">
      {!hidden && <GuidedGraph baseline={draft.baseline} bands={live} slim/>}
      <div className="gt-work">
        {drawn === null && kind === "well" ? <div className="gt-pad"/> : <GuidedPad ref={pad} kind={kind} color={color} turn={now.kind === "band" && !hidden ? REGIONS[now.band].turn : 0} words={words}
          at={choosing ? SIDES[side] : at} leg={leg} label={ask} value={value} describedBy="gt-tip" hint={!moved && !choosing}
          onMove={choosing ? undefined : spot => { setAt(spot); setMoved(true); setHear("tuned"); }} onSide={choosing ? setSide : undefined} onLost={() => setDrawn(false)}/>}
        <div className="gt-hear"><PlayButton playing={playing} disabled={busy} onClick={onPlay}/>
          {choosing ? <Segmented label="Version to hear" value={side ? "B" : "A"} options={[{ value: "A", label: "A" }, { value: "B", label: "B" }]} onChange={letter => setSide(letter === "B" ? 1 : 0)}/>
            : <Segmented label="Sound to hear" value={hear} options={[{ value: "tuned", label: "Your Tuning" }, { value: "start", label: "Starting Sound" }]} onChange={setHear}/>}</div>
        <div className="gt-actions"><Button weight="quiet" onClick={back}>Back</Button>
          <Button weight="primary" aria-disabled={waiting || undefined} onClick={advance}>{main}</Button></div>
        {status}
        <div className="gt-looks"><Segmented label="Tune with" value={kind} options={kinds.map(name => ({ value: name, label: PAD_NAMES[name] }))} onChange={name => { setChosen(name); write(PAD_KEY, name); }}/>
          {kind === "well" && theme !== "mono" && <Button aria-pressed={color} onClick={() => { setColor(!color); write(COLOR_KEY, color ? "off" : "on"); }}>Show color</Button>}</div>
        {drawn === false && chosen === "well" && <p className="gt-quiet" role="status">The well can’t be drawn on this device, so you have the wheel.</p>}
      </div>
      {music}
    </div>
  </main>;
}
