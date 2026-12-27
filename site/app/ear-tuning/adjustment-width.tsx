import { useId, useState } from "react";
import { peakingHalfGainEdges } from "@/lib/peq-preset";

const graphRate = 48000;
export const minQ = .1;
export const maxQ = 20;

export const halfGainEdges = (hz: number, q: number) => peakingHalfGainEdges(hz, q, graphRate);

export const boundedQ = (q: number) => Math.max(minQ, Math.min(maxQ, Math.round(q * 100) / 100));

export function qForEdge(hz: number, frequency: number, lower: boolean) {
  if (lower ? frequency >= hz : frequency <= hz) return maxQ;
  if (frequency <= 0 || frequency >= graphRate / 2) return minQ;
  const ratio = Math.tan(Math.PI * frequency / graphRate) / Math.tan(Math.PI * hz / graphRate);
  return boundedQ(1 / Math.abs(ratio - 1 / ratio));
}

/** A typed number. Enter and leaving the field set it, Escape brings the old one back, and a number out of range is refused with the reason. */
export function AdjustmentNumber({ label, unit = "", value, min, max, step, onCommit }: {
  label: string; unit?: string; value: number; min: number; max: number; step: number; onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null), [wrong, setWrong] = useState(false);
  const note = useId();
  function restore() {
    setDraft(null);
    setWrong(false);
  }
  function commit() {
    const next = draft?.trim() ? Number((Math.round(Number(draft) / step) * step).toFixed(2)) : NaN;
    if (next < min || next > max) return setWrong(true);
    if (Number.isFinite(next) && next !== value) onCommit(next);
    restore();
  }
  return <div className="ear-adjustment-frequency">
    <label>{label}<input type="number" inputMode={step < 1 ? "decimal" : "numeric"} min={min} max={max} step={step} value={draft ?? value}
      aria-invalid={wrong || undefined} aria-describedby={wrong ? note : undefined}
      onChange={event => { setDraft(event.currentTarget.value); setWrong(false); }} onBlur={commit} onKeyDown={event => {
        if (event.key !== "Enter" && event.key !== "Escape") return;
        event.preventDefault();
        if (event.key === "Enter") commit();
        else restore();
      }}/></label>
    {wrong && <small id={note} role="alert">Use {min} to {max}{unit}. Still {value}.</small>}
  </div>;
}

const tenth = (hz: number) => Math.round(hz * 10) / 10;

export default function AdjustmentWidth({ hz, q, onChange }: { hz: number; q: number; onChange: (q: number) => void }) {
  const [start, end] = halfGainEdges(hz, q).map(tenth), [wideStart, wideEnd] = halfGainEdges(hz, minQ).map(tenth), [narrowStart, narrowEnd] = halfGainEdges(hz, maxQ).map(tenth);
  const preset = [1.5, 4, 8].includes(q) ? q : "custom";
  const setQ = (value: number) => onChange(boundedQ(value));
  return <>
    <label>Width<select value={preset} onChange={event => setQ(Number(event.target.value))}>
      <option value={1.5}>Wide</option><option value={4}>Medium</option><option value={8}>Narrow</option>
      {preset === "custom" && <option value="custom" disabled>Custom</option>}
    </select></label>
    <details className="ear-adjustment-width">
      <summary>Fine-tune Q and edges</summary>
      <div className="ear-adjustment-width-fields">
        <AdjustmentNumber label="Q" value={q} min={minQ} max={maxQ} step={.01} onCommit={setQ}/>
        <AdjustmentNumber label="Start (Hz)" unit=" Hz" value={start} min={wideStart} max={narrowStart} step={.1} onCommit={value => onChange(qForEdge(hz, value, true))}/>
        <AdjustmentNumber label="End (Hz)" unit=" Hz" value={end} min={narrowEnd} max={wideEnd} step={.1} onCommit={value => onChange(qForEdge(hz, value, false))}/>
      </div>
      <small>Higher Q means a narrower band. The edges show where the cut or boost reaches half its strength. Editing either edge changes the width around the same center.</small>
    </details>
  </>;
}
