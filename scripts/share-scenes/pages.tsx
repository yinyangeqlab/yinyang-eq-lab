// The cards of the listening pages, the music pages, the reading pages and the apps.
import "../../site/components/kit/kit.css";
import "../../site/components/listen/listen.css";
import "../../site/app/eq-compare/quick-compare.css";
import "../../site/components/first-listen/tool-motion.css";
import "../../site/app/ear-tuning/frequency-navigator.css";
import "../../site/components/music-cover.css";
import "./pages.css";
import { Pause, Play, Plus } from "lucide-react";
import EqCurve from "../../site/app/eq-compare/eq-curve";
import FrequencyNavigator from "../../site/app/ear-tuning/frequency-navigator";
import ToolIllustration, { type ListeningTool } from "../../site/components/first-listen/tool-illustration";
import InkScene from "../../site/components/ink-scene";
import { Button } from "../../site/components/kit";
import { Ballot } from "../../site/components/listen/listen-parts";
import TargetCurve from "../../site/components/target-curve";
import snapshot from "../../site/data/eq-fitter-rankings.json";
import palace from "../../site/data/music-artwork/palace-by-the-sea.webp";
import guidedWell from "../share-artwork/guided-well.webp";
import nightScene from "../share-artwork/mountain-lake.webp";
import { audioFacts } from "../../site/lib/audio-facts.mjs";
import type { EqPreset } from "../../site/lib/blind-eq";
import { fitJointEq } from "../../site/lib/joint-fit";
import { LISTEN_MODES } from "../../site/lib/site-nav";
import { TONE_WORDS } from "../../site/lib/tone-map";
import { Card, ease } from "./card";

type Scene = (props: { phase: number }) => React.ReactNode;
const song = window.shareSong, nothing = () => {};
const fixture = (name: string) => window.shareFixtures.find(row => row.name === name)!;

/** The song's outline with the part already played in the player's brighter blue. */
function Wave({ at }: { at: number }) {
  const step = 1200 / song.peaks.length;
  return <svg className="wave" viewBox="0 0 1200 100" preserveAspectRatio="none">
    {song.peaks.map((peak, i) => <rect key={i} x={i * step} width={step * .62} y={50 - peak * 46} height={Math.max(1.5, peak * 92)} fill={i / song.peaks.length < at ? "#4fb0f5" : "#2c5878"}/>)}
    <rect x={at * 1200 - 1.5} width="3" height="100" fill="var(--yy-text)"/>
  </svg>;
}
const clock = (seconds: number) => `0:${String(Math.floor(seconds)).padStart(2, "0")}`;
function Deck({ at, children }: { at: number; children?: React.ReactNode }) {
  return <section className="deck yy-surface">
    <div className="deck-row"><span className="deck-play"><Pause fill="currentColor" strokeWidth={0}/></span><Wave at={at}/><span className="deck-time">{clock(at * song.seconds)} / {clock(song.seconds)}</span></div>
    {children}
  </section>;
}

/** The moving line inside a pad, shaped as the player draws it (use-music-engine.tsx). */
function Spectrum({ side, live, at }: { side: 0 | 1; live: boolean; at: number }) {
  const levels = song.spectrum[Math.min(song.spectrum.length - 1, Math.floor(at * song.spectrum.length))], tint = side ? "72,184,255" : "255,82,111";
  const x = (i: number) => i * 560 / (levels.length - 1), y = (i: number) => 158 - (live ? levels[i] : .018) * 109;
  const line = `M0 ${y(0)}` + levels.slice(1).map((_, i) => `Q${x(i)} ${y(i)} ${(x(i) + x(i + 1)) / 2} ${(y(i) + y(i + 1)) / 2}`).join("") + `L560 ${y(levels.length - 1)}`;
  return <svg className="yy-tile-wave" viewBox="0 0 560 210" preserveAspectRatio="none">
    {live && <path d={`${line}V158H0Z`} fill={`rgba(${tint},.13)`}/>}
    <path d={line} fill="none" stroke={live ? `rgb(${tint})` : "rgba(190,210,220,.25)"} strokeWidth={live ? 3 : 1.5} vectorEffect="non-scaling-stroke"/>
  </svg>;
}
function Pads({ live, at, names, children }: { live: 0 | 1; at?: number; names?: [string, string]; children?: (side: 0 | 1) => React.ReactNode }) {
  return <div className="yy-tiles">{([0, 1] as const).map(side => <div key={side} className="yy-sound" data-tone={side ? "b" : "a"} data-live={live === side || undefined}>
    <button type="button" className="yy-tile" data-tone={side ? "b" : "a"} aria-pressed={live === side}>
      {at !== undefined && <Spectrum side={side} live={live === side} at={at}/>}{children?.(side)}
      <span className="yy-tile-letter">{side ? "B" : "A"}</span>{names && <span className="yy-tile-name">{names[side]}</span>}
    </button></div>)}</div>;
}
/** The song plays through once while the listener goes from A to B, back to A and to B again. */
const liveAt = (phase: number) => (phase < .3 || (phase >= .6 && phase < .8) ? 0 : 1) as 0 | 1;

