// Link preview cards made from the site's own graph, wheel and sliders. Each card is drawn for one moment of its loop, from 0 to 1.
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import "../../site/app/alpha.css";
import "../../site/app/globals.css";
import "../../site/components/kit/theme.css";
import "../../site/app/accent.css";
import "../../site/components/first-listen/site-layout.css";
import "../../site/app/preference-tuning/style.css";
import "../../site/app/graph-viewer/graph-viewer.css";
import "./scenes.css";
import EqCurvePreview from "../../site/components/eq-curve-preview";
import PersonalToneMap from "../../site/app/preference-tuning/personal-tone-map";
import { BANDS, bandColor } from "../../site/app/preference-tuning/regions";
import GraphPlot, { createPointed, type PlotCurve } from "../../site/app/graph-viewer/graph-plot";
import type { Point } from "../../site/lib/curves";
import { drawnColor } from "../../site/lib/graph-color";
import { cleanCurve, FULL_RANGE, graphView, placeCurve } from "../../site/lib/graph-view";
import { filterResponse, tuningResponsePlot } from "../../site/lib/eq-response";
import { fitJointEq } from "../../site/lib/joint-fit";
import { at, fitGrid } from "../../site/lib/peqdb-engine";
import { GAIN_LIMITS } from "../../site/lib/tone-limits";
import { toneGainsAt, type ToneSpot } from "../../site/lib/tone-map";
import { Card, ease } from "./card";
import { pages } from "./pages";


const RATE = 48000, FIT_BANDS = 15;
const { name, targetName, points, target } = window.shareFixtures.find(row => row.name === "Moondrop Blessing 2")!;
const fit = fitJointEq(points, target, RATE, FIT_BANDS);
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
/** The distance from the target the benchmark reports: 20 Hz to 10 kHz, with both curves at the same average level. */
function distance(amount: number) {
  const gain = filterResponse(fit.map(filter => ({ ...filter, gain: filter.gain * amount })), RATE);
  const gap = (hz: number) => at(points, hz) + gain(hz) - at(target, hz), offset = mean(fitGrid.map(gap));
  return Math.sqrt(mean(fitGrid.filter(hz => hz <= 10_000).map(hz => (gap(hz) - offset) ** 2)));
}
window.shareError = distance(1);
/** Keeps the graph's scale still while its curves move. The line itself is hidden. */
const scale = (low: number, high: number) => [{ name: "", points: [[20, low], [20000, high]] as Point[] }];

const full = tuningResponsePlot(points, target, fit, [], RATE, "shootout", true, 75, { alignPrediction: true });
const fullChange = full.after!.map(([hz, db], i): Point => [hz, db - full.raw![i][1]]);
function Quick({ phase }: { phase: number }) {
  // Rest on the headphone as it is, bring the EQ in, rest on the result, then let go.
  const amount = phase < .8 ? ease((phase - .14) / .34) : 1 - ease((phase - .84) / .16);
  const after = full.raw!.map(([hz, db], i): Point => [hz, db + fullChange[i][1] * amount]);
  return <Card kind="quick" title="Quick AutoEQ" facts={`${name} matched to ${targetName}`}
    value={<div className="score"><strong>{distance(amount).toFixed(2)} dB</strong><span>typical error</span></div>}>
    <div className="fit" style={{ "--amount": amount } as React.CSSProperties}>
      <EqCurvePreview curves={{ raw: full.raw, target: full.target, after, change: fullChange }} references={scale(60, 90)}/>
    </div>
  </Card>;
}

