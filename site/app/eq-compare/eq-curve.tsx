import { useMemo } from "react";
import { EyeClosed } from "lucide-react";
import type { EqPreset } from "@/lib/blind-eq";
import { eqCurveChannelsDiffer, eqCurvePoints, eqCurveX, type EqCurvePoint } from "@/lib/eq-curve";

const TICKS = [[100, "100"], [1000, "1k"], [10000, "10k"]] as const;

/** The EQ curve inside a Compare EQs side card. It sits inside the side's Listen button, so it is decorative
 * for assistive technology. While listening blind the caller passes `hidden` and no preset: nothing about the
 * EQ, including the scale, reaches the page. */
export default function EqCurve({ preset, span, hidden }: { preset?: EqPreset; span: number; hidden?: boolean }) {
  const lines = useMemo(() => {
    if (!preset) return null;
    const path = (points: EqCurvePoint[]) => points
      .map(([hz, db], index) => `${index ? "L" : "M"}${(eqCurveX(hz) * 100).toFixed(2)},${(50 - db / span * 46).toFixed(2)}`).join(" ");
    return { left: path(eqCurvePoints(preset, 0)), right: eqCurveChannelsDiffer(preset) ? path(eqCurvePoints(preset, 1)) : null };
  }, [preset, span]);
  const state = hidden ? "hidden" : lines ? "curve" : "empty";
  return <span className="quick-curve" data-state={state} aria-hidden="true">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">
      {TICKS.map(([hz]) => <line key={hz} className="quick-curve-grid" x1={eqCurveX(hz) * 100} x2={eqCurveX(hz) * 100} y1="0" y2="100" vectorEffect="non-scaling-stroke"/>)}
      <line className="quick-curve-zero" x1="0" x2="100" y1="50" y2="50" vectorEffect="non-scaling-stroke"/>
      {lines?.right && <path className="quick-curve-line quick-curve-right" d={lines.right} vectorEffect="non-scaling-stroke"/>}
      {lines && <path className="quick-curve-line" d={lines.left} vectorEffect="non-scaling-stroke"/>}
    </svg>
    {state === "curve" && <>
      <span className="quick-curve-db" data-at="top">+{span} dB</span>
      <span className="quick-curve-db" data-at="zero">0</span>
      <span className="quick-curve-db" data-at="bottom">−{span}</span>
      {TICKS.map(([hz, label]) => <span key={hz} className="quick-curve-hz" data-side={hz >= 10000 ? "before" : undefined} style={{ left: `${eqCurveX(hz) * 100}%` }}>{label}</span>)}
      {lines?.right && <span className="quick-curve-channels">Right dashed</span>}
    </>}
    {state === "empty" && <span className="quick-curve-note">No EQ loaded</span>}
    {state === "hidden" && <span className="quick-curve-note"><EyeClosed size={16}/> Curve hidden</span>}
  </span>;
}
