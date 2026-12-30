"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Select } from "@/components/kit";
import { downloadLocalFile } from "@/lib/channel-match-export";
import type { Point } from "@/lib/curves";
import { FIT_BANDS, JOINT_FITTER, type FitBands } from "@/lib/fitter-settings";
import { loudnessText } from "@/lib/eq-loudness";
import { fitGraphEq, graphFitFile, graphFitLevels, type GraphFit } from "@/lib/graph-fit";
import { LOUDER_GAIN_DB, LOUDER_MEANING } from "@/lib/louder-mode";
import { hzLabel } from "./graph-plot";

/** A curve on the graph that can be fitted. `key` changes when what it draws changes, such as its channel. */
export type FitCurve = { id: string; key: string; name: string; target: boolean; /** Left or Right, when only that ear is shown. */ side?: string; points: Point[] };

export function downloadFit(fit: GraphFit) {
  const file = graphFitFile(fit);
  downloadLocalFile(file.filename, file.text, file.mime);
}
const distance = (db: number) => db < .005 ? "under 0.01" : db.toFixed(db < .0995 ? 2 : 1);

/** Choose a headphone and a target from the graph. The EQ goes on that headphone, where it can be switched on and off. */
export default function FitEq({ headphones, goals, chosen, onChoose, goalId, onGoal, fitted, onFit }: { headphones: FitCurve[]; goals: FitCurve[]; /** The headphone EQs go on. */ chosen: string; onChoose: (id: string) => void; /** The curve to match it to. */ goalId: string; onGoal: (id: string) => void; fitted: (headphoneId: string, source: string) => { fit: GraphFit; on: boolean; use: () => void } | undefined; onFit: (headphoneId: string, source: string, fit: GraphFit) => void }) {
  const [bands, setBands] = useState<FitBands>(JOINT_FITTER.bands), [louder, setLouder] = useState(false);
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState<{ source: string; text: string } | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const headphone = headphones.find(row => row.id === chosen) ?? headphones[0];
  const choices = goals.filter(row => row.id !== headphone?.id), targets = choices.filter(row => row.target), others = choices.filter(row => !row.target);
  const goal = choices.find(row => row.id === goalId) ?? targets[0] ?? others[0];
  const source = headphone && goal ? `fit:${headphone.key}:${goal.key}:${bands}${louder ? ":louder" : ""}` : "", done = headphone && source ? fitted(headphone.id, source) : undefined;

  async function fit() {
    if (!headphone || !goal) return;
    const controller = new AbortController();
    request.current = controller; setBusy(true); setProblem(null);
    // Reordering the list must not change what was fitted.
    onChoose(headphone.id); if (goal.id !== goalId) onGoal(goal.id);
    try {
      const result = await fitGraphEq({ headphone: headphone.points, goal: goal.points, bands, louder, names: { headphones: headphone.name, goal: goal.name, target: goal.target, side: headphone.side }, signal: controller.signal });
      if (!controller.signal.aborted) onFit(headphone.id, source, result);
    } catch (cause) {
      if (!controller.signal.aborted) setProblem({ source, text: cause instanceof Error ? cause.message : "Couldn’t fit an EQ to these curves." });
    } finally { if (!controller.signal.aborted) setBusy(false); }
  }

  return <section className="graph-fit-eq" aria-labelledby="graph-fit-title">
    <h2 id="graph-fit-title">Fit an EQ</h2>
    {!headphone || !goal ? <p className="graph-note">{headphone ? "Add a target to fit this headphone to." : "Add a headphone, and AutoEQ can match it to a target."}</p> : <>
      <label className="graph-field"><span>Headphone</span><Select value={headphone.id} disabled={busy} onChange={event => onChoose(event.target.value)}>{headphones.map(row => <option key={row.id} value={row.id}>{row.name}{row.side && ` (${row.side})`}</option>)}</Select></label>
      <label className="graph-field"><span>Match to</span><Select value={goal.id} disabled={busy} onChange={event => onGoal(event.target.value)}>
        {targets.length > 0 && <optgroup label="Targets">{targets.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</optgroup>}
        {others.length > 0 && <optgroup label="Headphones">{others.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</optgroup>}</Select></label>
      <label className="graph-field"><span>Aim for</span><Select value={louder ? "louder" : "close"} disabled={busy} onChange={event => setLouder(event.target.value === "louder")}><option value="close">Closest match</option><option value="louder">Louder</option></Select></label>
      {louder && <p className="graph-note">Louder {LOUDER_MEANING}</p>}
      <label className="graph-field"><span>EQ size</span><Select value={bands} disabled={busy} onChange={event => setBands(Number(event.target.value) as FitBands)}>{FIT_BANDS.map(count => <option key={count} value={count}>{count} bands</option>)}</Select></label>
        {/* Not disabled, which would take the keyboard focus away from it. */}
        <Button weight="primary" wide aria-disabled={busy || done?.on || undefined} onClick={() => { if (busy || done?.on) return; if (done) done.use(); else void fit(); }}>{busy ? "Fitting…" : done?.on ? "Fitted" : done ? "Use this EQ" : "Fit EQ"}</Button>
      <div role="status" className="graph-fit-result">{done && <>
        <p className="graph-note">On {headphone.name}{headphone.side && ` (${headphone.side})`}. Typical distance from {goal.target ? "the target" : goal.name}: {distance(done.fit.before)} dB before, <b>{distance(done.fit.after)} dB with the EQ</b>. Loudness change <b>{loudnessText(graphFitLevels(done.fit).loudness)}</b>{done.fit.louderBy !== undefined && done.fit.louderBy >= LOUDER_GAIN_DB && `, ${done.fit.louderBy.toFixed(1)} dB louder than the closest match`}.
          {done.fit.louderBy !== undefined && done.fit.louderBy < LOUDER_GAIN_DB && " This EQ can’t play louder, so it’s the closest match."}
          {done.fit.limit !== null && ` Boost above 10 kHz is limited to ${done.fit.limit.toFixed(1)} dB, so the EQ doesn’t turn everything else down.`}
          {done.fit.covers && ` Both curves cover ${hzLabel(done.fit.covers[0])} to ${hzLabel(done.fit.covers[1])}. The EQ isn’t matched outside that.`}</p>
        <Button onClick={() => downloadFit(done.fit)}>Download EQ</Button></>}</div>
      {problem?.source === source && !done && <p className="graph-error" role="alert">{problem.text}</p>}
    </>}
  </section>;
}
