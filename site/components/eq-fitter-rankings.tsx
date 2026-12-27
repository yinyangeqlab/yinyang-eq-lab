"use client";

import { useState } from "react";
import { Segmented, Select } from "@/components/kit";
import snapshot from "@/data/eq-fitter-rankings.json";
import studioSample from "@/data/eq-fitter-studio-sample.json";
import { FIT_BANDS, fitterNames, type FitBands } from "@/lib/fitter-settings";

const core = "rms_20Hz_to_10kHz_db";
const full = "rms_20Hz_to_20kHz_db";
const boost = "peak_combined_boost_db";
const metrics = [
  { key: core, heading: "RMS to 10 kHz" },
  { key: full, heading: "RMS to 20 kHz" },
  { key: "rms_10kHz_to_20kHz_db", heading: "RMS 10–20 kHz" },
  { key: "rms_5kHz_to_10kHz_db", heading: "RMS 5–10 kHz" },
  { key: "rms_20Hz_to_200Hz_db", heading: "RMS 20–200 Hz" },
  { key: "rms_30Hz_to_6kHz_db", heading: "RMS 30 Hz–6 kHz" },
  { key: "p95_absolute_error_db", heading: "95th percentile error" },
  { key: "max_absolute_error_db", heading: "Worst error" },
  { key: boost, heading: "Peak boost" },
] as const;

/** Shown beside the scores and never used for the ranking: it says how loud a fit can play, not how close it is. */
const loudness = "loudness_below_clipping_db";
const level = (db: number) => `${db <= -.05 ? "−" : ""}${Math.abs(db).toFixed(1)}`;

const androidTool = "Loundess PEQ";

// Preset Frequencies and Sequential Fit under their original names. The site no longer offers them, so only the CSV files list them.
const retired = ["YinYang Fixed Bands", "YinYang Movable Bands"];
const offered = (row: { fitter: string }) => !retired.includes(row.fitter);
const rankedScores = snapshot.scores.filter(offered);
const sampleScores = studioSample.scores.filter(offered);

function displayFitter(name: string) {
  if (name.startsWith("YinYang Joint Fit ")) return `YinYang ${fitterNames.joint}`;
  if (name === "Loundess PEQ Squig AutoEQ") return "Loundess PEQ Squig Live";
  if (name === "YinYang PEQdB Unsmoothed") return fitterNames.peqdb;
  if (name === "YinYang PEQdB Smoothed") return fitterNames["peqdb-smoothed"];
  return name;
}

const tools = [...new Set(rankedScores.map(row => row.tool))].map(tool => ({
  tool,
  budgets: FIT_BANDS.filter(budget => rankedScores.some(row => row.tool === tool && row.budget === budget)),
}));
type Metric = (typeof metrics)[number];

const sampleAt = (budget: number) => sampleScores.filter(row => row.budget === budget);

export function EqStudioSample() {
  const five = new Map(sampleAt(5).map(row => [displayFitter(row.fitter), row.medians[core]]));
  return <details className="fitter-coverage catalog-case">
    <summary>Scores for the {studioSample.pairs} PEQdB Studio measurements</summary>
    <table className="fitter-score-table">
      <caption>Median RMS to 10 kHz and loudness, in dB. Sorted by the 10-band score.</caption>
      <thead><tr><th scope="col">Fitter</th><th scope="col">5 bands</th><th scope="col">10 bands</th><th scope="col">Loudness, 10 bands</th></tr></thead>
      <tbody>{sampleAt(10).map(row => {
        const name = displayFitter(row.fitter);
        return <tr key={name}>
          <th scope="row">{name}</th>
          <td>{five.get(name)?.toFixed(3)}</td>
          <td>{row.medians[core].toFixed(3)}</td>
          <td>{level(row.medians[loudness])}</td>
        </tr>;
      })}</tbody>
    </table>
  </details>;
}

export default function EqFitterRankings() {
  const [budget, setBudget] = useState<FitBands>(10);
  const [metric, setMetric] = useState<Metric>(metrics[0]);
  const rows = rankedScores.filter(row => row.budget === budget)
    .sort((a, b) => a.medians[metric.key] - b.medians[metric.key] || a.fitter.localeCompare(b.fitter));
  const baseline = snapshot.baseline.find(row => row.budget === budget)!;
  const supportingMetric = metric.key === core ? metrics[1] : metrics[0];

  return <>
    <div className="fitter-controls">
      <div><span aria-hidden="true">Bands</span>
        <Segmented label="Bands" value={String(budget)} options={FIT_BANDS.map(count => ({ value: String(count), label: count }))} onChange={value => setBudget(Number(value) as FitBands)} />
      </div>
      <label>Rank by
        <Select value={metric.key} onChange={event => setMetric(metrics.find(option => option.key === event.target.value)!)}>
          {metrics.map(option => <option key={option.key} value={option.key}>{option.heading}</option>)}
        </Select>
      </label>
    </div>
    <p role="status" className="sr-only">{rows.length} setups at {budget} bands, ranked by {metric.heading}.</p>
    <table className="fitter-score-table">
      <caption>{rows.length} setups from {new Set(rows.map(row => row.tool)).size} tools. Median of {snapshot.fixtureCount} measurements (4 in-ear, 3 over-ear), in dB. {metric.key === boost ? "Lower means less boost" : "Lower is closer"}. Loudness doesn’t affect the rank.</caption>
      <thead>
        <tr>
          <th scope="col">Rank</th>
          <th scope="col">Fitter</th>
          <th scope="col" aria-sort="ascending">{metric.heading}</th>
          <th scope="col">{supportingMetric.heading}</th>
          <th scope="col">Loudness</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(row => {
          const value = row.medians[metric.key];
          const rank = rows.findIndex(other => other.medians[metric.key] === value) + 1;
          return <tr key={row.fitter}>
            <td>{rank}</td>
            <th scope="row">{displayFitter(row.fitter)}{row.tool === androidTool && <span className="fitter-reference-note">Android app</span>}</th>
            <td>{rank === 1 ? <strong>{value.toFixed(3)}</strong> : value.toFixed(3)}</td>
            <td>{row.medians[supportingMetric.key].toFixed(3)}</td>
            <td>{level(row.medians[loudness])}</td>
          </tr>;
        })}
      </tbody>
      <tfoot>
        <tr>
          <td />
          <th scope="row">Before EQ</th>
          <td>{baseline.medians[metric.key].toFixed(3)}</td>
          <td>{baseline.medians[supportingMetric.key].toFixed(3)}</td>
          <td>{level(baseline.medians[loudness])}</td>
        </tr>
      </tfoot>
    </table>
    <details className="fitter-coverage">
      <summary>Band limits tested for each tool</summary>
      <p>A tool is ranked at a band limit only if it fitted all seven measurements there.</p>
      <dl>
        {tools.map(({ tool, budgets }) => <div key={tool}>
          <dt>{tool}</dt>
          <dd>{budgets.join(", ")} bands</dd>
        </div>)}
      </dl>
    </details>
  </>;
}
