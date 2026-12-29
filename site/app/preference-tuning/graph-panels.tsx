"use client";

import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import type { PresetFilter } from "@/lib/peq-preset";

// Settings and help that stay closed on most visits, so they load on their own. Everything they need comes in as props, because a file
// shared with the page would become one more file that every visit loads.

type FilterType = PresetFilter["type"];
/** The scale and size of the graph in Advanced Tuning. */
export type AxisView = { dragBands?: boolean; freqMin: number; freqMax: number; dbMin: number; dbMax: number; autoDb: boolean; width: number; height: number; alignPrediction: boolean };

/** One number of the graph's scale or size. Typing applies on Enter or on leaving the field, so an unfinished number is never corrected. Steps apply at once. */
export function AxisField({ label, unit, value, precision = 2, onCommit, ...range }: { label: string; unit: string; value: number; precision?: number; min: number; max: number; step: number; disabled?: boolean; onCommit: (value: number) => void }) {
  const field = useRef<HTMLInputElement>(null);
  const shown = String(Number(value.toFixed(precision)));
  useEffect(() => { if (field.current) field.current.value = shown; }, [shown]);
  function commit(input: HTMLInputElement) {
    const typed = input.valueAsNumber;
    input.value = shown;
    if (Number.isFinite(typed) && typed !== Number(shown)) onCommit(typed);
  }
  return <label>{label} <span>{unit}</span><input ref={field} type="number" defaultValue={shown} {...range}
    onChange={event => {
      // A step has no input type, or in Firefox this one.
      if ([undefined, "", "insertReplacementText"].includes((event.nativeEvent as InputEvent).inputType)) commit(event.currentTarget);
    }}
    onKeyDown={event => {
      const input = event.currentTarget;
      if (event.key === "Enter") { event.preventDefault(); commit(input); input.select(); }
      // Escape first drops what was typed, then closes the panel.
      else if (event.key === "Escape" && input.value !== shown) { event.preventDefault(); event.stopPropagation(); input.value = shown; input.select(); }
    }}
    onBlur={event => commit(event.currentTarget)}/></label>;
}