const blind = (title: string, facts: string, art: ListeningTool): Scene => function Blind({ phase }) {
  return <Card kind="player" title={title} facts={facts} value={<div className="art"><ToolIllustration tool={art}/></div>}>
    <div className="listen">
      <Pads live={liveAt(phase)} at={phase}/>
      <Deck at={phase}><Ballot locked={false} selected={phase > .9 ? "b" : null} onVote={nothing}/></Deck>
    </div>
  </Card>;
};

const targets = ["Sennheiser HD 600", "Moondrop Blessing 2"].map(fixture);
function Open({ phase }: { phase: number }) {
  return <Card kind="player" title="Open Comparison" facts="Switch between two targets you choose by name">
    <div className="listen"><Pads live={liveAt(phase)} at={phase} names={[targets[0].targetName, targets[1].targetName]}>{side =>
      <span className="yy-tile-curve"><TargetCurve points={targets[side].target} color={side ? "#d3e3fc" : "#ffd0d4"}/></span>}</Pads><Deck at={phase}/></div>
  </Card>;
}

/** Two real EQs for the same measured headphones: one matched to the target, one with 4 dB less bass. */
const iem = fixture("Moondrop Blessing 2"), matched = fitJointEq(iem.points, iem.target, 48000, 10);
const preset = (name: string, extra: typeof matched): EqPreset => {
  const channel = { preampDb: 0, filters: [...matched, ...extra] } as EqPreset["channels"][0];
  return { name, channels: [channel, channel] };
};
const presets = [preset("Harman in-ear 2019", []), preset("Same, less bass", [{ type: "LSC", hz: 105, gain: -4, q: Math.SQRT1_2 }])] as const;
function Presets({ phase }: { phase: number }) {
  return <Card kind="player" title="A/B EQs" facts={`Two EQs for the ${iem.name}, same song`}>
    <div className="listen"><Pads live={liveAt(phase)} names={[presets[0].name, presets[1].name]}>{side =>
      <span style={{ "--side": side ? "#8fc0ff" : "#ff9aa5" } as React.CSSProperties}><EqCurve preset={presets[side]} span={12}/></span>}</Pads><Deck at={phase}/></div>
  </Card>;
}

const MODE_ART: Record<string, ListeningTool> = { personal: "ranking", blind: "contribute", open: "comparison", compare: "tuning" };
function Modes() {
  return <Card kind="modes" title="Choose a Comparison" facts="The same song through two sounds, A and B">
    <ul>{LISTEN_MODES.map(({ id, label, hint }) => <li key={id} className="yy-surface"><span><ToolIllustration tool={MODE_ART[id]}/></span><div><strong>{label}</strong><p>{hint}</p></div></li>)}</ul>
  </Card>;
}

const zero = fixture("7Hz Salnotes Zero");
function Finder({ phase }: { phase: number }) {
  // A slow sweep up, a look around the ear's most sensitive range, and back.
  const stops = [[0, 60], [.42, 3100], [.52, 2300], [.64, 7800], [.7, 7800], [1, 60]] as const;
  const next = Math.max(1, stops.findIndex(([when]) => when >= phase)), [from, low] = stops[next - 1], [to, high] = stops[next];
  const hz = low * (high / low) ** ease((phase - from) / (to - from));
  return <Card kind="finder" title="Peak & Dip Finder" facts={`Hear where the ${zero.name} peaks and dips`}
    value={<div className="score"><strong>{hz < 1000 ? `${Math.round(hz)} Hz` : `${(hz / 1000).toFixed(1)} kHz`}</strong><span>test tone</span></div>}>
    <div className="finder"><FrequencyNavigator frequency={hz} points={zero.points}/></div>
  </Card>;
}

