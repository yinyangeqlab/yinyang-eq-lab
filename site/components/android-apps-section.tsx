import { CompanionAppIcons, DownloadAppManager } from "@/components/companion-app-brand";

/** The "EQ apps for Android" block, styled by first-listen/home.css. */
export default function AndroidAppsSection() {
  return <section id="android" className="home-companion" aria-labelledby="home-companion-title">
    <CompanionAppIcons/>
    <h2 id="home-companion-title">EQ Apps for Android</h2>
    <p className="home-companion-copy">Build and manage presets for the Qudelix 5K and 5K Plus, or use Phone EQ for system-wide equalization on your phone.</p>
    <div className="home-companion-actions">
      <DownloadAppManager className="home-manager-download"/>
      <a className="companion-more" href="/android#trailer">Watch trailer</a>
      <a className="companion-more" href="/android">See app features</a>
      <a className="companion-more" href="/android?tour=phone-eq">YYEQ PhoneEQ</a>
    </div>
    <p className="home-companion-hint">Install and update Companion and Phone EQ with App Manager.</p>
  </section>;
}
