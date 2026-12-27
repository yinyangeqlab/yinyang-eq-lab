import GuideTabs from "@/components/guide-tabs";
import { LOUDER_MEANING } from "@/lib/louder-mode";
import EqFitterRankings, { EqStudioSample } from "@/components/eq-fitter-rankings";
import EqCatalogBenchmark from "@/components/eq-catalog-benchmark";
import snapshot from "@/data/eq-fitter-rankings.json";
import androidCatalog from "@/data/squig-live-vs-meow.json";
import { FIT_BANDS, fitterNames } from "@/lib/fitter-settings";
import { MUSIC_RECORDINGS } from "@/lib/music-spectrum";

const benchmarkDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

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
    <h2 id="squig-live-vs-meow">Squig Live vs. MEOW</h2>
    <p>These are the two AutoEQ features in Loundess PEQ, an Android equalizer app.</p>
    <ul>
      <li><strong>Squig Live</strong> loads a published headphone measurement and fits an EQ to it.</li>
      <li><strong>MEOW</strong> (Measurement, Equalization &amp; Optimization Wizard) plays a sweep through your headphones, records it with a microphone, and fits an EQ to that recording.</li>
    </ul>
    <p>Both finish the way every other tool here does: they take a measured curve and a target, then choose the filters. We ran that step from the app’s source code, so both appear in the ranking. We didn’t test MEOW’s microphone recording.</p>
    <p>We also ran both on {androidPairCount} catalog measurements. <strong>MEOW had the lower median error across the full range, and Squig Live had the lower one from 30 Hz to 6 kHz.</strong> That held at every band limit. By default, each app feature fits the range it did better in.</p>
    <div className="android-catalog-scores catalog-case">
      {androidScoringWindows.map(({ key, label }) => <table className="fitter-score-table" key={key}>
        <caption>Median RMS from {label}, in dB</caption>
        <thead><tr><th scope="col">Bands</th><th scope="col">Squig Live</th><th scope="col">MEOW</th></tr></thead>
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
    <details className="fitter-coverage">
      <summary>How we scored Squig Live and MEOW</summary>
      <ul>
        <li>We scored every fit at 48 kHz and lined up the overall level separately for each range.</li>
        <li>At 20 bands, MEOW came closer on {fullRangeWins.toLocaleString("en-US")} measurements ({androidWinPercent(fullRangeWins)}%) across the full range. Squig Live came closer on {narrowRangeWins.toLocaleString("en-US")} ({androidWinPercent(narrowRangeWins)}%) from 30 Hz to 6 kHz.</li>
        <li>At that limit, the median fit used {androidMidCap.median_active_filters.squig} filters in Squig Live and {androidMidCap.median_active_filters.meow} in MEOW.</li>
        <li>Neither returned any filters for 1,997 measurements, and Squig Live returned none for 2,979 in all. These count with their error before EQ. We didn’t test whether the app does the same.</li>
      </ul>
    </details>
  </>;
}

const files = [
  ["/eq-fitting/eq-fitter-web-scores.csv", "Benchmark scores for every measurement"],
  ["/eq-fitting/squig-live-vs-meow-scores.csv", `Squig Live and MEOW on ${androidPairCount} measurements`],
  ["/eq-fitting/eq-fitter-scores.csv", "Original six-fitter scores"],
] as const;
const sources = [
  ["https://peqdb.com/studio/", "PEQdB Studio", "peqdb.com"],
  ["https://github.com/peqdb/autoeq-c", "PEQdB fitter source code", "github.com"],
  ["https://github.com/evoeram/Loundess-PEQ-RootlessJamesDSP/tree/a89c5a6f37536613febe9e04873617235e205109", "Squig Live and MEOW source code", "github.com"],
  ["https://webstore.iec.ch/en/publication/1445", "IEC 60318-4, the 711 coupler standard", "iec.ch"],
] as const;

const ranking = <>
  <ul>
    <li><strong>YinYang All-Band Fit came closest at every band limit,</strong> up to 10&nbsp;kHz and up to 20&nbsp;kHz.</li>
    <li><strong>Other tools came closer from 30 Hz to 6 kHz</strong> at 5, 10 and 15 bands, and one was closer in the bass at 5.</li>
    <li><strong>Some fits use less peak boost</strong> than All-Band Fit at every band limit.</li>
    <li><strong>A close fit doesn’t play louder.</strong> With 10 bands, and a preamp that makes room for its boosts, All-Band Fit makes typical music about 6&nbsp;dB quieter on these seven measurements. Most other tools are within 1&nbsp;dB of that. On the 600 PEQdB Studio measurements it’s about 8&nbsp;dB, the third quietest of the 15 setups.</li>
    <li><strong>{fitterNames.louder} played loudest at every band limit.</strong> It holds back the highest boosts, so with 10 bands typical music gets about 3&nbsp;dB quieter instead of 6. It follows the target less closely, with a median RMS to 20&nbsp;kHz of 0.68&nbsp;dB instead of 0.19.</li>
    <li><strong>These scores are for the full range.</strong> On this site, All-Band Fit switches to a headroom mode when a target needs a large boost above 10&nbsp;kHz. It limits that boost, so it follows the target less closely there and plays louder.</li>
  </ul>
  <EqFitterRankings />

  <h2 id="frequency-ranges">How to Read the Scores</h2>
  <p>Scores are in dB. For every RMS and error score, lower is closer to the target. Every score comes from the same filters, checked over a different range.</p>
  <ul>
    <li><strong>RMS</strong> is the typical distance from the target. We line up the overall level first and count every octave equally.</li>
    <li><strong>RMS to 10 kHz</strong> leaves out the upper treble, where peaks and dips shift with fit and placement. <strong>RMS to 20 kHz</strong> includes it.</li>
    <li><strong>95th percentile error</strong> and <strong>worst error</strong> show the biggest misses. If only the worst error is high, the miss is isolated.</li>
    <li><strong>Peak boost</strong> is the largest gain the filters add together. It depends on the overall level each tool saves, so compare Loudness to see which fit plays louder.</li>
    <li><strong>Loudness</strong> is how much quieter typical music gets when the EQ is set as loud as it can go without its boosts clipping. Closer to 0 plays louder. Boost below 20&nbsp;Hz counts too, because it still clips. It’s an estimate from the average spectrum of {MUSIC_RECORDINGS} recordings on this site, and it isn’t part of the ranking.</li>
  </ul>
  <p>A score shows how well the EQ fits one measurement. It can’t tell you which EQ you’ll prefer. Channel Match isn’t part of these scores.</p>
</>;

const headphones = <>
  <p>See how All-Band Fit and YinYang-tuned PEQdB scored on your headphones or IEMs. Each measurement uses one target, chosen for its source, rig or headphone type.</p>
  <EqCatalogBenchmark />
</>;

const whichFit = <>
  <ul>
    <li><strong>Start with Best fit.</strong> It has the lowest error within the band limit you set in Advanced Tuning.</li>
    <li><strong>Choose Louder if playback is too quiet.</strong> On 1,200 other headphone and IEM measurements, it typically played about 3&nbsp;dB louder than All-Band Fit and never quieter. For about 1 in 100, it couldn’t gain at least half a decibel, so it kept the All-Band Fit.</li>
    <li><strong>Try the fit that needs the least headroom</strong>, under All fits, if a big bass boost sounds strained. A +6 dB peak needs about −6 dB of preamp.</li>
    <li><strong>Look at the graph.</strong> A higher score can come from one sharp treble peak. Before you correct a peak like that, reseat the earphone and check that it’s still in the same place.</li>
    <li id="listening-preference"><strong>Compare at the same volume.</strong> If two fits sound the same to you, use Best fit.</li>
    <li><strong>On a Qudelix 5K Plus,</strong> Main EQ and Channel Match share one set of filters.</li>
  </ul>
  <div className="fitter-actions">
    <a className="yy-button" href="/preference-tuning">Open Advanced Tuning</a>
    <a className="yy-button" data-weight="quiet" href="/glossary/methodology#channel-matching">Check channel matching</a>
  </div>

  <h2 id="peqdb-optimizer">What the Fitter Names Mean</h2>
  <ul>
    <li><strong>{fitterNames.joint}</strong> adjusts every filter’s frequency, gain and width together. Older results call it Joint Fit.</li>
    <li><strong>{fitterNames.louder}</strong> {LOUDER_MEANING}</li>
    <li><strong>{fitterNames["peqdb-standard"]}</strong> and <strong>{fitterNames["peqdb-precise"]}</strong> run PEQdB’s fitter with its own published settings. Standard softens narrow peaks and dips for your headphone type first. Precise fits the detailed measurement. This site added both after these benchmarks.</li>
    <li><strong>YinYang-tuned PEQdB</strong> is PEQdB’s open-source fitter run with settings we chose. PEQdB made the fitter, but these two setups are ours, so their scores don’t represent PEQdB Studio. The CSV files list them as YinYang PEQdB Unsmoothed and YinYang PEQdB Smoothed.</li>
    <li><strong>{fitterNames.peqdb}</strong> fits the detailed measurement and keeps the overall level fixed for listening tests. Try it when narrow peaks and dips show up in the same place every time you measure.</li>
    <li><strong>{fitterNames["peqdb-smoothed"]}</strong> softens narrow peaks and dips before fitting. Try it when those features move between measurements. In 14 comparisons, smoothing used less peak boost in 13 and left more error in all 14.</li>
    <li><strong>{fitterNames.standard}</strong> and <strong>{fitterNames.precise}</strong> are earlier YinYang fitters this site no longer offers, because All-Band Fit usually came closer to the target. EQs you saved with them still work. The CSV files list them as YinYang Fixed Bands and YinYang Movable Bands.</li>
  </ul>
  <details className="fitter-coverage">
    <summary>When each result was measured</summary>
    <ul>
      <li>The original results are from <time dateTime={snapshot.date}>{benchmarkDate.format(new Date(snapshot.date))}</time>, and both All-Band Fits from <time dateTime={snapshot.jointFit.date}>{benchmarkDate.format(new Date(snapshot.jointFit.date))}</time>.</li>
      <li>MEOW and the other 5-band results were added on <time dateTime={snapshot.fiveBand.date}>{benchmarkDate.format(new Date(snapshot.fiveBand.date))}</time>, using the same curves, scoring and saved copy of each tool. AutoEq.app fits on its own server, so its 5-band results came from the live site.</li>
      <li>Every fit was scored at 48 kHz. Settings and versions vary by tool. The CSV records the date and active filter count for each fit.</li>
    </ul>
  </details>
</>;

const data = <>
  <h2 id="catalog-results">Full Catalog Results</h2>
  <p>We ran All-Band Fit and YinYang-tuned PEQdB on 20,365 headphone and IEM measurements. PEQdB Studio supplied 12,760 of them.</p>
  <table className="fitter-score-table fitter-wins-table">
    <caption>How often All-Band Fit came closer to the target</caption>
    <thead><tr><th scope="col">Compared with</th><th scope="col">Bands</th><th scope="col">All-Band Fit closer</th></tr></thead>
    <tbody>
      <tr><th scope="row">{fitterNames["peqdb-smoothed"]}</th><td>5</td><td>20,329 of 20,351</td></tr>
      <tr><th scope="row">{fitterNames.peqdb}</th><td>5</td><td>19,716 of 20,348</td></tr>
      <tr><th scope="row">{fitterNames["peqdb-smoothed"]}</th><td>20</td><td>20,276 of 20,276</td></tr>
    </tbody>
  </table>
  <p>At 20 bands, All-Band Fit needed no more peak boost than smoothed YinYang-tuned PEQdB on 12,168 measurements (60%).</p>
  <h3>Are More Bands Worth It?</h3>
  <p>Up to a point. Going from 5 to 10 bands reduced All-Band Fit’s error by a median of 0.37 dB. Going from 20 to 30 bands reduced it by a median of 0.024 dB, and by 0.15 dB or more in only 558 of 20,365 cases (2.7%). Higher limits also take longer to generate.</p>
  <h3>How Do Other Tools Do on More Headphones?</h3>
  <p>We ran 11 setups from eight other web tools on 600 randomly chosen PEQdB Studio measurements.</p>
  <ul>
    <li><strong>At 5 bands,</strong> All-Band Fit had the lowest median on all eight error measures.</li>
    <li><strong>At 10 bands,</strong> it had the lowest on six. modernGraphTool Treble-safe came closer in the bass and from 30 Hz to 6 kHz.</li>
    <li><strong>Several setups used less peak boost</strong> than All-Band Fit.</li>
    <li><strong>{fitterNames.louder} was the loudest</strong> at both limits. At 10 bands it makes typical music about 4.3&nbsp;dB quieter. The next loudest, Tryptify Shelf ends, makes it about 5.9&nbsp;dB quieter.</li>
  </ul>
  <EqStudioSample />
  <details className="fitter-coverage">
    <summary>How we chose the targets and counted the results</summary>
    <ul>
      <li>PEQdB Studio doesn’t list the measurement rig, so those measurements use the Harman target for their headphone type. That compares the fitters fairly, but the target may not suit the rig.</li>
      <li>We left out cases where PEQdB’s fitter couldn’t fit the curve and a backup was used. At 20 bands that was 89 smoothed fits.</li>
      <li>All-Band Fit’s catalog scores are from its first version, which could turn music down more than the EQ needed. The current version wins that volume back. On 600 of these measurements at 20 bands, it changed 91 EQs and added at most 0.03&nbsp;dB of error.</li>
    </ul>
  </details>
  <details className="fitter-coverage catalog-case">
    <summary>Adaptive low-boost prototype results</summary>
    <p>This prototype sets a boost goal from each curve. We compared it with smoothed YinYang-tuned PEQdB on 7,560 measurements from the original catalog, at 20 bands and 48 kHz. It hasn’t been run on the PEQdB Studio measurements.</p>
    <table className="fitter-score-table">
      <caption>Median scores in dB. Level-matched peak includes the gain needed to align the fitted curve with its target.</caption>
      <thead><tr><th scope="col">Fitter</th><th scope="col">RMS error</th><th scope="col">Level-matched peak</th></tr></thead>
      <tbody>
        <tr><th scope="row">Adaptive All-Band Fit (prototype)</th><td>1.36</td><td>3.34</td></tr>
        <tr><th scope="row">{fitterNames["peqdb-smoothed"]}</th><td>1.74</td><td>6.70</td></tr>
      </tbody>
    </table>
    <p>The prototype matched or beat smoothed YinYang-tuned PEQdB on RMS error, peak boost and level-matched peak for 4,856 measurements (64%).</p>
  </details>

  <AndroidCatalogComparison />

  <h2 id="downloads">Downloads and Sources</h2>
  <div className="fitter-rows">
    {files.map(([href, title]) => <a key={href} className="yy-row" href={href} download><span>{title}</span><span className="yy-row-end">CSV</span></a>)}
    {sources.map(([href, title, site]) => <a key={href} className="yy-row" href={href}><span>{title}</span><span className="yy-row-end">{site}</span></a>)}
  </div>
  <p>The 711 standard covers 100 Hz to 10 kHz. To check an EQ on that coupler, sweep with EQ off and on before you move the earphone, then repeat after a few reseats.</p>
</>;

// The ids are the page's earlier section links, which other pages and shared links still use.
const tabs = [
  { id: "benchmark", label: "Ranking", title: "Benchmark Results", content: ranking },
  { id: "benchmark-by-headphone", label: "Headphones", title: "Find Your Headphones", content: headphones },
  { id: "eq-fitting-title", label: "Which Fit", title: "Which Fit Should I Use?", content: whichFit },
  { id: "benchmark-data", label: "Data", title: "All Results and Downloads", content: data },
];

export default function EqFittingGuide() {
  return <div id="eq-fitting" className="eq-fitting-guide"><GuideTabs label="Benchmark sections" tabs={tabs} /></div>;
}
