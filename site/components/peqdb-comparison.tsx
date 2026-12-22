"use client";
import { useState } from "react";
import { generatedSignature } from "@/lib/generated-eq-comparison";
import type { ChannelMatch } from "@/lib/channel-balance";
import { candidateKey } from "@/lib/eq-recommendation";
import { fitterLabel, fitterNames } from "@/lib/fitter-settings";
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
  const others = peqdbCounterparts(fit, variants);
  return <section className="peqdb-comparison" aria-label="Compare with PEQdB">
    <h3>Compare with PEQdB</h3>
    {others.length ? <>
      <p>Hear {fitterLabel(fit)} against PEQdB’s own AutoEQ for the same headphones and target. Levels are matched.</p>
      <div className="peqdb-comparison-choices">{others.map(other => <button type="button" key={candidateKey(other)} onClick={() => { onCompare?.(); setPair([fit, other]); }}>
        <strong>Listen against {fitterNames[other.method]}</strong>
        <small>{other.bands} bands · {other.rms.toFixed(2)} dB from target · {other.peakBoost.toFixed(1)} dB peak boost</small>
      </button>)}</div>
    </> : <p>PEQdB’s fits aren’t in this set. Generate again to compare them.</p>}
    {pair && <GeneratedEqComparison quick key={pair.map(candidateKey).join()} variants={pair}
      quickText={{ title: `${fitterNames[pair[0].method]} and ${fitterNames[pair[1].method]}`, labels: [fitterNames[pair[0].method], fitterNames[pair[1].method]] }}
      signature={generatedSignature(context, pair)} context={context} sharedMatch={sharedMatch}
      onClose={() => setPair(null)} onChoose={chosen => { setPair(null); onChoose(chosen); }}/>}
  </section>;
}
