/* eslint-disable @next/next/no-img-element -- These pre-sized guide assets link to their full-resolution originals. */
import { shareMetadata } from "@/lib/share-metadata";
import "../style.css";
import "./guide.css";
import guideRevisions from "./guide-revisions.json";

export const metadata = shareMetadata("/glossary/iem-measurement");

const currentRevision = guideRevisions[0];
const revisionSuffix = String(currentRevision.number).padStart(2, "0");
const technicalGuideFilename = `yinyang-eq-iem-711-measurement-guide-r${revisionSuffix}.pdf`;
const technicalGuidePdf = `/guides/iem-measurement/${technicalGuideFilename}`;
const benchChecklistPdf = "/guides/iem-measurement/yinyang-eq-iem-711-bench-checklist-r01.pdf";

function technicalGuideSection(section: keyof typeof currentRevision.pages) {
  return `${technicalGuidePdf}#page=${currentRevision.pages[section]}`;
}

export default function IemMeasurementGuidePage() {
  return (
    <main className="terms-page iem-measurement-guide">
      <article>
        <header>
          <h1>Your First IEM Measurement with a 711 Coupler</h1>
          <p className="iem-guide-deck">
            Ever switch earphones halfway through a song and wonder what happened to the singer’s voice? You can hear
            every breath, but the warmth is gone. Then the chorus hits and the bass guitar and kick drum blur into one
            low rumble.
          </p>
          <p className="iem-guide-intro">
            Or maybe you can hear the guitar just fine, but you can’t quite point to where it’s playing. Why does the
            same recording sound so different from one pair to the next?
          </p>
        </header>
        <p className="iem-guide-intro">
          It often comes down to <strong>tuning</strong>
          . Every pair of earphones has its own balance of bass, midrange and treble.
        </p>
        <p>
          You can change that balance with <strong>equalization (EQ)</strong>
          . If the singer’s voice sounds thin, for example, turning up the lower midrange a little can bring back some of that warmth.
        </p>
        <h2 id="iem-and-coupler">What’s an IEM, and how do you measure it?</h2>
        <p>
          An <strong>in-ear monitor (IEM)</strong> is an earphone with a tip that seals inside your ear canal. To
          measure it, you fit the tip into a <strong>711 coupler</strong>
          , a small device that simulates a sealed ear canal.
        </p>
        <p>
          A free program called <a href="https://www.roomeqwizard.com/">Room EQ Wizard (REW)</a> plays a <strong>sweep</strong>
          , a tone that rises from low to high. A microphone in the coupler records it. You’ll get a graph for each
          earphone, then repeat the test to see which differences persist when you change the fit.
        </p>
        <p className="iem-guide-intro">
          <strong>Keep both earpieces out of your ears while playing test tones.</strong> Start with the volume low.
          Lower it again before you return to music.
        </p>
        <nav className="iem-guide-contents" aria-labelledby="iem-guide-toc">
          <h2 id="iem-guide-toc">Table of contents</h2>
          <div className="iem-guide-contents-groups">
            <div><h3>Take your first measurement</h3>
              <p><a href="#know-what-you-are-measuring">How to read your first graph</a></p>
              <p><a href="#stock-sound">Stock sound and what EQ can change</a></p>
              <p><a href="#bench-gear">Gear we use and recommend</a></p>
              <ol>
                <li><a href="#check-the-playback-and-recording-connections">Connect the IEM and coupler</a></li>
                <li><a href="#mount-the-iem-gently">Mount the earpiece</a></li>
                <li><a href="#set-up-room-eq-wizard">Set up REW and take a first sweep</a></li>
                <li><a href="#measure-both-sides-and-repeat-the-fit">Measure both sides and repeat the fit</a></li>
                <li><a href="#save-and-export-your-measurements">Save your first pair</a></li>
              </ol>
            </div>
            <div><h3>Fix a problem</h3>
              <ul>
                <li><a href="#rew-graph-limits">Fit the response to the graph in REW</a></li>
                <li><a href="#isolate-a-measurement-difference">Trace a measurement problem</a></li>
                <li><a href="#iem-polarity">Check left and right polarity in REW</a></li>
                <li><a href="#correct-polarity">Correct a reversal during playback</a></li>
                <li><a href="#android-polarity">Use polarity controls on Android</a></li>
                <li><a href="#common-measurement-mistakes">Common measurement mistakes</a></li>
              </ul>
            </div>
            <div><h3>Compare measurements or adjust the sound</h3>
              <ul>
                <li><a href="#compare-your-sweep-to-a-known-measurement">Compare your sweep to a known measurement</a></li>
                <li><a href="#fit-resonance">Understand the resonance near 8 kHz</a></li>
                <li><a href="#rule-out-fit-problems-before-eq">Rule out fit problems before EQ</a></li>
                <li><a href="#make-an-eq-from-your-measurements-optional">Try EQ by ear without a measurement</a></li>
                <li><a href="#eq-from-a-measurement">Choose a target and load your measurements</a></li>
                <li><a href="#generate-target-eq">Generate target EQ</a></li>
                <li><a href="#optional-channel-match">Match left and right (optional)</a></li>
                <li><a href="#check-the-eq-with-a-new-sweep">Check the EQ with a new sweep</a></li>
              </ul>
            </div>
            <div><h3>Bench reference</h3>
              <ul>
                <li id="iem-guide-handbook-intro"><a href={technicalGuidePdf}>711 Coupler Technical Guide (PDF)</a></li>
                <li><a href="#bench-checklist">Bench checklist</a></li>
                <li><a href="#find-answers-by-question">Find answers by question</a></li>
              </ul>
            </div>
          </div>
        </nav>
        <h2 id="know-what-you-are-measuring">How to read your first graph</h2>
        <p>
          Here’s what happened when we fitted the same earphone a little deeper. To read your first graph, follow the
          lines from left to right. Low sounds like the thump of a kick drum are on the left. High sounds like the
          shimmer of a cymbal are on the right. A higher line means the microphone picked up a stronger sound at that
          pitch.
        </p>
        <p>
          The numbers along the bottom show frequency in hertz (Hz). One kilohertz (kHz) is 1,000 Hz. The numbers up the
          side show the sound level in decibels (dB). This kind of graph shows the earphone’s <strong>frequency response</strong>
          . Each line is a <strong>trace</strong>
          .
        </p>
        <figure className="iem-guide-figure" id="figure-17">
          <a href="/guides/iem-measurement/figure-17.jpg" aria-label="Open the full-size insertion depth comparison">
            <img
              src="/guides/iem-measurement/figure-17.jpg"
              width={2080}
              height={760}
              alt="Overlay of the same left AKG earpiece at two insertion depths. The bass curves mostly overlap, while the marked treble peak moves from 7.7 to 9.2 kHz."
              decoding="async"
            />
          </a>
          <figcaption>
            Both measurements used the same left AKG EO-IG955 earphone and large ET100AB tip. The dashed line shows the
            shallower fit and the solid line shows the deeper fit. We lined them up at 1 kHz to compare their shapes.
          </figcaption>
        </figure>
        <p>
          The lines nearly overlap on the left, where the bass is. On the right, look at the two marked dots. Fitting
          the same earphone a little deeper moved a peak in the high notes, or <strong>treble</strong>
          , from 7.7 to 9.2 kHz.
        </p>
        <h3 id="stock-sound">What is a stock sound signature?</h3>
        <p>
          Think about the kick drum, the singer and the cymbals in a song you know. How much weight does the drum have?
          Does the voice stand out? Do the cymbals shimmer or sting? That balance of bass, midrange and treble is the
          earphone’s <strong>sound signature</strong>
          .
        </p>
        <p>
          <strong>Stock</strong> means how your pair sounds before you add EQ. If the earphones have built-in sound
          modes, start with the factory default. Write down the mode and ear tips you used so you can get back to the
          same starting point.
        </p>
        <h3>What can EQ improve?</h3>
        <p>
          Turning up the volume makes the whole song louder. An <strong>equalizer</strong> lets you change the balance.
          Each adjustment is a <strong>filter</strong>
          . A saved set of adjustments is a <strong>preset</strong>
          .
        </p>
        <p>
          Start with something you hear across several familiar songs. Check the seal first, especially if the bass
          comes and goes when you move an earpiece.
        </p>
        <ul>
          <li>
            <strong>The music sounds muddy.</strong> You feel the beat, but it’s hard to follow the individual notes of
            the bass guitar under the drum. Try a small cut in the upper bass or lower midrange. Can you hear where one
            note ends and the next begins?
          </li>
          <li>
            <strong>Voices sound thin.</strong> The words are clear, but a familiar voice has lost its fullness,
            especially on held vowels. Try adding a little lower midrange. Listen for the point where the voice fills
            out but the guitar still sounds distinct.
          </li>
          <li>
            <strong>Every “s” sounds sharp.</strong> Reducing some treble can soften consonants. Check whether cymbals
            lose too much sparkle.
          </li>
        </ul>
        <p>
          EQ affects everything in the same frequency range. The same cut that clears up a busy chorus can leave the
          singer sounding thin in a quiet verse. <a href="#make-an-eq-from-your-measurements-optional">
            Try that trade-off with one slider
          </a>
          .
        </p>
        <p>
          We’d leave the peak in the graph above alone. A narrow cut at 7.7 kHz would miss it once the fit moves it to
          9.2 kHz. If you like the stock sound, you can stop after checking the fit and comparing the two sides.
        </p>
        <h3 id="eq-and-imaging">Can EQ make instruments easier to pinpoint?</h3>
        <p>
          Imagine a guitar just to the left of the singer. Can you follow its melody? That’s one way to judge <strong>separation</strong>
          . Can you point to a steady spot where the guitar seems to be playing? That’s <strong>imaging</strong>
          .
        </p>
        <p>
          Changing the frequency response can make a guitar’s first pluck easier to hear. Sometimes that makes its
          position clearer too. Your ears also use tiny differences in timing and level between the two sides. EQ can’t
          put the guitar in a specific spot if the recording spreads it across both sides.
        </p>
        <p>
          <strong>What if the singer won’t stay in the middle?</strong> Play a <strong>mono</strong> speech recording,
          one that sends the same voice to both ears. Check that your device’s balance is centered, then refit both
          tips. Does the voice still pull to one side, perhaps only on certain sounds?
        </p>
        <p>
          If <a href="#measure-both-sides-and-repeat-the-fit">repeated measurements</a> show one earphone plays those
          frequencies louder, <a href="#optional-channel-match">separate EQ for each side</a> can help center the voice.
          The same EQ on both sides leaves that difference in place. If the voice sounds spread out even in mono, <a href="#iem-polarity">check
          polarity</a> before changing any settings.
        </p>
        <details className="iem-guide-eq-note">
          <summary>Does a flat line mean the EQ is off?</summary>
          <p>
            Check what the graph shows. On an <strong>EQ gain</strong> graph, a line at 0 dB means the filters leave the
            level unchanged. A <strong>raw response</strong> shows what the coupler recorded, so you’ll usually see
            hills and valleys even with EQ off.
          </p>
          <p>
            A <strong>target</strong> is a reference curve for a sound balance you want to try. A <strong>compensated
            response</strong> shows the measured level minus the chosen reference at each frequency. Here, 0 dB means
            the measurement matches that reference. Check which target and coupler the graph uses before comparing it
            with yours.
          </p>
        </details>
        <h3>What the coupler can tell you</h3>
        <p>
          The coupler and holder together are the <strong>fixture</strong>
          . Your <strong>rig</strong> includes the fixture, cables, audio devices, computer and software.
        </p>
        <p>
          The name “711” comes from an older standard, IEC 60711. Its successor, IEC 60318-4, specifies ear simulation
          from 100 Hz to 10 kHz. A “711” label alone doesn’t tell you whether an individual coupler meets that standard.
        </p>
        <p>
          Your ears and the coupler have different shapes. Compare changes on the same rig, take extra care with narrow
          peaks around <strong>8–10 kHz</strong> and treat results above <strong>10 kHz</strong> as approximate.
        </p>
        <p className="iem-guide-intro-sources">
          <a href={"https://webstore.iec.ch/en/publication/1445"}>
            {"IEC 60318-4 standard"}
          </a> · <a href={"https://www.jstage.jst.go.jp/article/jasj/66/2/66_KJ00006063975/_pdf/-char/ja"}>
            {"Hirahara et al. (2010), 711 and real-ear measurements"}
          </a>
        </p>
        <h2 id="bench-gear">Gear we use and recommend</h2>
        <p>
          This is the setup behind the examples. Use equivalent gear if it passes the same checks. An audio interface
          with a compatible headphone output and microphone input can replace the dongle and splitter.
        </p>
        <ul className="iem-guide-gear">
          <li>
            <strong>711-style coupler and microphone.</strong> We used the pictured Type E610A, shown in Figure 01 on
            page 3 of the technical guide. After alignment at 1 kHz, our AKG sweeps broadly agreed with the published
            PEQdB Studio reference through the bass and midrange. <a href="#figure-16">See Plot A.</a> Check your own
            unit with a known reference earphone.
          </li>
          <li>
            <strong>
              <a href="https://www.apple.com/shop/product/mw2q3am/a/usb-c-to-35-mm-headphone-jack-adapter">
                Apple USB-C to 3.5 mm Headphone Jack Adapter
              </a>
              .
            </strong> Our starting choice for this setup. Its DAC, or digital-to-analog converter, turns the computer’s
            test signal into audio that drives the IEM. With the compatible splitter below, the adapter also records the
            coupler microphone on our bench. Verify both paths on yours.
          </li>
          <li>
            <strong>3.5 mm headset splitter.</strong> We used the <a href="https://www.amazon.com/dp/B01I3A47I4">
              KINGTOP 3.5 mm headset splitter
            </a> on this bench. A similar splitter works if it has a CTIA four-contact (TRRS) plug and separate
            headphone and microphone sockets. Check that the mic and ground contacts match your adapter and that the
            input supplies the voltage your coupler mic needs.
          </li>
          <li>
            <strong>
              <a href="https://www.qudelix.com/products/qudelix-5k">Qudelix-5K (optional)</a>
              .
            </strong> For separate playback, plug the IEM into the 5K’s 3.5 mm headphone jack. Keep the coupler mic
            plugged into the MIC jack on the Apple adapter’s headset splitter. In REW, use the 5K over USB for playback
            and the Apple adapter for input. Another verified mic input works too. Turn off the 5K’s EQ and effects for
            baseline sweeps.
          </li>
          <li>
            <strong>
              <a href="https://capraaudio.com/products/iec-711-iem-holder">Capra Audio IEC 711 IEM Holder or padded support</a>
              .
            </strong> The holder steadies the earpiece while it seals. Our makeshift setup uses a padded case to support
            the earpiece and a pillow under the coupler to absorb vibrations. Either way, check that the response
            repeats after reinserting.
          </li>
          <li>
            <strong>
              <a href="https://www.roomeqwizard.com/">Computer with REW, a wired IEM and tips that seal</a>
              .
            </strong> REW plays and records the test. The AKG EO-IG955 and Simgot EM6L are the guide’s examples. Start
            with a familiar earpiece and the same tip model and size for left and right.
          </li>
        </ul>
        <p>
          <strong>Microphone power.</strong> If the coupler mic needs low-voltage plug-in power, use a mic input that
          supplies the required voltage. To use a 48 V phantom-powered input, connect through a converter designed to
          supply the plug-in power the mic needs. <a href="https://help.rode.com/hc/en-us/articles/7878162353039-Why-Do-Certain-Microphones-Require-Plug-in-Power"
          >
            RØDE on microphone power
          </a>
        </p>
        <h3>Check the gear you already have</h3>
        <p>
          Use a headphone output that gives a clean, stable sweep at a reasonable volume. Start low, turn off EQ and
          sound effects, and check that the coupler mic receives a clear signal with room before clipping. If the sound
          balance changes when you swap outputs, repeat the test with a verified output while leaving the earpiece and
          mic setup in place.
        </p>
        <p>
          First confirm your sweeps repeat after reinserting. Compare the same earpiece on a known-good 711 setup if you
          can. Otherwise use a published raw measurement of the same model and version, with a similar tip, seal and
          depth. Look for broad agreement through the bass and midrange. This checks that the setup is useful for
          comparisons. Calibration for absolute sound level and testing for IEC conformity are separate checks. <a href="#compare-your-sweep-to-a-known-measurement">
            See the reference comparison.
          </a>
        </p>
        <h2 id="check-the-playback-and-recording-connections">1. Connect the IEM and coupler</h2>
        <p>
          If your audio interface has separate headphone and compatible mic sockets, plug each cable directly into its
          socket. For a single headset jack, follow the Apple USB-C adapter example below.
        </p>
        <ol>
          <li>
            Turn the volume down. Check that the headset splitter matches the adapter. A headphone splitter with two
            listening sockets won’t work.
          </li>
          <li>
            Check the mic’s <strong>bias</strong> requirement, the small voltage some microphones need from the input.
            Connect the headset splitter to the adapter and the adapter to the computer.
          </li>
          <li>Plug the IEM into the headphone socket and the coupler cable into the microphone socket. Seat each plug fully.</li>
          <li>Find the playback and recording devices in your computer’s sound settings. You’ll select those same devices in REW.</li>
        </ol>
        <div className="iem-guide-signal" aria-label="Playback and recording paths">
          <p><strong>Playback</strong> <span>REW → headphone output → earpiece</span></p>
          <p><strong>Recording</strong> <span>Coupler microphone → microphone input → REW</span></p>
        </div>
        <p>
          If you need to trace the cables or check whether your microphone input supplies power, see the <a href={technicalGuideSection("connections")}>
            wiring checklist in the technical PDF
          </a>
          .
        </p>
        <h2 id="mount-the-iem-gently">2. Mount the earpiece</h2>
        <p>
          Every sweep and level check happens with the earphone mounted in the coupler, never in your ears. A setup
          mistake can make the test tone very loud.
        </p>
        <p>
          The <strong>ear tip</strong> is the removable piece over the earphone&#x27;s sound outlet. Seat it so it
          closes off the coupler opening. This is the <strong>seal</strong>
          , and a tiny gap lets bass escape.
        </p>
        <p>
          A soft silicone tip like the SpinFit W1 can fold if you push too hard. If the rim creases or the tip tilts,
          take it out and try again with lighter pressure.
        </p>
        <p>
          Figure 02 shows Capra Audio&#x27;s 3D-printed holder. The slide steadies the earphone, the cotton pad protects
          its shell, and the knob locks the slide in place.
        </p>
        <figure className="iem-guide-figure" id="figure-02">
          <a href="/guides/iem-measurement/figure-02.webp" aria-label="Open full-size Figure 02">
            <img
              src="/guides/iem-measurement/figure-02.webp"
              width={1536}
              height={1045}
              alt="Capra Audio holder and padded slider"
              loading="lazy"
              decoding="async"
            />
          </a>
          <figcaption>
            <strong>Figure 02 · Capra Audio holder and padded slider</strong>
            <span>Bring the taped cotton gently against the earpiece to steady it. Keep the tip bore and the IEM vents clear.</span>
            <ol className="iem-guide-callouts" aria-label="Image callout notes">
              <li>Coupler body.</li>
              <li>IEM shell and cotton-padded contact point.</li>
              <li>Locking knob for the sliding support.</li>
            </ol>
          </figcaption>
        </figure>
        <ol>
          <li>Slide the padded support until it touches the shell lightly, then lock the knob.</li>
          <li>Keep small air holes on the shell, called vents, uncovered.</li>
          <li>Keep the tip’s center opening clear.</li>
          <li>Leave slack in the cable so it can&#x27;t pull on the earphone.</li>
          <li>Never force the earphone deeper.</li>
        </ol>
        <p>
          Figure 04 shows an improvised setup. A padded case supports the earphone, and a pillow under the coupler helps
          absorb vibration from the surface below so the coupler and earpiece stay steady. Check that the coupler
          can&#x27;t roll before you start.
        </p>
        <figure className="iem-guide-figure" id="figure-04">
          <a href="/guides/iem-measurement/figure-04.webp" aria-label="Open full-size Figure 04">
            <img
              src="/guides/iem-measurement/figure-04.webp"
              width={1536}
              height={986}
              alt="Improvised padded support"
              loading="lazy"
              decoding="async"
            />
          </a>
          <figcaption>
            <strong>Figure 04 · Improvised padded support</strong>
            <span>
              The pillow helps absorb vibrations while the case supports the IEM. Check that the setup stays steady and
              the measurement repeats after reinserting the earphone.
            </span>
            <ol className="iem-guide-callouts" aria-label="Image callout notes">
              <li>IEM where it touches the padded case.</li>
              <li>Coupler assembly resting on its side.</li>
            </ol>
          </figcaption>
        </figure>
        <h2 id="set-up-room-eq-wizard">3. Set up REW and take a first sweep</h2>
        <p>
          Open <strong>Preferences</strong> and select the <strong>Soundcard</strong> tab (Figure 05). Using the Apple
          USB-C dongle on Windows? <a href="#windows-exclusive-mode">Check the microphone settings</a>
          .
        </p>
        <ol>
          <li>
            Set <strong>Sample rate</strong> to <strong>44.1 or 48 kHz</strong>
            . Use a rate both devices support and keep it the same throughout.
          </li>
          <li>
            For <strong>Output device</strong>
            , choose the device driving the IEM. Start with the left earpiece in the coupler and select <strong>L</strong> for <strong>Output</strong>
            .
          </li>
          <li>
            For <strong>Input device</strong>
            , choose the device recording the coupler mic. Select the <strong>Input</strong> channel carrying that mic.
            It may stay on L even when you measure the right earpiece.
          </li>
          <li>Start with <strong>Sweep level</strong> at −12 dBFS and the playback volume low.</li>
        </ol>
        <p>
          The sample rate is the number of digital readings per second. Figure 05 shows 48 kHz, or 48,000 readings per
          second, as an example. <strong>dBFS</strong> means decibels relative to digital full scale, the loudest value
          a digital signal can hold. Zero dBFS is that ceiling, so -12 dBFS sits 12 dB below it.
        </p>
        <p>
          “PCM: rew_711” is the name we gave our device. Yours will have a different name. Use <strong>Measure → Check
          levels</strong> for the IEM test. The test in Preferences is set up for a subwoofer in Figure 05.
        </p>
        <figure className="iem-guide-figure" id="figure-05">
          <a href="/guides/iem-measurement/figure-05.png" aria-label="Open full-size Figure 05">
            <img
              src="/guides/iem-measurement/figure-05.png"
              width={1392}
              height={857}
              alt="REW Soundcard Preferences"
              loading="lazy"
              decoding="async"
            />
          </a>
          <figcaption>
            <strong>Figure 05 · REW Soundcard Preferences</strong>
            <span>Choose the device that plays the sweep and the one that records the coupler mic.</span>
            <ol className="iem-guide-callouts" aria-label="Image callout notes">
              <li>Sample rate set to 48 kHz.</li>
              <li>Output device.</li>
              <li>Input device.</li>
              <li>Playback channel selector.</li>
              <li>Capture channel selector.</li>
              <li>Sweep level shown in dBFS.</li>
              <li>
                The separate level test in Preferences is set to the subwoofer signal in this screenshot. For IEMs in
                this guide, use Check levels in the Measure dialog (Figure 06).
              </li>
            </ol>
          </figcaption>
        </figure>
        <h3 id="windows-exclusive-mode">Windows with the Apple USB-C dongle</h3>
        <p>Using a different setup? <a href="#rew-measure-dialog">Go to the Measure dialog</a>.</p>
        <p>
          <strong>Turn off microphone enhancements before measuring.</strong> In <strong>Settings → System → Sound → Input</strong>
          , select the Apple dongle’s recording device and set <strong>Audio enhancements</strong> to <strong>Off</strong>
          , if shown. In the classic <strong>Sound → Recording</strong> panel, open <strong>Properties</strong> for that
          same device. On the <strong>Advanced</strong> tab, clear <strong>Enable audio enhancements</strong> if shown.
          If the device has an <strong>Enhancements</strong> tab, select <strong>Disable all enhancements</strong> or <strong>Disable
          all sound effects</strong>
          , depending on the label. <a href="https://support.microsoft.com/en-us/office/disable-audio-enhancements">
            Microsoft’s microphone enhancement instructions
          </a>
          .
        </p>
        <p>
          <strong>WASAPI exclusive input is an option.</strong> Shared and exclusive recording gave nearly the same bass
          response on our setup with mic enhancements off. Exclusive recording also avoided the large bass drop when
          enhancements were enabled. Our <a href="#windows-shared-mode-bass">bench test</a> kept playback in exclusive mode throughout.
        </p>
        <ol>
          <li>
            To use exclusive recording, open <strong>Properties → Advanced</strong> for the dongle’s recording device in
            the Windows <strong>Sound</strong> control panel. Enable <strong>Allow applications to take exclusive
            control of this device</strong>
            .
          </li>
          <li>
            In <strong>REW → Preferences → Soundcard</strong>
            , choose <strong>Java</strong> under <strong>Drivers</strong>
            . Pick the <strong>EXCL:</strong> input for the dongle carrying the coupler mic. To use exclusive playback
            as well, allow exclusive control on the Windows playback device and select the corresponding <strong>EXCL:</strong> output in REW.
          </li>
          <li>
            Use a sample rate both devices support. When you <a href="#run-first-sweep">run your first sweep</a>
            , check levels and take two sweeps without moving the IEM in the coupler. Confirm that the bass and midrange
            repeat before you reseat the IEM or use the sweep for EQ.
          </li>
        </ol>
        <p>
          If the <strong>EXCL:</strong> entry is missing or busy, close other apps using the dongle, confirm the Windows
          setting for that device, and reopen REW. You can also use the shared input with enhancements off and check
          that your sweeps repeat. <a href="https://www.roomeqwizard.com/help/help_en-GB/html/calsoundcard.html">
            REW audio device setup
          </a> · <a href={technicalGuideSection("windows")}>Windows setup in the technical PDF</a>
        </p>
        <h3 id="rew-measure-dialog">Set up the sweep</h3>
        <p>
          Click <strong>Measure</strong> to open <strong>Make a measurement</strong> (Figure 06). REW calls this rising
          test tone a <strong>sweep</strong>
          .
        </p>
        <ol>
          <li>Choose <strong>SPL</strong>, <strong>Sweep</strong>, <strong>From REW</strong>, and <strong>Single measurement</strong>.</li>
          <li>
            Set the range to <strong>20 Hz to 20,000 Hz</strong>
            , length to <strong>128k</strong>
            , and timing to <strong>No timing reference</strong> for this first run.
          </li>
          <li>
            Use the same <strong>44.1 or 48 kHz</strong> rate already selected. Start with <strong>-12 dBFS RMS</strong> for the sweep while keeping playback volume and mic gain low.
          </li>
          <li>
            Name the run and record the earpiece, tip and fit in <strong>Notes</strong>
            . Turn on <strong>Prefix with output</strong> if you want REW to add L or R.
          </li>
          <li>Confirm the actual <strong>Output</strong> and <strong>Input</strong> lines, then follow the level checks below.</li>
        </ol>
        <p>
          RMS stands for root mean square, a way to express a signal&#x27;s average strength. The 20 Hz to 20,000 Hz
          range is only the span you request, so treat the edges of the graph with care.
        </p>
        <figure className="iem-guide-figure" id="figure-06">
          <a href="/guides/iem-measurement/figure-06.png" aria-label="Open full-size Figure 06">
            <img
              src="/guides/iem-measurement/figure-06.png"
              width={1544}
              height={1207}
              alt="REW Make a Measurement"
              loading="lazy"
              decoding="async"
            />
          </a>
          <figcaption>
            <strong>Figure 06 · REW Make a Measurement</strong>
            <span>Start with conservative IEM playback and mic gain. This example uses a 128k sweep.</span>
            <ol className="iem-guide-callouts" aria-label="Image callout notes">
              <li>Name the sweep.</li>
              <li>Record the tip, fit and any setup changes in Notes.</li>
              <li>REW sweep level at -12.00 dBFS RMS.</li>
              <li>128k sweep length for this example.</li>
              <li>Timing settings for basic magnitude response.</li>
              <li>Output channel selector, shown on L.</li>
              <li>Selected capture source and channel. Verify this path in the OS and REW.</li>
              <li>Run Check levels before pressing Start.</li>
            </ol>
          </figcaption>
        </figure>
        <h3 id="check-levels-before-the-sweep">Check levels before the sweep</h3>
        <p>
          <strong>Sweep level</strong> sets the signal REW sends. <strong>Playback volume</strong> controls how strongly
          the output drives the earpiece. Both affect the sound pressure level (SPL) inside the coupler. <strong>Microphone
          gain</strong> changes the level you record.
        </p>
        <p>
          REW shows true SPL only after calibration against a known sound. With an uncalibrated setup like ours, use the
          dB numbers to compare sweeps. Neither those numbers nor the volume slider tells you how loud the earphones
          will be in your ears.
        </p>
        <p>
          For the first measurements, turn off playback EQ and audio effects such as spatial audio, volume normalization
          and microphone noise suppression.
        </p>
        <ol>
          <li>
            With the left earpiece sealed in the coupler, start with low playback volume and mic gain. Click <strong>Check
            levels</strong> in <strong>Measure</strong>
            .
          </li>
          <li>
            Watch the input meter during the test. If it stays still, <a href="#no-rew-input">check the recording path</a> before raising the volume. Make sure you haven’t selected the laptop mic.
          </li>
          <li>
            If the signal is weak, check the seal first. Raise playback a little and retest. If you need more recording
            gain, hold playback steady and adjust the mic gain separately.
          </li>
        </ol>
        <p>
          <strong>Headroom</strong> is the margin between the loudest recorded peak and the digital ceiling. REW shows
          it in red below 6 dB, and 0.0 dB means no margin is left. Headroom measures what comes back, while the -12
          dBFS RMS sweep setting describes what REW sends, so even a modest sweep can run out of headroom.
        </p>
        <p>
          <strong>Clipping</strong> happens when a signal exceeds a limit and its peaks are cut off. Turning down a
          later stage cannot undo clipping that already happened earlier. Lower the level at or before the overloaded
          stage and measure again.
        </p>
        <p>
          There is no universal target such as -40 dBFS. Aim for a clean recording with comfortable headroom, then keep
          all three settings fixed for both sides.
        </p>
        <p>
          For a step-by-step explanation of sweep level, playback volume, and microphone gain, see <a href={technicalGuideSection("levels")}>
            setting levels in the technical PDF
          </a>
          .
        </p>
        <h3 id="run-first-sweep">Run and read your first sweep</h3>
        <p>
          Click <strong>Start</strong> and watch <strong>Headroom</strong>
          . If it turns red or REW warns about clipping or distortion, <a href="#check-levels-before-the-sweep">check
          the levels</a> and try again. Save a clean run as <code>L1</code>
          . Without moving the earpiece or changing any settings, run a second sweep as <code>L2</code>
          .
        </p>
        <h3 id="rew-graph-limits">Make the curve easier to see in REW</h3>
        <p>
          Open <strong>All SPL</strong>
          . In the legend below the graph, select only <strong>L1</strong> and <strong>L2</strong>
          . If the lines look flat, tiny or cut off, click <strong>Limits</strong> above the graph or double-click inside the graph.
        </p>
        <ul>
          <li>
            <strong>Fit Y to data</strong> adjusts the vertical dB scale and keeps the frequency range you chose. Use it
            when you can already see 20 Hz to 20 kHz across the bottom.
          </li>
          <li>
            <strong>Fit to data</strong> adjusts both axes. Use it to find a missing curve or recover after zooming in
            too far. If your version lacks the Y-only option, use this first, then set the left and right limits to 20
            and 20,000 Hz.
          </li>
        </ul>
        <p>
          <strong>The Limits button changes only the view.</strong> Use one scale for both traces. Keep smoothing, which
          softens small ripples, the same for both. Zooming in can make a 1 dB gap look dramatic. Read the dB values
          before deciding how big the difference is. Leave any SPL offsets at zero for this check. <a href="https://www.roomeqwizard.com/help/help_en-GB/html/graphpanel.html">
            REW graph controls
          </a>
        </p>
        <p>
          <strong>Ready to move on?</strong> The two lines should nearly overlap through the bass and midrange. Hover
          over each name in the legend to highlight its trace. If you see only one line, hide one trace and turn it back
          on to check whether the two overlap.
        </p>
        <figure className="iem-guide-figure" id="first-sweep-example">
          <a href="/guides/iem-measurement/first-sweep-repeats.png" aria-label="Open the full-size repeat sweeps">
            <img
              src="/guides/iem-measurement/first-sweep-repeats.png"
              width={1501}
              height={608}
              alt="A solid blue first sweep and a dashed gold second sweep overlap through the bass and midrange"
              loading="lazy"
              decoding="async"
            />
          </a>
          <figcaption>
            <strong>What overlapping sweeps look like</strong>
            <span>
              These left Simgot EM6L sweeps from Nov 3, 2026, used the stock tip. Sweep 1 is solid and Sweep 2 is
              dashed. Both use Sweep 1 at 1 kHz as the zero point. We used the same settings for both runs. The session
              notes don’t say whether the earpiece moved. The shaded treble is especially sensitive to fit.
            </span>
          </figcaption>
        </figure>
        <p>
          If both sweeps agree, <a href="#measure-both-sides-and-repeat-the-fit">continue with the left and right measurements</a>
          . If the input is silent, <a href="#no-rew-input">check the recording path</a>
          . If the curves disagree or the sweep clipped, <a href="#isolate-a-measurement-difference">troubleshoot before continuing</a>
          . <a href={technicalGuideSection("first")}>See the first-sweep example in the PDF</a>
          .
        </p>
        <h2 id="measure-both-sides-and-repeat-the-fit">4. Measure both sides and repeat the fit</h2>
        <p>So far you’ve checked whether the setup stays steady. Now check how much the fit changes the result.</p>
        <ol>
          <li>
            Remove the left earpiece completely and fit it again. This is one <strong>reseat</strong>
            . Measure three to five separate fits, labeling each run with the side, tip, size and attempt number.
          </li>
          <li>
            Mount the right earpiece with the same tip model and size. Switch <strong>Output</strong> to <strong>R</strong>
            . Keep the mic input, sweep level, volume and gain unchanged. Repeat the same three to five fits.
          </li>
          <li>
            In <strong>All SPL</strong>
            , compare the left runs together, then the right runs. Keep all the originals, but set aside runs with
            leaks, clipping or interruptions. Pick one clean trace near the middle of each group.
          </li>
        </ol>
        <p>
          <strong>Which differences can you trust?</strong> Suppose the left side looks 3 dB lower in the bass once,
          then catches up when you refit it. Check the seal. If the gap stays larger than the variation between fits, <a href="#isolate-a-measurement-difference">check
          the signal path</a> before blaming the earpiece.
        </p>
        <p>
          These two uncorrected traces are your <strong>baseline</strong>
          . Keep their measured levels for channel matching. If a treble peak moves between fits, <a href="#fit-resonance">check
          the insertion depth</a>
          . You can save the pair now and <a href="#iem-polarity">check polarity</a> later.
        </p>
        <h2 id="save-and-export-your-measurements">5. Save your first pair</h2>
        <ol>
          <li>
            Choose <strong>File → Save all measurements</strong>
            . Keep the original <code>.mdat</code> session so you can reopen every sweep and inspect its impulse response later.
          </li>
          <li>
            Select your left baseline in the measurement list. Choose <strong>File → Export → Export measurement as text</strong>
            . Choose <strong>Use range of measurement</strong>
            . In the preview, check that the first two columns are frequency in Hz and level in dB. Use a decimal point
            and a space or tab between columns. Save the file under your model name, for example <code>EM6L-L.txt</code>
            .
          </li>
          <li>
            Select the right baseline and repeat with the same export settings. Save it as <code>EM6L-R.txt</code>
            . Check that the two files came from different sweeps before closing REW.
          </li>
        </ol>
        <p>
          <strong>You’re done with the first pair.</strong> Keep the session, notes and two text files together. If the
          text file contains a list of filters, go back to <strong>Export measurement as text</strong>
          . A third column for phase is fine. YinYang EQ reads the first two columns.
        </p>
        <p id="rew-export-help">
          <strong>Import failed?</strong> Check for at least 10 distinct frequencies between 20 Hz and 20 kHz. Keep each
          file under 4 MB. If a file is too large, export both sides again at a lower resolution with the same
          smoothing. Keep the full session. <a href="https://www.roomeqwizard.com/help/help_en-GB/html/file.html">
            REW export options
          </a>
        </p>
        <p>
          Keep the original levels unchanged. You can now <a href="#iem-polarity">check polarity</a>
          , <a href="#compare-your-sweep-to-a-known-measurement">compare your graph</a> or <a href="#make-an-eq-from-your-measurements-optional">
            try
          an equalizer</a>
          .
        </p>
        <h2 id="iem-polarity">Check left and right polarity in REW</h2>
        <p>
          Two earpieces can draw nearly identical SPL curves even if one pushes air while the other pulls. To spot <strong>inverted
          polarity</strong>
          , compare the impulse responses. These show how the pressure changes over time, including which way it moves.
        </p>
        <ol>
          <li>
            Open the original sweeps or your <code>.mdat</code> session. Frequency and level alone can’t show polarity.
            Check that both sides used the same mic input, inversion setting, sample rate and sweep range. Turn off EQ,
            channel swaps and any polarity correction for the baseline.
          </li>
          <li>
            Select a clean left sweep and open <strong>Impulse</strong>
            . Hover over the graph and select <strong>% FS</strong> at the upper left. This shows positive and negative
            values. The dBFS view hides the sign. Leave <strong>Invert impulse</strong> off for both measurements.
          </li>
          <li>
            Open <strong>Overlays → Impulse</strong>
            . Select just one left and one right sweep, use <strong>% FS</strong> again and zoom in on the first few milliseconds.
          </li>
          <li>
            If one trace starts later, open each measurement’s <strong>Impulse → Actions</strong> and choose <strong>Set
            t=0 at IR start</strong> on a working copy. Compare the first clear movement and the next few peaks and
            dips. Ignore tiny ripples before the sound arrives. Repeat with another pair of fits.
          </li>
        </ol>
        <figure className="iem-guide-figure">
          <svg
            viewBox="0 0 360 145"
            width="100%"
            role="img"
            aria-label="Example of opposite polarity. The solid left trace rises then falls. The dashed right trace falls then rises at the same times."
          >
            <g fill="currentColor" fontSize="13">
              <text x="46" y="15">Left</text><text x="156" y="15">Right</text>
              <text x="6" y="43">+</text><text x="6" y="83">0</text><text x="6" y="122">−</text>
              <text x="285" y="139">Time</text>
            </g>
            <g fill="none" stroke="currentColor">
              <path d="M21 30V126 M21 78H350" opacity=".4" />
              <path
                strokeWidth="2.4"
                d="M10 11H40 M21 78H69 C82 78 83 31 96 31 S115 107 133 107 S155 61 175 61 S195 88 215 88 S237 73 259 73 S280 78 311 78 H350"
              />
              <path
                strokeWidth="2.4"
                strokeDasharray="5 3"
                d="M120 11H150 M21 78H69 C82 78 83 125 96 125 S115 49 133 49 S155 95 175 95 S195 68 215 68 S237 83 259 83 S280 78 311 78 H350"
              />
            </g>
          </svg>
          <figcaption>
            Illustration of opposite polarity. Each peak on one side lines up with a dip on the other. Either side could
            be the reversed one.
          </figcaption>
        </figure>
        <ul>
          <li>
            <strong>Both rise together or both fall together.</strong> Their relative polarity agrees. Two downward
            starts alone are no reason to flip both channels.
          </li>
          <li>
            <strong>Peaks on one side line up with dips on the other.</strong> If that mirror image repeats across fits,
            suspect a reversal in one channel.
          </li>
          <li>
            <strong>Only one peak differs, or the pattern changes with fit.</strong> Leave polarity alone for now. Check
            the seal, timing and routing, then measure again.
          </li>
        </ul>
        <p>
          <strong>Which side is reversed?</strong> Comparing left with right tells you whether they agree. To establish <strong>absolute
          polarity</strong>
          , you need a reference with a verified response to positive pressure through the same recording chain. Check
          both outputs. The microphone or interface can flip the sign of both traces.
        </p>
        <h3 id="correct-polarity">Correct a reversal during playback</h3>
        <ol>
          <li>
            <strong>Check the cable first.</strong> With playback stopped, check the markings and connector orientation
            against the manufacturer’s instructions. Never force a keyed plug. If possible, try a known-good compatible
            cable and repeat the sweeps. If that fixes it, leave software inversion off.
          </li>
          <li>
            <strong>Test your diagnosis in REW.</strong> On a copy of one sweep, toggle <strong>Invert impulse</strong>
            . Check whether the traces now move together, then undo the toggle. This changes only the measurement in
            REW. Your playback is unchanged.
          </li>
          <li>
            <strong>For a repeatable reversal, invert one channel.</strong> If a reference confirms the right side is
            inverted, choose <strong>Invert right</strong>
            . If you only know the sides disagree, flipping either one restores relative agreement. <strong>Invert both</strong> reverses the entire pair and leaves the mismatch intact. Use it for correction only if a reference confirms that both sides are inverted. Swapping left and right or adjusting EQ won’t fix a reversal.
          </li>
          <li>
            <strong>Verify the result.</strong> Run fresh sweeps through the corrected playback path. The impulses
            should now move together, even if the SPL curves look the same. A sweep sent straight from a computer to a
            DAC bypasses a correction running on your phone.
          </li>
        </ol>
        <h3 id="android-polarity">Set polarity in the YinYang Android apps</h3>
        <p>
          These controls are in <strong>preview builds</strong>
          . If they’re missing from your version, you can still check polarity in REW. Both apps process audio on the
          phone. Start <a href="https://shizuku.rikka.app/guide/setup/">Shizuku</a> and grant access to the app you
          choose. Run only one at a time.
        </p>
        <ul>
          <li>
            <strong>PhoneEQ.</strong> Select your preset and tap <strong>Polarity · Normal</strong> (or the current
            mode). Choose <strong>Invert left</strong> or <strong>Invert right</strong>
            , then tap <strong>Start phone EQ</strong> or <strong>Apply playback changes</strong>
            . If you switched presets during playback, tap <strong>Apply selected preset</strong>
            . PhoneEQ saves polarity per preset. To undo it, select <strong>Normal</strong> and apply the change.
          </li>
          <li>
            <strong>YYEQ 5K companion.</strong> On Android 13 or later, stop PhoneEQ and connect the Qudelix 5K or 5K
            Plus over Bluetooth. Open <strong>Audio → Phone polarity</strong> and choose the side. Allow notifications
            when prompted. Tap <strong>Start polarity</strong> if it appears. The setting can resume when that device
            reconnects. Select <strong>Normal</strong> or tap <strong>Turn off</strong> in the notification to stop it.
          </li>
        </ul>
        <p>
          The companion changes captured phone audio before it reaches the Qudelix. It leaves the DAC settings and USB
          playback unchanged. If you later fix the cable, return the app to <strong>Normal</strong> so you don’t reverse
          the channel a second time.
        </p>
        <p>
          <strong>To check the phone output</strong>
          , use <a href="#rew-file-playback">REW file playback</a>
          . Compare the same earpiece with the setting on Normal and then inverted. Keep the preset and fit unchanged.
          The signed impulse should flip on the selected side only.
        </p>
        <p>
          <a href="https://www.roomeqwizard.com/help/help_en-GB/html/graph_impulse.html">
            REW impulse graph controls
          </a> · <a href="https://www.roomeqwizard.com/help/help_en-GB/html/overlays.html">REW overlays</a>
        </p>
        <h2 id="isolate-a-measurement-difference">Troubleshoot a measurement step by step</h2>
        <p>
          Suppose the left earpiece suddenly measures less bass. Before you replace it or boost the bass, find out
          whether the loss follows the fit, the playback device or the recording input. Keep the original sweep so you
          can compare each change against it.
        </p>
        <ol className="iem-guide-swap-checks">
          <li>
            <strong>{"Repeat your first sweep"}</strong>
            <p>
              {"Run the same sweep twice more without moving the earpiece or touching the settings. Save each run. If the same problem shows up in all three, you have something you can test. If the curves wander, steady the holder and check for loose connections before swapping parts."}
            </p>
          </li>
          <li>
            <strong>{"Adjust the fit one part at a time"}</strong>
            <p>
              {"Keep the volume, mic gain and other settings fixed. Check one detail per sweep, for example a gap in the seal, how deep the tip sits or a covered vent. If bass follows a change, repeat that test. If it stays the same, try the next detail."}
            </p>
          </li>
          <li>
            <strong>{"Swap in a part you know works"}</strong>
            <p>
              {"Save a sweep with the original part. Swap in one cable or playback device you’ve already verified in the same role. Leave the earpiece seated and keep the mic input and gain fixed for a playback test. Start low and run Check levels. Save a sweep with the substitute, then put the original back and sweep again. Does the difference follow the original?"}
            </p>
          </li>
          <li>
            <strong>{"Watch for shared adapters"}</strong>
            <p>
              {"An Apple USB-C dongle and headset splitter can carry both playback and the coupler microphone. If both use it, a swap tests both together. A difference points to that shared path. You can narrow it further by testing playback and recording separately."}
            </p>
          </li>
          <li>
            <strong>{"Check system and REW settings"}</strong>
            <p>
              {"Test one computer or playback-device setting per sweep, such as an EQ preset or a sound effect. In REW, verify the selected input, output and channels. Use a sample rate both devices support. Check playback volume and mic gain separately and leave room below clipping."}
            </p>
          </li>
          <li>
            <strong>{"Switch back to confirm"}</strong>
            <p>
              {"Test the original, the known-working substitute, then the original again when practical. If the problem follows the original, reapply the fix and repeat the sweep. If it follows a device but you still don’t know why, test the pieces and settings within that path."}
            </p>
          </li>
        </ol>
        <p>
          <strong>What a swap can tell you.</strong> On our bench the same earpiece measured less bass through one
          Qudelix unit than through another playback device. That narrowed the search to the playback path. We still
          don’t know which part of that path caused the difference.
        </p>
        <p><a href={technicalGuideSection("isolation")}>Follow a missing-bass example in the technical PDF</a>.</p>
        <h2 id="common-measurement-mistakes">Common measurement mistakes</h2>
        <p>
          Use these bench demonstrations to decide what to test first. Each pattern is a clue. Follow <a href="#isolate-a-measurement-difference">
            the
          step-by-step checks</a> to see which change affects your sweep.
        </p>
        <h3 id="no-rew-input">REW shows no input</h3>
        <p>
          Keep playback low. Confirm the coupler mic is in the mic input, then choose that device and channel in the
          computer and in REW. Check whether the computer’s input meter responds. If the computer sees the mic and REW
          still does not, check the app’s microphone permission. If the computer sees no input, check the splitter’s
          wiring and the coupler mic’s power requirement. <a href="https://www.roomeqwizard.com/help/help_en-GB/html/calsoundcard.html">
            REW input setup
          </a>
          .
        </p>
        <h3 id="wrong-input">Wrong input</h3>
        <p>
          In Figure 08, the red line is jagged everywhere, yet REW still made a neatly named measurement. REW was
          recording the wrong input. Check the input device and channel in REW and in your computer&#x27;s sound
          settings.
        </p>
        <figure className="iem-guide-figure" id="figure-08">
          <a href="/guides/iem-measurement/figure-08.png" aria-label="Open full-size Figure 08">
            <img
              src="/guides/iem-measurement/figure-08.png"
              width={1975}
              height={1024}
              alt="Wrong recording input"
              loading="lazy"
              decoding="async"
            />
          </a>
          <figcaption>
            <strong>Figure 08 · Wrong recording input</strong>
            <span>
              Wrong-input demonstration. Confirm the recording device and channel in the Measure dialog before taking a new sweep.
            </span>
            <ol className="iem-guide-callouts" aria-label="Image callout notes">
              <li>Erratic solid red magnitude response. Reject this capture.</li>
              <li>REW still created a named measurement.</li>
            </ol>
          </figcaption>
        </figure>
        <h3 id="windows-shared-mode-bass">Rolled-off or jagged bass on Windows</h3>
        <p>
          Keep the earpiece seated, <a href="#windows-exclusive-mode">turn off enhancements for the Apple dongle’s mic input</a>
          , recheck levels and repeat the sweep. If the response still rolls off or varies, check the tip seal and the selected mic input.
        </p>
        <p>
          On a Windows 11 bench with an Apple USB-C dongle, a 711-style coupler and the left AKG EO-IG955, enabling
          enhancements in shared recording lowered the median response at 50 Hz by about 27 dB after matching levels at
          1 kHz. Turning enhancements off restored the bass. With enhancements off, the shared and exclusive recording
          medians were within 0.1 dB at 50 Hz. The IEM stayed seated, and playback stayed in exclusive mode at 48 kHz.
        </p>
        <figure className="iem-guide-figure">
          <a href="/guides/iem-measurement/akg-ig955-windows-mic-enhancements.png"
            aria-label="Open full-size Windows microphone enhancement comparison"
          >
            <img
              src="/guides/iem-measurement/akg-ig955-windows-mic-enhancements.png"
              width={1600}
              height={880}
              alt="AKG EO-IG955 bass sweeps. Shared recording with microphone enhancements on loses about 27 dB at 50 Hz. The shared sweeps before and after that test and the exclusive sweep with enhancements off nearly overlap at 50 Hz."
              loading="lazy"
              decoding="async"
            />
          </a>
          <figcaption>
            <strong>AKG EO-IG955 · Windows recording mode and microphone enhancements</strong>
            <span>
              Each line is the median of three unsmoothed sweeps aligned at 1 kHz. The shaded band shows the spread of
              the three shared recording sweeps with enhancements on.
            </span>
          </figcaption>
        </figure>
        <h3 id="leaky-seal">Leaky seal</h3>
        <p>
          In Figure 09, the ear tip was loose and angled, leaving a gap. The blue bass is ragged and far below the rest
          of the curve. Reseat the tip and check that the bass comes back.
        </p>
        <figure className="iem-guide-figure" id="figure-09">
          <a href="/guides/iem-measurement/figure-09.png" aria-label="Open full-size Figure 09">
            <img
              src="/guides/iem-measurement/figure-09.png"
              width={1983}
              height={1028}
              alt="Loose fit and missing seal"
              loading="lazy"
              decoding="async"
            />
          </a>
          <figcaption>
            <strong>Figure 09 · Loose fit and missing seal</strong>
            <span>Loose-fit demonstration with the AKG EO-IG955. Reseat the tilted tip and check whether the bass returns.</span>
            <ol className="iem-guide-callouts" aria-label="Image callout notes">
              <li>Low and irregular bass on the solid blue trace.</li>
              <li>Blue magnitude trace rising into the mids.</li>
            </ol>
          </figcaption>
        </figure>
        <h3 id="playback-too-quiet">Playback too quiet</h3>
        <p>
          In Figure 10, the tip sealed well but the playback level was too low. The orange bass is jagged while the
          upper curve still looks recognizable. That fits a low signal-to-noise ratio, meaning the test sound was too
          close to the background noise. Raise playback slightly and watch headroom.
        </p>
        <figure className="iem-guide-figure" id="figure-10">
          <a href="/guides/iem-measurement/figure-10.png" aria-label="Open full-size Figure 10">
            <img
              src="/guides/iem-measurement/figure-10.png"
              width={1983}
              height={1028}
              alt="Sealed fit at low playback volume"
              loading="lazy"
              decoding="async"
            />
          </a>
          <figcaption>
            <strong>Figure 10 · Sealed fit at low playback volume</strong>
            <span>
              Low-playback demonstration with a good seal. Keep the fit in place, run Check levels, then raise playback
              slightly and check headroom.
            </span>
            <ol className="iem-guide-callouts" aria-label="Image callout notes">
              <li>Jagged low-frequency magnitude on the solid orange trace.</li>
              <li>The orange trace still shows a recognizable upper-frequency contour.</li>
            </ol>
          </figcaption>
        </figure>
        <h3 id="both-levels-too-high">Overloaded or misrouted recording</h3>
        <p>
          On the bench, we found that playback volume and microphone gain were both set too high. Figure 12 shows what
          REW saw: 33.4% measurement distortion and 0.0 dB of headroom, meaning the input had no room left before
          clipping. The selected input says <strong>Sidetone Mixing</strong>
          . Which signal reached REW through that input is unverified, so the warnings tell us to discard the sweep and
          leave the cause open.
        </p>
        <figure className="iem-guide-figure" id="figure-12">
          <a href="/guides/iem-measurement/figure-12.png" aria-label="Open full-size Figure 12">
            <img
              src="/guides/iem-measurement/figure-12.png"
              width={1532}
              height={1151}
              alt="High measurement distortion"
              loading="lazy"
              decoding="async"
            />
          </a>
          <figcaption>
            <strong>Figure 12 · High measurement distortion</strong>
            <span>
              REW warned about the recording it received. Verify that REW is actually hearing the coupler microphone
              before using another sweep.
            </span>
            <ol className="iem-guide-callouts" aria-label="Image callout notes">
              <li>REW displayed 33.4% measurement distortion across this capture chain.</li>
              <li>0.0 dB input headroom.</li>
              <li>The selected input reads Sidetone Mixing.</li>
            </ol>
          </figcaption>
        </figure>
        <p>
          Figure 13 shows the unusable sweep. To try again, set playback volume and microphone gain low and verify the
          coupler mic input in REW. With the IEM in the coupler, run <strong>Check levels</strong>
          , adjust one control at a time, then take a fresh sweep. <a href="https://www.roomeqwizard.com/help/help_en-GB/html/makingmeasurements.html"
          >
            REW’s guide to headroom and clipping
          </a>
          .
        </p>
        <figure className="iem-guide-figure" id="figure-13">
          <a href="/guides/iem-measurement/figure-13.png" aria-label="Open full-size Figure 13">
            <img
              src="/guides/iem-measurement/figure-13.png"
              width={1978}
              height={1024}
              alt="Flat trace from the invalid run"
              loading="lazy"
              decoding="async"
            />
          </a>
          <figcaption>
            <strong>Figure 13 · Flat trace from the invalid run</strong>
            <span>Discard this result for EQ and channel matching. Verify routing, back off both level controls and remeasure.</span>
            <ol className="iem-guide-callouts" aria-label="Image callout notes">
              <li>Nearly flat solid red magnitude trace.</li>
              <li>The red magnitude trace drops sharply near the sweep edge.</li>
            </ol>
          </figcaption>
        </figure>
        <p>
          For more detail on what to check when a sweep looks wrong, see <a href={technicalGuideSection("examples")}>
            the troubleshooting examples in the technical PDF
          </a>
          .
        </p>
        <h2 id="compare-your-sweep-to-a-known-measurement">Compare your sweep to a known measurement</h2>
        <p>
          <strong>Measure your own IEMs first.</strong> For EQ and left/right matching, start with repeatable sweeps of
          your own pair on your rig, using the same procedure for both sides. A published graph may come from another
          unit, another rig or a different measurement protocol. Use a trusted raw measurement of the same model as a
          reference, and check which setup details the author reports.
        </p>
        <p>
          A difference between graphs can come from unit variation, rig variation or the way each sweep was taken. Even
          the same physical earpiece can measure differently with another coupler, calibration, tip, seal or insertion
          depth. Check the playback device and EQ state too. To test for unit variation, measure both units on the same
          rig with the same procedure and repeat the fit. Different fixture types can change the shape of the response
          in different ways for each IEM. <a href="https://www.aes.org/publications/elibrary-page/22696.pdf">
            Olive (2024), Audio Engineering Society, Section 2
          </a>
          .
        </p>
        <p>
          When the fit and measurement settings are comparable, traces from different 711-style clone couplers often
          line up closely through the bass and midrange after a <strong>level offset</strong> near 1 kHz. That offset
          moves a copy of the whole trace up or down by the same number of dB. It aligns the reference level only. Seal
          differences can still change the bass, and insertion depth and coupler differences can shift treble peaks and
          dips. Keep the original sweeps for channel matching and use calibrated measurements for absolute SPL.
        </p>
        <p>To try this with a published curve, follow our AKG EO-IG955 example or choose a reference for your own model.</p>
        <ol>
          <li>
            In <a href="https://peqdb.com/studio/">PEQdB Studio</a>
            , select <strong>AKG EO-IG955</strong> under <strong>PEQdB</strong>
            .
          </li>
          <li>Choose the variant <strong>Spinfit W1 - v2</strong>.</li>
          <li>Click the downward download arrow on that graph card to save its response text file.</li>
          <li>In REW, choose <strong>File &gt; Import Frequency Response</strong> and open that file.</li>
          <li>Open the <strong>All SPL</strong> graph and show your sweeps with the reference.</li>
          <li>Use the same smoothing on every trace, and leave EQ and target compensation off.</li>
          <li>In <strong>Measurement actions</strong>, add a temporary SPL offset so the traces line up near 1 kHz.</li>
          <li>Remove the offsets afterward and keep your original files unchanged.</li>
        </ol>
        <p>The reference export names the tip and variant, but not the exact coupler or insertion depth used.</p>
        <figure className="iem-guide-figure" id="figure-16">
          <a href="/guides/iem-measurement/figure-16.jpg" aria-label="Open full-size Plot A">
            <img
              src="/guides/iem-measurement/figure-16.jpg"
              width={2080}
              height={760}
              alt="Three measured frequency responses. The PEQdB reference and the two bench AKG sweeps agree broadly in bass and mids, with larger treble differences."
              loading="lazy"
              decoding="async"
            />
          </a>
          <figcaption>
            <strong>Plot A · AKG EO-IG955 against the PEQdB Studio reference</strong>
            <span>
              Bench left and right are the saved Pair 2 sweeps with medium SpinFit W1 tips. The published line is
              PEQdB’s Spinfit W1 - v2 response. Each trace is aligned at 1 kHz for comparison. The shaded treble region
              is especially sensitive to the fixture and fit.
            </span>
          </figcaption>
        </figure>
        <p>
          Plot A lines up the published reference with this bench&#x27;s left and right sweeps of the same model on
          medium SpinFit W1 tips, each set to 0 dB at 1 kHz. The bass and midrange broadly agree. The upper treble
          differs more, especially above 10 kHz, where small changes in fit and fixture matter most. Because the traces
          were aligned, this view compares shape only, not loudness or left/right balance.
        </p>
        <p>
          For more on aligning traces and deciding which differences to trust, see <a href={technicalGuideSection("reference")}>
            the reference comparison in the technical PDF
          </a>
          .
        </p>
        <p>
          Drive devices can interact differently with some IEMs. The <a href={technicalGuideSection("advanced")}>
            advanced comparison checks in the PDF
          </a> explain what else to record and test.
        </p>
        <h2 id="fit-resonance">Why the peak near 8 kHz moves</h2>
        <p>
          Sound reflects in the sealed space between the earphone outlet and the microphone. When half a wavelength fits
          that distance, the reflections can reinforce each other and produce a peak. A deeper fit shortens the distance
          and moves this <strong>half-wave resonance</strong> higher in frequency.
        </p>
        <p>
          In a peer-reviewed study, inserting an acoustic probe deeper into a 711 simulator moved the first half-wave
          resonance from 6.8 to 9.8 kHz. Our <a href="#figure-17">opening graph</a> shows the same pattern with one AKG
          earpiece. <a href="https://doi.org/10.1121/1.4894787">
            Souza et al. (2014), <cite>Journal of the Acoustical Society of America</cite>
            , Figure 8
          </a>
          .
        </p>
        <p>
          <strong>Prioritize a repeatable seal.</strong> Some databases use 8 kHz as a convenient depth reference. If
          you see a peak that moves with depth, try to get it near the same frequency on both sides. Leave the measured
          dB levels alone. If the peaks won’t line up, record where they land. Never force a deeper fit to hit 8 kHz.
        </p>
        <p>
          <a href="https://crinacle.com/2020/04/08/graphs-101-how-to-read-headphone-measurements/0/">
            In-Ear Fidelity’s insertion-depth test
          </a> · <a href={technicalGuideSection("resonance")}>Insertion notes in the technical PDF</a>
        </p>
        <h2 id="rule-out-fit-problems-before-eq">Rule out fit problems before EQ</h2>
        <p>
          If repeats disagree or the treble jumps around, check the fit before you build an EQ. Keep the same side, tip,
          approximate depth and audio settings, and change only one thing per sweep. Each item below is something to
          test. Use a new sweep to confirm the cause before drawing a conclusion.
        </p>
        <ol>
          <li><strong>Weak or leaky seal:</strong> look all around the tip edge for a crease or tiny air gap.</li>
          <li><strong>Uneven squeeze:</strong> a tilted or clamped tip can deform on one side, so reseat it squarely.</li>
          <li><strong>Folded or squeezed bore:</strong> check that the tip’s center opening stays clear.</li>
          <li><strong>Covered vent:</strong> keep tape, cotton and the holder clear of vents on the shell.</li>
          <li><strong>Movement or vibration:</strong> pad hard contact points, leave cable slack and let the fixture settle.</li>
        </ol>
        <p>
          In the <a href="#figure-17">first graph</a>
          , the deeper fit moved one treble peak from 7.7 to 9.2 kHz. Use <a href="#fit-resonance">the resonance check</a> to compare insertion on your own bench. Build EQ from features that repeat across reseats.
        </p>
        <h2 id="make-an-eq-from-your-measurements-optional">Try EQ by ear without a measurement</h2>
        <p>Stop any test tones and turn the volume down before putting your earphones in. Use music for this comparison.</p>
        <ol>
          <li>
            In <a href="/preference-tuning">Advanced Tuning</a>
            , save any work you want to keep. Open <strong>Headphones</strong> and choose <strong>Stock headphones</strong>
            . Start with the sliders at zero and <strong>Dynamics</strong> at 0%. Turn off channel matching and any other EQ.
          </li>
          <li>
            Open <strong>Music</strong>
            . At a comfortable volume, loop a passage where the singer holds a note while the band plays. Turn on <strong>Match
            loudness</strong> to bring the playback levels closer together.
          </li>
          <li>
            In <strong>Sliders</strong>
            , move <strong>Low mids</strong> from 0 to −2 dB. Switch between <strong>Original</strong> and <strong>Your adjustments</strong>
            . Are the instruments easier to follow? Did the voice lose some warmth?
          </li>
          <li>
            Return <strong>Low mids</strong> to 0 dB. If the voice sounded thin to begin with, try +1 dB instead. Listen
            to the same vowel. Does the voice sound fuller? Can you still follow the bass line?
          </li>
          <li>Check two more songs. Keep the change only if you prefer it. You can always put <strong>Low mids</strong> back at 0 dB.</li>
        </ol>
        <h2 id="eq-from-a-measurement">When would I use a measurement for EQ?</h2>
        <p>
          Suppose you want deeper bass but you like the voices just as they are. Choose a <strong>target curve</strong> made for your type of coupler. Line it up with your measurement in the midrange and look for a target that follows your curve there but sits higher in the deep bass.
        </p>
        <p>
          <strong>AutoEQ</strong> calculates filters to move your measured response toward that target. A closer graph
          match tells you how well the filters followed the target. Use music to decide whether you prefer it. If the
          problem is a repeatable difference between the two sides, a shared EQ leaves that gap intact. Use <a href="#optional-channel-match">channel
          matching</a> to adjust each side separately.
        </p>
        <details className="iem-guide-eq-note">
          <summary>What do gain, Q and preamp mean?</summary>
          <p id="filter-headroom">
            A <strong>bell</strong> or <strong>peaking</strong> filter at <strong>250 Hz, −2 dB, Q 1</strong> cuts 2 dB
            at its center and less on either side. The gain sets the boost or cut. A higher Q makes the bell narrower.
            A <strong>low shelf</strong> changes the bass across the range below its transition.
          </p>
          <p>
            Overlapping boosts can add up. Check the combined gain of all filters on each channel, including channel
            matching. For example, if the largest combined boost is 4 dB, a −4 dB <strong>preamp</strong> lowers the
            whole signal to make that much room, called <strong>headroom</strong>
            . Keep the exported preamp and watch for clipping, where peaks exceed the available level and distort.
          </p>
          <p>
            Avoid large boosts into deep dips that move with the fit. They use up headroom and can push the earphone
            into distortion. <a href="https://www.roomeqwizard.com/help/help_en-GB/html/eqwindow.html">
              REW’s guide to filters and headroom
            </a>
          </p>
        </details>
        <p>
          For a quick fit, open <a href="/preference-tuning/quick">Quick AutoEQ</a>
          . In step 2, <strong>Add a measurement</strong>, choose <strong>L</strong> for your left file and <strong>R</strong> for your
          right file. To save the pair and adjust the sound yourself, follow the Advanced Tuning steps below.
        </p>
        <h3>Load the pair in Advanced Tuning</h3>
        <ol>
          <li>
            In <a href="/preference-tuning">Advanced Tuning</a>
            , open <strong>Headphones</strong> and choose <strong>Target</strong> as the EQ source.
          </li>
          <li>
            Choose <strong>In-Ear</strong>
            , then <strong>Use my measurement file</strong> (or <strong>Use my file</strong> on smaller screens).
          </li>
          <li>
            Open <strong>Add a headphone measurement</strong> if needed. Enter a name, the earphone model and your rig, such as “711”.
          </li>
          <li>
            Choose <strong>Separate Left and Right responses</strong>
            . Add each baseline text file to its matching box and select <strong>Save measurement</strong>
            . Check that your new pair is selected.
          </li>
        </ol>
        <figure className="iem-guide-figure" id="figure-14">
          <a href="/guides/iem-measurement/figure-14.jpg" aria-label="Open full-size Figure 14">
            <img
              src="/guides/iem-measurement/figure-14.jpg"
              width={871}
              height={332}
              alt="YinYang EQ measurement editor showing Separate Left and Right responses selected and two file drop zones."
              loading="lazy"
              decoding="async"
            />
          </a>
          <figcaption>
            <strong>Figure 14 · Import separate Left and Right responses</strong>
            <span>Choose Separate Left and Right responses, then put each uncorrected response file in its matching channel box.</span>
          </figcaption>
        </figure>
        <p>
          Both measurements and EQ presets can end in .txt. Use the frequency and level files here. Contributing them to
          research is a separate choice.
        </p>
        <h3 id="generate-target-eq">Generate target EQ</h3>
        <p>
          Choose a <strong>Target</strong> designed for your type of coupler. Open <strong>Save &amp; Export</strong> and choose <strong>Generate My EQ</strong>
          . Pick a fit under <strong>Choose an EQ</strong>
          , then the download format for your player. For the shared filters alone, set <strong>What to include</strong> to <strong>Main EQ only</strong> before you select <strong>Download</strong>
          .
        </p>
        <figure className="iem-guide-figure" id="figure-15">
          <a href="/guides/iem-measurement/figure-15.jpg" aria-label="Open full-size Figure 15">
            <img
              src="/guides/iem-measurement/figure-15.jpg"
              width={1012}
              height={378}
              alt="YinYang EQ shows channel-match export buttons above the separate Generate My EQ button"
              loading="lazy"
              decoding="async"
            />
          </a>
          <figcaption>
            <strong>Figure 15 · Two separate EQ outputs</strong>
            <span>
              This screenshot shows an earlier layout. Save &amp; Export now has one download area. Its What to include
              setting chooses target EQ, left/right correction or both.
            </span>
          </figcaption>
        </figure>
        <h3 id="optional-channel-match">Match left and right (optional)</h3>
        <p>
          <strong>YinYang AutoMatch</strong> is the site’s automatic channel matching. It uses your saved left and right
          measurements to work out a separate EQ correction for each side so their response curves sit closer together.
          Target EQ is a separate setting.
        </p>
        <p>
          If a left/right gap persists across fits, open <strong>Save &amp; Export</strong> in Advanced Tuning and open <strong>Channel
          Match</strong>
          . Turn the match on at the top of the page to hear the correction. If you see <strong>Choose headphones</strong>
          , check that the selected measurement contains both sides. For a separate download, choose the format your player supports.
        </p>
        <ul>
          <li>
            <strong>Channel Match only</strong>
            , under What to include, gives editable left/right EQ filters that approximate AutoMatch.
          </li>
          <li>
            <strong>Download WAV (FIR)</strong> gives a stereo correction file for a convolver, an EQ tool that loads
            this kind of file. It uses the sample rate chosen in Save &amp; Export, 48 kHz unless you change it, and adds delay.
          </li>
        </ul>
        <p>
          Apply each correction once. Keep the preamp settings, which leave room for boosts, and check the combined
          headroom if you use both stages. <a href={technicalGuideSection("eq")}>See target EQ in the PDF</a> or <a href={technicalGuideSection("match")}>
            see
          the channel-match exports</a>
          .
        </p>
        <h2 id="check-the-eq-with-a-new-sweep">Check the EQ with a new sweep</h2>
        <p>
          Keep the IEM in the coupler, start low and check headroom. For system or device EQ, choose the output in REW
          that runs through that EQ. Measure once with EQ off and once with it on, without touching the fit.
        </p>
        <h3 id="rew-file-playback">When the correction runs on a phone or in a player</h3>
        <ol>
          <li>
            In REW’s signal generator, save a <strong>Measurement Sweep</strong> file with an <strong>acoustic timing reference</strong>
            . This short signal tells REW when the sweep starts. Send both the timing signal and sweep to the earpiece in the coupler.
          </li>
          <li>
            Copy the file to the phone or player. Load the same file in REW’s measurement dialog and select the acoustic
            timing reference. Keep the coupler mic connected to the computer.
          </li>
          <li>
            Click <strong>Start</strong> in REW. When it shows <strong>Waiting for timing reference</strong>
            , play the file through the app you’re checking. If REW keeps waiting, check that the timing signal reaches the mounted side.
          </li>
          <li>
            Repeat with only the correction changed. For EQ, compare the curves in <strong>All SPL</strong>
            . For polarity, compare the signed traces in <a href="#iem-polarity">Impulse</a>
            . <a href="https://www.roomeqwizard.com/help/help_en-GB/html/makingmeasurements.html">REW’s file playback instructions</a>
          </li>
        </ol>
        <h3 id="read-eq-result">Read the EQ result</h3>
        <p>
          Keep the earpiece seated and use the same REW settings. A <strong>predicted response</strong> is what the app
          expects. A <strong>verified response</strong> comes from a new sweep with EQ on. Save them separately.
        </p>
        <p>
          <strong>Why is the bass line lower after a boost?</strong> Suppose the filters add 3 dB at 60 Hz and leave 1
          kHz alone. With a −4 dB preamp and the volume unchanged, the new sweep reads 1 dB lower at 60 Hz and 4 dB
          lower at 1 kHz. You still gained 3 dB of bass relative to the midrange.
        </p>
        <figure className="iem-guide-figure" id="eq-check-example">
          <a href="/guides/iem-measurement/channel-match-off.png" aria-label="Open the full-size stock reference illustration">
            <img
              src="/guides/iem-measurement/channel-match-off.png"
              width={1501}
              height={404}
              alt="Stock reference with EQ off. The solid blue left trace sits clearly above the dashed orange right trace across the graph."
              loading="lazy"
              decoding="async"
            />
          </a>
          <figcaption>
            <strong>Before · Stock reference, EQ off (illustrated)</strong>
            <span>
              Based on measured Simgot EM6L with stock tips, with an intentional left/right mismatch added for
              demonstration. All three charts use the same scale and reference level.
            </span>
          </figcaption>
        </figure>
        <figure className="iem-guide-figure" id="eq-check-partial">
          <a href="/guides/iem-measurement/channel-match-practical.png"
            aria-label="Open the full-size example of a good channel match in practice"
          >
            <img
              src="/guides/iem-measurement/channel-match-practical.png"
              width={1501}
              height={404}
              alt="Example of a good match in practice. The solid blue and dashed orange traces overlap closely, with narrow gaps around a few upper-treble peaks and dips."
              loading="lazy"
              decoding="async"
            />
          </a>
          <figcaption>
            <strong>Good match in practice (illustrated)</strong>
            <span>The curves track closely, with only a few narrow treble gaps. That can be a good result on a 711.</span>
          </figcaption>
        </figure>
        <figure className="iem-guide-figure" id="eq-check-after">
          <a href="/guides/iem-measurement/channel-match-ideal.png" aria-label="Open the full-size ideal channel match illustration">
            <img
              src="/guides/iem-measurement/channel-match-ideal.png"
              width={1501}
              height={404}
              alt="Ideal illustrated match. The solid blue left trace and the dashed orange right trace overlap across the graph."
              loading="lazy"
              decoding="async"
            />
          </a>
          <figcaption>
            <strong>Ideal channel match (illustrated)</strong>
            <span>The calculated goal puts both traces at the average of the two stock levels at each frequency.</span>
          </figcaption>
        </figure>
        <p>
          To check your result, overlay the left and right EQ-on sweeps at their measured levels. Aligning each side at
          1 kHz can hide a real level difference.
        </p>
        <p>
          Shading starts at 8 kHz, where a small change in how deep the ear tip sits can shift peaks and dips. The
          dashed line at 10 kHz marks the end of the IEC 60318-4 ear-simulation range. Peaks from the coupler itself
          make details beyond that line approximate. <a href="https://webstore.iec.ch/en/publication/1445">IEC 60318-4
          scope</a> · <a href="https://crinacle.com/2020/04/08/graphs-101-how-to-read-headphone-measurements/0/"
          >
            In-Ear Fidelity’s insertion-depth test
          </a> · <a href="https://www.grasacoustics.com/products/ear-simulator/product/248-ra0045">GRAS on coupler resonance</a>
        </p>
        <p>
          If a small, narrow treble gap shifts or disappears when you take the earpiece out and put it back, that’s
          normal fit variation and usually fine to leave alone. When deciding whether to add more matching filters,
          check a fresh reseat that you did not use to make the preset. A repeatable bass or midrange gap is stronger
          evidence for correction than a treble peak that moves between fits. <a href="/glossary/methodology#channel-matching">Why
          repeatability matters</a>
          . Keep the same earpiece seated as you repeat EQ off and on, then do the same for the other side. <a href={technicalGuideSection("verify")}>
            See how to verify the match in the PDF
          </a>
          .
        </p>
        <h2 id="references">References</h2>
        <ol>
          <li>
            <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11267622/">Auditory localization (2024), a review of how we locate sounds</a>
          </li>
          <li>
            <a href="https://www.rtings.com/headphones/tests/sound-quality/stereo-mismatch">
              RTINGS on left and right headphone differences
            </a>
          </li>
          <li><a href="https://webstore.iec.ch/en/publication/1445">IEC 60318-4:2010, IEC Webstore</a></li>
          <li><a href="https://www.roomeqwizard.com/help/help_en-GB/html/makingmeasurements.html">REW Help: Making Measurements</a></li>
          <li><a href="https://www.roomeqwizard.com/help/help_en-GB/html/soundcard.html">REW Help: Soundcard Preferences</a></li>
          <li><a href="https://www.roomeqwizard.com/help/help_en-GB/html/inputcal.html">REW Help: Calibrating the SPL Reading</a></li>
          <li><a href="https://www.roomeqwizard.com/help/help_en-GB/html/dataimport.html">REW Help: Importing Measurement Data</a></li>
          <li><a href="https://www.roomeqwizard.com/help/help_en-GB/html/graph_allspl.html">REW Help: All SPL Graph</a></li>
          <li><a href="https://www.roomeqwizard.com/help/help_en-GB/html/file.html">REW Help: File Menu</a></li>
          <li><a href="https://capraaudio.com/products/iec-711-iem-holder">Capra Audio IEC 711 IEM Holder</a></li>
          <li><a href="https://peqdb.com/studio/">PEQdB Studio, AKG EO-IG955 (Spinfit W1 - v2)</a></li>
          <li><a href="https://yinyangeq.com/preference-tuning">YinYang EQ Advanced Tuning</a></li>
          <li><a href="https://spinfit-eartip.com/?lang=eng">SpinFit ear tips</a></li>
        </ol>
        <h2 id="bench-checklist">Bench checklist</h2>
        <p>
          Work through these checks in order. If a result does not repeat, start with <a href="#isolate-a-measurement-difference">the
          troubleshooting method</a> before comparing graphs.
        </p>
        <fieldset className="iem-guide-checklist">
          <legend>{"Set up the hardware"}</legend>
          <ol>
            <li>
              <input id="bench-equipment" type="checkbox" aria-describedby="bench-equipment-detail" />
              <div>
                <label htmlFor="bench-equipment">{"Gather the equipment."}</label>
                <p id="bench-equipment-detail">
                  {"Have REW, the 711 coupler and mic, a steady holder, the IEM and tips, a headphone output and a compatible mic input."}
                </p>
              </div>
            </li>
            <li>
              <input id="bench-wire" type="checkbox" aria-describedby="bench-wire-detail" />
              <div>
                <label htmlFor="bench-wire">{"Connect both signal paths."}</label>
                <p id="bench-wire-detail">
                  {"Plug the IEM into headphone out and the coupler mic into mic in. If they share a headset jack, use a compatible splitter and check whether the mic needs bias power."} <a href="#check-the-playback-and-recording-connections">
                    Wiring
                  and bias</a>
                  .
                </p>
              </div>
            </li>
            <li>
              <input id="bench-baseline-state" type="checkbox" aria-describedby="bench-baseline-state-detail" />
              <div>
                <label htmlFor="bench-baseline-state">{"Start with a plain signal path."}</label>
                <p id="bench-baseline-state-detail">
                  {"Turn off playback EQ, loudness effects, automatic gain and mic noise suppression. Check that the computer sees the intended playback and recording devices."}
                </p>
              </div>
            </li>
            <li>
              <input id="bench-mount" type="checkbox" aria-describedby="bench-mount-detail" />
              <div>
                <label htmlFor="bench-mount">{"Mount the earpiece and check the seal."}</label>
                <p id="bench-mount-detail">
                  {"Note the side and tip model and size. Seal gently, keep the tip opening and vents clear, steady the holder and leave the cable slack."} <a href="#mount-the-iem-gently">Mounting
                  and seal</a>
                  .
                </p>
              </div>
            </li>
          </ol>
        </fieldset>
        <fieldset className="iem-guide-checklist">
          <legend>{"Set up REW and run the first sweep"}</legend>
          <ol>
            <li>
              <input id="bench-preferences" type="checkbox" aria-describedby="bench-preferences-detail" />
              <div>
                <label htmlFor="bench-preferences">{"Choose the devices, channels and sample rate."}</label>
                <p id="bench-preferences-detail">
                  {"In Preferences, open Soundcard and select the IEM output and coupler mic input. Set output L or R for the side and the actual mic channel separately. Use 44.1 or 48 kHz consistently."} <a href="#set-up-room-eq-wizard">REW
                  controls</a>
                  . On Windows with the Apple dongle, <a href="#windows-exclusive-mode">turn off microphone enhancements</a>
                  .
                </p>
              </div>
            </li>
            <li>
              <input id="bench-measure" type="checkbox" aria-describedby="bench-measure-detail" />
              <div>
                <label htmlFor="bench-measure">{"Open Measure and name the run."}</label>
                <p id="bench-measure-detail">
                  {"Choose SPL, Sweep, From REW and Single measurement. For the example use 20–20,000 Hz, 128k, −12 dBFS and No timing reference. Confirm Input and Output."}
                </p>
              </div>
            </li>
            <li>
              <input id="bench-check-levels" type="checkbox" aria-describedby="bench-check-levels-detail" />
              <div>
                <label htmlFor="bench-check-levels">{"Start low and run Check levels."}</label>
                <p id="bench-check-levels-detail">
                  {"With the IEM in the coupler, start playback volume and mic gain low. In Measure, choose Check levels. Fix missing input before raising volume."} <a href="#check-levels-before-the-sweep">Level
                  checks</a>
                  .
                </p>
              </div>
            </li>
            <li>
              <input id="bench-start" type="checkbox" aria-describedby="bench-start-detail" />
              <div>
                <label htmlFor="bench-start">{"Start the sweep and inspect it."}</label>
                <p id="bench-start-detail">
                  Confirm REW is recording the coupler mic. Stop and recheck levels if you see red headroom or a
                  clipping warning. <a href="#run-first-sweep">Run and read the sweep</a>
                  .
                </p>
              </div>
            </li>
            <li>
              <input id="bench-fixed-repeat" type="checkbox" aria-describedby="bench-fixed-repeat-detail" />
              <div>
                <label htmlFor="bench-fixed-repeat">{"Repeat once without moving the earpiece."}</label>
                <p id="bench-fixed-repeat-detail">
                  Save both runs. Select them in All SPL and use <a href="#rew-graph-limits">Limits → Fit Y to data</a>
                  . If the bass or midrange differs, check for movement, background noise or a wrong input.
                </p>
              </div>
            </li>
          </ol>
        </fieldset>
        <fieldset className="iem-guide-checklist">
          <legend>{"Repeat and save the left and right sweeps"}</legend>
          <ol>
            <li>
              <input id="bench-reseat" type="checkbox" aria-describedby="bench-reseat-detail" />
              <div>
                <label htmlFor="bench-reseat">{"Reseat each side three to five times."}</label>
                <p id="bench-reseat-detail">
                  {"Remove and reinsert between runs. Switch playback L or R for each side. Keep the mic channel, levels and other settings fixed. Save valid and failed runs."}
                </p>
              </div>
            </li>
            <li>
              <input id="bench-peak" type="checkbox" aria-describedby="bench-peak-detail" />
              <div>
                <label htmlFor="bench-peak">{"Check that both sides sit at a similar depth."}</label>
                <p id="bench-peak-detail">
                  {"If both sides show a clear depth-sensitive peak around 7–10 kHz, compare its frequency. About 8 kHz is a starting point. Keep the seal and preserve the measured dB levels."} <a href="#fit-resonance">Why
                  the peak moves</a>
                  .
                </p>
              </div>
            </li>
            <li>
              <input id="bench-select" type="checkbox" aria-describedby="bench-select-detail" />
              <div>
                <label htmlFor="bench-select">{"Choose representative, clean left and right sweeps."}</label>
                <p id="bench-select-detail">
                  {"Choose a trace near the middle of the clean repeats for each side. Keep the individual runs. Exclude leaks, wrong inputs and clipping from averages."}
                </p>
              </div>
            </li>
            <li>
              <input id="bench-save" type="checkbox" aria-describedby="bench-save-detail" />
              <div>
                <label htmlFor="bench-save">{"Save the REW session and export L and R."}</label>
                <p id="bench-save-detail">
                  Keep the original .mdat session and both unadjusted response text files. <a href="#save-and-export-your-measurements">
                    Saving
                  and exporting</a> · <a href="#iem-polarity">Optional polarity check</a>
                </p>
              </div>
            </li>
          </ol>
        </fieldset>
        <fieldset className="iem-guide-checklist">
          <legend>{"Compare with another sweep or verify EQ if needed"}</legend>
          <ol>
            <li>
              <input id="bench-compare-setup" type="checkbox" aria-describedby="bench-compare-setup-detail" />
              <div>
                <label htmlFor="bench-compare-setup">{"Compare the same setup details first."}</label>
                <p id="bench-compare-setup-detail">
                  {"Confirm physical earpiece or model variant, side, tip, depth, rig, drive device and EQ state. Even the same earpiece can measure differently on another bench."} <a href="#compare-your-sweep-to-a-known-measurement">
                    Published reference comparison
                  </a>
                  .
                </p>
              </div>
            </li>
            <li>
              <input id="bench-compare-graph" type="checkbox" aria-describedby="bench-compare-graph-detail" />
              <div>
                <label htmlFor="bench-compare-graph">{"Use equivalent graphs."}</label>
                <p id="bench-compare-graph-detail">
                  {"Use the same scale and smoothing and compare raw with raw. Align copies near 1 kHz for shape. Keep the baseline levels and use calibrated rigs for absolute SPL comparisons."}
                </p>
              </div>
            </li>
            <li>
              <input id="bench-compare-treble" type="checkbox" aria-describedby="bench-compare-treble-detail" />
              <div>
                <label htmlFor="bench-compare-treble">{"Check whether the difference survives a reseat."}</label>
                <p id="bench-compare-treble-detail">
                  {"A narrow moving peak or dip is fit-sensitive. Use extra care around 8–10 kHz and treat details above 10 kHz as rough comparisons."}
                </p>
              </div>
            </li>
            <li>
              <input id="bench-fit-eq" type="checkbox" aria-describedby="bench-fit-eq-detail" />
              <div>
                <label htmlFor="bench-fit-eq">{"If making EQ, check the inputs and headroom."}</label>
                <p id="bench-fit-eq-detail">
                  {"Import the uncorrected left and right files. Choose a target for the rig, avoid chasing deep dips that move, and apply each correction once with enough preamp headroom."}
                </p>
              </div>
            </li>
            <li>
              <input id="bench-verify-eq" type="checkbox" aria-describedby="bench-verify-eq-detail" />
              <div>
                <label htmlFor="bench-verify-eq">{"If verifying EQ, sweep through the active preset."}</label>
                <p id="bench-verify-eq-detail">
                  {"Confirm the test tone passes through the EQ. Remeasure with the same fit and settings and save the verified result separately from the prediction."} <a href="#check-the-eq-with-a-new-sweep">
                    Sweeping
                  through EQ</a>
                  .
                </p>
              </div>
            </li>
          </ol>
        </fieldset>
        <h2 id="find-answers-by-question">Find answers by question</h2>
        <ul className="iem-guide-question-index">
          <li>
            <a href="#isolate-a-measurement-difference">{"What went wrong with my sweep?"}</a>
            <span>{"Start here to repeat the symptom and rule out one variable at a time."}</span>
          </li>
          <li>
            <a href="#rew-graph-limits">Why is my graph tiny, flat or cut off?</a>
            <span>Use Limits to fit the curve without changing the measurement.</span>
          </li>
          <li>
            <a href="#rew-export-help">Why won’t my REW text file import?</a>
            <span>Check the columns, decimal points, frequency range and file size.</span>
          </li>
          <li>
            <a href="#iem-polarity">Can the polarity be reversed even if both SPL curves match?</a>
            <span>Compare the left and right impulses above and below zero.</span>
          </li>
          <li>
            <a href="#correct-polarity">How do I correct opposite polarity?</a>
            <span>Check the cable, then correct one side if needed.</span>
          </li>
          <li>
            <a href="#android-polarity">Where are the Android polarity controls?</a>
            <span>Find the PhoneEQ and YYEQ 5K preview settings.</span>
          </li>
          <li>
            <a href="#no-rew-input">{"Why does REW show no input?"}</a>
            <span>{"Confirm the coupler mic, OS input meter, microphone permission and connector wiring."}</span>
          </li>
          <li>
            <a href="#wrong-input">{"Why did REW record noise or the wrong input?"}</a>
            <span>{"Check the coupler microphone, device and channel."}</span>
          </li>
          <li>
            <a href="#windows-shared-mode-bass">Why is my sweep jagged or missing bass on Windows?</a>
            <span>Turn off microphone enhancements on the Apple dongle’s recording device.</span>
          </li>
          <li>
            <a href="#leaky-seal">{"Why is my bass missing?"}</a>
            <span>{"Start with the seal, then check playback level and the output path."}</span>
          </li>
          <li>
            <a href="#check-levels-before-the-sweep">{"Why is my sweep clipped or distorted?"}</a>
            <span>{"Check playback volume, mic gain and headroom."}</span>
          </li>
          <li>
            <a href="#measure-both-sides-and-repeat-the-fit">{"Why do measurements change when I reseat the earpiece?"}</a>
            <span>{"Check fit and learn how to judge repeat sweeps."}</span>
          </li>
          <li>
            <a href="#fit-resonance">{"Should I line up the peaks near 8 kHz?"}</a>
            <span>{"Use peak frequency as a fit check when both peaks respond to depth."}</span>
          </li>
          <li>
            <a href="#compare-your-sweep-to-a-known-measurement">{"Why doesn’t my sweep match someone else’s?"}</a>
            <span>{"Compare the fit, rig and graph settings before interpreting the difference."}</span>
          </li>
          <li>
            <a href="#eq-and-imaging">Why can I hear the guitar but struggle to place it?</a>
            <span>Listen for separation and imaging, then check the center with a mono voice.</span>
          </li>
          <li>
            <a href="#stock-sound">What can I change about the stock sound?</a>
            <span>Compare the bass, voices and treble you hear now.</span>
          </li>
          <li>
            <a href="#make-an-eq-from-your-measurements-optional">Can I try EQ without a coupler?</a>
            <span>Compare one small change with the original sound.</span>
          </li>
          <li><a href="#filter-headroom">What do gain, Q and preamp mean?</a><span>Read a filter and check the combined boost.</span></li>
          <li>
            <a href="#read-eq-result">Why did the curve drop after I boosted the bass?</a>
            <span>Compare the bass level with the midrange.</span>
          </li>
          <li>
            <a href="#check-the-eq-with-a-new-sweep">{"Why doesn’t REW show the EQ I applied?"}</a>
            <span>{"Check that the sweep actually passes through the active EQ."}</span>
          </li>
          <li>
            <a href="#compare-your-sweep-to-a-known-measurement">{"What else can change a comparison?"}</a>
            <span>{"Check drive impedance, calibration, clocks and the listening fit."}</span>
          </li>
        </ul>
        <aside className="iem-guide-handbook iem-guide-handbook-end" aria-labelledby="iem-guide-handbook-download">
          <h2 id="iem-guide-handbook-download">Technical reference for the bench</h2>
          <p>
            Keep a copy of the 711 coupler handbook nearby when you measure. It includes wiring checks, annotated REW
            screenshots, examples of failed sweeps and an Arch Linux appendix. Use this web guide for graph limits and
            polarity checks.
          </p>
          <a className="iem-guide-handbook-link" href={`${technicalGuidePdf}?download=1`} download={technicalGuideFilename}>
            Download the technical guide (PDF)
          </a>
          <p className="iem-guide-checklist-download"><a href={benchChecklistPdf}>See checklist</a></p>
        </aside>
        <details className="iem-guide-revisions">
          <summary>Technical PDF revision notes</summary>
          <ul>
            {guideRevisions.map((revision) => (
              <li key={revision.number}>
                <strong>Revision {String(revision.number).padStart(2, "0")}</strong>
                {" · "}<time dateTime={revision.date}>{revision.date}</time>{" · "}{revision.summary}
              </li>
            ))}
          </ul>
        </details>
      </article>
    </main>
  );
}