const BANDS = 10, score = (row: typeof snapshot.scores[number]) => row.medians.rms_20Hz_to_10kHz_db;
// The page leaves out the two fitters the site no longer offers.
const setups = snapshot.scores.filter(row => row.budget === BANDS && !/^YinYang (Fixed|Movable) Bands$/.test(row.fitter)).sort((a, b) => score(a) - score(b));
if (setups[0].fitter !== `YinYang Joint Fit ${BANDS}`) throw new Error("Expected All-Band Fit first in the benchmark snapshot.");
const FITTERS: Record<string, string> = { [`YinYang Joint Fit ${BANDS}`]: "YinYang All-Band Fit", "YinYang PEQdB Unsmoothed": "YinYang-tuned PEQdB" };
function Benchmark() {
  const rows = setups.slice(0, 5);
  return <Card kind="benchmark" title="EQ Fitter Benchmark" facts={`Typical distance from the target with ${BANDS} bands, lower is better`}>
    <ol>{rows.map((row, i) => <li key={row.fitter} data-first={!i || undefined}><span>{FITTERS[row.fitter] ?? row.fitter}</span><i><b style={{ width: `${100 * score(row) / score(rows.at(-1)!)}%` }}/></i><strong>{score(row).toFixed(2)} dB</strong></li>)}</ol>
    <p className="foot">The closest {rows.length} of {setups.length} setups, median of {snapshot.fixtureCount} headphones to 10 kHz</p>
  </Card>;
}

const print = <InkScene levels={{ left: 0, right: 0, kick: 0, spectrum: new Uint8Array(64) }} moving={false}/>;
function Music({ suggest }: { suggest?: boolean }) {
  return <Card kind="music" title={suggest ? "Song Suggestions" : "Music Library"} facts={suggest ? "Which song brings out the difference?" : "Browse by cover, loop a passage, listen with your EQ"}>
    <div className="covers">{suggest ? print : <><img src={palace} alt=""/>{[355, 40, 150, 215].map((hue, i) => <span key={hue} className="yy-cover yy-cover-blank" style={{ "--gt-hue": hue } as React.CSSProperties}>{"YYEQ"[i]}</span>)}</>}</div>
    <Deck at={.38}/>
    {suggest && <Button weight="primary"><Plus/>Suggest a Song</Button>}
  </Card>;
}

/** A page to read: what is on it, over the homepage's print. */
const reading = (title: string, facts: string, rows: readonly (string | readonly [string, string])[], keys = false): Scene => function Reading() {
  return <Card kind="reading" title={title} facts={facts}>
    <ul data-keys={keys || undefined} data-count={rows.length}>{rows.map(row => { const [name, text] = typeof row === "string" ? [row] : row;
      return <li key={name} className="yy-surface">{keys ? <kbd>{name}</kbd> : <strong>{name}</strong>}{text && <span>{text}</span>}</li>; })}</ul>
    {print}
  </Card>;
};

function Welcome() {
  return <main className="card card-welcome alpha-app" id="tuning-page">
    <p><img src="/brand-mark.svg" alt=""/>YinYang EQ</p>
    <h1>Hear the difference.</h1>
    {print}
    <div className="channels"><span data-side="a">Sound A</span><span className="deck-play"><Play fill="currentColor" strokeWidth={0}/></span><span data-side="b">Sound B</span></div>
  </main>;
}

function Split({ title, facts, rows, children, kind }: { title: string; facts: string; rows: readonly (readonly [string, string])[]; children: React.ReactNode; kind: string }) {
  return <Card kind={`split ${kind}`} title={title} facts={facts}>
    <ul>{rows.map(([name, text]) => <li key={name} className="yy-surface"><strong>{name}</strong><span>{text}</span></li>)}</ul>
    <div className="picture">{children}</div>
  </Card>;
}
const phone = (name: string) => <img className="phone" src={`/android/screens/phone-eq/${name}.webp`} alt=""/>;
const dongle = (name: string) => <img className="dongle" src={`/android/${name}-cutout.webp`} alt=""/>;
const devices = <div className="dongles">{dongle("qudelix-5k")}{dongle("qudelix-5k-plus")}</div>;
const APPS = [["YYEQ 5K", "For the Qudelix 5K and 5K Plus"], ["YYEQ PhoneEQ", "For Android media and games"]] as const;

function Guided() {
  return <Split kind="card-guided" title="Guided Personal EQ" facts="Find your sound by ear" rows={[["Drag", "to where it sounds best"], ["Listen", "as bass, mids and treble change"], ["Compare", "your result in a blind test"]]}>
    <img src={guidedWell} alt=""/>
    {TONE_WORDS.map((word, i) => <b key={word} data-near={word === "Crisp" || undefined} style={{ left: `${50 + 43 * Math.sin(i * Math.PI / 3)}%`, top: `${50 - 45 * Math.cos(i * Math.PI / 3)}%` }}>{word}</b>)}
  </Split>;
}

