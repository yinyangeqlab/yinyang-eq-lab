import AndroidAppsSection from "@/components/android-apps-section";
import WelcomeWallpapers from "@/components/welcome-wallpapers";
import { shareMetadata } from "@/lib/share-metadata";
import "@/components/first-listen/home.css";
import "@/app/welcome.css";

export const metadata = shareMetadata("/miscellaneous");

// Extras moved off the homepage: the Android apps and the background art wallpapers.
// The shared homepage styles are scoped to #first-listen-home, so this page uses that id too.
export default function Miscellaneous() {
  return <main id="first-listen-home" className="misc-page wallpaper-page">
    <div className="frame">
      <h1 className="misc-title">Miscellaneous</h1>
      <AndroidAppsSection />
      {/* The original wallpaper section; the sidebar link (#wallpapers) opens it. */}
      <WelcomeWallpapers />
    </div>
  </main>;
}
