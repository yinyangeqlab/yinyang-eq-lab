"use client";
import { POLARITIES, writeEarSetup, type Polarity } from "@/lib/ear-setup";
import { useEarSetup } from "@/lib/use-ear-setup";
import "./ear-setup.css";

export const SWAP_HINT = "For headphones worn the other way around. The music changes sides, and each earpiece keeps its own EQ.";
export const POLARITY_HINT = "Corrects an earpiece that is wired backwards.";
export const polarityOptions = (Object.entries(POLARITIES) as [Polarity, string][]).map(([value, label]) => <option key={value} value={value}>{label}</option>);

/** Swap and polarity, in the players and in the Settings menu. Loads when one of them is opened. */
export default function EarSetupFields() {
  const { swap, polarity } = useEarSetup();
  return <div className="headphone-sides-fields">
    <div><label><input type="checkbox" name="swap-sides" checked={swap} onChange={event => writeEarSetup({ swap: event.target.checked })}/>Swap Left and Right</label>
      <p>{SWAP_HINT}</p></div>
    <div><label>Polarity<select name="polarity" value={polarity} onChange={event => writeEarSetup({ polarity: event.target.value as Polarity })}>{polarityOptions}</select></label>
      <p>{POLARITY_HINT}</p></div>
  </div>;
}