/** The shape, frequency and Q of one band's filter. */
export function BandPanel({ filter: { hz, type, q }, shapes, maxQ, disabled, onShape, onFrequency, onQ }: {
  filter: PresetFilter; shapes: Record<FilterType, string>; maxQ: number; disabled: boolean; onShape: (type: FilterType) => void;
  onFrequency: (value: number) => void; onQ: (value: number) => void;
}) {
  return <>
    <label>Shape<select value={type} disabled={disabled} onChange={event => onShape(event.target.value as FilterType)}>
      {Object.entries(shapes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </select></label>
    <div className="pt-axis-fields">
      <AxisField label={type === "PK" ? "Center" : "Transition"} unit="Hz" value={hz} min={20} max={20000} step={1} disabled={disabled} onCommit={value => onFrequency(Math.min(20000, Math.max(20, value)))}/>
      <AxisField label="Q" unit="" precision={4} value={q} min={.1} max={maxQ} step={.05} disabled={disabled} onCommit={value => onQ(Math.max(.1, Math.min(maxQ, value)))}/>
    </div>
  </>;
}

/** The scale and size of the graph, and what its curves are. It loads when a listener opens Graph display. */
export function GraphDisplay({ axis, setAxis, onReset, maxHz, unitOffset, canAlign, measured, preparing, matched, savedStart, noTarget, startLabel }: {
  axis: AxisView; setAxis: Dispatch<SetStateAction<AxisView>>; onReset: () => void; /** The highest frequency the graph shows. */ maxHz: number; unitOffset: number; canAlign: boolean;
  /** The headphones have a measurement. */ measured: boolean; /** The EQ is still being made. */ preparing: boolean; /** Channel matching plays. */ matched: boolean;
  savedStart: boolean; /** The saved EQ holds no target. */ noTarget: boolean; startLabel: string;
}) {
  return <>
    <div className="pt-axis-fields">
      <AxisField label="Frequency start" unit="Hz" value={axis.freqMin} min={20} max={10000} step={10} onCommit={hz => setAxis(current => ({ ...current, freqMin: Math.min(current.freqMax / 1.25, Math.max(20, hz)) }))}/>
      <AxisField label="Frequency end" unit="Hz" value={axis.freqMax} min={40} max={maxHz} step={10} onCommit={hz => setAxis(current => ({ ...current, freqMax: Math.max(current.freqMin * 1.25, Math.min(maxHz, hz)) }))}/>
      <AxisField label="Bottom" unit="dB" value={axis.dbMin - unitOffset} min={-20 - unitOffset} max={110 - unitOffset} step={1} disabled={axis.autoDb} onCommit={db => setAxis(current => ({ ...current, dbMin: Math.min(current.dbMax - 5, Math.max(-20, db + unitOffset)) }))}/>
      <AxisField label="Top" unit="dB" value={axis.dbMax - unitOffset} min={-unitOffset} max={120 - unitOffset} step={1} disabled={axis.autoDb} onCommit={db => setAxis(current => ({ ...current, dbMax: Math.max(current.dbMin + 5, Math.min(120, db + unitOffset)) }))}/>
      <AxisField label="Width" unit="%" value={axis.width} min={65} max={100} step={1} onCommit={width => setAxis(current => ({ ...current, width: Math.max(65, Math.min(100, width)) }))}/>
      <AxisField label="Height · 0 = auto" unit="px" value={axis.height} min={0} max={520} step={10} onCommit={height => setAxis(current => ({ ...current, height: Math.max(0, Math.min(520, height)) }))}/>
    </div>
    <div className="pt-axis-actions">
      <label><input type="checkbox" checked={axis.autoDb} onChange={e => setAxis(current => ({ ...current, autoDb: e.target.checked }))}/>Auto-fit dB to curve</label>
      <label><input type="checkbox" checked={!!axis.dragBands} onChange={e => setAxis(current => ({ ...current, dragBands: e.target.checked }))}/>Drag whole bands</label>
      <label className="pt-align-toggle">
        <input type="checkbox" checked={axis.alignPrediction} onChange={event => setAxis(current => ({ ...current, alignPrediction: event.target.checked }))}
          disabled={!canAlign}/>
        Align prediction to target
      </label>
      <button type="button" onClick={onReset}>Reset view</button>
    </div>
    <details className="pt-help-details pt-curve-help"><summary>About the curves on this graph</summary>
      <div className="pt-response-note">
        {!measured ? <p>{savedStart ? "Choose a saved EQ with a linked headphone measurement to see the headphone curves." : "Choose a headphone measurement to see the headphone curves."}</p> : <>
          <p><strong>Your Headphones</strong> is how they measure before EQ.</p>
          <p><strong>Predicted EQ</strong> {preparing ? "will appear when the filters are ready." : "estimates the result on your headphones and follows the EQ switch."}</p>
          {matched && <p>The prediction includes channel matching. Paired measurements show the left and right average.</p>}
          <p>Alignment shifts the prediction to the target’s midrange level on the graph. Turn it off to show the EQ gain relative to your headphones.</p>
        </>}
        <p><strong>Your Target</strong> is the sound you are shaping. It is there when you start from a target.{measured && " The graph excludes playback volume and loudness matching."}</p>
        <p>The gray line is where you started. Your changes add to it, and <strong>{startLabel}</strong> at the top plays it without them.</p>
        {noTarget && <p>This saved EQ has no stored target curve.</p>}
      </div>
    </details>
  </>;
}

/** What the Channel Match section of Export says and offers. */
export function MatchDownload({ matched, rate, delay, onDownload, onChoose }: { matched: boolean; /** Such as "48 kHz". */ rate: string; /** In milliseconds. */ delay: number; onDownload: () => void; onChoose: () => void }) {
  return matched ? <>
    <p>Turn it on or off at the top of Advanced Tuning. For its editable filters, pick an app or device format above and set What to include to Channel Match only.</p>
    <div className="pt-match-formats">
      <button type="button" onClick={onDownload} aria-describedby="pt-match-wav-help">Download WAV (FIR)</button>
      <p id="pt-match-wav-help">Load this {rate} stereo impulse into a convolver to apply the full match to your music. It adds about {delay} ms of delay.</p>
    </div>
  </> : <div className="pt-match-heading">
    <span>Evens out the left and right sides. It needs separate left and right measurements, or a match preset.</span>
    <button type="button" className="pt-link-button" onClick={onChoose}>Choose headphones</button>
  </div>;
}

export function ShapeHelp() {
  return <p>Peak adjusts around a frequency. Low shelf changes the sound below it and High shelf above it. Q controls width or slope, up to 20 for peaks and 0.707 for shelves. Changing a removed slider brings its band back.</p>;
}
