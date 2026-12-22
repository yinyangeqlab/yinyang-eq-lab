import { Link2 } from "lucide-react";
import EqFitterRankings from "@/components/eq-fitter-rankings";
import EqCatalogBenchmark from "@/components/eq-catalog-benchmark";
import snapshot from "@/data/eq-fitter-rankings.json";
import androidCatalog from "@/data/squig-live-vs-meow.json";
import { FIT_BANDS, fitterNames } from "@/lib/fitter-settings";
import { EQ_FITTER_CHART, FITTER_GUIDE_PATH } from "@/lib/share-pages.mjs";

const toolCount = new Set(snapshot.scores.map(row => row.tool)).size;
const benchmarkDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

function SectionHeading({ id, title }: { id: string; title: string }) {
  const label = `Link to ${title}`;
  return <h2 id={id}>{title} <a className="guide-section-link" href={`${FITTER_GUIDE_PATH}#${id}`} aria-label={label} title={label}><Link2 size={16} aria-hidden="true" /></a></h2>;
}

const androidScoringWindows = [
  { key: "20hz_20khz", label: "20 Hz–20 kHz" },
  { key: "30hz_6khz", label: "30 Hz–6 kHz" },
] as const;
const androidPairCount = androidCatalog.pairs.toLocaleString("en-US");
const androidMidCap = androidCatalog.by_filter_cap[20];
const androidWinPercent = (wins: number) => (100 * wins / androidCatalog.pairs).toFixed(1);

function AndroidCatalogComparison() {
  const fullRangeWins = androidMidCap.ranges["20hz_20khz"].meow_lower;
  const narrowRangeWins = androidMidCap.ranges["30hz_6khz"].squig_lower;

  return <>
    <SectionHeading id="squig-live-vs-meow" title="Squig Live vs. MEOW" />
    <p>We ran both Android fitters on the same {androidPairCount} headphone and IEM measurement–target pairs, rebuilt from checksum-verified source curves.</p>
    <p><strong>MEOW had lower median error across the full range at every cap. Squig Live had lower median error from 30 Hz to 6 kHz at every cap.</strong></p>
    <p><strong>Fitting ranges.</strong> Squig Live optimized over 30 Hz–6 kHz. MEOW optimized over 20 Hz–20 kHz. Both used their default match ranges at each filter cap.</p>
    <p><strong>Scoring windows.</strong> We scored each preset in both windows at 48 kHz, removing the average level offset separately in each window. The tables show median RMS error in dB. Lower is closer to the target.</p>
    <div className="android-catalog-scores catalog-case">
      {androidScoringWindows.map(({ key, label }) => <table className="fitter-score-table" key={key}>
        <caption>Scored over {label}</caption>
        <thead><tr><th scope="col">Filter cap</th><th scope="col">Squig Live</th><th scope="col">MEOW</th></tr></thead>
        <tbody>{FIT_BANDS.map(cap => {
          const { squig_median_rms_db: squig, meow_median_rms_db: meow } = androidCatalog.by_filter_cap[cap].ranges[key];
          return <tr key={cap}>
            <th scope="row">{cap}</th>
            <td>{squig < meow ? <strong>{squig.toFixed(3)}</strong> : squig.toFixed(3)}</td>
            <td>{meow < squig ? <strong>{meow.toFixed(3)}</strong> : meow.toFixed(3)}</td>
          </tr>;
        })}</tbody>
      </table>)}
    </div>
    <p>At the 20-filter cap, MEOW came closer on {fullRangeWins.toLocaleString("en-US")} pairs ({androidWinPercent(fullRangeWins)}%) across the full range. Squig Live came closer on {narrowRangeWins.toLocaleString("en-US")} pairs ({androidWinPercent(narrowRangeWins)}%) from 30 Hz to 6 kHz. Across the caps, the median active filter counts were {androidMidCap.median_active_filters.squig} for Squig Live and {androidMidCap.median_active_filters.meow} for MEOW.</p>
    <p><a href="/eq-fitting/squig-live-vs-meow-scores.csv" download>Download all {androidPairCount} pairs (CSV)</a> · <a href="https://github.com/evoeram/Loundess-PEQ-RootlessJamesDSP/tree/a89c5a6f37536613febe9e04873617235e205109">Fitter source</a></p>
  </>;
}

