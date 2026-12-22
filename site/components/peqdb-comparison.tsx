"use client";
import { useState } from "react";
import { generatedSignature } from "@/lib/generated-eq-comparison";
import type { ChannelMatch } from "@/lib/channel-balance";
import { candidateKey } from "@/lib/eq-recommendation";
import { PEQDB_COMPARISON_BANDS, fitterLabel, fitterNames, isPeqdbStudioMethod, type PeqdbComparisonBands } from "@/lib/fitter-settings";
import { peqdbCounterparts } from "@/lib/peqdb-comparison";
import type { FinalizedVariant } from "@/lib/preference-finalize";
import GeneratedEqComparison, { type GeneratedEqContext } from "./generated-eq-comparison";
import "./peqdb-comparison.css";

/** Listen to the chosen EQ against PEQdB's own Standard and Precise fits of the same headphones and target. */
export default function PeqdbComparison({ fit, variants, context, sharedMatch, onCompare, onChoose }: {
  fit: FinalizedVariant; variants: FinalizedVariant[]; context: GeneratedEqContext; sharedMatch?: ChannelMatch;
  onCompare?: () => void; onChoose: (fit: FinalizedVariant) => void;
}) {
  const [pair, setPair] = useState<[FinalizedVariant, FinalizedVariant] | null>(null);
  const [picked, setPicked] = useState<PeqdbComparisonBands>();
  const available = PEQDB_COMPARISON_BANDS.filter(bands => peqdbCounterparts(fit, variants, bands).length > 0);
  // Start at the chosen EQ's own band count, or the closest one offered.
  const bands = [picked, fit.bands].flatMap(value => available.find(row => row === value) ?? [])[0] ?? available[available.length - 1];
  const others = bands ? peqdbCounterparts(fit, variants, bands) : [];
  return <section className="peqdb-comparison" aria-label="Compare with PEQdB">
    <h3>Compare with PEQdB</h3>
    {others.length ? <>
      <p>{isPeqdbStudioMethod(fit.method) ? `Hear ${fitterLabel(fit)} against another PEQdB fit` : `Hear ${fitterLabel(fit)} against PEQdB’s own AutoEQ`} for the same headphones and target. Levels are matched.</p>
      <div className="peqdb-comparison-bands" role="group" aria-label="PEQdB bands"><span aria-hidden="true">PEQdB bands</span>{PEQDB_COMPARISON_BANDS.map(value => <button type="button" key={value}
        aria-label={`${value} bands`} aria-pressed={value === bands} disabled={!available.includes(value)} onClick={() => setPicked(value)}>{value}</button>)}</div>
      {available.length < PEQDB_COMPARISON_BANDS.length && <p>Raise the Main EQ filter limit to compare larger PEQdB fits.</p>}
      <div className="peqdb-comparison-choices">{others.map(other => <button type="button" key={candidateKey(other)} onClick={() => { onCompare?.(); setPair([fit, other]); }}>
        <strong>Listen against {fitterNames[other.method]}</strong>
        <small>{other.bands} bands · {other.rms.toFixed(2)} dB from target · {other.peakBoost.toFixed(1)} dB peak boost</small>
      </button>)}</div>
    </> : <p>PEQdB’s fits aren’t in this set. Generate again to compare them.</p>}
    {pair && <GeneratedEqComparison quick key={pair.map(candidateKey).join()} variants={pair}
      quickText={{ title: `${fitterLabel(pair[0])} and ${fitterLabel(pair[1])}`, labels: [fitterLabel(pair[0]), fitterLabel(pair[1])] }}
      signature={generatedSignature(context, pair)} context={context} sharedMatch={sharedMatch}
      onClose={() => setPair(null)} onChoose={chosen => { setPair(null); onChoose(chosen); }}/>}
  </section>;
}
