import { DownloadAppManager, phoneEqIconSrc } from "@/components/companion-app-brand";
import { shareMetadata } from "@/lib/share-metadata";
import { TrailerPlayer } from "./trailer-player";
import { CompanionGallery } from "./gallery";
import { ShareCompanion, SharePhoneEq } from "./share-button";
import "./style.css";

type AndroidQuery = Promise<{ download?: string; tour?: string }>;
export async function generateMetadata({ searchParams }: { searchParams: AndroidQuery }) {
  const tour = (await searchParams).tour;
  return shareMetadata("/android", tour === "phone-eq" || tour === "qudelix" ? new URLSearchParams({ tour }).toString() : "");
}
const repository = "https://github.com/yinyangeqlab/yinyang-android";
const releaseTag = "android-20261229-0200-manager-181";

export default async function AndroidPage({ searchParams }: { searchParams: AndroidQuery }) {
  const { download, tour } = await searchParams;
  const phoneOnly = tour === "phone-eq";
  const PhoneHeading = phoneOnly ? "h1" : "h2";
  // Alone on its page the section title is the h1, so its two parts count as level 2 and keep their size.
  const partLevel = phoneOnly ? 2 : undefined;
  const phoneSection = (
      <section className="phone-eq" id="phone-eq" aria-labelledby="phone-eq-title">
        <div className="phone-eq-copy">
          <PhoneHeading id="phone-eq-title"><img src={phoneEqIconSrc} width="48" height="48" alt=""/>YYEQ PhoneEQ</PhoneHeading>
          <p>
            Apply system-wide parametric EQ to media and games on your Android phone without a Qudelix. Create an EQ
            from a headphone or IEM measurement and a target, import a TXT file, or open a fit from YYEQ 5K. Save and
            search Main EQ, Channel Match, and paired presets in your on-device library.
          </p>
          <a className="companion-download companion-download-primary" href={repository + "/releases/latest/download/YinYang-Phone-EQ.apk"}
            aria-describedby="phone-eq-requirements"
          >
            Download PhoneEQ
          </a>
          <p id="phone-eq-requirements">
            Android 13 or newer. Also available in <a href="/android/download">App Manager</a>
            . Playback requires Shizuku.
          </p>
          <SharePhoneEq/>
          <p className="phone-eq-credits">
            The audio engine is adapted from <a href="https://github.com/nanbeimerco/Quve/releases/tag/v1.0.2">Quve by nanbeimerco</a>
            . <a href={repository + "/tree/" + releaseTag + "/android-playback"}>PhoneEQ source and license</a>
          </p>
        </div>
        <div className="phone-eq-setup">
          <h3 aria-level={partLevel}>Set Up Shizuku</h3>
          <ol>
            <li>
              Install Shizuku from <a href="https://play.google.com/store/apps/details?id=moe.shizuku.privileged.api">
                Google Play
              </a> or <a href="https://github.com/RikkaApps/Shizuku/releases">GitHub</a>
              .
            </li>
            <li>Start Shizuku using wireless debugging. <a href="https://shizuku.rikka.app/guide/setup/">Shizuku setup guide</a></li>
            <li>Open PhoneEQ and allow Shizuku access. Select a preset, allow playback notifications and tap <strong>Start PhoneEQ</strong>.</li>
          </ol>
        </div>
        <div className="phone-eq-screens">
          <h3 aria-level={partLevel}>YYEQ PhoneEQ Screens</h3>
          <div className="phone-eq-shots">
            {[
              {
                src: "/android/screens/phone-eq/home.webp",
                name: "Home",
                alt: "PhoneEQ Home with Shizuku setup, Create EQ, Import TXT and Restore Library"
              },
              {
                src: "/android/screens/phone-eq/create-eq.webp",
                name: "Create EQ",
                alt: "Create EQ showing the IEM measurement catalog and search field"
              },
            ].map(screen => (
              <a href={screen.src} key={screen.src} aria-label={`View ${screen.name} screenshot full size`}>
                <img src={screen.src} alt={screen.alt} width="720" height="1311" loading="lazy"/>
                <span>{screen.name}</span>
              </a>
            ))}
          </div>
          <p>These screens show version 0.6.0 (build 28).</p>
        </div>
      </section>
  );
  if (phoneOnly) return <main className="companion-page phone-eq-landing" aria-labelledby="phone-eq-title">
    {phoneSection}
    <a className="companion-guide-link" href="/android">Explore all YinYang EQ Android apps</a>
  </main>;
  return (
    <main className="companion-page" aria-labelledby="companion-title">
      <header className="companion-hero">
        <div className="companion-copy">
          <p className="companion-identity">
            <img src="/android/companion.svg" width="44" height="44" alt=""/>
            YYEQ 5K for Qudelix 5K and 5K Plus
          </p>
          <h1 id="companion-title">Build and Manage EQs on Android.</h1>
          <p className="companion-intro">
            Import, edit and export parametric EQ files. Create an EQ offline from your headphone or IEM measurements,
            then save it with your left and right Channel Match as a paired preset.
          </p>
          <p className="companion-plus-pitch">
            On the <strong>5K Plus</strong>
            , use <strong>up to 30 Main EQ bands</strong> or split the available slots between Main EQ and separate left
            and right correction.
          </p>
          <div className="companion-install" id="install">
            <DownloadAppManager className="companion-download companion-download-primary" describedBy="manager-download-note"/>
            <p id="manager-download-note">
              App Manager requires Android 9 or newer. Use it to install and update YYEQ 5K and YYEQ PhoneEQ.
            </p>
            <dl className="companion-app-versions" aria-label="Android app versions">
              <div><dt>YYEQ App Manager</dt><dd>1.8.1 (Build 36)</dd></div>
              <div><dt>YYEQ 5K</dt><dd>0.20.0 (Build 95)</dd></div>
              <div><dt>YYEQ PhoneEQ</dt><dd>0.6.0 (Build 28)</dd></div>
            </dl>
            <div className="companion-release-links">
              <a className="companion-release-link" href={repository + "/releases/tag/" + releaseTag}>Release notes on GitHub</a>
              <a className="companion-release-link" href="/android/screens/manager.webp">View App Manager screenshot</a>
            </div>
            {(download === "testing" || download === "unavailable") &&
              <p role="status">The App Manager download is temporarily unavailable. Try again later.</p>}
          </div>
          <nav className="companion-jumps" aria-label="Explore the Android apps">
            <a href="/android?tour=phone-eq">YYEQ PhoneEQ</a>
            <a href="#trailer">Watch trailer</a>
            <a href="#companion-gallery">Tour the app</a>
            <a href="#themes">Preview themes</a>
          </nav>
        </div>

        <div className="companion-models" aria-label="Supported Qudelix models">
          <a href="https://www.qudelix.com/products/qudelix-5k">
            <img
              src="/android/qudelix-5k-cutout.webp"
              width="420"
              height="286"
              alt="Original 5K with its headphone outputs facing forward"
            />
            <span>Qudelix 5K</span>
          </a>
          <a href="https://www.qudelix.com/products/qudelix-5k-plus-bluetooth-dac-amp">
            <img
              src="/android/qudelix-5k-plus-cutout.webp"
              width="420"
              height="286"
              alt="5K Plus upright with its display and audio ports visible"
            />
            <span>Qudelix 5K Plus</span>
          </a>
        </div>
      </header>

      {phoneSection}

      <TrailerPlayer/>

      <section className="companion-allocation" aria-labelledby="allocation-title">
        <h2 id="allocation-title">How the 5K Plus Shares Its Bands</h2>
        <table className="companion-band-table">
          <caption className="sr-only">Example allocations on the 5K Plus. Each ear processes up to 30 bands.</caption>
          <thead>
            <tr>
              <th scope="col">Main EQ</th>
              <th scope="col">Left match</th>
              <th scope="col">Right match</th>
              <th scope="col">Total settings</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>30</td><td>0</td><td>0</td><td>30</td></tr>
            <tr><td>20</td><td>10</td><td>10</td><td>40</td></tr>
            <tr><td>10</td><td>20</td><td>20</td><td>50</td></tr>
          </tbody>
        </table>
        <p>
          Each ear hears Main EQ plus its own correction, up to 30 bands. Each extra Main EQ band above ten uses one
          match slot on <em>each</em> side.
        </p>
      </section>

      <CompanionGallery/>

      <section className="companion-support" aria-labelledby="supported-title">
        <div>
          <h2 id="supported-title">Where the Models Differ</h2>
          <p>YinYang EQ Lab develops this independent companion. Device photos by Qudelix.</p>
          <a className="companion-guide-link" href={repository + "/blob/main/FEATURES.md"}>Read the feature guide</a>
          <ShareCompanion/>
        </div>
        <dl>
          <div>
            <dt>Qudelix 5K</dt>
            <dd>
              Control firmware 3.2.9 over Bluetooth. Use 10 Main EQ bands plus 10 Channel Match bands per ear. The companion can
              swap the audio outputs and carry the CH0 and CH1 corrections with them.
            </dd>
          </div>
          <div>
            <dt>Qudelix 5K Plus</dt>
            <dd>
              Control it over USB or Bluetooth. Share band slots between Main EQ and the two ears, or use the full
              30-band Main EQ bank. Channel Swap moves the left and right corrections with the outputs on firmware
              1.0.3 and 1.0.4. Input meters, USB input selection and automatic phone media handoff require 1.0.3.
              On that firmware, YYEQ 5K can also turn off automatic pairing at the DAC and close
              an open pairing window. Previously paired devices can reconnect, and you can start a new pairing manually
              on the 5K Plus. <a href="https://support-qudelix.github.io/Qudelix-5K_Plus_User_Manual_EN.pdf">
                5K Plus manual
              </a>
              .
            </dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
