"use client";
import { useId, useMemo, useState } from "react";
import EqCurvePreview, { type EqPreviewCurves } from "@/components/eq-curve-preview";
import type { Point } from "@/lib/curves";
import { tuningResponsePlot } from "@/lib/eq-response";
import { GAIN_STEP, MAX_GAIN, REGIONS, bound, frequencyGrid, guidedFilters, hzPosition, positionHz, quantizeBand, responseAt, type Band, type Bands, type Baseline } from "@/lib/guided-tuning";

export function BandSquare({ index, band, onChange }: { index: number; band: Band; onChange: (next: Band) => void }) {
  const region = REGIONS[index], id = useId();
  // While dragging, the dot stays under the pointer. The values still move in their own steps.
  const [live, setLive] = useState<{ x: number; y: number } | null>(null);
  function move(element: SVGSVGElement, x: number, y: number) {
    const rect = element.getBoundingClientRect();
    if (rect.width && rect.height) setLive({ x: bound((x - rect.left) / rect.width, 0, 1) * 100, y: bound((y - rect.top) / rect.height, 0, 1) * 100 });
    if (rect.width && rect.height) onChange(quantizeBand(region, positionHz(region, (x - rect.left) / rect.width), MAX_GAIN * (1 - 2 * (y - rect.top) / rect.height)));
  }
  const px = live?.x ?? hzPosition(region, band.hz) * 100, py = live?.y ?? 50 - band.gain / MAX_GAIN * 50;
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
        onPointerMove={e => { if (e.isPrimary && e.currentTarget.hasPointerCapture(e.pointerId)) move(e.currentTarget, e.clientX, e.clientY); }}
        onPointerUp={() => setLive(null)} onPointerCancel={() => setLive(null)} onLostPointerCapture={() => setLive(null)}>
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

const GUIDED_LABELS = { after: "With your tuning", change: "What your tuning turns up and down", changeShort: "What your tuning changes" };
/** The same curve preview as Quick AutoEQ. The tuning is drawn with the same biquads and sample rate as the live chain.
 * For a target kept here, the starting sound is the measured headphone with its fitted filters, at the target's level. */
export default function GuidedGraph({ baseline, bands, className }: { baseline: Baseline; bands: Bands; className?: string }) {
  const { predicted, target, sampleRate } = baseline;
  const start = useMemo(() => {
    if (!predicted) return { raw: frequencyGrid(181).map((hz): Point => [hz, 75]), target: undefined };
    const plot = tuningResponsePlot(predicted, target && [...target].sort((a, b) => a[0] - b[0]), [], [], sampleRate, "shootout", true, 75, { alignPrediction: true });
    return { raw: plot.after ?? [], target: plot.target };
  }, [predicted, target, sampleRate]);
  const filters = guidedFilters(bands);
  const change = start.raw.map(([hz]): Point => [hz, responseAt(hz, filters, sampleRate)]);
  const curves: EqPreviewCurves = { raw: start.raw, target: start.target, after: start.raw.map(([hz, db], i): Point => [hz, db + change[i][1]]), change };
  return <EqCurvePreview className={className} curves={curves} labels={{ ...GUIDED_LABELS, raw: predicted ? "Starting sound" : "Starting sound (not measured)" }}/>;
}