export default function EqFittingGuide() {
  return <section id="eq-fitting" className="eq-fitting-guide" aria-labelledby="eq-fitting-title">
    <SectionHeading id="eq-fitting-title" title="Which fit should I use?" />
    <ul>
      <li><strong>Start with Recommended.</strong> Set your Main EQ and Channel Match limits in <a href="/preference-tuning">Advanced tuning</a>. Recommended is the fit with the lowest RMS error within your Main EQ limit. With paired measurements on a Qudelix 5K Plus, Main EQ and Channel Match share the filter budget. <a href="/glossary/methodology#channel-matching">See how to assess channel matching</a>. Use level-matched listening to decide if the difference matters to you.</li>
      <li><strong>Try Lower boost when headroom matters.</strong> Peak boost is the largest gain from the combined filters. A +6 dB peak needs about −6 dB of preamp just to offset that boost. Use the exported preamp and leave room for any other EQ you apply. A gentler fit can help if a large bass boost sounds strained or makes playback too quiet once you lower the preamp.</li>
      <li><strong>Check where the error is.</strong> Use the response plot to see whether the fit overshoots a peak, leaves a dip, or misses a broad stretch of bass or mids. A higher RMS may come from leaving a sharp treble feature alone. Check whether that feature stays in the same place when you reseat the earphone before correcting it.</li>
      <li id="listening-preference"><strong>Compare at the same playback level.</strong> Listen for the changes that matter to you. If both fits sound the same, use Recommended.</li>
    </ul>
    <p><a href="#benchmark">See the benchmark results</a> · <a href="#benchmark-by-headphone">Find your headphones or IEMs</a> · <a href="#squig-live-vs-meow">Squig Live vs. MEOW</a> · <a href="#peqdb-optimizer">What the fitter names mean</a></p>

    <SectionHeading id="benchmark" title="Benchmark results" />
    <p>We compared {toolCount} browser-based tools on seven measurement–target pairs at 48 kHz, with four in-ear and three over-ear. Each ranking uses the same pairs at the selected filter limit. These scores compare Main EQ curve fitting. Paired Channel Match and how it shares a device’s filter budget require a separate test.</p>
    <p><strong>YinYang All-Band Fit had the lowest median on all seven error measures at 10, 15, 20 and 30 bands.</strong> Several fits used less peak boost. <a href="#eq-fitting-title">Choose a fit for your device</a>.</p>
    <EqFitterRankings />
    <p><a href="/eq-fitting/eq-fitter-web-scores.csv">Download per-case scores (CSV)</a></p>

    <SectionHeading id="catalog-results" title="Results across the headphone catalog" />
    <p>The catalog benchmark covers 7,605 measurement–target pairs. At 20 bands, 45 PEQdB Smoothed fits used a fallback, leaving 7,560 pairs for direct comparison. All-Band Fit had lower RMS error on every matched pair and equal or lower peak boost on 4,685 pairs (62%).</p>
    <p><strong>When are more bands worth it?</strong> Increasing All-Band Fit from 20 to 30 bands reduced RMS by a median of 0.033 dB. The reduction reached 0.15 dB in 406 of 7,605 cases (5.3%). Higher band limits take longer to generate. Use your device’s limit and check whether the extra filters correct features that repeat when you reseat your headphones.</p>
    <details className="fitter-coverage catalog-case">
      <summary>Adaptive low-boost prototype results</summary>
      <p>The prototype estimates a boost target from each curve. We compared it with PEQdB Smoothed using the same 7,560 pairs at 20 bands and 48 kHz.</p>
      <table className="fitter-score-table">
        <caption>Median scores in dB. Level-matched peak includes the gain needed to align the fitted curve with its target.</caption>
        <thead><tr><th scope="col">Fitter</th><th scope="col">RMS error</th><th scope="col">Level-matched peak</th></tr></thead>
        <tbody>
          <tr><th scope="row">Adaptive All-Band Fit (prototype)</th><td>1.36</td><td>3.34</td></tr>
          <tr><th scope="row">PEQdB Smoothed</th><td>1.74</td><td>6.70</td></tr>
        </tbody>
      </table>
      <p>The prototype matched or beat Smoothed on RMS error, peak boost, and level-matched peak on 4,856 pairs (64%). Smoothed still offers a useful option for individual fits.</p>
    </details>
    <EqCatalogBenchmark />
    <AndroidCatalogComparison />

    <SectionHeading id="frequency-ranges" title="How to read the scores" />
    <ul>
      <li><strong>RMS</strong> summarizes the size of the differences from the target. Lower is closer. We remove one overall level offset and give equal space to each octave. The same filters are scored in every range.</li>
      <li><strong>Through 10 kHz</strong> reduces the influence of upper-treble peaks and dips that can shift with fit and placement. <strong>Through 20 kHz</strong> includes the full curve. Use the bass and treble scores to see where an average hides an error. Compare the 95th percentile with the worst error to see whether a large miss is isolated.</li>
    </ul>
    <p>The score predicts how closely the EQ matches the target on the supplied measurement. On a 711 coupler, measure with EQ off and on before moving the earphone, then repeat after a few reseats. The standard specifies ear simulation from 100 Hz to 10 kHz. <a href="https://webstore.iec.ch/en/publication/1445">IEC 60318-4</a></p>

    <details className="fitter-coverage" id="peqdb-optimizer">
      <summary>What the fitter names mean</summary>
      <ul>
        <li><strong>{fitterNames.joint}</strong> adjusts every filter’s frequency, boost or cut, and width together. Use it for a close match to a repeatable measurement. Earlier results call it <strong>Joint Fit</strong>.</li>
        <li><strong>{fitterNames.standard}</strong> uses evenly spaced filter centers on the frequency plot. This gives you a predictable set of frequencies to adjust by hand.</li>
        <li><strong>{fitterNames.precise}</strong> adds filters one at a time where the response is still off target. Use it to compare another way of correcting the biggest remaining differences.</li>
        <li><strong>{fitterNames["peqdb-standard"]}</strong> and <strong>{fitterNames["peqdb-precise"]}</strong> run PEQdB’s fitter with its own published settings. Standard softens narrow peaks and dips for your headphone type first. Precise fits the detailed measurement. Both let the overall level move. They were added after these benchmarks.</li>
        <li><strong>{fitterNames.peqdb}</strong> keeps the overall level fixed for listening tests and fits the detailed measurement. Try it when the narrow peaks and dips you want to correct show up consistently in repeat measurements. <a href="https://github.com/peqdb/autoeq-c">PEQdB source</a></li>
        <li><strong>{fitterNames["peqdb-smoothed"]}</strong> softens narrow peaks and dips before fitting. Try it when those features move between measurements. In 14 original comparisons, smoothing used less peak boost in 13 and left more RMS error in all 14.</li>
      </ul>
      <p>Settings and versions vary by tool. Identical scores share a rank. The original snapshot is from <time dateTime={snapshot.date}>{benchmarkDate.format(new Date(snapshot.date))}</time>. All-Band Fit was measured on <time dateTime={snapshot.jointFit.date}>{benchmarkDate.format(new Date(snapshot.jointFit.date))}</time>. The CSV records the date and active filter count for each fit.</p>
      <p><a href="/eq-fitting/eq-fitter-scores.csv">Original six-fitter scores (CSV)</a> · <a href={EQ_FITTER_CHART.path}>Original chart</a></p>
    </details>
  </section>;
}
