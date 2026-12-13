"use client";
import { useId, useState } from "react";
import { GAIN_STEP, MAX_GAIN, REGIONS, bandLabel, bound, curveAt, frequencyGrid, guidedFilters, hzPosition, positionHz, quantizeBand, responseAt, type Band, type Bands, type Baseline } from "@/lib/guided-tuning";

export function BandSquare({ index, band, onChange }: { index: number; band: Band; onChange: (next: Band) => void }) {
  const region = REGIONS[index], id = useId();
  function move(element: SVGSVGElement, x: number, y: number) {
    const rect = element.getBoundingClientRect();
    if (rect.width && rect.height) onChange(quantizeBand(region, positionHz(region, (x - rect.left) / rect.width), MAX_GAIN * (1 - 2 * (y - rect.top) / rect.height)));
  }
  const px = hzPosition(region, band.hz) * 100, py = 50 - band.gain / MAX_GAIN * 50;
  return <div className="gt-square-control">
    <div className="gt-square-area"><span className="gt-y-top">+6 dB</span><span className="gt-y-zero">0</span><span className="gt-y-bottom">−6 dB</span>
      <svg className="gt-square" viewBox="0 0 100 100" tabIndex={0} role="group" aria-label={region.name + " frequency and gain pad"} aria-describedby={id}
        onKeyDown={e => {
          const step = e.shiftKey ? 4 : 1;
          if (e.key === "ArrowUp" || e.key === "ArrowDown") onChange(quantizeBand(region, band.hz, band.gain + (e.key === "ArrowUp" ? 1 : -1) * GAIN_STEP * step));
          else if (e.key === "ArrowLeft" || e.key === "ArrowRight") onChange(quantizeBand(region, band.hz * 2 ** ((e.key === "ArrowRight" ? 1 : -1) * step / 12), band.gain));
          else return;
          e.preventDefault();
        }}
        onPointerDown={e => { if (!e.isPrimary) return; e.currentTarget.setPointerCapture(e.pointerId); move(e.currentTarget, e.clientX, e.clientY); }}
        onPointerMove={e => { if (e.isPrimary && e.currentTarget.hasPointerCapture(e.pointerId)) move(e.currentTarget, e.clientX, e.clientY); }}>
        <g aria-hidden="true"><path className="gt-pad-grid" d="M25 0v100 M50 0v100 M75 0v100 M0 25h100 M0 75h100"/><path className="gt-pad-zero" d="M0 50h100"/>
          <path className="gt-pad-guide" d={'M' + px + ' 0v100 M0 ' + py + 'h100'}/><circle cx={px} cy={py} r={3.3} className="gt-pad-dot"/></g>
      </svg>
      <div className="gt-x-axis"><span>{region.low} Hz</span><span>{region.high.toLocaleString()} Hz</span></div>
    </div>
    <div className="gt-square-values"><NumberControl key={region.key + "-hz"} label="Frequency" unit="Hz" value={band.hz} min={region.low} max={region.high} step={1} onChange={v => onChange(quantizeBand(region, v, band.gain))}/>
      <NumberControl key={region.key + "-db"} label="Gain" unit="dB" value={band.gain} min={-MAX_GAIN} max={MAX_GAIN} step={GAIN_STEP} onChange={v => onChange(quantizeBand(region, band.hz, v))}/>
    </div>
    <p id={id} className="gt-quiet">Move right for higher frequencies and up for more gain. The arrow keys also move the point.</p>
  </div>;
}
function NumberControl({ label, unit, value, min, max, step, onChange }: { label: string; unit: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  function commit() { if (draft?.trim() && Number.isFinite(Number(draft))) onChange(bound(Number(draft), min, max)); setDraft(null); }
  return <label className="gt-num">{label}<span><input aria-label={label + " in " + unit} type="number" min={min} max={max} step={step}
    value={draft ?? value} onChange={e => { const text = e.target.value; setDraft(text); if (text.trim() && Number.isFinite(Number(text)) && Number(text) >= min && Number(text) <= max) onChange(Number(text)); }}
    onBlur={commit} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}/>{unit}</span></label>;
}

/** The graph has the same personal biquads and sample rate as the live chain.
 * For compatible targets show the measured headphone with its actual fitted filters applied. */
export default function GuidedGraph({ baseline, bands }: { baseline: Baseline; bands: Bands }) {
  const filters = guidedFilters(bands), grid = frequencyGrid(181);
  const predicted = baseline.predicted, reference = predicted ? curveAt(predicted, 1000) : 0;
  const start = grid.map(f => predicted ? curveAt(predicted, f) - reference : 0);
  const tuned = start.map((v,i) => v + responseAt(grid[i], filters, baseline.sampleRate));
  const low = Math.floor((Math.min(...start) - MAX_GAIN * 2) / 5) * 5, high = Math.ceil((Math.max(...start) + MAX_GAIN * 2) / 5) * 5;
  const x = (f: number) => 35 + 505 * Math.log10(f / 20) / 3, y = (v: number) => 10 + 128 * (high - v) / (high - low);
  const path = (arr: number[]) => arr.map((v,i) => (i ? "L" : "M") + x(grid[i]).toFixed(2) + " " + y(v).toFixed(2)).join(" ");
  return <figure className="gt-graph"><svg viewBox="0 0 554 163" role="img" aria-label={(predicted ? "Predicted headphone response" : "EQ change from starting sound") + ". " + REGIONS.map((r,i) => r.name + " " + bandLabel(bands[i])).join(", ")}>
    {Array.from({length:(high-low)/5+1},(_,i)=>low+i*5).map(db => <g key={db}><line x1={35} x2={540} y1={y(db)} y2={y(db)} className="gt-grid"/>{db % 10 === 0 && <text x={29} y={y(db)+3} textAnchor="end" className="gt-tick">{db}</text>}</g>)}
    {[20,100,1000,10000,20000].map(f => <g key={f}><line x1={x(f)} x2={x(f)} y1={10} y2={138} className="gt-grid"/><text x={x(f)} y={156} textAnchor={f===20000?"end":"middle"} className="gt-tick">{f>=1000?f/1000+"k":f}</text></g>)}
    <path d={path(start)} className="gt-line-start"/><path d={path(tuned)} className="gt-line-tuned"/>
    </svg><figcaption><span><i className="gt-key gt-key-start"/>Starting sound</span><span><i className="gt-key"/>Your tuning</span>
    <span>{predicted ? "Predicted headphone response · dB / Hz" : "EQ change from the starting sound · dB / Hz"}</span></figcaption></figure>;
}