// What the three directions of the wheel do in Advanced Tuning, with its starting frequencies.
const TONES = [
  { key: "bass", band: 1, limit: GAIN_LIMITS.bass, filter: { type: "LSC", hz: 105, q: Math.SQRT1_2 } },
  { key: "ear", band: 3, limit: GAIN_LIMITS.ear, filter: { type: "PK", hz: 2800, q: .9 } },
  { key: "treble", band: 5, limit: GAIN_LIMITS.treble, filter: { type: "HSC", hz: 6500, q: Math.SQRT1_2 } },
] as const;
const right = toneGainsAt({ x: 1, y: 0 }, 0), down = toneGainsAt({ x: 0, y: 1 }, 0);
/** The wheel's own gains, without its rounding to 0.1 dB, so slow movement stays smooth. */
const gainsAt = ({ x, y }: ToneSpot) => ({ bass: right.bass * x + down.bass * y, ear: right.ear * x + down.ear * y, treble: right.treble * x + down.treble * y });
/** Someone trying things out: uneven moves with a short stop after each, back to the start. "bend" curves the way there. */
const MOVES = [
  { to: [-.58, .3], bend: .18, time: 1.1 }, { to: [-.12, .62], bend: -.1, time: .8 }, { to: [.55, .24], bend: .2, time: 1.2 },
  { to: [.3, -.42], bend: -.16, time: .9 }, { to: [-.34, -.5], bend: .12, time: 1 }, { to: [0, 0], bend: -.12, time: .9 },
] as const, STOP = .35, total = MOVES.reduce((sum, move) => sum + move.time + STOP, 0);
function spotAt(phase: number): ToneSpot {
  let time = phase * total, from: readonly [number, number] = [0, 0];
  for (const { to, bend, time: length } of MOVES) {
    if (time < length + STOP) {
      const t = ease(time / length), dx = to[0] - from[0], dy = to[1] - from[1], side = Math.sin(Math.PI * t) * bend;
      return { x: from[0] + dx * t - dy * side, y: from[1] + dy * t + dx * side };
    }
    time -= length + STOP; from = to;
  }
  return { x: 0, y: 0 };
}
const signed = (value: number) => `${value >= .05 ? "+" : value <= -.05 ? "−" : ""}${Math.abs(value).toFixed(1)}`;
function Advanced({ phase }: { phase: number }) {
  const gains = gainsAt(spotAt(phase)), edits = TONES.map(tone => ({ ...tone.filter, gain: gains[tone.key] }));
  const plot = tuningResponsePlot(points, target, fit, edits, RATE, "shootout", true, 75, { alignPrediction: true }), added = filterResponse(edits, RATE);
  return <Card kind="advanced" title="Advanced Tuning" facts={`${name} from ${targetName}`}>
    <div className="desk">
      <EqCurvePreview curves={{ raw: plot.raw, target: plot.target, after: plot.after, change: plot.raw!.map(([hz]): Point => [hz, added(hz)]) }} references={scale(50, 95)}
        labels={{ raw: "Your Headphones", after: "Your EQ", target: "Target", change: "What you turn up and down", changeShort: "What you turn up and down" }}/>
      <div className="controls">
        <PersonalToneMap {...gains} pins={[]} startName={targetName} disabled={false} onChange={() => {}} onBegin={() => {}} onEnd={() => {}}/>
        <div className="faders">{TONES.map(({ key, band, limit }) => <label key={key} style={{ color: bandColor(BANDS[band]) }}>
          <strong>{key === "ear" ? "Mids" : BANDS[band].name}</strong>
          <input className="pt-tone-slider" type="range" min={-limit} max={limit} step="any" value={gains[key]} readOnly style={{ "--pt-at": `${50 + gains[key] / limit * 50}%` } as React.CSSProperties}/>
          <span>{signed(gains[key])}</span></label>)}</div>
      </div>
    </div>
  </Card>;
}

// Three headphones measured on the same kind of rig, over the target made for it, lined up at 1 kHz as Graph Viewer does at first.
const overEar = window.shareFixtures.filter(row => row.targetName === "Harman over-ear 2018");
const curves: PlotCurve[] = [...overEar, { name: overEar[0].targetName, points: overEar[0].target }].map((row, i) => ({
  ...placeCurve(cleanCurve(row.points), { kind: "hz", hz: 1000 }), id: row.name, row: row.name, rank: i + 1, side: "left", name: row.name,
  color: "targetName" in row ? drawnColor(i) : "var(--yy-text)", line: "targetName" in row ? { weight: 2.6 } : { dash: "12 5", weight: 2.6 },
} as PlotCurve));
const view = graphView(curves, "fit", 75), reading = { pointed: createPointed(), held: 1000, range: FULL_RANGE };
function Graphs() {
  return <Card kind="graphs" title="Graph Viewer" facts="Compare headphones, targets and EQs">
    <div className="graphs">
      <GraphPlot curves={curves} view={view} range={FULL_RANGE} active={null} reading={reading} onHold={() => {}} label="" relative={false} alignX={[1000, 1000]}/>
      <ol>{curves.map((curve, i) => <li key={curve.id}><b>{i + 1}</b><svg viewBox="0 0 52 12"><line x1="0" x2="52" y1="6" y2="6" stroke={curve.color} strokeWidth="5" strokeDasharray={curve.line.dash && "14 5"}/></svg>{curve.name}</li>)}</ol>
    </div>
  </Card>;
}

const cards: Record<string, (props: { phase: number }) => React.ReactNode> = { "quick-autoeq": Quick, "preference-tuning": Advanced, "graph-viewer": Graphs, ...pages };
const root = createRoot(document.getElementById("root")!);
window.drawShareCard = (slug, phase) => {
  const Scene = cards[slug];
  flushSync(() => root.render(<Scene phase={phase}/>));
  // The site's own drawings move by themselves. Here each one shows the same moment as the rest of the card.
  for (const move of document.getAnimations()) {
    const { duration } = move.effect!.getComputedTiming(), rounds = Number(duration) > 5000 ? 1 : 2;
    move.pause(); move.currentTime = phase * rounds * Number(duration);
  }
  // The strip under the graph grows with the EQ on a fixed scale.
  const zero = Number(document.querySelector(".fit .eqp-zero")?.getAttribute("y1"));
  if (zero) document.querySelectorAll<SVGElement>(".fit .eqp-plot > svg > path").forEach(path => { path.style.transformOrigin = `0 ${zero}px`; });
};
