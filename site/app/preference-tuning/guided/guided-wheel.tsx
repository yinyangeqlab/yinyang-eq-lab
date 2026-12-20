import { GAIN_STEP, MAX_GAIN, REGIONS, bound, type Bands } from "@/lib/guided-tuning";
import { TONE_WORDS, tenth, toneSpot, toneWordScales, toneWords, type ToneGains } from "@/lib/tone-map";
import "../personal-tone-map.css";

const db = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(tenth(value))} dB`;
/** Guided's three bands are the wheel's three directions: bass down and left, presence up, treble down and right. */
export const guidedTone = (bands: Bands): ToneGains => ({ bass: bands[0].gain, ear: bands[1].gain, treble: bands[2].gain });
/** Guided's wheel reaches exactly as far as a band can go, so no part of it is out of reach. */
export const GUIDED_RIM_DB = MAX_GAIN;
const step = (gain: number) => bound(Math.round(gain / GAIN_STEP) * GAIN_STEP, -MAX_GAIN, MAX_GAIN) || 0;
/** The gains as Guided keeps them: in half-decibel steps, within the band limit. */
export const settleGuidedTone = ({ bass, ear, treble }: ToneGains): ToneGains => ({ bass: step(bass), ear: step(ear), treble: step(treble) });
/** Where each band pulls the dot, as an angle clockwise from the top. */
const PULL = [240, 0, 120];

/**
 * The sound wheel from Advanced tuning, here as a map: it shows where the three bands have taken the sound and says it in words.
 * It is not a control. The bands are still set one at a time on the pad, so each change can be heard on its own.
 */
export default function GuidedWheel({ bands, active, caption = "Your sound so far" }: { bands: Bands; active?: number; caption?: string }) {
  const gains = guidedTone(bands), spot = toneSpot(gains, GUIDED_RIM_DB), reach = Math.hypot(spot.x, spot.y);
  const shown = reach > 1 ? { x: spot.x / reach, y: spot.y / reach } : spot;
  // The words describe the balance only. A lone boost is not called energetic.
  const words = toneWords(gains, 0, GUIDED_RIM_DB), sizes = toneWordScales(shown), changed = bands.some(band => band.gain !== 0);
  const values = REGIONS.map((region, index) => `${region.name} ${db(bands[index].gain)}`).join(", ");
  return <figure className="gt-wheel">
    <div className="pt-wheel-disc gt-wheel-disc" role="img" aria-label={`Sound wheel. ${changed ? words : "No changes yet"}. ${values}.`}>
      {TONE_WORDS.map((word, index) => {
        const angle = index * 60 * Math.PI / 180;
        return <span key={word} className="pt-wheel-word" aria-hidden="true" data-near={changed && words.toLowerCase().includes(word.toLowerCase()) || undefined}
          style={{ left: `${(50 + Math.sin(angle) * 41 * .92).toFixed(2)}%`, top: `${(50 - Math.cos(angle) * 41).toFixed(2)}%`, scale: sizes[index].toFixed(3) }}>{word}</span>;
      })}
      {active !== undefined && <span className="gt-wheel-pull" aria-hidden="true" data-band={REGIONS[active].key} style={{ rotate: `${PULL[active]}deg` }}/>}
      <span className="gt-wheel-start" aria-hidden="true"/>
      <span className="pt-wheel-dot gt-wheel-dot" aria-hidden="true" style={{ left: `${(50 + shown.x * 43).toFixed(2)}%`, top: `${(50 + shown.y * 43).toFixed(2)}%` }}/>
    </div>
    <figcaption>
      <small>{caption}</small>
      <strong>{changed ? words : "No changes yet"}</strong>
      <span className="gt-wheel-values" aria-hidden="true">{REGIONS.map((region, index) => <span key={region.key} data-band={region.key} data-active={index === active || undefined}>{region.name} <b>{db(bands[index].gain)}</b></span>)}</span>
    </figcaption>
  </figure>;
}

/** The three bands as a row of choices, in the wheel's colors. Picking one opens its pad, and picking it again closes it. */
export function BandTabs({ bands, index, onPick }: { bands: Bands; index: number; onPick: (index: number) => void }) {
  return <div className="gt-tabs" role="group" aria-label="Band to fine-tune">{REGIONS.map((region, at) => <button key={region.key} type="button" data-band={region.key}
    aria-pressed={at === index} aria-expanded={at === index} onClick={() => onPick(at)}>
    <span>{region.name}</span><small>{bands[at].hz.toLocaleString()} Hz · {db(bands[at].gain)}</small></button>)}</div>;
}
