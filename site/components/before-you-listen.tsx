"use client";

import "./before-you-listen.css";
import { useEffect, useLayoutEffect, useRef } from "react";
import { MeasurementEntryActions } from "@/components/headphone-picker";
import { Button, Sheet } from "@/components/kit";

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
  // A page that is inert behind the reminder cannot take the focus back while the sheet closes, only after it.
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => { opener.current = document.activeElement as HTMLElement | null; }, []);
  useEffect(() => () => opener.current?.focus(), []);

  return <Sheet open title="Before You Listen" onClose={() => onCancel?.()} actions={<div className="yy-reminder-actions">
    {onSkipChange && <label>
      <input type="checkbox" checked={skip} onChange={event => onSkipChange(event.target.checked)}/>
      {comparisonSession ? "Skip this reminder for this session" : "Don’t show this reminder again"}
    </label>}
    <Button weight="primary" onClick={onReady}>I’m ready to listen</Button>
    {onCancel && <Button onClick={onCancel}>{earTuning ? "Skip listening" : "Cancel"}</Button>}
  </div>}>
    <div className="yy-reminder">
      {earTuning && <p className="yy-reminder-warning">
        <strong>Use a low listening level and short checks.</strong> If you have tinnitus, sound sensitivity, or an elevated risk of hearing damage, consider skipping these tests. Ask a hearing care professional if you are unsure. Stop if you notice discomfort, ringing, or worsening symptoms.
      </p>}
      <p><strong>Start with the volume low.</strong> Raise it slowly until it’s comfortable. Take quiet breaks and stop if you notice ringing or discomfort.</p>
      {!earTuning && <p><strong>Check that you have enough volume.</strong> Players start at half volume. If full volume is still too quiet, use a headphone amp, and turn the volume down before you connect it.</p>}
      <p><strong>Turn off other EQs.</strong> Check your phone, music player and headphone app so the same adjustment isn’t applied twice.</p>
      {!earTuning && <p className="yy-reminder-note">{comparisonSession
        ? "Both EQs use the same headphone channel correction setting."
        : personal ? "Your left/right correction follows the setting in Advanced setup."
        : "Open Comparison can use your saved left/right correction file."}</p>}
      <details>
        <summary>How loud is too loud?</summary>
        <p>Loud sound can cause permanent hearing loss or tinnitus. The louder the sound, the less time you can listen safely.</p>
        <p>The World Health Organization gives these weekly limits. Aim lower for everyday listening.</p>
        <dl>
          <div><dt>80 dB</dt><dd>40 hours</dd></div>
          <div><dt>90 dB</dt><dd>4 hours</dd></div>
          <div><dt>100 dB</dt><dd>20 minutes</dd></div>
        </dl>
        <p>{earTuning ? "The slider controls browser output." : "LUFS and volume settings control playback."} To estimate the level at your ears, check your device’s headphone exposure monitor if available.</p>
        <a href="https://www.who.int/news-room/questions-and-answers/item/deafness-and-hearing-loss-safe-listening" target="_blank" rel="noopener noreferrer">WHO safe listening and exposure times</a>
        <a href="https://www.who.int/news-room/questions-and-answers/item/deafness-and-hearing-loss--tinnitus" target="_blank" rel="noopener noreferrer">WHO tinnitus and loud sound exposure</a>
      </details>
      {onMeasurementChoice && <section className="yy-reminder-measurements" aria-label="Choose headphone measurement">
        <h3>First, Find Your Headphone Model</h3>
        <MeasurementEntryActions onBrowse={() => onMeasurementChoice("database")} onSaved={() => onMeasurementChoice("saved")} onUpload={() => onMeasurementChoice("upload")}/>
      </section>}
    </div>
  </Sheet>;
}
