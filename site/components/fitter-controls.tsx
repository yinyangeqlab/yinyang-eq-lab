"use client";
import { useId } from "react";
import { DEFAULT_FITTER, JOINT_FITTER, FIT_BANDS, PEQDB_STUDIO_METHODS, isPeqdbStudioMethod, fitterLabel, fitterNames, isPeqdbMethod, type FitterSettings } from "@/lib/fitter-settings";
import { FITTER_GUIDE_PATH } from "@/lib/share-pages.mjs";
import "./fitter-controls.css";

export default function FitterControls({ value, defaultValue, onChange, onDefault, disabled = false, notice = "", advanced = false }: { value: FitterSettings; defaultValue: FitterSettings; onChange: (value: FitterSettings) => void; onDefault: (value: FitterSettings) => void; disabled?: boolean; notice?: string; advanced?: boolean }) {
  const id = useId();
  const isDefault = value.method === defaultValue.method && value.bands === defaultValue.bands;
  return <details className="fitter-controls">
    <summary>{advanced ? "Advanced EQ settings" : <>Fitter: {fitterLabel(value)} <span>{isDefault ? "Default" : "Temporary"}</span></>}</summary>
    <div className="fitter-panel">
      <fieldset disabled={disabled}>
        <legend>{advanced ? "Preview EQ calculation" : "EQ calculation"}</legend>
        <div className="fitter-fields">
          <label htmlFor={`${id}-method`}><span id={`${id}-method-label`}>Method</span>
            <select id={`${id}-method`} aria-labelledby={`${id}-method-label`} aria-describedby={advanced ? `${id}-method-help` : isPeqdbMethod(value.method) ? `${id}-peqdb-help` : undefined} value={value.method} onChange={event => {
              const method = event.target.value as FitterSettings["method"];
              onChange({ ...value, method });
            }}>
              {advanced && <option value="joint">{fitterNames.joint}</option>}
              <option value="standard">{fitterNames.standard}</option>
              <option value="precise">{fitterNames.precise}</option>
              <optgroup label="PEQdB AutoEQ">
                {/* Listening tests keep the fixed-reference variants, so their results stay comparable. */}
                {(advanced ? [...PEQDB_STUDIO_METHODS, ...(isPeqdbMethod(value.method) && !isPeqdbStudioMethod(value.method) ? [value.method] : [])]
                  : ["peqdb", "peqdb-smoothed"] as const).map(method => <option key={method} value={method}>{fitterNames[method]}</option>)}
              </optgroup>
            </select>
          </label>
          <div>
            <label htmlFor={`${id}-bands`}>Bands
              <select id={`${id}-bands`} aria-describedby={advanced ? `${id}-band-help` : undefined} value={value.bands} onChange={event => onChange({ ...value, bands: Number(event.target.value) as FitterSettings["bands"] })}>
                {FIT_BANDS.map(bands => <option key={bands} value={bands}>{bands} bands</option>)}
              </select>
            </label>
            {advanced && <p id={`${id}-band-help`} className="fitter-band-help">Sets how many filters the preview uses.</p>}
          </div>
        </div>
        {advanced && <ul id={`${id}-method-help`} className="fitter-method-help">
          <li><strong>{fitterNames.joint}</strong> adjusts every filter’s frequency, width and gain together.</li>
          <li><strong>{fitterNames.standard}</strong> keeps filter frequencies on a preset grid and adjusts their gains and shared width.</li>
          <li><strong>{fitterNames.precise}</strong> places one filter at a time to reduce the remaining error.</li>
          <li><strong>PEQdB</strong> uses PEQdB’s open-source fitter with its own settings. Standard softens narrow peaks and dips before fitting. Precise follows finer measurement details.</li>
        </ul>}
        {!advanced && isPeqdbMethod(value.method) && <p id={`${id}-peqdb-help`}>Unsmoothed follows finer details. Smoothed softens narrow peaks and dips before fitting.</p>}
        <p><a href={FITTER_GUIDE_PATH}>Compare fitters and see the benchmark</a></p>
        <label className="fitter-default"><input type="checkbox" checked={isDefault} onChange={event => onDefault(event.target.checked ? value : advanced ? JOINT_FITTER : DEFAULT_FITTER)}/> Use this as my default</label>
        <p>Selections are temporary unless marked as your default. {advanced ? "Applies to Tuning in this browser." : "Applies to new listening sessions in this browser."}</p>
      </fieldset>
      {notice && <p role="status">{notice}</p>}
    </div>
  </details>;
}
