// The five Tune pages' own icons. Each one acts out its page in a short loop: snap a rough line onto a smooth one, pull a curve, fly a trail to the X,
// swap two sounds, slide a magnifier from a peak to a dip. The loops run on hover or keyboard focus, and twice on the page you
// are on; tune-tab-icons.css holds the motion, so Pause motion and reduced motion leave still, colored icons.
import type { ReactNode } from "react";
import { BLIND_EQ_COMPARE_PATH } from "@/lib/blind-eq";
import "./tune-tab-icons.css";

const frame = (name: string, drawing: ReactNode) => <svg className={`tune-icon tune-icon-${name}`} viewBox="0 0 24 24" width="22" height="22" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{drawing}</svg>;

export const TUNE_TAB_ICONS: Readonly<Record<string, ReactNode>> = {
  "/preference-tuning": frame("personal", <>
    <path className="tune-icon-rest" d="M2 15h20"/>
    <path className="tune-icon-curve" d="M2 15c5 0 5-8 10-8s5 8 10 8" vectorEffect="non-scaling-stroke"/>
    <circle className="tune-icon-dot" cx="12" cy="7" r="3"/>
  </>),
  "/preference-tuning/quick": frame("quick", <>
    <path className="tune-icon-rest" d="M2 16c5 0 5-8 10-8s5 8 10 8"/>
    <path className="tune-icon-rough" d="M2 16c5 0 5-8 10-8s5 8 10 8"/>
    <path className="tune-icon-spark" d="M18.5 1.5v5m-2.5-2.5h5"/>
  </>),
  "/preference-tuning/guided": frame("guided", <>
    <path className="tune-icon-trail" d="M3 20.5C4 9 15 21 17.2 8.6"/>
    <path className="tune-icon-mark" d="m16.2 2 5.6 5.6m0-5.6-5.6 5.6"/>
    <path className="tune-icon-plane" d="M0-5 1.2-1.3 5 1.1v1.5L1.2 1.4.9 3.6l1.5 1.2v1L0 5.2l-2.4.6v-1L-.9 3.6l-.3-2.2L-5 2.6V1.1l3.8-2.4Z"/>
  </>),
  [BLIND_EQ_COMPARE_PATH]: frame("compare", <>
    <circle className="tune-icon-a" cx="7.5" cy="12" r="5"/>
    <circle className="tune-icon-b" cx="16.5" cy="12" r="5"/>
  </>),
  "/ear-tuning": frame("finder", <>
    <path className="tune-icon-rest" d="M2 12c3 0 3-6 6-6s5 12 8 12 3-6 6-6"/>
    <g className="tune-icon-lens"><circle cx="8" cy="6" r="4.2"/><path d="m11.2 9.2 2.6 2.6"/></g>
  </>),
};
