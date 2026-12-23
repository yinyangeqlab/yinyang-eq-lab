"use client";

import { useEffect, useRef } from "react";
import { MeasurementEntryActions } from "@/components/headphone-picker";

type Props = {
  personal?: boolean;
  earTuning?: boolean;
  comparisonSession?: boolean;
  skip?: boolean;
  onSkipChange?: (value: boolean) => void;
  onReady: () => void;
  onCancel?: () => void;
  onMeasurementChoice?: (kind: "database" | "saved" | "upload") => void;
};

export default function BeforeYouListen({
  personal = false, earTuning = false, comparisonSession = false, skip, onSkipChange, onReady, onCancel, onMeasurementChoice,
}: Props) {
  const dialog = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function trap(event: KeyboardEvent) {
      if (event.key !== "Tab") return;
      const items = Array.from(dialog.current?.querySelectorAll<HTMLElement>("summary,a[href],button:not(:disabled),input:not(:disabled)") ?? [])
        .filter(item => item.getClientRects().length > 0);
      const first = items[0], last = items.at(-1);
      if (!first) return;
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog.current)) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", trap);
    return () => {
      document.removeEventListener("keydown", trap);
      document.body.style.overflow = previousOverflow;
      previous?.focus();
    };
  }, []);

  return <div className="sound-check-backdrop">
    <section ref={dialog} tabIndex={-1} className="sound-check-dialog" role="dialog" aria-modal="true" aria-labelledby="sound-check-title"
      onKeyDown={event => { if (event.key === "Escape" && onCancel) { event.preventDefault(); onCancel(); } }}>
      <h2 id="sound-check-title">Before You Listen</h2>
      <div className="sound-check-body">
        {earTuning && <p className="sound-check-ear-warning">
          <strong>Use a low listening level and short checks.</strong> If you have tinnitus, sound sensitivity, or an elevated risk of hearing damage, consider skipping these tests. Ask a hearing care professional if you are unsure. Stop if you notice discomfort, ringing, or worsening symptoms.
        </p>}
        <p><strong>Start with the volume low.</strong> Raise it slowly until it’s comfortable. Take quiet breaks and stop if you notice ringing or discomfort.</p>
        {!earTuning && <p><strong>Check that you have enough volume.</strong> EQ can make music quieter. If it’s still too quiet near full volume, use a headphone amp, and turn the volume down before you connect it.</p>}
        <p><strong>Turn off other EQs.</strong> Check your phone, music player and headphone app so the same adjustment isn’t applied twice.</p>
        {!earTuning && <p className="sound-check-correction">{comparisonSession
          ? "Both EQs use the same headphone channel correction setting."
          : personal ? "Your left/right correction follows the setting in Advanced setup."
          : "Open Comparison can use your saved left/right correction file."}</p>}
        <details className="sound-check-research">
          <summary>How loud is too loud?</summary>
          <p>Loud sound can cause permanent hearing loss or tinnitus. The louder the sound, the less time you can listen safely.</p>
          <p>The World Health Organization gives these weekly limits. Aim lower for everyday listening.</p>
          <dl>
            <div><dt>80 dB</dt><dd>40 hours</dd></div>
            <div><dt>90 dB</dt><dd>4 hours</dd></div>
            <div><dt>100 dB</dt><dd>20 minutes</dd></div>
          </dl>
          <p>{earTuning ? "The slider controls browser output." : "LUFS and volume settings control playback."} To estimate the level at your ears, check your device’s headphone exposure monitor if available.</p>
          <a href="https://www.who.int/news-room/questions-and-answers/item/deafness-and-hearing-loss-safe-listening" target="_blank" rel="noopener noreferrer">WHO safe listening and exposure times ↗</a>
          <a href="https://www.who.int/news-room/questions-and-answers/item/deafness-and-hearing-loss--tinnitus" target="_blank" rel="noopener noreferrer">WHO tinnitus and loud sound exposure ↗</a>
        </details>
        {onMeasurementChoice && <section className="sound-check-measurements" aria-label="Choose headphone measurement">
          <h3>First, Find Your Headphone Model</h3>
          <MeasurementEntryActions onBrowse={() => onMeasurementChoice("database")} onSaved={() => onMeasurementChoice("saved")} onUpload={() => onMeasurementChoice("upload")}/>
        </section>}
      </div>
      <div className="sound-check-actions">
        {onSkipChange && <label className="sound-check-skip">
          <input type="checkbox" checked={skip} onChange={event => onSkipChange(event.target.checked)}/>
          {comparisonSession ? "Skip this reminder for this session" : "Don’t show this reminder again"}
        </label>}
        <div className="sound-check-decision">
          <button type="button" onClick={onReady}>I’m ready to listen</button>
          {onCancel && <button type="button" className="sound-check-cancel" onClick={onCancel}>{comparisonSession ? "Cancel" : "Skip listening"}</button>}
        </div>
      </div>
    </section>
  </div>;
}
