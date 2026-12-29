import { shareMetadata } from "@/lib/share-metadata";
import { LISTENING_METHODOLOGY_PATH } from "@/lib/share-pages.mjs";
import "../style.css";

export const metadata = shareMetadata(LISTENING_METHODOLOGY_PATH);

const sections = [
  ["listening-conditions", "Listening conditions"],
  ["personal-tournament", "Personal Listening and Tournament"],
  ["blind-research", "Ranked and Rapid Shootout"],
  ["open-comparison", "Open Comparison"],
  ["compare-eqs", "A/B EQs"],
  ["shareable-shootouts", "Shareable Shootouts"],
  ["research-rankings", "Research Rankings"],
  ["community-preferences", "Community Preferences"],
  ["personal-tuning", "Advanced Tuning"],
  ["fitting-and-measurements", "EQ fitting and measurements"],
  ["channel-matching", "Channel matching"],
  ["listening-pool", "Listening pool and music library"],
] as const;

export default function ListeningMethodologyPage() {
  return (
    <main className="terms-page listening-methodology">
      <article>
        <header>
          <h1>Listening and EQ Methodology</h1>
          <p>How YinYang EQ compares sounds, builds personal shortlists, and turns listening choices into results you can interpret.</p>
        </header>

        <nav className="guide-jump-links" aria-label="On this page">
          {sections.map(([id, title]) => <a key={id} href={`#${id}`}>{title}</a>)}
        </nav>

        <section>
          <h2 id="listening-conditions">Listening Conditions</h2>
          <p>
            Use the headphones or IEMs you selected and keep fit, seal and playback settings consistent. Turn off other
            EQ or sound presets unless they are part of the setup you intend to test. A rig measurement of the right
            model is an input to the fit. The response at your own ears also depends on how the headphones sit, how they
            seal and any device processing. <a href="https://aes.org/publications/elibrary/elibrary-page/?id=17242">
              Völk, headphone-response variability
            </a>
          </p>
          <p>
            A matched passage lets you judge the two sounds on the same musical material. Hidden names reduce identity
            cues, and shuffled sides reduce the influence of presentation order. Start at a comfortable level, practice
            if the controls are unfamiliar, and take regular breaks. A five-second requirement is a site rule for
            matched trials. Listen longer or replay if you need more time. <a href="https://www.itu.int/rec/R-REC-BS.1284">ITU-R
            BS.1284-2</a> · <a href="https://www.itu.int/rec/R-REC-BS.1116">ITU-R BS.1116-3</a>
          </p>
          <p>
            The players start at half volume. At full volume a song plays as loud as it can through your EQ without
            clipping. The site works that out from the song&apos;s measured peaks in ten frequency ranges and keeps
            about 1.5 dB free, so an EQ with a low preamp no longer has to sound quiet. In a comparison both sides get
            the same extra gain, after they are matched in loudness, so the match stays as it is. Files you open are
            measured on your device. None of this measures sound pressure at your ears. <a href="https://www.itu.int/rec/R-REC-BS.1770">ITU-R
            BS.1770</a> · <a href="https://tech.ebu.ch/publications/r128">EBU R 128</a>
          </p>
        </section>

        <section>
          <h2 id="personal-tournament">Personal Listening and Tournament</h2>
          <p>
            <a href="/listen?mode=personal">Personal Tournament</a> compares pairs from a pool of existing targets with
            names hidden. New runs introduce unheard targets against established contenders and mix in comparisons
            between contenders. Later rounds concentrate on promising targets while continuing to explore. Scores adjust
            for opponent strength. Repeated losses against different opponents can reduce how often a target appears or
            take it out of rotation. A tie counts as an answered comparison.
          </p>
          <p>
            With Loudness set to Loudest, the site works out how much each EQ changes the loudness of the song you hear,
            from the song&apos;s measured spectrum between 20 Hz and 16 kHz, and takes that change back so A and B are
            equally loud. It matches the whole song, so a short part can still differ. The LUFS settings and Off match
            the two sides at 250 to 2500 Hz only, as earlier versions of the site did.
          </p>
          <p>
            In free listening, play both sides before choosing. A matched-passage comparison requires five seconds of
            shared source audio. Finalist checks shuffle the sides and revisit leading pairs across distinct recording
            references. The Listening Pool groups known versions by song. Uploaded tracks are distinguished by file
            fingerprints, so two versions of one song can look like different recordings. Personal progress stays in
            your browser by default. Sync and optional research contributions have their own choices.
          </p>
          <p>
            Use the shortlist as a starting point for your own listening and EQ. Close preferences, changes between
            songs and cycles in pairwise choices can leave several contenders. The cited research examines how to choose
            pairs and how to look for an option that beats every other option. YinYang EQ&apos;s schedule, cutoffs and
            finalist rules are practical choices for this tool. <a href="https://proceedings.mlr.press/v38/jamieson15.html">
              Jamieson et al., Sparse Dueling Bandits
            </a> · <a href="https://proceedings.mlr.press/v161/haddenhorst21a.html">
              Haddenhorst et al., Testification of Condorcet Winners
            </a>
          </p>
        </section>

        <section>
          <h2 id="blind-research">Ranked and Rapid Shootout</h2>
          <p>
            In <a href="/listen?mode=blind">Ranked Blind Shootout</a>
            , the site assigns a target pair, shuffles the sides and uses the 20-band All-Band Fit for both targets from
            the same headphone measurement. If either target would need a large boost above 10 kHz, both sides limit it
            to the same level, so the comparison keeps its headroom. It measures the loudness of the selected passage
            after each EQ, adjusts A and B to the same level, and raises both together as far as the passage&apos;s
            peaks allow. Each eligible comparison requires at least five seconds heard on each side and at least
            five seconds of the same source passage heard on both. Seeking skips source time. You can choose A, B or no
            preference. Eligible results join earlier comparisons on the <a href="/shootout?tab=rankings">Target Leaderboard</a>
            , part of Leaderboards (research rankings).
          </p>
          <p>
            Rapid Shootout relaxes the matched-passage requirement for free listening. It matches A and B on the whole
            song instead of on a passage. Eligible Rapid comparisons appear in their own Free Listening ranking, which
            also holds earlier votes from when the two sides were matched at 250 to 2500 Hz only. A no-preference answer
            can mean you heard two different sounds and liked them about the same. The task measures a choice under
            these conditions. Controlled headphone preference studies have used blind comparisons of different target
            responses, with their own equipment and protocols. <a href="https://aes.org/publications/elibrary/elibrary-page/?id=16768">
              Olive, Welti and McMullin, headphone target preferences
            </a> · <a href="https://www.itu.int/rec/R-REC-BS.1284">ITU-R BS.1284-2</a>
          </p>
        </section>

        <section>
          <h2 id="open-comparison">Open Comparison</h2>
          <p>
            In <a href="/listen?mode=open">Open Comparison</a>
            , you choose two named targets and can see their curves. Use it to revisit a comparison, audition an
            imported target or hear how the pair changes when you select a measurement for a different headphone. Use
            the outcome as a sighted preference. Comparisons with private targets stay in the browser. Eligible choices
            involving approved targets may go to private research under the site&apos;s agreement. <a href="https://www.itu.int/rec/R-REC-BS.1284">
              ITU-R BS.1284-2, subjective listening methods
            </a> · <a href="/privacy">Privacy and participation</a>
          </p>
        </section>

        <section>
          <h2 id="compare-eqs">A/B EQs</h2>
          <p>
            <a href="/eq-compare">A/B EQs</a> switches between two saved or imported parametric presets on the same
            recording and playhead. You can use the original sound on a side, hide and shuffle the preset names, or
            reveal them for a sighted check. The loudness control estimates the filtered recording&apos;s integrated
            loudness, makes both sides equally loud and plays them as loud as the higher peak allows. You can also
            choose a fixed level or turn matching off. The two sides share the selected playback setup and available
            channel correction.
          </p>
          <p>
            This comparison runs in your browser. It does not submit a vote or enter the research rankings. It helps you
            decide which preset you prefer on that music and setup. <a href="https://www.itu.int/rec/R-REC-BS.1770">
              ITU-R BS.1770, programme loudness
            </a> · <a href="https://www.w3.org/TR/2021/REC-webaudio-20210617/">Web Audio API</a>
          </p>
        </section>

        <section>
          <h2 id="shareable-shootouts">Shareable Shootouts</h2>
          <p>
            A <a href="/share-shootout">Shareable Shootout</a> compares two to four creator-selected target shapes on a
            supplied signal or a local recording. The round order and sides are shuffled. Opening the curve view marks
            that run as sighted and excludes it from blind scores. A shootout&apos;s tally describes that link, its
            signals and the people who tried it. The site-wide Leaderboards (research rankings) use a separate set of
            comparisons. <a href="https://www.itu.int/rec/R-REC-BS.1284">
              ITU-R BS.1284-2, presentation and listening conditions
            </a>
          </p>
        </section>

        <section>
          <h2 id="research-rankings">Research Rankings</h2>
          <p>
            <a href="/shootout?tab=rankings">Research Rankings</a> summarize eligible comparisons. The target model uses
            a regularized Bradley–Terry score. It averages repeats within each participant group and target pair. Each
            group&apos;s total weight is split among its distinct pairs. A tie counts as half a preference.
            Identical-target checks remain diagnostic and carry no weight in other preferences.
          </p>
          <p>
            Published EQ preset rankings compare settings for the same headphone or IEM model. The model uses eligible
            pair outcomes, with one outcome per listener group for each pair. Choices from self-selected listeners,
            sparse or uneven comparisons, and differences in hearing, fit, music, and the EQ fitting method limit what
            either ranking can tell you. Displayed score ranges depend on the model and its assumptions. <a href="https://www.jstatsoft.org/article/view/v048i09">
              Turner and Firth, Bradley–Terry models
            </a> · <a href="/privacy">YinYang EQ privacy and participation</a>
          </p>
        </section>

        <section>
          <h2 id="community-preferences">Community Preferences</h2>
          <p>
            <a href="/community-preferences">Community Preferences</a> is an optional validation pilot. The reference
            checks use blocks of ten assigned comparisons with hidden targets and matched passages. Keep your selected
            setup fixed within the block. A skipped or missing answer makes the block incomplete for the primary
            complete-block estimate. The pilot&apos;s randomized reference comparisons give the project a way to check
            patterns found during adaptive Personal Listening.
          </p>
          <p>
            Public numerical results are withheld pending independent listener validation and privacy review. Fair
            presentation within a trial and randomized assignments describe how the checks are run. Participation
            remains voluntary, and the same conditions and selection limits still matter. <a href="https://www.itu.int/rec/R-REC-BS.1284">
              ITU-R BS.1284-2, subjective listening methods
            </a> · <a href="/community-preferences">Reference-check procedure and status</a>
          </p>
        </section>

        <section>
          <h2 id="personal-tuning">Advanced Tuning</h2>
          <p>
            In <a href="/preference-tuning">Advanced Tuning</a>
            , start with your headphones as they are, match a measurement to a target, or open a saved EQ. The sound
            control, drawn as a well or a plain wheel, moves bass, ear gain and treble together, up to 8 dB each way,
            with words marking what each direction sounds like. The marks for YinYang II, PEQdB Diamond and Harman sit
            where those three gains bring your starting sound closest to each target, from 20 Hz to 12 kHz. The page
            shows how close that gets. Choosing a target as your starting sound gives its full curve. The wheel is our
            own design. It builds on a <a href="https://pseeth.github.io/public/papers/seetharaman_pardo_audealize_jaes.pdf"
            >
              study of 432 sessions
            </a> in which people without audio training matched sounds more closely on a map of words than with
            equalizer sliders. In <a href="/preference-tuning/guided">Guided Personal EQ</a>
            , you set the overall sound, then bass, treble, ear gain and mids one at a time, with the same limits as
            Advanced Tuning: up to 8 dB each way for the overall sound, then 12 dB for bass and treble, 10 dB for ear
            gain and 6 dB for mids. The whole song plays, or the part you loop. Every setting plays as loud as the
            starting sound over what you hear, so a louder one has no advantage. You then do a blind run: each band
            again, with the directions hidden and shuffled. If your two runs agree within 1 dB, the blind one is kept.
            If not, you choose between them without knowing which is which. One run is kept exactly as you set it, never
            an average. This shows how closely you can repeat a setting. It does not show that other listeners would
            prefer it. Compare the sound on the same passage, then try a second song before you keep an EQ.
          </p>
          <p>
            Sharur’s <a href="https://peqdb.com/">PEQdB Personalized EQ</a> inspired the use of a listening map and band
            pads. YinYang uses its own controls and filter mapping. For research on listener adjustment, see <a href="https://aes.org/publications/elibrary/elibrary-page/?id=20620">
              Welti et al., headphone personalization methods
            </a> and <a href="https://aes.org/publications/elibrary/elibrary-page/?id=22928">Olive, in-ear target adjustment study</a>
            .
          </p>
        </section>

        <section>
          <h2 id="fitting-and-measurements">EQ Fitting and Measurements</h2>
          <p>
            The fitter computes filters from the difference between the selected measurement and the target. You can
            choose the site&apos;s own All-Band Fit, its Louder option, PEQdB Standard or PEQdB Precise. The <a href="/glossary/eq-fitting#peqdb-optimizer">EQ
            Fitter Benchmark</a> explains each one and the earlier fitters the site no longer offers. A smaller curve
            error means a closer fit on the supplied measurement. To judge which preset you prefer, compare the presets
            by ear on your setup. Match the measurement and target reference where practical, and check repeatability before
            fitting narrow features. <a href="/glossary/iem-measurement">IEM measurement guide</a> · <a href="/curve-credits">Target sources and credits</a>
          </p>
        </section>

        <section>
          <h2 id="channel-matching">Channel Matching</h2>
          <p>
            Automatic channel correction uses paired left and right responses to estimate a correction for differences
            between those measurements. A saved or imported correction can also be applied in supported tools. If the
            same correction is used for both comparison sides, it is part of the shared listening setup. Remeasure after
            reseating or reinserting before treating a narrow left/right difference as repeatable. <a href="/glossary/iem-measurement">
              IEM guide, measuring and checking both channels
            </a> · <a href="https://aes.org/publications/elibrary/elibrary-page/?id=17242">
              Völk, repeated placement and response differences
            </a>
          </p>
          <p>
            Judge the two jobs separately. Main EQ moves the shared response toward the target. Channel Match reduces
            the difference between the two sides. Report target error and residual left/right error separately, and show
            where in frequency each error remains. Use one common level offset when scoring a stereo pair so a real
            level difference stays visible.
          </p>
          <p>
            A large difference above 10 kHz can need so much headroom that the whole EQ plays quieter. When Main EQ and
            Channel Match are exported together and the match costs at least 1 dB, Recommended also tries a match that is
            eased up there. It is used if the EQ then plays at least 1 dB louder, the left/right error from 100 Hz to
            10 kHz grows by no more than 0.05 dB, and the wideband error by no more than 0.2 dB for each dB gained. A
            smaller gain counts when neither error grows. Measurements in this range depend most on how the headphone
            sat on the rig.
          </p>
          <p>
            Listeners can distinguish small left/right level changes, and sensitivity depends on the signal and
            frequency. A lab threshold for a tone does not establish a cutoff for an octave of headphone measurement
            error. Set aside fresh reseats to check whether a correction still helps, especially in the upper treble. To
            judge whether extra matching bands are worth using, compare level-matched presets with their identities
            hidden. <a href="https://pubmed.ncbi.nlm.nih.gov/3403800/">
              Yost and Dye, level differences with tones
            </a> · <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC8249038/">
              Brown and Tollin, sensitivity across frequency
            </a> · <a href="https://arxiv.org/abs/2004.06579">Denk and Kollmeier, variation across reinsertions</a>
          </p>
        </section>

        <section>
          <h2 id="listening-pool">Listening Pool and Music Library</h2>
          <p>
            The <a href="/music-library">Music Library</a> lists the recordings used by listening tools and can audition
            a saved EQ. Alternate mixes or masters can differ in balance, so use the same recording and passage when
            comparing two presets. Try other songs to see if your choice carries across music. Where a tool supports
            your own files, the audio plays from your device. <a href="https://www.itu.int/rec/R-REC-BS.1284">
              ITU-R BS.1284-2, programme material
            </a> · <a href="/privacy">Audio and optional music details</a>
          </p>
        </section>
      </article>
    </main>
  );
}
