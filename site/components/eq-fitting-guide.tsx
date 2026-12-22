import { Link2 } from "lucide-react";
import EqFitterRankings, { EqStudioSample } from "@/components/eq-fitter-rankings";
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
    <p>Squig Live and MEOW are the two AutoEQ features in Loundess PEQ, an Android equalizer app.</p>
    <ul>
      <li><strong>Squig Live</strong> loads a published headphone measurement and fits an EQ to it.</li>
      <li><strong>MEOW</strong> stands for Measurement, Equalization &amp; Optimization Wizard. It plays a sweep through your headphones, records it with a microphone, and fits an EQ to that recording.</li>
    </ul>
    <p><strong>Why we compare them.</strong> Both finish with the same job as every other tool here: they take a measured curve and a target, then choose the filters. We ran that step from the app’s source code on the same curves, so both have a place in the <a href="#benchmark">main ranking</a>. We didn’t test MEOW’s microphone recording.</p>
    <p>We also ran both on {androidPairCount} headphone and IEM measurement–target pairs, including the 12,760 from PEQdB Studio.</p>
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
    <p><a href="#benchmark">See the benchmark results</a> · <a href="#benchmark-by-headphone">Find your headphones or IEMs</a> · <a href="#squig-live-vs-meow">What Squig Live and MEOW are</a> · <a href="#peqdb-optimizer">What the fitter names mean</a></p>

    <SectionHeading id="benchmark" title="Benchmark results" />
    <p>We compared {toolCount} AutoEQ tools on seven measurement–target pairs at 48 kHz, with four in-ear and three over-ear. All but one run in a browser. Loundess PEQ is an Android app, and its two fitters are <a href="#squig-live-vs-meow">Squig Live and MEOW</a>. Each ranking uses the same pairs at the selected filter limit. These scores compare Main EQ curve fitting. Paired Channel Match and how it shares a device’s filter budget require a separate test.</p>
    <ul>
      <li><strong>At 20 and 30 bands,</strong> YinYang All-Band Fit had the lowest median on all eight error measures.</li>
      <li><strong>At 10 and 15 bands,</strong> it had the lowest on seven. Other fitters came closer from 30 Hz to 6 kHz.</li>
      <li><strong>At 5 bands,</strong> it had the lowest on six, with YinYang Sequential Fit second on each. modernGraphTool Treble-safe had the lowest bass error by 0.007 dB, and four tools tied for the lowest from 30 Hz to 6 kHz. YinYang Preset Frequencies ranked 21st of 24 through 10 kHz, because its filter centers can’t move.</li>
    </ul>
    <p>Several fits used less peak boost at every band count. <a href="#eq-fitting-title">Choose a fit for your device</a>.</p>
    <EqFitterRankings />
    <p><a href="/eq-fitting/eq-fitter-web-scores.csv">Download per-case scores (CSV)</a></p>

    <SectionHeading id="catalog-results" title="Results across the headphone catalog" />
    <p>The catalog benchmark covers 20,365 measurement–target pairs: the original 7,605 plus 12,760 from <a href="https://peqdb.com/studio/">PEQdB Studio</a> that weren’t already in the catalog. PEQdB Studio doesn’t list the measurement rig, so those pairs use the Harman target for their headphone type. That compares the fitters fairly, but the target may not suit the rig.</p>
    <p>At 20 bands, 89 PEQdB Smoothed fits used a fallback, leaving 20,276 pairs for direct comparison. All-Band Fit had lower RMS error on every matched pair and equal or lower peak boost on 12,168 pairs (60%).</p>
    <p>At 5 bands, All-Band Fit had lower RMS error than Preset Frequencies on all but one pair, PEQdB Smoothed on 20,329 of 20,351, PEQdB Unsmoothed on 19,716 of 20,348 (97%) and Sequential Fit on 16,034 of 20,365 (79%). These counts leave out PEQdB fits that used a fallback.</p>
    <p><strong>When are more bands worth it?</strong> Going from 5 to 10 bands reduced All-Band Fit’s RMS by a median of 0.37 dB. Increasing it from 20 to 30 bands reduced RMS by a median of 0.024 dB. The reduction reached 0.15 dB in 558 of 20,365 cases (2.7%). Higher band limits take longer to generate. Use your device’s limit and check whether the extra filters correct features that repeat when you reseat your headphones.</p>
    <p><strong>How do other tools compare on more headphones?</strong> We ran 11 setups from eight other web tools on 600 randomly chosen PEQdB Studio measurements. At 5 bands, All-Band Fit had the lowest median on all eight error measures. At 10 bands, it had the lowest on six. modernGraphTool Treble-safe came closer in the bass and from 30 Hz to 6 kHz. Several setups used less peak boost than All-Band Fit.</p>
    <EqStudioSample />
    <details className="fitter-coverage catalog-case">
      <summary>Adaptive low-boost prototype results</summary>
      <p>The prototype estimates a boost target from each curve. We compared it with PEQdB Smoothed on 7,560 pairs from the original catalog, at 20 bands and 48 kHz. It hasn’t been run on the PEQdB Studio pairs.</p>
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
      <p>Settings and versions vary by tool. Identical scores share a rank. The original snapshot is from <time dateTime={snapshot.date}>{benchmarkDate.format(new Date(snapshot.date))}</time>. All-Band Fit was measured on <time dateTime={snapshot.jointFit.date}>{benchmarkDate.format(new Date(snapshot.jointFit.date))}</time>. MEOW and every 5-band result were added on <time dateTime={snapshot.fiveBand.date}>{benchmarkDate.format(new Date(snapshot.fiveBand.date))}</time>, using the same curves, scoring and saved copy of each tool. AutoEq.app fits on its own server, so its 5-band results came from the live site. The CSV records the date and active filter count for each fit.</p>
      <p><a href="/eq-fitting/eq-fitter-scores.csv">Original six-fitter scores (CSV)</a> · <a href={EQ_FITTER_CHART.path}>Original chart</a></p>
    </details>
  </section>;
}