export const pages: Record<string, Scene> = {
  "welcome": Welcome,
  "listen": Modes,
  "shootout": blind("Target Shootout", "Hear two hidden targets, then pick one", "comparison"),
  "blind-research": blind("Blind Comparison", "Names stay hidden until you vote", "contribute"),
  "personal": blind("Personal Tournament", "Your own ranking, one matchup at a time", "ranking"),
  "shared-shootout": blind("Blind Shootout", "Put on headphones and choose A or B", "contribute"),
  "open-comparison": Open,
  "eq-compare": Presets,
  "ear-tuning": Finder,
  "eq-fitter-benchmark-all-band": Benchmark,
  "music-library": () => <Music/>,
  "song-suggestions": () => <Music suggest/>,
  "guided-personal-eq": Guided,
  "android": () => <Split kind="card-android" title="Android Apps" facts="Your EQ on your phone" rows={APPS}>{phone("home")}{devices}</Split>,
  "phone-eq": () => <Split kind="card-phones" title="YYEQ PhoneEQ" facts="EQ for Android media and games" rows={[["Create or Import", "Build an EQ or bring your own"], ["Save Presets", "Switch between them any time"], ["Android 13 or Newer", "Playback needs Shizuku"]]}>{phone("home")}{phone("create-eq")}</Split>,
  "qudelix-companion": () => <Split kind="card-dongles" title="YYEQ 5K" facts="For the original 5K and 5K Plus" rows={[["Build", "an EQ for your headphones"], ["Import", "presets you already have"], ["Manage", "your saved presets"]]}>{devices}</Split>,
  "miscellaneous": () => <Split kind="card-misc" title="Miscellaneous" facts="Apps and wallpapers" rows={[["Android Apps", "YYEQ 5K and YYEQ PhoneEQ"], ["Wallpapers", "For phone and desktop"]]}><img className="desktop" src={nightScene} alt=""/>{phone("home")}</Split>,
  "wallpapers": () => <Split kind="card-misc" title="Wallpapers" facts="Free background art" rows={[["Desktop", "Still or animated"], ["Phone", "Still or animated"]]}><img className="desktop" src={nightScene} alt=""/><img className="phone" src={nightScene} alt=""/></Split>,
  "community": reading("Community Preferences", "Which sounds do listeners prefer?", [["10 Blind Comparisons", "On your own headphones"], ["Your Picks", "Shown when you finish"], ["Results", "Private until validated"]]),
  "rankings": reading("Research Rankings", "Which targets listeners prefer in blind tests", [["Blind Votes", "Names stay hidden"], ["Eligible Votes", "Only with the listener’s consent"], ["Repeat Votes", "Averaged for each person"], ["Targets", "Ranked, never listeners"]]),
  "share-shootout": reading("Create a Blind Shootout", "Pick the targets and send one link", [["1. Targets", "Choose what to compare"], ["2. One Link", "Send it to anyone"], ["3. Votes", "Collected anonymously"], ["4. Results", "You decide what to share"]]),
  "curve-credits": reading("Credits", "Who made the curves and the music", ["Curve Credits", "Music Credits", "Why We Use These Curves", "Why Guided Starts With PEQdB Diamond"]),
  "privacy": reading("Privacy Notice", "What is kept, what is shared, your choices", ["Listening-test records", "Public username", "Long-term retention", "What remains after deletion"]),
  "terms": reading("Terms of Use", "Your rights and responsibilities", ["Your work and its sources", "What sharing allows", "Research and data choices", "Rankings and corrections"]),
  "software-licenses": reading("Software Licenses", "The open source behind YinYang EQ", [["Licenses", "What each part allows"], ["Credits", "Who wrote it"], ["Source Code", "Ready to download"]]),
  "version": reading("About This Version", "What changed, and where to report a bug", ["Changes in This Preview", "Release History", "Report a Bug", "Copyright & Reuse"]),
  "about": reading("About YinYang EQ", "Find what sounds right to you", [["Let Your Ears Decide", "Blind tests hide the names"], ["Fit Your Headphones", "From a measurement"], ["Compare Notes", "With other listeners"]]),
  "journal": reading("Listening Journal", "What this listener has chosen to share", [["Comparisons", "Sounds put side by side"], ["Listening Notes", "In their own words"], ["Equipment", "What they listen with"]]),
  "glossary-guides": reading("Glossary", "Listening and EQ terms in plain words", [["Target", "The sound balance you aim for"], ["Q", "How wide a filter’s effect is"], ["Preamp", "Makes room for boosts"], ["Tilt", "An even slope from bass to treble"]]),
  "audio-facts": reading("Audio Fact Checks", "What the evidence says", [0, 10, 7, 11].map(i => audioFacts[i].title)),
  "listening-methodology": reading("Listening and EQ Methodology", "How we compare sounds and fit EQ", ["Listening Conditions", "Ranked and Rapid Shootout", "Open Comparison", "Research Rankings"]),
  "shortcuts": reading("Help & Hotkeys", "Compare without leaving the music", [["Space", "Play or pause"], ["A / B", "Choose a sound"], ["S", "Switch to the other sound"], ["← / →", "Seek a quarter second"]], true),
  "private": reading("Private Page", "Open YinYang EQ to continue", []),
};
