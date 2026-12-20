import { WallpaperGallery } from "@/components/welcome-wallpapers";
import "@/components/first-listen/home.css";
import "@/app/welcome.css";
import { shareMetadata } from "@/lib/share-metadata";

export const metadata = shareMetadata("/wallpapers");
export default function Wallpapers(){
  return <main id="first-listen-home" className="misc-page wallpaper-page">
    <div className="frame"><h1 className="misc-title">Wallpapers</h1><WallpaperGallery/></div>
  </main>;
}
