"use client";

import { useId, useMemo, useState } from "react";
import type { ChannelMatch } from "@/lib/channel-balance";
import { channelMatchIirRankings } from "@/lib/channel-match-export";
import { MAX_STACKED_EXTRA_ATTENUATION_DB } from "@/lib/platform-eq-export";
import {
  CHANNEL_MATCH_BOOST_WEIGHT, CHANNEL_MATCH_MAX_RMS_TRADEOFF_DB, CHANNEL_MATCH_MIN_BOOST_SAVING_DB,
  CHANNEL_MATCH_MIN_IMPROVEMENT, CHANNEL_MATCH_PRIORITIES, CHANNEL_MATCH_WIDEBAND_REFERENCE_BANDS,
  type ChannelMatchPriority, type ChannelMatchRankings,
} from "@/lib/channel-match-ranking";

type Props = {
  match: ChannelMatch;
  bands: number;
  priority: ChannelMatchPriority;
  sampleRate: number;
  onChange: (priority: ChannelMatchPriority) => void;
};

const priorities = Object.entries(CHANNEL_MATCH_PRIORITIES) as [ChannelMatchPriority, string][];

const boostMinimum = CHANNEL_MATCH_MIN_BOOST_SAVING_DB.toFixed(1);
const descriptions: Record<ChannelMatchPriority, string> = {
  recommended: `Starts with the closest match. It trades a little accuracy for at least ${boostMinimum} dB less peak boost only when the fit preserves at least ${Math.round(CHANNEL_MATCH_MIN_IMPROVEMENT * 100)}% of the best fit’s improvement over EQ off and adds no more than ${CHANNEL_MATCH_MAX_RMS_TRADEOFF_DB} dB of RMS error.`,
  lowestRms: "Leaves the smallest measured difference between the left and right sides. It can need more headroom.",
  lowestPeak: "Needs the least headroom of the tested corrections. It can leave more left/right mismatch.",
  lowestCombined: `Ranks fits by RMS error plus ${CHANNEL_MATCH_BOOST_WEIGHT} times peak boost. A 1 dB reduction in peak boost counts as much as a ${CHANNEL_MATCH_BOOST_WEIGHT} dB reduction in RMS error.`,
};

function explainSelection(priority: ChannelMatchPriority, rankings: ChannelMatchRankings) {
  if (priority !== "recommended") return descriptions[priority];
  const { recommended, lowestRms } = rankings.choices;
  if (recommended === lowestRms) {
    return `Selected the closest left/right match. A lower-boost fit would need to save at least ${boostMinimum} dB without giving up too much accuracy.`;
  }
  const saved = (lowestRms.peak - recommended.peak).toFixed(2);
  const extra = (recommended.rms - lowestRms.rms).toFixed(2);
  return `Saves ${saved} dB of peak boost for ${extra} dB more RMS error than the closest fit.`;
}

export default function ChannelMatchOptions({ match, bands, priority, sampleRate, onChange }: Props) {
  const id = useId();
  const stackedHelpId = priority === "recommended" ? `${id}-stacked` : undefined;
  const [open, setOpen] = useState(false);
  const result = useMemo(() => {
    if (!open) return;
    try {
      return { fits: channelMatchIirRankings(match, bands, sampleRate) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Could not compare the Channel Match fits." };
    }
  }, [open, match, bands, sampleRate]);

  return <details className="pt-help-details pt-match-options" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Compare Channel Match fits</summary>
    <div className="pt-match-options-body">
      <p>Choose a fit for parametric downloads. Quick AutoEQ uses Recommended automatically. Listening and WAV downloads use the full correction.</p>
      {result?.fits && <>
        <label className="pt-match-fit-field">
          Parametric fit
          <select value={priority} aria-describedby={stackedHelpId ? `${stackedHelpId} ${id}` : id} onChange={event => onChange(event.target.value as ChannelMatchPriority)}>
            {priorities.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
        </label>
        {stackedHelpId && <p id={stackedHelpId}>When you export Main EQ and Channel Match together, Recommended limits extra attenuation to {MAX_STACKED_EXTRA_ATTENUATION_DB} dB compared with the original Recommended fit using the same Main EQ. {bands > CHANNEL_MATCH_WIDEBAND_REFERENCE_BANDS
          ? ` Within that limit, it looks for the closest left/right match it can find without raising wideband RMS above the ${CHANNEL_MATCH_WIDEBAND_REFERENCE_BANDS}-band fit.`
          : " If the cap kicks in, it picks the closest left/right match it finds within that limit."}</p>}
        {stackedHelpId && <p>If matching above 10 kHz would make the whole EQ play much quieter, Recommended eases it there. The match from 100 Hz to 10 kHz stays about as good, but the highest treble can differ a little more between sides.</p>}
        <p id={id} role="status">{priority === "recommended" && "Channel Match alone. "}{explainSelection(priority, result.fits)}</p>
        <table className="pt-match-fit-table">
          <caption>Estimated comparison at up to {bands} {bands === 1 ? "filter" : "filters"} per side</caption>
          <thead><tr><th scope="col">Fit</th><th scope="col">RMS error</th><th scope="col">Peak boost</th><th scope="col">Score</th></tr></thead>
          <tbody>{priorities.map(([key, name]) => {
            const { rms, peak, combined } = result.fits.choices[key];
            return <tr key={key} className={priority === key ? "is-selected" : undefined}>
              <th scope="row">{name}{priority === key && <span className="pt-visually-hidden">, selected</span>}</th>
              <td>{rms.toFixed(2)} dB</td><td>{peak.toFixed(2)} dB</td><td>{combined.toFixed(2)}</td>
            </tr>;
          })}</tbody>
        </table>
        <p>The table shows Channel Match alone. RMS is the remaining left/right difference from 100 Hz to 10 kHz.</p>
        <details className="pt-help-details">
          <summary>What each option prioritizes</summary>
          <dl>{priorities.map(([key, name]) => <div key={key}><dt>{name}</dt><dd>{descriptions[key]}</dd></div>)}</dl>
        </details>
      </>}
      {result?.error && <p role="status">{result.error}</p>}
    </div>
  </details>;
}
