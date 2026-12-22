"use client";
import { useId } from "react";
import { EQ_SAMPLE_RATES, sampleRateLabel, type EqSampleRate } from "@/lib/fitter-settings";
import "./eq-candidate-results.css";

/** Chooses the rate new EQ files are fitted for. `compact` matches the one-line fields in Quick AutoEQ. */
export default function EqSampleRateField({ value, onChange, compact = false }: { value: EqSampleRate; onChange: (rate: EqSampleRate) => void; compact?: boolean }) {
  const id = useId();
  const select = <select aria-describedby={id} value={value} onChange={event => onChange(Number(event.target.value) as EqSampleRate)}>
    {EQ_SAMPLE_RATES.map(rate => <option key={rate} value={rate}>{sampleRateLabel(rate)}</option>)}
  </select>;
  const hint = <p id={id} className={compact ? "qa-note" : undefined}>Match the rate your EQ app or device runs at. Keep 48 kHz if you’re not sure.
    {value > 48_000 && ` PEQdB can’t fit every headphone at ${sampleRateLabel(value)}. When it can’t, you get a backup fit, marked in the list.`}</p>;
  return compact ? <><label className="qa-field"><span>Rate</span>{select}</label>{hint}</>
    : <div className="eq-device-limits"><label><span>Sample rate</span>{select}</label>{hint}</div>;
}
